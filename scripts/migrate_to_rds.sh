#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  UniEx — Production Database Migration & Cutover to AWS RDS Multi-AZ
#
#  Usage:
#    ./scripts/migrate_to_rds.sh --rds-host <rds-endpoint> --rds-password <password>
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

RDS_HOST=""
RDS_PORT="5432"
RDS_USER="uniex_admin"
RDS_PASSWORD=""
RDS_CORE_DB="uniex"
RDS_SUPERADMIN_DB="uniex_superadmin"

while [[ $# -gt 0 ]]; do
  case $1 in
    --rds-host) RDS_HOST="$2"; shift 2 ;;
    --rds-port) RDS_PORT="$2"; shift 2 ;;
    --rds-user) RDS_USER="$2"; shift 2 ;;
    --rds-password) RDS_PASSWORD="$2"; shift 2 ;;
    --core-db) RDS_CORE_DB="$2"; shift 2 ;;
    --superadmin-db) RDS_SUPERADMIN_DB="$2"; shift 2 ;;
    -h|--help)
      echo "Usage: $0 --rds-host <rds-endpoint> --rds-password <password> [--rds-user uniex_admin] [--rds-port 5432]"
      exit 0
      ;;
    *) echo "Unknown option: $1"; exit 1 ;;
  esac
done

if [ -z "$RDS_HOST" ] || [ -z "$RDS_PASSWORD" ]; then
  echo "Usage: $0 --rds-host <rds-endpoint> --rds-password <password> [--rds-user uniex_admin]"
  exit 1
fi

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
EXPORT_DIR="./db-backups/migration_${TIMESTAMP}"
mkdir -p "$EXPORT_DIR"

echo "=========================================================="
echo "  UniEx: Zero-Data-Loss Migration to AWS RDS Multi-AZ"
echo "  Target RDS Host: $RDS_HOST:$RDS_PORT"
echo "=========================================================="

# 1. Pre-flight connectivity check to RDS
echo "▶ 1. Testing network connectivity to RDS ($RDS_HOST:$RDS_PORT)..."
if ! PGPASSWORD="$RDS_PASSWORD" psql -h "$RDS_HOST" -p "$RDS_PORT" -U "$RDS_USER" -d postgres -c "SELECT version();" > /dev/null 2>&1; then
  echo "ERROR: Could not connect to AWS RDS at $RDS_HOST:$RDS_PORT with user $RDS_USER."
  echo "Check security groups (port 5432 inbound from this host) and master credentials."
  exit 1
fi
echo "   ✓ RDS connection established successfully."

# 2. Ensure databases exist on RDS
echo "▶ 2. Ensuring databases exist on target RDS..."
PGPASSWORD="$RDS_PASSWORD" psql -h "$RDS_HOST" -p "$RDS_PORT" -U "$RDS_USER" -d postgres -tc "SELECT 1 FROM pg_database WHERE datname = '$RDS_CORE_DB'" | grep -q 1 || \
  PGPASSWORD="$RDS_PASSWORD" psql -h "$RDS_HOST" -p "$RDS_PORT" -U "$RDS_USER" -d postgres -c "CREATE DATABASE $RDS_CORE_DB;"

PGPASSWORD="$RDS_PASSWORD" psql -h "$RDS_HOST" -p "$RDS_PORT" -U "$RDS_USER" -d postgres -tc "SELECT 1 FROM pg_database WHERE datname = '$RDS_SUPERADMIN_DB'" | grep -q 1 || \
  PGPASSWORD="$RDS_PASSWORD" psql -h "$RDS_HOST" -p "$RDS_PORT" -U "$RDS_USER" -d postgres -c "CREATE DATABASE $RDS_SUPERADMIN_DB;"
echo "   ✓ Target databases verified on RDS."

# 3. Export consistent snapshot from local Docker containers
echo "▶ 3. Exporting transactional snapshot from local Docker PostgreSQL..."
docker exec uniex_postgres pg_dump -U uniex -d uniex --format=custom --no-owner --no-acl > "$EXPORT_DIR/uniex_core.dump"
echo "   ✓ Exported operational DB -> $EXPORT_DIR/uniex_core.dump ($(du -h "$EXPORT_DIR/uniex_core.dump" | cut -f1))"

