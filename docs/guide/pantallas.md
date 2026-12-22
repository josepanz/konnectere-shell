# Pantallas y rutas

Cada ruta del shell y de los MFE registrados en `src/modules/registry.ts`, con el permiso que exige, los endpoints
del BFF que consume y sus estados. El shell no tiene pantallas de negocio: las de los MFE se describen aquí sólo por
ruta y permiso (el origen es el `routes` y el `navigation` de cada manifest) y su detalle está en la guía de cada repo.

Convenciones:

- **Layout**: `RootLayout` (sin navegación, sólo toasts) para rutas públicas; `MainLayout` (sidebar, topbar, campana)
  para las privadas.
- **Permiso**: el que declara el `NavItem` de la ruta (`permission`). Una ruta sin `NavItem` con permiso sólo exige sesión.
- **Endpoints**: rutas del BFF tal como las consume el cliente (`/api/<modulo>/v1/...`). El shell reenvía cookie de
  sesión, CSRF (`__Host-<prefijo>_csrf` o `<prefijo>_csrf`, prefijo `COOKIE_PREFIX`) y `X-Request-Id`.

## Rutas propias del shell

| Ruta                                | Componente                            | Layout / acceso             | Permiso     | Qué muestra y permite                                                                                                                                                                 | Endpoints BFF                                              | Estados                                                                                                                                           |
| ----------------------------------- | ------------------------------------- | --------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                                 | `HomePage` (`src/pages/HomePage.tsx`) | `MainLayout`, `RequireAuth` | Sólo sesión | Saludo con el nombre de la sesión y una tarjeta por módulo que tenga al menos un ítem visible. Lista los módulos con fallo (`ModuleFailure`) como alertas destructivas.               | `GET /api/auth/v1/session` (lectura de sesión, `auth-web`) | Carga: spinner de `RequireAuth`. Vacío: `EmptyState` «No hay módulos disponibles» si ningún módulo es visible. Error: alertas por módulo omitido. |
| `/about`                            | `AboutPage`                           | `MainLayout`, `RequireAuth` | Sólo sesión | Versión (`__APP_VERSION__`), fecha de build (`__BUILD_TIME__`), `APP_NAME`, `ENVIRONMENT`, si Module Federation está activo y la lista de módulos con versión y fallos. Sin acciones. | Ninguno                                                    | Siempre renderiza; los fallos aparecen en rojo.                                                                                                   |
| `/forbidden`                        | `ForbiddenPage`                       | `MainLayout`, `RequireAuth` | Sólo sesión | Página «Acceso denegado» con enlace a `/`. Es el contenido que `RequirePermission` muestra en lugar de la pantalla bloqueada; la URL original no cambia.                              | Ninguno                                                    | Sin permiso: es la propia pantalla.                                                                                                               |
| `/<id>/*` (sólo si el módulo falló) | `ModuleUnavailablePage`               | `MainLayout`, `RequireAuth` | Sólo sesión | `ErrorState` «El módulo «X» no está disponible» con el mensaje del fallo. Se genera para cada `ModuleFailure` cuyo `id` cumple `^[a-z][a-z0-9-]*$`.                                   | Ninguno                                                    | Siempre es estado de error.                                                                                                                       |
| `*`                                 | `NotFoundPage`                        | `MainLayout`, `RequireAuth` | Sólo sesión | «Página no encontrada» con enlace a `/`.                                                                                                                                              | Ninguno                                                    | Sin sesión: primero redirige al login.                                                                                                            |

Notas:

- No existe una ruta `/login`. Un visitante anónimo que entra a `/login` cae en el `*` bajo `RequireAuth` y es
  redirigido a `/auth/login`.
