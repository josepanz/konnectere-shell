import { federation } from '@module-federation/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** Remote de prueba (sólo e2e): mismo contrato que el `vite.remote.config.ts` de los MFEs reales (ADR 0002). */
export default defineConfig({
  root: import.meta.dirname,
  plugins: [
    react(),
    federation({
      name: 'konnectere_fed_demo',
      filename: 'remoteEntry.js',
      exposes: { './module': './module.tsx' },
      dts: false,
      shared: {
        react: { singleton: true },
        'react-dom': { singleton: true },
        'react-router': { singleton: true },
        '@tanstack/react-query': { singleton: true },
        '@konnectere/ui': { singleton: true },
        '@konnectere/contracts': { singleton: true },
        '@konnectere/auth-web': { singleton: true },
      },
    }),
  ],
  build: {
    outDir: '../../dist-e2e-remote',
    target: 'esnext',
    emptyOutDir: true,
    rollupOptions: { input: { module: 'module.tsx' } },
  },
  preview: { cors: true },
});
