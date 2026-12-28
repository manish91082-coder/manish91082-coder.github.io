#!/usr/bin/env bash
set -euo pipefail
bundle="$(cd -- "$(dirname -- "$0")" && pwd -P)"
source_root="$(git -C "$GS_REPO_ROOT" rev-parse --show-toplevel)"
expected=9e9154f456a36f338940633a6b57fbb6ff5c2c4c
tree=a7bf275e0468ed065ab5cb772a75c4ef7674a60b
test "$(git -C "$source_root" rev-parse HEAD)" = "$expected"
test "$(git -C "$source_root" rev-parse HEAD^{tree})" = "$tree"
test -z "$(git -C "$source_root" status --porcelain --untracked-files=no)"
(cd "$bundle" && sha256sum --check SOURCE-SHA256SUMS)
python3 - "$bundle" <<'PY'
import ast, pathlib, sys
p=pathlib.Path(sys.argv[1])
for file in sorted(p.rglob('*.py')):
 ast.parse(file.read_text(), filename=str(file.relative_to(p)))
PY
node --check "$bundle/bag-reconciliation62/capture.cjs"
if [[ $1 == --validate-source-only ]]; then
  echo 'PASS exact source, detached inputs and runnable source syntax; no PostgreSQL connection'
  exit 0
fi
test "$1" = --reviewed-ci-run
test "$GITHUB_ACTIONS" = true
test "$RUNNER_OS" = Linux
node -e 'if(require("playwright/package.json").version!=="1.56.1")process.exit(1)'

# Exact prior cold-restore binary supply path. No stored credential or database host.
scratch="$(mktemp -d /tmp/gs-native-fixture-65.XXXXXXXX)"
test "$(stat -c '%a' "$scratch")" = 700
export GS_PG_SOCKET="$scratch"
export GS_REPO_ROOT="$source_root"
export GS_CAPTURE_DIR="$scratch/captures"
export GS_DETACHED_SUMMARY="$scratch/summary.json"
mkdir -m 700 "$GS_CAPTURE_DIR"
cleanup() {
  code=$?
  if [[ -e "$scratch/data/postmaster.pid" ]]; then
    if ! "$scratch/package/native/bin/pg_ctl" -D "$scratch/data" -m fast -t 10 -w stop >"$scratch/stop.log" 2>&1; then
      echo 'FAIL disposable PostgreSQL teardown'
      return 1
    fi
  fi
  if [[ -e "$scratch/.s.PGSQL.55439" ]]; then
    echo 'FAIL unexpected residual socket'
    return 1
  fi
  rm -rf -- "$scratch"
  return "$code"
}
trap cleanup EXIT

npm pack --ignore-scripts --pack-destination "$scratch" '@embedded-postgres/linux-x64@17.12.0-beta.19' >/dev/null
tarball="$scratch/embedded-postgres-linux-x64-17.12.0-beta.19.tgz"
test "$(openssl dgst -sha512 -binary "$tarball" | openssl base64 -A)" = '8N6O9R9fadbb8Fnab2DUwhjVr4zKck8+Z1kTuEKiMdPvlzySv1vVNZLCttsv3ErkIkDwvHq0eWBNi9kAmfrPcw=='
tar -xzf "$tarball" -C "$scratch"
node "$scratch/package/scripts/hydrate-symlinks.js"
bin="$scratch/package/native/bin"
(
 cd "$bin"
 printf '%s\n' \
   '5d8f2da75860912c0c9300cde81357139d3d7e55f12c78a9948873a632496b26  postgres' \
   'c81409ec72a6a046c6c37c31a080d8c8141f16ad158fbd4b4307a70bc61f0a0a  initdb' \
   'cd9ee722b601a391bb2a9a8760ac6197c832f18d8b3b8dce5ad7ee830e53934a  pg_ctl' | sha256sum -c -
)

node "$bundle/bag-reconciliation62/capture.cjs" >"$scratch/browser.log" 2>&1 || { echo 'FAIL isolated browser capture'; exit 1; }
"$bin/initdb" -D "$scratch/data" --auth=trust --username=fixtureadmin --no-locale -E UTF8 >"$scratch/init.log" 2>&1 ||
  { echo 'FAIL isolated PostgreSQL initialization'; exit 1; }
"$bin/pg_ctl" -D "$scratch/data" -l "$scratch/server.log" -t 15 -w \
  -o "-c listen_addresses='' -c unix_socket_directories='$scratch' -p 55439" start >"$scratch/start.log" 2>&1 ||
  { echo 'FAIL isolated PostgreSQL startup'; exit 1; }
python3 - <<'PY'
import os, psycopg
from psycopg import sql
socket=os.environ['GS_PG_SOCKET']
with psycopg.connect(host=socket,port=55439,user='fixtureadmin',dbname='postgres',autocommit=True,connect_timeout=3) as db:
 if db.execute("SELECT inet_server_addr() IS NULL AND current_setting('listen_addresses')=''").fetchone()!=(True,):
  raise RuntimeError('Expected private socket-only PostgreSQL')
 if db.info.server_version!=170012:
  raise RuntimeError('Expected exact PostgreSQL 17.12')
 db.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier('gramsetu_fixture63')))
PY
python3 "$bundle/native-race64/native-race.py" >"$scratch/native.log" 2>&1 || { echo 'FAIL isolated PostgreSQL assertions'; exit 1; }
report="$(python3 "$bundle/verify-summary.py" "$GS_DETACHED_SUMMARY")"
cleanup
trap - EXIT
test ! -e "$scratch"
printf '%s\n' "$report"
echo 'PASS private server stopped and browser payloads, database and logs removed'
