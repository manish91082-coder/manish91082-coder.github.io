#!/usr/bin/env bash
# Historical 904 runtime + exact trigger review harness; never current-build proof.
set -euo pipefail
: "${GITHUB_WORKSPACE:?}" "${GITHUB_ENV:?}" "${RUNNER_TEMP:?}" "${EXPECTED_SHA:?}"
root=$(git -C "$GITHUB_WORKSPACE" rev-parse --show-toplevel)
[[ $(git -C "$root" rev-parse HEAD) == "$EXPECTED_SHA" ]]
pin=904507184a9e7e62ed56741269e3828c036eaabf
git -C "$root" cat-file -e "$pin^{commit}" || git -C "$root" fetch --no-tags --depth=1 origin "$pin"
scratch=$(mktemp -d "$RUNNER_TEMP/gs-historical-904.XXXXXXXX")
hist=$scratch/source
prepared=0
trap 'if [[ "$prepared" != 1 ]]; then git -C "$root" worktree remove --force "$hist" 2>/dev/null || true; fi' EXIT
git -C "$root" worktree add --detach "$hist" "$pin"
[[ $(git -C "$hist" rev-parse HEAD) == "$pin" ]]
actor=scripts/gramsetu-commercial-payment/actor-runtime-review
[[ -z $(comm -23 <(git -C "$root" ls-tree -r --name-only "$pin" -- "$actor" | LC_ALL=C sort) <(git -C "$root" ls-tree -r --name-only "$EXPECTED_SHA" -- "$actor" | LC_ALL=C sort)) ]]
# Only exact committed trigger review harness overlay. Never overlay historical
# marketplace, canonical production SQL, non-review runtime or packager bytes.
git -C "$root" archive "$EXPECTED_SHA" "$actor" | tar -x -C "$hist"
if [[ -d "$root/$actor/node_modules" ]]; then
  ln -s "$root/$actor/node_modules" "$hist/$actor/node_modules"
fi
if [[ -d "$root/gramsetu/marketplace/e2e/node_modules" ]]; then
  ln -s "$root/gramsetu/marketplace/e2e/node_modules" "$hist/gramsetu/marketplace/e2e/node_modules"
fi
[[ -z $(git -C "$hist" diff --name-only -- gramsetu/marketplace scripts/package_gramsetu_rich_city_closed_v2.py scripts/rich-city-closed-source-allowlist.json scripts/gramsetu-commercial-payment ':(exclude)scripts/gramsetu-commercial-payment/actor-runtime-review/**') ]]
(cd "$hist"; sha256sum -c - <<'PINS'
a5ed911af43a6e0f7b73daf5b15cc06cfb072ce0c0216b3fa945aa7494c2d64e  gramsetu/marketplace/rich-city-build.js
31618e89dc068eb0095253495fe5b907d0ddef20598880d025d787b217753699  gramsetu/marketplace/rich-city-shell.js
12c53f0501274f27c5f0b2bc338fd347f1eabe525365e86963fb7c88f0de5017  gramsetu/marketplace/city-commercial-catalogue.js
7f9812c9ff3d4d1cd8ddc2ed160a248ab8caf3e414d3682a9c37819b1c00f236  scripts/package_gramsetu_rich_city_closed_v2.py
81a3de02d46cfed9482b2f967c039f2ae9abf0cbc725431ba30cf5373126e9a1  scripts/rich-city-closed-source-allowlist.json
PINS
)
printf '%s\n' "Historical runtime 904 $pin with trigger $EXPECTED_SHA reviewed harness; NOT trigger-runtime acceptance"
printf '%s\n' "GS_HIST904_ROOT=$hist" "GS_HIST904_ACTOR=$hist/$actor" >> "$GITHUB_ENV"
prepared=1
