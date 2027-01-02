#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
: "${GS_REPO_ROOT:?Exact cc394214 Git checkout required}" "${GS_PGLITE_NODE_MODULES:?Existing locked PGlite dependency required}" 
ROOT="$(cd "$GS_REPO_ROOT" && pwd)"
[ "$(git -C "$ROOT" rev-parse HEAD)" = cc3942140b6db5a7e3d21ecbd44c70d0f001161e ]
(cd "$ROOT"; sha256sum -c "$HERE/SOURCE-PINS.sha256")
T=$(mktemp -d);trap 'rm -rf "$T"' EXIT
git -C "$ROOT" archive HEAD scripts/gramsetu-commercial-payment gramsetu/marketplace/db | tar -xf - -C "$T"
A="$T/scripts/gramsetu-commercial-payment/actor-runtime-review"
ln -s "$GS_PGLITE_NODE_MODULES" "$A/node_modules"
cp "$HERE/patch/"{bridge.py,commission.mjs,refund_chain.py,signed_profile.py} "$A/increment-0226/"
cp "$HERE/patch/"{e14-run.mjs,e14-logical-replay.mjs} "$A/review-0247/"
export GS_REPO_ROOT="$T"
node "$A/review-0247/e14-run.mjs"
GS_E14_EXERCISE=0 node "$A/review-0247/e14-logical-replay.mjs" | tee "$T/baseline.log"
GS_E14_EXERCISE=1 node "$A/review-0247/e14-logical-replay.mjs" | tee "$T/exercise.log"
[ "$(grep '^E14_LOGICAL_BASELINE_SHA256 ' "$T/baseline.log")" = "$(grep '^E14_LOGICAL_BASELINE_SHA256 ' "$T/exercise.log")" ]
grep -q 'PASS post-incident rollback identical reviewed metadata and all scoped table counts' "$T/exercise.log"
echo 'PASS independent logical baseline replay equality and post-incident rollback, no physical backup claim'
