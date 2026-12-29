# Implementación

Paso a paso para correr el shell, integrar MFE y crear uno nuevo. Las variables están en
[configuracion.md](configuracion.md) y las rutas en [pantallas.md](pantallas.md).

## Requisitos

| Herramienta       | Versión                                     | Fuente en el repo                                             |
| ----------------- | ------------------------------------------- | ------------------------------------------------------------- |
| Node.js           | `>=24` (`.nvmrc`: `24`)                     | `engines.node` de `package.json`                              |
| pnpm              | `12.29.0`                                   | `packageManager` de `package.json`                            |
| GitHub CLI (`gh`) | Autenticado con acceso a GitHub Packages    | Token de lectura del registro `@konnectere`                   |
| Docker            | Opcional: sólo para la imagen de producción | `Dockerfile` (`NODE_VERSION=24`, `NGINX_VERSION=1.29-alpine`) |

Activar pnpm con `corepack enable` (la versión la fija `packageManager`). No usar npm ni yarn: el repo es sólo pnpm.

## Instalar dependencias

El paquete `@konnectere/*` está en GitHub Packages. El token entra por entorno y no se guarda en el repo:

```bash
npm_config_//npm.pkg.github.com/:_authToken=$(gh auth token) pnpm install
```

`pnpm install` también corre `husky` (`prepare`), que instala los hooks de `pre-commit` (lint-staged y
`scripts/check-forbidden.mjs`) y `commit-msg` (commitlint).

## Correr en desarrollo

### Con mocks (sin backends)

```bash
pnpm dev:mocks
```

Equivale a `VITE_MOCKS=true vite`. MSW (`src/mocks/handlers.ts`) responde la sesión, los proveedores, el login local,
el logout, la recuperación de contraseña y la campana de notificaciones con SSE (componentes de `@konnectere/content-web`), los anuncios al login y las preferencias. El usuario es `demo` con contraseña
`demo` y tiene el permiso `platform:admin`, así que ve todos los módulos.

### Contra los BFF reales

```bash
pnpm dev
```

`vite dev` proxia `/api/<modulo>` a los BFF según `DEV_PROXY_*`. Puertos por defecto:

| Prefijo        | BFF                      | Destino por defecto     |
| -------------- | ------------------------ | ----------------------- |
| `/api/auth`    | auth-bff                 | `http://localhost:3001` |
| `/api/admin`   | admin-bff                | `http://localhost:3002` |
| `/api/crm`     | crm-bff                  | `http://localhost:3003` |
| `/api/content` | content (notificaciones) | `http://localhost:3004` |

El ecosistema completo (Postgres, Redis, IdP y BFF) se levanta desde `konnectere-platform`. Para correr sólo el shell
en contenedor contra BFF del host:

```bash
NPM_TOKEN=$(gh auth token) docker compose up --build    # http://localhost:8080
```

El compose usa `host.docker.internal` para `AUTH_UPSTREAM`, `ADMIN_UPSTREAM`, `CRM_UPSTREAM` y `CONTENT_UPSTREAM`.

### Verificación antes de subir cambios

```bash
pnpm verify
```

Ejecuta, en orden: `lint`, `typecheck`, `test` (Vitest con cobertura, umbral de líneas 80 %), `build` (`tsc` y
`vite build`) y `verify:forbidden`. Los tests de `scripts/mfe/` también corren con Vitest.

## Build y servicio estático

```bash
pnpm build             # tsc --noEmit && vite build -> dist/
BASE_PATH=/shell/ pnpm build   # app bajo un prefijo
pnpm preview           # sirve dist/ con el mismo proxy de desarrollo
```

