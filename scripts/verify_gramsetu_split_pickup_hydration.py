"""Verify the reviewed split pickup hydration successor."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_food_bag_recovery as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-split-pickup-hydration.inventory'
SELECTOR = 'scripts/verify_gramsetu_split_pickup_hydration.py'
HELPERS = {}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': 'd141dab65a2b8cde25ba78de68f115c81ac7665ebd1833004a38151c84481260', '.github/workflows/gramsetu-batch-signed-v5-review.yml': '2ea8773f7eecbb49194f809e52f8be41a1f8f3fa3b100dc9cccd419e8b877eeb', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': 'e773b9c856ee244cdf2eaf184c0e6e407b2f53647a6d606357d1d369d9a0e824', '.github/workflows/gramsetu-marketplace-database-qa.yml': 'd54afafe540fba77ba0720da4e54f6b462f1a22022db981f43342c02850c9dab', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '8ad9a240c0721bd901e84262e1b2a547787ad4e608a774a99759131f1436cad2', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': 'f26fc17402ce5a2ac3f5385987fef82e6e205c6bfa26d5086149c96d2f506888', 'gramsetu/marketplace/app.js': '96e379beb046632199083a81f46e53402ada7ff43a07f5ae683b20cf03946668', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': 'ee664f15bf047712b2256e85aa6aaecf2a1911ae5f6c5592f567a8c4251b78ef', 'gramsetu/marketplace/e2e/marketplace.spec.cjs': 'ca4d46c30a9d5f735939f2a99d899444ffd9e636e18c916584623218682f516b'}
PRIOR_SHA256 = 'dbd462ca1c61bac07bea7b2fa45e8bc8165d98c74c83d8acf7291707235ddb94'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != PRIOR_SHA256:
        raise ValueError('prior food warning inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if not set(CHANGED) <= expected.keys():
        raise ValueError('unexpected changed source path')
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected split pickup hydration successor source path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected split pickup hydration source or mode: ' + path)
    if current[PRIOR] != {'mode': '100644', 'sha256': PRIOR_SHA256}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected split pickup hydration helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
