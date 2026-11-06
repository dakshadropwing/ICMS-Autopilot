#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  Runs scripts/tenant_restore.py inside the backend image (it has psycopg2), attached to the private network(s)
#  of the scratch database(s) involved. Connection strings come from the credential files that
#  restore_to_scratch.sh wrote; they are passed as environment variables, never printed.
#
#    SRC_SCRATCH=<name>      scratch holding the restored snapshot  -> SRC_DSN     (discover/export)
#    TARGET_SCRATCH=<name>   recovery/target scratch database       -> TARGET_DSN  (plan/import/validate/fingerprint)
#    EXPORT_DIR=<dir>        host directory with the tenant export, mounted at /exports (kept private, mode 700)
#
#  Example:  SRC_SCRATCH=snap EXPORT_DIR=$HOME/.uniex-restore/exports scripts/tenant_restore.sh export --tenant 7 --out /exports/t7
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail
umask 077
STATE_DIR="${UNIEX_RESTORE_STATE:-$HOME/.uniex-restore}"
IMAGE="${TENANT_RESTORE_IMAGE:-uniex-backend:latest}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

[[ $# -ge 1 ]] || { sed -n '2,12p' "$0"; exit 1; }
env_args=(); networks=()
for pair in "SRC_SCRATCH:SRC_DSN" "TARGET_SCRATCH:TARGET_DSN"; do
  var="${pair%%:*}"; dsn_var="${pair##*:}"; name="${!var:-}"
  [[ -z "$name" ]] && continue
  [[ -f "$STATE_DIR/$name.env" ]] || { echo "ERROR: no credentials for scratch '$name'" >&2; exit 1; }
  # shellcheck disable=SC1090
  dsn="$(. "$STATE_DIR/$name.env"; echo "$DSN")"; net="$(. "$STATE_DIR/$name.env"; echo "$NETWORK")"
  env_args+=(-e "$dsn_var=$dsn"); networks+=("$net")
done
mounts=(-v "$SCRIPT_DIR:/scripts:ro")
if [[ -n "${EXPORT_DIR:-}" ]]; then mkdir -p "$EXPORT_DIR"; chmod 700 "$EXPORT_DIR"; mounts+=(-v "$EXPORT_DIR:/exports"); fi
# Both scratch databases can be on different private networks: create, attach every network, then start.
cid="$(docker create --rm --user "$(id -u):$(id -g)" "${env_args[@]}" "${mounts[@]}" ${networks[0]:+--network "${networks[0]}"} "$IMAGE" python /scripts/tenant_restore.py "$@")"
for net in "${networks[@]:1}"; do docker network connect "$net" "$cid"; done
docker start -a "$cid"
