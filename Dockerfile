# syntax=docker/dockerfile:1

FROM node:26-bookworm-slim AS builder
WORKDIR /app

# Build tools for native addons (e.g. better-sqlite3 when no prebuilt binary matches)
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*

# BASE_PATH is baked into the Next.js build output; pass --build-arg BASE_PATH=/shop for sub-path mounts.
ARG BASE_PATH=""
ENV BASE_PATH=${BASE_PATH}
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# The final runner only needs runtime dependencies; keep TypeScript, type
# declarations and Tailwind/PostCSS tooling out of the production image.
RUN npm prune --omit=dev

FROM node:26-bookworm-slim AS runner
WORKDIR /app

ARG BASE_PATH=""
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV BASE_PATH=${BASE_PATH}
ENV PORT=3000
ENV BASESTACK_BIND_HOST=0.0.0.0

# Copy runtime files (server.mjs enforces BASESTACK_TRUSTED_PROXY; scripts/ enables seed, setpassword, appointment-mail)
COPY --from=builder --chown=node:node /app/package.json ./package.json
COPY --from=builder --chown=node:node /app/next.config.ts ./next.config.ts
COPY --from=builder --chown=node:node /app/server.mjs ./server.mjs
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/.next ./.next
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/lib ./lib
COPY --from=builder --chown=node:node /app/scripts ./scripts

# Persistent mount points for SQLite DB, .secret, and resized photo uploads
RUN mkdir -p /app/data /app/uploads && chown -R node:node /app/data /app/uploads

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "const p=process.env.PORT||3000,b=process.env.BASE_PATH||'';fetch('http://127.0.0.1:'+p+(b?b+'/':'/')).then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
