# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
# Imagem de produção enxuta usando o modo "standalone" do Next.js.

FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS node

FROM node AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable

FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
ENV BUILD_STANDALONE=1
RUN pnpm build

FROM node AS runner
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1 ANKI_STUDIO_DATA_DIR=/app/data
RUN addgroup -S app && adduser -S app -G app
RUN install -d -m 0700 -o app -g app /app/data
COPY --from=build /app/public ./public
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s CMD ["node", "-e", "const base = 'http://127.0.0.1:' + process.env.PORT; fetch(base + '/api/health').then(async (health) => { if (!health.ok) process.exit(1); const home = await fetch(base, { redirect: 'manual' }); if (home.status !== 200 && home.status !== 307) process.exit(1); await home.body?.cancel(); }).catch(() => process.exit(1));"]
CMD ["node", "server.js"]
