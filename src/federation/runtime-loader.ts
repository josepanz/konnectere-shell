import { loadRemote, registerRemotes } from '@module-federation/runtime';
import type { RemoteEntry } from '@konnectere/contracts';

/**
 * Loader real de Module Federation (ADR 0002). Se importa dinámicamente sólo con `MF_ENABLED=true`.
 * El remote expone `./module` cuyo default export es un `KonnectereModule`.
 */
export async function federationLoader(entry: RemoteEntry): Promise<unknown> {
  // `type: 'module'`: @module-federation/vite emite el remoteEntry como ESM (con `import`/`export`); sin esto el
  // runtime lo carga como script clásico y falla con «Cannot use import statement outside a module».
  registerRemotes([{ name: entry.id, entry: entry.url, type: 'module' }], { force: true });
  const loaded = await loadRemote<{ default: unknown } | undefined>(`${entry.id}/module`);
  return loaded?.default;
}
