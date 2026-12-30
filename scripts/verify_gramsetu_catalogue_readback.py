"""Grouped catalogue reload checks on the seller inventory source profile."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_seller_lot_readback as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-catalogue-readback.inventory'
SELECTOR = 'scripts/verify_gramsetu_catalogue_readback.py'
CHANGED = {
    ".github/workflows/gramsetu-actor-runtime-closed-review.yml": "24fc6d8cc2bf7487154d7f5d9143c0781680175f9779e2177775fcfaa2a96a1e",
    ".github/workflows/gramsetu-batch-signed-v5-review.yml": "98aefe978f99239db94333b88b01bc6ab185c4b0b4531373140e6ccd7fdc0919",
    ".github/workflows/gramsetu-home-cod-postgres17-contention.yml": "5a74c0a19c60a28e1db33511fdf4b7ba8d3ad069c35c3ba33b89b1573f0b7ad9",
    ".github/workflows/gramsetu-neon-fetch-request-recovery-review.yml": "164f61e3b0fb5fd3fc74f96937498ef848b322263106cef4e179a6eaa1b1db8b",
    ".github/workflows/gramsetu-rich-shell-integration-qa.yml": "3a3961886156ab19e972ea65b7970e6c035e83122ebec5f68a4d0490b7eae967",
    "gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py": "620ca6b23ec6ea0ed9b3e006007a07f290146ddcdda9c2245afa66537828dce7",
    "gramsetu/marketplace/e2e/current-signed-batch-journey.py": "bff74b244d7afa93ac76317fddae1dd0619765de274f465374e9eb381c892a11"
}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '22dd88d63ddd8d2b39b431f0bbd95fae7b99edb4cbab2007482064013552fd05':
        raise ValueError('prior seller lot inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if current.keys() != expected.keys() | {SELECTOR, PRIOR}:
        raise ValueError('unexpected grouped readback path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected grouped readback source or mode: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR}
canonical.PIN = PIN
if __name__ == '__main__':
    main()
