import { Suspense, useEffect } from 'react';
import { Outlet, useNavigate, useRouteError } from 'react-router';
import { ErrorState, Skeleton } from '@konnectere/ui';
import { useModuleName } from '@/i18n/use-localized';
import { useShellT } from '@/i18n/use-shell-t';
import { reportError } from '@/lib/telemetry';

/** Contenedor de las rutas de un módulo: Suspense (lazy loading) y aislamiento de errores. */
export function ModuleOutlet() {
  const t = useShellT();
  return (
    <Suspense
      fallback={
        <div role="status" aria-label={t('module.loading')} className="space-y-3">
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
  const t = useShellT();
  const name = useModuleName(moduleId, displayName);
  useEffect(() => {
    console.error(`[shell] el módulo «${moduleId}» falló`, error);
    reportError(error);
  }, [error, moduleId]);
  const message = error instanceof Error ? error.message : t('module.unexpectedError');
  return (
    <ErrorState
      data-module-error={moduleId}
      title={t('module.failed', { name })}
      description={message}
      onRetry={() => void navigate(0)}
      retryLabel={t('common.retry')}
    />
  );
}
