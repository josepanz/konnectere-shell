import { afterEach, describe, expect, it, vi } from 'vitest';
import { initTelemetry, reportError } from './telemetry';

afterEach(() => {
  delete (globalThis as { Sentry?: unknown }).Sentry;
});

describe('telemetría opcional', () => {
  it('no hace nada sin DSN ni SDK', () => {
    expect(initTelemetry({ SENTRY_DSN: undefined, ENVIRONMENT: 'qa' })).toBe(false);
    expect(() => reportError(new Error('x'))).not.toThrow();
  });

  it('inicializa el SDK si hay DSN y el SDK está presente', () => {
    const sentry = { init: vi.fn(), captureException: vi.fn() };
    (globalThis as { Sentry?: unknown }).Sentry = sentry;
    expect(initTelemetry({ SENTRY_DSN: 'https://k@example.com/1', ENVIRONMENT: 'qa' })).toBe(true);
    expect(sentry.init).toHaveBeenCalledWith({ dsn: 'https://k@example.com/1', environment: 'qa' });
    const error = new Error('boom');
    reportError(error);
    expect(sentry.captureException).toHaveBeenCalledWith(error);
  });

  it('con DSN pero sin SDK no inicializa', () => {
    expect(initTelemetry({ SENTRY_DSN: 'https://k@example.com/1', ENVIRONMENT: 'qa' })).toBe(false);
  });
});
