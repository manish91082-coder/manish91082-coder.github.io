#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
: "${GS_REPO_ROOT:?Specify reviewed source root}"
ROOT="$(cd "$GS_REPO_ROOT" && pwd)"
(cd "$ROOT"; sha256sum -c "$HERE/SOURCE-PINS.sha256")
TEMP="$(mktemp -d)"
trap 'rm -rf "$TEMP"' EXIT
python3 "$ROOT/scripts/package_gramsetu_rich_city_closed.py" --repo "$ROOT" --sha 7d4c54cdac6c33dd170757090ecf6e8be85d4a65 --out "$TEMP/parent.zip"
echo "b80d4b2a4a22a5aec6403799a53ef3e59d2759e786c5606ca7259512d800dbbd  $TEMP/parent.zip" | sha256sum -c -
unzip -q "$TEMP/parent.zip" -d "$TEMP/extract"
GS_REPO_ROOT="$ROOT" GS_SOURCE_ROOT="$ROOT" GS_CLOSED_ROOT="$TEMP/extract/gramsetu/marketplace" node --test "$HERE/test.mjs" "$HERE/original-binder.test.mjs"
