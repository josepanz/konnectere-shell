import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router';
import { ErrorState, ThemeProvider, TooltipProvider, brands, defaultBrand } from '@konnectere/ui';
import './app.css';
import { SessionProvider, authPaths, useSession } from '@/auth';
import { bootstrap } from '@/bootstrap';
import { readEnv } from '@/config/env';
import { registerShellIcons } from '@/icons';
import { initTelemetry } from '@/lib/telemetry';
import { createAppRouter } from '@/router/create-router';
import { ShellProvider, useShell } from '@/shell-context';

/** Publica `session:changed` en el bus para los módulos. */
function SessionEvents() {
  const { status } = useSession();
  const { events } = useShell();
  useEffect(() => {
    if (status !== 'loading')
      events.emit('session:changed', { authenticated: status === 'authenticated' });
  }, [status, events]);
  return null;
}

async function start(): Promise<void> {
  const container = document.getElementById('root');
  if (!container) throw new Error('Falta #root');
  const root = createRoot(container);
  try {
    const env = readEnv();
    initTelemetry(env);
    if (env.MOCKS) await (await import('@/mocks/browser')).startMocks(env.BASE_URL);
    registerShellIcons();
    const { queryClient, shell } = await bootstrap(env);
    const router = createAppRouter(shell.modules, shell.failures, env.BASE_URL);
    const brand = brands.find((item) => item.id === env.DEFAULT_BRAND) ?? defaultBrand;
    document.title = env.APP_NAME;
    root.render(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider brand={brand}>
            <TooltipProvider>
              <ShellProvider value={shell}>
                <SessionProvider onLoggedOut={() => void router.navigate(authPaths.loggedOut)}>
                  <SessionEvents />
                  <RouterProvider router={router} />
                </SessionProvider>
              </ShellProvider>
            </TooltipProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </StrictMode>,
    );
  } catch (error) {
    console.error('[shell] error fatal de arranque', error);
    root.render(
      <ErrorState
        title="No se pudo iniciar la aplicación"
        description={error instanceof Error ? error.message : 'Error desconocido'}
      />,
    );
  }
}

void start();
