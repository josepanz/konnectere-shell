import { afterEach, describe, expect, it, vi } from 'vitest';
import { EnvError, parseRuntimeEnv, readEnv, toModuleEnv } from './env';

afterEach(() => {
  vi.unstubAllEnvs();
  delete window.__KNX_ENV__;
});

describe('parseRuntimeEnv', () => {
  it('aplica defaults con un objeto vacío', () => {
    expect(parseRuntimeEnv({})).toEqual({
      APP_NAME: 'Konnectere',
      DEFAULT_BRAND: 'default',
      MF_ENABLED: false,
      REMOTES_URL: '/config/remotes.json',
      ENVIRONMENT: 'development',
    });
    expect(parseRuntimeEnv(undefined).APP_NAME).toBe('Konnectere');
  });

  it('interpreta booleanos en texto y trata vacío como ausente', () => {
    const env = parseRuntimeEnv({
      MF_ENABLED: 'true',
      SENTRY_DSN: '',
      APP_NAME: ' ',
      REMOTES_URL: '',
    });
    expect(env.MF_ENABLED).toBe(true);
    expect(env.SENTRY_DSN).toBeUndefined();
    expect(env.APP_NAME).toBe('Konnectere');
    expect(env.REMOTES_URL).toBe('/config/remotes.json');
  });

  it('interpreta la config de marca e i18n', () => {
    const env = parseRuntimeEnv({
      BRAND: { id: 'acme', name: 'Acme' },
      BRAND_URL: ' ',
      DEFAULT_LOCALE: 'pt-BR',
      SUPPORTED_LOCALES: 'es, en ,pt-BR,',
      I18N_OVERRIDES_URL: '/config/i18n.json',
    });
    expect(env.BRAND).toEqual({ id: 'acme', name: 'Acme' });
    expect(env.BRAND_URL).toBeUndefined();
    expect(env.DEFAULT_LOCALE).toBe('pt-BR');
    expect(env.SUPPORTED_LOCALES).toEqual(['es', 'en', 'pt-BR']);
    expect(env.I18N_OVERRIDES_URL).toBe('/config/i18n.json');
    expect(parseRuntimeEnv({ BRAND: '{"id":"a","name":"A"}' }).BRAND).toBe('{"id":"a","name":"A"}');
    expect(parseRuntimeEnv({ SUPPORTED_LOCALES: ['es', 'en'] }).SUPPORTED_LOCALES).toEqual([
      'es',
      'en',
    ]);
  });

  it('rechaza idiomas inválidos', () => {
    expect(() => parseRuntimeEnv({ DEFAULT_LOCALE: 'español!' })).toThrow(/DEFAULT_LOCALE/);
    expect(() => parseRuntimeEnv({ SUPPORTED_LOCALES: 'es,12' })).toThrow(/SUPPORTED_LOCALES/);
  });

  it('valida el prefijo de cookies con el patrón de los BFFs', () => {
    expect(parseRuntimeEnv({ COOKIE_PREFIX: 'acme' }).COOKIE_PREFIX).toBe('acme');
    expect(parseRuntimeEnv({ COOKIE_PREFIX: '' }).COOKIE_PREFIX).toBeUndefined();
    expect(() => parseRuntimeEnv({ COOKIE_PREFIX: 'Acme_1' })).toThrow(/COOKIE_PREFIX/);
    expect(() => parseRuntimeEnv({ COOKIE_PREFIX: 'a' })).toThrow(/COOKIE_PREFIX/);
  });

  it('rechaza valores inválidos con detalle por variable', () => {
    expect(() => parseRuntimeEnv({ MF_ENABLED: 'quizas', SENTRY_DSN: 'no-es-url' })).toThrow(
      EnvError,
    );
    try {
      parseRuntimeEnv({ MF_ENABLED: 'quizas', SENTRY_DSN: 'no-es-url' });
    } catch (error) {
      expect(error).toBeInstanceOf(EnvError);
      const issues = (error as EnvError).issues.join('|');
      expect(issues).toContain('MF_ENABLED');
      expect(issues).toContain('SENTRY_DSN');
    }
  });
});

describe('readEnv', () => {
  it('lee window.__KNX_ENV__ y agrega datos de build', () => {
    window.__KNX_ENV__ = { APP_NAME: 'Mi Shell', MF_ENABLED: 'true', ENVIRONMENT: 'qa' };
    const env = readEnv();
    expect(env.APP_NAME).toBe('Mi Shell');
    expect(env.MF_ENABLED).toBe(true);
    expect(env.ENVIRONMENT).toBe('qa');
    expect(env.BASE_URL.endsWith('/')).toBe(true);
    expect(env.MOCKS).toBe(false);
  });

  it('en dev, VITE_MF_ENABLED y VITE_REMOTES_URL ganan sobre la config runtime', () => {
    vi.stubEnv('VITE_MF_ENABLED', 'true');
    vi.stubEnv('VITE_REMOTES_URL', '/dev/remotes.json');
    const env = readEnv({ MF_ENABLED: 'false', REMOTES_URL: '/config/remotes.json' });
    expect(env.MF_ENABLED).toBe(true);
    expect(env.REMOTES_URL).toBe('/dev/remotes.json');
  });

  it('en dev, sin VITE_* gana la config runtime', () => {
    expect(readEnv({ MF_ENABLED: 'true' }).MF_ENABLED).toBe(true);
  });

  it('en producción ignora VITE_* y manda la config runtime', () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_MF_ENABLED', 'false');
    expect(readEnv({ MF_ENABLED: 'true' }).MF_ENABLED).toBe(true);
  });

  it('falla si la config runtime es inválida', () => {
    expect(() => readEnv({ MF_ENABLED: 'zzz' })).toThrow(/Configuración inválida/);
  });

  it('usa defaults si no hay config', () => {
    expect(readEnv(undefined).APP_NAME).toBe('Konnectere');
  });
});

describe('toModuleEnv', () => {
  it('expone sólo el subconjunto público', () => {
    const env = readEnv({ SENTRY_DSN: 'https://k@example.com/1', REMOTES_URL: '/x.json' });
    const moduleEnv = toModuleEnv(env);
    expect(Object.keys(moduleEnv).sort()).toEqual([
      'APP_NAME',
      'BASE_URL',
      'DEFAULT_BRAND',
      'ENVIRONMENT',
    ]);
    expect(Object.isFrozen(moduleEnv)).toBe(true);
  });
});