En producción no hay `vite preview`: nginx sirve `dist/` y el `env.js` del contenedor (ver
[configuracion.md](configuracion.md#2-variables-del-contenedor-dockerknx-config-envsh)).

## Module Federation en runtime

Hay dos formas de integrar un MFE:

| Modo                            | Cuándo se resuelve       | Qué requiere                                                                       | Cambia el build del shell     |
| ------------------------------- | ------------------------ | ---------------------------------------------------------------------------------- | ----------------------------- |
| **Build-time** (por defecto)    | Al compilar el shell     | Paquete npm `@konnectere/konnectere-<id>-web` publicado                            | Sí: `registry.ts` y `app.css` |
| **Runtime** (Module Federation) | Al arrancar el navegador | Remote publicado con `build:remote`, `MF_ENABLED=true` y entrada en `remotes.json` | No                            |

### Lado del MFE

El MFE expone `./module` (default export `KonnectereModule`) con `@module-federation/vite`. Su `vite.remote.config.ts`
se compila con `pnpm build:remote`. El remote debe declarar como singleton las mismas librerías que el shell (`SHARED` en `vite.config.ts`):
`react`, `react-dom`, `react-router`, `@tanstack/react-query`, `@konnectere/ui`, `@konnectere/contracts` y
`@konnectere/auth-web`. El fixture de e2e (`e2e/remote-fixture/vite.config.ts`) es un ejemplo de esa declaración.

### Lado del shell

1. `MF_ENABLED=true` (runtime, sección [configuracion.md](configuracion.md#1-config-runtime-windowknx_env)).
2. `REMOTES_URL` apunta a un JSON con el esquema `RemoteRegistry` de `@konnectere/contracts`:

```json
[{ "id": "reportes", "url": "https://mfe.example.com/reportes/remoteEntry.js", "enabled": true }]
```

3. Al arrancar, `fetchRemoteRegistry` descarga el registro (`cache: 'no-store'`). `loadRemoteModules` carga cada entrada
   `enabled` en paralelo con `registerRemotes(..., { type: 'module', force: true })` y `loadRemote('<id>/module')`.
   Cada carga tiene un timeout de 10 s. Un fallo se convierte en `ModuleFailure` y no bloquea a los demás.
4. El remote pasa por la misma validación y composición que un módulo build-time (ver el diagrama de resolución).

En el contenedor, los orígenes de las `url` de `remotes.json` se agregan solos a `script-src`, `style-src` y
`connect-src` de la CSP (`docker/security-headers.inc.template`), así que no hace falta `CSP_EXTRA_ORIGINS` para ellos.

En Kubernetes, cada overlay de ambiente aporta su `remotes.json` como ConfigMap `konnectere-shell-remotes`, montado en
`/etc/knx`. La CLI `pnpm mfe:add ... --mode remote` escribe ese archivo (`k8s/overlays/<ambiente>/remotes.json`). Para
que el shell lo use hay que poner `MF_ENABLED: 'true'` en el ambiente.

### Prueba de integración (e2e)

`pnpm e2e` incluye `e2e/federation.spec.ts`. Compila `e2e/remote-fixture` (mismo contrato que un MFE real) y comprueba:
remote cargado y sesión compartida, remote caído (el shell arranca y muestra «no disponible») y registro inválido.
Los tests unitarios de `src/federation/` usan un loader falso; la carga contra un remote publicado no está cubierta
por tests del repo.

## CLI de MFE: `pnpm mfe:*`

La CLI es `scripts/mfe/cli.mjs` (ADR 0011). Edita `src/modules/registry.ts` y `src/app.css` sólo entre sus marcadores:

| Marcador                                            | Dónde         | Contenido que mantiene la CLI                          |
| --------------------------------------------------- | ------------- | ------------------------------------------------------ |
| `// mfe:imports:start` / `// mfe:imports:end`       | `registry.ts` | `import { <id>Module } from '@konnectere/<id>-web';`   |
| `// mfe:modules:start` / `// mfe:modules:end`       | `registry.ts` | `<id>Module,` dentro del arreglo `registeredModules`.  |
| `/* mfe:sources:start */` / `/* mfe:sources:end */` | `src/app.css` | `@source '../node_modules/@konnectere/<id>-web/dist';` |

No editar a mano lo que está entre marcadores. Si faltan, la CLI falla con `faltan los marcadores`.

### Comandos

| Comando                                                                     | Qué hace                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm mfe:add <id> [--channel beta\|next\|latest]`                          | Modo build. Resuelve el dist-tag del canal, instala `@konnectere/<id>-web@npm:@konnectere/konnectere-<id>-web@<versión exacta>` con `pnpm add --save-exact`, agrega import y registro, y el `@source` en `app.css`. Idempotente. |
| `pnpm mfe:add <id> --mode remote --url <url> --env develop\|qa\|production` | Modo runtime. No instala nada. Agrega o actualiza `{ id, url, enabled: true }` en `k8s/overlays/<env>/remotes.json`. La url debe ser `http(s)`.                                                                                  |
| `pnpm mfe:remove <id>`                                                      | Quita import, registro y `@source`, y ejecuta `pnpm remove @konnectere/<id>-web` si estaba en `package.json`.                                                                                                                    |
| `pnpm mfe:remove <id> --mode remote --env <env>`                            | Quita la entrada de `k8s/overlays/<env>/remotes.json`.                                                                                                                                                                           |
| `pnpm mfe:list [--offline]`                                                 | Una fila por MFE registrado: alias, versión instalada, canal y si está «ATRASADO» respecto del dist-tag del mismo canal. `--offline` no consulta el registro.                                                                    |
| `pnpm mfe:sync-channel <beta\|next\|latest>`                                | Reinstala a la versión del canal todos los MFE registrados que estén desactualizados (promociones).                                                                                                                              |

`--channel` sólo aplica a `mfe:add` en modo build. Sin `--channel`, `mfe:add` usa el canal de la rama actual.

### Canales

| Rama del shell                     | Canal por defecto de `mfe:add` | Dist-tag que se instala | Ambiente que sigue |
| ---------------------------------- | ------------------------------ | ----------------------- | ------------------ |
| `develop`                          | `beta`                         | `beta`                  | develop            |
| `qa`                               | `next`                         | `next`                  | qa                 |
| `master`                           | `latest`                       | `latest`                | producción         |
| Cualquier otra (`feature/*`, etc.) | `beta`                         | `beta`                  | —                  |

Reglas que aplica la CLI:

- Se elige la versión **más nueva por semver** entre el dist-tag del canal y los de los canales más estables:
  `beta` = max(beta, next, latest), `next` = max(next, latest), `latest` = latest. Si el dist-tag del canal no existe o
  quedó detrás de uno más estable (por ejemplo `next` 1.0.4-next.1 frente a `latest` 1.0.4), se usa el más estable y se
  avisa. Cuando el canal lo supere, corré `pnpm mfe:sync-channel <canal>` para moverlo. `mfe:list` y el reporte de atraso
  comparan contra la misma versión efectiva.
- `--channel` tiene prioridad sobre la rama. Valores válidos: `beta`, `next`, `latest`.
- La CLI pide el token con `npm_config_//npm.pkg.github.com/:_authToken` o `NODE_AUTH_TOKEN`, y si no están usa
  `gh auth token`. El token viaja sólo en el entorno del proceso hijo.
- Las versiones se instalan **exactas**. Por eso `mfe:list` puede marcar «ATRASADO» y `mfe:sync-channel` es el paso que
  las mueve. Las versiones nuevas también llegan solas por el workflow `mfe-bump.yml` (ADR 0011).

## Promoción entre ramas

`develop`, `qa` y `master` difieren a propósito en `package.json`, `pnpm-lock.yaml` y `CHANGELOG.md`: cada rama lleva su
versión, los MFE de su canal y las notas de su release. Un PR normal `develop`→`qa` o `qa`→`master` arrastra esos tres
archivos del origen y mete betas en qa y master. Por eso la promoción no se hace con un PR a mano
(ADR 0015 de `konnectere-platform`).

| Pieza                                                                       | Qué hace                                                                                                                                                                                               |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Workflow `MFE promote` (`mfe-promote.yml`, `workflow_dispatch`)             | Opciones `develop-to-qa`, `qa-to-master`, `master-to-qa`, `qa-to-develop`. Corta `prom/<origen>-to-<destino>` desde el destino, mergea el origen y restaura los tres archivos del destino. Abre el PR. |
| `node scripts/mfe/promote.mjs --from develop --to qa [--dry-run] [--no-pr]` | Lo mismo en local (necesita `gh` autenticado).                                                                                                                                                         |
| Guarda de canal (paso del job `verify` de `ci.yml`)                         | En PRs hacia `qa` y `master` falla si el PR cambia un `@konnectere/*-web` a otro canal: `qa` no acepta `-beta`, `master` sólo estables. Al estar en `verify`, la cubre el check requerido.             |

Pasos: correr el workflow, esperar el CI del PR `prom/*`, mergear con merge commit y, tras el release de `master`, hacer
el back-merge (`master-to-qa`, luego `qa-to-develop`). Si el origen no aporta nada más que esos tres archivos, el script
no abre PR. Un conflicto en otro archivo aborta: resolverlo a mano en la rama `prom/*`. Los workflows y scripts son
plantillas de `konnectere-platform` (`sync-templates --kind web --shell`): no se editan acá (excepto el paso de guarda de `ci.yml`, que es `konnectere:keep`).

En GitLab, `.gitlab/ci/mfe-promote.yml` trae el job `mfe-channel-guard` (MRs hacia `qa`/`master`) y el job manual `mfe-promote`
("Run pipeline" con `PROMOTION`; abre el MR por push options y requiere `MFE_BUMP_TOKEN`).

## Crear un MFE nuevo desde cero

El ejemplo crea el MFE `reportes`: paquete `@konnectere/konnectere-reportes-web`, alias `@konnectere/reportes-web`,
export `reportesModule` y basePath `/reportes`. La CLI deriva esos nombres del id (`names()` en `cli.mjs`); el id acepta
minúsculas, números y guiones.

### 1. Crear el repositorio con las plantillas

Desde `konnectere-platform`, con el repo nuevo al lado:

```bash
node scripts/sync-templates.mjs ../konnectere-reportes-web --kind lib --mfe --name konnectere-reportes-web --dry-run
node scripts/sync-templates.mjs ../konnectere-reportes-web --kind lib --mfe --name konnectere-reportes-web
```

| Flag                   | Efecto                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------ |
| `--kind web\|lib\|bff` | Tipo de repo. Un MFE es `lib` (publica un paquete npm) con CI de librería y release de librería. |
| `--mfe`                | Agrega `mfe-notify.yml`, `scripts/mfe/notify.mjs` y `scripts/mfe/lib.mjs` (ADR 0011).            |
| `--name <repo>`        | Nombre del repo destino en las plantillas.                                                       |
| `--dry-run`            | Lista lo que escribiría sin tocar archivos.                                                      |
| `--shell`              | Sólo para el shell (`--kind web`). No aplica a un MFE.                                           |
| `--migrate`            | Sólo para BFF con Prisma. No aplica a un MFE.                                                    |

Los archivos marcados con `konnectere:keep` no se sobrescriben. `.gitlab/ci/extensions.yml` y `.npmrc` sólo se crean si
faltan.

### 2. Paquete

`package.json` del MFE (campos relevantes, tomados de la forma de los MFE existentes):

```json
{
  "name": "@konnectere/konnectere-reportes-web",
  "version": "0.1.0",
  "type": "module",
  "main": "./dist/index.js",
  "module": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js" },
    "./package.json": "./package.json"
  },
  "sideEffects": false,
  "publishConfig": { "registry": "https://npm.pkg.github.com", "access": "restricted" },
  "scripts": {
    "build": "vite build && pnpm build:types",
    "build:types": "tsc -p tsconfig.build.json",
    "build:remote": "vite build --config vite.remote.config.ts"
  },
  "peerDependencies": {
    "@konnectere/auth-web": "^1.0.1",
    "@konnectere/contracts": "^1.3.1",
    "@konnectere/ui": "^1.0.1",
    "@tanstack/react-query": "^5.0.0",
    "@tanstack/react-table": "^9.3.0",
    "react": "^19.2.0",
    "react-dom": "^19.2.0",
    "react-hook-form": "^7.60.0",
    "react-router": "^8.5.0"
  }
}
```

La versión inicial la publica el release automático (`semantic-release`). El MFE no debe depender del shell.

### 3. Manifest y rutas (`src/module.tsx`)

> **Textos:** el MFE define su catálogo con `defineMessages('<id>', { es, en })` (namespace = `id` del módulo), expone un
> hook `useReportesT = () => useT(reportesMessages.ns)` y arma la navegación con un helper `reportesText(locale, clave)`
> a partir de `ctx.i18n.locale`. Así el shell puede re-traducir los labels y aplicar los overrides del operador. Ver
> `docs/guide/i18n.md` de `konnectere-crm-web` y `konnectere-ui/docs/guide/i18n-marca.md`.

```tsx
import { defineModule, type KonnectereModule, type Permission } from '@konnectere/contracts';
import { RequireAuth, RequirePermission } from '@konnectere/auth-web';
import type { ReactElement } from 'react';
import { setModuleHttp } from './api/default-client';
import { ReportesPage } from './pages/reportes-page';

const PERM_READ: Permission = 'reportes:reports.read';

/** Cada ruta exige sesión y su permiso. El BFF vuelve a validarlo. */
const guarded = (permission: Permission, element: ReactElement): ReactElement => (
  <RequireAuth>
    <RequirePermission permission={permission}>{element}</RequirePermission>
  </RequireAuth>
);

export const reportesModule: KonnectereModule = defineModule({
  id: 'reportes',
  displayName: 'Reportes',
  version: __REPORTES_WEB_VERSION__,
  basePath: '/reportes',
  permissions: [PERM_READ],
  navigation: [
    {
      id: 'reportes',
      label: 'Reportes',
      path: '/reportes/reports',
      icon: 'bar-chart',
      order: 500,
      children: [
        {
          id: 'reportes-list',
          label: 'Listado',
          path: '/reportes/reports',
          icon: 'file-text',
          order: 1,
          permission: PERM_READ,
        },
      ],
    },
  ],
  routes: {
    private: [{ path: 'reports', element: guarded(PERM_READ, <ReportesPage />) }],
  },
  init(ctx) {
    setModuleHttp(ctx.http);
  },
});

export default reportesModule;
```

Reglas que sigue este ejemplo y que el shell necesita:

- `path` de la navegación **absoluto**, igual a la ruta resultante (`basePath` + ruta relativa). Sin eso el guard del
  shell no encuentra el permiso.
- `permission` en formato `modulo:recurso.accion`.
- `__REPORTES_WEB_VERSION__` se define en `vite.config.ts` (`define`) con la versión de `package.json` y se declara en
  `src/vite-env.d.ts`, igual que en los demás MFE.
- `setModuleHttp` es un helper propio del MFE (`src/api/default-client.ts`) que guarda `ctx.http`. Las llamadas van a
  `/api/reportes/v1/...`. El BFF `reportes` debe existir y el ingress tiene que enrutar `/api/reportes`.
- `init` corre una sola vez con `ModuleContext`. Si tarda más de 10 s o falla, el módulo queda fuera (ver diagrama de
  resolución).

### 4. Publicar

El flujo de ramas y releases es el del ecosistema: `feat/*` → `develop` (publica `beta`) → `qa` (`next`) → `master`
(`latest`). Ver la guía de la plataforma. El release automático del MFE publica el dist-tag del canal de la rama.
Cuando el MFE publique `beta`, `mfe:add` lo instala; si todavía sólo tiene `latest`, la CLI cae a `latest` y avisa.

### 5. Registrar en el shell

```bash
pnpm mfe:add reportes                  # rama develop -> canal beta
pnpm mfe:list                          # confirma alias, versión y canal
```

El cambio en `src/modules/registry.ts` queda así:

```ts
// mfe:imports:start
import { adminModule } from '@konnectere/admin-web';
import { crmModule } from '@konnectere/crm-web';
import { contentModule } from '@konnectere/content-web';
import { reportesModule } from '@konnectere/reportes-web';
// mfe:imports:end
// ...
// mfe:modules:start
  adminModule,
  crmModule,
  contentModule,
  reportesModule,
// mfe:modules:end
```

### 6. Pasos manuales (la CLI no los hace)

- **Ingress**: agregar `path: /api/reportes` (Prefix) hacia el Service del BFF de reportes en `k8s/ingress/ingress.yaml`.
  Hoy hay una entrada por cada BFF (`/api/auth`, `/api/admin`, `/api/crm`, `/api/content`). Sin esa entrada el `/api/reportes`
  cae en `/` y devuelve el shell.
- **Proxy de desarrollo**: agregar `'/api/reportes': target('DEV_PROXY_REPORTES', <puerto>)` en el objeto `proxy` de
  `vite.config.ts`. Hoy el proxy sólo conoce `auth`, `admin`, `crm` y `content`. Agregar también `DEV_PROXY_REPORTES` en
  `.env.example` si se usa.
- **Modo runtime (opcional)**: `pnpm mfe:add reportes --mode remote --url https://mfe.example.com/reportes/remoteEntry.js --env develop`
  y `MF_ENABLED: 'true'` en el overlay del ambiente. Si el mismo id ya existe en build-time, el remote se rechaza como
  «id duplicado».

### 7. Verificar

```bash
pnpm mfe:list
pnpm verify
pnpm dev:mocks       # el MFE sólo aparece si su paquete está instalado y compilado
pnpm e2e
```

Con `pnpm dev` y el BFF `reportes` levantado, el usuario debe ver la tarjeta «Reportes» en la home y el ítem en la
sidebar. Un usuario sin `reportes:reports.read` no debe verlos, y `/reportes/reports` muestra «Acceso denegado».

## Diagramas

### Arranque del shell y carga de configuración

Fuente: `src/main.tsx`, `src/config/env.ts`, `src/config/runtime.ts`, `src/bootstrap.ts`, `docker/18-knx-config.envsh`.

```mermaid
flowchart TD
  A["Contenedor: 18-knx-config.envsh<br/>escribe config/env.js, remotes.json y CSP"] --> B["index.html carga /config/env.js<br/>(window.__KNX_ENV__)"]
  B --> C["main.tsx: start()"]
  C --> D["readEnv(): window.__KNX_ENV__<br/>+ overrides VITE_* (sólo dev) -> zod"]
  D -- inválido --> FATAL["ErrorState: No se pudo iniciar la aplicación"]
  D -- válido --> T["initTelemetry (SENTRY_DSN opcional)"]
  T --> M{MOCKS?}
  M -- sí --> MSW["startMocks (MSW)"]
  M -- no --> RC["loadRuntimeConfig(env)"]
  MSW --> RC
  RC --> BR["marca: BRAND inline, o BRAND_URL (timeout 5 s)<br/>brandFromConfig + applyBrand<br/>error -> log y DEFAULT_BRAND"]
  RC --> OV["overrides: I18N_OVERRIDES_URL<br/>error -> log y textos base"]
  BR --> LC["idioma inicial: guardado, DEFAULT_LOCALE,<br/>navegador, es"]
  OV --> LC
  LC --> BS["bootstrap(env, { locale })"]
  BS --> SV["QueryClient, EventBus, createSessionReader,<br/>apiFetch (401, problem+json, red)"]
  SV --> MF{MF_ENABLED?}
  MF -- sí --> RR["fetchRemoteRegistry(REMOTES_URL)"]
  RR --> RL["loadRemoteModules: timeout 10 s por remote"]
  MF -- no --> CAND["candidatos = registeredModules"]
  RL --> CAND
  CAND --> VM["validateModules: esquema zod,<br/>id y basePath únicos"]
  VM --> IM["initModules: init(ctx) con timeout 10 s,<br/>aislado por módulo"]
  IM --> NL["indexNavLabels: clave de catálogo<br/>de cada label de navegación"]
  NL --> R["createAppRouter(modules, failures, BASE_URL)<br/>I18nProvider + ThemeProvider + RouterProvider"]
  R --> UI["MainLayout / HomePage<br/>(labels re-traducidos al idioma activo)"]
```

### Resolución de módulos: build-time frente a remote, con fallback

Fuente: `src/bootstrap.ts`, `src/federation/remotes.ts`, `src/modules/compose.ts`, `src/modules/context.ts`.

```mermaid
flowchart LR
  subgraph BT["Build-time (siempre)"]
    REG["registry.ts<br/>registeredModules"] --> MB["manifests npm<br/>(authModule, adminModule, ...)"]
  end
  subgraph RT["Runtime (sólo MF_ENABLED=true)"]
    RJ["REMOTES_URL<br/>remotes.json"] -- "falla o HTTP != 2xx" --> FR["ModuleFailure<br/>reason: registry"]
    RJ --> EN{"enabled"}
    EN -- "no" --> SKIP["se ignora"]
    EN -- "sí" --> LR["loadRemote('id/module')<br/>timeout 10 s"]
    LR -- "error, timeout o sin ./module" --> FRM["ModuleFailure<br/>reason: remote"]
  end
  MB --> VAL["validateModules"]
  LR -- "ok" --> VAL
  VAL -- "esquema inválido" --> FV["ModuleFailure<br/>reason: invalid"]
  VAL -- "id o basePath duplicado<br/>(el build-time gana)" --> FV
  VAL --> INIT["initModules"]
  INIT -- "init lanza o supera 10 s" --> FI["ModuleFailure<br/>reason: init"]
  INIT --> OK["módulos listos:<br/>rutas, navegación y permisos"]
  FR --> UI["Home y /about muestran la alerta;<br/>el resto del shell sigue"]
  FRM --> UI
  FV --> UI
  FI --> UI
  FRM --> RU["ruta /id/* -> ModuleUnavailablePage"]
  FV --> RU
  FI --> RU
```

Notas sobre el fallback:

- Un fallo nunca detiene el arranque. Cada `ModuleFailure` se escribe en consola (`[shell] módulo «x» omitido`) y se
  muestra en la home y en `/about`.
- Un `id` de fallo que no cumple `^[a-z][a-z0-9-]*$` no genera la ruta `/<id>/*`, pero sí aparece en home y en `/about`.
- Un error de render dentro de un módulo activo lo atrapa su `errorElement` (`ModuleError`), no este diagrama.

## Marca e idioma propios, paso a paso

Para publicar el shell con la identidad de una organización y sus propios nombres de menú, sin recompilar:

1. **Armar el JSON de marca** (`brand.json`). Mínimo `{ "id": "acme", "name": "Acme" }`; el resto es opcional (ver
   [configuracion.md](configuracion.md#6-marca-propia-brand--brand_url)). Probarlo antes con `pnpm dev:mocks` poniendo
   `BRAND` en `public/config/env.js`.
2. **Armar los overrides** (`i18n-overrides.json`). Las claves se buscan en el catálogo del paquete (por ejemplo
   `konnectere-crm-web/src/i18n/messages.ts`): `nav.contacts` renombra el menú, `contacts.title` el título de la pantalla.
   Para el nombre del módulo, `shell.modules.<id>`.
3. **Publicar los archivos**. En Kubernetes: copiar `k8s/examples/branding/` al overlay del ambiente, editar los JSON y
   sumar el `configMapGenerator` del `kustomization.yaml` de ejemplo (ConfigMap `konnectere-shell-branding`). Sin
   Kubernetes: montar los archivos en `/etc/knx/branding/` del contenedor, o servirlos desde un CDN.
4. **Configurar el shell** (ConfigMap `konnectere-shell` o variables del contenedor):

   ```yaml
   BRAND_URL: /config/brand.json
   DEFAULT_LOCALE: es
   SUPPORTED_LOCALES: es,en
   I18N_OVERRIDES_URL: /config/i18n-overrides.json
   # Si los JSON, el logo o la fuente viven en un CDN:
   CSP_EXTRA_ORIGINS: https://cdn.acme.example
   ```

5. **Reiniciar el pod** (el `env.js` se genera al arrancar) y recargar con caché limpia: `brand.json` e
   `i18n-overrides.json` se sirven con `Cache-Control: no-cache`.
6. **Verificar**: la pestaña muestra `title`; `document.documentElement.dataset.knxBrand` es el `id`; el menú muestra los
   nombres nuevos y, al elegir English en el selector de idioma, los de `en`.

Ejemplo completo de los dos archivos: `k8s/examples/branding/`. Los tests `e2e/i18n-brand.spec.ts` cubren marca inline,
por URL, inválida (con fallback), cambio de idioma y overrides.

## Limitaciones conocidas

- `ModuleContext.i18n.locale` es el idioma **inicial** resuelto en el arranque; un cambio de idioma posterior lo reciben los
  módulos por el `I18nProvider` de `@konnectere/ui` (no se vuelve a llamar a `init`). La navegación sí se re-traduce
  (ver [configuracion.md](configuracion.md#navegación-y-nombres-de-módulo)); un módulo cuyo `id` no coincida con su
  namespace de textos conserva el label original.
- El campo `permissions` de los manifests no lo lee el shell: es documentación del módulo.
- El guard de permisos del shell es sólo de UI (ver [pantallas.md](pantallas.md#permisos-y-guard)).
- La carga de un remote real publicado no está cubierta por tests automáticos del repo: los tests unitarios usan un
  loader falso y el e2e usa un fixture local.

## Problemas comunes

| Síntoma                                                              | Causa probable                                                                                                                               | Solución                                                                                                 |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `pnpm install` falla con 401 o 403 del registro                      | Falta el token de GitHub Packages                                                                                                            | `npm_config_//npm.pkg.github.com/:_authToken=$(gh auth token) pnpm install`                              |
| `pnpm mfe:add` falla con `npm view ... falló`                        | Sin acceso al paquete o sin token                                                                                                            | Revisar `gh auth status` y que el paquete exista en GitHub Packages                                      |
| `faltan los marcadores`                                              | Se editó `registry.ts` o `app.css` y se borraron los marcadores                                                                              | Restaurar los marcadores `mfe:*` (ver la tabla de la CLI)                                                |
| `[shell] módulo «x» omitido: id duplicado`                           | El mismo `id` viene de build-time y de un remote                                                                                             | Quitar uno de los dos (`pnpm mfe:remove` o la entrada del `remotes.json`)                                |
| La home muestra «Módulo ... no disponible» con «timeout de 10000 ms» | El `init` o el remote tardan más de 10 s                                                                                                     | Revisar el arranque del MFE o el BFF que consume en `init`                                               |
| El shell no arranca y muestra «No se pudo iniciar la aplicación»     | `window.__KNX_ENV__` con un valor inválido (por ejemplo `SENTRY_DSN` sin URL)                                                                | Corregir la variable y reiniciar el contenedor                                                           |
| La marca no se aplica y la consola dice `[shell] marca inválida`     | El JSON no pasa `brandFromConfig` (id no kebab-case, color con `;`/`url(`, URL `http:`), `BRAND_URL` devolvió HTTP != 2xx o tardó más de 5 s | Leer el detalle de `issues` en el error, corregir el JSON y reiniciar el contenedor                      |
| La marca por URL funciona en local pero no en el cluster             | El JSON, el logo o la fuente están en otro origen y la CSP los bloquea                                                                       | Agregar el origen a `CSP_EXTRA_ORIGINS`                                                                  |
| Los overrides no se ven                                              | Namespace o clave incorrectos, o el JSON no tiene la forma `{ idioma: { namespace: { clave: texto } } }` (`console.warn` los lista)          | Revisar la clave en el catálogo del paquete y el idioma activo                                           |
| Cambié un label del menú con un override y no cambia                 | El label no sale de un catálogo cuyo namespace sea el `id` del módulo                                                                        | Usar `shell.modules.<id>` para el nombre del módulo; para ítems, el namespace debe coincidir con el `id` |
| El idioma vuelve al guardado y no a `DEFAULT_LOCALE`                 | La elección del usuario (`localStorage['knx_locale']`) gana sobre la config                                                                  | Borrar la clave o cambiar de idioma con el selector                                                      |
| El selector de idioma sólo muestra es y en                           | `SUPPORTED_LOCALES` sin definir (usa `es,en` y los idiomas de los overrides)                                                                 | Definir `SUPPORTED_LOCALES` o incluir el idioma en los overrides                                         |
| Un MFE nuevo no aparece en la sidebar                                | El `NavItem` no tiene `path` absoluto igual a la ruta, o el usuario no tiene el permiso                                                      | Revisar `navigation` y los permisos asignados                                                            |
