#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "${GS_REPO_ROOT:-$HERE/../../../..}" && pwd)"
: "${GS_CHROMIUM_EXECUTABLE:?Specify pinned Chromium headless shell executable}"
MODE="$(GS_REPO_ROOT="$ROOT" GS_E04_SOURCE_CHECK_ONLY=1 "$HERE/run-evaluator.sh" | tail -1)"
(cd "$ROOT"; sha256sum -c "$HERE/REGRESSION-PINS.sha256")
TEMP="$(mktemp -d)"
trap 'rm -rf "$TEMP"' EXIT
mkdir -p "$TEMP/gramsetu/marketplace/e2e"
for f in "$ROOT"/gramsetu/marketplace/*; do
  n="$(basename "$f")"
  if [ "$n" = e2e ]; then continue; fi
  case "$n" in rich-city-shell.js|rich-shell-binding-v8.mjs|village-city-browser-bridge-v8.mjs)
    if [ "$MODE" = "E04 source mode audited_baseline_overlay" ]; then cp "$f" "$TEMP/gramsetu/marketplace/$n"; else ln -s "$f" "$TEMP/gramsetu/marketplace/$n"; fi ;;
  *) ln -s "$f" "$TEMP/gramsetu/marketplace/$n";;
  esac
done
if [ "$MODE" = "E04 source mode audited_baseline_overlay" ]; then
  (cd "$TEMP"; patch -p1 < "$HERE/terminal-denial-source.patch"; grep -E 'gramsetu/marketplace/(rich-city-shell.js|rich-shell-binding-v8.mjs|village-city-browser-bridge-v8.mjs)$' "$HERE/SOURCE-PINS-CORRECTED.sha256" | sha256sum -c)
elif [ "$MODE" != "E04 source mode audited_corrected_canonical" ] && [ "$MODE" != "E04 source mode audited_current_staff_limit" ]; then
  echo 'Unrecognized audited source mode' >&2;exit 1
fi
ln -s "$ROOT/gramsetu/marketplace/e2e/node_modules" "$TEMP/gramsetu/marketplace/e2e/node_modules"
cp "$HERE/denial-reason.test.mjs" "$TEMP/gramsetu/marketplace/e2e/"
for f in village-city-delivery-v8.test.mjs village-city-refund-regression-v8.test.mjs collection-page-client-v8.test.mjs rich-city-shell-two-tab-restore.cjs rich-city-shell-bound-restore.cjs rich-city-seller-draft-v13-restore.cjs rich-city-guest-price-q34-restore.cjs; do cp "$ROOT/gramsetu/marketplace/e2e/$f" "$TEMP/gramsetu/marketplace/e2e/"; done
cd "$TEMP/gramsetu/marketplace/e2e"
export GRAMSETU_TEST_CHROMIUM_EXECUTABLE="$GS_CHROMIUM_EXECUTABLE"
for f in denial-reason.test.mjs village-city-delivery-v8.test.mjs village-city-refund-regression-v8.test.mjs collection-page-client-v8.test.mjs rich-city-shell-two-tab-restore.cjs rich-city-shell-bound-restore.cjs rich-city-seller-draft-v13-restore.cjs rich-city-guest-price-q34-restore.cjs; do node "$f"; done
