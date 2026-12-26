#!/usr/bin/env bash
# Compare actual trigger commit to immutable reviewed 4b518 runtime inventory.
# Local provenance SHA need not exist on the remote; never fetch or claim it.
set -euo pipefail
: "${1:?source repository required}" "${2:?actual trigger SHA required}"
repo=$(git -C "$1" rev-parse --show-toplevel)
trigger="$2"
[[ "$trigger" =~ ^[a-f0-9]{40}$ && $(git -C "$repo" rev-parse HEAD) == "$trigger" ]]
here=$(cd "$(dirname "$0")" && pwd)
inventory="$here/reviewed-gramsetu-v4-source.inventory"
printf '%s  %s\n' '49ff09b30510a5719644df9b682d197a2cfdacb1db2d476407f73dbcf8f27c2d' "$inventory" | sha256sum -c -
[[ $(git -C "$repo" rev-parse "$trigger:gramsetu/marketplace") == '631e30ae1f73a732d7e9e037a929b670995764ef' ]] || { echo 'V4_MARKETPLACE_TREE_MISMATCH; independent review required' >&2; exit 1; }
scratch=$(mktemp)
trap 'rm -f "$scratch"' EXIT
# Includes all tracked marketplace files (including DB/test scripts), exact V4
# packager/test/allowlist, and all non-review commercial runtime source files.
# Actor review harness additions are intentionally excluded from runtime proof.
git -C "$repo" ls-tree -r "$trigger" -- gramsetu/marketplace scripts/package_gramsetu_rich_city_closed_v4.py scripts/test_gramsetu_rich_city_closed_v4.py scripts/rich-city-closed-source-allowlist-v4.json scripts/gramsetu-commercial-payment | LC_ALL=C grep -v $'\tscripts/gramsetu-commercial-payment/actor-runtime-review/' > "$scratch"
printf '%s  %s\n' '49ff09b30510a5719644df9b682d197a2cfdacb1db2d476407f73dbcf8f27c2d' "$scratch" | sha256sum -c -
cmp -s "$inventory" "$scratch"
git -C "$repo" diff --exit-code "$trigger" -- gramsetu/marketplace scripts/package_gramsetu_rich_city_closed_v4.py scripts/test_gramsetu_rich_city_closed_v4.py scripts/rich-city-closed-source-allowlist-v4.json scripts/gramsetu-commercial-payment ':(exclude)scripts/gramsetu-commercial-payment/actor-runtime-review/**'
printf '%s\n' "PASS exact reviewed V4 runtime tree/blob inventory equivalent to local provenance 4b518ec5d8655419c00a7b8021996a4bff2533e9; actual trigger source $trigger (distinct commit identity allowed). Static source equivalence only."
