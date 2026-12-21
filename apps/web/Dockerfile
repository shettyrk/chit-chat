# syntax=docker/dockerfile:1.7
#
# Web app image. Build context is the repository root, because the app depends
# on the workspace packages under packages/.

# The output is static files, so build natively even for an arm64 image.
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
WORKDIR /repo

# Manifests first so the dependency layer caches independently of source.
COPY package.json package-lock.json ./
COPY packages/shared-types/package.json packages/shared-types/
COPY packages/api-client/package.json   packages/api-client/
COPY packages/call-sdk/package.json     packages/call-sdk/
COPY apps/web/package.json              apps/web/
# The mobile workspace is declared in the root manifest; npm needs the manifest
# present to resolve the workspace graph, but none of its dependencies.
COPY apps/mobile/package.json           apps/mobile/

# npm ci installs exactly what the lockfile pins and fails if it is stale.
RUN npm ci --workspace @chitchat/web --include-workspace-root --ignore-scripts

COPY tsconfig.base.json ./
COPY packages/ packages/
COPY apps/web/ apps/web/

RUN npm run build:packages && npm run build --workspace @chitchat/web

FROM nginx:1.31-alpine AS runtime
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
