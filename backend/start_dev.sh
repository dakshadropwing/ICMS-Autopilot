#!/bin/bash
# Start backend for development with SQLite fallback
set -a
ALLOW_SQLITE_FALLBACK=true
SQLITE_FALLBACK_URL="sqlite:////home/ashwin/Beyawned/Uniex/backend/icms.db"
ENV=development
JWT_SECRET="local-dev-only-not-for-production-00000000000000000000000000000000"
DEFAULT_TENANT_ID=1
set +a

cd /home/ashwin/Beyawned/Uniex/backend
exec /home/ashwin/Beyawned/Uniex/venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
