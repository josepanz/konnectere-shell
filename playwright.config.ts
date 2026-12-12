import { defineConfig, devices } from '@playwright/test';

const real = process.env.E2E_REAL === 'true';
const port = 4173;

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  expect: { timeout: 7_000 },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  // Los specs `@real` necesitan compose + auth-bff: sólo corren con E2E_REAL=true.
  grep: real ? /@real/ : undefined,
  grepInvert: real ? undefined : /@real/,
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // Build con MSW embebido (VITE_MOCKS) servido con preview: más estable que el dev server en frío.
    command: `pnpm exec vite build --outDir dist-e2e && pnpm exec vite preview --outDir dist-e2e --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      VITE_MOCKS: real ? 'false' : 'true',
      DEV_PROXY_AUTH: process.env.DEV_PROXY_AUTH ?? 'http://localhost:3001',
    },
  },
});
