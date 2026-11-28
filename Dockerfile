# --- Web app ---
FROM node:24-alpine AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.ts tsconfig.json ./
COPY public ./public
COPY src ./src
RUN npm run build

# --- API server dependencies ---
FROM node:24-alpine AS server-deps
WORKDIR /app
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# --- Runtime: API, web app and SQLite database in one container ---
FROM node:24-alpine
RUN apk add --no-cache openssl tini
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3930 \
    HTTPS_PORT=3931 \
    DB_PATH=/data/gymtracker.db \
    STATIC_DIR=/app/public \
    NODE_NO_WARNINGS=1
COPY --from=server-deps /app/node_modules ./node_modules
COPY server/package.json ./
COPY server/src ./src
COPY server/scripts ./scripts
COPY --from=web /app/dist ./public
COPY docker-entrypoint.sh /usr/local/bin/
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3930 3931
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3930/api/health || exit 1
ENTRYPOINT ["/sbin/tini", "--", "docker-entrypoint.sh"]
CMD ["node", "src/index.js"]
