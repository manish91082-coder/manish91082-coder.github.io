#!/usr/bin/env bash
set -euo pipefail
umask 077

review_dir=$(cd "$(dirname "$0")" && pwd)
repo=$(git -C "$review_dir" rev-parse --show-toplevel)
binaries=${1:?Supply the directory of the local PostgreSQL 17 executables}
binaries=$(cd "$binaries" && pwd)
scratch=$(mktemp -d /dev/shm/gs-city-native-race.XXXXXXXX)
trap '"$binaries/pg_ctl" -D "$scratch/data" -m fast -w stop >/dev/null 2>&1 || true; rm -rf -- "$scratch"' EXIT
mkdir -m 700 "$scratch/socket"

(cd "$review_dir" && sha256sum --check SHA256SUMS)
"$binaries/initdb" -D "$scratch/data" -U gramsetu_test -A trust --no-locale --encoding=UTF8 > "$scratch/init.log"
"$binaries/pg_ctl" -D "$scratch/data" -l "$scratch/pg.log" \
  -o "-h '' -k $scratch/socket -c unix_socket_permissions=0700" -w start
cd "$repo"
export TMPDIR="$scratch" PYTHONDONTWRITEBYTECODE=1
export PYTHONPATH="${PYTHONPATH:+$PYTHONPATH:}$PWD/scripts"
export GS_FIRST_READ_SHA
GS_FIRST_READ_SHA=$(git rev-parse HEAD)
python3 -u "$review_dir/native.py" "$scratch/socket"
