#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  UniEx — daily PostgreSQL backup
#  Dumps the database and keeps only the last 7 days of backups.
#
#  Setup (run once):
#    chmod +x scripts/backup.sh
#    crontab -e
#    # Add: 0 2 * * * /home/santhosh/DropwingGroups/Clients/uniex/uniex-pi-deploy/scripts/backup.sh
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKUP_DIR="$SCRIPT_DIR/../backups"
KEEP_DAYS=7
DATE="$(date +%Y-%m-%d_%H%M)"
FILENAME="uniex_backup_${DATE}.sql.gz"

mkdir -p "$BACKUP_DIR"

echo "[$DATE] Starting backup…"

# Dump from running postgres container
docker exec uniex-postgres pg_dump \
  -U "${POSTGRES_USER:-uniex}" \
  "${POSTGRES_DB:-uniex}" \
  | gzip > "$BACKUP_DIR/$FILENAME"

SIZE=$(du -sh "$BACKUP_DIR/$FILENAME" | cut -f1)
echo "[$DATE] Backup written: $FILENAME ($SIZE)"

# Prune old backups
echo "[$DATE] Cleaning up backups older than $KEEP_DAYS days…"
find "$BACKUP_DIR" -name "uniex_backup_*.sql.gz" -mtime "+$KEEP_DAYS" -delete

KEPT=$(ls "$BACKUP_DIR"/uniex_backup_*.sql.gz 2>/dev/null | wc -l)
echo "[$DATE] Done. $KEPT backup(s) retained."
