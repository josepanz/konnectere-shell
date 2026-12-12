import { NOTIFICATION_STREAM_EVENTS, type AppNotification } from './types';

export interface EventSourceLike {
  readyState: number;
  addEventListener(type: string, listener: (event: MessageEvent<string>) => void): void;
  close(): void;
  onopen: ((event: Event) => void) | null;
  onerror: ((event: Event) => void) | null;
}

export type EventSourceFactory = (url: string) => EventSourceLike;

export interface StreamHandlers {
  onCreated(notification: AppNotification): void;
  onRead(id: string): void;
  onUnreadCount(count: number): void;
  onStatus?(connected: boolean): void;
}

export interface BackoffOptions {
  initialMs: number;
  maxMs: number;
  /** Devuelve un factor en [0,1) para el jitter (inyectable en tests). */
  random?: () => number;
}

const CLOSED = 2;

export const defaultEventSourceFactory: EventSourceFactory = (url) =>
  new EventSource(url, { withCredentials: true }) as unknown as EventSourceLike;

function parse<T>(event: MessageEvent<string>): T | null {
  try {
    return JSON.parse(event.data) as T;
  } catch {
    return null;
  }
}

/**
 * Conecta al SSE de notificaciones con reconexión con backoff exponencial (+ jitter).
 * `EventSource` sólo reintenta solo ante cortes de red; si el servidor responde con error HTTP cierra
 * la conexión, por eso se reintenta manualmente. Devuelve la función para cerrar.
 */
export function connectNotificationStream(
  url: string,
  handlers: StreamHandlers,
  options: { factory?: EventSourceFactory; backoff?: BackoffOptions } = {},
): () => void {
  const factory = options.factory ?? defaultEventSourceFactory;
  const backoff = options.backoff ?? { initialMs: 1_000, maxMs: 30_000 };
  const random = backoff.random ?? Math.random;
  let source: EventSourceLike | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  let stopped = false;

  const schedule = () => {
    const base = Math.min(backoff.maxMs, backoff.initialMs * 2 ** attempt);
    attempt += 1;
    timer = setTimeout(connect, base / 2 + (base / 2) * random());
  };

  function connect() {
    if (stopped) return;
    const current = factory(url);
    source = current;
    current.onopen = () => {
      attempt = 0;
      handlers.onStatus?.(true);
    };
    current.onerror = () => {
      handlers.onStatus?.(false);
      if (current.readyState === CLOSED && !stopped) {
        current.close();
        schedule();
      }
    };
    current.addEventListener(NOTIFICATION_STREAM_EVENTS.created, (event) => {
      const data = parse<AppNotification>(event);
      if (data) handlers.onCreated(data);
    });
    current.addEventListener(NOTIFICATION_STREAM_EVENTS.read, (event) => {
      const data = parse<{ id: string }>(event);
      if (data) handlers.onRead(data.id);
    });
    current.addEventListener(NOTIFICATION_STREAM_EVENTS.unreadCount, (event) => {
      const data = parse<{ count: number }>(event);
      if (data) handlers.onUnreadCount(data.count);
    });
  }

  connect();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    source?.close();
  };
}
