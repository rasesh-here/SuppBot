# Build context: repository root
FROM node:24-alpine AS web
WORKDIR /app/frontend
RUN npm install -g pnpm@12.15.0
COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod=false --allow-build esbuild --allow-build sharp
COPY frontend ./
RUN pnpm build

FROM node:24-alpine AS deps
WORKDIR /app/backend
RUN npm install -g pnpm@12.15.0
COPY backend/package.json backend/pnpm-lock.yaml ./
RUN pnpm install --prod --frozen-lockfile

FROM node:24-alpine
ENV NODE_ENV=production \
    PORT=3001 \
    ANALYTICS_DB_PATH=/app/backend/data/suppbot.db
WORKDIR /app
RUN apk add --no-cache git

COPY --from=deps /app/backend/node_modules ./backend/node_modules
COPY --from=web /app/frontend/dist ./frontend/dist
COPY env.js ./env.js
COPY backend ./backend
RUN mkdir -p /app/backend/data && chown -R node:node /app

USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/health >/dev/null 2>&1 || exit 1

CMD ["node", "backend/server.js"]
