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

| Clave                | Tipo                              | Default                            | Ejemplo                           | Descripción                                                                                                                         |
| -------------------- | --------------------------------- | ---------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `APP_NAME`           | string no vacío                   | `Konnectere`                       | `"Mi plataforma"`                 | Título de la pestaña, bienvenida y pantalla «Acerca de».                                                                            |
| `DEFAULT_BRAND`      | string no vacío                   | `default`                          | `"emerald"`                       | Marca inicial de `@konnectere/ui`. Si no coincide con una marca registrada, se usa la marca por defecto.                            |
| `BRAND`              | objeto JSON o texto JSON          | —                                  | `{"id":"acme","name":"Acme"}`     | Marca propia inline. Gana sobre `BRAND_URL`. Se valida con `brandFromConfig` (ver sección 6).                                       |
| `BRAND_URL`          | URL relativa o absoluta           | —                                  | `"/config/brand.json"`            | JSON de marca descargado al arrancar (timeout 5 s). Si falla, se usa `DEFAULT_BRAND`.                                               |
| `DEFAULT_LOCALE`     | idioma BCP-47                     | — (idioma del navegador, o `es`)   | `"en"`                            | Idioma inicial. La elección guardada del usuario (`localStorage['knx_locale']`) gana.                                               |
| `SUPPORTED_LOCALES`  | CSV de idiomas (o arreglo)        | `es,en` + idiomas de los overrides | `"es,en,pt-BR"`                   | Idiomas del selector. Un idioma sin catálogo cae en `es` texto por texto.                                                           |
| `I18N_OVERRIDES_URL` | URL relativa o absoluta           | —                                  | `"/config/i18n-overrides.json"`   | JSON `{ idioma: { namespace: { clave: texto } } }` para renombrar textos sin recompilar (ver sección 7).                            |
| `MF_ENABLED`         | `"true"` / `"false"` (o booleano) | `false`                            | `"true"`                          | Activa la carga de remotes en runtime (Module Federation). Ver [implementacion.md](implementacion.md#module-federation-en-runtime). |
| `REMOTES_URL`        | URL relativa o absoluta           | `/config/remotes.json`             | `"/config/remotes.json"`          | Dónde se descarga el registro de remotes. Sólo se usa con `MF_ENABLED=true`.                                                        |
| `SENTRY_DSN`         | URL válida (opcional)             | —                                  | `"https://ingesta.example.com/1"` | Si el operador carga el SDK de Sentry en la página, lo inicializa. Sin SDK no hace nada.                                            |
| `ENVIRONMENT`        | string no vacío                   | `development`                      | `"qa"`                            | Etiqueta de ambiente. Se muestra en «Acerca de» y se entrega a los MFE.                                                             |
| `COOKIE_PREFIX`      | `^[a-z][a-z0-9]{1,15}$`           | `knx`                              | `"acme"`                          | Prefijo de las cookies de sesión/CSRF. Debe ser el mismo `COOKIE_PREFIX` de auth-bff y los BFFs (ver «Cookies y CSRF»).             |

`DEFAULT_LOCALE` sin valor no fuerza `es`: se usa el idioma del navegador si está soportado y, si no, `es`. Un valor
inválido (por ejemplo `español!`) o una lista con elementos inválidos hace fallar el arranque con el detalle por variable.

Lo que recibe cada MFE (`ModuleContext.env`) es un subconjunto congelado: `APP_NAME`, `DEFAULT_BRAND`, `ENVIRONMENT`
y `BASE_URL`. `SENTRY_DSN` y `MF_ENABLED` no salen del shell. El idioma llega en `ModuleContext.i18n.locale` (el idioma
inicial resuelto) y, durante la sesión, por el `I18nProvider` de `@konnectere/ui`.

### Cookies y CSRF (`COOKIE_PREFIX`)

auth-bff emite la sesión en `<prefijo>_sid` (httpOnly) y el token CSRF en `__Host-<prefijo>_csrf` (con `Secure` y sin
`Domain`) o `<prefijo>_csrf` (http local o con `COOKIE_DOMAIN`). El shell no lee cookies: publica `COOKIE_PREFIX` en
`window.__KNX_ENV__` y el cliente HTTP de `@konnectere/contracts` (`createFetchHttpClient`, por defecto con
`readCsrfToken()`) arma el header `X-CSRF-Token` probando `__Host-<prefijo>_csrf` y después `<prefijo>_csrf`. Sin valor (o
con uno inválido para el cliente) se usa `knx`; en el shell un valor inválido hace fallar el arranque. Todos los repos de
una instancia deben usar el mismo prefijo: cambiarlo cierra las sesiones abiertas. Contrato completo:
`docs/guide/cookies-y-csrf.md` de konnectere-platform.

### Archivo que lee el navegador

En el repo, `public/config/env.js` trae valores de desarrollo y `index.html` lo carga antes de `main.tsx`:

```js
window.__KNX_ENV__ = {
  APP_NAME: 'Konnectere',
  DEFAULT_BRAND: 'default',
  MF_ENABLED: 'false',
  REMOTES_URL: '/config/remotes.json',
  ENVIRONMENT: 'development',
  COOKIE_PREFIX: 'knx',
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

| Variable                                                                                                                                                                                  | Default                                            | Ejemplo                                                                            | Descripción                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `APP_NAME`, `DEFAULT_BRAND`, `BRAND`, `BRAND_URL`, `DEFAULT_LOCALE`, `SUPPORTED_LOCALES`, `I18N_OVERRIDES_URL`, `MF_ENABLED`, `REMOTES_URL`, `SENTRY_DSN`, `ENVIRONMENT`, `COOKIE_PREFIX` | Ver sección 1                                      | `ENVIRONMENT=qa`                                                                   | Se vuelcan a `env.js`.                                                                                           |
| `KNX_CONFIG_DIR`                                                                                                                                                                          | `/usr/share/nginx/html/config`                     | —                                                                                  | Directorio donde se escriben `env.js` y `remotes.json`.                                                          |
| `REMOTES_JSON`                                                                                                                                                                            | —                                                  | `[{"id":"crm","url":"https://mfe.example.com/crm/remoteEntry.js","enabled":true}]` | Contenido de `remotes.json` si no hay archivo montado.                                                           |
| `/etc/knx/remotes.json`                                                                                                                                                                   | —                                                  | Montaje desde ConfigMap                                                            | Tiene prioridad sobre `REMOTES_JSON`.                                                                            |
| (sin ninguna fuente)                                                                                                                                                                      | `[]`                                               | —                                                                                  | Si no hay archivo, ni `REMOTES_JSON`, ni uno ya existente en el directorio, se escribe `[]`.                     |
| `CSP_EXTRA_ORIGINS`                                                                                                                                                                       | —                                                  | `https://cdn.example.com`                                                          | Orígenes extra para la CSP, separados por espacio. Sólo se aceptan los bien formados (`https?://host[:puerto]`). |
| `CSP_REMOTE_ORIGINS` (derivada)                                                                                                                                                           | —                                                  | —                                                                                  | Orígenes de las `url` de `remotes.json` más `CSP_EXTRA_ORIGINS`. La calcula el script; no se define a mano.      |
| `DNS_RESOLVER`                                                                                                                                                                            | `nameserver` de `/etc/resolv.conf`, o `127.0.0.11` | `10.96.0.10`                                                                       | Resolver que nginx usa para los `proxy_pass` con variable. IPv6 se entre corchetes automáticamente.              |
| `API_UPSTREAM`                                                                                                                                                                            | —                                                  | `http://bffs.example.internal:3000`                                                | Upstream general de `/api/*` para correr sin ingress. Vacío = ruta deshabilitada (404).                          |
| `AUTH_UPSTREAM`                                                                                                                                                                           | `API_UPSTREAM`                                     | `http://auth-bff:3001`                                                             | Upstream de `/api/auth/`.                                                                                        |
| `ADMIN_UPSTREAM`                                                                                                                                                                          | `API_UPSTREAM`                                     | `http://admin-bff:3002`                                                            | Upstream de `/api/admin/`.                                                                                       |
| `CRM_UPSTREAM`                                                                                                                                                                            | `API_UPSTREAM`                                     | `http://crm-bff:3003`                                                              | Upstream de `/api/crm/`.                                                                                         |
| `CONTENT_UPSTREAM`                                                                                                                                                                        | `API_UPSTREAM`                                     | `http://content:3004`                                                              | Upstream de `/api/content/` (incluye SSE en `/api/content/v1/notifications/me/stream`).                          |

Archivos opcionales de marca y textos (se copian a `/config/` al arrancar):

| Archivo montado                         | Se publica como               | Uso                                              |
| --------------------------------------- | ----------------------------- | ------------------------------------------------ |
| `/etc/knx/branding/brand.json`          | `/config/brand.json`          | `BRAND_URL=/config/brand.json`                   |
| `/etc/knx/branding/i18n-overrides.json` | `/config/i18n-overrides.json` | `I18N_OVERRIDES_URL=/config/i18n-overrides.json` |

En Kubernetes el componente `runtime-config` monta el ConfigMap **opcional** `konnectere-shell-branding` en esa carpeta;
`k8s/examples/branding/` trae `brand.json`, `i18n-overrides.json` y un `kustomization.yaml` con el `configMapGenerator`.
Si la marca o los overrides viven en otro origen (CDN), agregarlo a `CSP_EXTRA_ORIGINS`: la CSP permite `connect-src`
(descarga del JSON), `style-src` (`fontCssUrl`) y `font-src` (archivos de fuente) sólo para `'self'` y esos orígenes; las
imágenes (`logoUrl`, `faviconUrl`) admiten cualquier `https:`.

Los `*_UPSTREAM` por BFF tienen precedencia sobre `API_UPSTREAM`. El `docker-compose.yml` de este repo usa
`host.docker.internal` para apuntar a los BFF del host.

## 3. Variables de build

| Variable             | Dónde                                                           | Default                     | Ejemplo                                 | Descripción                                                                                                                         |
| -------------------- | --------------------------------------------------------------- | --------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `BASE_PATH`          | `vite.config.ts` (`base`); build arg `BASE_PATH` del Dockerfile | `/`                         | `BASE_PATH=/shell/ pnpm build`          | Prefijo de la app. El router usa el `basename` derivado de `BASE_URL`. Si se sirve bajo prefijo, el proxy de delante debe quitarlo. |
| `__APP_VERSION__`    | `vite.config.ts` (`define`)                                     | `version` de `package.json` | `1.2.14-beta.1`                         | Versión que muestra «Acerca de».                                                                                                    |
| `__BUILD_TIME__`     | `vite.config.ts` (`define`)                                     | Fecha de build (ISO)        | `2026-12-12T10:00:00.000Z`              | Fecha de compilación que muestra «Acerca de».                                                                                       |
| `VITE_MOCKS`         | `.env` o entorno de `vite`                                      | `false`                     | `VITE_MOCKS=true`                       | Activa MSW (`src/mocks`) y arranca sin backends. Es un string: sólo `"true"` activa los mocks.                                      |
| `VITE_MF_ENABLED`    | `.env` (sólo `vite dev`)                                        | —                           | `VITE_MF_ENABLED=true`                  | Override de desarrollo de `MF_ENABLED` (gana sobre `env.js` sólo en `vite dev`).                                                    |
| `VITE_REMOTES_URL`   | `.env` (sólo `vite dev`)                                        | —                           | `VITE_REMOTES_URL=/config/remotes.json` | Override de desarrollo de `REMOTES_URL` (gana sobre `env.js` sólo en `vite dev`).                                                   |
| `NODE_VERSION`       | Dockerfile (ARG)                                                | `24`                        | `24`                                    | Imagen base de build.                                                                                                               |
| `PNPM_VERSION`       | Dockerfile (ARG)                                                | `12.29.0`                   | `12.29.0`                               | Versión de pnpm en la imagen.                                                                                                       |
| `NGINX_VERSION`      | Dockerfile (ARG)                                                | `1.29-alpine`               | `1.29-alpine`                           | Tag de la imagen de nginx sin privilegios.                                                                                          |
| `npm_token` (secret) | Dockerfile, `--secret id=npm_token,env=NPM_TOKEN`               | —                           | `NPM_TOKEN=$(gh auth token)`            | Token de lectura de GitHub Packages. Es un build secret, nunca un ARG.                                                              |

Precedencia: en `vite dev`, `readEnv` aplica `VITE_MF_ENABLED` y `VITE_REMOTES_URL` (si están definidas) **por encima**
de `window.__KNX_ENV__`, para probar Module Federation sin editar `public/config/env.js`. En un build de producción
`import.meta.env.DEV` es `false`: las `VITE_*` se ignoran y la config runtime (`env.js`) es la única fuente.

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

El `.env.example` del repo trae `VITE_MOCKS`, `VITE_MF_ENABLED`, `VITE_REMOTES_URL`, los cuatro `DEV_PROXY_*` y `BASE_PATH`. Copiarlo a
`.env` es opcional; `.env` está en `.gitignore`.

## 5. Autenticación del registro de paquetes

El `.npmrc` del repo sólo fija el registro de la organización:

```ini
@konnectere:registry=https://npm.pkg.github.com
```

El token **no** va en el archivo. Para instalar se pasa por entorno, sin escribirlo a disco:

```bash
npm_config_//npm.pkg.github.com/:_authToken=$(gh auth token) pnpm install
```

## 6. Marca propia (`BRAND` / `BRAND_URL`)

El shell resuelve la marca **antes de montar React** (sin parpadeo): `loadRuntimeConfig` (`src/config/runtime.ts`) toma
`BRAND` o, si no hay, descarga `BRAND_URL` (timeout de 5 s), la valida con `brandFromConfig` de `@konnectere/ui` y la aplica
con `applyBrand`. Cualquier error (red, timeout, JSON ilegible, validación) se registra en consola
(`[shell] marca inválida, se usa la predeterminada`) y se usa `DEFAULT_BRAND`: nunca queda la pantalla rota.

Forma del JSON (sólo `id` y `name` son obligatorios):

```json
{
  "id": "acme",
  "name": "Acme",
  "title": "Acme Portal",
  "logoUrl": "https://cdn.acme.example/logo.svg",
  "logoDarkUrl": "https://cdn.acme.example/logo-dark.svg",
  "faviconUrl": "https://cdn.acme.example/favicon.png",
  "fontCssUrl": "https://fonts.acme.example/inter.css",
  "light": { "primary": "oklch(0.55 0.2 260)", "primary-foreground": "#ffffff" },
  "dark": { "primary": "oklch(0.7 0.15 260)" },
  "base": { "radius": "0.5rem", "font-sans": "\"Inter\", system-ui, sans-serif" }
}
```

Reglas de validación (las aplica `brandFromConfig`; detalle en `konnectere-ui/docs/guide/i18n-marca.md`): `id` en
kebab-case; colores sólo `#hex`, `oklch()`, `oklab()`, `rgb()`, `hsl()`; los tokens no admiten `;`, `{`, `}`, `<`, `url(`;
las URLs sólo `https:`, una ruta del mismo origen (`/x`) o `data:image/` (no `data:` en `fontCssUrl`).

Qué cambia en la pantalla: el CSS de la marca (un `<style data-knx-brand-style>`), `data-knx-brand` en `<html>`, el título
de la pestaña (`title`, que gana sobre `APP_NAME`), el favicon, la fuente y el logo de la barra superior (`BrandLogo`; usa
`logoDarkUrl` en modo oscuro). Con una marca de la config, **es la única seleccionable**: el selector de marcas se oculta.
Sin `BRAND`/`BRAND_URL` todo sigue como antes (`DEFAULT_BRAND` y selector con las marcas de `ui`).

### Ejemplos

Inline en el ConfigMap (texto JSON en una variable de entorno; el script lo escapa):

```yaml
data:
  BRAND: '{"id":"acme","name":"Acme","title":"Acme Portal","logoUrl":"/config/logo.svg","light":{"primary":"oklch(0.55 0.2 260)"}}'
```

Por URL, con el JSON montado desde un ConfigMap (`k8s/examples/branding/`):

```yaml
data:
  BRAND_URL: /config/brand.json
```

Sólo en desarrollo, en `public/config/env.js`:

```js
window.__KNX_ENV__ = {
  APP_NAME: 'Konnectere',
  BRAND: { id: 'acme', name: 'Acme', title: 'Acme Portal' },
};
```

## 7. Idioma y textos propios (`DEFAULT_LOCALE`, `SUPPORTED_LOCALES`, `I18N_OVERRIDES_URL`)

Un único `I18nProvider` de `@konnectere/ui` en la raíz de la app. El idioma inicial se resuelve así: elección guardada del
usuario (`localStorage['knx_locale']`), `DEFAULT_LOCALE`, `navigator.languages` si está en `SUPPORTED_LOCALES` y `es`. El
selector de idioma (`LocaleSwitcher`) está en la barra superior, junto a los controles de tema, y persiste la elección.
`<html lang>` sigue al idioma activo.

`I18N_OVERRIDES_URL` apunta a un JSON `{ [idioma]: { [namespace]: { [clave]: texto } } }` que **reemplaza** textos de
cualquier namespace sin recompilar. Un override inválido (valor que no es texto, namespace que no es objeto) se ignora
con un `console.warn`; si no se puede descargar o la raíz no es un objeto, se registra el error y se usan los textos base.

Namespaces: `shell` (este repo), `ui`, `auth`, `admin`, `crm`, `content`. Las claves salen de los catálogos
(`src/i18n/messages.ts` para `shell`; `<paquete>/src/i18n/messages.ts` para los MFE).

```json
{
  "es": {
    "crm": { "nav.contacts": "Clientes", "contacts.title": "Clientes" },
    "shell": { "nav.home": "Portada", "modules.crm": "Relación con clientes" },
    "ui": { "common.noResults": "Nada por acá" }
  },
  "en": { "crm": { "nav.contacts": "Customers" } }
}
```

### Navegación y nombres de módulo

Los manifests arman su navegación una vez, en `init(ctx)` y con el idioma inicial. Para que siga al idioma y a los
overrides sin tocar los paquetes, el shell (`src/i18n/nav-labels.ts`):

1. Tras `init`, **recupera la clave de catálogo** de cada label (busca ese texto en el catálogo registrado con el `id` del
   módulo como namespace, prefiriendo las claves `nav.*`) y guarda el índice en `ShellContextValue.navLabels`.
2. Al renderizar (sidebar, paleta de comandos, tarjetas de la home, «Acerca de»), vuelve a resolver cada label con el
   idioma activo y los overrides: `overrides[idioma][<id del módulo>][<clave>]`, luego el catálogo.
3. El nombre del módulo (`displayName`) se resuelve con la clave `shell.modules.<id>`: override del operador, catálogo del
   shell (`modules.auth|admin|crm|content`, en `es` y `en`) y, si no existe, el `displayName` del manifest.

Un label que no sale de un catálogo (un módulo de terceros con texto fijo) se muestra tal cual. Para renombrar un módulo
de terceros, usar `shell.modules.<id>`.

## 8. Textos del shell

Los textos propios del shell (menú de usuario, páginas Inicio, «Acerca de», 403, 404, errores de módulo) están en el
namespace `shell` (`src/i18n/messages.ts`, `es` y `en`) y se usan con `useShellT()`. Fuera de React (error fatal de
arranque, aviso de red caída) se usa `shellText(locale, clave)`, que no aplica overrides. Un test verifica que `es` y `en`
tengan las mismas claves y placeholders.
