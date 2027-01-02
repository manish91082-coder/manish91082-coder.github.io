#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${GS_SOURCE_ROOT:?exact canonical source tree required}"
: "${GS_CLOSED_ROOT:?exact V5.9 extracted artefact required}"
: "${GS_CLOSED_ARCHIVE_FILE:?exact V5.9 closed archive required}"
here="$PWD";export GS_SOURCE_ROOT="$(realpath "$GS_SOURCE_ROOT")" GS_CLOSED_ROOT="$(realpath "$GS_CLOSED_ROOT")" GS_CLOSED_ARCHIVE_FILE="$(realpath "$GS_CLOSED_ARCHIVE_FILE")"
test "$here" = "$GS_SOURCE_ROOT/scripts/gramsetu-commercial-payment/actor-runtime-review/review-vercel-payment-pg-v59"
(cd "$GS_SOURCE_ROOT" && sha256sum -c "$here/SOURCE-PINS.sha256")
sha256sum -c SHA256SUMS
(cd ../review-payment-pg-v59 && sha256sum -c SHA256SUMS && npm ci --ignore-scripts --no-fund)
env -u NODE_EXTRA_CA_CERTS -u SSL_CERT_FILE node --test test.mjs
