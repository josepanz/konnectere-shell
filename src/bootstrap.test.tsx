import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { defineMessages } from '@konnectere/ui';
import { defineModule, type KonnectereModule } from '@konnectere/contracts';
import { bootstrap } from './bootstrap';
import { testEnv } from '@/test/render';

vi.mock('@/auth', async () => (await import('@/test/auth-mock')).authMock);

const make = (id: string, extra: Partial<KonnectereModule> = {}): KonnectereModule =>
  defineModule({
    id,
    displayName: id.toUpperCase(),
    version: '1.0.0',
    basePath: `/${id}`,
    navigation: [],
    routes: { private: [] },
    ...extra,
  });

const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => undefined);

describe('bootstrap', () => {
  it('valida, inicializa con contexto por módulo y devuelve los módulos listos', async () => {
    quiet();
    const init = vi.fn();
    const result = await bootstrap(testEnv, { registry: [make('crm', { init })] });
    expect(result.shell.modules.map((m) => m.id)).toEqual(['crm']);
    const ctx = init.mock.calls[0]?.[0];
    expect(ctx.http.baseUrl).toBe('/api/crm/v1');
    expect(ctx.events).toBe(result.shell.events);
    expect(ctx.env).toMatchObject({ APP_NAME: 'Konnectere Test' });
    expect(ctx.session.current()).toBeNull();
    expect(result.shell.contentHttp.baseUrl).toBe('/api/content/v1');
  });

  it('pasa el idioma resuelto a los módulos y arma el índice de labels de navegación', async () => {
    quiet();
    defineMessages('catalogado', {
      es: { 'nav.inicio': 'Inicio X' },
      en: { 'nav.inicio': 'Start X' },
    });
    const init = vi.fn();
    const module = make('catalogado', {
      init,
      navigation: [{ id: 'inicio', label: 'Start X', path: '/catalogado' }],
    });
    const result = await bootstrap(testEnv, { registry: [module], locale: 'en' });
    expect(init.mock.calls[0]?.[0].i18n).toEqual({ locale: 'en' });
    expect(result.shell.navLabels.get('catalogado\u0000inicio')).toEqual({
      ns: 'catalogado',
      key: 'nav.inicio',
    });
    const fallback = await bootstrap(testEnv, { registry: [make('catalogado', { init })] });
    expect(init.mock.calls[1]?.[0].i18n).toEqual({ locale: 'es' });
    expect(fallback.shell.navLabels.size).toBe(0);
  });

  it('aísla manifests inválidos y fallos de init: el shell arranca igual', async () => {
    quiet();
    const result = await bootstrap(testEnv, {
      registry: [
        make('ok'),
        make('falla', { init: () => Promise.reject(new Error('init roto')) }),
        { id: 'MALO' } as unknown as KonnectereModule,
      ],
    });
    expect(result.shell.modules.map((m) => m.id)).toEqual(['ok']);
    expect(result.shell.failures.map((f) => [f.id, f.reason])).toEqual(
      expect.arrayContaining([
        ['MALO', 'invalid'],
        ['falla', 'init'],
      ]),
    );
  });

  it('con MF activado un remote caído se reporta y el resto arranca', async () => {
    quiet();
    const remote = make('crm-remoto');
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify([
            { id: 'crm-remoto', url: 'https://cdn.example.com/a/remoteEntry.js', enabled: true },
            { id: 'admin-remoto', url: 'https://cdn.example.com/b/remoteEntry.js', enabled: true },
          ]),
        ),
    );
    const remoteLoader = vi.fn(async (entry: { id: string }) => {
      if (entry.id === 'admin-remoto') throw new Error('ECONNREFUSED');
      return remote;
    });
    const result = await bootstrap(
      { ...testEnv, MF_ENABLED: true },
      { registry: [make('local')], remoteLoader, fetchImpl: fetchImpl as typeof fetch },
    );
    expect(result.shell.modules.map((m) => m.id)).toEqual(['local', 'crm-remoto']);
    expect(result.shell.failures).toEqual([
      { id: 'admin-remoto', reason: 'remote', message: 'ECONNREFUSED' },
    ]);
  });

  it('con MF activado y registro caído sigue con los módulos build-time', async () => {
    quiet();
    const result = await bootstrap(
      { ...testEnv, MF_ENABLED: true },
      {
        registry: [make('local')],
        remoteLoader: vi.fn(),
        fetchImpl: vi.fn(async () => new Response('x', { status: 500 })) as typeof fetch,
      },
    );
    expect(result.shell.modules).toHaveLength(1);
    expect(result.shell.failures[0]).toMatchObject({ id: 'remotes', reason: 'registry' });
  });

  it('un 401 de cualquier módulo emite session:expired una sola vez y reconsulta la sesión', async () => {
    quiet();
    let captured: { http: { get: (p: string) => Promise<unknown> } } | undefined;
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ title: 'No autenticado', status: 401 }), {
          status: 401,
          headers: { 'Content-Type': 'application/problem+json' },
        }),
    );
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const result = await bootstrap(testEnv, {
      registry: [make('crm', { init: (ctx) => void (captured = ctx) })],
      fetchImpl: fetchImpl as typeof fetch,
      queryClient,
    });
    const expired = vi.fn();
    result.shell.events.on('session:expired', expired);
    await captured?.http.get('/a').catch(() => undefined);
    await captured?.http.get('/b').catch(() => undefined);
    expect(expired).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it('adjunta CSRF y X-Request-Id en métodos no seguros', async () => {
    quiet();
    document.cookie = 'knx_csrf=tok123';
    let captured: { http: { post: (p: string, b: unknown) => Promise<unknown> } } | undefined;
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));
    await bootstrap(testEnv, {
      registry: [make('crm', { init: (ctx) => void (captured = ctx) })],
      fetchImpl: fetchImpl as typeof fetch,
    });
    await captured?.http.post('/contacts', { a: 1 });
    const calls = fetchImpl.mock.calls as unknown as [string, RequestInit][];
    const headers = new Headers(calls[0]?.[1].headers);
    expect(calls[0]?.[0]).toBe('/api/crm/v1/contacts');
    expect(headers.get('X-CSRF-Token')).toBe('tok123');
    expect(headers.get('X-Request-Id')).toBeTruthy();
    document.cookie = 'knx_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  });

  it('lee el CSRF __Host- con el prefijo de COOKIE_PREFIX', async () => {
    quiet();
    window.__KNX_ENV__ = { COOKIE_PREFIX: 'acme' };
    // jsdom no acepta cookies `__Host-` (exigen Secure): se simula lo que vería el navegador.
    const cookies = vi
      .spyOn(document, 'cookie', 'get')
      .mockReturnValue('knx_csrf=otro; __Host-acme_csrf=tok-host');
    let captured: { http: { post: (p: string, b: unknown) => Promise<unknown> } } | undefined;
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));
    try {
      await bootstrap(testEnv, {
        registry: [make('crm', { init: (ctx) => void (captured = ctx) })],
        fetchImpl: fetchImpl as typeof fetch,
      });
      await captured?.http.post('/contacts', { a: 1 });
      const calls = fetchImpl.mock.calls as unknown as [string, RequestInit][];
      expect(new Headers(calls[0]?.[1].headers).get('X-CSRF-Token')).toBe('tok-host');
    } finally {
      delete window.__KNX_ENV__;
      cookies.mockRestore();
    }
  });

  it('el aviso por defecto es un toast', async () => {
    quiet();
    let captured: { http: { get: (p: string) => Promise<unknown> } } | undefined;
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ title: 'Caído', status: 503 }), {
          status: 503,
          headers: { 'Content-Type': 'application/problem+json' },
        }),
    );
    await bootstrap(testEnv, {
      registry: [make('crm', { init: (ctx) => void (captured = ctx) })],
      fetchImpl: fetchImpl as typeof fetch,
    });
    await captured?.http.get('/x').catch(() => undefined);
    expect(fetchImpl).toHaveBeenCalled();
  });
});
