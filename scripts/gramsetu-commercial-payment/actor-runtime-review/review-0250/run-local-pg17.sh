#!/usr/bin/env bash
# Fresh local PG17.12 only. No network listener or preexisting service.
set -euo pipefail
if [[ $# != 1 || ! -x "$1/postgres" || ! -x "$1/initdb" || ! -x "$1/pg_ctl" ]]; then
  echo 'Usage: bash run-local-pg17.sh /absolute/path/to/postgres17.12/bin' >&2; exit 2
fi
bin="$(realpath "$1")"
[[ "$("$bin/postgres" --version)" == 'postgres (PostgreSQL) 17.12' ]]
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
S="$(mktemp -d /tmp/gramsetu-pg17-0250.XXXXXX)"
chmod 700 "$S"; mkdir -m 700 "$S/socket"
cleanup() { "$bin/pg_ctl" -D "$S/data" -m immediate -w stop >/dev/null 2>&1 || true; rm -rf -- "$S"; }
trap cleanup EXIT
"$bin/initdb" -D "$S/data" --auth-local=trust --auth-host=reject -U postgres >/dev/null
if ! "$bin/pg_ctl" -D "$S/data" -l "$S/postgres.log" -o "-c listen_addresses= -c unix_socket_directories=$S/socket -c unix_socket_permissions=0700" -w start; then
  cat "$S/postgres.log" >&2; exit 1
fi
PYTHONDONTWRITEBYTECODE=1 python3 -u "$here/native_contention.py" "$S/socket"
