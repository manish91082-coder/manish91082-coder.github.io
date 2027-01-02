#!/usr/bin/env bash
set -euo pipefail
p=$(cd "$(dirname "$0")" && pwd)
: "${GS_POS_REPO:?local Git repository containing exact source}"
: "${GS_POS_WORKSPACE:?private scratch}"
: "${GS_REVIEW_PGLITE_MODULES:?pinned actor-review PGlite module directory}"
r=$(realpath "$GS_POS_REPO");w=$(realpath "$GS_POS_WORKSPACE");sha=72975fa90604c6e550518d8f64f4971e88adb976
[ "$(git -C "$r" rev-parse "$sha^{commit}")" = "$sha" ];[ "$(git -C "$r" rev-parse "$sha^{tree}")" = caf459d7ce14472e4fabc8337dc3ca220e65d72e ]
(cd "$p";sha256sum -c SHA256SUMS)
d=$(mktemp -d "$w/gs-pos-joined-72975.XXXXXXXX");mkdir "$d/source" "$d/tmp" "$d/packager";export TMPDIR="$d/tmp" PYTHONDONTWRITEBYTECODE=1
for n in package_gramsetu_rich_city_closed_v5_9.py rich-city-closed-source-allowlist-v5-9.json;do git -C "$r" show "$sha:scripts/$n" > "$d/packager/$n";done
python "$d/packager/package_gramsetu_rich_city_closed_v5_9.py" --repo "$r" --sha "$sha" --out "$d/closed.zip"
echo "03f4b68e25f1123a061949b4ebf72acdfe92c4485059fa225192f58360e26fb7  $d/closed.zip"|sha256sum -c
unzip -p "$d/closed.zip" gramsetu/marketplace/review-manifest.json|cmp "$p/closed-manifest.json" -
unzip -q "$d/closed.zip" -d "$d/closed"
git -C "$r" archive "$sha" gramsetu/marketplace scripts/gramsetu-commercial-payment|tar -x -C "$d/source"
a="$d/source/scripts/gramsetu-commercial-payment/actor-runtime-review";n="$a/review-pos-packet-72975";mkdir "$n";cp "$p/"{pos-reviewed-native.sql,native-pos.py,verify-native.mjs,pos-reviewed-http.mjs,pos-fence.mjs,native-driver.mjs} "$n/"
ln -s "$(realpath "$GS_REVIEW_PGLITE_MODULES")" "$a/node_modules"
(cd "$a";node review-pos-packet-72975/verify-native.mjs)
