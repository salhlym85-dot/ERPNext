#!/usr/bin/env bash
# Test entrypoint, never accepts a supplied PGDATA or DSN.
set -euo pipefail
dir=$(cd -- "$(dirname -- "$0")/.." && pwd)
PG_BIN=${PG_BIN:-/usr/lib/postgresql/17/bin}
if [ "$(id -u)" -eq 0 ]; then echo 'Do not run tests as root' >&2; exit 1; fi
work=$(mktemp -d /tmp/next-control-live.XXXXXXXX)
chmod 700 "$work"
mkdir -m 700 "$work/socket"
"$PG_BIN/initdb" -D "$work/data" --auth-local=peer --auth-host=reject --locale=C.UTF-8 --encoding=UTF8 -U "$(id -un)" > "$work/init.log"
cleanup() {
  "$PG_BIN/pg_ctl" -D "$work/data" -m fast -w stop || true
}
trap cleanup EXIT
"$PG_BIN/pg_ctl" -D "$work/data" -l "$work/postgres.log" -o "-c listen_addresses='' -c unix_socket_directories=$work/socket -c unix_socket_permissions=0700 -p 55471 -c max_connections=40" -w start
"$PG_BIN/createdb" -h "$work/socket" -p 55471 next_test_control
"$PG_BIN/psql" -h "$work/socket" -p 55471 -d next_test_control -Atc 'select version();show listen_addresses;show unix_socket_permissions;'
export NEXT_CONTROL_TEST_DSN="host=$work/socket port=55471 dbname=next_test_control user=$(id -un)"
export PYTHONPATH="$dir"
export PYTHONDONTWRITEBYTECODE=1
python -m unittest discover -s "$dir/tests" -v
