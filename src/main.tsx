import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router';
import {
  ErrorState,
  I18nProvider,
  LOCALE_STORAGE_KEY,
  ThemeProvider,
  TooltipProvider,
} from '@konnectere/ui';
import './app.css';
import { SessionProvider, authPaths, useSession } from '@/auth';
import { bootstrap } from '@/bootstrap';
import { readEnv } from '@/config/env';
import { loadRuntimeConfig } from '@/config/runtime';
import { shellText } from '@/i18n/messages';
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

/** Idioma para el error fatal de arranque (aún no hay provider): elección guardada o idioma del navegador. */
function bootLocale(): string {
  try {
    return window.localStorage.getItem(LOCALE_STORAGE_KEY) ?? navigator.language;
  } catch {
    return navigator.language;
  }
}

async function start(): Promise<void> {
  const container = document.getElementById('root');
  if (!container) throw new Error('Falta #root');
  const root = createRoot(container);
  try {
    const env = readEnv();
    initTelemetry(env);
    if (env.MOCKS) await (await import('@/mocks/browser')).startMocks(env.BASE_URL);
    // Marca (aplicada al documento) y overrides de textos se cargan antes de montar: nunca se ve un parpadeo de marca.
    document.title = env.APP_NAME;
    const config = await loadRuntimeConfig(env);
    const { queryClient, shell } = await bootstrap(env, {
      locale: config.locale,
      fallbackLocale: 'es',
    });
    const router = createAppRouter(shell.modules, shell.failures, env.BASE_URL);
    const { brand, source } = config.brand;
    root.render(
      <StrictMode>
        <I18nProvider
          locale={config.locale}
          supportedLocales={config.supportedLocales}
          overrides={config.overrides}
        >
          <QueryClientProvider client={queryClient}>
            {/* Con marca de la config el operador fija la identidad: sólo esa marca es seleccionable. */}
            <ThemeProvider brand={brand} {...(source === 'default' ? {} : { brands: [brand] })}>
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
        </I18nProvider>
      </StrictMode>,
    );
  } catch (error) {
    console.error('[shell] error fatal de arranque', error);
    root.render(
      <ErrorState
        title={shellText(bootLocale(), 'boot.failed.title')}
        description={
          error instanceof Error ? error.message : shellText(bootLocale(), 'boot.failed.unknown')
        }
      />,
    );
  }
}

void start();
