#!/usr/bin/env bash
set -euo pipefail
p=$(cd "$(dirname "$0")" && pwd)
: "${GS_MIXED_REPO:?exact clean local Git checkout}"
: "${GS_MIXED_WORKSPACE:?private scratch directory}"
: "${GS_REVIEW_PGLITE_MODULES:?pinned actor-review node_modules}"
r=$(realpath "$GS_MIXED_REPO"); w=$(realpath "$GS_MIXED_WORKSPACE"); sha=ccbef46f28315c0eec73a9c640e77781ff9c5298
[ "$(git -C "$r" rev-parse HEAD)" = "$sha" ]; [ "$(git -C "$r" rev-parse 'HEAD^{tree}')" = c8a99ee97d3db2e303617ac9e3159fe5d3f9f3bb ]; [ -z "$(git -C "$r" status --porcelain --untracked-files=no)" ]
[ -d "$GS_REVIEW_PGLITE_MODULES" ]; (cd "$p"; sha256sum -c SHA256SUMS)
d=$(mktemp -d "$w/gs-mixed-payments.XXXXXXXX"); mkdir "$d/source" "$d/tmp"; export TMPDIR="$d/tmp" PYTHONDONTWRITEBYTECODE=1
python3 "$r/scripts/package_gramsetu_rich_city_closed_v5_8.py" --repo "$r" --sha "$sha" --out "$d/review.zip"
echo "52e4f31ff26a4d84c00378307ee0266de28376d8b2216eabccbee9535fc47ae1  $d/review.zip" | sha256sum -c
unzip -p "$d/review.zip" gramsetu/marketplace/review-manifest.json | cmp "$p/closed-review-manifest.json" -
git -C "$r" archive "$sha" gramsetu/marketplace scripts/gramsetu-commercial-payment | tar -x -C "$d/source"
a="$d/source/scripts/gramsetu-commercial-payment/actor-runtime-review"; w="$a/review-mixed-payment-group"; mkdir "$w"
cp "$p/"{mixed-payment-allocation-test.sql,mixed-atomic-test.sql,home-seller-decline-test.sql,home-seller-decline-guard-test.sql,home-seller-decline-original-guard.sql,native-review.py,verify-native.mjs} "$w/"
cp "$p/native-decline.py" "$w/native_decline.py"; cp "$p/native-payment.py" "$w/native_payment.py"
ln -s "$(realpath "$GS_REVIEW_PGLITE_MODULES")" "$a/node_modules"
(cd "$a"; node review-mixed-payment-group/verify-native.mjs)
