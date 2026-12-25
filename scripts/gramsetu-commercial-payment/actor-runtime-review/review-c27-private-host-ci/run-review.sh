#!/usr/bin/env bash
# Reproduce exact immutable c27 protected synthetic protocol and separately hardened broker.
# No deployment or external account access; source SHA is not the trigger SHA.
set -euo pipefail
ROOT=$(git rev-parse --show-toplevel)
HERE=$(cd "$(dirname "$0")" && pwd)
PIN=c27ff918b2b34c17dae3c031d73fb3840ea9b86b
ACTOR=scripts/gramsetu-commercial-payment/actor-runtime-review
test "$(node -p 'process.versions.node.split(".")[0]')" = 24
(cd "$HERE/frozen-c27-host"; printf '%s  SHA256SUMS\n' 9fa3333bcbdbf30f7cff4022ddac38275e648d5b514f4b6d4816aabb1b852874 | sha256sum -c -; sha256sum -c SHA256SUMS)
(cd "$HERE/broker-hardened"; printf '%s  SHA256SUMS\n' 65070bc0e100c8b0adf4543814bb2bdd784ba724cef46b876670fd7cbe4efcfe | sha256sum -c -; sha256sum -c SHA256SUMS)
git -C "$ROOT" cat-file -e "$PIN^{commit}" || git -C "$ROOT" fetch --no-tags --depth=1 origin "$PIN"
test "$(git -C "$ROOT" rev-parse "$PIN^{tree}")" = 787c82ede4482ba29f2d2994c026c35c6a205aab
test "$(git -C "$ROOT" rev-parse "$PIN:gramsetu/marketplace")" = 631e30ae1f73a732d7e9e037a929b670995764ef
S=$(mktemp -d "${RUNNER_TEMP:-/tmp}/gs-current-c27-private.XXXXXXXX")
cleanup() {
  if [[ -e "$S/source/.git" ]]; then
    git -C "$ROOT" worktree remove --force "$S/source"
  fi
  rm -rf "$S"
}
trap cleanup EXIT
# Own clone only, never change the trigger checkout or historical package files.
git -C "$ROOT" worktree add --detach "$S/source" "$PIN"
test "$(git -C "$S/source" rev-parse HEAD)" = "$PIN"
python3 "$S/source/scripts/package_gramsetu_rich_city_closed_v4.py" --repo "$S/source" --sha "$PIN" --out "$S/review.zip"
printf '%s  %s\n' be6ed17bbcf0639eee76f3484a4e42bce04c55d4d6a1c4155d97156b78127085 "$S/review.zip" | sha256sum -c -
python3 -m zipfile -e "$S/review.zip" "$S/extract"
printf '%s  %s\n' 90b644181ea53ed3aaf084c8c96726bbc8aa7f3b4bcf327e7608ab45a18f1674 "$S/extract/gramsetu/marketplace/review-manifest.json" | sha256sum -c -
for dir in "$HERE/frozen-c27-host"/review-*c27*; do
  name=$(basename "$dir")
  test ! -e "$S/source/$ACTOR/$name"
  cp -a "$dir" "$S/source/$ACTOR/"
done
test "$(find "$HERE/frozen-c27-host" -mindepth 1 -maxdepth 1 -type d -name 'review-*c27*' | wc -l)" = 8
# Preserve frozen package in trigger; replace only the detached clone's temporary broker sibling.
rm -rf "$S/source/$ACTOR/review-first-party-broker-c27"
cp -a "$HERE/broker-hardened" "$S/source/$ACTOR/review-first-party-broker-c27"
export GS_SOURCE_ROOT="$S/source" GS_CLOSED_ROOT="$S/extract/gramsetu/marketplace" GS_CLOSED_ARCHIVE_FILE="$S/review.zip"
export npm_config_cache="$S/npm-cache"
# Independently check the staged entry copy, not just its incoming package hash.
node "$S/source/$ACTOR/review-protected-host-bootstrap-c27/stage-private-function.mjs" "$GS_SOURCE_ROOT" "$GS_CLOSED_ROOT" "$S/entry-check"
printf '%s  %s\n' 167c216a1d5db7d3c1b1b3da49a1b29b7fdf72cd03d6897a6224c8fa01a47b82 "$S/entry-check/functions/gramsetu-gateway.func/$ACTOR/review-protected-host-bootstrap-c27/server-entry.mjs" | sha256sum -c -
test ! -e "$S/entry-check/static"
rm -rf "$S/entry-check"
(cd "$S/source/$ACTOR/review-first-party-broker-c27"; node --test test.mjs)
(cd "$S/source/$ACTOR/review-protected-host-bootstrap-c27"; bash run-review.sh)
