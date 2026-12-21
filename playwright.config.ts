import { e2ePorts, konnectereConfig } from '@konnectere/e2e-kit';

const real = process.env.E2E_REAL === 'true';
// Convenciones del kit (ver docs/guide/e2e-kit.md de konnectere-platform): testDir `e2e`, Chromium, locale es-ES (sin
// DEFAULT_LOCALE el shell sigue el idioma del navegador y los specs esperan español), trace/screenshot/video al fallar,
// specs `@real` sólo con E2E_REAL=true (compose + auth-bff) y el resto sólo sin él.
// Real: el build sin mocks se sirve en 5173 (los redirect URI del IdP y APP_BASE_URL del auth-bff apuntan ahí).
// Se usa el build y no `vite dev`: el optimizador de dependencias recarga la página en frío y duplica el render.
// Puertos: E2E_PORT / E2E_REMOTE_PORT los pisan (en Windows WinNAT puede reservar 4173/4175).
const port = real ? 5173 : 4173;
const { remotePort } = e2ePorts({ port });

export default konnectereConfig({
  port,
  // Build con MSW embebido (VITE_MOCKS) servido con preview: más estable que el dev server en frío.
  webServer: (ports) =>
    `pnpm exec vite build --outDir dist-e2e && node e2e/prepare-dist.mjs && pnpm exec vite preview --outDir dist-e2e --port ${ports.port} --strictPort`,
  webServerEnv: {
    VITE_MOCKS: real ? 'false' : 'true',
    DEV_PROXY_AUTH: process.env.DEV_PROXY_AUTH ?? 'http://localhost:3001',
    DEV_PROXY_ADMIN: process.env.DEV_PROXY_ADMIN ?? 'http://localhost:3002',
    DEV_PROXY_CRM: process.env.DEV_PROXY_CRM ?? 'http://localhost:3003',
    DEV_PROXY_CONTENT: process.env.DEV_PROXY_CONTENT ?? 'http://localhost:3004',
    E2E_REMOTE_PORT: String(remotePort),
  },
  // Remote de prueba de Module Federation (fixture e2e/remote-fixture) para `e2e/federation.spec.ts`.
  extraWebServers: real
    ? []
    : [
        {
          command: `pnpm exec vite build --config e2e/remote-fixture/vite.config.ts && pnpm exec vite preview --config e2e/remote-fixture/vite.config.ts --port ${remotePort} --strictPort`,
          url: `http://localhost:${remotePort}/remoteEntry.js`,
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
        },
      ],
});
