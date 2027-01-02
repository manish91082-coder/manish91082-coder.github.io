#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
: "${GS_REPO_ROOT:?Specify exact reviewed source root}"
ROOT="$(cd "$GS_REPO_ROOT" && pwd)"
(cd "$ROOT"; sha256sum -c "$HERE/SOURCE-PINS.sha256")
GS_REPO_ROOT="$ROOT" node --test "$HERE/test.mjs"
