import { z } from 'zod';
import { COOKIE_PREFIX_PATTERN } from '@konnectere/contracts';

/** Booleano que admite `true`/`false` en texto (las variables de entorno llegan como string). */
const booleanish = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((value) => value === true || value === 'true');

const emptyToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

/** Código de idioma BCP-47 simple: `es`, `en`, `pt-BR`. */
const localeSchema = z.string().regex(/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/, 'idioma inválido');

/** Lista CSV (`es,en,pt-BR`) o arreglo; ignora espacios y vacíos. */
const localeList = z.preprocess(
  (value) =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
      : emptyToUndefined(value),
  z.array(localeSchema).min(1).optional(),
);

export const envSchema = z.object({
  APP_NAME: z.preprocess(emptyToUndefined, z.string().min(1).default('Konnectere')),
  DEFAULT_BRAND: z.preprocess(emptyToUndefined, z.string().min(1).default('default')),
  /** Marca propia: JSON inline (objeto, o texto JSON si viene de una variable de entorno). Gana sobre `BRAND_URL`. */
  BRAND: z.preprocess(
    emptyToUndefined,
    z.union([z.string(), z.record(z.string(), z.unknown())]).optional(),
  ),
  /** URL de un JSON de marca (se descarga al arrancar, con timeout). */
  BRAND_URL: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  /** Idioma inicial; sin valor se usa `navigator.language` si está soportado y, si no, `es`. */
  DEFAULT_LOCALE: z.preprocess(emptyToUndefined, localeSchema.optional()),
  /** Idiomas seleccionables (CSV). Por defecto: `es`, `en` y los de los overrides. */
  SUPPORTED_LOCALES: localeList,
  /** URL de un JSON `{ [idioma]: { [namespace]: { clave: texto } } }` para renombrar textos sin recompilar. */
  I18N_OVERRIDES_URL: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  MF_ENABLED: z.preprocess(emptyToUndefined, booleanish.default(false)),
  REMOTES_URL: z.preprocess(emptyToUndefined, z.string().min(1).default('/config/remotes.json')),
  SENTRY_DSN: z.preprocess(emptyToUndefined, z.url().optional()),
  ENVIRONMENT: z.preprocess(emptyToUndefined, z.string().min(1).default('development')),
  /**
   * Prefijo de las cookies de sesión/CSRF (`<prefijo>_sid`, `__Host-<prefijo>_csrf`), igual al `COOKIE_PREFIX` de los
   * BFFs. Lo lee `readCsrfToken()` de `@konnectere/contracts` desde `window.__KNX_ENV__`; sin valor se usa `knx`.
   */
  COOKIE_PREFIX: z.preprocess(
    emptyToUndefined,
    z.string().regex(COOKIE_PREFIX_PATTERN, 'prefijo de cookies inválido').optional(),
  ),
});

export type RuntimeEnv = z.infer<typeof envSchema>;

/** Entorno completo del shell: config runtime validada + datos de build. */
export interface AppEnv extends RuntimeEnv {
  /** Base path de la app (build-time), siempre con `/` final. */
  BASE_URL: string;
  /** `true` si se corre con MSW (`VITE_MOCKS=true`). */
  MOCKS: boolean;
  /** `true` en `vite dev`. */
  DEV: boolean;
}

export class EnvError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`Configuración inválida: ${issues.join('; ')}`);
    this.name = 'EnvError';
    this.issues = issues;
  }
}

/** Valida la config runtime (`window.__KNX_ENV__`). Lanza `EnvError` con el detalle por variable. */
export function parseRuntimeEnv(source: unknown): RuntimeEnv {
  const result = envSchema.safeParse(source ?? {});
  if (!result.success) {
    throw new EnvError(
      result.error.issues.map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`),
    );
  }
  return result.data;
}

/**
 * Única lectura de `import.meta.env` permitida en el proyecto. En producción la fuente de verdad es
 * `window.__KNX_ENV__` (generado por el contenedor); `import.meta.env` sólo aporta datos de build y
 * overrides de desarrollo.
 *
 * Precedencia: en `vite dev`, `VITE_MF_ENABLED` / `VITE_REMOTES_URL` (si están definidas) ganan sobre
 * `env.js`, para poder probar Module Federation sin editar el archivo versionado. En un build de
 * producción `import.meta.env.DEV` es `false` y sólo cuenta la config runtime.
 */
export function readEnv(runtime: unknown = window.__KNX_ENV__): AppEnv {
  const meta = import.meta.env;
  const base = String(meta.BASE_URL || '/');
  const devOverrides: Record<string, unknown> = meta.DEV
    ? { MF_ENABLED: meta.VITE_MF_ENABLED, REMOTES_URL: meta.VITE_REMOTES_URL }
    : {};
  const merged = { ...(isRecord(runtime) ? runtime : {}), ...stripUndefined(devOverrides) };
  return {
    ...parseRuntimeEnv(merged),
    BASE_URL: base.endsWith('/') ? base : `${base}/`,
    MOCKS: meta.VITE_MOCKS === 'true',
    DEV: Boolean(meta.DEV),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function stripUndefined(value: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined));
}

/** Subconjunto público que se entrega a los módulos en `ModuleContext.env`. */
export function toModuleEnv(env: AppEnv): Readonly<Record<string, string>> {
  return Object.freeze({
    APP_NAME: env.APP_NAME,
    DEFAULT_BRAND: env.DEFAULT_BRAND,
    ENVIRONMENT: env.ENVIRONMENT,
    BASE_URL: env.BASE_URL,
  });
}
