# konnectere-shell

[![CI](https://github.com/konnectere/konnectere-shell/actions/workflows/ci.yml/badge.svg)](https://github.com/konnectere/konnectere-shell/actions/workflows/ci.yml)
[![Docker](https://github.com/konnectere/konnectere-shell/actions/workflows/docker.yml/badge.svg)](https://github.com/konnectere/konnectere-shell/actions/workflows/docker.yml)
[![Release](https://github.com/konnectere/konnectere-shell/actions/workflows/release.yml/badge.svg)](https://github.com/konnectere/konnectere-shell/actions/workflows/release.yml)
![node](https://img.shields.io/badge/node-%3E%3D24-339933)
![license](https://img.shields.io/badge/license-MIT-blue)

> **English (short):** host application of the Konnectere micro-frontend platform. It composes MFE manifests
> (`KonnectereModule`) into one SPA: guarded routes, permission-filtered navigation, per-module error isolation,
> notification center (SSE + Web Push) and runtime configuration shared by a single Docker image. Build-time
> integration by default, optional Module Federation (runtime remotes). No business UI lives here.

Shell de **Konnectere**: la app que compone los micro frontends. No tiene pantallas de negocio; sólo layout,
navegación, sesión, notificaciones y la composición de los módulos que se registran en **un único archivo**.

```mermaid
flowchart LR
  Browser --> Ingress["Ingress / nginx"]
  Ingress -->|"/"| Shell["konnectere-shell (SPA)"]
  Ingress -->|"/api/auth/v1"| Auth["auth-bff"]
  Ingress -->|"/api/admin/v1"| Admin["admin-bff"]
  Ingress -->|"/api/crm/v1"| Crm["crm-bff"]
  Ingress -->|"/api/content/v1 (+SSE)"| Content["content (notificaciones)"]
  Registry["src/modules/registry.ts<br/>(manifests build-time)"] --> Shell
  Remotes["/config/remotes.json<br/>(opcional, MF_ENABLED)"] -. "loadRemote('id/module')" .-> Shell
  Shell --> UI["@konnectere/ui"]
```

## Documentación

Guía técnica en [`docs/guide/`](docs/guide/README.md): [pantallas y rutas](docs/guide/pantallas.md),
[configuración runtime y de build](docs/guide/configuracion.md) e [implementación](docs/guide/implementacion.md)
(desarrollo, Module Federation, CLI `pnpm mfe:*`, canales y creación de un MFE nuevo).

## Qué hace

- **Composición**: valida cada manifest con el esquema del contrato al arrancar; un manifest inválido, un `init`
  que falla o un remote caído se omite y se informa (home y `/about`), nunca impide el arranque.
- **Rutas**: públicas bajo `RootLayout`; privadas bajo `MainLayout` + `RequireAuth`. Una ruta privada cuyo
  `NavItem` declara `permission` se envuelve en `RequirePermission` (403 propio). Las rutas relativas de un
  módulo cuelgan de su `basePath`.
- **Navegación**: merge de `navigation` de todos los módulos, ordenada por `order` y filtrada por `hasPermission`
  (`platform:admin` ve todo). Paleta de comandos (Ctrl/Cmd+K) con las rutas permitidas.
- **Aislamiento**: cada módulo tiene su propio `errorElement` y `Suspense` (lazy loading): un MFE roto muestra un
  `ErrorState` y el resto sigue funcionando.
- **`ModuleContext`** por módulo: `http` (`/api/<id>/v1`, cookie de sesión, CSRF `__Host-<prefijo>_csrf` vía `readCsrfToken()`, `X-Request-Id`),
  `events` (EventBus compartido), `session` (`createSessionReader`) y `env` (subconjunto público). Políticas globales
  del cliente HTTP: 401 fuera del flujo de auth -> sesión expirada (se reconsulta y `RequireAuth` redirige al login);
  problem+json 5xx/403/429 y fallos de red -> toast (los 400/404/409/422 los resuelve cada módulo).
- **Notificaciones** (BFF `content`, `/api/content/v1`): campana con contador en vivo por SSE (`EventSource` con
  credenciales y reconexión con backoff), toast al llegar una, panel lateral paginado (leer, leer todas, borrar,
  sólo sin leer, enlaces internos/externos seguros). Si el BFF no responde la campana se oculta sin ruido. Web Push
  opcional desde el menú de usuario, sólo si el BFF publica una clave VAPID (`public/sw.js`).
- **Páginas propias**: home con una tarjeta por módulo accesible, 404, 403 y `/about` (versión y fecha de build).

## Agregar un MFE: `pnpm mfe:add`

`src/modules/registry.ts` y `src/app.css` se mantienen con la CLI `scripts/mfe/cli.mjs` (marcadores `mfe:*`, no editar entre
ellos a mano). Necesita acceso al registro de GitHub Packages (ver Desarrollo); si no hay token en el entorno lo toma de
`gh auth token` y sólo viaja en el entorno del proceso hijo.

```bash
pnpm mfe:add crm                      # canal inferido de la rama: develop -> beta, qa -> next, master -> latest
pnpm mfe:add crm --channel latest     # canal explícito (en cualquier rama; fuera de las largas el default es beta)
pnpm mfe:add crm --mode remote --url https://cdn.example.com/crm/remoteEntry.js --env qa   # Module Federation
pnpm mfe:remove crm [--mode remote --env qa]
pnpm mfe:list [--offline]             # instalado, versión, canal y si está atrasado respecto del dist-tag
pnpm mfe:sync-channel next            # reinstala todos los MFEs registrados a la versión del canal (promociones)
```

Modo build (por defecto): instala `@konnectere/<id>-web@npm:@konnectere/konnectere-<id>-web@<versión exacta>` (alias, ADR 0006),
agrega `import { <id>Module }` y el registro entre `// mfe:imports:*` y `// mfe:modules:*`, y el
`@source '../node_modules/@konnectere/<id>-web/dist'` entre los marcadores de `src/app.css`. Es idempotente. La
navegación, las rutas, los permisos y el contexto salen del manifest; el shell nunca importa de un MFE fuera de ese archivo.
Si el MFE es nuevo en el ecosistema, agregá el prefijo `/api/<id>` al ingress y `DEV_PROXY_<ID>` al proxy de desarrollo.

**Criterio de canal**: se instala la versión exacta del dist-tag del canal. Si el paquete todavía no publicó ese
dist-tag (por ejemplo un MFE sin `-beta` o `-next`), se usa `latest` y la CLI lo avisa; cuando publique el canal, un
`pnpm mfe:sync-channel <canal>` lo mueve. Por eso en `develop`/`qa`, mientras un MFE sólo tenga `latest`, queda en `latest`.
Los releases nuevos de un MFE llegan solos con las palabras clave del ADR 0011 (`mfe-bump.yml`).

### Paso extra en modo Module Federation (runtime, ADR 0002)

Sin recompilar el shell: activar `MF_ENABLED=true` y publicar el remote en `config/remotes.json`
(esquema `RemoteRegistry` del contrato):

```json
[{ "id": "crm", "url": "https://cdn.example.com/crm/remoteEntry.js", "enabled": true }]
```

El remote expone `./module` (default export `KonnectereModule`) y se carga con `loadRemote('crm/module')`; pasa por
la misma validación y composición. Un remote caído (red, timeout de 10 s, sin `./module`) se registra como `ModuleFailure` (se omite del menú y su ruta muestra «El módulo no está disponible»).
Compartidos singleton: `react`, `react-dom`, `react-router`, `@tanstack/react-query`, `@konnectere/ui`,
`@konnectere/contracts`. En el contenedor los orígenes de `remotes.json` se agregan solos a la CSP. Compatibilidad:
`@module-federation/vite` 1.26.0 compila sobre Vite 8.4 (verificado en este repo con `vite build` y la imagen Docker);
la carga de un remote real no se probó con un remote publicado (los tests usan un loader falso).

## Configuración runtime (misma imagen en todos los ambientes)

`/config/env.js` define `window.__KNX_ENV__`; `src/config/env.ts` lo valida con zod y es la **única** fuente de env
(prohibido `import.meta.env` fuera de ahí, lo exige ESLint). En el contenedor lo genera
`docker/18-knx-config.envsh` al arrancar desde variables de entorno:

| Variable                                                                              | Default                | Descripción                                                                   |
| ------------------------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------- |
| `APP_NAME`                                                                            | `Konnectere`           | Nombre en título y bienvenida                                                 |
| `DEFAULT_BRAND`                                                                       | `default`              | Marca inicial de `@konnectere/ui` (`default`, `emerald`, `slate-...`)         |
| `BRAND` / `BRAND_URL`                                                                 | -                      | Marca propia: JSON inline (gana) o URL de un JSON; error -> `DEFAULT_BRAND`   |
| `DEFAULT_LOCALE`, `SUPPORTED_LOCALES`                                                 | navegador / `es,en`    | Idioma inicial y selector (CSV)                                               |
| `I18N_OVERRIDES_URL`                                                                  | -                      | JSON `{ idioma: { namespace: { clave: texto } } }` para renombrar textos      |
| `MF_ENABLED`                                                                          | `false`                | Activa Module Federation                                                      |
| `REMOTES_URL`                                                                         | `/config/remotes.json` | Registro de remotes                                                           |
| `SENTRY_DSN`                                                                          | -                      | Opcional; sin dependencia: inicializa `window.Sentry` si el operador lo carga |
| `ENVIRONMENT`                                                                         | `development`          | Etiqueta de ambiente                                                          |
| `COOKIE_PREFIX`                                                                       | `knx`                  | Prefijo de cookies de sesión/CSRF; el mismo valor que en auth-bff y los BFFs  |
| `REMOTES_JSON`                                                                        | -                      | Contenido de `remotes.json` (alternativa a montar `/etc/knx/remotes.json`)    |
| `CSP_EXTRA_ORIGINS`                                                                   | -                      | Orígenes extra para la CSP (espacio-separados)                                |
| `API_UPSTREAM`, `AUTH_UPSTREAM`, `ADMIN_UPSTREAM`, `CRM_UPSTREAM`, `CONTENT_UPSTREAM` | -                      | Proxy `/api/*` del propio nginx (para correr sin ingress); vacío = 404        |

Base path (build-time): `BASE_PATH=/shell/ pnpm build` (o `--build-arg BASE_PATH=`); el router usa el `basename` derivado.
Servirlo bajo un prefijo requiere que el proxy delante quite ese prefijo.

## Desarrollo

```bash
corepack enable && pnpm install        # necesita token con read:packages (ver abajo)
pnpm dev:mocks                         # sin backends: MSW (usuario demo / contraseña demo)
pnpm dev                               # con BFFs reales: proxy /api/auth->3001 admin->3002 crm->3003 content->3004
```

Targets del proxy por env: `DEV_PROXY_AUTH`, `DEV_PROXY_ADMIN`, `DEV_PROXY_CRM`, `DEV_PROXY_CONTENT`.
`VITE_MOCKS=true` activa MSW (handlers de sesión, proveedores y notificaciones con SSE en `src/mocks`).
El ecosistema completo (Postgres, Redis, IdP, BFFs) se levanta con el compose del platform; en este repo
`docker-compose.yml` sólo levanta el shell (imagen de producción) contra los BFF locales:

```bash
NPM_TOKEN=$(gh auth token) docker compose up --build    # http://localhost:8080
```

### Kit de e2e (`@konnectere/e2e-kit`)

Los specs usan el kit de konnectere-platform (`docs/guide/e2e-kit.md` allí): `playwright.config.ts` con `konnectereConfig`
(locale es-ES, `@real` sólo con `E2E_REAL=true`, trace/screenshot/video al fallar), fixtures `login`, `shell` (`ShellPage`:
sidebar, menú de usuario, idioma, paleta, campana), `problems` (errores de consola y 5xx), `sessionMock`/`sessionPermissions`
(sesión simulada en los mocks MSW, sin login) y `setRuntimeEnv` (`window.__KNX_ENV__`). `e2e/a11y-session.spec.ts` aplica
`expectA11y` (lang, title, un único main, alt, nombres accesibles y labels) al login, la home, «Acerca de» y el 404, y
prueba una sesión simulada con permisos acotados (sólo CRM, admin con 403 propio).

### E2E de Module Federation (`pnpm e2e`, `e2e/federation.spec.ts`)

Carga un remote real en el navegador: `e2e/remote-fixture` se compila con `@module-federation/vite` (mismo contrato que el
`build:remote` de los MFEs), se sirve en `:4175` y el shell se configura con `window.__KNX_ENV__` (`MF_ENABLED=true`) y un
registro de remotes generado en `dist-e2e/config` (`e2e/prepare-dist.mjs`). Cubre: remote cargado y compartiendo la sesión
(`@konnectere/auth-web` singleton), remote caído (el shell arranca y muestra «módulo no disponible») y registro inválido.

### E2E real del ecosistema (`pnpm e2e:real`)

Spec `@real` (`e2e/real.spec.ts`), sólo con `E2E_REAL=true`: login local (admin del seed), login por Keycloak
(`demo.admin`), home con los 4 módulos, pantallas de admin, crm (kanban) y content (vista previa), difusión de content
que llega a la campana por SSE, logout y un usuario sólo `crm-viewer` (`demo.viewer`: sin admin ni content, crm sin
acciones de escritura), más operaciones principales (crear empresa, contacto, oportunidad y plantilla, verificando que no haya errores
de consola ni 5xx) y, con `E2E_ADMIN_IDENTITY=keycloak` y admin-bff en `IDENTITY_ADMIN_ADAPTER=keycloak`, la creación de un rol
desde admin-web comprobada contra la Admin API de Keycloak. Requisitos: compose del platform (`docker compose --profile infra --profile idp --profile mail up -d`),
`auth-bff` (3001, con `pnpm db:seed`), `admin-bff` (3002), `crm-bff` (3003, con seed) y `content` (3004; otro puerto con
`DEV_PROXY_CONTENT`), cada uno con su `.env.template`. El shell se sirve en `:5173` (build sin mocks + preview) porque los
redirect URI de Keycloak y `APP_BASE_URL` del auth-bff apuntan ahí; no se usa `vite dev` porque el optimizador de
dependencias recarga la página en frío y duplica el render.

Token para instalar paquetes privados (pnpm 12 ignora `${VAR}` en `.npmrc`; el token nunca va a disco):

```bash
export "npm_config_//npm.pkg.github.com/:_authToken=$(gh auth token)"   # bash
```

## Scripts

| Script                                  | Qué hace                                                                |
| --------------------------------------- | ----------------------------------------------------------------------- |
| `pnpm lint` / `typecheck` / `test`      | ESLint, `tsc --noEmit`, Vitest + Testing Library (umbral 80% líneas)    |
| `pnpm build`                            | Typecheck + Vite (con plugin de Module Federation)                      |
| `pnpm e2e`                              | Playwright con MSW (login, navegación, campana, logout, a11y básica)    |
| `pnpm e2e:real`                         | Specs `@real` contra compose + auth-bff (`E2E_REAL=true`)               |
| `pnpm check:size`                       | Presupuesto de bundle (`bundle-budget.json`, gzip/brotli) tras el build |
| `pnpm mfe:add/remove/list/sync-channel` | Alta, baja, listado y sincronía de canal de MFEs (ver arriba)           |
| `pnpm verify`                           | lint + typecheck + test + build + términos prohibidos                   |

## Despliegue

- **Docker**: `docker build --secret id=npm_token,env=NPM_TOKEN -t konnectere-shell .` (el token es un build secret,
  nunca ARG). Multi-stage, `nginx-unprivileged` en `:8080`, non-root. `/healthz` para probes. `index.html`,
  `config/env.js`, `remotes.json` y `sw.js` sin caché; `/assets/` inmutable; CSP y cabeceras de seguridad.
  Imagen: `ghcr.io/konnectere/konnectere-shell:<version>` (tags `latest` en master, `next` en qa y `beta` en develop, más la versión).

  ```bash
  docker run --rm -p 8080:8080 -e APP_NAME="Mi Plataforma" -e ENVIRONMENT=qa konnectere-shell
  curl localhost:8080/config/env.js
  ```

- **Kubernetes** (`k8s/`, kustomize): `base` (Deployment con límites, probes, HPA, PDB, NetworkPolicy), componentes
  `web` (nginx sin privilegios) y `runtime-config` (carpeta `config` escribible + `remotes.json` desde ConfigMap),
  `ingress` de ejemplo (`/` -> shell, `/api/auth|admin|crm|content` -> cada BFF; el stream SSE en un Ingress aparte con
  las anotaciones sin buffering) y overlays `develop`, `qa`, `production` (`remotes.json` por ambiente).
  `kubectl kustomize k8s/overlays/<ambiente>`.
- **CI/CD** (GitHub Actions): `CI` (job `verify`: audit, lint, typecheck, test, build, presupuesto de bundle con reporte en
  el PR y kustomize; job `e2e` con MSW sólo en PRs y en qa/master), `Dependabot` + auto-merge de patch/minor,
  `MFE bump` (ADR 0011; `workflow_dispatch` o `repository_dispatch`), `MFE drift report` (apagado: se activa con la
  variable `MFE_DRIFT_REPORT=true`), `Release` (semantic-release; master =
  estable, qa = `next`, develop = `beta`), `Docker` (imagen en ghcr) y `Deploy` (se omite sin el secret `KUBE_CONFIG_B64`).

## Estructura

```
src/modules/     registry.ts (único punto de alta), compose.ts (validación, navegación, permisos), context.ts
src/router/      rutas, error boundary y Suspense por módulo
src/layouts/     RootLayout, MainLayout (AppShell + Sidebar + Topbar)
src/features/    notifications (api, SSE, panel, push)
src/federation/  registro de remotes y loader de Module Federation (import dinámico)
src/auth/        costura con @konnectere/auth-web
src/config/      env.ts (única fuente de configuración)
```

Arquitectura: [ARCHITECTURE.md](./ARCHITECTURE.md). Contribuir: [CONTRIBUTING.md](./CONTRIBUTING.md).
Seguridad: [SECURITY.md](./SECURITY.md).

## Licencia

MIT © 2026 José Panza.
