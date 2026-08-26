#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  UniEx — one-command deploy
#  Usage:  ./deploy.sh [--frontend-only] [--backend-only]
#  Run from anywhere; script always operates on uniex-pi-deploy.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

FRONTEND=true
BACKEND=true

for arg in "$@"; do
  case $arg in
    --frontend-only) BACKEND=false ;;
    --backend-only)  FRONTEND=false ;;
  esac
done

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  UniEx Deploy"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

# ── Backend ────────────────────────────────────────────────────────────────────
if $BACKEND; then
  echo "▶  Restarting backend…"
  docker compose restart backend 2>/dev/null || docker compose up -d backend
  echo "   ✓ Backend restarted"
  echo ""
fi

# ── Frontend ───────────────────────────────────────────────────────────────────
if $FRONTEND; then
  echo "▶  Building frontend image…"
  docker compose build frontend

  echo ""
  echo "▶  Swapping frontend container…"
  docker stop uniex_frontend 2>/dev/null && docker rm uniex_frontend 2>/dev/null || true

  docker run -d \
    --name uniex_frontend \
    --restart unless-stopped \
    -p 3000:3000 \
    uniex-pi-deploy-frontend:latest

  echo "   ✓ Frontend live"
  echo ""
fi

echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  ✅  Live at https://uniex.santhoshv.xyz"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
