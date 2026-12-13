import { applyBrand, brandFromConfig, defaultBrand, brands, type Brand } from '@konnectere/ui';
import { fetchJson } from '@/lib/fetch-json';
import type { AppEnv } from './env';

export type BrandSource = 'inline' | 'url' | 'default';

export interface LoadedBrand {
  brand: Brand;
  /** De dónde salió: `BRAND` inline, `BRAND_URL` o la marca predeterminada (sin config o con error). */
  source: BrandSource;
}

export interface LoadBrandOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** Marca predeterminada: la registrada en `ui` con el id `DEFAULT_BRAND` o, si no existe, `defaultBrand`. */
export function defaultBrandFor(env: Pick<AppEnv, 'DEFAULT_BRAND'>): Brand {
  return brands.find((item) => item.id === env.DEFAULT_BRAND) ?? defaultBrand;
}

function parseInline(value: string | Record<string, unknown>): unknown {
  return typeof value === 'string' ? JSON.parse(value) : value;
}

/**
 * Resuelve la marca del shell: `BRAND` (JSON inline, gana) o `BRAND_URL` (fetch con timeout), validada con
 * `brandFromConfig`. Cualquier error (red, timeout, JSON, validación) se registra y se vuelve a la marca predeterminada:
 * una marca mal configurada nunca deja la pantalla rota.
 */
export async function loadBrand(
  env: Pick<AppEnv, 'BRAND' | 'BRAND_URL' | 'DEFAULT_BRAND'>,
  options: LoadBrandOptions = {},
): Promise<LoadedBrand> {
  const fallback: LoadedBrand = { brand: defaultBrandFor(env), source: 'default' };
  try {
    if (env.BRAND !== undefined) {
      return { brand: brandFromConfig(parseInline(env.BRAND)), source: 'inline' };
    }
    if (env.BRAND_URL) {
      return { brand: brandFromConfig(await fetchJson(env.BRAND_URL, options)), source: 'url' };
    }
  } catch (error) {
    console.error('[shell] marca inválida, se usa la predeterminada', error);
  }
  return fallback;
}

/** Aplica la marca al documento (estilos, favicon, título, fuente). Si falla, aplica la predeterminada. */
export function applyBrandSafely(
  loaded: LoadedBrand,
  env: Pick<AppEnv, 'DEFAULT_BRAND'>,
): LoadedBrand {
  if (loaded.source === 'default') return loaded;
  try {
    applyBrand(loaded.brand);
    return loaded;
  } catch (error) {
    console.error('[shell] no se pudo aplicar la marca, se usa la predeterminada', error);
    const brand = defaultBrandFor(env);
    applyBrand(brand);
    return { brand, source: 'default' };
  }
}
