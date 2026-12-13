# Configuración

El shell se construye **una vez** y se configura en tiempo de ejecución. Hay tres capas:

| Capa       | Dónde se define                                                  | Cuándo se fija            | Ejemplo de uso                           |
| ---------- | ---------------------------------------------------------------- | ------------------------- | ---------------------------------------- |
| Runtime    | `window.__KNX_ENV__`, generado en `/config/env.js`               | Al arrancar el contenedor | Mismo artefacto en dev, QA y producción. |
| Build      | Variables de Vite (`BASE_PATH`, `VITE_*`) y build args de Docker | Al compilar               | Servir bajo un prefijo de ruta.          |
| Desarrollo | Variables de entorno de `vite` (`DEV_PROXY_*`)                   | Al correr `pnpm dev`      | Apuntar el proxy a BFF locales.          |

La **única** lectura de configuración es `src/config/env.ts` (`readEnv`). ESLint prohíbe `import.meta.env` fuera de
ese archivo.

## 1. Config runtime: `window.__KNX_ENV__`

`src/config/env.ts` valida el objeto con zod. Si un valor es inválido, el arranque falla con
«No se pudo iniciar la aplicación» y el detalle por variable. Las claves ausentes toman el default.

| Clave           | Tipo                              | Default                | Ejemplo                           | Descripción                                                                                                                         |
| --------------- | --------------------------------- | ---------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `APP_NAME`      | string no vacío                   | `Konnectere`           | `"Mi plataforma"`                 | Título de la pestaña, bienvenida y pantalla «Acerca de».                                                                            |
| `DEFAULT_BRAND` | string no vacío                   | `default`              | `"emerald"`                       | Marca inicial de `@konnectere/ui`. Si no coincide con una marca registrada, se usa la marca por defecto.                            |
| `MF_ENABLED`    | `"true"` / `"false"` (o booleano) | `false`                | `"true"`                          | Activa la carga de remotes en runtime (Module Federation). Ver [implementacion.md](implementacion.md#module-federation-en-runtime). |
| `REMOTES_URL`   | URL relativa o absoluta           | `/config/remotes.json` | `"/config/remotes.json"`          | Dónde se descarga el registro de remotes. Sólo se usa con `MF_ENABLED=true`.                                                        |
| `SENTRY_DSN`    | URL válida (opcional)             | —                      | `"https://ingesta.example.com/1"` | Si el operador carga el SDK de Sentry en la página, lo inicializa. Sin SDK no hace nada.                                            |
| `ENVIRONMENT`   | string no vacío                   | `development`          | `"qa"`                            | Etiqueta de ambiente. Se muestra en «Acerca de» y se entrega a los MFE.                                                             |

Lo que recibe cada MFE (`ModuleContext.env`) es un subconjunto congelado: `APP_NAME`, `DEFAULT_BRAND`, `ENVIRONMENT`
y `BASE_URL`. `SENTRY_DSN` y `MF_ENABLED` no salen del shell.

### Archivo que lee el navegador

En el repo, `public/config/env.js` trae valores de desarrollo y `index.html` lo carga antes de `main.tsx`:

```js
window.__KNX_ENV__ = {
  APP_NAME: 'Konnectere',
  DEFAULT_BRAND: 'default',
  MF_ENABLED: 'false',
  REMOTES_URL: '/config/remotes.json',
  ENVIRONMENT: 'development',
};
```

En el contenedor este archivo **se regenera al arrancar** con `docker/18-knx-config.envsh`. Sólo escribe las claves
cuya variable de entorno no está vacía, así que `SENTRY_DSN` aparece únicamente si se define. Ejemplo de salida con
`APP_NAME=Mi plataforma` y `ENVIRONMENT=qa`:

```js
// Generado al arrancar el contenedor desde variables de entorno. No editar.
window.__KNX_ENV__ = {
  APP_NAME: 'Mi plataforma',
  DEFAULT_BRAND: 'default',
  MF_ENABLED: 'false',
  REMOTES_URL: '/config/remotes.json',
  ENVIRONMENT: 'qa',
};
```

Los valores se escapan para JSON (comillas y barras invertidas) y se quitan saltos de línea.

## 2. Variables del contenedor (`docker/18-knx-config.envsh`)

El script corre con `source` desde el entrypoint de nginx, antes de procesar las plantillas.

| Variable                                                                              | Default                                            | Ejemplo                                                                            | Descripción                                                                                                      |
| ------------------------------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `APP_NAME`, `DEFAULT_BRAND`, `MF_ENABLED`, `REMOTES_URL`, `SENTRY_DSN`, `ENVIRONMENT` | Ver sección 1                                      | `ENVIRONMENT=qa`                                                                   | Se vuelcan a `env.js`.                                                                                           |
| `KNX_CONFIG_DIR`                                                                      | `/usr/share/nginx/html/config`                     | —                                                                                  | Directorio donde se escriben `env.js` y `remotes.json`.                                                          |
| `REMOTES_JSON`                                                                        | —                                                  | `[{"id":"crm","url":"https://mfe.example.com/crm/remoteEntry.js","enabled":true}]` | Contenido de `remotes.json` si no hay archivo montado.                                                           |
| `/etc/knx/remotes.json`                                                               | —                                                  | Montaje desde ConfigMap                                                            | Tiene prioridad sobre `REMOTES_JSON`.                                                                            |
| (sin ninguna fuente)                                                                  | `[]`                                               | —                                                                                  | Si no hay archivo, ni `REMOTES_JSON`, ni uno ya existente en el directorio, se escribe `[]`.                     |
| `CSP_EXTRA_ORIGINS`                                                                   | —                                                  | `https://cdn.example.com`                                                          | Orígenes extra para la CSP, separados por espacio. Sólo se aceptan los bien formados (`https?://host[:puerto]`). |
| `CSP_REMOTE_ORIGINS` (derivada)                                                       | —                                                  | —                                                                                  | Orígenes de las `url` de `remotes.json` más `CSP_EXTRA_ORIGINS`. La calcula el script; no se define a mano.      |
| `DNS_RESOLVER`                                                                        | `nameserver` de `/etc/resolv.conf`, o `127.0.0.11` | `10.96.0.10`                                                                       | Resolver que nginx usa para los `proxy_pass` con variable. IPv6 se entre corchetes automáticamente.              |
| `API_UPSTREAM`                                                                        | —                                                  | `http://bffs.example.internal:3000`                                                | Upstream general de `/api/*` para correr sin ingress. Vacío = ruta deshabilitada (404).                          |
| `AUTH_UPSTREAM`                                                                       | `API_UPSTREAM`                                     | `http://auth-bff:3001`                                                             | Upstream de `/api/auth/`.                                                                                        |
| `ADMIN_UPSTREAM`                                                                      | `API_UPSTREAM`                                     | `http://admin-bff:3002`                                                            | Upstream de `/api/admin/`.                                                                                       |
| `CRM_UPSTREAM`                                                                        | `API_UPSTREAM`                                     | `http://crm-bff:3003`                                                              | Upstream de `/api/crm/`.                                                                                         |
| `CONTENT_UPSTREAM`                                                                    | `API_UPSTREAM`                                     | `http://content:3004`                                                              | Upstream de `/api/content/` (incluye SSE en `/api/content/v1/notifications/me/stream`).                          |

Los `*_UPSTREAM` por BFF tienen precedencia sobre `API_UPSTREAM`. El `docker-compose.yml` de este repo usa
`host.docker.internal` para apuntar a los BFF del host.

## 3. Variables de build

| Variable             | Dónde                                                           | Default                     | Ejemplo                                 | Descripción                                                                                                                         |
| -------------------- | --------------------------------------------------------------- | --------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `BASE_PATH`          | `vite.config.ts` (`base`); build arg `BASE_PATH` del Dockerfile | `/`                         | `BASE_PATH=/shell/ pnpm build`          | Prefijo de la app. El router usa el `basename` derivado de `BASE_URL`. Si se sirve bajo prefijo, el proxy de delante debe quitarlo. |
| `__APP_VERSION__`    | `vite.config.ts` (`define`)                                     | `version` de `package.json` | `1.2.14-beta.1`                         | Versión que muestra «Acerca de».                                                                                                    |
| `__BUILD_TIME__`     | `vite.config.ts` (`define`)                                     | Fecha de build (ISO)        | `2026-12-12T10:00:00.000Z`              | Fecha de compilación que muestra «Acerca de».                                                                                       |
| `VITE_MOCKS`         | `.env` o entorno de `vite`                                      | `false`                     | `VITE_MOCKS=true`                       | Activa MSW (`src/mocks`) y arranca sin backends. Es un string: sólo `"true"` activa los mocks.                                      |
| `VITE_MF_ENABLED`    | `.env` (sólo `vite dev`)                                        | —                           | `VITE_MF_ENABLED=true`                  | Valor de desarrollo de `MF_ENABLED`. **Ver limitación abajo.**                                                                      |
| `VITE_REMOTES_URL`   | `.env` (sólo `vite dev`)                                        | —                           | `VITE_REMOTES_URL=/config/remotes.json` | Valor de desarrollo de `REMOTES_URL`. **Ver limitación abajo.**                                                                     |
| `NODE_VERSION`       | Dockerfile (ARG)                                                | `24`                        | `24`                                    | Imagen base de build.                                                                                                               |
| `PNPM_VERSION`       | Dockerfile (ARG)                                                | `12.29.0`                   | `12.29.0`                               | Versión de pnpm en la imagen.                                                                                                       |
| `NGINX_VERSION`      | Dockerfile (ARG)                                                | `1.29-alpine`               | `1.29-alpine`                           | Tag de la imagen de nginx sin privilegios.                                                                                          |
| `npm_token` (secret) | Dockerfile, `--secret id=npm_token,env=NPM_TOKEN`               | —                           | `NPM_TOKEN=$(gh auth token)`            | Token de lectura de GitHub Packages. Es un build secret, nunca un ARG.                                                              |

Limitación: en `vite dev`, `readEnv` mezcla primero los valores `VITE_*` y después `window.__KNX_ENV__`. Como
`public/config/env.js` ya define `MF_ENABLED` y `REMOTES_URL`, esos valores **ganan sobre `VITE_MF_ENABLED` y
`VITE_REMOTES_URL`**. Para probar Module Federation en dev hay que editar `public/config/env.js` (no se versiona el
cambio). `VITE_REMOTES_URL` tampoco figura en `.env.example`.

## 4. Variables de desarrollo y pruebas

| Variable            | Default                 | Ejemplo                   | Uso                                                                                                                       |
| ------------------- | ----------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `DEV_PROXY_AUTH`    | `http://localhost:3001` | `http://localhost:3001`   | Destino de `/api/auth` en `vite dev` y `vite preview`.                                                                    |
| `DEV_PROXY_ADMIN`   | `http://localhost:3002` | `http://localhost:3002`   | Destino de `/api/admin`.                                                                                                  |
| `DEV_PROXY_CRM`     | `http://localhost:3003` | `http://localhost:3003`   | Destino de `/api/crm`.                                                                                                    |
| `DEV_PROXY_CONTENT` | `http://localhost:3004` | `http://localhost:3004`   | Destino de `/api/content`.                                                                                                |
| `E2E_REAL`          | `false`                 | `E2E_REAL=true`           | Corre los specs `@real` contra el ecosistema (Playwright). Sin esta variable se corren los de MSW y de Module Federation. |
| `CI`                | —                       | `CI=true`                 | Playwright: reintenta una vez y no reutiliza servidores ya levantados.                                                    |
| `NODE_AUTH_TOKEN`   | —                       | (token, nunca en el repo) | Token que la CLI `pnpm mfe:*` usa si no hay `npm_config_//npm.pkg.github.com/:_authToken`.                                |

El `.env.example` del repo trae `VITE_MOCKS`, `VITE_MF_ENABLED`, los cuatro `DEV_PROXY_*` y `BASE_PATH`. Copiarlo a
`.env` es opcional; `.env` está en `.gitignore`.

## 5. Autenticación del registro de paquetes

El `.npmrc` del repo sólo fija el registro de la organización:

```ini
@josepanz:registry=https://npm.pkg.github.com
```

El token **no** va en el archivo. Para instalar se pasa por entorno, sin escribirlo a disco:

```bash
npm_config_//npm.pkg.github.com/:_authToken=$(gh auth token) pnpm install
```
