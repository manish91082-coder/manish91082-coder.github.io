"""Verify the combined intercepted customer address and support regression."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_ops_catalogue_readback as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-customer-address-support-readback.inventory'
SELECTOR = 'scripts/verify_gramsetu_customer_address_support_readback.py'
CHANGED = {
    ".github/workflows/gramsetu-actor-runtime-closed-review.yml": "ed786b385743425ee09817a5e40231ede456b4d6e54fc373bacae5dc6b2148d8",
    ".github/workflows/gramsetu-batch-signed-v5-review.yml": "9e4308cb55edbe5574355c82a6d067524c4ce062453621d691598732f3c3367d",
    ".github/workflows/gramsetu-home-cod-postgres17-contention.yml": "5fda8246e690b40f7545d264d313b1e31850b8a86fc5a415f6036ec12cd2a8f6",
    ".github/workflows/gramsetu-neon-fetch-request-recovery-review.yml": "7c7feded82f53d48af50304f09fd929027604e2c6944055a9e83130ab9e0334b",
    ".github/workflows/gramsetu-rich-shell-integration-qa.yml": "a68d3b0910b604c0948f48525cf6b17db0be02cad84282a0e08854c9e03e5108",
    "gramsetu/marketplace/e2e/current-signed-batch-journey.py": "f946a42d113016a6c7274fbb6ef2af7ae7751fd35e93dfae2018a265c83e1120",
    "gramsetu/marketplace/e2e/rich-city-customer-nav-restore.cjs": "808b59b912e8ca11b11e7edf08fb6e1677b227298234b73e1873f2ca59f625c4"
}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '705aff1154b4070c888016900d14a83b8cbeb82cc56f38adb3c569604896a2a6':
        raise ValueError('prior catalogue inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if current.keys() != expected.keys() | {SELECTOR, PRIOR}:
        raise ValueError('unexpected customer regression path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected customer regression source or mode: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR}
canonical.PIN = PIN
if __name__ == '__main__':
    main()
