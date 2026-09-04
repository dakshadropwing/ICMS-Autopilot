#!/bin/bash
# Start backend for development with SQLite fallback
set -a
ALLOW_SQLITE_FALLBACK=true
SQLITE_FALLBACK_URL="sqlite:////home/ashwin/Beyawned/Uniex/backend/icms.db"
ENV=development
JWT_SECRET="b95b2f3d914767bc70c7a1290f994d3815ceba293bec754c7b5c6abcfa9d0c04d37a72e5878831ca8b87a29ceface69e"
DEFAULT_TENANT_ID=1
set +a

cd /home/ashwin/Beyawned/Uniex/backend
exec /home/ashwin/Beyawned/Uniex/venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
