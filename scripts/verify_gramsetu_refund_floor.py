"""Explicit refund observation successor of the reviewed directory completeness source profile."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_directory_complete as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-refund-floor.inventory'
SELECTOR = 'scripts/verify_gramsetu_refund_floor.py'
CHANGED = {
    ".github/workflows/gramsetu-actor-runtime-closed-review.yml": "89e6e32413c8acd3b185732c1aaf1eec98acc5b1c28720961535b43188d8823f",
    ".github/workflows/gramsetu-batch-signed-v5-review.yml": "002ffca68cddcdd10015db70e6bd1410c187823d1b923509366b67d4971aa19e",
    ".github/workflows/gramsetu-home-cod-postgres17-contention.yml": "eb84baf8001d305740760beef11cac53c0b28f5b0f3b42ee2704be31cc0adf3f",
    ".github/workflows/gramsetu-neon-fetch-request-recovery-review.yml": "119d47cb43ace44361f3e69d0ae1ddf3ebb15e0b391fba5b546f17a64be096cb",
    ".github/workflows/gramsetu-rich-shell-integration-qa.yml": "d130450f6b202603669e352f672dc3b67faca50445455a720422b882ef1cabfe",
    "gramsetu/marketplace/e2e/current-signed-batch-journey.py": "b0f526904b3a70bf4c7e89ca036efd348779b2a26135df0daa4773ea9d28e85b",
    "scripts/gramsetu-commercial-payment/aftercare-recovery.mjs": "421ca3b774b14bb4714192be462f5e5c13e6c71fa179c271b38d1585a89d3acf",
    "scripts/gramsetu-commercial-payment/aftercare-recovery.test.mjs": "d1e8e0d0c3f48b45307fa9e0d8fee769e22724f90ed743e0917af0afafb8b20c"
}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != 'b7756f403d5d151cf070f613916a0ff8d768a7a9f088a4c5937e60aced87cc56':
        raise ValueError('prior directory completeness inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if current.keys() != expected.keys() | {SELECTOR, PRIOR}:
        raise ValueError('unexpected refund floor path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected refund floor source or mode: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR}
canonical.PIN = PIN
if __name__ == '__main__':
    main()
