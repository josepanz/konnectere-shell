import { Suspense, useEffect } from 'react';
import { Outlet, useNavigate, useRouteError } from 'react-router';
import { ErrorState, Skeleton } from '@konnectere/ui';
import { reportError } from '@/lib/telemetry';

/** Contenedor de las rutas de un módulo: Suspense (lazy loading) y aislamiento de errores. */
export function ModuleOutlet() {
  return (
    <Suspense
      fallback={
        <div role="status" aria-label="Cargando módulo" className="space-y-3">
          <Skeleton className="h-8 w-1/3" />
          <Skeleton className="h-40" />
        </div>
      }
    >
      <Outlet />
    </Suspense>
  );
}

/** `errorElement` por módulo: un módulo roto no tumba el shell (layout, navegación y demás módulos siguen). */
export function ModuleError({ moduleId, displayName }: { moduleId: string; displayName?: string }) {
  const error = useRouteError();
  const navigate = useNavigate();
  useEffect(() => {
    console.error(`[shell] el módulo «${moduleId}» falló`, error);
    reportError(error);
  }, [error, moduleId]);
  const message = error instanceof Error ? error.message : 'Error inesperado';
  return (
    <ErrorState
      data-module-error={moduleId}
      title={`El módulo «${displayName ?? moduleId}» tuvo un problema`}
      description={message}
      onRetry={() => void navigate(0)}
      retryLabel="Reintentar"
    />
  );
}
