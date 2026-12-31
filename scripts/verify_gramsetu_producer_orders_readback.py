"""Verify the reviewed producer orders readback successor, exact committed source only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_customer_area_preference as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-producer-orders-readback.inventory'
SELECTOR = 'scripts/verify_gramsetu_producer_orders_readback.py'
HELPERS = {}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': 'e7f4c14d20b2fc952041fdf41952bd19a534565caae4b01308aa977839a6cc9d', '.github/workflows/gramsetu-batch-signed-v5-review.yml': 'dc83a9999325640302546200ac23f1e626e5b744ae3e16cff9fd94eba2511c08', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '504d86e10aae8f557e616eaf3f4376865fc230b6edc2835700e057a16d888204', '.github/workflows/gramsetu-marketplace-database-qa.yml': 'b18abc857a1dd41860089b2269dc5421d3c1753a33775af175325c6ed47103f0', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '8f2b7b4ae5e9e072b81e252ab10d32d44535533f60a5644813afff6d8938fda1', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '916545ac2f65bfb74c080d0edec9b67204547fffa29aa627c89ad467b3148736', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '4f81fc76e4ad47648f3b071dbb84acbc7756ad303e8960066277926646614356', 'gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py': 'a1c56ee97bad952f793206e9cd36a2cc4a70f6c16027c9f350a7a0e697e907f3'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != 'bf86550c3f412b9d3cce2bc5f9b3e4e9ce550b56a53b7ceb67121a933e1b1679':
        raise ValueError('prior customer area preference inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if not set(CHANGED) <= expected.keys():
        raise ValueError('unexpected changed source path')
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected producer orders readback successor source path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected producer orders readback successor source or mode: ' + path)
    if current[PRIOR] != {'mode': '100644', 'sha256': 'bf86550c3f412b9d3cce2bc5f9b3e4e9ce550b56a53b7ceb67121a933e1b1679'}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected producer orders readback helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
