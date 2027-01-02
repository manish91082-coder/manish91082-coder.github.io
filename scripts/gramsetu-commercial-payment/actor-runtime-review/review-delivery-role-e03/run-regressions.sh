#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "${GS_REPO_ROOT:-$HERE/../../../..}" && pwd)"
: "${GS_CHROMIUM_EXECUTABLE:?Specify pinned Chromium headless shell executable}"
MODE="$(GS_REPO_ROOT="$ROOT" GS_DELIVERY_SOURCE_CHECK_ONLY=1 "$HERE/run-evaluator.sh" | tail -1)"
(cd "$ROOT";sha256sum -c "$HERE/REGRESSION-PINS.sha256")
TEMP="$(mktemp -d)";trap 'rm -rf "$TEMP"' EXIT
mkdir -p "$TEMP/gramsetu/marketplace/e2e"
for f in "$ROOT"/gramsetu/marketplace/*; do n="$(basename "$f")";[ "$n" = e2e ]&&continue
case "$n" in rich-city-shell.js|city-commercial-enrollment-review.js)if [ "$MODE" = "Delivery source mode audited_baseline_overlay" ];then cp "$f" "$TEMP/gramsetu/marketplace/$n";else ln -s "$f" "$TEMP/gramsetu/marketplace/$n";fi;;*)ln -s "$f" "$TEMP/gramsetu/marketplace/$n";;esac;done
if [ "$MODE" = "Delivery source mode audited_baseline_overlay" ];then (cd "$TEMP";patch -p1 < "$HERE/staff-limit-source.patch";grep -E 'gramsetu/marketplace/(rich-city-shell.js|city-commercial-enrollment-review.js)$' "$HERE/SOURCE-PINS-CANDIDATE.sha256"|sha256sum -c)
elif [ "$MODE" != "Delivery source mode audited_staff_corrected_canonical" ];then exit 1;fi
ln -s "$ROOT/gramsetu/marketplace/e2e/node_modules" "$TEMP/gramsetu/marketplace/e2e/node_modules"
cp "$HERE/staff-limit.test.cjs" "$TEMP/gramsetu/marketplace/e2e/"
for f in rich-city-delivery-0227-restore.cjs rich-city-ops-ui-restore.cjs;do cp "$ROOT/gramsetu/marketplace/e2e/$f" "$TEMP/gramsetu/marketplace/e2e/";done
cd "$TEMP/gramsetu/marketplace/e2e"
export GRAMSETU_TEST_CHROMIUM_EXECUTABLE="$GS_CHROMIUM_EXECUTABLE"
for f in staff-limit.test.cjs rich-city-delivery-0227-restore.cjs rich-city-ops-ui-restore.cjs;do node "$f";done
