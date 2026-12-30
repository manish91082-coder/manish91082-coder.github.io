"""Reviewed seller inventory readback fixture on the refund-floor source profile."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_refund_floor as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-seller-lot-readback.inventory'
SELECTOR = 'scripts/verify_gramsetu_seller_lot_readback.py'
CHANGED = {
    ".github/workflows/gramsetu-actor-runtime-closed-review.yml": "f68f0b8d55220872afe6a858084dfccd554911f3f0e5b4c1957c6d9cd050c281",
    ".github/workflows/gramsetu-batch-signed-v5-review.yml": "3a696ae7196a99a50f32b388b32d278764fce6979cf205e193feb41b2d6b1b6b",
    ".github/workflows/gramsetu-home-cod-postgres17-contention.yml": "9c0175c86e3951235f9cddad4c6f50db215a995278c7b2930b2b3d7ad1101ef2",
    ".github/workflows/gramsetu-neon-fetch-request-recovery-review.yml": "62f80de464e5a6752a612dd5c4b269e8a9dfbd1d847dd3086cdce4f36b7de2be",
    ".github/workflows/gramsetu-rich-shell-integration-qa.yml": "df5bf2c69b29dd5bd72a811252a49503d9de8d46b52ab14ce3ecb48742bb31e4",
    "gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py": "7464ed8b4de0781a6443ddc5a3e232b04b77bb2458811ba65d70005662008302",
    "gramsetu/marketplace/e2e/current-signed-batch-journey.py": "5b9160af68891515bfa0b19c1f60ec23da52696b6264f3e7c068d8c9d16304b7"
}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '1f370b1adc3450d5db424690b134ade561e47d26457f3ab8aad2f410a071b244':
        raise ValueError('prior refund floor inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if current.keys() != expected.keys() | {SELECTOR, PRIOR}:
        raise ValueError('unexpected seller readback path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected seller readback source or mode: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR}
canonical.PIN = PIN
if __name__ == '__main__':
    main()
