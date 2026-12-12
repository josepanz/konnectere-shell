import type { AppEnv } from '@/config/env';

interface SentryLike {
  init(options: { dsn: string; environment: string }): void;
  captureException(error: unknown): void;
}

function sentry(): SentryLike | undefined {
  return (globalThis as { Sentry?: SentryLike }).Sentry;
}

/**
 * Observabilidad opcional. Sin `SENTRY_DSN` no hace nada y el shell no depende de ningún SDK:
 * si el operador incluye el SDK de Sentry (script externo permitido por la CSP) y define el DSN, se inicializa.
 */
export function initTelemetry(env: Pick<AppEnv, 'SENTRY_DSN' | 'ENVIRONMENT'>): boolean {
  const client = sentry();
  if (!env.SENTRY_DSN || !client) return false;
  client.init({ dsn: env.SENTRY_DSN, environment: env.ENVIRONMENT });
  return true;
}

export function reportError(error: unknown): void {
  sentry()?.captureException(error);
}
