import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectNotificationStream, type EventSourceLike } from './sse';

class FakeEventSource implements EventSourceLike {
  static instances: FakeEventSource[] = [];
  readyState = 0;
  onopen: ((event: Event) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  closed = false;
  private listeners = new Map<string, ((event: MessageEvent<string>) => void)[]>();

  constructor(readonly url: string) {
    FakeEventSource.instances.push(this);
  }
  addEventListener(type: string, listener: (event: MessageEvent<string>) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  close(): void {
    this.closed = true;
    this.readyState = 2;
  }
  emit(type: string, data: string): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(new MessageEvent(type, { data }));
    }
  }
}

const factory = (url: string) => new FakeEventSource(url);
const handlers = () => ({
  onCreated: vi.fn(),
  onRead: vi.fn(),
  onUnreadCount: vi.fn(),
  onStatus: vi.fn(),
});

beforeEach(() => {
  FakeEventSource.instances = [];
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe('connectNotificationStream', () => {
  it('despacha los eventos del stream y descarta datos inválidos', () => {
    const h = handlers();
    connectNotificationStream('/s', h, { factory });
    const es = FakeEventSource.instances[0]!;
    es.onopen?.(new Event('open'));
    es.emit('unread-count', '{"count":4}');
    es.emit('notification.read', '{"id":"n1"}');
    es.emit('notification.created', '{"id":"n9","title":"t"}');
    es.emit('unread-count', 'no-json');
    expect(h.onStatus).toHaveBeenCalledWith(true);
    expect(h.onUnreadCount).toHaveBeenCalledExactlyOnceWith(4);
    expect(h.onRead).toHaveBeenCalledExactlyOnceWith('n1');
    expect(h.onCreated).toHaveBeenCalledExactlyOnceWith({ id: 'n9', title: 't' });
  });

  it('reconecta con backoff exponencial cuando el servidor cierra la conexión', () => {
    const h = handlers();
    connectNotificationStream('/s', h, {
      factory,
      backoff: { initialMs: 1000, maxMs: 4000, random: () => 1 },
    });
    const fail = (index: number) => {
      const es = FakeEventSource.instances[index]!;
      es.readyState = 2;
      es.onerror?.(new Event('error'));
    };
    fail(0);
    expect(FakeEventSource.instances).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    expect(FakeEventSource.instances).toHaveLength(2);
    fail(1);
    vi.advanceTimersByTime(1999);
    expect(FakeEventSource.instances).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(FakeEventSource.instances).toHaveLength(3);
    fail(2);
    vi.advanceTimersByTime(4000);
    expect(FakeEventSource.instances).toHaveLength(4);
    fail(3);
    vi.advanceTimersByTime(4000); // tope
    expect(FakeEventSource.instances).toHaveLength(5);
    expect(h.onStatus).toHaveBeenCalledWith(false);
  });

  it('un corte de red (EventSource reintenta solo) no abre conexiones extra', () => {
    const h = handlers();
    connectNotificationStream('/s', h, { factory });
    const es = FakeEventSource.instances[0]!;
    es.readyState = 0; // CONNECTING
    es.onerror?.(new Event('error'));
    vi.advanceTimersByTime(60_000);
    expect(FakeEventSource.instances).toHaveLength(1);
  });

  it('al abrir se reinicia el backoff y close() cancela reintentos y cierra', () => {
    const h = handlers();
    const close = connectNotificationStream('/s', h, {
      factory,
      backoff: { initialMs: 1000, maxMs: 8000, random: () => 1 },
    });
    const first = FakeEventSource.instances[0]!;
    first.readyState = 2;
    first.onerror?.(new Event('error'));
    vi.advanceTimersByTime(1000);
    const second = FakeEventSource.instances[1]!;
    second.onopen?.(new Event('open'));
    second.readyState = 2;
    second.onerror?.(new Event('error'));
    vi.advanceTimersByTime(1000); // vuelve a 1000 ms tras el open
    expect(FakeEventSource.instances).toHaveLength(3);
    const third = FakeEventSource.instances[2]!;
    third.readyState = 2;
    third.onerror?.(new Event('error'));
    close();
    vi.advanceTimersByTime(60_000);
    expect(FakeEventSource.instances).toHaveLength(3);
    expect(third.closed).toBe(true);
  });

  it('usa un jitter por defecto y EventSource real si no se inyecta factory', () => {
    const OriginalES = globalThis.EventSource;
    const created: string[] = [];
    globalThis.EventSource = class {
      readyState = 0;
      onopen = null;
      onerror = null;
      constructor(url: string, init?: EventSourceInit) {
        created.push(`${url}|${String(init?.withCredentials)}`);
      }
      addEventListener() {}
      close() {}
    } as unknown as typeof EventSource;
    const close = connectNotificationStream('/real', handlers());
    expect(created).toEqual(['/real|true']);
    close();
    globalThis.EventSource = OriginalES;
  });
});
