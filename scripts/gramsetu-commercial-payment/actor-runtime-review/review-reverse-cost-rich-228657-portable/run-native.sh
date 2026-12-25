#!/usr/bin/env bash
set -euo pipefail
p=$(cd "$(dirname "$0")" && pwd)
: "${GS_REVERSE_REPO:?git repo containing exact historical source}"
: "${GS_REVERSE_WORKSPACE:?private writable scratch}"
: "${GS_REVIEW_PGLITE_MODULES:?exact pinned PGlite module directory}"
r=$(realpath "$GS_REVERSE_REPO");w=$(realpath "$GS_REVERSE_WORKSPACE");sha=b7731b8591033ca3e15242943635e056bdaa7e41
[ "$(git -C "$r" rev-parse "$sha^{commit}")" = "$sha" ]
[ "$(git -C "$r" rev-parse "$sha^{tree}")" = 9e66998d8d2e0ba6206289bbeef66decf9eaade2 ]
(cd "$p";sha256sum -c SHA256SUMS)
d=$(mktemp -d "$w/gs-reverse-native.XXXXXXXX");mkdir -p "$d/source" "$d/tmp"
export TMPDIR="$d/tmp" PYTHONDONTWRITEBYTECODE=1
git -C "$r" archive "$sha" gramsetu/marketplace scripts/gramsetu-commercial-payment |tar -x -C "$d/source"
a="$d/source/scripts/gramsetu-commercial-payment/actor-runtime-review";n="$a/review-q98-q101-role-projection";mkdir "$n"
cp "$p/"{cost-test.py,drive-current.py,native-current-hook.py,reverse-cost-projection.sql,reverse-cost-review-down.sql,reverse-cost-review.sql,verify.mjs,projection_test.py,native-bridge.py,native-bridge.mjs,reverse-cost-http.mjs,rich-reverse-cost-read.mjs} "$n/"
ln -s "$(realpath "$GS_REVIEW_PGLITE_MODULES")" "$a/node_modules"
(cd "$n";node verify.mjs)
