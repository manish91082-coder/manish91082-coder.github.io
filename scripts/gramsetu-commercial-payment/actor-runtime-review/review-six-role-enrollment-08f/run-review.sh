#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "${GS_REPO_ROOT:-$HERE/../../../..}" && pwd)"
D=scripts/gramsetu-commercial-payment/actor-runtime-review
: "${GS_CHROMIUM_EXECUTABLE:?Specify pinned Chromium headless shell}"
(cd "$ROOT";sha256sum -c "$HERE/SOURCE-PINS.sha256")
TEMP="$(mktemp -d)";trap 'rm -rf "$TEMP"' EXIT
mkdir -p "$TEMP/scripts/gramsetu-commercial-payment" "$TEMP/gramsetu/marketplace"
for f in "$ROOT"/gramsetu/marketplace/*; do n="$(basename "$f")";if [ -f "$f" ];then cp "$f" "$TEMP/gramsetu/marketplace/$n";elif [ -d "$f" ];then ln -s "$f" "$TEMP/gramsetu/marketplace/$n";fi;done
(cd "$ROOT/scripts/gramsetu-commercial-payment";tar -cf - --exclude=node_modules --exclude=__pycache__ actor-runtime-review)|(cd "$TEMP/scripts/gramsetu-commercial-payment";tar -xf -)
ln -s "$ROOT/$D/node_modules" "$TEMP/$D/node_modules"
mkdir -p "$TEMP/$D/review-six-enroll"
cp "$HERE/browser.cjs" "$HERE/native_all.py" "$HERE/transport_native.py" "$TEMP/$D/review-six-enroll/"
(cd "$TEMP/$D";patch -p0 < "$HERE/runner.patch";GS_REPO_ROOT="$ROOT" GS_MARKET_ROOT="$TEMP/gramsetu/marketplace" node review-0247/run.mjs)
