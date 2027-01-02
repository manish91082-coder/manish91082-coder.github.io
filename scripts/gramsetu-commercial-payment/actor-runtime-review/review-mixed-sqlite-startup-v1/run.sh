#!/usr/bin/env bash
set -euo pipefail
umask 077

package_dir=$(cd "$(dirname "$0")" && pwd)
repo=$(git -C "${1:-.}" rev-parse --show-toplevel)
action=${2:-candidate}
baseline=e2b8ef82401b6324eb2222f6885a935dcc8b450e
fixture_dir=scripts/gramsetu-commercial-payment/actor-runtime-review/review-mixed-v6-durable-fence-portable
manifest_sha=85c437bf1a9dea16e22170996370884e2b03693b23ad09f786984c81fe5c2944
candidate_sha=186c4a010724c0c07c0057a90cef881167edf7aeb7026b3f64fb4857c72a3b99

if ! node -e 'if (process.versions.node.split(".")[0]!=="24") process.exit(1)'; then
  printf '%s\n' 'Node.js 24 is required for the local SQLite fixture.' >&2
  exit 1
fi
(cd "$package_dir" && sha256sum --check SHA256SUMS)

scratch=$(mktemp -d /tmp/gs-mixed-wal-review.XXXXXXXX)
trap 'rm -rf "$scratch"' EXIT
git -C "$repo" archive "$baseline" "$fixture_dir" | tar -x -C "$scratch"
cd "$scratch/$fixture_dir"
printf '%s  SHA256SUMS\n' "$manifest_sha" | sha256sum --check -
sha256sum --check SHA256SUMS

case "$action" in
  candidate|negative)
    git apply "$package_dir/fence.patch"
    printf '%s  fence.mjs\n' "$candidate_sha" | sha256sum --check -
    cat test.mjs "$package_dir/non-wal.test.inc.mjs" > review.test.mjs
    if test "$action" = candidate; then
      node --test review.test.mjs
    else
      node --test --test-name-pattern='restart rejects non-WAL' review.test.mjs
    fi
    ;;
  reproduce)
    # Baseline behavior is unchanged. Print the complete local child stderr
    # so SQLite's error code is not lost after the stack's file name.
    sed 's/err.slice(0,150)/err.slice(0,2000)/' test.mjs > reproduce.test.mjs
    for attempt in $(seq 1 50); do
      if ! node --test --test-name-pattern='actual independent concurrent processes' reproduce.test.mjs > "$scratch/attempt.log" 2>&1; then
        cat "$scratch/attempt.log"
        if grep -Fq 'Error: database is locked' "$scratch/attempt.log" && grep -Fq 'at privateDb' "$scratch/attempt.log"; then
          printf 'Historical startup contention reproduced on attempt %s.\n' "$attempt"
          exit 0
        fi
        exit 1
      fi
    done
    printf '%s\n' 'Inconclusive: the historical intermittent startup failure did not recur in 50 attempts.' >&2
    exit 2
    ;;
  *)
    printf '%s\n' 'Use candidate, negative, or reproduce.' >&2
    exit 2
    ;;
esac
