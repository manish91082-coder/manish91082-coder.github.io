#!/usr/bin/env bash
set -euo pipefail
p=$(cd "$(dirname "$0")" && pwd)
: "${GS_MIXED_REPO:?exact clean local Git checkout}"
: "${GS_MIXED_WORKSPACE:?private scratch directory}"
: "${GS_REVIEW_PGLITE_MODULES:?pinned actor-review node_modules}"
: "${GS_PLAYWRIGHT_MODULE:?pinned Playwright module directory}"
: "${GRAMSETU_TEST_CHROMIUM_EXECUTABLE:?pinned official Chromium executable}"
r=$(realpath "$GS_MIXED_REPO"); w=$(realpath "$GS_MIXED_WORKSPACE")
sha=b7731b8591033ca3e15242943635e056bdaa7e41
[ "$(git -C "$r" rev-parse HEAD)" = "$sha" ]; [ "$(git -C "$r" rev-parse 'HEAD^{tree}')" = 9e66998d8d2e0ba6206289bbeef66decf9eaade2 ]; [ -z "$(git -C "$r" status --porcelain --untracked-files=no)" ]
[ -x "$GRAMSETU_TEST_CHROMIUM_EXECUTABLE" ]; [ -d "$GS_REVIEW_PGLITE_MODULES" ]; [ -d "$GS_PLAYWRIGHT_MODULE" ]
(cd "$p"; sha256sum -c SHA256SUMS)
d=$(mktemp -d "$w/gs-mixed-review.XXXXXXXX"); mkdir "$d/source" "$d/tmp"
export TMPDIR="$d/tmp" PYTHONDONTWRITEBYTECODE=1 GS_MIXED_QUOTE_OUT="$d/synthetic-quote.json"
git -C "$r" archive "$sha" gramsetu/marketplace scripts/gramsetu-commercial-payment | tar -x -C "$d/source"
a="$d/source/scripts/gramsetu-commercial-payment/actor-runtime-review"
mkdir "$a/review-mixed-bag"
cp "$p/"{mixed-bag-review.sql,mixed-bag-review-down.sql,native-review.py,verify-native.mjs} "$a/review-mixed-bag/"
ln -s "$(realpath "$GS_REVIEW_PGLITE_MODULES")" "$a/node_modules"
(cd "$p"; node --test mixed-bag-contract.test.mjs)
(cd "$a"; node review-mixed-bag/verify-native.mjs)
# This canonical synthetic quote is short-lived; browser replay must immediately
# follow successful native fixture. Never edit quote timestamps to pass tests.
node "$p/rich-mixed-bag-review.test.cjs"
