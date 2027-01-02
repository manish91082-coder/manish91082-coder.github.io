"""Verify the Ops Finance funding readback and current source."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_ops_orders_outcomes as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-finance-readback.inventory'
SELECTOR = 'scripts/verify_gramsetu_finance_readback.py'
HELPERS = {}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': 'e08b4a7d09529d7880097634c8fee879ce923de9fb97599dd66629dfdf3aba05',
 '.github/workflows/gramsetu-batch-signed-v5-review.yml': '4eede5b5707b8d82f55b79c694fc94d304169fdb7bc7216e06a141d9ed80b14a',
 '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': 'a77f874f1e4a9443c78626d00a7cc8c78f5caefcc378069a83cabf0ff513de96',
 '.github/workflows/gramsetu-marketplace-database-qa.yml': 'ee1a5e35e5c4c9ab59b1d5c404fdfb52f675284ceff5d7da0ab04a50d5b54b2d',
 '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '178e668ba7eed3cf6076124062580f9ca04aae9ec59b03dd57cf67384348592e',
 '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '91fea66d53e899630f195ab318fc1a7cb83a3cdb031964a4bf27fd7abe642518',
 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '2e707c7f75e502671b26b16af7d4d97b091a467961ece66f180d054bd184fe0e',
 'gramsetu/marketplace/e2e/franchise-p0-restore.cjs': 'dc1ab93707db51c69af8aed70760593c8a46ee42a56f2ac6c2b6e806de5951df',
 'scripts/test_gramsetu_marketplace_http.py': '7fb8616e5f56af5cfaeda4c7df30a34efb7c2f9e2c1e2a1c768c8c8b9d4328bb'}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '78733aa7c78e7b8956a33b3b2ffc625368d4aa581b6826937596b3ae888aedb7':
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
