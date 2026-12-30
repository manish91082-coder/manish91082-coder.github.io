"""Explicit storefront successor of the reviewed signed-journey source profile."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_signed_journey_source as previous

canonical = previous.canonical
PRIOR = previous.SUCCESSOR
PIN = 'scripts/reviewed-gramsetu-storefront-source.inventory'
SELECTOR = 'scripts/verify_gramsetu_storefront_review.py'
CHANGED = {
    ".github/workflows/gramsetu-actor-runtime-closed-review.yml": "7888d72ee68ee66511f02ca9a2c1e7d31cb4b2d386dd9f32fd5fd19aa30ee8df",
    ".github/workflows/gramsetu-batch-signed-v5-review.yml": "dad5660f7aaadf2729ca8478983258b0fe1fa5f56779e47e72a37f7761a8d08e",
    ".github/workflows/gramsetu-home-cod-postgres17-contention.yml": "07b6ae47388859d02a112d5611705beaefc31fe3d88160dba79902ef38364d18",
    ".github/workflows/gramsetu-neon-fetch-request-recovery-review.yml": "279b3ac910241e65b76fdc7dcdc1eaba7cc874cfa8dab06aa4079f9b1ea12f23",
    ".github/workflows/gramsetu-rich-shell-integration-qa.yml": "94e3987dbb4e1ade5ade68bb752bd6815189a6d7613af375c39b7920c2a1960b",
    "gramsetu/marketplace/app.js": "60e106360106a569c4e8d0fc448f5c7ccc9840b22ea9b1aad57ee3b15cb82303",
    "gramsetu/marketplace/e2e/current-signed-batch-journey.py": "17f264238595a91f60ed248c2ea65b7e351a5f21b99c2e47d2c687efc8253a7c",
    "gramsetu/marketplace/e2e/marketplace.spec.cjs": "178f7db30bd8e19fdcd72954347399b7d3f61b9a517e9d8ff295bd772c0f5881"
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != 'd1fc1d291be5c5780e1957eac67bef87ea3d06939ebf2852f6c1106367f00104':
        raise ValueError('prior signed-journey inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if current.keys() != expected.keys() | {SELECTOR, PRIOR}:
        raise ValueError('unexpected storefront path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected storefront source or mode: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR}
canonical.PIN = PIN
if __name__ == '__main__':
    main()
