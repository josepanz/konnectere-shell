import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from '@konnectere/ui';
import type { HttpClient } from '@konnectere/contracts';
import { renderShell, makeHttp } from '@/test/render';
import { authMock, sessionState, setSession } from '@/test/auth-mock';
import type { AppNotification } from './types';
import { unsubscribeBeforeLogout } from './push';

vi.mock('@/auth', async () => (await import('@/test/auth-mock')).authMock);

class FakeEventSource {
  static last: FakeEventSource | undefined;
  onerror: (() => void) | null = null;
  private listeners = new Map<string, ((e: MessageEvent<string>) => void)[]>();
  constructor(
    readonly url: string,
    readonly init?: EventSourceInit,
  ) {
    FakeEventSource.last = this;
  }
  addEventListener(type: string, fn: (e: MessageEvent<string>) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  close() {}
  emit(type: string, data: unknown) {
    act(() => {
      for (const fn of this.listeners.get(type) ?? []) {
        fn(new MessageEvent(type, { data: JSON.stringify(data) }));
      }
    });
  }
}

const note = (id: string, extra: Partial<AppNotification> = {}): AppNotification => ({
  id,
  title: `Título ${id}`,
  body: `Cuerpo ${id}`,
  category: 'sistema',
  severity: 'info',
  readAt: null,
  createdAt: '2026-12-11T10:00:00.000Z',
  ...extra,
});

interface Pending {
  id: string;
  title: string;
  body: string;
  priority: number;
  actionLabel?: string;
  actionUrl?: string;
}

/** BFF de contenido en memoria con los endpoints que usan la campana, los anuncios y las preferencias. */
function fakeContent(initial: AppNotification[], announcements: Pending[] = []) {
  const items = [...initial];
  const prefs = [
    {
      eventKey: 'order.shipped',
      name: 'Pedido enviado',
      category: 'ventas',
      mandatory: false,
      channels: [{ channel: 'email', enabled: true, locked: false }],
    },
  ];
  const get = vi.fn(async (path: string) => {
    if (path === '/notifications/me/unread-count') {
      return { count: items.filter((n) => !n.readAt).length };
    }
    if (path === '/notifications/me') return { items, nextCursor: null };
    if (path === '/notifications/me/announcements/pending') return { items: announcements };
    if (path === '/notifications/me/preferences') return { items: prefs };
    throw new Error(`GET inesperado ${path}`);
  });
  const post = vi.fn(async (path: string) => {
    if (path.endsWith('/shown')) return { shownToday: 1, remaining: 0, capped: true };
    if (path === '/push/subscriptions/unsubscribe') return { removed: 1 };
    return undefined;
  });
  const put = vi.fn(async (_path: string, body: unknown) => {
    const change = (body as { preferences: { channel: string; enabled: boolean }[] })
      .preferences[0]!;
    prefs[0]!.channels = [{ channel: change.channel, enabled: change.enabled, locked: false }];
    return { items: prefs };
  });
  const del = vi.fn(async () => undefined);
  const http = makeHttp({ get, post, put, delete: del } as unknown as Partial<HttpClient>);
  return { http, get, post, put, del };
}

beforeEach(() => {
  FakeEventSource.last = undefined;
  vi.stubGlobal('EventSource', FakeEventSource);
  setSession(['platform:admin']);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('inbox de content-web montado en el shell', () => {
  it('sin BFF de contenido no se muestra campana ni se abre el stream, y no hay ruido en consola', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderShell({ modules: [authMock.authModule] });
    await screen.findByRole('navigation', { name: 'Navegación principal' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole('button', { name: /Notificaciones/ })).not.toBeInTheDocument();
    expect(FakeEventSource.last).toBeUndefined();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('campana: contador, acción e imagen firmada, aviso en vivo y eventos del bus del shell', async () => {
    const user = userEvent.setup();
    const content = fakeContent([
      note('1', {
        actionLabel: 'Ver pedido',
        actionUrl: '/about',
        imageUrl: 'https://img.example.test/a.png',
      } as Partial<AppNotification>),
      note('2'),
    ]);
    const info = vi.spyOn(toast, 'info').mockImplementation(() => 'id');
    const { events, router } = renderShell({
      modules: [authMock.authModule],
      contentHttp: content.http,
    });
    const counts: number[] = [];
    events.on('notifications:unread-count', ({ count }) => counts.push(count));
    const bell = await screen.findByRole('button', { name: 'Notificaciones, 2 sin leer' });
    await waitFor(() => expect(FakeEventSource.last).toBeDefined());
    expect(FakeEventSource.last?.url).toBe('/api/content/v1/notifications/me/stream');
    expect(FakeEventSource.last?.init).toEqual({ withCredentials: true });

    const received: string[] = [];
    events.on('notifications:received', (n) => received.push(n.id));
    FakeEventSource.last?.emit('notification.created', note('9', { title: 'Alerta nueva' }));
    FakeEventSource.last?.emit('unread-count', { count: 3 });
    expect(await screen.findByRole('button', { name: 'Notificaciones, 3 sin leer' })).toBeVisible();
    expect(info).toHaveBeenCalledWith(
      'Alerta nueva',
      expect.objectContaining({ description: 'Cuerpo 9' }),
    );
    expect(received).toEqual(['9']);
    await waitFor(() => expect(counts).toContain(3));

    await user.click(
      bell.isConnected ? bell : screen.getByRole('button', { name: /Notificaciones/ }),
    );
    const list = await screen.findByRole('list', { name: 'Notificaciones' });
    expect(within(list).getByAltText('Imagen adjunta')).toHaveAttribute(
      'src',
      'https://img.example.test/a.png',
    );
    await user.click(within(list).getByRole('link', { name: 'Ver pedido' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/about'));
  });

  it('anuncios al login: popup con el de mayor prioridad, registra la visualización y encadena el siguiente', async () => {
    const user = userEvent.setup();
    const content = fakeContent(
      [],
      [
        { id: 'a1', title: 'Mantenimiento', body: 'Sábado 22h', priority: 80 },
        { id: 'a2', title: 'Novedades', body: 'Nueva versión', priority: 10 },
      ],
    );
    renderShell({ modules: [authMock.authModule], contentHttp: content.http });
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Mantenimiento')).toBeVisible();
    await waitFor(() =>
      expect(content.post).toHaveBeenCalledWith('/notifications/me/announcements/a1/shown'),
    );
    await user.click(within(dialog).getByRole('button', { name: /Cerrar|Entendido|OK/i }));
    expect(await screen.findByText('Novedades')).toBeVisible();
  });

  it('preferencias: opción del menú de usuario, ruta propia y guardado por canal', async () => {
    const user = userEvent.setup();
    const content = fakeContent([]);
    const { router } = renderShell({
      modules: [authMock.authModule],
      contentHttp: content.http,
    });
    await user.click(await screen.findByRole('button', { name: /Menú de Ada Test/ }));
    await user.click(
      await screen.findByRole('menuitem', { name: 'Preferencias de notificaciones' }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/notifications/preferences'));
    expect(
      await screen.findByRole('heading', { name: 'Preferencias de notificaciones' }),
    ).toBeVisible();
    expect(await screen.findByText('Pedido enviado')).toBeVisible();
    await user.click(await screen.findByRole('checkbox', { name: /Pedido enviado/ }));
    await waitFor(() =>
      expect(content.put).toHaveBeenCalledWith('/notifications/me/preferences', {
        preferences: [{ eventKey: 'order.shipped', channel: 'email', enabled: false }],
      }),
    );
  });

  it('logout: da de baja las suscripciones push (scope session) ANTES de destruir la sesión', async () => {
    const user = userEvent.setup();
    const content = fakeContent([]);
    const order: string[] = [];
    content.post.mockImplementation(async (path: string) => {
      if (path === '/push/subscriptions/unsubscribe') order.push('unsubscribe');
      return { removed: 1 } as never;
    });
    sessionState.logout.mockImplementation(async () => {
      order.push('logout');
    });
    renderShell({ modules: [authMock.authModule], contentHttp: content.http });
    await user.click(await screen.findByRole('button', { name: /Menú de Ada Test/ }));
    await user.click(await screen.findByRole('menuitem', { name: 'Cerrar sesión' }));
    await waitFor(() => expect(order).toEqual(['unsubscribe', 'logout']));
    expect(content.post).toHaveBeenCalledWith(
      '/push/subscriptions/unsubscribe',
      { scope: 'session' },
      expect.anything(),
    );
  });

  it('logout: si la baja falla o tarda, la sesión se cierra igual', async () => {
    const user = userEvent.setup();
    const content = fakeContent([]);
    content.post.mockImplementation(async (path: string) => {
      if (path === '/push/subscriptions/unsubscribe') throw new Error('caído');
      return undefined as never;
    });
    renderShell({ modules: [authMock.authModule], contentHttp: content.http });
    await user.click(await screen.findByRole('button', { name: /Menú de Ada Test/ }));
    await user.click(await screen.findByRole('menuitem', { name: 'Cerrar sesión' }));
    await waitFor(() => expect(sessionState.logout).toHaveBeenCalled());
  });
});

describe('unsubscribeBeforeLogout', () => {
  it('no espera más del tope si el BFF no responde y nunca lanza', async () => {
    const api = { unsubscribePush: vi.fn(() => new Promise<never>(() => undefined)) };
    const started = Date.now();
    await unsubscribeBeforeLogout(api as never, 30);
    expect(Date.now() - started).toBeLessThan(500);
    const failing = { unsubscribePush: vi.fn(async () => Promise.reject(new Error('x'))) };
    await expect(unsubscribeBeforeLogout(failing as never, 30)).resolves.toBeUndefined();
  });
});
