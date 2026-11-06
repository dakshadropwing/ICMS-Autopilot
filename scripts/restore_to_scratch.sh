#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  UniEx — throwaway PostgreSQL for restore rehearsals and per-tenant recovery
#  (see docs/operations/BACKUP_AND_TENANT_RESTORE.md)
#
#    restore_to_scratch.sh create <name>            empty PostgreSQL 16 on a private docker network, no published ports
#    restore_to_scratch.sh load <name> <dump.sql.gz>  load a backup into it (timed; prints no data)
#    restore_to_scratch.sh drop <name>              remove container, volume, network and its credentials
#    restore_to_scratch.sh list                     scratch databases that exist
#
#  Safety: it only ever creates/removes containers named uniex_scratch_<name> and networks named
#  uniex_scratch_<name>_net, so it cannot touch the live uniex_postgres containers. Credentials are random,
#  kept in a private file (mode 600) under $UNIEX_RESTORE_STATE (default ~/.uniex-restore), never printed.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail
umask 077

STATE_DIR="${UNIEX_RESTORE_STATE:-$HOME/.uniex-restore}"
IMAGE="${SCRATCH_PG_IMAGE:-postgres:16-alpine}"
DB_USER=uniex
DB_NAME=uniex_scratch

die() { echo "ERROR: $*" >&2; exit 1; }
valid_name() { [[ "$1" =~ ^[a-z0-9_]{1,30}$ ]] || die "name must match [a-z0-9_]{1,30}"; }
container() { echo "uniex_scratch_$1"; }
network() { echo "uniex_scratch_$1_net"; }

cmd_create() {
  local name="$1"; valid_name "$name"
  local c n; c="$(container "$name")"; n="$(network "$name")"
  docker inspect "$c" >/dev/null 2>&1 && die "$c already exists (drop it first)"
  mkdir -p "$STATE_DIR"; chmod 700 "$STATE_DIR"
  local password; password="$(openssl rand -hex 16)"
  docker network create --internal "$n" >/dev/null
  docker run -d --name "$c" --network "$n" --network-alias db \
    -e POSTGRES_USER="$DB_USER" -e POSTGRES_PASSWORD="$password" -e POSTGRES_DB="$DB_NAME" \
    -v "${c}_data:/var/lib/postgresql/data" --label uniex.scratch=1 "$IMAGE" >/dev/null
  # DSN for tools running on that network (see scripts/tenant_restore.sh)
  printf 'DSN=postgresql://%s:%s@db:5432/%s\nNETWORK=%s\nCONTAINER=%s\n' "$DB_USER" "$password" "$DB_NAME" "$n" "$c" > "$STATE_DIR/$name.env"
  chmod 600 "$STATE_DIR/$name.env"
  for _ in $(seq 1 40); do
    # The image first starts a temporary init-only server (unix socket only); the real one listens on TCP.
    docker exec "$c" pg_isready -h 127.0.0.1 -U "$DB_USER" -d "$DB_NAME" >/dev/null 2>&1 \
      && docker exec "$c" psql -h 127.0.0.1 -U "$DB_USER" -d "$DB_NAME" -qAtc 'select 1' >/dev/null 2>&1 \
      && { echo "scratch '$name' is ready (credentials: $STATE_DIR/$name.env)"; return; }
    sleep 1
  done
  die "scratch PostgreSQL did not become ready"
}

cmd_load() {
  local name="$1" dump="$2"; valid_name "$name"
  local c; c="$(container "$name")"
  [[ -f "$dump" ]] || die "no such file: $dump"
  docker inspect "$c" >/dev/null 2>&1 || die "scratch '$name' does not exist (create it first)"
  local start end; start=$(date +%s.%N)
  gunzip -c "$dump" | docker exec -i "$c" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -o /dev/null
  end=$(date +%s.%N)
  printf 'loaded %s into scratch %s in %.1f s\n' "$(basename "$dump")" "$name" "$(echo "$end - $start" | bc)"
}

cmd_drop() {
  local name="$1"; valid_name "$name"
  local c n; c="$(container "$name")"; n="$(network "$name")"
  docker rm -f -v "$c" >/dev/null 2>&1 || true
  docker volume rm "${c}_data" >/dev/null 2>&1 || true
  docker network rm "$n" >/dev/null 2>&1 || true
  rm -f "$STATE_DIR/$name.env"
  echo "scratch '$name' removed"
}

cmd_list() { docker ps -a --filter label=uniex.scratch=1 --format '{{.Names}}\t{{.Status}}'; }

case "${1:-}" in
  create) [[ $# -eq 2 ]] || die "usage: create <name>"; cmd_create "$2" ;;
  load)   [[ $# -eq 3 ]] || die "usage: load <name> <dump.sql.gz>"; cmd_load "$2" "$3" ;;
  drop)   [[ $# -eq 2 ]] || die "usage: drop <name>"; cmd_drop "$2" ;;
  list)   cmd_list ;;
  *) sed -n '2,16p' "$0"; exit 1 ;;
esac
