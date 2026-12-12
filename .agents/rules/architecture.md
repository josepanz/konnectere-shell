# Arquitectura

- Konnectere es un polyrepo: cada repo es independiente y se integra por paquetes npm versionados.
- Un MFE exporta un manifest `KonnectereModule` (paquete `@konnectere/contracts`). El shell lo importa en build-time;
  el modo Module Federation es opcional y usa el mismo contrato (`./module` con default export `KonnectereModule`).
- Cada MFE tiene su propio BFF NestJS. No existe BFF del shell.
- Rutas de API: `/api/<modulo>/v1/...`. Errores en `application/problem+json` (RFC 9457). Correlación con `X-Request-Id`.
- Auth: OIDC; la sesión vive en Redis tras la cookie httpOnly `knx_sid`. El token nunca llega al browser.
  CSRF double-submit: cookie `knx_csrf` + header `X-CSRF-Token` en métodos no seguros.
- Permisos con formato `<modulo>:<recurso>.<accion>` (claims del IdP y/o base de datos, ver ADR 0005); `platform:admin` es superpermiso.
- Dependencias entre capas: UI (`@konnectere/ui`) <- MFE <- shell. Un MFE nunca importa de otro MFE.

<!-- konnectere:keep -->

## Específico del shell

- **Prohibido construir UI de negocio en el shell.** Sólo layout, navegación, sesión, notificaciones, composición y
  páginas propias (home, 404, 403, about). Una pantalla de negocio es un MFE.
- Un MFE se alta en **un solo archivo**: `src/modules/registry.ts`. No agregar rutas, menús ni permisos a mano en el shell.
- El shell nunca importa de un MFE fuera del registro; un MFE nunca importa de otro MFE.
- `@konnectere/auth-web` se importa sólo desde `src/auth/index.ts` (los demás archivos usan `@/auth`).
- Un módulo roto no debe tumbar el shell: todo fallo de manifest, `init` o remote se aísla como `ModuleFailure`.
- `src/config/env.ts` es la única fuente de configuración; no leer `import.meta.env` en otro lugar (lo exige ESLint).
