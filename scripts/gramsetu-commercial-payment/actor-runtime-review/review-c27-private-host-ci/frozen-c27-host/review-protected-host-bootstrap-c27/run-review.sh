#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${GS_SOURCE_ROOT:?exact historical reviewed source root with all frozen review packages}"
: "${GS_CLOSED_ROOT:?exact extracted 904 marketplace}"
: "${GS_CLOSED_ARCHIVE_FILE:?exact closed archive}"
here="$PWD"; export GS_SOURCE_ROOT="$(realpath "$GS_SOURCE_ROOT")" GS_CLOSED_ROOT="$(realpath "$GS_CLOSED_ROOT")" GS_CLOSED_ARCHIVE_FILE="$(realpath "$GS_CLOSED_ARCHIVE_FILE")"
sha256sum -c SHA256SUMS
tmp=$(mktemp -d "$(dirname "$GS_SOURCE_ROOT")/.gs-host-bootstrap-review.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
node stage-private-function.mjs "$GS_SOURCE_ROOT" "$GS_CLOSED_ROOT" "$tmp/output"
func="$tmp/output/functions/gramsetu-gateway.func"
(cd "$func" && npm ci --ignore-scripts --no-fund)
testdir="$func/scripts/gramsetu-commercial-payment/actor-runtime-review/review-protected-host-bootstrap-c27"
# Test fixture is added only to disposable review bundle, not staging output.
cp "$here/test.mjs" "$testdir/"
# Separate broker source only in disposable test stage; never in web deployment output.
broker="$GS_SOURCE_ROOT/scripts/gramsetu-commercial-payment/actor-runtime-review/review-first-party-broker-c27"
(cd "$broker" && sha256sum -c SHA256SUMS)
cp -a "$broker" "$func/scripts/gramsetu-commercial-payment/actor-runtime-review/"
export GS_SOURCE_ROOT="$func" GS_CLOSED_ROOT="$func/_protected-review/closed"
env -u NODE_EXTRA_CA_CERTS -u SSL_CERT_FILE node --test "$testdir/test.mjs"
