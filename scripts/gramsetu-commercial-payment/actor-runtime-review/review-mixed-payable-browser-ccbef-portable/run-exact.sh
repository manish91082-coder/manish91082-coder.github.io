#!/usr/bin/env bash
set -euo pipefail
p=$(cd "$(dirname "$0")" && pwd)
: "${GS_MIXED_REPO:?exact clean local Git checkout}"
: "${GS_MIXED_WORKSPACE:?private scratch directory}"
: "${GS_REVIEW_PGLITE_MODULES:?pinned actor-review node_modules}"
: "${GS_REVIEW_PLAYWRIGHT_MODULES:?pinned Playwright e2e node_modules}"
: "${GRAMSETU_TEST_CHROMIUM_EXECUTABLE:?pinned official Chromium}"
r=$(realpath "$GS_MIXED_REPO"); w=$(realpath "$GS_MIXED_WORKSPACE")
sha=ccbef46f28315c0eec73a9c640e77781ff9c5298
[ "$(git -C "$r" rev-parse HEAD)" = "$sha" ]; [ "$(git -C "$r" rev-parse 'HEAD^{tree}')" = c8a99ee97d3db2e303617ac9e3159fe5d3f9f3bb ]; [ -z "$(git -C "$r" status --porcelain --untracked-files=no)" ]
[ -d "$GS_REVIEW_PGLITE_MODULES" ]; [ -d "$GS_REVIEW_PLAYWRIGHT_MODULES" ]; [ -x "$GRAMSETU_TEST_CHROMIUM_EXECUTABLE" ]
(cd "$p"; sha256sum -c SHA256SUMS)
d=$(mktemp -d "$w/gs-mixed-payable.XXXXXXXX"); mkdir "$d/source" "$d/closed" "$d/tmp" "$d/tls"; chmod 700 "$d/tls"; export TMPDIR="$d/tmp" PYTHONDONTWRITEBYTECODE=1
trap 'rm -rf -- "$d/tls"' EXIT
python3 "$r/scripts/package_gramsetu_rich_city_closed_v5_8.py" --repo "$r" --sha "$sha" --out "$d/review.zip"
echo "52e4f31ff26a4d84c00378307ee0266de28376d8b2216eabccbee9535fc47ae1  $d/review.zip" | sha256sum -c
unzip -p "$d/review.zip" gramsetu/marketplace/review-manifest.json | cmp "$p/closed-review-manifest.json" -
unzip -q "$d/review.zip" -d "$d/closed"
git -C "$r" archive "$sha" gramsetu/marketplace scripts/gramsetu-commercial-payment | tar -x -C "$d/source"
a="$d/source/scripts/gramsetu-commercial-payment/actor-runtime-review"; w="$a/review-mixed-payable-browser"; mkdir "$w"
cp "$p/"{mixed-payment-allocation-test.sql,mixed-atomic-test.sql,home-seller-decline-test.sql,home-seller-decline-guard-test.sql,home-seller-decline-original-guard.sql,native-review.py,verify-native.mjs,browser-driver.mjs,mixed-payable-http.mjs,rich-city-shell.review.js,rich-city-build.review.js,rich-mixed-bag-review.mjs,rich-mixed-atomic-test.mjs,rich-mixed-payable-test.mjs,OVERLAY-PINS.json} "$w/"
cp "$p/native-decline.py" "$w/native_decline.py"; cp "$p/native-payment.py" "$w/native_payment.py"
ln -s "$(realpath "$GS_REVIEW_PGLITE_MODULES")" "$a/node_modules"
ln -s "$(realpath "$GS_REVIEW_PLAYWRIGHT_MODULES")" "$d/source/gramsetu/marketplace/e2e/node_modules"
openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 1 -subj '/CN=gs-mixed-payable.invalid' -addext 'subjectAltName=DNS:gs-mixed-payable.invalid' -keyout "$d/tls/key.pem" -out "$d/tls/cert.pem" >/dev/null 2>&1
chmod 600 "$d/tls/key.pem"
openssl x509 -in "$d/tls/cert.pem" -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | openssl base64 -A > "$d/tls/spki.txt"
export GS_LOCAL_TLS_KEY="$d/tls/key.pem" GS_LOCAL_TLS_CERT="$d/tls/cert.pem" GS_LOCAL_TLS_SPKI="$d/tls/spki.txt" GS_SOURCE_ROOT="$d/source" GS_CLOSED_ROOT="$d/closed/gramsetu/marketplace"
(cd "$a"; node review-mixed-payable-browser/verify-native.mjs)
