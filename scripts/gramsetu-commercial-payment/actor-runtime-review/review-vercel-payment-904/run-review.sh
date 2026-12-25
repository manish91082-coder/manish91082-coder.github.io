#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${GS_SOURCE_ROOT:?Exact canonical source root required}"
: "${GS_CLOSED_ROOT:?Exact extracted marketplace closed artifact required}"
export GS_SOURCE_ROOT="$(realpath "$GS_SOURCE_ROOT")" GS_CLOSED_ROOT="$(realpath "$GS_CLOSED_ROOT")"
here="$PWD";(cd "$GS_SOURCE_ROOT" && sha256sum -c "$here/SOURCE-PINS.sha256")
sha256sum -c SHA256SUMS
node --test test.mjs
