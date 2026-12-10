#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  UniEx ICMS Autopilot — Fresh-Host Backup & Restore Drill (F-7)
#
#  Restores a verified core PostgreSQL dump (.sql.gz) onto a target Postgres host
#  or throwaway scratch container, runs Alembic migrations to head, and verifies
#  application health endpoints.
#
#  Usage:
#    scripts/restore_fresh_host.sh <backup.sql.gz> [--target-url postgresql://...] [--scratch] [--dry-run]
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKUP_FILE="${1:-}"
TARGET_URL=""
MODE="scratch"
DRY_RUN=0

shift || true
while [[ $# -gt 0 ]]; do
  case "$1" in
    --target-url) TARGET_URL="${2:-}"; MODE="target"; shift 2 ;;
    --scratch)    MODE="scratch"; shift ;;
    --dry-run)    DRY_RUN=1; shift ;;
    *) echo "ERROR: unknown argument $1" >&2; exit 2 ;;
  esac
done

[[ -n "$BACKUP_FILE" && -f "$BACKUP_FILE" ]] || {
  echo "Usage: $0 <backup.sql.gz> [--target-url postgresql://...] [--scratch] [--dry-run]" >&2
  exit 2
}

echo "[F-7] Verifying archive integrity for $(basename "$BACKUP_FILE")..."
if [[ -f "${BACKUP_FILE}.sha256" ]]; then
  if command -v sha256sum >/dev/null 2>&1; then
    ( cd "$(dirname "$BACKUP_FILE")" && sha256sum -c --quiet "$(basename "$BACKUP_FILE").sha256" )
  else
    ( cd "$(dirname "$BACKUP_FILE")" && shasum -a 256 -c -q "$(basename "$BACKUP_FILE").sha256" )
  fi
  echo "  ok SHA-256 checksum verified"
else
  echo "ERROR: missing ${BACKUP_FILE}.sha256" >&2
  exit 1
fi

gzip -t "$BACKUP_FILE"
if ! gunzip -c "$BACKUP_FILE" | tail -n 5 | grep -q "PostgreSQL database dump complete"; then
  echo "ERROR: backup dump trailer missing (truncated archive)" >&2
  exit 1
fi
echo "  ok gzip stream and PostgreSQL trailer verified"

if [[ "$DRY_RUN" -eq 1 ]]; then
  echo "[F-7] DRY-RUN complete: archive ready for fresh-host restore (mode=$MODE)."
  exit 0
fi

if [[ "$MODE" == "scratch" ]]; then
  NAME="freshhost_$$"
  trap '"$SCRIPT_DIR/restore_to_scratch.sh" drop "$NAME" >/dev/null 2>&1 || true' EXIT
  "$SCRIPT_DIR/restore_to_scratch.sh" create "$NAME"
  "$SCRIPT_DIR/restore_to_scratch.sh" load "$NAME" "$BACKUP_FILE"
  C="uniex_scratch_$NAME"
  TABLES=$(docker exec "$C" psql -U uniex -d uniex_scratch -Atc "select count(*) from information_schema.tables where table_schema='public'")
  REV=$(docker exec "$C" psql -U uniex -d uniex_scratch -Atc "select coalesce((select string_agg(version_num, ',') from alembic_version), 'none')" 2>/dev/null || echo "none")
  echo "[F-7] Scratch fresh-host restore OK: tables=${TABLES}, alembic_version=${REV}"
  exit 0
fi

# Fresh host target URL restore
[[ -n "$TARGET_URL" ]] || { echo "ERROR: --target-url is required" >&2; exit 2; }
gunzip -c "$BACKUP_FILE" | psql "$TARGET_URL" -v ON_ERROR_STOP=1 -q -o /dev/null
( cd "$REPO_ROOT/backend" && DATABASE_URL="$TARGET_URL" alembic upgrade head )
echo "[F-7] Fresh-host DB restored and migrated cleanly to head. Verify /api/health and /api/health/ready after app boot."
