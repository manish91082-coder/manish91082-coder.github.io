#!/usr/bin/env bash
set -euo pipefail
p=$(cd "$(dirname "$0")" && pwd)
: "${GS_SOURCE_ROOT:?exact current isolated source tree}"
: "${GS_CLOSED_ROOT:?exact current closed archive extraction}"
: "${GS_EXPECTED_SOURCE_SHA:?exact source commit}"
: "${GS_EXPECTED_MANIFEST_SHA256:?exact closed manifest digest}"
: "${GS_EXPECTED_MANIFEST_VERSION:?exact manifest version}"
: "${GS_EXPECTED_SOURCE_COUNT:?exact source count}"
: "${GRAMSETU_TEST_CHROMIUM_EXECUTABLE:?official pinned chromium executable}"
t=$(mktemp -d "${TMPDIR:-/tmp}/gs-pos-browser.XXXXXXXX");trap 'rm -rf "$t"' EXIT
export GS_LOCAL_TLS_KEY="$t/tls.key" GS_LOCAL_TLS_CERT="$t/tls.crt" GS_LOCAL_TLS_SPKI="$t/spki"
openssl req -x509 -newkey rsa:2048 -nodes -keyout "$GS_LOCAL_TLS_KEY" -out "$GS_LOCAL_TLS_CERT" -days 1 -subj '/CN=gs-pos-reviewed.invalid' -addext 'subjectAltName=DNS:gs-pos-reviewed.invalid' >/dev/null 2>&1
openssl x509 -in "$GS_LOCAL_TLS_CERT" -pubkey -noout | openssl pkey -pubin -outform DER | openssl dgst -sha256 -binary | openssl base64 -A > "$GS_LOCAL_TLS_SPKI"
node "$p/current-rich-pos-browser.mjs"
