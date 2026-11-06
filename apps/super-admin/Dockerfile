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
COPY apps/super-admin/ ./apps/super-admin/

RUN pnpm install --frozen-lockfile --filter @uniex/super-admin-app...

# ── Stage 2: Build ──────────────────────────────────────────────────────────
FROM node:20-alpine AS builder
RUN apk add --no-cache libc6-compat
RUN corepack enable && corepack prepare pnpm@9.0.0 --activate
WORKDIR /app

COPY --from=deps /app ./

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_OPTIONS="--max-old-space-size=2048"

ARG NEXT_PUBLIC_RELEASE
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_SUPERADMIN_API_URL
ARG NEXT_PUBLIC_MAIN_URL
ARG NEXT_PUBLIC_ADMIN_URL
ARG NEXT_PUBLIC_ADMIN_APP_URL
ARG NEXT_PUBLIC_SUPERADMIN_URL
ARG NEXT_PUBLIC_PLATFORM_NAME
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_SUPERADMIN_API_URL=$NEXT_PUBLIC_SUPERADMIN_API_URL
ENV NEXT_PUBLIC_MAIN_URL=$NEXT_PUBLIC_MAIN_URL
ENV NEXT_PUBLIC_ADMIN_URL=$NEXT_PUBLIC_ADMIN_URL
ENV NEXT_PUBLIC_ADMIN_APP_URL=$NEXT_PUBLIC_ADMIN_APP_URL
ENV NEXT_PUBLIC_SUPERADMIN_URL=$NEXT_PUBLIC_SUPERADMIN_URL
ENV NEXT_PUBLIC_PLATFORM_NAME=$NEXT_PUBLIC_PLATFORM_NAME
ENV NEXT_PUBLIC_RELEASE=$NEXT_PUBLIC_RELEASE

RUN pnpm --filter @uniex/api-client build && pnpm --filter @uniex/super-admin-app build

# ── Stage 3: Production runner ──────────────────────────────────────────────
FROM node:20-alpine AS runner
RUN apk add --no-cache libc6-compat
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /app/apps/super-admin/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/super-admin/.next/static ./apps/super-admin/.next/static
COPY --from=builder --chown=nextjs:nodejs /app/apps/super-admin/public ./apps/super-admin/public

USER nextjs

EXPOSE 3002
ENV PORT=3002
ENV HOSTNAME="0.0.0.0"

CMD ["node", "apps/super-admin/server.js"]
