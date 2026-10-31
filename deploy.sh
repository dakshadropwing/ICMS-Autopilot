#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  UniEx — one-command deploy
#
#  Usage:
#    ./deploy.sh                   # pull latest + rebuild + restart everything
#    ./deploy.sh --backend-only    # pull latest + restart backend container only
#    ./deploy.sh --portal-only     # pull latest + rebuild + restart portal (port 3000)
#    ./deploy.sh --admin-only      # pull latest + rebuild + restart admin (port 3001)
#    ./deploy.sh --superadmin-only # pull latest + rebuild + restart super-admin (port 3002)
#    ./deploy.sh --frontend-only   # pull latest + rebuild + restart all 3 Next.js apps
#    ./deploy.sh --no-pull         # skip git pull (any of the above flags can combine)
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

BACKEND=true
PORTAL=true
ADMIN=true
SUPERADMIN=true
DO_PULL=true

for arg in "$@"; do
  case $arg in
    --backend-only)    PORTAL=false; ADMIN=false; SUPERADMIN=false ;;
    --frontend-only)   BACKEND=false ;;
    --portal-only)     BACKEND=false; ADMIN=false; SUPERADMIN=false ;;
    --admin-only)      BACKEND=false; PORTAL=false; SUPERADMIN=false ;;
    --superadmin-only) BACKEND=false; PORTAL=false; ADMIN=false ;;
    --no-pull)         DO_PULL=false ;;
  esac
done

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  UniEx Deploy"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

# ── Sync with GitHub ───────────────────────────────────────────────────────────
if $DO_PULL; then
  echo "▶  Pulling latest from origin/main…"
  git pull origin main
  echo "   ✓ Up to date"
  echo ""
fi

# ── Backend & Background Worker ───────────────────────────────────────────────
if $BACKEND; then
  echo "▶  Restarting backend & worker…"
  docker compose restart backend worker 2>/dev/null || docker compose up -d backend worker
  echo "   ✓ Backend and Celery worker restarted"
  echo ""
fi

# ── Portal (port 3000) ─────────────────────────────────────────────────────────
if $PORTAL; then
  echo "▶  Building portal (unified-portal)…"
  docker compose build portal
  echo "▶  Swapping portal container…"
  docker compose up -d --no-build portal
  echo "   ✓ Portal live on :3000"
  echo ""
fi

# ── Admin (port 3001) ──────────────────────────────────────────────────────────
if $ADMIN; then
  echo "▶  Building admin panel…"
  docker compose build admin
  echo "▶  Swapping admin container…"
  docker compose up -d --no-build admin
  echo "   ✓ Admin live on :3001"
  echo ""
fi

# ── Super-admin (port 3002) ────────────────────────────────────────────────────
if $SUPERADMIN; then
  echo "▶  Building super-admin console…"
  docker compose build super-admin
  echo "▶  Swapping super-admin container…"
  docker compose up -d --no-build super-admin
  echo "   ✓ Super-admin live on :3002"
  echo ""
fi

echo "▶  Container status:"
docker compose ps

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  ✅  Deployed"
echo "  Portal:      https://uniex.santhoshv.xyz"
echo "  Admin:       https://admin.santhoshv.xyz"
echo "  Super-admin: https://superadmin.santhoshv.xyz"
echo "  API:         https://apiuniex.santhoshv.xyz"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
