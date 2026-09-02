#!/usr/bin/env bash
#
# Bring the UniEx backend SQLite schema up to date on EC2.
#
# What it does (in order):
#   1. Backs up /app/icms.db (inside the container AND to the host) — a prod DB
#      is never migrated without a backup.
#   2. Prints the current + head Alembic revisions.
#   3. Runs `alembic upgrade head`.
#   4. Verifies tenant_domains (and other key tables) exist and prints the final
#      revision — this step ALWAYS runs so you see the resulting state even if
#      the upgrade failed.
#
# Usage (on the EC2 host):
#   bash ec2_migrate_sqlite.sh                # container defaults to uniex_backend
#   bash ec2_migrate_sqlite.sh <container>    # custom container name
#
# Safe to re-run: `alembic upgrade head` on an already-current DB is a no-op.
set -uo pipefail

CONTAINER="${1:-uniex_backend}"
APP_DIR="/app"
DB="icms.db"                     # relative to $APP_DIR (matches sqlite:///./icms.db)
TS="$(date +%Y%m%d_%H%M%S)"

# Baseline revision to stamp when the DB has tables but no alembic_version row
# (schema built by create_all, not migrations — which is the prod state). This
# is the revision whose schema the existing tables already match; upgrade then
# applies only the migrations AFTER it. Override if your baseline differs:
#   BASELINE_REV=<rev> bash ec2_migrate_sqlite.sh
BASELINE_REV="${BASELINE_REV:-j0020fba0f58}"

log(){ printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
err(){ printf '\n\033[1;31mERROR: %s\033[0m\n' "$*" >&2; }

# 0) Container running?
if ! docker ps --format '{{.Names}}' | grep -qx "$CONTAINER"; then
  err "Container '$CONTAINER' is not running. Check: docker ps"
  exit 1
fi

# 1) Backup — inside the container and copied to the host.
log "Backing up ${DB} (timestamp ${TS})"
if ! docker exec "$CONTAINER" sh -c "cd $APP_DIR && cp $DB ${DB}.bak_${TS}"; then
  err "Backup failed — aborting before any migration."
  exit 1
fi
docker cp "${CONTAINER}:${APP_DIR}/${DB}.bak_${TS}" "./${DB}.bak_${TS}" \
  && echo "  host copy : ./${DB}.bak_${TS}"
echo "  container : ${APP_DIR}/${DB}.bak_${TS}"

# 2) Current state (best-effort; tolerate an empty/old alembic_version).
log "Current migration state"
docker exec "$CONTAINER" sh -c "cd $APP_DIR && python3 -m alembic heads"   || true
docker exec "$CONTAINER" sh -c "cd $APP_DIR && python3 -m alembic current" || true

# 3) Baseline decision — a DB built by create_all has no alembic_version row, so
#    a plain `upgrade head` would replay from base and fail on "table exists".
#    Detect that and stamp the baseline first.
log "Deciding baseline action"
DECISION="$(docker exec "$CONTAINER" python3 - <<'PY'
import sqlite3
c = sqlite3.connect("icms.db")            # container cwd is /app
tbls = [r[0] for r in c.execute("select name from sqlite_master where type='table'")]
has_ver = "alembic_version" in tbls and bool(list(c.execute("select 1 from alembic_version limit 1")))
has_app = "users" in tbls
print("UPGRADE_ONLY" if has_ver else ("STAMP_THEN_UPGRADE" if has_app else "FRESH"))
PY
)"
DECISION="$(printf '%s' "$DECISION" | tr -d '\r' | tail -1)"
echo "  decision: $DECISION"

if [ "$DECISION" = "STAMP_THEN_UPGRADE" ]; then
  # The baseline revision must exist in the image, else stamp is meaningless.
  if ! docker exec "$CONTAINER" sh -c "cd $APP_DIR && python3 -m alembic history 2>/dev/null | grep -q '$BASELINE_REV'"; then
    err "Baseline revision '$BASELINE_REV' is not in the image's migration history."
    echo "  The deployed image is missing migrations. Rebuild & redeploy the image"
    echo "  with the full alembic/versions/, then re-run this script. Nothing changed."
    exit 1
  fi
  log "DB has tables but no Alembic baseline — stamping $BASELINE_REV"
  if ! docker exec "$CONTAINER" sh -c "cd $APP_DIR && python3 -m alembic stamp $BASELINE_REV"; then
    err "alembic stamp $BASELINE_REV failed — DB left as-is (backup available). Aborting."
    exit 1
  fi
elif [ "$DECISION" = "UPGRADE_ONLY" ]; then
  echo "  DB already has an Alembic baseline — upgrading in place."
else
  echo "  Empty DB — migrating from base."
fi

# 4) Upgrade.
log "Running: alembic upgrade head"
if docker exec "$CONTAINER" sh -c "cd $APP_DIR && python3 -m alembic upgrade head"; then
  UPGRADE_OK=1
else
  UPGRADE_OK=0
  err "alembic upgrade head failed. The DB was NOT auto-rolled-back."
  cat <<EOF
  A backup is at:
    host      : ./${DB}.bak_${TS}
    container : ${APP_DIR}/${DB}.bak_${TS}

  Likely causes & recovery:
   * The baseline stamp ($BASELINE_REV) did not match the real schema, so a
     later migration hit an already-existing table. Restore the backup, set the
     correct BASELINE_REV, and re-run:
       BASELINE_REV=<rev> bash ec2_migrate_sqlite.sh $CONTAINER
   * The image does NOT contain the newest migration files. Rebuild & redeploy
     with the full alembic/versions/, then re-run this script.
   * Roll back to the backup:
       docker cp ./${DB}.bak_${TS} ${CONTAINER}:${APP_DIR}/${DB} && docker restart $CONTAINER
EOF
fi

# 5) Verify — always runs so the final state is visible.
log "Verifying schema"
docker exec "$CONTAINER" python3 - <<'PY'
import sqlite3, sys
c = sqlite3.connect("icms.db")            # container cwd is /app
tables = [r[0] for r in c.execute(
    "select name from sqlite_master where type='table' order by name")]
ver = ([r[0] for r in c.execute("select version_num from alembic_version")]
       if "alembic_version" in tables else [])
need = ["tenant_domains", "tenant_branding", "kyc_documents",
        "wallet_accounts", "wallet_transactions", "shipments", "users"]
print("alembic_version :", ", ".join(ver) or "(none)")
print("total tables    :", len(tables))
for t in need:
    print(f"  [{'OK' if t in tables else 'MISSING'}] {t}")
missing = [t for t in need if t not in tables]
if missing:
    print("\nRESULT: still MISSING:", ", ".join(missing))
    print("If tenant_domains is missing after a successful upgrade, the image")
    print("is missing the newest migration files — rebuild & redeploy, then re-run.")
    sys.exit(2)
print("\nRESULT: schema OK — tenant_domains present and key tables exist.")
PY
VERIFY_RC=$?

log "Summary"
echo "  upgrade : $([ "$UPGRADE_OK" = 1 ] && echo OK || echo FAILED)"
echo "  verify  : $([ "$VERIFY_RC" = 0 ] && echo OK || echo 'INCOMPLETE (see above)')"
echo "  backup  : ./${DB}.bak_${TS}"

# Non-zero exit if either step did not fully succeed.
[ "$UPGRADE_OK" = 1 ] && [ "$VERIFY_RC" = 0 ]
