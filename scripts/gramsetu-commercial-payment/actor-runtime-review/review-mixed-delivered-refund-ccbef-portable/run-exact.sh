#!/usr/bin/env bash
set -euo pipefail
p=$(cd "$(dirname "$0")" && pwd)
: "${GS_MIXED_REPO:?local Git repo containing exact pinned commit}"
: "${GS_MIXED_WORKSPACE:?private scratch directory}"
: "${GS_REVIEW_PGLITE_MODULES:?pinned actor-review node_modules}"
r=$(realpath "$GS_MIXED_REPO"); w=$(realpath "$GS_MIXED_WORKSPACE"); sha=ccbef46f28315c0eec73a9c640e77781ff9c5298
[ "$(git -C "$r" rev-parse "$sha^{commit}")" = "$sha" ]; [ "$(git -C "$r" rev-parse "$sha^{tree}")" = c8a99ee97d3db2e303617ac9e3159fe5d3f9f3bb ]
[ -d "$GS_REVIEW_PGLITE_MODULES" ]; (cd "$p"; sha256sum -c SHA256SUMS)
d=$(mktemp -d "$w/gs-mixed-delivered-refund.XXXXXXXX"); mkdir "$d/source" "$d/tmp"; export TMPDIR="$d/tmp" PYTHONDONTWRITEBYTECODE=1
mkdir "$d/packager"
for name in package_gramsetu_rich_city_closed_v5_8.py rich-city-closed-source-allowlist-v5-8.json; do git -C "$r" show "$sha:scripts/$name" > "$d/packager/$name"; done
python3 "$d/packager/package_gramsetu_rich_city_closed_v5_8.py" --repo "$r" --sha "$sha" --out "$d/review.zip"
echo "52e4f31ff26a4d84c00378307ee0266de28376d8b2216eabccbee9535fc47ae1  $d/review.zip" | sha256sum -c
unzip -p "$d/review.zip" gramsetu/marketplace/review-manifest.json | cmp "$p/closed-review-manifest.json" -
git -C "$r" archive "$sha" gramsetu/marketplace scripts/gramsetu-commercial-payment | tar -x -C "$d/source"
a="$d/source/scripts/gramsetu-commercial-payment/actor-runtime-review"; w="$a/review-mixed-delivered-refund"; mkdir "$w"
cp "$p/"{mixed-payment-allocation-test.sql,mixed-atomic-test.sql,home-seller-decline-test.sql,home-seller-decline-guard-test.sql,home-seller-decline-original-guard.sql,native-review.py,verify-native.mjs,native_delivery.py} "$w/"
cp "$p/native-decline.py" "$w/native_decline.py"; cp "$p/native-payment.py" "$w/native_payment.py"
ln -s "$(realpath "$GS_REVIEW_PGLITE_MODULES")" "$a/node_modules"
(cd "$a"; node review-mixed-delivered-refund/verify-native.mjs)