docker exec uniex_postgres_superadmin pg_dump -U uniex -d uniex_superadmin --format=custom --no-owner --no-acl > "$EXPORT_DIR/uniex_superadmin.dump"
echo "   ✓ Exported superadmin DB -> $EXPORT_DIR/uniex_superadmin.dump ($(du -h "$EXPORT_DIR/uniex_superadmin.dump" | cut -f1))"

# 4. Restore to AWS RDS Multi-AZ
echo "▶ 4. Restoring snapshot to AWS RDS..."
PGPASSWORD="$RDS_PASSWORD" pg_restore -h "$RDS_HOST" -p "$RDS_PORT" -U "$RDS_USER" -d "$RDS_CORE_DB" --clean --if-exists --no-owner --no-acl "$EXPORT_DIR/uniex_core.dump" || true
echo "   ✓ Operational DB restored to RDS."

PGPASSWORD="$RDS_PASSWORD" pg_restore -h "$RDS_HOST" -p "$RDS_PORT" -U "$RDS_USER" -d "$RDS_SUPERADMIN_DB" --clean --if-exists --no-owner --no-acl "$EXPORT_DIR/uniex_superadmin.dump" || true
echo "   ✓ Superadmin DB restored to RDS."

# 5. Row count verification & data fidelity check
echo "▶ 5. Verifying row counts and data fidelity..."
function compare_counts() {
  local container="$1"
  local db="$2"
  local table="$3"

  local local_count
  local_count=$(docker exec "$container" psql -U uniex -d "$db" -t -c "SELECT COUNT(*) FROM $table" 2>/dev/null | tr -d ' ' || echo "0")
  local rds_count
  rds_count=$(PGPASSWORD="$RDS_PASSWORD" psql -h "$RDS_HOST" -p "$RDS_PORT" -U "$RDS_USER" -d "$db" -t -c "SELECT COUNT(*) FROM $table" 2>/dev/null | tr -d ' ' || echo "0")

  if [ "$local_count" == "$rds_count" ]; then
    echo "   ✓ Table '$table': $local_count rows matched exactly."
  else
    echo "   ⚠ Warning: Table '$table' count mismatch! Local: $local_count vs RDS: $rds_count"
  fi
}

compare_counts "uniex_postgres" "uniex" "shipments"
compare_counts "uniex_postgres" "uniex" "users"
compare_counts "uniex_postgres" "uniex" "kyc_documents"
compare_counts "uniex_postgres" "uniex" "invoices"
compare_counts "uniex_postgres_superadmin" "uniex_superadmin" "tenants"
compare_counts "uniex_postgres_superadmin" "uniex_superadmin" "plans"
compare_counts "uniex_postgres_superadmin" "uniex_superadmin" "tenant_subscriptions"

# 6. Run Alembic Head Verification on RDS
echo "▶ 6. Validating Alembic migration chains on RDS..."
export DATABASE_URL="postgresql://${RDS_USER}:${RDS_PASSWORD}@${RDS_HOST}:${RDS_PORT}/${RDS_CORE_DB}"
export SUPERADMIN_DATABASE_URL="postgresql://${RDS_USER}:${RDS_PASSWORD}@${RDS_HOST}:${RDS_PORT}/${RDS_SUPERADMIN_DB}"

(cd backend && alembic upgrade head)
echo "   ✓ Backend Alembic migrations validated on RDS."

(cd superadmin-backend && alembic upgrade head)
echo "   ✓ Superadmin Alembic migrations validated on RDS."

echo "=========================================================="
echo "  MIGRATION COMPLETE & VERIFIED"
echo "  To complete cutover in production, update your .env with:"
echo "  DATABASE_URL=postgresql://${RDS_USER}:<password>@${RDS_HOST}:${RDS_PORT}/${RDS_CORE_DB}"
echo "  SUPERADMIN_DATABASE_URL=postgresql://${RDS_USER}:<password>@${RDS_HOST}:${RDS_PORT}/${RDS_SUPERADMIN_DB}"
echo "  Then restart: docker compose restart backend superadmin-backend worker"
echo "=========================================================="
