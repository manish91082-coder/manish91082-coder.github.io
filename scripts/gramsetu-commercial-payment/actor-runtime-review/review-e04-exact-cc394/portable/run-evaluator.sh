#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
: "${GS_REPO_ROOT:?Exact cc394214 source root required}" "${GS_CHROMIUM_EXECUTABLE:?Pinned Chromium required}" "${GS_PLAYWRIGHT_MODULE:?Existing locked Playwright module required}" "${GS_PGLITE_NODE_MODULES:?Existing pinned actor-runtime-review node_modules required}"
ROOT="$(cd "$GS_REPO_ROOT" && pwd)"; D=scripts/gramsetu-commercial-payment/actor-runtime-review
(cd "$ROOT"; sha256sum -c "$HERE/SOURCE-PINS.sha256")
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/scripts/gramsetu-commercial-payment" "$T/gramsetu/marketplace"
(cd "$ROOT/scripts/gramsetu-commercial-payment"; tar -cf - --exclude=node_modules --exclude=__pycache__ actor-runtime-review) | (cd "$T/scripts/gramsetu-commercial-payment"; tar -xf -)
ln -s "$ROOT/gramsetu/marketplace/db" "$T/gramsetu/marketplace/db"
ln -s "$GS_PGLITE_NODE_MODULES" "$T/$D/node_modules"
R="$T/$D/review-e04-browser-native"; mkdir -p "$R" "$T/browser"
export GS_E04_BUNDLE_SHA256="$(sha256sum "$HERE/../review.zip"|cut -d' ' -f1)"
[ "$GS_E04_BUNDLE_SHA256" = "1a6e2ea1ecb1d6487f71f52a69d4f81b1cc9336775f99b233b41dda31ca158fc" ]
unzip -q "$HERE/../review.zip" -d "$T/browser"
export GS_E04_BROWSER_ROOT="$T/browser/gramsetu/marketplace"
printf '%s  %s\n' 49265edc846193b68ac1376968e52c21f51910d42362baefab986a01b3b145c5 "$GS_E04_BROWSER_ROOT/review-manifest.json" | sha256sum -c
cp "$HERE/"{browser.cjs,native_browser.py} "$R/"
cp "$HERE/e04-browser-native.py" "$T/$D/increment-0228/"; cp "$HERE/run.mjs" "$T/$D/review-0247/run.mjs"
GS_REPO_ROOT="$ROOT" node "$T/$D/review-0247/run.mjs"
