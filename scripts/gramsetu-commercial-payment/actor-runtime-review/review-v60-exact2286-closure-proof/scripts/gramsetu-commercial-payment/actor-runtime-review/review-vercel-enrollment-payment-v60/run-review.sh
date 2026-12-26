#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${GS_SOURCE_ROOT:?Exact canonical source root carrying all review packages}"
: "${GS_CLOSED_ROOT:?Exact V5.9 extracted marketplace root}"
: "${GS_CLOSED_ARCHIVE_FILE:?Exact V5.9 archive}"
here="$PWD"; export GS_SOURCE_ROOT="$(realpath "$GS_SOURCE_ROOT")" GS_CLOSED_ROOT="$(realpath "$GS_CLOSED_ROOT")" GS_CLOSED_ARCHIVE_FILE="$(realpath "$GS_CLOSED_ARCHIVE_FILE")"
(cd "$GS_SOURCE_ROOT" && sha256sum -c "$here/SOURCE-PINS.sha256")
sha256sum -c SHA256SUMS
tmp="$(mktemp -d "$(dirname "$GS_SOURCE_ROOT")/.gs-enrollment-payment-review.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT
cp -al "$GS_SOURCE_ROOT/scripts" "$tmp/"
mkdir -p "$tmp/gramsetu"; cp -al "$GS_SOURCE_ROOT/gramsetu/marketplace" "$tmp/gramsetu/"
ar=scripts/gramsetu-commercial-payment/actor-runtime-review/review-enrollment-pg-v60
cp "$GS_SOURCE_ROOT/$ar/package.json" "$GS_SOURCE_ROOT/$ar/package-lock.json" "$tmp/"
(cd "$tmp" && npm ci --ignore-scripts --no-fund)
export GS_SOURCE_ROOT="$tmp"
env -u NODE_EXTRA_CA_CERTS -u SSL_CERT_FILE node --test test.mjs
