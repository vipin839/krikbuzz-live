# Krikbuzz Live — API + WebSocket + simulator (+ the built web app, served same-origin as a fallback link).
# Build:  docker build -t krikbuzz .
# Run it with Postgres and Redis:  docker compose --profile app up --build
FROM node:22-slim AS build
RUN corepack enable
WORKDIR /app
# Install with only the manifests first so dependency layers are cached between code changes.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @krikbuzz/web build && pnpm --filter @krikbuzz/api build

# Production dependencies of the API only (a workspace-root `pnpm prune --prod` drops the package's own links).
FROM node:22-slim AS prod-deps
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --prod --filter "@krikbuzz/api..."

FROM node:22-slim AS runtime
ENV NODE_ENV=production \
    PORT=8080 \
    AI_FALLBACK_MODEL=gemini-3.1-flash-lite \
    WEB_DIST_DIR=/app/apps/web/dist
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=prod-deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/drizzle ./apps/api/drizzle
COPY --from=build /app/apps/web/dist ./apps/web/dist
WORKDIR /app/apps/api
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server.js"]
