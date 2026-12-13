import { QueryClient } from '@tanstack/react-query';
import {
  createFetchHttpClient,
  type EventBus,
  type KonnectereModule,
  type ModuleContext,
  type SessionReader,
} from '@konnectere/contracts';
import { toModuleEnv, type AppEnv } from '@/config/env';

export interface ContextServices {
  env: AppEnv;
  events: EventBus;
  session: SessionReader;
  /** `fetch` con las políticas globales (401, problem+json -> aviso). */
  apiFetch: typeof fetch;
  /** Idioma inicial que reciben los módulos en `ctx.i18n.locale` (por defecto `es`). */
  locale?: string;
}

/** Contexto que recibe `init(ctx)` de cada módulo: HTTP propio (`/api/<id>/v1`), bus y sesión compartidos. */
export function createModuleContext(moduleId: string, services: ContextServices): ModuleContext {
  return {
    http: createFetchHttpClient({ moduleId, fetch: services.apiFetch }),
    env: toModuleEnv(services.env),
    events: services.events,
    session: services.session,
    i18n: { locale: services.locale ?? 'es' },
  };
}

/** Ejecuta `init` de cada módulo aislando fallos: el que falla se excluye y se reporta. */
export async function initModules(
  modules: readonly KonnectereModule[],
  services: ContextServices,
  timeoutMs = 10_000,
): Promise<{ ready: KonnectereModule[]; failed: { module: KonnectereModule; error: unknown }[] }> {
  const ready: KonnectereModule[] = [];
  const failed: { module: KonnectereModule; error: unknown }[] = [];
  await Promise.all(
    modules.map(async (module) => {
      try {
        if (module.init) {
          await withTimeout(
            Promise.resolve(module.init(createModuleContext(module.id, services))),
            timeoutMs,
            `init de «${module.id}»`,
          );
        }
        ready.push(module);
      } catch (error) {
        failed.push({ module, error });
      }
    }),
  );
  // Mantiene el orden del registro.
  ready.sort((a, b) => modules.indexOf(a) - modules.indexOf(b));
  return { ready, failed };
}

export function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label}: timeout de ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 30_000 } },
  });
}
