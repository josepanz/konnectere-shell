// Valores por defecto para desarrollo. En el contenedor este archivo se regenera al arrancar
// desde variables de entorno (docker/18-knx-config.envsh). Ver src/config/env.ts.
window.__KNX_ENV__ = {
  APP_NAME: 'Konnectere',
  DEFAULT_BRAND: 'default',
  // BRAND: { id: 'acme', name: 'Acme', title: 'Acme Portal' },   // marca inline (o BRAND_URL: '/config/brand.json')
  // DEFAULT_LOCALE: 'es',
  // SUPPORTED_LOCALES: 'es,en',
  // I18N_OVERRIDES_URL: '/config/i18n-overrides.json',
  MF_ENABLED: 'false',
  REMOTES_URL: '/config/remotes.json',
  ENVIRONMENT: 'development',
  // Prefijo de cookies (mismo valor que COOKIE_PREFIX de los BFFs): `<prefijo>_sid` y `__Host-<prefijo>_csrf`.
  COOKIE_PREFIX: 'knx',
};
