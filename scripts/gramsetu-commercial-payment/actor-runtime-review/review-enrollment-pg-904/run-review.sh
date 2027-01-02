#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${GS_SOURCE_ROOT:?Set exact root path carrying canonical runtime 904 source}"
: "${GS_ENROLLMENT_ROOT:?Set exact frozen integrated enrollment host package}"
export GS_SOURCE_ROOT="$(realpath "$GS_SOURCE_ROOT")" GS_ENROLLMENT_ROOT="$(realpath "$GS_ENROLLMENT_ROOT")"
here="$PWD"
(cd "$GS_SOURCE_ROOT" && sha256sum -c "$here/SOURCE-PINS.sha256")
sha256sum -c SHA256SUMS
npm ci --ignore-scripts --no-fund
env -u NODE_EXTRA_CA_CERTS -u SSL_CERT_FILE node --test adapter.test.mjs
