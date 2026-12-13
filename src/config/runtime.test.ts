import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCALE_STORAGE_KEY } from '@konnectere/ui';
import { parseRuntimeEnv } from './env';
import { loadRuntimeConfig } from './runtime';
import type { AppEnv } from './env';

const makeEnv = (runtime: Record<string, unknown> = {}): AppEnv => ({
  ...parseRuntimeEnv(runtime),
  BASE_URL: '/',
  MOCKS: false,
  DEV: false,
});

const response = (body: unknown): Response => new Response(JSON.stringify(body));

beforeEach(() => {
  window.localStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-US']);
});

afterEach(() => {
  vi.restoreAllMocks();
  document.head.querySelectorAll('[data-knx-brand-style]').forEach((node) => node.remove());
});

describe('loadRuntimeConfig', () => {
  it('sin config: marca por defecto, es/en y el idioma del navegador si está soportado', async () => {
    const config = await loadRuntimeConfig(makeEnv());
    expect(config.brand.source).toBe('default');
    expect(config.supportedLocales).toEqual(['es', 'en']);
    expect(config.locale).toBe('en');
  });

  it('DEFAULT_LOCALE gana sobre el navegador y la elección guardada gana sobre DEFAULT_LOCALE', async () => {
    expect((await loadRuntimeConfig(makeEnv({ DEFAULT_LOCALE: 'es' }))).locale).toBe('es');
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
    expect((await loadRuntimeConfig(makeEnv({ DEFAULT_LOCALE: 'es' }))).locale).toBe('en');
  });

  it('SUPPORTED_LOCALES restringe y los idiomas de los overrides se suman a los incluidos', async () => {
    expect(
      (await loadRuntimeConfig(makeEnv({ SUPPORTED_LOCALES: 'es', DEFAULT_LOCALE: 'en' }))).locale,
    ).toBe('es');
    const fetchImpl = vi.fn(async () => response({ pt: { shell: { 'nav.home': 'Início' } } }));
    const config = await loadRuntimeConfig(makeEnv({ I18N_OVERRIDES_URL: '/i.json' }), {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(config.supportedLocales).toEqual(['es', 'en', 'pt']);
    expect(config.overrides.pt?.shell?.['nav.home']).toBe('Início');
  });

  it('aplica la marca de la config al documento antes de devolver', async () => {
    const config = await loadRuntimeConfig(
      makeEnv({ BRAND: { id: 'acme', name: 'Acme', title: 'Acme Portal' } }),
    );
    expect(config.brand.source).toBe('inline');
    expect(document.documentElement.getAttribute('data-knx-brand')).toBe('acme');
    expect(document.title).toBe('Acme Portal');
  });

  it('marca y overrides rotos no impiden arrancar', async () => {
    const fetchImpl = vi.fn(async () => new Response('', { status: 500 }));
    const config = await loadRuntimeConfig(
      makeEnv({ BRAND_URL: '/b.json', I18N_OVERRIDES_URL: '/i.json' }),
      { fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(config.brand.source).toBe('default');
    expect(config.overrides).toEqual({});
  });
});
