#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  UniEx ICMS Autopilot — Release Rollback & Rehearsal Script (F-8)
#
#  Verifies rollback target commit/release in git history, checks clean payload
#  status, and (unless --dry-run) checks out target commit in a detached deploy
#  dir and runs post-deploy health verification.
#
#  Usage:
#    scripts/rollback_release.sh [--target <git_ref>] [--dry-run] [--deploy-dir /path]
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
TARGET_REF=""
DRY_RUN=0
DEPLOY_DIR="${DEPLOY_DIR:-}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --target)     TARGET_REF="${2:-}"; shift 2 ;;
    --dry-run)    DRY_RUN=1; shift ;;
    --deploy-dir) DEPLOY_DIR="${2:-}"; shift 2 ;;
    *) echo "ERROR: unknown argument $1" >&2; exit 2 ;;
  esac
done

cd "$REPO_ROOT"

if [[ -z "$TARGET_REF" ]]; then
  TARGET_REF="$(git rev-parse --short HEAD~1 2>/dev/null || true)"
fi
[[ -n "$TARGET_REF" ]] || { echo "ERROR: cannot resolve previous release target commit" >&2; exit 1; }

RESOLVED_SHA="$(git rev-parse --verify "${TARGET_REF}^{commit}" 2>/dev/null || true)"
[[ -n "$RESOLVED_SHA" ]] || { echo "ERROR: invalid git commit ref: $TARGET_REF" >&2; exit 1; }

CURRENT_SHA="$(git rev-parse HEAD)"
echo "[F-8 Rollback] current=${CURRENT_SHA:0:12} -> rollback_target=${RESOLVED_SHA:0:12}"

# Verify target commit passes payload guard without mutating .git worktrees
TMP_CHECK="$(mktemp -d)"
trap 'rm -rf "$TMP_CHECK"' EXIT
git archive "$RESOLVED_SHA" | tar -x -C "$TMP_CHECK"
python3 - "$REPO_ROOT" "$TMP_CHECK" << 'PY'
import os, sys
repo_root, root = sys.argv[1], sys.argv[2]
sys.path.insert(0, os.path.join(repo_root, "scripts"))
import check_no_payload
bad = []
for dp, _, fns in os.walk(root):
    for fn in fns:
        full = os.path.join(dp, fn)
        rel = os.path.relpath(full, root)
        try:
            with open(full, "rb") as fh:
                bad.extend(check_no_payload.check_blob(rel, fh.read()))
        except OSError:
            pass
for b in bad:
    print("PAYLOAD-CHECK FAIL:", b, file=sys.stderr)
sys.exit(1 if bad else 0)
PY

echo "  ok target commit ${RESOLVED_SHA:0:12} passes payload guard"

if [[ "$DRY_RUN" -eq 1 ]]; then
  echo "[F-8 Rollback] Rehearsal complete (--dry-run). Commands for live rollback:"
  echo "  1. Turn off AI immediately if needed: POST /api/ai-control/kill-switch {\"global_enabled\": false}"
  echo "  2. Checkout previous release in deploy tree: RELEASE=${RESOLVED_SHA:0:12} docker compose up -d --build"
  echo "  3. Verify health & release: python3 scripts/monitor/post_deploy_check.py --config monitoring/monitor.json --release ${RESOLVED_SHA:0:12}"
  exit 0
fi

TARGET_DIR="${DEPLOY_DIR:-$REPO_ROOT}"
cd "$TARGET_DIR"
git checkout --detach "$RESOLVED_SHA"
RELEASE="${RESOLVED_SHA:0:12}" docker compose up -d --build backend celery-worker celery-beat
python3 scripts/monitor/post_deploy_check.py --config monitoring/monitor.json --release "${RESOLVED_SHA:0:12}"
echo "[F-8 Rollback] Completed rollback to ${RESOLVED_SHA:0:12}."
