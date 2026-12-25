#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "${GS_REPO_ROOT:-$HERE/../../../..}" && pwd)"
D=scripts/gramsetu-commercial-payment/actor-runtime-review
: "${GS_CHROMIUM_EXECUTABLE:?Specify pinned Chromium headless shell executable}"
(cd "$ROOT"; sha256sum -c "$HERE/SOURCE-PINS.sha256")
TEMP="$(mktemp -d)"
trap 'rm -rf "$TEMP"' EXIT
mkdir -p "$TEMP/scripts/gramsetu-commercial-payment" "$TEMP/gramsetu/marketplace"
ln -s "$ROOT/gramsetu/marketplace/db" "$TEMP/gramsetu/marketplace/db"
(cd "$ROOT/scripts/gramsetu-commercial-payment"; tar -cf - --exclude=node_modules --exclude=__pycache__ actor-runtime-review) | (cd "$TEMP/scripts/gramsetu-commercial-payment"; tar -xf -)
ln -s "$ROOT/$D/node_modules" "$TEMP/$D/node_modules"
mkdir -p "$TEMP/$D/review-e03-membership"
cp "$HERE/browser.cjs" "$HERE/evaluate_native.py" "$TEMP/$D/review-e03-membership/"
(cd "$TEMP/$D"; patch -p0 < "$HERE/runner.patch"; patch -p0 < "$HERE/native-fixture.patch"; GS_REPO_ROOT="$ROOT" node review-0247/run.mjs)
