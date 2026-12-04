# syntax=docker/dockerfile:1
# Image for hosting the standalone app behind a TLS reverse proxy.
# Build from the repository root after deploy/deploy-patch.mjs and
# deploy/patch-mirror.mjs have been applied to a clean checkout:
#   node deploy/deploy-patch.mjs && node deploy/patch-mirror.mjs
#   docker build -f deploy/Dockerfile -t chatgpt2api-app .
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl git tzdata \
 && rm -rf /var/lib/apt/lists/*

ENV TZ=Asia/Shanghai
ENV LANG=C.UTF-8

WORKDIR /app
COPY . /app

# Panel artifacts (web/dashboard.js, lib/client.js) are generated from src/client,
# so the build runs here as well to keep the image self-consistent.
RUN node scripts/build.mjs

# Non-root runtime; the data directory is mounted at /data and must be owned by 10001.
RUN useradd -m -u 10001 app \
 && mkdir -p /data \
 && chown -R app:app /data /app
USER app

ENV NODE_ENV=production
EXPOSE 38650 38651
CMD ["node", "scripts/start.mjs", "--no-open"]
