# konnectere:keep
# syntax=docker/dockerfile:1.7
# Shell de Konnectere: SPA Vite servida por nginx sin privilegios en :8080. Una sola imagen para todos los
# ambientes: la config (config/env.js, remotes.json) se genera al arrancar desde variables de entorno.
ARG NODE_VERSION=24
ARG PNPM_VERSION=12.29.0
ARG NGINX_VERSION=1.29-alpine

# --- deps: sólo lockfile => capa cacheable ---
FROM node:${NODE_VERSION}-alpine AS deps
ARG PNPM_VERSION
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml* .npmrc* ./
# El token de GitHub Packages entra como build secret (nunca ARG): `--secret id=npm_token,env=NPM_TOKEN`.
RUN --mount=type=secret,id=npm_token \
    --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    if [ -f /run/secrets/npm_token ]; then \
      echo "//npm.pkg.github.com/:_authToken=$(cat /run/secrets/npm_token)" >> /root/.npmrc; \
    fi; \
    pnpm fetch

# --- build ---
FROM deps AS build
# Base path de la app (build-time). Otro valor que `/` requiere un proxy que quite el prefijo.
ARG BASE_PATH=/
ENV BASE_PATH=${BASE_PATH}
COPY . .
RUN --mount=type=secret,id=npm_token \
    --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    if [ -f /run/secrets/npm_token ]; then \
      echo "//npm.pkg.github.com/:_authToken=$(cat /run/secrets/npm_token)" >> /root/.npmrc; \
    fi; \
    pnpm install --frozen-lockfile --offline && pnpm build

# --- runtime ---
FROM nginxinc/nginx-unprivileged:${NGINX_VERSION} AS runtime
# Parches de seguridad del SO publicados después de la imagen base (Trivy image, ADR 0014): sólo paquetes con fix.
USER root
# OS_PATCH_EPOCH (fecha UTC que pasa el CI) invalida esta capa a diario: sin él la caché de buildx reusaría el `apk upgrade` viejo.
ARG OS_PATCH_EPOCH=0
RUN echo "os-patch ${OS_PATCH_EPOCH}" && apk upgrade --no-cache
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY docker/security-headers.inc.template docker/api-proxy.inc.template /etc/nginx/templates/
COPY --chmod=755 docker/18-knx-config.envsh /docker-entrypoint.d/18-knx-config.envsh
COPY --from=build --chown=101:101 /app/dist /usr/share/nginx/html
ENV API_UPSTREAM="" \
    APP_NAME="" DEFAULT_BRAND="" BRAND="" BRAND_URL="" DEFAULT_LOCALE="" SUPPORTED_LOCALES="" \
    I18N_OVERRIDES_URL="" MF_ENABLED="" REMOTES_URL="" SENTRY_DSN="" ENVIRONMENT="" COOKIE_PREFIX=""
USER 101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
