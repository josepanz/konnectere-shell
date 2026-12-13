import { defineConfig, devices } from '@playwright/test';

const real = process.env.E2E_REAL === 'true';
// Real: el build sin mocks se sirve en 5173 (los redirect URI del IdP y APP_BASE_URL del auth-bff apuntan ahí).
// Se usa el build y no `vite dev`: el optimizador de dependencias recarga la página en frío y duplica el render.
const port = real ? 5173 : 4173;

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  // Los specs `@real` necesitan compose + auth-bff: sólo corren con E2E_REAL=true.
  grep: real ? /@real/ : undefined,
  grepInvert: real ? undefined : /@real/,
  // locale es-ES: sin DEFAULT_LOCALE el shell sigue el idioma del navegador; los specs existentes esperan español.
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure', locale: 'es-ES' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      // Build con MSW embebido (VITE_MOCKS) servido con preview: más estable que el dev server en frío.
      command: `pnpm exec vite build --outDir dist-e2e && node e2e/prepare-dist.mjs && pnpm exec vite preview --outDir dist-e2e --port ${port} --strictPort`,
      url: `http://localhost:${port}`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        VITE_MOCKS: real ? 'false' : 'true',
        DEV_PROXY_AUTH: process.env.DEV_PROXY_AUTH ?? 'http://localhost:3001',
        DEV_PROXY_ADMIN: process.env.DEV_PROXY_ADMIN ?? 'http://localhost:3002',
        DEV_PROXY_CRM: process.env.DEV_PROXY_CRM ?? 'http://localhost:3003',
        DEV_PROXY_CONTENT: process.env.DEV_PROXY_CONTENT ?? 'http://localhost:3004',
      },
    },
    // Remote de prueba de Module Federation (fixture e2e/remote-fixture) para `e2e/federation.spec.ts`.
    ...(real
      ? []
      : [
          {
            command:
              'pnpm exec vite build --config e2e/remote-fixture/vite.config.ts && pnpm exec vite preview --config e2e/remote-fixture/vite.config.ts --port 4175 --strictPort',
            url: 'http://localhost:4175/remoteEntry.js',
            reuseExistingServer: !process.env.CI,
            timeout: 120_000,
          },
        ]),
  ],
});
