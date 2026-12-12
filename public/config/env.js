// Valores por defecto para desarrollo. En el contenedor este archivo se regenera al arrancar
// desde variables de entorno (docker/18-knx-config.envsh). Ver src/config/env.ts.
window.__KNX_ENV__ = {
  APP_NAME: 'Konnectere',
  DEFAULT_BRAND: 'default',
  MF_ENABLED: 'false',
  REMOTES_URL: '/config/remotes.json',
  ENVIRONMENT: 'development',
};
