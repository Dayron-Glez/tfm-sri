# syntax=docker/dockerfile:1
# Imagen del proyecto (D-117, #200): una sola para todos los servicios, que
# cambian solo de comando (api, ingest, automations). En dos etapas:
#   1. compila la web con `vite build`;
#   2. ejecuta los .ts del motor y los servicios con Node, sin compilar (D-29),
#      y sirve la web compilada desde la API (WEB_DIST, #201).
# config/ va dentro solo como valor por defecto: el Compose monta encima la del
# usuario, así que cambiar de edificio no exige reconstruir la imagen.

ARG NODE_IMAGE=node:22.18.0-bookworm-slim

FROM ${NODE_IMAGE} AS base
# pnpm en la versión de packageManager (package.json), sin preguntar al descargarlo.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app

# ── 1. La web compilada ──────────────────────────────────────────────────────
FROM base AS web
COPY . .
# Sin scripts de instalación: el `prepare` de la raíz es husky, que no hace falta
# aquí. Solo la web y lo que usa (@sri/shared).
RUN pnpm install --frozen-lockfile --ignore-scripts --filter "@sri/web..." \
  && pnpm --filter @sri/web build

# ── 2. El motor y los servicios ──────────────────────────────────────────────
FROM base AS runtime
ENV NODE_ENV=production
COPY . .
# Solo dependencias de producción y sin la web, que llega ya compilada.
RUN pnpm install --frozen-lockfile --ignore-scripts --prod --filter "!@sri/web" \
  && rm -rf packages/web
COPY --from=web /app/packages/web/dist /app/web
# Dentro del contenedor escucha en todas las interfaces; qué se publica fuera lo
# decide el Compose (127.0.0.1 por defecto).
ENV WEB_DIST=/app/web \
  API_HOST=0.0.0.0 \
  API_PORT=3001
USER node
EXPOSE 3001
CMD ["node", "packages/engine/src/api/main.ts"]
