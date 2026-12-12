import { createBrowserRouter, createMemoryRouter } from 'react-router';
import type { KonnectereModule } from '@konnectere/contracts';
import type { ModuleFailure } from '@/modules/types';
import { buildRoutes } from './routes';
import { trimTrailingSlashes } from '@/lib/path';

export function createAppRouter(
  modules: readonly KonnectereModule[],
  failures: readonly ModuleFailure[],
  basename: string,
) {
  const normalized = basename === '/' ? undefined : trimTrailingSlashes(basename);
  return createBrowserRouter(
    buildRoutes(modules, failures),
    normalized ? { basename: normalized } : {},
  );
}

/** Router en memoria (tests). */
export function createTestRouter(
  modules: readonly KonnectereModule[],
  failures: readonly ModuleFailure[] = [],
  initialEntries: string[] = ['/'],
) {
  return createMemoryRouter(buildRoutes(modules, failures), { initialEntries });
}
