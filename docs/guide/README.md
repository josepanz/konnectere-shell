# Guía del shell de Konnectere

Documentación técnica de `konnectere-shell`: la aplicación host que compone los micro frontends (MFE) del ecosistema.
Todo lo que aquí se describe sale del código de este repositorio (rutas, guards, config runtime, CLI `mfe:*`, mocks y
tests e2e). Si una guía y el código difieren, manda el código.

## Índice

| Documento                              | Contenido                                                                                                                                                                    |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [pantallas.md](pantallas.md)           | Mapa de rutas y pantallas del shell y de los MFE registrados: ruta, permiso, endpoints BFF, estados y el diagrama del guard de permisos.                                     |
| [configuracion.md](configuracion.md)   | Config runtime (`window.__KNX_ENV__`), variables del contenedor, variables de build y de desarrollo, con default y ejemplo.                                                  |
| [implementacion.md](implementacion.md) | Puesta en marcha (mocks y BFF reales), Module Federation, CLI `pnpm mfe:*`, canales, creación de un MFE nuevo desde cero y diagramas de arranque y de resolución de módulos. |

## Alcance del repo

- El shell **no tiene pantallas de negocio**: aporta layout, navegación, sesión, centro de notificaciones y la
  composición de los manifests `KonnectereModule`.
- Las pantallas de negocio viven en cada MFE. Sus guías están en el `docs/guide/` de cada repositorio:
  - [konnectere-auth-web](https://github.com/konnectere/konnectere-auth-web/tree/develop/docs/guide) (login, recuperación de contraseña, perfil y seguridad).
  - [konnectere-admin-web](https://github.com/konnectere/konnectere-admin-web/tree/develop/docs/guide) (administración).
  - [konnectere-crm-web](https://github.com/konnectere/konnectere-crm-web/tree/develop/docs/guide) (CRM de ejemplo).
  - [konnectere-content-web](https://github.com/konnectere/konnectere-content-web/tree/develop/docs/guide) (plantillas, mensajes y difusión).
- La guía maestra del ecosistema (11 repos, CI/CD, despliegue en k8s, seguridad y troubleshooting) está en
  [konnectere-platform, docs/guia/guia-implementacion.md](https://github.com/konnectere/konnectere-platform/blob/develop/docs/guia/guia-implementacion.md).

## Lectura rápida

1. Quiero **ver el shell andando** sin backends: `pnpm dev:mocks` (ver [implementacion.md](implementacion.md#correr-en-desarrollo)).
2. Quiero **saber qué ve cada rol**: [pantallas.md](pantallas.md#permisos-y-guard).
3. Quiero **cambiar una variable de entorno**: [configuracion.md](configuracion.md).
   Marca propia, idioma y renombrar textos: [configuracion.md](configuracion.md#6-marca-propia-brand--brand_url) y
   [implementacion.md](implementacion.md#marca-e-idioma-propios-paso-a-paso).
4. Quiero **sumar un MFE**: [implementacion.md](implementacion.md#crear-un-mfe-nuevo-desde-cero).

## Convenciones de esta guía

- Rutas absolutas del navegador. Las rutas de un módulo son relativas a su `basePath` (`/auth`, `/admin`, `/crm`, `/content`).
- Permisos en formato `modulo:recurso.accion` (por ejemplo `crm:deals.read`). El shell los usa sólo para ocultar
  navegación y bloquear rutas en la UI; **la autorización real la hace cada BFF**.
- Los hosts y credenciales que aparecen son ejemplos. En dev, el usuario de los mocks es `demo` / `demo`.
