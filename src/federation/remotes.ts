import { parseRemoteRegistry, type RemoteEntry } from '@konnectere/contracts';
import { withTimeout } from '@/modules/context';
import type { ModuleFailure } from '@/modules/types';

/** Carga el default export (`KonnectereModule`) del `./module` expuesto por un remote. */
export type RemoteLoader = (entry: RemoteEntry) => Promise<unknown>;

export interface RemoteLoadResult {
  candidates: unknown[];
  failures: ModuleFailure[];
}

/** Descarga y valida el registro de remotes. Si falla, el shell sigue sin remotes (se reporta). */
export async function fetchRemoteRegistry(
  url: string,
  fetchImpl: typeof fetch = (input, init) => fetch(input, init),
): Promise<{ entries: RemoteEntry[]; failure?: ModuleFailure }> {
  try {
    const response = await fetchImpl(url, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return { entries: parseRemoteRegistry(await response.json()) };
  } catch (error) {
    return {
      entries: [],
      failure: {
        id: 'remotes',
        displayName: 'Registro de remotes',
        reason: 'registry',
        message: error instanceof Error ? error.message : String(error),
      },
    };
  }
}

/**
 * Carga los remotes habilitados en paralelo. Un remote caído (red, timeout, sin `./module`) produce un
 * `ModuleFailure` y NO rompe el arranque ni a los demás remotes.
 */
export async function loadRemoteModules(
  entries: readonly RemoteEntry[],
  loader: RemoteLoader,
  timeoutMs = 10_000,
): Promise<RemoteLoadResult> {
  const enabled = entries.filter((entry) => entry.enabled);
  const settled = await Promise.allSettled(
    enabled.map((entry) => withTimeout(loader(entry), timeoutMs, `remote «${entry.id}»`)),
  );
  const candidates: unknown[] = [];
  const failures: ModuleFailure[] = [];
  settled.forEach((result, index) => {
    const entry = enabled[index];
    if (!entry) return;
    if (result.status === 'fulfilled' && result.value) {
      candidates.push(result.value);
    } else {
      const message =
        result.status === 'rejected'
          ? result.reason instanceof Error
            ? result.reason.message
            : String(result.reason)
          : 'el remote no exporta ./module';
      failures.push({ id: entry.id, reason: 'remote', message });
    }
  });
  return { candidates, failures };
}
