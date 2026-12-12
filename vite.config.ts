import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { federation } from '@module-federation/vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8')) as {
  version: string;
  dependencies: Record<string, string>;
};

/** Librerías compartidas como singleton con los remotes (ADR 0002). */
const SHARED = [
  'react',
  'react-dom',
  'react-router',
  '@tanstack/react-query',
  '@konnectere/ui',
  '@konnectere/contracts',
  // Los remotes comparten la sesión (SessionProvider/useSession): una copia propia rompería el contexto de React.
  '@konnectere/auth-web',
] as const;

/** Rango semver del `package.json`; los alias `npm:` (MFEs) no son un rango válido: sin restricción de versión. */
const requiredVersionOf = (name: string): string | false => {
  const spec = pkg.dependencies[name];
  return spec && !spec.startsWith('npm:') ? spec : false;
};

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const isTest = Boolean(process.env.VITEST);
  const target = (key: string, fallback: number) => ({
    target: env[key] ?? `http://localhost:${fallback}`,
    changeOrigin: false,
  });
  const proxy = {
    '/api/auth': target('DEV_PROXY_AUTH', 3001),
    '/api/admin': target('DEV_PROXY_ADMIN', 3002),
    '/api/crm': target('DEV_PROXY_CRM', 3003),
    '/api/content': target('DEV_PROXY_CONTENT', 3004),
  };
  return {
    base: env.BASE_PATH ?? '/',
    plugins: [
      react(),
      tailwindcss(),
      ...(isTest
        ? []
        : [
            federation({
              name: 'konnectere_shell',
              remotes: {},
              dts: false,
              shared: Object.fromEntries(
                SHARED.map((name) => [
                  name,
                  { singleton: true, requiredVersion: requiredVersionOf(name) },
                ]),
              ),
            }),
          ]),
    ],
    optimizeDeps: {
      // Dependencia CJS transitiva de @tanstack/react-table que el pre-bundling no detecta junto con Module Federation.
      include: [
        '@tanstack/react-table > @tanstack/react-store > use-sync-external-store/shim/with-selector',
      ],
    },
    resolve: { alias: { '@': resolve(import.meta.dirname, 'src') } },
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
      __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    },
    server: { port: 5173, proxy },
    preview: { proxy },
    build: { target: 'es2023', sourcemap: true },
    test: {
      environment: 'jsdom',
      setupFiles: ['./vitest.setup.ts'],
      include: ['src/**/*.test.{ts,tsx}', 'scripts/mfe/**/*.test.mjs'],
      css: false,
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{ts,tsx}'],
        exclude: [
          'src/**/*.test.{ts,tsx}',
          'src/test/**',
          'src/main.tsx',
          'src/mocks/**',
          'src/**/*.d.ts',
        ],
        reporter: ['text-summary', 'text', 'lcov'],
        thresholds: { lines: 80 },
      },
    },
  };
});
