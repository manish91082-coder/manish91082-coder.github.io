#!/usr/bin/env bash
set -euo pipefail
here=$(cd -- "$(dirname -- "$0")" && pwd)
: "${GS_PG_BIN:?Existing PostgreSQL 17.12 native bin path required, no installation}"
: "${GS_REPO_ROOT:?Exact source repository root required}"
test "$($GS_PG_BIN/postgres --version)" = 'postgres (PostgreSQL) 17.12'
scratch=$(mktemp -d /tmp/gs-q12-pg17.XXXXXX)
cleanup(){ code=$?; if [[ -f "$scratch/data/postmaster.pid" ]]; then "$GS_PG_BIN/pg_ctl" -D "$scratch/data" -m fast -w -t 10 stop >/dev/null 2>&1 || true; fi; rm -rf -- "$scratch"; exit "$code"; }
trap cleanup EXIT
mkdir -m 700 "$scratch/socket"
"$GS_PG_BIN/initdb" -D "$scratch/data" --auth-local=trust --auth-host=reject --username=postgres --no-locale --encoding=UTF8 >"$scratch/initdb.log" 2>&1 || { echo INITDB_FAILED; exit 1; }
"$GS_PG_BIN/pg_ctl" -D "$scratch/data" -l "$scratch/postgres.log" -o "-c listen_addresses='' -c unix_socket_directories=$scratch/socket -c unix_socket_permissions=0700 -p 5432" -w -t 12 start || { echo PG17_START_FAILED; grep -E 'FATAL:|could not create Unix-domain socket|Operation not permitted|Permission denied' "$scratch/postgres.log" | head -8 || true; exit 1; }
python3 "$here/native-contention.py" --source-root "$GS_REPO_ROOT" --socket "$scratch/socket"
