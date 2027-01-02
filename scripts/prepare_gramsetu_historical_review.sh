#!/usr/bin/env bash
# CI-owned historical source mirror, not trigger-SHA runtime evidence.
set -euo pipefail
: "${GITHUB_WORKSPACE:?}" "${GITHUB_ENV:?}" "${RUNNER_TEMP:?}" "${EXPECTED_SHA:?}"
root=$(git -C "$GITHUB_WORKSPACE" rev-parse --show-toplevel)
[[ $(git -C "$root" rev-parse HEAD) == "$EXPECTED_SHA" ]]
pin=08f654279c6596e310c7023c5c4270fb4725dad9
for ref in "$pin" 7d4c54cdac6c33dd170757090ecf6e8be85d4a65 9a8b83769c7b2040bcc2af29f41da68c66013416; do
  git -C "$root" cat-file -e "$ref^{commit}" || git -C "$root" fetch --no-tags --depth=1 origin "$ref"
done
scratch=$(mktemp -d "$RUNNER_TEMP/gs-historical-ui.XXXXXXXX")
hist=$scratch/source
# Clean up our owned temporary source on any preparation failure.
prepared=0
trap 'if [[ "$prepared" != 1 ]]; then git -C "$root" worktree remove --force "$hist" 2>/dev/null || true; fi' EXIT
# The Git worktree contains complete exact prior UI and DB, not today's variants.
git -C "$root" worktree add --detach "$hist" "$pin"
[[ $(git -C "$hist" rev-parse HEAD) == "$pin" ]]
actor=scripts/gramsetu-commercial-payment/actor-runtime-review
# Fail closed if the historical tree would leave a stale deleted harness path.
[[ -z $(comm -23 <(git -C "$root" ls-tree -r --name-only "$pin" -- "$actor" | LC_ALL=C sort) <(git -C "$root" ls-tree -r --name-only "$EXPECTED_SHA" -- "$actor" | LC_ALL=C sort)) ]]
# Only frozen trigger review harness bytes; no marketplace or production SQL tree.
git -C "$root" archive "$EXPECTED_SHA" "$actor" | tar -x -C "$hist"
ln -s "$root/$actor/node_modules" "$hist/$actor/node_modules"
if [[ -d "$root/gramsetu/marketplace/e2e/node_modules" ]]; then
  ln -s "$root/gramsetu/marketplace/e2e/node_modules" "$hist/gramsetu/marketplace/e2e/node_modules"
fi
[[ -z $(git -C "$hist" diff --name-only -- gramsetu/marketplace) ]]
(cd "$hist"; sha256sum -c - <<'PINS'
9809b279307d8aa4b76ca3573a666ea9787107785b9691b7ea80f183a800d323  gramsetu/marketplace/city-commercial-aftercare.js
027113a5e4b5585a099512a8b67c4d852182dfa2a9717d66512d0e96f5c95c32  gramsetu/marketplace/city-commercial-operations.js
b61bd576fd01f85012f85eb6994a961a8a29ff2925743b82eff31e4e7b504d25  gramsetu/marketplace/city-commercial-support.js
f4e584f595feb53f02b0b5b0ff8c01c793d83dadd657e65be42429410d2fd445  gramsetu/marketplace/rich-city-build.js
9b11ac35ba60c5a15b78a312163cc33d057eedae5add6e6cc531b1b432bb153d  gramsetu/marketplace/rich-city-shell.js
64de7bbdb4add59797fe3c58098b6f5ad7ba5ff9cd79e05673128f5035ae22f3  gramsetu/marketplace/rich-shell-binding-v8.mjs
PINS
)
printf '%s\n' "Historical UI source $pin + exact trigger $EXPECTED_SHA frozen review harness; NOT current runtime proof"
printf '%s\n' "GS_HIST_ROOT=$hist" "GS_HIST_ACTOR=$hist/$actor" >> "$GITHUB_ENV"
prepared=1
