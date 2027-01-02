#!/usr/bin/env bash
# Exact immutable local disposable review only. No network provider/merchant.
set -euo pipefail
p=$(cd "$(dirname "$0")" && pwd)
lane=${1:-prepare}
case "$lane" in prepare|recovery|home) ;; *) echo 'usage: run-exact.sh prepare|recovery|home' >&2; exit 2;; esac
: "${GS_REVIEW_REPO:?set exact clean local Git checkout}"
: "${GS_REVIEW_WORKSPACE:?set new private workspace root}"
: "${GS_REVIEW_PGLITE_MODULES:?set pinned official actor runtime node_modules path}"
: "${GS_REVIEW_PLAYWRIGHT_MODULES:?set pinned official e2e node_modules path}"
: "${GRAMSETU_TEST_CHROMIUM_EXECUTABLE:?must point to exact official installed Chromium executable}"
repo=$(realpath "$GS_REVIEW_REPO"); work=$(realpath "$GS_REVIEW_WORKSPACE")
sha=6eb3f10a0b12686c86c6b6815a8db04aa4592bb6
tree=f5058fa49b1e730d15738db0b643de56ae9a95f0
buyer=975659ee209c215b860d27641338563c545f25f7883bc1e3e3f7786f196dbeb2
[ "$(git -C "$repo" rev-parse HEAD)" = "$sha" ]
[ "$(git -C "$repo" rev-parse 'HEAD^{tree}')" = "$tree" ]
[ -z "$(git -C "$repo" status --porcelain --untracked-files=no)" ]
[ -x "$GRAMSETU_TEST_CHROMIUM_EXECUTABLE" ]
test -d "$GS_REVIEW_PGLITE_MODULES"; test -d "$GS_REVIEW_PLAYWRIGHT_MODULES"
(cd "$p"; sha256sum -c SHA256SUMS)
d=$(mktemp -d "$work/gs-native-6eb3.XXXXXXXX")
mkdir "$d/tmp"
export TMPDIR="$d/tmp" PYTHONDONTWRITEBYTECODE=1
cleanup(){ rm -rf -- "$d/tls"; }; trap cleanup EXIT
orig="$repo/scripts/gramsetu-commercial-payment/actor-runtime-review"
python3 "$repo/scripts/package_gramsetu_rich_city_closed_v5_8.py" --repo "$repo" --sha "$sha" --out "$d/review.zip"
echo "9a1c7e816183effc46d3e89799bc287f1c0e46365551389aa4019227196cb429  $d/review.zip" | sha256sum -c
python3 - "$p" "$d" <<'PY'
from pathlib import Path
import sys,zipfile
p,d=map(Path,sys.argv[1:])
with zipfile.ZipFile(d/'review.zip') as z:
 assert z.read('gramsetu/marketplace/review-manifest.json')==(p/'closed-review-manifest.json').read_bytes()
PY
if [ "$lane" != home ]; then
 (cd "$orig/review-native-recovery-busy-tls-495a-portable"; sha256sum -c SHA256SUMS)
 python3 "$p/recovery/rebind-current.py" --package "$orig/review-native-recovery-busy-tls-495a-portable" --repo "$repo" --sha "$sha" --archive "$d/review.zip" --out "$d/recovery" --expected-buyer-sha256 "$buyer"
 a="$d/recovery/source/scripts/gramsetu-commercial-payment/actor-runtime-review"; r="$a/review-current-joined-recovery-6eb3f10"
 for f in "$p/recovery/exact-fixture/"*; do cmp "$f" "$r/$(basename "$f")"; done
 junction="$d/recovery/source/gramsetu/marketplace/e2e"
 ln -s "$(realpath "$GS_REVIEW_PGLITE_MODULES")" "$a/node_modules"
 ln -s "$(realpath "$GS_REVIEW_PLAYWRIGHT_MODULES")" "$junction/node_modules"
fi
if [ "$lane" != recovery ]; then
 h="$d/home"; mkdir -p "$h/source" "$h/closed"
 git -C "$repo" archive "$sha" gramsetu/marketplace scripts/gramsetu-commercial-payment | tar -x -C "$h/source"
 unzip -q "$d/review.zip" -d "$h/closed"
 python3 "$p/home/rebind-home.py" "$h" "$d/review.zip"
 cmp "$h/REBIND-PINS.json" "$p/home/REBIND-PINS.json"
 a="$h/source/scripts/gramsetu-commercial-payment/actor-runtime-review"
 for f in "$p/home/exact-fixture/"*; do cmp "$f" "$a/review-0255/$(basename "$f")"; done
 ln -s "$(realpath "$GS_REVIEW_PGLITE_MODULES")" "$a/node_modules"
 ln -s "$(realpath "$GS_REVIEW_PLAYWRIGHT_MODULES")" "$h/source/gramsetu/marketplace/e2e/node_modules"
fi
printf 'Verified exact fixture bytes; scratch %s\n' "$d"
if [ "$lane" = recovery ]; then
 mkdir -m 700 "$d/tls"
 openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 1 -subj '/CN=gs-native-review.invalid' -addext 'subjectAltName=DNS:gs-native-review.invalid' -keyout "$d/tls/key.pem" -out "$d/tls/cert.pem" >/dev/null 2>&1
 chmod 600 "$d/tls/key.pem"
 openssl x509 -in "$d/tls/cert.pem" -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | openssl base64 -A > "$d/tls/spki.txt"
 export GS_LOCAL_TLS_KEY="$d/tls/key.pem" GS_LOCAL_TLS_CERT="$d/tls/cert.pem" GS_LOCAL_TLS_SPKI="$d/tls/spki.txt" GS_SOURCE_ROOT="$d/recovery/source" GS_CLOSED_ROOT="$d/recovery/closed/gramsetu/marketplace" GS_RICH_NATIVE_DRIVER="$r/rich-native-driver.mjs"
 unset GS_RECOVERY_FIX_BUYER_OVERLAY
 cd "$r"
 node verify.mjs
elif [ "$lane" = home ]; then
 export GS_CLOSED_ROOT="$h/closed/gramsetu/marketplace"
 cd "$a"
 node review-0255/verify.mjs
fi
