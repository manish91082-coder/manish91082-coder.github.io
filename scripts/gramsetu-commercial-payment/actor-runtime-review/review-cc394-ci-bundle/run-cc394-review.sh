#!/usr/bin/env bash
# Exact immutable historical cc394 browser/native replay; trigger equivalence is static only.
set -euo pipefail
: "${GITHUB_WORKSPACE:?}" "${RUNNER_TEMP:?}" "${EXPECTED_SHA:?}" "${GS_TEST_CHROMIUM:?}"
root=$(git -C "$GITHUB_WORKSPACE" rev-parse --show-toplevel)
pin=cc3942140b6db5a7e3d21ecbd44c70d0f001161e
actor=scripts/gramsetu-commercial-payment/actor-runtime-review
bundle="$root/$actor/review-cc394-ci-bundle"
[[ $(git -C "$root" rev-parse HEAD) == "$EXPECTED_SHA" ]]
bash "$root/scripts/verify_gramsetu_reviewed_v4_source.sh" "$root" "$EXPECTED_SHA"
printf '%s  %s\n' '9a4c9b2f5734bb339cd1aa6ce06fac8cd178c07006157c75b90b0e2b0f81d2be' "$bundle/OVERLAY.sha256" | sha256sum -c -
(cd "$root"; sha256sum -c "$bundle/OVERLAY.sha256")
git -C "$root" cat-file -e "$pin^{commit}" || git -C "$root" fetch --no-tags --depth=1 origin "$pin"
[[ $(git -C "$root" rev-parse "$pin^{tree}") == a11a9f05c1b642dd988efa581f867d877c308500 ]]
[[ $(git -C "$root" rev-parse "$pin:gramsetu/marketplace") == 631e30ae1f73a732d7e9e037a929b670995764ef ]]
scratch=$(mktemp -d "$RUNNER_TEMP/gs-historical-cc394.XXXXXXXX")
hist="$scratch/source"
trap 'git -C "$root" worktree remove --force "$hist" 2>/dev/null || true; rm -rf "$scratch"' EXIT
git -C "$root" worktree add --detach "$hist" "$pin"
[[ $(git -C "$hist" rev-parse HEAD) == "$pin" ]]
bash "$root/scripts/verify_gramsetu_reviewed_v4_source.sh" "$hist" "$pin"
# Copy only the exact listed committed review files (no historical source overlay).
while read -r digest member; do
  [[ "$member" == ./"$actor"/review-* && "$member" != *'..'* ]]
  p="${member#./}"; [[ ! -e "$hist/$p" ]]
  mkdir -p "$(dirname "$hist/$p")"
  git -C "$root" show "$EXPECTED_SHA:$p" > "$hist/$p"
  printf '%s  %s\n' "$digest" "$hist/$p" | sha256sum -c -
done < "$bundle/OVERLAY.sha256"
[[ -d "$root/$actor/node_modules" ]]
ln -s "$root/$actor/node_modules" "$hist/$actor/node_modules"
export GS_SOURCE_ROOT="$hist"
base="$hist/$actor"
native=review-current-native-enrollment-cc394-q90-v2
host=review-rich-dispatcher-current-cc394-q90-v2
cd "$base"
for package in review-0258-city-slot-replace-v2 review-0258-slot-replace-signed-ui-v2 review-0258-slot-rich-integration "$native" "$host"; do
  (cd "$package" && sha256sum -c SHA256SUMS)
done
(cd "$native"; sha256sum -c SOURCE-PINS.txt)
python3 "$hist/scripts/package_gramsetu_rich_city_closed_v4.py" --repo "$hist" --sha "$pin" --out "$scratch/review.zip"
printf '%s  %s\n' '1a6e2ea1ecb1d6487f71f52a69d4f81b1cc9336775f99b233b41dda31ca158fc' "$scratch/review.zip" | sha256sum -c -
python3 -m zipfile -e "$scratch/review.zip" "$scratch/extract"
export GS_CLOSED_ARCHIVE_FILE="$scratch/review.zip"
export GS_CLOSED_ROOT="$scratch/extract/gramsetu/marketplace"
printf '%s  %s\n' '49265edc846193b68ac1376968e52c21f51910d42362baefab986a01b3b145c5' "$GS_CLOSED_ROOT/review-manifest.json" | sha256sum -c -
export GS_CURRENT_HOST_SCRIPT="$base/$host/browser-support-host.mjs"
export GS_CURRENT_BROWSER_DRIVER="$base/$host/browser-dom-driver.py"
export GS_TEXT_REVIEW_ROOT="$base/$host/host-binder"
export GS_CORE_REVIEW_ROOT="$base/review-0256-hardened"
export GS_PICKUP_REVIEW_ROOT="$base/review-0257-v8"
export GS_AFTERCARE_REVIEW_ROOT="$base/review-fulfilment-aftercare-http"
export GS_SUPPORT_REVIEW_ROOT="$base/review-support-http"
test -x "$GS_TEST_CHROMIUM"
unset GS_PICKUP_PINS_ONLY GS_CURRENT_SOURCE_ONLY
export PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
node --test review-0258-slot-rich-integration/slot-replacement-http.test.mjs
node "$native/verify.mjs"
printf '%s\n' "PASS exact historical cc394 synthetic proof; trigger $EXPECTED_SHA is statically equivalent only, not independent runtime claim."
