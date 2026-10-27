#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  Runs the whole per-tenant recovery with a timer on every stage
#  (see docs/operations/BACKUP_AND_TENANT_RESTORE.md, section "The procedure").
#
#    tenant_restore_stages.sh <verified-backup.sql.gz> <tenant-id> <target-scratch> [--apply] [--skip-conflicts]
#
#  Stages: S1 restore the snapshot into a NEW scratch database  S2 export the tenant  S3 plan against the target
#          S4 import dry-run (rolled back)  [S5 import --apply]  S6 validate  S7 fingerprint before/after + compare
#  Without --apply nothing in the target changes. It stops at the first blocker. <target-scratch> is the name of a
#  scratch database created by restore_to_scratch.sh (the recovery environment, or a copy of the real one).
#  Prints counts and timings only. Exports stay in $EXPORT_DIR (default ~/.uniex-restore/exports, mode 700):
#  delete them when done (the runbook's cleanup step).
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail
umask 077
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
dump="${1:-}"; tenant="${2:-}"; target="${3:-}"; shift $(( $# < 3 ? $# : 3 ))
apply=""; extra=()
for a in "$@"; do case "$a" in --apply) apply="--apply" ;; --skip-conflicts) extra+=(--skip-conflicts) ;; *) echo "unknown option $a" >&2; exit 1 ;; esac; done
[[ -f "$dump" && "$tenant" =~ ^[0-9]+$ && -n "$target" ]] || { sed -n '2,14p' "$0"; exit 1; }
export EXPORT_DIR="${EXPORT_DIR:-$HOME/.uniex-restore/exports}"
mkdir -p "$EXPORT_DIR"; chmod 700 "$EXPORT_DIR"
snap="snap_${tenant}_$$"; out="t${tenant}_$$"
tool() { "$SCRIPT_DIR/tenant_restore.sh" "$@"; }
LAST=$(date +%s.%N); START=$LAST
lap() { local now; now=$(date +%s.%N); printf '  %-30s %7.1f s\n' "$1" "$(echo "$now - $LAST" | bc)"; LAST=$now; }
trap '"$SCRIPT_DIR/restore_to_scratch.sh" drop "$snap" >/dev/null 2>&1 || true; echo "  (snapshot scratch removed; export kept in $EXPORT_DIR/$out until you delete it)"' EXIT

echo "tenant $tenant: $(basename "$dump") -> scratch '$snap' -> target '$target'  [$([[ "$apply" == "--apply" ]] && echo APPLY || echo dry-run)]"
"$SCRIPT_DIR/restore_to_scratch.sh" create "$snap" >/dev/null;  lap "S1a create scratch database"
"$SCRIPT_DIR/restore_to_scratch.sh" load "$snap" "$dump" >/dev/null; lap "S1b load snapshot"
SRC_SCRATCH="$snap" tool export --tenant "$tenant" --out "/exports/$out" | sed 's/^/  /'; lap "S2 export tenant"
TARGET_SCRATCH="$target" tool fingerprint --tenant "$tenant" --out "/exports/$out.before.json" >/dev/null; lap "S7a fingerprint before"
rc=0; TARGET_SCRATCH="$target" tool plan --tenant "$tenant" --export "/exports/$out" "${extra[@]}" > "$EXPORT_DIR/$out.plan.json" || rc=$?
python3 - "$EXPORT_DIR/$out.plan.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
print("  plan totals:", d["totals"]); [print("  WARNING:", w) for w in d["warnings"]]; [print("  BLOCKER:", b) for b in d["blockers"]]
PY
lap "S3 plan"
[[ "$rc" -eq 0 ]] || { echo "STOPPED: blockers in the plan (see $EXPORT_DIR/$out.plan.json); nothing was changed"; exit 2; }
TARGET_SCRATCH="$target" tool import --tenant "$tenant" --export "/exports/$out" "${extra[@]}" > "$EXPORT_DIR/$out.dry.json"
python3 -c "import json,sys; d=json.load(open(sys.argv[1])); print('  dry-run:', d['mode'], '- would insert', d['total_inserted'], 'rows into', len(d['inserted']), 'tables')" "$EXPORT_DIR/$out.dry.json"; lap "S4 import dry-run"
if [[ "$apply" == "--apply" ]]; then
  db="$(. "$HOME/.uniex-restore/$target.env"; echo "$DSN" | sed 's|.*/||')"
  TARGET_SCRATCH="$target" tool import --tenant "$tenant" --export "/exports/$out" --apply --confirm-db "$db" --confirm-tenant "$tenant" "${extra[@]}" > "$EXPORT_DIR/$out.apply.json"
  python3 -c "import json,sys; d=json.load(open(sys.argv[1])); print('  applied: inserted', d['total_inserted'], 'rows into', len(d['inserted']), 'tables; sequences advanced:', len(d['sequences_advanced']))" "$EXPORT_DIR/$out.apply.json"; lap "S5 import apply"
  vrc=0; TARGET_SCRATCH="$target" tool validate --tenant "$tenant" --export "/exports/$out" > "$EXPORT_DIR/$out.validate.json" || vrc=$?
  python3 -c "import json,sys; d=json.load(open(sys.argv[1])); print('  validate:', d['checks'], 'checks,', d['failed'], 'failed;', d['exported_rows_skipped_by_design_review_by_hand'], 'exported rows deliberately not restored (see skipped_rows.json)'); [print('  FAILED:', f) for f in d['failures']]" "$EXPORT_DIR/$out.validate.json"; lap "S6 validate"
  TARGET_SCRATCH="$target" tool fingerprint --tenant "$tenant" --out "/exports/$out.after.json" >/dev/null
  crc=0; tool compare "/exports/$out.before.json" "/exports/$out.after.json" | grep -E '"result"|other_tenants_changed' | sed 's/^/  /' || crc=$?; lap "S7b fingerprint after + compare"
  printf 'TOTAL S1-S7: %.1f s\n' "$(echo "$(date +%s.%N) - $START" | bc)"
  [[ "$vrc" -eq 0 ]] || exit 1
else
  printf 'TOTAL S1-S4 (dry-run): %.1f s. Re-run with --apply to commit.\n' "$(echo "$(date +%s.%N) - $START" | bc)"
fi
