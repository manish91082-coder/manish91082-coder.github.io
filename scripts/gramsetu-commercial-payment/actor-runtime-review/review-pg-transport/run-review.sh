#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
: "${GS_SOURCE_ROOT:?Specify immutable reviewed repository root}"
ROOT="$(cd "$GS_SOURCE_ROOT" && pwd)"
(cd "$ROOT";sha256sum -c "$HERE/SOURCE-PINS.sha256")
TEMP="$(mktemp -d)";trap 'rm -rf "$TEMP"' EXIT
cp "$HERE"/{package.json,package-lock.json,strict-pg-client.mjs,adapter.mjs,adapter.test.mjs,SOURCE-PINS.sha256} "$TEMP/"
# Offline synthetic test only; no hosted DB socket, credential lookup, provider
# or deployment. Do not strip CA overrides for an actual hosted connection.
(cd "$TEMP";npm --cache "$TEMP/npm-cache" ci --ignore-scripts --no-audit --no-fund;GS_SOURCE_ROOT="$ROOT" env -u NODE_EXTRA_CA_CERTS -u SSL_CERT_FILE node --test adapter.test.mjs)
