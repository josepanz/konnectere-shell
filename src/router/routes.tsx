import { Outlet, type RouteObject } from 'react-router';
import { RequireAuth, RequirePermission } from '@/auth';
import { MainLayout } from '@/layouts/MainLayout';
import { RootLayout } from '@/layouts/RootLayout';
import {
  absoluteRoutePath,
  buildNavigation,
  permissionIndex,
  requiredPermissionFor,
} from '@/modules/compose';
import type { ModuleFailure } from '@/modules/types';
import type { KonnectereModule } from '@konnectere/contracts';
import { NotificationPreferencesPage } from '@/features/notifications/content-inbox';
import { AboutPage } from '@/pages/AboutPage';
import { ForbiddenPage } from '@/pages/ForbiddenPage';
import { HomePage } from '@/pages/HomePage';
import { ModuleUnavailablePage } from '@/pages/ModuleUnavailablePage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { ModuleError, ModuleOutlet } from './ModuleBoundary';

/** Rutas de primer nivel del módulo: relativas cuelgan de `basePath`; un índice sin path ocupa `basePath`. */
function normalizeTopLevel(module: KonnectereModule, route: RouteObject): RouteObject {
  if (route.path !== undefined) {
    return { ...route, path: absoluteRoutePath(module.basePath, route.path) };
  }
  if (route.index) {
    // Un índice con `path` explícito no es válido en react-router: se convierte en ruta normal.
    const { index: _index, ...rest } = route as RouteObject & { index: true };
    return { ...rest, path: module.basePath } as RouteObject;
  }
  return route;
}

function guard(
  module: KonnectereModule,
  route: RouteObject,
  permissions: ReturnType<typeof permissionIndex>,
): RouteObject {
  const normalized = normalizeTopLevel(module, route);
  const required = requiredPermissionFor(
    absoluteRoutePath(module.basePath, normalized.path),
    permissions,
  );
  if (required === undefined) return normalized;
  return {
    element: (
      <RequirePermission permission={required} forbidden={<ForbiddenPage />}>
        <Outlet />
      </RequirePermission>
    ),
    children: [normalized],
  };
}

function moduleScope(
  module: KonnectereModule,
  scope: string,
  children: RouteObject[],
): RouteObject {
  return {
    id: `module:${module.id}:${scope}`,
    element: <ModuleOutlet />,
    errorElement: <ModuleError moduleId={module.id} displayName={module.displayName} />,
    children,
  };
}

export function buildRoutes(
  modules: readonly KonnectereModule[],
  failures: readonly ModuleFailure[] = [],
): RouteObject[] {
  const permissions = permissionIndex(buildNavigation(modules));

  const publicRoutes = modules.flatMap((module) => {
    const routes = module.routes.public ?? [];
    return routes.length > 0
      ? [
          moduleScope(
            module,
            'public',
            routes.map((route) => normalizeTopLevel(module, route)),
          ),
        ]
      : [];
  });

  const privateRoutes = modules.flatMap((module) =>
    module.routes.private.length > 0
      ? [
          moduleScope(
            module,
            'private',
            module.routes.private.map((route) => guard(module, route, permissions)),
          ),
        ]
      : [],
  );

  const unavailable = failures
    .filter((failure) => /^[a-z][a-z0-9-]*$/.test(failure.id))
    .map<RouteObject>((failure) => ({
      path: `/${failure.id}/*`,
      element: <ModuleUnavailablePage failure={failure} />,
    }));

  return [
    {
      element: <RootLayout />,
      children: [
        ...publicRoutes,
        {
          element: (
            <RequireAuth>
              <MainLayout />
            </RequireAuth>
          ),
          children: [
            { index: true, element: <HomePage /> },
            { path: 'about', element: <AboutPage /> },
            { path: 'forbidden', element: <ForbiddenPage /> },
            { path: 'notifications/preferences', element: <NotificationPreferencesPage /> },
            ...privateRoutes,
            ...unavailable,
            { path: '*', element: <NotFoundPage /> },
          ],
        },
      ],
    },
  ];
}
