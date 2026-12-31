#!/usr/bin/env bash
set -euo pipefail
dir=$(cd -- "$(dirname -- "$0")/.." && pwd)
: "${PG_BIN:?Path to verified PostgreSQL binaries is required}"
: "${PG_SHARE:?Path to matching PostgreSQL share files is required}"
if [ "$(id -u)" -eq 0 ]; then echo 'Do not run tests as root' >&2; exit 1; fi
work=$(mktemp -d /tmp/next-control-offline.XXXXXXXX)
chmod 700 "$work"
echo "Disposable offline test directory: $work"
"$PG_BIN/initdb" -D "$work/data" -L "$PG_SHARE" --auth-local=peer --auth-host=reject --locale=C.UTF-8 --encoding=UTF8 -U "$(id -un)" > "$work/init.log"
{
  cat "$dir/schema.sql"
  printf '\n\n'
  cat "$dir/tests/offline_schema_assertions.sql"
  printf '\n\n'
  cat <<'SQL'
SELECT CASE WHEN (SELECT count(*) FROM next_entitlement_history)=3
 AND (SELECT count(*) FROM next_tenant)=2 AND (SELECT count(*) FROM next_quota_reservation)=2
 AND (SELECT count(*) FROM next_quota_history)=1
 AND (SELECT count(*) FROM next_quota_reservation WHERE state='released')=1
 AND (SELECT generation FROM next_entitlement WHERE tenant_id='11111111-1111-4111-8111-111111111111')=2
 THEN 'NEXT_SCHEMA_ASSERTIONS_PASS:14' ELSE 'INVALID' END AS proof;

SQL
} | "$PG_BIN/postgres" --single -j -D "$work/data" postgres > "$work/schema.log" 2>&1
if grep -E 'ERROR|FATAL|PANIC' "$work/schema.log"; then exit 1; fi
grep 'proof = "NEXT_SCHEMA_ASSERTIONS_PASS:14"' "$work/schema.log"
