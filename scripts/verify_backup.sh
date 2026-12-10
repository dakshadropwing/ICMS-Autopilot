#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  UniEx — verify a database backup file (see docs/operations/BACKUP_AND_TENANT_RESTORE.md)
#
#    verify_backup.sh <backup.sql.gz> [--restore-test]
#
#  Always: file is non-empty and private (mode 600), SHA-256 matches the .sha256 file, gzip stream is intact,
#  the dump is complete (pg_dump trailer). Encrypted (.gpg) backups can only be checked by checksum here.
#  With --restore-test: loads the dump into a throwaway PostgreSQL (scripts/restore_to_scratch.sh), times it, runs
#  sanity queries (table count, alembic revision, tenant/user counts: numbers only, never row contents) and
#  removes the scratch database again. Exit code 0 = every check passed.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
file="${1:-}"; restore_test="${2:-}"
[[ -n "$file" && -f "$file" ]] || { sed -n '2,13p' "$0"; exit 1; }
fail=0
ok()   { echo "  ok    $*"; }
bad()  { echo "  FAIL  $*"; fail=1; }

echo "verifying $(basename "$file")"
[[ -s "$file" ]] && ok "non-empty ($(du -h "$file" | cut -f1))" || bad "empty file"
if stat -c %a "$file" >/dev/null 2>&1; then
  mode="$(stat -c %a "$file")"
  mtime="$(stat -c %y "$file" | cut -d. -f1)"
else
  mode="$(stat -f %Lp "$file")"
  mtime="$(stat -f %Sm -t '%Y-%m-%d %H:%M:%S' "$file")"
fi
[[ "$mode" =~ ^[0-7]00$ ]] && ok "permissions $mode" || bad "permissions $mode (backups hold every tenant's data: chmod 600)"
echo "  info  written $mtime"
if [[ -f "$file.sha256" ]]; then
  if command -v sha256sum >/dev/null 2>&1; then
    ( cd "$(dirname "$file")" && sha256sum -c --quiet "$(basename "$file").sha256" ) && ok "SHA-256 matches" || bad "SHA-256 mismatch"
  else
    ( cd "$(dirname "$file")" && shasum -a 256 -c --quiet "$(basename "$file").sha256" ) && ok "SHA-256 matches" || bad "SHA-256 mismatch"
  fi
else
  bad "no $(basename "$file").sha256 next to the file"
fi
if [[ "$file" == *.gpg ]]; then
  gpg --list-packets "$file" >/dev/null 2>&1 && ok "valid encrypted container (content not inspected: needs the private key)" || bad "not a valid GPG file"
  [[ "$restore_test" == "--restore-test" ]] && bad "--restore-test needs the decrypted file"
else
  gzip -t "$file" && ok "gzip stream intact" || bad "gzip stream corrupt"
  gunzip -c "$file" | tail -n 5 | grep -q "PostgreSQL database dump complete" && ok "dump complete (trailer present)" || bad "dump trailer missing: truncated?"
  if [[ "$restore_test" == "--restore-test" && "$fail" -eq 0 ]]; then
    name="verify_$$"
    trap '"$SCRIPT_DIR/restore_to_scratch.sh" drop "$name" >/dev/null 2>&1 || true' EXIT
    "$SCRIPT_DIR/restore_to_scratch.sh" create "$name" >/dev/null
    start=$(date +%s)
    "$SCRIPT_DIR/restore_to_scratch.sh" load "$name" "$file" | sed 's/^/  info  /'
    c="uniex_scratch_$name"
    psql_q() { docker exec "$c" psql -U uniex -d uniex_scratch -Atc "$1"; }
    tables="$(psql_q "select count(*) from information_schema.tables where table_schema='public' and table_type='BASE TABLE'")"
    [[ "$tables" -gt 0 ]] && ok "restore test: $tables tables" || bad "restore test: no tables"
    echo "  info  alembic revision: $(psql_q "select coalesce((select string_agg(version_num, ',') from alembic_version), 'none')" 2>/dev/null || echo n/a)"
    echo "  info  tenants: $(psql_q "select count(*) from tenants" 2>/dev/null || echo n/a), users: $(psql_q "select count(*) from users" 2>/dev/null || echo n/a)"
    echo "  info  restore test took $(( $(date +%s) - start )) s"
  fi
fi
[[ "$fail" -eq 0 ]] && echo "RESULT: PASS" || { echo "RESULT: FAIL"; exit 1; }
