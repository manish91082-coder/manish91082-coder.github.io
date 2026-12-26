#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${GS_SOURCE_ROOT:?Set GS_SOURCE_ROOT to the exact historical reviewed source (README)}"
: "${GS_CLOSED_ROOT:?Set GS_CLOSED_ROOT to the exact extracted historical reviewed artifact}"
export GS_SOURCE_ROOT="$(realpath "$GS_SOURCE_ROOT")" GS_CLOSED_ROOT="$(realpath "$GS_CLOSED_ROOT")"
(cd "$GS_SOURCE_ROOT" && sha256sum -c "$OLDPWD/SOURCE-PINS.sha256")
tmp=""
if [[ -z "${GS_PG_REVIEW_ROOT:-}" ]]; then
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  cp -a "$GS_SOURCE_ROOT/scripts/gramsetu-commercial-payment/actor-runtime-review/review-pg-transport/." "$tmp/"
  (cd "$tmp" && npm ci --ignore-scripts --no-fund)
  export GS_PG_REVIEW_ROOT="$tmp"
else
  export GS_PG_REVIEW_ROOT="$(realpath "$GS_PG_REVIEW_ROOT")"
fi
# Offline protocol fixtures use platform trust, not injected CA overrides.
env -u NODE_EXTRA_CA_CERTS -u SSL_CERT_FILE node --test test.mjs
