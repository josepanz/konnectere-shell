/**
 * Costura única con `@konnectere/auth-web` (runtime de sesión + manifest `authModule`).
 * Todo el shell importa de `@/auth`, nunca del paquete directamente: así los tests pueden sustituirlo.
 */
export * from '@konnectere/auth-web';
