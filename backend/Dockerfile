FROM node:22-alpine
WORKDIR /app

ENV NODE_ENV=production \
    PORT=4000 \
    TEAFIELD_STORAGE_DIR=/app/storage

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src

RUN mkdir -p /app/storage && chown -R node:node /app
USER node

EXPOSE 4000
VOLUME ["/app/storage"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
