#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${GS_SOURCE_ROOT:?Set exact canonical source tree carrying 904 reviews}"
: "${GS_CLOSED_ROOT:?Set exact extracted 904 closed artifact marketplace folder}"
here="$PWD"; export GS_SOURCE_ROOT="$(realpath "$GS_SOURCE_ROOT")" GS_CLOSED_ROOT="$(realpath "$GS_CLOSED_ROOT")"
(cd "$GS_SOURCE_ROOT" && sha256sum -c "$here/SOURCE-PINS.sha256")
sha256sum -c SHA256SUMS
# One common pinned pg installation for both role connectors and the controlled
# protocol fixture. Never install into or modify the canonical source root.
tmp="$(mktemp -d "$(dirname "$GS_SOURCE_ROOT")/.gs-enrollment-host-review.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT
cp -al "$GS_SOURCE_ROOT/scripts" "$tmp/"
mkdir -p "$tmp/gramsetu"
cp -al "$GS_SOURCE_ROOT/gramsetu/marketplace" "$tmp/gramsetu/"
ar=scripts/gramsetu-commercial-payment/actor-runtime-review/review-enrollment-pg-904
cp "$GS_SOURCE_ROOT/$ar/package.json" "$GS_SOURCE_ROOT/$ar/package-lock.json" "$tmp/"
(cd "$tmp" && npm ci --ignore-scripts --no-fund)
export GS_SOURCE_ROOT="$tmp"
# Offline protocol fixture only; actual hosted strict client refuses overrides.
env -u NODE_EXTRA_CA_CERTS -u SSL_CERT_FILE node --test test.mjs
