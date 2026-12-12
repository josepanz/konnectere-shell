import { describe, expect, it, vi } from 'vitest';
import type { RemoteEntry } from '@konnectere/contracts';
import { fetchRemoteRegistry, loadRemoteModules } from './remotes';

const entry = (id: string, enabled = true): RemoteEntry => ({
  id,
  url: `https://cdn.example.com/${id}/remoteEntry.js`,
  enabled,
});

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

describe('fetchRemoteRegistry', () => {
  it('valida y devuelve el registro', async () => {
    const result = await fetchRemoteRegistry('/config/remotes.json', () => json([entry('crm')]));
    expect(result.entries).toHaveLength(1);
    expect(result.failure).toBeUndefined();
  });

  it('un registro inválido, duplicado o con HTTP de error no rompe: devuelve fallo', async () => {
    const invalid = await fetchRemoteRegistry('/r.json', () =>
      json([{ id: 'X', url: 'no', enabled: 1 }]),
    );
    expect(invalid.entries).toEqual([]);
    expect(invalid.failure).toMatchObject({ id: 'remotes', reason: 'registry' });

    const duplicated = await fetchRemoteRegistry('/r.json', () => json([entry('a'), entry('a')]));
    expect(duplicated.failure?.message).toMatch(/duplicado/);

    const http = await fetchRemoteRegistry('/r.json', () => json({}, 404));
    expect(http.failure?.message).toBe('HTTP 404');

    const network = await fetchRemoteRegistry('/r.json', () =>
      Promise.reject(new Error('offline')),
    );
    expect(network.failure?.message).toBe('offline');
    const odd = await fetchRemoteRegistry('/r.json', () => Promise.reject('texto'));
    expect(odd.failure?.message).toBe('texto');
  });
});

describe('loadRemoteModules', () => {
  it('un remote caído se reporta y no impide cargar los demás', async () => {
    const good = { id: 'crm' };
    const loader = vi.fn(async (e: RemoteEntry) => {
      if (e.id === 'admin') throw new Error('remoteEntry 404');
      if (e.id === 'vacio') return undefined;
      return good;
    });
    const result = await loadRemoteModules(
      [entry('crm'), entry('admin'), entry('vacio'), entry('apagado', false)],
      loader,
    );
    expect(result.candidates).toEqual([good]);
    expect(result.failures).toEqual([
      { id: 'admin', reason: 'remote', message: 'remoteEntry 404' },
      { id: 'vacio', reason: 'remote', message: 'el remote no exporta ./module' },
    ]);
    expect(loader).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'apagado' }));
  });

  it('un remote que no responde vence por timeout', async () => {
    const result = await loadRemoteModules(
      [entry('lento')],
      () => new Promise(() => undefined),
      20,
    );
    expect(result.candidates).toEqual([]);
    expect(result.failures[0]?.message).toMatch(/timeout/);
  });

  it('un rechazo que no es Error se serializa', async () => {
    const result = await loadRemoteModules([entry('x')], () => Promise.reject('caído'));
    expect(result.failures[0]?.message).toBe('caído');
  });
});
