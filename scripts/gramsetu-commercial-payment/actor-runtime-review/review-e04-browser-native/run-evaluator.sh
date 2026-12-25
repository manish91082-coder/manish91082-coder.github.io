#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "${GS_REPO_ROOT:-$HERE/../../../..}" && pwd)"
D=scripts/gramsetu-commercial-payment/actor-runtime-review
: "${GS_CHROMIUM_EXECUTABLE:?Specify pinned Chromium headless shell executable}"
if (cd "$ROOT"; sha256sum -c "$HERE/SOURCE-PINS.sha256" >/dev/null 2>&1); then
  MODE=audited_baseline_overlay
  (cd "$ROOT"; sha256sum -c "$HERE/SOURCE-PINS.sha256")
elif (cd "$ROOT"; sha256sum -c "$HERE/SOURCE-PINS-CORRECTED.sha256" >/dev/null 2>&1); then
  MODE=audited_corrected_canonical
  (cd "$ROOT"; sha256sum -c "$HERE/SOURCE-PINS-CORRECTED.sha256")
elif (cd "$ROOT"; sha256sum -c "$HERE/SOURCE-PINS-CURRENT.sha256" >/dev/null 2>&1); then
  MODE=audited_current_staff_limit
  (cd "$ROOT"; sha256sum -c "$HERE/SOURCE-PINS-CURRENT.sha256")
else
  echo 'E04 exact source pins mismatch: no audited baseline, corrected, or current staff-limit source' >&2
  exit 1
fi
echo "E04 source mode $MODE"
if [ "${GS_E04_SOURCE_CHECK_ONLY:-}" = 1 ]; then exit 0; fi
TEMP="$(mktemp -d)"
trap 'rm -rf "$TEMP"' EXIT
mkdir -p "$TEMP/scripts/gramsetu-commercial-payment" "$TEMP/gramsetu/marketplace"
ln -s "$ROOT/gramsetu/marketplace/db" "$TEMP/gramsetu/marketplace/db"
(cd "$ROOT/scripts/gramsetu-commercial-payment"; tar -cf - --exclude=node_modules --exclude=__pycache__ actor-runtime-review) | (cd "$TEMP/scripts/gramsetu-commercial-payment"; tar -xf -)
ln -s "$ROOT/$D/node_modules" "$TEMP/$D/node_modules"
mkdir -p "$TEMP/$D/review-e04-browser-native"
cp "$HERE/browser.cjs" "$HERE/native_browser.py" "$TEMP/$D/review-e04-browser-native/"
if [ "$MODE" = audited_baseline_overlay ]; then
  # Only the three existing source files are copied and patched in the temporary
  # workspace; never patch the canonical clone or broaden the admitted manifest.
  mkdir -p "$TEMP/$D/review-e04-browser-native/overlay"
  for f in rich-city-shell.js rich-shell-binding-v8.mjs village-city-browser-bridge-v8.mjs; do cp "$ROOT/gramsetu/marketplace/$f" "$TEMP/gramsetu/marketplace/$f"; done
  (cd "$TEMP"; patch -p1 < "$HERE/terminal-denial-source.patch"; grep -E 'gramsetu/marketplace/(rich-city-shell.js|rich-shell-binding-v8.mjs|village-city-browser-bridge-v8.mjs)$' "$HERE/SOURCE-PINS-CORRECTED.sha256" | sha256sum -c)
  for f in rich-city-shell.js rich-shell-binding-v8.mjs village-city-browser-bridge-v8.mjs; do cp "$TEMP/gramsetu/marketplace/$f" "$TEMP/$D/review-e04-browser-native/overlay/$f"; done
fi
(cd "$TEMP/$D"; patch -p0 < "$HERE/runner.patch"; patch -p0 < "$HERE/signed-fixture.patch"; cp increment-0228/test-dashboard-0228.py increment-0228/e04-browser-native.py; GS_REPO_ROOT="$ROOT" node review-0247/run.mjs)
