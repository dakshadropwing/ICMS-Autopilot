#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  UniEx — daily PostgreSQL backup
#  Dumps both databases, verifies every dump, and keeps only the last 7 days of backups.
#
#  Setup (run once):
#    chmod +x scripts/backup.sh
#    crontab -e
#    # Add: 0 2 * * * /home/sibhi/Uniex/scripts/backup.sh >> /home/sibhi/Uniex/db-backups/backup.log 2>&1
#
#  What a successful run guarantees (see docs/operations/BACKUP_AND_TENANT_RESTORE.md):
#    - the dump command exited 0 (pipefail) and the gzip stream is intact (gzip -t)
#    - the dump is complete (pg_dump's "dump complete" trailer is present)
#    - a SHA-256 file sits next to it; files are mode 600 (they contain every tenant's data)
#    - $BACKUP_DIR/LAST_STATUS says "ok <timestamp>" or "FAILED <timestamp> <reason>" for monitoring
#  A failed dump never replaces or deletes an older good backup, and retention only runs after a clean run.
#  Backups are NOT restore-tested here: run scripts/verify_backup.sh --restore-test regularly.
#
#  Optional environment:
#    BACKUP_DIR                 destination (default: <repo>/db-backups; put it on a different disk/host!)
#    BACKUP_GPG_RECIPIENT       encrypt each dump to this GPG public key (file gets a .gpg suffix); the private key
#                               must NOT live on this machine
#    CORE_PG_CONTAINER / SUPERADMIN_PG_CONTAINER      postgres containers (default uniex_postgres / uniex_postgres_superadmin)
#    BACKUP_SKIP_SUPERADMIN=1   skip the superadmin database (used when rehearsing against a scratch database)
#    POSTGRES_USER / POSTGRES_DB                     core database       (default uniex / uniex)
#    SUPERADMIN_POSTGRES_USER / SUPERADMIN_POSTGRES_DB  superadmin database (default uniex / uniex_superadmin)
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail
umask 077

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKUP_DIR="${BACKUP_DIR:-$SCRIPT_DIR/../db-backups}"
KEEP_DAYS=7
DATE="$(date +%Y-%m-%d_%H%M%S)"
FAILED=0

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

echo "[$DATE] Starting backup…"

# dump_database <container> <user> <db> <file prefix>
dump_database() {
  local container="$1" user="$2" db="$3" prefix="$4"
  local base="${prefix}_${DATE}.sql.gz" tmp final
  tmp="$BACKUP_DIR/.${base}.partial"
  final="$BACKUP_DIR/$base"
  rm -f "$tmp"

  if ! docker exec "$container" pg_dump -U "$user" "$db" | gzip > "$tmp"; then
    echo "[$DATE] ERROR: pg_dump of $db failed" >&2; rm -f "$tmp"; FAILED=1; return
  fi
  if ! gzip -t "$tmp" || ! gunzip -c "$tmp" | tail -n 5 | grep -q "PostgreSQL database dump complete"; then
    echo "[$DATE] ERROR: dump of $db is incomplete or corrupt" >&2; rm -f "$tmp"; FAILED=1; return
  fi
  mv "$tmp" "$final"
  if [[ -n "${BACKUP_GPG_RECIPIENT:-}" ]]; then
    if gpg --batch --yes --trust-model always --encrypt --recipient "$BACKUP_GPG_RECIPIENT" --output "$final.gpg" "$final"; then
      rm -f "$final"; final="$final.gpg"
    else
      echo "[$DATE] ERROR: encryption of $db dump failed; plaintext dump kept for now" >&2; FAILED=1
    fi
  fi
  ( cd "$BACKUP_DIR" && sha256sum "$(basename "$final")" > "$(basename "$final").sha256" )
  echo "[$DATE] $db backup written: $(basename "$final") ($(du -sh "$final" | cut -f1))"
}

# Core database (uniex_postgres container)
dump_database "${CORE_PG_CONTAINER:-uniex_postgres}" "${POSTGRES_USER:-uniex}" "${POSTGRES_DB:-uniex}" uniex_backup
# Superadmin database (uniex_postgres_superadmin container)
if [[ "${BACKUP_SKIP_SUPERADMIN:-0}" != "1" ]]; then
  dump_database "${SUPERADMIN_PG_CONTAINER:-uniex_postgres_superadmin}" "${SUPERADMIN_POSTGRES_USER:-uniex}" "${SUPERADMIN_POSTGRES_DB:-uniex_superadmin}" uniex_superadmin_backup
fi

if [[ "$FAILED" -ne 0 ]]; then
  echo "FAILED $(date -u +%Y-%m-%dT%H:%M:%SZ) see backup.log" > "$BACKUP_DIR/LAST_STATUS"
  echo "[$DATE] Backup FAILED: older backups were left untouched." >&2
  exit 1
fi

# Prune old backups (only after a clean run)
echo "[$DATE] Cleaning up backups older than $KEEP_DAYS days…"
find "$BACKUP_DIR" -name "uniex_backup_*" -mtime "+$KEEP_DAYS" -delete
find "$BACKUP_DIR" -name "uniex_superadmin_backup_*" -mtime "+$KEEP_DAYS" -delete

KEPT=$(ls "$BACKUP_DIR"/uniex_backup_*.sql.gz* "$BACKUP_DIR"/uniex_superadmin_backup_*.sql.gz* 2>/dev/null | grep -vc '\.sha256$' || true)
echo "ok $(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$BACKUP_DIR/LAST_STATUS"
echo "[$DATE] Done. $KEPT backup file(s) retained."
