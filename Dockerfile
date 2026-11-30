# Single-container web-only image (builds React frontend + serves via Express 5 & node:sqlite backend).
# For separate frontend (Nginx) + backend containers, use docker-compose.yml.

FROM node:22-alpine AS frontend-builder
WORKDIR /app/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/index.html frontend/vite.config.js ./
COPY frontend/src ./src
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app/backend

ENV NODE_ENV=production \
    PORT=4000 \
    TEAFIELD_STORAGE_DIR=/app/storage \
    TEAFIELD_STATIC_DIR=/app/public

COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev

COPY backend/src ./src
COPY --from=frontend-builder /app/frontend/dist /app/public

RUN mkdir -p /app/storage && chown -R node:node /app
USER node

EXPOSE 4000
VOLUME ["/app/storage"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
