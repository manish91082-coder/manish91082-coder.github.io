"""Verify the reviewed split pickup receipt type successor."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_first_width_reload as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-split-pickup-receipt-type.inventory'
SELECTOR = 'scripts/verify_gramsetu_split_pickup_receipt_type.py'
HELPERS = {}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': '048e2a3be6213648cd41840a78fe95fd1c9ea477acafb5c9ed4f3cb804c47208', '.github/workflows/gramsetu-batch-signed-v5-review.yml': 'd55c12b51f17027e672cdef4ed711c135fb83c295de902f7bae33fceb1f80380', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': 'd12fec409904ec554be23727b08868f526c41e374b06e08599e77db9fcb1d6ed', '.github/workflows/gramsetu-marketplace-database-qa.yml': '5a87b7b6199072fdefd92d69dfb0e9232fe4a8d866a3bf77517592c25f8e74ec', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '030ca16346c04a8e2f69d514db6362056620b766bba93b71b63b1b55d5f6cf62', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': 'b576dff88f1f77a2c1ee989670ef0bc74e09967f89f4547a7e398a496e77f284', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '2bdbd39466ce426e1c560dbc05f9797d943945c4c7989af9c8d8b5bd2fbcda48', 'gramsetu/marketplace/e2e/marketplace.spec.cjs': '2c1e291aef27db29545b5ab3f31e4b211dd858fed19e9f77a050e852deff7c34', 'gramsetu/marketplace/p0-split-pickup.js': 'd39d31a3d5bc6ea3a8ce8fb3c6ae1be682973a718471c331e36d187cb81067fd'}
PRIOR_SHA256 = '88500a0624c741daaa46cc6ed63764115192b34e330fbe384328e776bec382a3'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != PRIOR_SHA256:
        raise ValueError('prior first-width reload inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if not set(CHANGED) <= expected.keys():
        raise ValueError('unexpected changed source path')
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected split pickup receipt type successor source path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected split pickup receipt type source or mode: ' + path)
    if current[PRIOR] != {'mode': '100644', 'sha256': PRIOR_SHA256}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected split pickup receipt type helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
