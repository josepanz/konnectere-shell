import { http, HttpResponse, type HttpHandler } from 'msw';
import { cookiePrefix, type Session } from '@konnectere/contracts';
import type { AppNotification } from '@/features/notifications/types';

const AUTH = '/api/auth/v1';
const CONTENT = '/api/content/v1';
const STORAGE_KEY = 'knx:mock:session';
const SHOWN_KEY = 'knx:mock:announcements-shown';
const PREFS_KEY = 'knx:mock:preferences';

export const DEMO_SESSION: Session = {
  userId: 'u-demo',
  provider: 'local',
  authMethod: 'local',
  username: 'demo',
  email: 'demo@example.com',
  displayName: 'Usuario Demo',
  roles: ['admin'],
  permissions: ['platform:admin'],
  expiresAt: Date.now() + 8 * 3_600_000,
};

function problem(status: number, title: string): Response {
  return HttpResponse.json(
    { type: 'about:blank', title, status },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

export interface MockAnnouncement {
  id: string;
  title: string;
  body: string;
  priority: number;
  actionLabel?: string;
  actionUrl?: string;
}

export interface MockPreference {
  eventKey: string;
  name: string;
  description?: string;
  category: string;
  mandatory: boolean;
  channels: { channel: 'email' | 'sms' | 'push' | 'inbox'; enabled: boolean; locked: boolean }[];
}

export interface MockState {
  session: Session | null;
  notifications: AppNotification[];
  /** Anuncios al login pendientes: al mostrarse (`POST .../shown`) dejan de listarse (tope diario de 1). */
  announcements: MockAnnouncement[];
  preferences: MockPreference[];
  /** Emite una notificación nueva ~1,5 s después de abrir el stream (una vez por carga). */
  emitOnStream: boolean;
}

function storage(): Storage | undefined {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
}

function readJson<T>(key: string): T | undefined {
  const raw = storage()?.getItem(key);
  return raw ? (JSON.parse(raw) as T) : undefined;
}

export function createMockState(overrides: Partial<MockState> = {}): MockState {
  const stored = storage()?.getItem(STORAGE_KEY);
  const now = Date.now();
  const state = buildState(stored, now, overrides);
  // Estado del "servidor" que sobrevive a una recarga de la página (como un backend real).
  const shown = readJson<string[]>(SHOWN_KEY) ?? [];
  state.announcements = state.announcements.filter((item) => !shown.includes(item.id));
  state.preferences = readJson<MockPreference[]>(PREFS_KEY) ?? state.preferences;
  return state;
}

function buildState(
  stored: string | null | undefined,
  now: number,
  overrides: Partial<MockState>,
): MockState {
  return {
    session: stored ? (JSON.parse(stored) as Session) : null,
    emitOnStream: true,
    announcements: [
      {
        id: 'a-1',
        title: 'Mantenimiento programado',
        body: 'El sábado a las 22:00 habrá una ventana de mantenimiento.',
        priority: 50,
        actionLabel: 'Ver detalle',
        actionUrl: '/about',
      },
    ],
    preferences: [
      {
        eventKey: 'order.shipped',
        name: 'Pedido enviado',
        description: 'Aviso cuando un pedido sale de la bodega.',
        category: 'ventas',
        mandatory: false,
        channels: [
          { channel: 'email', enabled: true, locked: false },
          { channel: 'inbox', enabled: true, locked: false },
        ],
      },
      {
        eventKey: 'security.new-device',
        name: 'Acceso desde un dispositivo nuevo',
        category: 'security',
        mandatory: true,
        channels: [
          { channel: 'email', enabled: true, locked: true },
          { channel: 'inbox', enabled: true, locked: true },
        ],
      },
    ],
    notifications: [
      {
        id: 'n-1',
        title: 'Bienvenido',
        body: 'Tu cuenta de demostración está lista.',
        category: 'sistema',
        severity: 'info',
        link: '/about',
        readAt: null,
        createdAt: new Date(now - 3_600_000).toISOString(),
      },
      {
        id: 'n-2',
        title: 'Respaldo completado',
        body: 'El respaldo nocturno finalizó sin errores.',
        category: 'operaciones',
        severity: 'success',
        readAt: null,
        createdAt: new Date(now - 7_200_000).toISOString(),
      },
      {
        id: 'n-3',
        title: 'Aviso leído',
        body: 'Esta notificación ya estaba leída.',
        category: 'sistema',
        severity: 'warning',
        readAt: new Date(now - 60_000).toISOString(),
        createdAt: new Date(now - 86_400_000).toISOString(),
      },
    ],
    ...overrides,
  };
}

const unread = (state: MockState) => state.notifications.filter((item) => !item.readAt).length;

function requireSession(state: MockState): Response | null {
  return state.session ? null : problem(401, 'No autenticado');
}

function authHandlers(state: MockState): HttpHandler[] {
  const setSession = (session: Session | null) => {
    state.session = session;
    if (session) storage()?.setItem(STORAGE_KEY, JSON.stringify(session));
    else storage()?.removeItem(STORAGE_KEY);
  };

  return [
    http.get(`${AUTH}/providers`, () =>
      HttpResponse.json({
        providers: [
          {
            id: 'local',
            type: 'local',
            displayName: 'Usuario y contraseña',
            icon: 'key',
            flow: 'credentials',
          },
        ],
      }),
    ),
    http.post(`${AUTH}/login/local`, async ({ request }) => {
      const body = (await request.json()) as { identifier?: string; password?: string };
      if (body.identifier !== 'demo' || body.password !== 'demo') {
        return problem(401, 'Credenciales inválidas');
      }
      setSession({ ...DEMO_SESSION, expiresAt: Date.now() + 8 * 3_600_000 });
      // Como auth-bff en http local (`COOKIE_SECURE=false`): `<prefijo>_csrf`, sin `__Host-` ni `Secure`.
      if (typeof document !== 'undefined') {
        document.cookie = `${cookiePrefix()}_csrf=mock-csrf; path=/`;
      }
      return HttpResponse.json({ session: state.session, returnTo: '/' });
    }),
    http.get(`${AUTH}/session`, () => requireSession(state) ?? HttpResponse.json(state.session)),
    http.post(`${AUTH}/logout`, () => {
      setSession(null);
      return HttpResponse.json({ endSessionUrl: null });
    }),
    http.post(`${AUTH}/password/forgot`, () =>
      HttpResponse.json({ accepted: true }, { status: 202 }),
    ),
  ];
}

function notificationHandlers(state: MockState): HttpHandler[] {
  return [
    http.get(
      `${CONTENT}/notifications/me/unread-count`,
      () => requireSession(state) ?? HttpResponse.json({ count: unread(state) }),
    ),
    http.get(`${CONTENT}/notifications/me/stream`, () => {
      const denied = requireSession(state);
      if (denied) return denied;
      const encoder = new TextEncoder();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          const send = (event: string, data: unknown) =>
            controller.enqueue(
              encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
            );
          send('unread-count', { count: unread(state) });
          if (state.emitOnStream) {
            state.emitOnStream = false;
            timer = setTimeout(() => {
              const created: AppNotification = {
                id: `n-live-${Date.now()}`,
                title: 'Nueva alerta en vivo',
                body: 'Llegó por el canal de eventos (SSE).',
                category: 'tiempo-real',
                severity: 'info',
                readAt: null,
                createdAt: new Date().toISOString(),
              };
              state.notifications.unshift(created);
              send('notification.created', created);
              send('unread-count', { count: unread(state) });
            }, 1_500);
          }
        },
        cancel() {
          if (timer) clearTimeout(timer);
        },
      });
      return new HttpResponse(stream, {
        headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
      });
    }),
    http.get(`${CONTENT}/notifications/me`, ({ request }) => {
      const denied = requireSession(state);
      if (denied) return denied;
      const url = new URL(request.url);
      const onlyUnread = url.searchParams.get('unread') === 'true';
      const limit = Number(url.searchParams.get('limit') ?? 20);
      const offset = Number(url.searchParams.get('cursor') ?? 0);
      const all = state.notifications.filter((item) => !onlyUnread || !item.readAt);
      const items = all.slice(offset, offset + limit);
      const nextCursor = offset + limit < all.length ? String(offset + limit) : null;
      return HttpResponse.json({ items, nextCursor });
    }),
    http.post(`${CONTENT}/notifications/me/read-all`, () => {
      const now = new Date().toISOString();
      state.notifications = state.notifications.map((item) => ({
        ...item,
        readAt: item.readAt ?? now,
      }));
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(`${CONTENT}/notifications/me/:id/read`, ({ params }) => {
      const now = new Date().toISOString();
      state.notifications = state.notifications.map((item) =>
        item.id === params.id ? { ...item, readAt: item.readAt ?? now } : item,
      );
      return new HttpResponse(null, { status: 204 });
    }),
    http.delete(`${CONTENT}/notifications/me/:id`, ({ params }) => {
      state.notifications = state.notifications.filter((item) => item.id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
    http.get(`${CONTENT}/push/vapid-public-key`, () => HttpResponse.json({ key: null })),
    http.post(`${CONTENT}/push/subscriptions/unsubscribe`, () => HttpResponse.json({ removed: 0 })),
    ...inboxExtrasHandlers(state),
  ];
}

/** Anuncios al login y preferencias del usuario (content-web). */
function inboxExtrasHandlers(state: MockState): HttpHandler[] {
  return [
    http.get(
      `${CONTENT}/notifications/me/announcements/pending`,
      () =>
        requireSession(state) ??
        HttpResponse.json({
          items: [...state.announcements].sort((a, b) => b.priority - a.priority),
        }),
    ),
    http.post(`${CONTENT}/notifications/me/announcements/:id/shown`, ({ params }) => {
      state.announcements = state.announcements.filter((item) => item.id !== params.id);
      storage()?.setItem(
        SHOWN_KEY,
        JSON.stringify([...(readJson<string[]>(SHOWN_KEY) ?? []), String(params.id)]),
      );
      return HttpResponse.json({ shownToday: 1, remaining: 0, capped: true });
    }),
    http.get(
      `${CONTENT}/notifications/me/preferences`,
      () => requireSession(state) ?? HttpResponse.json({ items: state.preferences }),
    ),
    http.put(`${CONTENT}/notifications/me/preferences`, async ({ request }) => {
      const body = (await request.json()) as {
        preferences: { eventKey: string; channel: string; enabled: boolean }[];
      };
      for (const change of body.preferences) {
        const channel = state.preferences
          .find((item) => item.eventKey === change.eventKey && !item.mandatory)
          ?.channels.find((c) => c.channel === change.channel);
        if (channel) channel.enabled = change.enabled;
      }
      storage()?.setItem(PREFS_KEY, JSON.stringify(state.preferences));
      return HttpResponse.json({ items: state.preferences });
    }),
  ];
}

export function createHandlers(state: MockState = createMockState()): HttpHandler[] {
  return [...authHandlers(state), ...notificationHandlers(state)];
}
