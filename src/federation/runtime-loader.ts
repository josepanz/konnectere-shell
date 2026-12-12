import { loadRemote, registerRemotes } from '@module-federation/runtime';
import type { RemoteEntry } from '@konnectere/contracts';

/**
 * Loader real de Module Federation (ADR 0002). Se importa dinámicamente sólo con `MF_ENABLED=true`.
 * El remote expone `./module` cuyo default export es un `KonnectereModule`.
 */
export async function federationLoader(entry: RemoteEntry): Promise<unknown> {
  registerRemotes([{ name: entry.id, entry: entry.url }], { force: true });
  const loaded = await loadRemote<{ default: unknown } | undefined>(`${entry.id}/module`);
  return loaded?.default;
}
