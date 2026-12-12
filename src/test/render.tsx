import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router';
import { vi } from 'vitest';
import { createEventBus, type HttpClient, type KonnectereModule } from '@konnectere/contracts';
import { ThemeProvider, TooltipProvider } from '@konnectere/ui';
import type { AppEnv } from '@/config/env';
import type { ModuleFailure } from '@/modules/types';
import { createTestRouter } from '@/router/create-router';
import { ShellProvider } from '@/shell-context';

export const testEnv: AppEnv = {
  APP_NAME: 'Konnectere Test',
  DEFAULT_BRAND: 'default',
  MF_ENABLED: false,
  REMOTES_URL: '/config/remotes.json',
  ENVIRONMENT: 'test',
  BASE_URL: '/',
  MOCKS: false,
  DEV: false,
};

/** HttpClient del BFF de contenido que falla (campana oculta) salvo que se pase otro. */
export function makeHttp(overrides: Partial<HttpClient> = {}): HttpClient {
  return {
    baseUrl: '/api/content/v1',
    get: vi.fn(async () => {
      throw new Error('sin backend');
    }) as HttpClient['get'],
    post: vi.fn(async () => undefined) as HttpClient['post'],
    put: vi.fn() as HttpClient['put'],
    patch: vi.fn() as HttpClient['patch'],
    delete: vi.fn(async () => undefined) as HttpClient['delete'],
    ...overrides,
  };
}

export interface RenderShellOptions {
  modules: KonnectereModule[];
  failures?: ModuleFailure[];
  path?: string;
  contentHttp?: HttpClient;
}

export function renderShell({
  modules,
  failures = [],
  path = '/',
  contentHttp,
}: RenderShellOptions) {
  const router = createTestRouter(modules, failures, [path]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const events = createEventBus();
  const view = render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider disablePersistence>
        <TooltipProvider>
          <ShellProvider
            value={{
              env: testEnv,
              modules,
              failures,
              events,
              contentHttp: contentHttp ?? makeHttp(),
            }}
          >
            <RouterProvider router={router} />
          </ShellProvider>
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  );
  return { ...view, router, queryClient, events };
}