- `/forbidden` existe como ruta estática; el guard de permisos no navega ahí (ver [diagrama](#permisos-y-guard)).

## Rutas públicas y privadas de `auth` (manifest `authModule`)

Las define `@konnectere/auth-web` y el shell las monta con `basePath` `/auth`. Son el flujo de sesión del host.

| Ruta                    | Acceso                 | Permiso     | Qué muestra y permite                                                                                                                    | Endpoints BFF (mocks del shell)                               | Estados                                                |
| ----------------------- | ---------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------ |
| `/auth/login`           | Pública (`RootLayout`) | Ninguno     | Formulario de usuario y contraseña; botones de proveedores externos si el BFF los publica. Tras un login correcto redirige a `returnTo`. | `GET /api/auth/v1/providers`, `POST /api/auth/v1/login/local` | Error: credenciales inválidas, la sesión no se inicia. |
| `/auth/forgot-password` | Pública                | Ninguno     | Solicitud de recuperación de contraseña.                                                                                                 | `POST /api/auth/v1/password/forgot`                           | Confirmación de envío.                                 |
| `/auth/reset-password`  | Pública                | Ninguno     | Definición de nueva contraseña con el token recibido.                                                                                    | Ver guía de `auth-web`                                        | Ver guía de `auth-web`.                                |
| `/auth/logged-out`      | Pública                | Ninguno     | Confirmación de cierre de sesión. El menú de usuario navega aquí antes de llamar al logout.                                              | `POST /api/auth/v1/logout` (al cerrar sesión)                 | Siempre estático.                                      |
| `/auth/profile`         | Privada, `RequireAuth` | Sólo sesión | Datos de la cuenta. Entrada «Mi perfil» del menú de usuario.                                                                             | Ver guía de `auth-web`                                        | Carga: spinner. Sin sesión: redirige al login.         |
| `/auth/security`        | Privada, `RequireAuth` | Sólo sesión | Seguridad de la cuenta.                                                                                                                  | Ver guía de `auth-web`                                        | Igual que perfil.                                      |

## Rutas de los MFE registrados

Estas rutas son privadas (bajo `MainLayout`). El shell aplica el permiso del `NavItem` con el mismo path (ver
[guard](#permisos-y-guard)); el MFE además envuelve cada página en su `RequirePermission`. Los endpoints y estados
de cada pantalla están en la guía del repo del MFE.

### Administración (`admin`, basePath `/admin`)

| Ruta                 | Permiso                  | Descripción corta              |
| -------------------- | ------------------------ | ------------------------------ |
| `/admin`             | Sólo sesión              | Redirige a `/admin/dashboard`. |
| `/admin/dashboard`   | `admin:system.read`      | Panel de administración.       |
| `/admin/users`       | `admin:users.read`       | Listado de usuarios.           |
| `/admin/users/:id`   | `admin:users.read`       | Detalle de usuario.            |
| `/admin/roles`       | `admin:roles.read`       | Roles.                         |
| `/admin/permissions` | `admin:permissions.read` | Catálogo de permisos.          |
| `/admin/audit`       | `admin:audit.read`       | Auditoría.                     |
| `/admin/settings`    | `admin:settings.read`    | Configuración.                 |

### CRM de ejemplo (`crm`, basePath `/crm`)

| Ruta                      | Permiso               | Descripción corta               |
| ------------------------- | --------------------- | ------------------------------- |
| `/crm`                    | `crm:deals.read`      | Panel del CRM.                  |
| `/crm/companies`          | `crm:companies.read`  | Empresas.                       |
| `/crm/companies/:id`      | `crm:companies.read`  | Detalle de empresa.             |
| `/crm/contacts`           | `crm:contacts.read`   | Contactos.                      |
| `/crm/contacts/:id`       | `crm:contacts.read`   | Detalle de contacto.            |
| `/crm/deals`              | `crm:deals.read`      | Oportunidades (kanban y tabla). |
| `/crm/activities`         | `crm:activities.read` | Actividades.                    |
| `/crm/settings/pipelines` | `crm:pipelines.write` | Pipelines.                      |

### Contenido (`content`, basePath `/content`)

| Ruta                     | Permiso                                                     | Descripción corta                                                       |
| ------------------------ | ----------------------------------------------------------- | ----------------------------------------------------------------------- |
| `/content`               | Sólo sesión                                                 | Índice; redirige a la primera sección a la que el usuario tenga acceso. |
| `/content/templates`     | `content:templates.read`                                    | Plantillas.                                                             |
| `/content/templates/new` | `content:templates.write` (y `templates.read` por el shell) | Nueva plantilla.                                                        |
| `/content/templates/:id` | `content:templates.read`                                    | Editor de plantilla.                                                    |
| `/content/layouts`       | `content:templates.read`                                    | Layouts.                                                                |
| `/content/messages`      | `content:messages.read`                                     | Mensajes.                                                               |
| `/content/broadcast`     | `content:notifications.send`                                | Difusión a usuarios (llega a la campana por SSE).                       |

## Elementos del shell que no son rutas

| Elemento                     | Dónde                                                                                 | Qué hace                                                                                                                                                                                                                       | Endpoints BFF (`/api/content/v1`)                                                                                                                                                                         | Estados                          |
| ---------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Campana de notificaciones    | Topbar                                                                                | `NotificationBell` de `@konnectere/content-web`: contador en vivo (SSE con reconexión y polling de respaldo), lista, leer/leer todas/borrar, acción (`actionLabel`/`actionUrl`), imagen firmada. Oculta si el BFF no responde. | `GET /notifications/me/stream` (SSE), `GET /notifications/me`, `GET /notifications/me/unread-count`, `POST /notifications/me/read-all`, `POST /notifications/me/:id/read`, `DELETE /notifications/me/:id` | Sin BFF: no se muestra.          |
| Toast de notificación nueva  | Overlay                                                                               | Aviso al llegar una notificación por SSE (el shell lo dispara desde `onReceived` de la campana y reemite `notifications:received` y `notifications:unread-count` al bus).                                                      | SSE                                                                                                                                                                                                       | —                                |
| Anuncios al login            | Popup modal tras iniciar sesión                                                       | `LoginAnnouncements`: de a uno por prioridad, con tope diario del servicio; registra cada visualización.                                                                                                                       | `GET /notifications/me/announcements/pending`, `POST .../:id/shown`                                                                                                                                       | Sin anuncios: no aparece.        |
| Preferencias de notificación | Menú de usuario, «Preferencias de notificaciones» (ruta `/notifications/preferences`) | `NotificationPreferences`: canales por evento; los obligatorios (seguridad) bloqueados.                                                                                                                                        | `GET/PUT /notifications/me/preferences`                                                                                                                                                                   | Sin BFF: la opción no aparece.   |
| Web Push                     | Menú de usuario, «Activar notificaciones push»                                        | Sólo si el BFF publica clave VAPID. Al cerrar sesión el shell llama a `POST /push/subscriptions/unsubscribe` (`scope: session`) antes de destruirla (tope de espera 3 s; si falla, el logout sigue).                           | `GET /push/vapid-public-key` y alta de suscripción                                                                                                                                                        | Sin clave: la opción no aparece. |
| Paleta de comandos           | Topbar «Buscar…» o Ctrl/Cmd+K                                                         | Navega a los ítems visibles para la sesión.                                                                                                                                                                                    | Ninguno                                                                                                                                                                                                   | Sin resultados: vacía.           |
| Selector de idioma           | Topbar (junto a los controles de tema)                                                | `LocaleSwitcher` de `@konnectere/ui`: lista `SUPPORTED_LOCALES`, persiste la elección y re-traduce el shell, los módulos y la navegación al instante.                                                                          | Ninguno                                                                                                                                                                                                   | —                                |
| Selector de marca y tema     | Topbar                                                                                | Cambia la marca de `@konnectere/ui` y el tema claro/oscuro. El selector de marca se oculta si la config define una marca propia (`BRAND`/`BRAND_URL`).                                                                         | Ninguno                                                                                                                                                                                                   | —                                |

## Permisos y guard

Dos capas, ambas en la UI:

1. **Navegación**: `filterNavigation` y `prepareNavItems` ocultan los ítems cuyo `permission` no tiene la sesión.
   El shell trata `platform:admin` como permiso total (lo indica `hasPermission` de `@konnectere/contracts`).
2. **Rutas**: al construir el router, el shell indexa `path -> permiso` con todos los `NavItem` de todos los módulos
   y envuelve cada ruta privada con `RequirePermission` cuando encuentra un permiso para su path. Si hay varios,
   gana el prefijo más largo (`/admin/users/:id` usa `admin:users.read`).

El campo `permissions` del manifest (por ejemplo `crm` y `content` exportan `ALL_PERMISSIONS`) es **declarativo**:
el shell no lo lee. Por eso un permiso que no aparece en ningún `NavItem` no bloquea ninguna ruta del shell.

```mermaid
flowchart TD
  U[Navegación a una URL] --> P{¿Ruta pública?<br/>RootLayout}
  P -- sí --> PUB[Renderiza la página pública]
  P -- no --> RA{RequireAuth<br/>estado de sesión}
  RA -- loading --> SP[Spinner]
  RA -- anonymous --> LOG["Navigate a /auth/login?returnTo=ruta"]
  RA -- authenticated --> PR{¿Ruta con permiso<br/>en su NavItem?}
  PR -- no --> OUT[ModuleOutlet: Suspense + ModuleError]
  PR -- sí --> HP{hasPermission}
  HP -- sí --> OUT
  HP -- no --> DEN[ForbiddenPage en lugar de la pantalla]
  OUT -- error de render --> ERR[ErrorState con Reintentar]
```

Límites a tener presentes:

- El guard es sólo de UI. Un usuario que conoce la URL de un BFF puede llamarla; cada BFF valida el permiso en su
  propio backend (el CRM lo indica explícitamente en el manifest).
- Las rutas de un MFE que no tienen `NavItem` con `permission` no se bloquean en el shell. Cada MFE debe proteger
  las suyas con `RequirePermission` (los de `admin`, `crm` y `content` lo hacen).
- `RequirePermission` devuelve `null` mientras la sesión se carga, por eso el primer render de una ruta protegida
  no muestra el 403 antes de tiempo.

## Estados transversales

| Estado                         | Dónde aparece                                                 | Qué se ve                                                                                                               |
| ------------------------------ | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Carga de módulo                | `ModuleOutlet` (Suspense por módulo)                          | Skeleton con `role="status"` «Cargando módulo».                                                                         |
| Carga de sesión                | `RequireAuth`                                                 | Spinner centrado.                                                                                                       |
| Vacío                          | `HomePage` sin módulos visibles                               | `EmptyState` «No hay módulos disponibles».                                                                              |
| Error de módulo en runtime     | `ModuleError` (`errorElement` por módulo)                     | `ErrorState` con el nombre del módulo y botón «Reintentar» (recarga). El resto del shell sigue funcionando.             |
| Módulo omitido al arrancar     | `ModuleUnavailablePage` y alertas de `HomePage` / `AboutPage` | Motivo del fallo: manifest inválido, `init` con timeout, remote caído o registro ilegible.                              |
| Error fatal de arranque        | `main.tsx`                                                    | `ErrorState` «No se pudo iniciar la aplicación» (por ejemplo, `window.__KNX_ENV__` inválido).                           |
| Sin permiso                    | `RequirePermission` / `ForbiddenPage`                         | «Acceso denegado».                                                                                                      |
| Sesión expirada                | `apiFetch` ante un 401 fuera del flujo de auth                | Se reconsulta la sesión y `RequireAuth` redirige al login con `returnTo`.                                               |
| Problemas de red o 5xx/403/429 | Toast global                                                  | Aviso «Sin conexión con el servidor» o el `title` del problem+json. Los 400, 404, 409 y 422 los resuelve cada pantalla. |
