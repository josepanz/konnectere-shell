import { LOCALE_STORAGE_KEY, resolveLocale, type Locale, type OverridesMap } from '@konnectere/ui';
import { loadOverrides } from '@/i18n/overrides';
import { applyBrandSafely, loadBrand, type LoadedBrand } from './brand';
import type { AppEnv } from './env';

/** Idiomas incluidos en `@konnectere/ui`; `SUPPORTED_LOCALES` los reemplaza. */
const BUILT_IN_LOCALES: readonly Locale[] = ['es', 'en'];

export interface RuntimeConfig {
  /** Marca ya aplicada al documento (`applyBrand`). */
  brand: LoadedBrand;
  overrides: OverridesMap;
  supportedLocales: readonly Locale[];
  /** Idioma inicial: elección guardada, `DEFAULT_LOCALE`, `navigator.language` o `es`. */
  locale: Locale;
}

export interface LoadRuntimeConfigOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

function readStoredLocale(): string | null {
  try {
    return window.localStorage.getItem(LOCALE_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Carga en paralelo la marca (`BRAND` / `BRAND_URL`) y los overrides de textos (`I18N_OVERRIDES_URL`), aplica la marca y
 * resuelve el idioma inicial. Ningún fallo de configuración lo hace lanzar: se registra y se usan los valores por defecto.
 */
export async function loadRuntimeConfig(
  env: AppEnv,
  options: LoadRuntimeConfigOptions = {},
): Promise<RuntimeConfig> {
  const [loadedBrand, overrides] = await Promise.all([
    loadBrand(env, options),
    loadOverrides(env.I18N_OVERRIDES_URL, options),
  ]);
  const brand = applyBrandSafely(loadedBrand, env);
  const supportedLocales = env.SUPPORTED_LOCALES ?? [
    ...new Set([...BUILT_IN_LOCALES, ...Object.keys(overrides)]),
  ];
  const locale = resolveLocale({
    supported: supportedLocales,
    stored: readStoredLocale(),
    configured: env.DEFAULT_LOCALE ?? null,
    navigatorLanguages: typeof navigator === 'undefined' ? [] : (navigator.languages ?? []),
  });
  return { brand, overrides, supportedLocales, locale };
}
