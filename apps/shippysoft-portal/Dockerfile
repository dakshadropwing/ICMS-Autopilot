# ── Stage 1: Install dependencies ──────────────────────────────────────────
FROM node:20-alpine AS deps
RUN apk add --no-cache libc6-compat
RUN corepack enable && corepack prepare pnpm@9.0.0 --activate
WORKDIR /app

# Copy workspace manifests
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json ./
# Copy shared packages (workspace deps for @uniex/*)
COPY packages/ ./packages/
# Copy only this app
COPY apps/shippysoft-portal/ ./apps/shippysoft-portal/

# Install only the deps needed for this app (+ its workspace deps)
RUN pnpm install --frozen-lockfile --filter shippysoft-portal...

# ── Stage 2: Build ──────────────────────────────────────────────────────────
FROM node:20-alpine AS builder
RUN apk add --no-cache libc6-compat
RUN corepack enable && corepack prepare pnpm@9.0.0 --activate
WORKDIR /app

COPY --from=deps /app ./

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_OPTIONS="--max-old-space-size=2048"

# NEXT_PUBLIC_* vars are baked into the bundle at build time — they cannot be
# changed at runtime without a rebuild.
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_ADMIN_URL
ARG NEXT_PUBLIC_SUPERADMIN_URL
ARG NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
ARG NEXT_PUBLIC_TENANT_SLUG
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_ADMIN_URL=$NEXT_PUBLIC_ADMIN_URL
ENV NEXT_PUBLIC_SUPERADMIN_URL=$NEXT_PUBLIC_SUPERADMIN_URL
ENV NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=$NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
ENV NEXT_PUBLIC_TENANT_SLUG=$NEXT_PUBLIC_TENANT_SLUG

RUN pnpm --filter @uniex/api-client build && pnpm --filter shippysoft-portal build

# ── Stage 3: Production runner ──────────────────────────────────────────────
FROM node:20-alpine AS runner
RUN apk add --no-cache libc6-compat
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Standalone output contains its own node_modules; copy it flat so server.js
# is at /app/server.js.
COPY --from=builder --chown=nextjs:nodejs /app/apps/shippysoft-portal/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/shippysoft-portal/.next/static ./apps/shippysoft-portal/.next/static
COPY --from=builder --chown=nextjs:nodejs /app/apps/shippysoft-portal/public ./apps/shippysoft-portal/public

USER nextjs

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["node", "apps/shippysoft-portal/server.js"]
