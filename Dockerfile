FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY index.html recording.html vite.config.mjs ./
COPY src ./src
COPY shared ./shared
COPY public ./public
RUN npm run build

FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS web-runtime
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 PROCESS_ROLE=web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY --from=build /app/dist ./dist
COPY server ./server
COPY shared ./shared
COPY scripts ./scripts
COPY curriculum ./curriculum
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s CMD node -e "fetch('http://127.0.0.1:3000/api/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/index.mjs"]

FROM web-runtime AS renderer
USER root
RUN apt-get update && apt-get install -y --no-install-recommends chromium ffmpeg fonts-noto-core && rm -rf /var/lib/apt/lists/*
RUN npm ci --include=dev --ignore-scripts
ENV CHROMIUM_PATH=/usr/bin/chromium FFMPEG_PATH=/usr/bin/ffmpeg PROCESS_ROLE=worker WORKER_KIND=render
USER node
HEALTHCHECK --interval=20s --timeout=5s CMD node -e "process.exit(Date.now()-Number(require('fs').readFileSync('/tmp/antraai-worker-health','utf8'))<45000?0:1)"
CMD ["node", "server/worker.mjs"]

# The default image starts the web application.
FROM web-runtime AS runtime
