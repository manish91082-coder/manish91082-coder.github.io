"""Verify the seller billing readback and current source."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_finance_readback as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-seller-billing.inventory'
SELECTOR = 'scripts/verify_gramsetu_seller_billing.py'
HELPERS = {}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': '00b389abbc14e6f0fb016f7b98a940a05c641553233bfdcd548c39b26c899d47',
 '.github/workflows/gramsetu-batch-signed-v5-review.yml': '1ef6b872d27e0412433411760e17b9b1ac0fe4f10cba84f76abbe23ab06f2bda',
 '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '9a58d925fc8e31d460fa94e5afc7814f6f639b4bd4316074d83bdf69707c9aff',
 '.github/workflows/gramsetu-marketplace-database-qa.yml': '67319998f194cd9b19b5200f29c921b4c399b5ca340d06f390757fc4221326d6',
 '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': 'e01ae509e02634cc2a83b279b39fbb2d18b14fa1ce345ac18fe32bc08a335c84',
 '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '2e9e6cd8cc1e0d5c282539705bdd0b0f0a00d90e547fdb01b986cba1b4930322',
 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '1505b295b8c8a0e55b2676659361aaafe5734a04af37c8ca5193fcb14a7e6bb8',
 'gramsetu/marketplace/e2e/franchise-p0-restore.cjs': '0390971b519a17183c33b735f75dea014196b39e3aeafa17d136277f11c20198',
 'scripts/test_gramsetu_marketplace_http.py': '002b57e8508e85981313b978a3ef28f24cffb0fd06734438e7a4c22d1735e426'}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != 'd1a4fa12d73e576a1019a4b6df33ed856e634de276745fa270808f64445fd4a9':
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
