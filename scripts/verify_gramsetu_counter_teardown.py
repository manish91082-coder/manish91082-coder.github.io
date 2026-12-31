"""Verify the counter order readback and current source."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_counter_order_readback as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-counter-teardown.inventory'
SELECTOR = 'scripts/verify_gramsetu_counter_teardown.py'
HELPERS = {
    "scripts/qa/counter-teardown/check.py": "dd78bc6a409350aad845a6f762f40bdd5f60eac6ade3d2bd444770959e1bad31",
    "scripts/qa/counter-teardown/observe.py": "301c869206c5f7563910b4850f4364cdffd45e26a2abe06e7f1f520624fbc360"
}
CHANGED = {
    ".github/workflows/gramsetu-actor-runtime-closed-review.yml": "9f9505ade4c3b649760790c11bc9ead7f7e292caa5a7618a930cd7671c22d113",
    ".github/workflows/gramsetu-batch-signed-v5-review.yml": "62b9b9e5e5551b0cc8785261f02f7a6fb64074778b46d6eaf46621529028e05a",
    ".github/workflows/gramsetu-home-cod-postgres17-contention.yml": "377287f57ce5d9ce86e32e9f92c9dc195ad73c0c0576d04a09b306b72a8ade85",
    ".github/workflows/gramsetu-marketplace-database-qa.yml": "20acc0353a2d3340db4c14ac0b66d8cd87b4043050d45143d2672e16296827a2",
    ".github/workflows/gramsetu-neon-fetch-request-recovery-review.yml": "a90629f1baf8fa405a58287509c35cca1a6817fede48ce95eba7444f03b192b5",
    ".github/workflows/gramsetu-rich-shell-integration-qa.yml": "d4b8fac3e69f11e4178ba0b7dbb0e325a0f6d935cc84b0ac935bd53541756dc4",
    "gramsetu/marketplace/e2e/current-signed-batch-journey.py": "2ec300466f0b358ddfea7e6e5dc54a10d84b0b1653c95c30fce67cb50c89cacc"
}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != 'b93f4a5e856a92115c9544d97a605fb8c09ab13aeb56a9f006a430510e52d815':
        raise ValueError('prior delivery inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected joined diagnostic path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected joined diagnostic source or mode: ' + path)
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected joined diagnostic helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
