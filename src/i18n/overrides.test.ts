import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadOverrides, parseOverrides } from './overrides';

afterEach(() => vi.restoreAllMocks());

describe('parseOverrides', () => {
  it('acepta { idioma: { namespace: { clave: texto } } }', () => {
    const { overrides, ignored } = parseOverrides({
      es: { crm: { 'nav.contacts': 'Clientes' }, shell: { 'nav.home': 'Portada' } },
      en: { crm: { 'nav.contacts': 'Customers' } },
    });
    expect(ignored).toEqual([]);
    expect(overrides.es?.crm).toEqual({ 'nav.contacts': 'Clientes' });
    expect(overrides.en?.crm?.['nav.contacts']).toBe('Customers');
  });

  it('descarta lo que no tiene forma válida y lo reporta', () => {
    const { overrides, ignored } = parseOverrides({
      es: { crm: { ok: 'sí', mal: 3 }, roto: 'texto' },
      en: 'x',
    });
    expect(overrides).toEqual({ es: { crm: { ok: 'sí' } } });
    expect(ignored.sort()).toEqual(['en', 'es.crm.mal', 'es.roto']);
  });

  it('lanza si la raíz no es un objeto', () => {
    expect(() => parseOverrides([])).toThrow(/objeto/);
    expect(() => parseOverrides('x')).toThrow(/objeto/);
  });
});

describe('loadOverrides', () => {
  it('sin URL devuelve {}', async () => {
    expect(await loadOverrides(undefined)).toEqual({});
  });

  it('descarga y valida', async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ es: { shell: { 'nav.home': 'Portada' } } })),
    ) as unknown as typeof fetch;
    expect(await loadOverrides('/config/i18n.json', { fetchImpl })).toEqual({
      es: { shell: { 'nav.home': 'Portada' } },
    });
  });

  it('ante cualquier error registra y devuelve {}', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const cases: (typeof fetch)[] = [
      (async () => new Response('', { status: 404 })) as typeof fetch,
      (async () => new Response('no json')) as typeof fetch,
      (async () => new Response('[1]')) as typeof fetch,
    ];
    for (const fetchImpl of cases) {
      expect(await loadOverrides('/x.json', { fetchImpl })).toEqual({});
    }
    expect(error).toHaveBeenCalledTimes(3);
  });
});
