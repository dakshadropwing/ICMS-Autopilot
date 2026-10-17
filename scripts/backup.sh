#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  UniEx — daily PostgreSQL backup
#  Dumps both databases and keeps only the last 7 days of backups.
#
#  Setup (run once):
#    chmod +x scripts/backup.sh
#    crontab -e
#    # Add: 0 2 * * * /home/sibhi/Uniex/scripts/backup.sh
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKUP_DIR="$SCRIPT_DIR/../db-backups"
KEEP_DAYS=7
DATE="$(date +%Y-%m-%d_%H%M)"

mkdir -p "$BACKUP_DIR"

echo "[$DATE] Starting backup…"

# Core database (uniex_postgres container)
FILENAME_CORE="uniex_backup_${DATE}.sql.gz"
docker exec uniex_postgres pg_dump \
  -U "${POSTGRES_USER:-uniex}" \
  "${POSTGRES_DB:-uniex}" \
  | gzip > "$BACKUP_DIR/$FILENAME_CORE"
SIZE_CORE=$(du -sh "$BACKUP_DIR/$FILENAME_CORE" | cut -f1)
echo "[$DATE] Core backup written: $FILENAME_CORE ($SIZE_CORE)"

# Superadmin database (uniex_postgres_superadmin container)
FILENAME_SA="uniex_superadmin_backup_${DATE}.sql.gz"
docker exec uniex_postgres_superadmin pg_dump \
  -U "${SUPERADMIN_POSTGRES_USER:-uniex_superadmin}" \
  "${SUPERADMIN_POSTGRES_DB:-uniex_superadmin}" \
  | gzip > "$BACKUP_DIR/$FILENAME_SA"
SIZE_SA=$(du -sh "$BACKUP_DIR/$FILENAME_SA" | cut -f1)
echo "[$DATE] Superadmin backup written: $FILENAME_SA ($SIZE_SA)"

# Prune old backups
echo "[$DATE] Cleaning up backups older than $KEEP_DAYS days…"
find "$BACKUP_DIR" -name "uniex_backup_*.sql.gz" -mtime "+$KEEP_DAYS" -delete
find "$BACKUP_DIR" -name "uniex_superadmin_backup_*.sql.gz" -mtime "+$KEEP_DAYS" -delete

KEPT=$(ls "$BACKUP_DIR"/uniex_backup_*.sql.gz "$BACKUP_DIR"/uniex_superadmin_backup_*.sql.gz 2>/dev/null | wc -l)
echo "[$DATE] Done. $KEPT backup file(s) retained."
