#!/bin/bash
# Start backend for development with SQLite fallback
set -a
ALLOW_SQLITE_FALLBACK=true
SQLITE_FALLBACK_URL="sqlite:////home/ashwin/Beyawned/Uniex/backend/icms.db"
ENV=development
# Development only: a fresh random value per run unless you export your own. Never reuse it anywhere else.
JWT_SECRET="${JWT_SECRET:-dev-only-not-for-production-$(od -An -N24 -tx1 /dev/urandom | tr -d '[:space:]')}"
DEFAULT_TENANT_ID=1
set +a

cd /home/ashwin/Beyawned/Uniex/backend
exec /home/ashwin/Beyawned/Uniex/venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
