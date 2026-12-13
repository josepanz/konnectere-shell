import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BRAND_STYLE_ATTRIBUTE, brandFromConfig, defaultBrand } from '@konnectere/ui';
import { parseOverrides } from '@/i18n/overrides';
import { applyBrandSafely, defaultBrandFor, loadBrand } from './brand';

const acme = {
  id: 'acme',
  name: 'Acme',
  title: 'Acme Portal',
  logoUrl: 'https://cdn.example.com/logo.svg',
  light: { primary: 'oklch(0.55 0.2 260)' },
};

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  document.head.querySelectorAll(`[${BRAND_STYLE_ATTRIBUTE}]`).forEach((node) => node.remove());
  document.documentElement.removeAttribute('data-knx-brand');
});

describe('loadBrand', () => {
  it('sin BRAND ni BRAND_URL usa la marca predeterminada', async () => {
    const result = await loadBrand({ DEFAULT_BRAND: 'default' });
    expect(result.source).toBe('default');
    expect(result.brand.id).toBe(defaultBrand.id);
  });

  it('DEFAULT_BRAND desconocida cae en la marca por defecto de ui', () => {
    expect(defaultBrandFor({ DEFAULT_BRAND: 'no-existe' }).id).toBe(defaultBrand.id);
  });

  it('BRAND inline (objeto) se valida y mapea logoUrl a logo', async () => {
    const result = await loadBrand({ DEFAULT_BRAND: 'default', BRAND: acme });
    expect(result.source).toBe('inline');
    expect(result.brand).toMatchObject({ id: 'acme', logo: acme.logoUrl, title: 'Acme Portal' });
  });

  it('BRAND inline como texto JSON (variable de entorno del contenedor)', async () => {
    const result = await loadBrand({ DEFAULT_BRAND: 'default', BRAND: JSON.stringify(acme) });
    expect(result.source).toBe('inline');
    expect(result.brand.id).toBe('acme');
  });

  it('BRAND_URL descarga el JSON con fetch', async () => {
    const fetchImpl = vi.fn(async () => json(acme)) as unknown as typeof fetch;
    const result = await loadBrand(
      { DEFAULT_BRAND: 'default', BRAND_URL: '/config/brand.json' },
      { fetchImpl },
    );
    expect(fetchImpl).toHaveBeenCalledWith('/config/brand.json', expect.any(Object));
    expect(result).toMatchObject({ source: 'url', brand: { id: 'acme' } });
  });

  it('si hay BRAND y BRAND_URL gana BRAND y no se descarga nada', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const result = await loadBrand(
      { DEFAULT_BRAND: 'default', BRAND: acme, BRAND_URL: '/config/brand.json' },
      { fetchImpl },
    );
    expect(result.source).toBe('inline');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('marca inválida: registra el error y vuelve a la predeterminada', async () => {
    const result = await loadBrand({
      DEFAULT_BRAND: 'default',
      BRAND: { id: 'Acme!', name: 'x', light: { primary: 'red; } body { display:none' } },
    });
    expect(result.source).toBe('default');
    expect(console.error).toHaveBeenCalled();
  });

  it('JSON inline ilegible: fallback', async () => {
    expect((await loadBrand({ DEFAULT_BRAND: 'default', BRAND: '{no es json' })).source).toBe(
      'default',
    );
  });

  it('BRAND_URL con error HTTP, de red o JSON inválido: fallback', async () => {
    const attempts: (typeof fetch)[] = [
      (async () => json({}, 500)) as typeof fetch,
      (async () => {
        throw new TypeError('network');
      }) as typeof fetch,
      (async () => new Response('<html>', { status: 200 })) as typeof fetch,
      (async () => json({ id: 'sin-nombre' })) as typeof fetch,
    ];
    for (const fetchImpl of attempts) {
      const result = await loadBrand(
        { DEFAULT_BRAND: 'default', BRAND_URL: '/b.json' },
        { fetchImpl },
      );
      expect(result.source).toBe('default');
    }
  });

  it('BRAND_URL que no responde: timeout y fallback', async () => {
    const fetchImpl = ((_url: string, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('abort', 'AbortError')),
        );
      })) as unknown as typeof fetch;
    const result = await loadBrand(
      { DEFAULT_BRAND: 'default', BRAND_URL: '/b.json' },
      { fetchImpl, timeoutMs: 20 },
    );
    expect(result.source).toBe('default');
    expect(String(vi.mocked(console.error).mock.calls[0]?.[1])).toMatch(/timeout/);
  });
});

describe('applyBrandSafely', () => {
  it('aplica estilos, título y data-knx-brand de la marca de la config', async () => {
    const loaded = await loadBrand({ DEFAULT_BRAND: 'default', BRAND: acme });
    applyBrandSafely(loaded, { DEFAULT_BRAND: 'default' });
    expect(document.documentElement.getAttribute('data-knx-brand')).toBe('acme');
    expect(document.title).toBe('Acme Portal');
    expect(document.querySelector(`style[${BRAND_STYLE_ATTRIBUTE}]`)?.textContent).toContain(
      'oklch(0.55 0.2 260)',
    );
  });

  it('con la marca predeterminada no toca el documento', () => {
    const result = applyBrandSafely(
      { brand: defaultBrand, source: 'default' },
      { DEFAULT_BRAND: 'default' },
    );
    expect(result.source).toBe('default');
    expect(document.querySelector(`style[${BRAND_STYLE_ATTRIBUTE}]`)).toBeNull();
  });

  it('si applyBrand falla (marca armada a mano), aplica la predeterminada', () => {
    const unsafe = { id: 'x', name: 'X', light: { primary: 'red; }' } };
    const result = applyBrandSafely(
      { brand: unsafe as never, source: 'inline' },
      { DEFAULT_BRAND: 'default' },
    );
    expect(result.source).toBe('default');
    expect(console.error).toHaveBeenCalled();
  });
});

describe('ejemplos de la guía (k8s/examples/branding)', () => {
  const read = (file: string): unknown =>
    JSON.parse(readFileSync(resolve(process.cwd(), 'k8s/examples/branding', file), 'utf8'));

  it('brand.json pasa la validación estricta', () => {
    expect(brandFromConfig(read('brand.json')).id).toBe('acme');
  });

  it('i18n-overrides.json tiene la forma esperada y sin entradas ignoradas', () => {
    const { overrides, ignored } = parseOverrides(read('i18n-overrides.json'));
    expect(ignored).toEqual([]);
    expect(overrides.es?.crm?.['nav.contacts']).toBe('Clientes');
  });
});
