import { screen, waitFor, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from '@konnectere/ui';
import type { HttpClient } from '@konnectere/contracts';
import { renderShell, makeHttp } from '@/test/render';
import { authMock, setSession } from '@/test/auth-mock';
import { resolveNotificationLink } from './NotificationsPanel';
import type { AppNotification } from './types';

vi.mock('@/auth', async () => (await import('@/test/auth-mock')).authMock);

class FakeEventSource {
  static last: FakeEventSource | undefined;
  readyState = 1;
  onopen: (() => void) | null = null;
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

function fakeContent(initial: AppNotification[], pageSize = 2) {
  let items = [...initial];
  const get = vi.fn(async (path: string, options?: { query?: Record<string, unknown> }) => {
    if (path === '/notifications/me/unread-count') {
      return { count: items.filter((n) => !n.readAt).length };
    }
    if (path === '/notifications/me') {
      const unread = options?.query?.unread === true;
      const offset = Number(options?.query?.cursor ?? 0);
      const all = items.filter((n) => !unread || !n.readAt);
      return {
        items: all.slice(offset, offset + pageSize),
        nextCursor: offset + pageSize < all.length ? String(offset + pageSize) : null,
      };
    }
    if (path === '/push/vapid-public-key') return { key: null };
    throw new Error(`ruta no mockeada ${path}`);
  });
  const post = vi.fn(async (path: string) => {
    if (path.endsWith('/read-all')) items = items.map((n) => ({ ...n, readAt: 'ahora' }));
    else {
      const id = path.split('/')[3];
      items = items.map((n) => (n.id === id ? { ...n, readAt: 'ahora' } : n));
    }
    return undefined;
  });
  const del = vi.fn(async (path: string) => {
    items = items.filter((n) => n.id !== path.split('/')[3]);
    return undefined;
  });
  const http = makeHttp({
    get: get as unknown as HttpClient['get'],
    post: post as unknown as HttpClient['post'],
    delete: del as unknown as HttpClient['delete'],
  });
  return { http, get, post, del };
}

beforeEach(() => {
  setSession(['platform:admin']);
  vi.stubGlobal('EventSource', FakeEventSource);
  FakeEventSource.last = undefined;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('centro de notificaciones', () => {
  it('oculta la campana, sin errores ruidosos, si el BFF de contenido no responde', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderShell({ modules: [authMock.authModule] });
    await screen.findByRole('navigation', { name: 'Navegación principal' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole('button', { name: /Notificaciones/ })).not.toBeInTheDocument();
    expect(FakeEventSource.last).toBeUndefined();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('muestra el contador, lo actualiza por SSE y avisa con toast cuando llega una notificación', async () => {
    const { http } = fakeContent([note('1'), note('2'), note('3', { readAt: 'x' })]);
    const info = vi.spyOn(toast, 'info').mockImplementation(() => 'id');
    const { events } = renderShell({ modules: [authMock.authModule], contentHttp: http });
    const counts: number[] = [];
    events.on('notifications:unread-count', ({ count }) => counts.push(count));
    expect(
      await screen.findByRole('button', { name: 'Notificaciones (2 sin leer)' }),
    ).toBeVisible();
    await waitFor(() => expect(FakeEventSource.last).toBeDefined());
    expect(FakeEventSource.last?.url).toBe('/api/content/v1/notifications/me/stream');
    expect(FakeEventSource.last?.init).toEqual({ withCredentials: true });

    const received: string[] = [];
    events.on('notifications:received', (n) => received.push(n.id));
    FakeEventSource.last?.emit('notification.created', note('9', { title: 'Alerta nueva' }));
    expect(
      await screen.findByRole('button', { name: 'Notificaciones (3 sin leer)' }),
    ).toBeVisible();
    expect(info).toHaveBeenCalledWith(
      'Alerta nueva',
      expect.objectContaining({ description: 'Cuerpo 9' }),
    );
    expect(received).toEqual(['9']);

    FakeEventSource.last?.emit('unread-count', { count: 7 });
    expect(
      await screen.findByRole('button', { name: 'Notificaciones (7 sin leer)' }),
    ).toBeVisible();
    expect(counts).toContain(7);
  });

  it('lista, marca leída, marca todas, borra, filtra y pagina', async () => {
    const user = userEvent.setup();
    const content = fakeContent([note('1'), note('2'), note('3', { readAt: 'x' })]);
    renderShell({ modules: [authMock.authModule], contentHttp: content.http });
    await user.click(await screen.findByRole('button', { name: /Notificaciones \(2 sin leer\)/ }));
    const panel = await screen.findByRole('dialog');
    expect(await within(panel).findByText('Título 1')).toBeVisible();
    expect(within(panel).queryByText('Título 3')).not.toBeInTheDocument();

    // paginación
    await user.click(within(panel).getByRole('button', { name: 'Cargar más' }));
    expect(await within(panel).findByText('Título 3')).toBeVisible();
    expect(within(panel).queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();

    // marcar una como leída
    await user.click(within(panel).getByText('Título 1'));
    await waitFor(() =>
      expect(content.post).toHaveBeenCalledWith(
        '/notifications/me/1/read',
        undefined,
        expect.anything(),
      ),
    );
    expect(
      await screen.findByRole('button', { name: 'Notificaciones (1 sin leer)', hidden: true }),
    ).toBeVisible();

    // borrar
    await user.click(
      within(panel).getByRole('button', { name: 'Eliminar notificación: Título 2' }),
    );
    await waitFor(() =>
      expect(content.del).toHaveBeenCalledWith('/notifications/me/2', expect.anything()),
    );
    await waitFor(() => expect(within(panel).queryByText('Título 2')).not.toBeInTheDocument());

    // marcar todas
    await user.click(within(panel).getByRole('button', { name: 'Marcar todas como leídas' }));
    await waitFor(() =>
      expect(content.post).toHaveBeenCalledWith(
        '/notifications/me/read-all',
        undefined,
        expect.anything(),
      ),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Notificaciones', hidden: true }),
      ).toBeInTheDocument(),
    );

    // filtro sólo sin leer
    await user.click(within(panel).getByRole('switch', { name: 'Sólo sin leer' }));
    expect(await within(panel).findByText('No hay notificaciones sin leer')).toBeVisible();
    expect(content.get).toHaveBeenCalledWith(
      '/notifications/me',
      expect.objectContaining({ query: expect.objectContaining({ unread: true }) }),
    );
  });

  it('un enlace interno navega y cierra el panel; el estado vacío y el error se muestran', async () => {
    const user = userEvent.setup();
    const content = fakeContent([note('1', { link: '/about' })]);
    const { router } = renderShell({ modules: [authMock.authModule], contentHttp: content.http });
    await user.click(await screen.findByRole('button', { name: /Notificaciones/ }));
    await user.click(await screen.findByText('Título 1'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/about'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('un enlace externo se abre con noopener', async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const content = fakeContent([note('1', { link: 'https://example.com/x', readAt: 'x' })]);
    renderShell({ modules: [authMock.authModule], contentHttp: content.http });
    // la campana existe aunque no haya sin leer
    await user.click(await screen.findByRole('button', { name: 'Notificaciones' }));
    await user.click(await screen.findByText('Título 1'));
    expect(open).toHaveBeenCalledWith('https://example.com/x', '_blank', 'noopener,noreferrer');
  });

  it('muestra error recuperable si falla la lista', async () => {
    const user = userEvent.setup();
    const content = fakeContent([note('1')]);
    const original = content.get.getMockImplementation()!;
    let failList = true;
    content.get.mockImplementation(async (path, options) => {
      if (path === '/notifications/me' && failList) throw new Error('boom');
      return original(path, options);
    });
    renderShell({ modules: [authMock.authModule], contentHttp: content.http });
    await user.click(await screen.findByRole('button', { name: /Notificaciones/ }));
    expect(await screen.findByText('No se pudieron cargar las notificaciones')).toBeVisible();
    failList = false;
    await user.click(screen.getByRole('button', { name: /Reintentar/ }));
    expect(await screen.findByText('Título 1')).toBeVisible();
  });

  it('un evento notification.read actualiza la lista abierta', async () => {
    const user = userEvent.setup();
    const content = fakeContent([note('1')]);
    renderShell({ modules: [authMock.authModule], contentHttp: content.http });
    await user.click(await screen.findByRole('button', { name: /Notificaciones/ }));
    const item = (await screen.findByText('Título 1')).closest('li');
    expect(item).toHaveAttribute('data-unread', 'true');
    FakeEventSource.last?.emit('notification.read', { id: '1' });
    await waitFor(() => expect(item).not.toHaveAttribute('data-unread'));
  });
});

describe('resolveNotificationLink', () => {
  it('sólo admite rutas internas o http(s)', () => {
    expect(resolveNotificationLink(undefined)).toBeNull();
    expect(resolveNotificationLink('/crm/1')).toEqual({ internal: '/crm/1' });
    expect(resolveNotificationLink('//evil.example')).toBeNull();
    expect(resolveNotificationLink('javascript:alert(1)')).toBeNull();
    expect(resolveNotificationLink('no es url')).toBeNull();
    expect(resolveNotificationLink('https://example.com/a')).toEqual({
      external: 'https://example.com/a',
    });
  });
});
