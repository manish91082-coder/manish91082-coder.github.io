#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${GS_SOURCE_ROOT:?Set exact canonical source tree}"
: "${GS_CLOSED_ROOT:?Set exact extracted V5.9 marketplace artifact}"
: "${GS_CLOSED_ARCHIVE_FILE:?Set exact closed archive ZIP}"
here="$PWD"; export GS_SOURCE_ROOT="$(realpath "$GS_SOURCE_ROOT")" GS_CLOSED_ROOT="$(realpath "$GS_CLOSED_ROOT")" GS_CLOSED_ARCHIVE_FILE="$(realpath "$GS_CLOSED_ARCHIVE_FILE")"
(cd "$GS_SOURCE_ROOT" && sha256sum -c "$here/SOURCE-PINS.sha256")
sha256sum -c SHA256SUMS
npm ci --ignore-scripts --no-fund
env -u NODE_EXTRA_CA_CERTS -u SSL_CERT_FILE node --test test.mjs
node native-acl.mjs
