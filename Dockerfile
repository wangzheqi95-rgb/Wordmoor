# Wordmoor game server (HTTP API + Colyseus rooms). Any host that runs a container can use this:
# Render (render.yaml), Fly.io, Railway, a VPS. The web client is built and hosted separately
# (Cloudflare Pages, see docs/deploy.md). Player data lives in Postgres (Supabase), never on this disk.
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/content/package.json packages/content/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/
COPY packages/tools/package.json packages/tools/
# tsx (root devDependency) runs the TypeScript sources directly
RUN npm ci --include=dev --ignore-scripts --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/content packages/content
COPY packages/server packages/server
COPY supabase/migrations supabase/migrations
EXPOSE 2567
USER node
CMD ["npx", "tsx", "packages/server/src/index.ts"]
