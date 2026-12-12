import { describe, expect, it, vi } from 'vitest';
import { SILENT_HEADER, createApiFetch } from './api';

const problem = (status: number, title: string, detail?: string) =>
  new Response(JSON.stringify({ title, status, ...(detail ? { detail } : {}) }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });

function setup(response: () => Response | Promise<Response>) {
  const baseFetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => response());
  const onUnauthorized = vi.fn();
  const notify = vi.fn();
  const apiFetch = createApiFetch({ baseFetch: baseFetch as typeof fetch, onUnauthorized, notify });
  return { apiFetch, baseFetch, onUnauthorized, notify };
}

describe('createApiFetch', () => {
  it('un 401 fuera del flujo de auth marca la sesión como expirada', async () => {
    const { apiFetch, onUnauthorized, notify } = setup(() => problem(401, 'No autenticado'));
    const response = await apiFetch('/api/crm/v1/contacts');
    expect(response.status).toBe(401);
    expect(onUnauthorized).toHaveBeenCalledOnce();
    expect(notify).not.toHaveBeenCalled();
  });

  it.each(['/api/auth/v1/session', '/api/auth/v1/login/local', '/api/auth/v1/password/reset?x=1'])(
    'un 401 en %s es parte del flujo normal',
    async (url) => {
      const { apiFetch, onUnauthorized } = setup(() => problem(401, 'No autenticado'));
      await apiFetch(url);
      expect(onUnauthorized).not.toHaveBeenCalled();
    },
  );

  it('avisa (toast) los problem+json 5xx, 403 y 429 con título y detalle', async () => {
    const { apiFetch, notify } = setup(() =>
      problem(503, 'Servicio no disponible', 'Reintentá luego'),
    );
    await apiFetch(new URL('http://localhost/api/crm/v1/x'));
    expect(notify).toHaveBeenCalledWith({
      id: '503:Servicio no disponible',
      title: 'Servicio no disponible',
      description: 'Reintentá luego',
    });
  });

  it('usa el estado HTTP si el cuerpo no es problem+json', async () => {
    const { apiFetch, notify } = setup(
      () => new Response('<html>', { status: 502, statusText: 'Bad Gateway' }),
    );
    await apiFetch(new Request('http://localhost/api/crm/v1/x'));
    expect(notify).toHaveBeenCalledWith({ id: '502:Bad Gateway', title: 'Bad Gateway' });
  });

  it('no avisa errores de cliente (400/404/409/422): los resuelve cada módulo', async () => {
    const { apiFetch, notify } = setup(() => problem(422, 'Validación'));
    await apiFetch('/api/crm/v1/x');
    expect(notify).not.toHaveBeenCalled();
  });

  it('la cabecera silenciosa suprime el aviso y no se envía al servidor', async () => {
    const { apiFetch, baseFetch, notify } = setup(() => problem(500, 'Error interno'));
    await apiFetch('/api/content/v1/x', {
      headers: { [SILENT_HEADER]: '1', Accept: 'application/json' },
    });
    expect(notify).not.toHaveBeenCalled();
    const sent = new Headers(baseFetch.mock.calls[0]?.[1]?.headers);
    expect(sent.has(SILENT_HEADER)).toBe(false);
    expect(sent.get('Accept')).toBe('application/json');
  });

  it('avisa fallos de red y relanza; ignora abortos y modo silencioso', async () => {
    const failing = setup(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(failing.apiFetch('/api/crm/v1/x')).rejects.toThrow('Failed to fetch');
    expect(failing.notify).toHaveBeenCalledWith({
      id: 'network',
      title: 'Sin conexión con el servidor',
    });

    const aborted = setup(() => Promise.reject(new DOMException('abort', 'AbortError')));
    await expect(aborted.apiFetch('/x')).rejects.toThrow();
    expect(aborted.notify).not.toHaveBeenCalled();

    const quiet = setup(() => Promise.reject(new TypeError('net')));
    await expect(quiet.apiFetch('/x', { headers: { [SILENT_HEADER]: '1' } })).rejects.toThrow();
    expect(quiet.notify).not.toHaveBeenCalled();
  });

  it('sin init ni cabeceras pasa la petición tal cual', async () => {
    const { apiFetch, baseFetch } = setup(() => new Response('ok'));
    await apiFetch('/ok');
    expect(baseFetch).toHaveBeenCalledWith('/ok', undefined);
  });
});
