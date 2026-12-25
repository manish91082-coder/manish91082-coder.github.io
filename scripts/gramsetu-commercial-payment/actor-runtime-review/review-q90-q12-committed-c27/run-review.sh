#!/usr/bin/env bash
# Exact c27 targeted immutable local synthetic Q90 -> committed Q12 support/photo.
# No hosted access, genuine provider, production dataset or broad role activation.
set -euo pipefail
ROOT=$(git rev-parse --show-toplevel)
HERE=$(cd "$(dirname "$0")" && pwd)
P="$HERE/frozen-bridge"
A=scripts/gramsetu-commercial-payment/actor-runtime-review
PIN=c27ff918b2b34c17dae3c031d73fb3840ea9b86b
: "${GS_TEST_CHROMIUM:?matching explicitly pinned Chromium required}"
test -x "$GS_TEST_CHROMIUM"
test -d "$ROOT/$A/node_modules"
(cd "$P"; printf '%s  SHA256SUMS\n' d7e479c308133676bc5c6470a1955667955c85accb2bd521f06d96be5161326d | sha256sum -c -; sha256sum -c SHA256SUMS)
git -C "$ROOT" cat-file -e "$PIN^{commit}" || git -C "$ROOT" fetch --no-tags --depth=1 origin "$PIN"
test "$(git -C "$ROOT" rev-parse "$PIN^{tree}")" = 787c82ede4482ba29f2d2994c026c35c6a205aab
S=$(mktemp -d "${RUNNER_TEMP:-/tmp}/gs-c27-q90-photo.XXXXXXXX")
cleanup() {
  if [[ -e "$S/source/.git" ]]; then
    git -C "$ROOT" worktree remove --force "$S/source"
  fi
  rm -rf "$S"
}
trap cleanup EXIT
git -C "$ROOT" worktree add --detach "$S/source" "$PIN"
test "$(git -C "$S/source" rev-parse HEAD)" = "$PIN"
B="$ROOT/$A/review-cc394-ci-bundle/OVERLAY.sha256"
printf '%s  %s\n' 9a4c9b2f5734bb339cd1aa6ce06fac8cd178c07006157c75b90b0e2b0f81d2be "$B" | sha256sum -c -
# c27 already contains the full historical reviewed overlay, do not overwrite it.
(cd "$S/source"; sha256sum -c "$B")
base="$S/source/$A"
ln -s "$ROOT/$A/node_modules" "$base/node_modules"
old="$base/review-current-native-enrollment-cc394-q90-v2"
(cd "$old"; sha256sum -c SHA256SUMS; sha256sum -c SOURCE-PINS.txt)
target="$base/review-targeted-q90-photo-c27"
mkdir "$target"
cp -a "$old/." "$target/"
cp -a "$P/native/." "$target/"
cp -a "$P/host" "$S/host"
python3 "$S/source/scripts/package_gramsetu_rich_city_closed_v4.py" --repo "$S/source" --sha "$PIN" --out "$S/review.zip"
printf '%s  %s\n' be6ed17bbcf0639eee76f3484a4e42bce04c55d4d6a1c4155d97156b78127085 "$S/review.zip" | sha256sum -c -
python3 -m zipfile -e "$S/review.zip" "$S/extract"
printf '%s  %s\n' 90b644181ea53ed3aaf084c8c96726bbc8aa7f3b4bcf327e7608ab45a18f1674 "$S/extract/gramsetu/marketplace/review-manifest.json" | sha256sum -c -
export GS_SOURCE_ROOT="$S/source" GS_CLOSED_ROOT="$S/extract/gramsetu/marketplace" GS_CLOSED_ARCHIVE_FILE="$S/review.zip"
export GS_TEXT_REVIEW_ROOT="$S/host/host-binder" GS_CURRENT_HOST_SCRIPT="$S/host/browser-support-host.mjs" GS_CURRENT_BROWSER_DRIVER="$S/host/browser-dom-driver.py"
export GS_CORE_REVIEW_ROOT="$base/review-0256-hardened" GS_PICKUP_REVIEW_ROOT="$base/review-0257-v8" GS_AFTERCARE_REVIEW_ROOT="$base/review-fulfilment-aftercare-http" GS_SUPPORT_REVIEW_ROOT="$base/review-support-http"
export PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
unset GS_PICKUP_PINS_ONLY GS_CURRENT_SOURCE_ONLY
cd "$base"
node "$target/verify.mjs"
