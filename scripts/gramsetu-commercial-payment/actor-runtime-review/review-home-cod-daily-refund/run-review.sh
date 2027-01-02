#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
: "${GS_REPO_ROOT:?Specify exact reviewed root}"
ROOT="$(cd "$GS_REPO_ROOT" && pwd)"
D=scripts/gramsetu-commercial-payment/actor-runtime-review
(cd "$ROOT"; sha256sum -c "$HERE/SOURCE-PINS.sha256")
TEMP="$(mktemp -d)"
trap 'rm -rf "$TEMP"' EXIT
mkdir -p "$TEMP/scripts/gramsetu-commercial-payment" "$TEMP/gramsetu/marketplace"
ln -s "$ROOT/gramsetu/marketplace/db" "$TEMP/gramsetu/marketplace/db"
(cd "$ROOT/scripts/gramsetu-commercial-payment"; tar -cf - --exclude=node_modules --exclude=__pycache__ actor-runtime-review) | (cd "$TEMP/scripts/gramsetu-commercial-payment"; tar -xf -)
ln -s "$ROOT/$D/node_modules" "$TEMP/$D/node_modules"
cp "$HERE/cod_refund.py" "$HERE/0259_home_cod_test_refund_receipt.sql" "$HERE/cod_daily.py" "$HERE/0258_home_cod_test_daily.sql" "$HERE/cod_chain.py" "$HERE/0257_home_cod_test_custody.sql" "$HERE/cod_intent.py" "$HERE/0256_home_cod_test_intent_review.sql" "$HERE/legacy_cod.py" "$HERE/legacy-entry.py" "$HERE/legacy-run.mjs" "$TEMP/$D/review-0247/"
(cd "$TEMP/$D"; patch -p0 < "$HERE/runner.patch"; patch -p0 < "$HERE/fixture.patch"; GS_REPO_ROOT="$ROOT" node review-0247/run.mjs)
(cd "$TEMP/$D"; node review-0247/legacy-run.mjs)
