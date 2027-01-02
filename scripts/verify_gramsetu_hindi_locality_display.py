"""Verify the reviewed Hindi district locality display successor, exact committed source only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_hindi_search_usability as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-hindi-locality-display.inventory'
SELECTOR = 'scripts/verify_gramsetu_hindi_locality_display.py'
HELPERS = {'gramsetu/marketplace/e2e/hindi-locality-display.test.mjs': '277419dd27bd442bda6f2399f8c2162ddd6412b5a70e97c616fa64185650caf9'}
CHANGED = {'gramsetu/marketplace/app.js': '271852c9e34a8a199dde794ee93a0c340a8e23abc713b8cbd43e29287dffa1a9', '.github/workflows/gramsetu-actor-runtime-closed-review.yml': 'd858bab3f27075e60cd7a0c01050fa67fff090962835a2e58266266d5966a253', '.github/workflows/gramsetu-batch-signed-v5-review.yml': '806d3d4ad9d0b0b237c5d5052d0ad0e8ee5c2de3a92e04f12116efd6503e762e', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '4ea3f88865b97b1df535f0c5aae6a4cc2c9b5af103cb540670e681ba781a9ba3', '.github/workflows/gramsetu-marketplace-database-qa.yml': 'd8995fe1bb28c31b0d5318dd85d5c20795f6f58f8b88f53502d579e0f1915191', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '668071cd20a92dd664b00d64932e1058ff98c3d3526432381956556e2ce2a514', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': 'e69cad72b6672c104a623c9df6ba1a8469ca25076843a53640d270de2659db11', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': 'b68563da7c9aa8dda6bf8dceed329deae75d937f6b3be10c5f36334a33107cec'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '3a4f6f4fc7a5fc6adf3593823ad0aa6b8ff545f56c15db9d6b2bd530781d4b51':
        raise ValueError('prior Hindi search inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if not set(CHANGED) <= expected.keys():
        raise ValueError('unexpected changed source path')
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected Hindi locality successor source path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected Hindi locality successor source or mode: ' + path)
    if current[PRIOR] != {'mode': '100644', 'sha256': '3a4f6f4fc7a5fc6adf3593823ad0aa6b8ff545f56c15db9d6b2bd530781d4b51'}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected Hindi locality helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
