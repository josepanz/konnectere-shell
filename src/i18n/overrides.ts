import type { OverridesMap } from '@konnectere/ui';
import { fetchJson } from '@/lib/fetch-json';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Valida el JSON de overrides `{ [idioma]: { [namespace]: { clave: texto } } }`. Descarta (y reporta en `ignored`) lo que
 * no tenga esa forma, así un override mal escrito nunca rompe el arranque. Lanza si la raíz no es un objeto.
 */
export function parseOverrides(input: unknown): { overrides: OverridesMap; ignored: string[] } {
  if (!isRecord(input)) {
    throw new Error(
      'los overrides deben ser un objeto { idioma: { namespace: { clave: texto } } }',
    );
  }
  const overrides: Record<string, Record<string, Record<string, string>>> = {};
  const ignored: string[] = [];
  for (const [locale, namespaces] of Object.entries(input)) {
    if (!isRecord(namespaces)) {
      ignored.push(locale);
      continue;
    }
    for (const [ns, entries] of Object.entries(namespaces)) {
      const texts = isRecord(entries)
        ? onlyStrings(entries, `${locale}.${ns}`, ignored)
        : undefined;
      if (!texts) {
        ignored.push(`${locale}.${ns}`);
      } else if (Object.keys(texts).length > 0) {
        overrides[locale] = { ...overrides[locale], [ns]: texts };
      }
    }
  }
  return { overrides, ignored };
}

/** Entradas con texto; las demás se reportan en `ignored` con su ruta. */
function onlyStrings(
  entries: Record<string, unknown>,
  path: string,
  ignored: string[],
): Record<string, string> {
  const texts: Record<string, string> = {};
  for (const [key, text] of Object.entries(entries)) {
    if (typeof text === 'string') texts[key] = text;
    else ignored.push(`${path}.${key}`);
  }
  return texts;
}

export interface LoadOverridesOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** Descarga `I18N_OVERRIDES_URL`. Cualquier fallo (red, timeout, JSON, forma) se registra y devuelve `{}`. */
export async function loadOverrides(
  url: string | undefined,
  options: LoadOverridesOptions = {},
): Promise<OverridesMap> {
  if (!url) return {};
  try {
    const { overrides, ignored } = parseOverrides(await fetchJson(url, options));
    if (ignored.length > 0) {
      console.warn(`[shell] overrides de i18n ignorados (forma inválida): ${ignored.join(', ')}`);
    }
    return overrides;
  } catch (error) {
    console.error(
      '[shell] no se pudieron cargar los overrides de i18n, se usan los textos base',
      error,
    );
    return {};
  }
}
