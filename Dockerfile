# Ein Image für Dashboard und Jobs (Spec #20, Betrieb).
# Server und Jobs laufen als TypeScript direkt über Node (Type Stripping), nur die SPA wird gebaut.

FROM node:26-slim AS base
RUN npm install -g pnpm@11.29.0
WORKDIR /app

FROM base AS build
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY tsconfig.base.json tsconfig.web.json vite.config.ts components.json ./
COPY src ./src
RUN pnpm build

FROM base AS deps
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --prod --ignore-scripts

FROM node:26-slim AS runtime
# git holt congress-legislators und synchronisiert das Daten-Repo, ssh mit dem Deploy-Key.
RUN apt-get update && apt-get install -y --no-install-recommends git openssh-client ca-certificates \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production CT_WEB_ROOT=/app/dist/web CT_DATA_ROOT=/data CT_PORT=8080
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY --from=build /app/dist/web ./dist/web
ARG GIT_SHA=unbekannt
ARG IMAGE_TAG=lokal
ENV CT_GIT_SHA=$GIT_SHA CT_IMAGE_TAG=$IMAGE_TAG
# Der Wrapper auf dem Host (betrieb/joblauf.sh) liest Tag und SHA aus den Labels, auch wenn der Container nie startet.
LABEL org.opencontainers.image.revision=$GIT_SHA org.opencontainers.image.version=$IMAGE_TAG
# Läuft als node (UID 1000); die eingebundenen Verzeichnisse und Geheimnisse gehören dem Nutzer des Hosts mit derselben UID.
USER node
EXPOSE 8080
# Dashboard; der Joblauf startet mit: docker run --rm <image> node src/jobs/main.ts
CMD ["node", "src/server/main.ts"]
