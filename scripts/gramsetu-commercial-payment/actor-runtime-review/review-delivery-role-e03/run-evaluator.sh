#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "${GS_REPO_ROOT:-$HERE/../../../..}" && pwd)"
D=scripts/gramsetu-commercial-payment/actor-runtime-review
: "${GS_CHROMIUM_EXECUTABLE:?Specify pinned Chromium headless shell executable}"
if (cd "$ROOT"; sha256sum -c "$HERE/SOURCE-PINS.sha256" >/dev/null 2>&1); then MODE=audited_baseline_overlay
elif (cd "$ROOT"; sha256sum -c "$HERE/SOURCE-PINS-CANDIDATE.sha256" >/dev/null 2>&1); then MODE=audited_staff_corrected_canonical
else echo 'Delivery exact source pins mismatch' >&2;exit 1;fi
echo "Delivery source mode $MODE"
if [ "${GS_DELIVERY_SOURCE_CHECK_ONLY:-}" = 1 ]; then exit 0; fi
TEMP="$(mktemp -d)";trap 'rm -rf "$TEMP"' EXIT
mkdir -p "$TEMP/scripts/gramsetu-commercial-payment" "$TEMP/gramsetu/marketplace"
for f in "$ROOT"/gramsetu/marketplace/*; do n="$(basename "$f")";if [ -f "$f" ]; then cp "$f" "$TEMP/gramsetu/marketplace/$n";elif [ -d "$f" ]; then ln -s "$f" "$TEMP/gramsetu/marketplace/$n";fi;done
if [ "$MODE" = audited_baseline_overlay ]; then
 (cd "$TEMP"; patch -p1 < "$HERE/staff-limit-source.patch";grep -E 'gramsetu/marketplace/(rich-city-shell.js|city-commercial-enrollment-review.js)$' "$HERE/SOURCE-PINS-CANDIDATE.sha256" | sha256sum -c)
fi
(cd "$ROOT/scripts/gramsetu-commercial-payment";tar -cf - --exclude=node_modules --exclude=__pycache__ actor-runtime-review)|(cd "$TEMP/scripts/gramsetu-commercial-payment";tar -xf -)
ln -s "$ROOT/$D/node_modules" "$TEMP/$D/node_modules"
mkdir -p "$TEMP/$D/review-delivery-browser-native"
cp "$HERE/browser.cjs" "$HERE/native_browser.py" "$TEMP/$D/review-delivery-browser-native/"
(cd "$TEMP/$D"; patch -p0 < "$HERE/runner.patch";patch -p0 < "$HERE/signed-fixture.patch";cp increment-0227/actual-delivery.py increment-0227/delivery-browser-native.py;GS_REPO_ROOT="$ROOT" GS_MARKET_ROOT="$TEMP/gramsetu/marketplace" node review-0247/run.mjs)
