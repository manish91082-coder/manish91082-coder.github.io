"""Verify the reviewed stock lot identity correction and current source."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_joined_child_status as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-stock-lot-identity.inventory'
SELECTOR = 'scripts/verify_gramsetu_stock_lot_identity.py'
HELPERS = {
    "scripts/qa/stock-lot-identity/check.mjs": "6b71a3e1719ec14b2bb91190f323fd4869bb72331f54e2393f39280eb4d90f99"
}
CHANGED = {
    ".github/workflows/gramsetu-actor-runtime-closed-review.yml": "17754f4cbdfa8cb708cb801c68f586b2a22d4e8ee9a454593a5bf981902af9ed",
    ".github/workflows/gramsetu-batch-signed-v5-review.yml": "9ae202d2fe02dcca03d5a6431c1496be4d91e58cd48b42cd735b46060618d862",
    ".github/workflows/gramsetu-home-cod-postgres17-contention.yml": "5f2a7b9ee7d55a1354fa14540ad9b0865edec7ad403338c5ab06eddcb15b76d2",
    ".github/workflows/gramsetu-neon-fetch-request-recovery-review.yml": "7ca677c81cb2ff3fc5190d7976edf2e2a9bfe35afbf7e9cc9d7ea510e5d30993",
    ".github/workflows/gramsetu-rich-shell-integration-qa.yml": "ad7a79ca0e09b2dfd6807b97b93d30c20141665022b711166aec1ccdb6bd8952",
    "gramsetu/marketplace/city-commercial-stock.js": "0e896b6360eb6bf15356183262558c37bc403087cf48c5f1654d1caa10c066a7",
    "gramsetu/marketplace/e2e/current-signed-batch-journey.py": "be74a06f2d5ce1ed35a294878c37a433050133e3f6ea50868e789ba2f932405d"
}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != 'caa9b81e7832e9aa8b03cd8959521918b3b51e8f4f7d70056e4b7421e2ce2c4e':
        raise ValueError('prior joined-child inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected stock identity path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected stock identity source or mode: ' + path)
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected stock identity helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
