import type { QueryClient } from '@tanstack/react-query';
import {
  createEventBus,
  createFetchHttpClient,
  type KonnectereModule,
} from '@konnectere/contracts';
import { toast } from '@konnectere/ui';
import { createSessionReader } from '@/auth';
import type { AppEnv } from '@/config/env';
import { fetchRemoteRegistry, loadRemoteModules, type RemoteLoader } from '@/federation/remotes';
import { indexNavLabels } from '@/i18n/nav-labels';
import { shellText } from '@/i18n/messages';
import { createApiFetch } from '@/lib/api';
import { initModules, createAppQueryClient } from '@/modules/context';
import { validateModules } from '@/modules/compose';
import { registeredModules } from '@/modules/registry';
import { CONTENT_MODULE_ID } from '@/features/notifications/types';
import type { ModuleFailure } from '@/modules/types';
import type { ShellContextValue } from '@/shell-context';

export interface BootstrapOptions {
  /** Manifests build-time (por defecto, `registry.ts`). */
  registry?: readonly KonnectereModule[];
  /** Loader de remotes (por defecto, Module Federation; sólo se importa con `MF_ENABLED`). */
  remoteLoader?: RemoteLoader;
  fetchImpl?: typeof fetch;
  queryClient?: QueryClient;
  /** Aviso global (por defecto, toast). */
  notify?: (message: { title: string; description?: string; id: string }) => void;
  /** Ventana mínima entre dos avisos de sesión expirada. */
  expiryDebounceMs?: number;
  /** Idioma inicial resuelto (`ctx.i18n.locale` de los módulos). Por defecto `es`. */
  locale?: string;
  /** Idioma de respaldo de la i18n (por defecto `es`). */
  fallbackLocale?: string;
}

export interface BootstrapResult {
  queryClient: QueryClient;
  shell: ShellContextValue;
}

/**
 * Arma el shell: valida los manifests (build-time y, si `MF_ENABLED`, los remotes de runtime), crea los
 * servicios compartidos y ejecuta `init(ctx)` de cada módulo aislando fallos.
 */
export async function bootstrap(
  env: AppEnv,
  options: BootstrapOptions = {},
): Promise<BootstrapResult> {
  const queryClient = options.queryClient ?? createAppQueryClient();
  const events = createEventBus();
  const session = createSessionReader(queryClient);

  const locale = options.locale ?? 'es';
  let lastExpiry = 0;
  const apiFetch = createApiFetch({
    offlineTitle: () => shellText(document.documentElement.lang || locale, 'api.offline'),
    ...(options.fetchImpl ? { baseFetch: options.fetchImpl } : {}),
    notify:
      options.notify ??
      (({ title, description, id }) => {
        toast.error(title, { id, ...(description ? { description } : {}) });
      }),
    onUnauthorized: () => {
      const now = Date.now();
      if (now - lastExpiry < (options.expiryDebounceMs ?? 2_000)) return;
      lastExpiry = now;
      events.emit('session:expired', undefined);
      // Reconsulta la sesión: al quedar anónima, `RequireAuth` redirige al login con `returnTo`.
      void queryClient.invalidateQueries();
    },
  });

  const candidates: unknown[] = [...(options.registry ?? registeredModules)];
  const failures: ModuleFailure[] = [];

  if (env.MF_ENABLED) {
    const registry = await fetchRemoteRegistry(env.REMOTES_URL, options.fetchImpl);
    if (registry.failure) failures.push(registry.failure);
    const loader =
      options.remoteLoader ?? (await import('@/federation/runtime-loader')).federationLoader;
    const loaded = await loadRemoteModules(registry.entries, loader);
    candidates.push(...loaded.candidates);
    failures.push(...loaded.failures);
  }

  const validated = validateModules(candidates);
  const initialised = await initModules(validated.modules, {
    env,
    events,
    session,
    apiFetch,
    locale,
  });
  failures.push(
    ...validated.failures,
    ...initialised.failed.map(({ module, error }) => ({
      id: module.id,
      displayName: module.displayName,
      reason: 'init' as const,
      message: error instanceof Error ? error.message : String(error),
    })),
  );

  for (const failure of failures)
    console.error(`[shell] módulo «${failure.id}» omitido: ${failure.message}`);

  return {
    queryClient,
    shell: {
      env,
      modules: initialised.ready,
      failures,
      events,
      contentHttp: createFetchHttpClient({ moduleId: CONTENT_MODULE_ID, fetch: apiFetch }),
      navLabels: indexNavLabels(initialised.ready, locale, options.fallbackLocale),
    },
  };
}
