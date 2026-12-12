import { setupWorker } from 'msw/browser';
import { createHandlers } from './handlers';

/** Arranca MSW (`VITE_MOCKS=true`): permite correr el shell completo sin backends. */
export async function startMocks(baseUrl: string): Promise<void> {
  const worker = setupWorker(...createHandlers());
  await worker.start({
    quiet: true,
    serviceWorker: { url: `${baseUrl}mockServiceWorker.js` },
  });
}
