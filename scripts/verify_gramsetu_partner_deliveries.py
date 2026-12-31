"""Verify the partner deliveries readback and current source."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_producer_profile as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-partner-deliveries.inventory'
SELECTOR = 'scripts/verify_gramsetu_partner_deliveries.py'
HELPERS = {}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': '1790f201974c3c1dbcf1584bc62e5df8f88cc8c4e45c55f9b8c8febbaa47619e',
 '.github/workflows/gramsetu-batch-signed-v5-review.yml': 'a2dfa4c827898d0a24b9201c7717be9ec9f105c1c2fb99c62731204c786f0dd9',
 '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': 'cc657f66715e3b91e0e414a851ad2078a31001df9a58bf96144137ac2104ff9c',
 '.github/workflows/gramsetu-marketplace-database-qa.yml': '7fdce9028fae0dafd76dadd5b0ac6eaced9923e4928743c8b2486b7fe1895f8f',
 '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '9cd590e81adf702f52db0be7a11ec29e0c1cd3bb788cce9e47f414cfb8112081',
 '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '077a032d056abb7df6ec7e5ca734e0abff4b98225df3e9ee7de68294dcc1abd6',
 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '737b67086d2e58f597e26d81e487c2a9a2f06d62f106e177dac006dc0cd21dad',
 'gramsetu/marketplace/e2e/gaon-centre-restore.cjs': 'b214e8f5260d274e3b5dd7c0ae2cf953c773903d1cc2611f7e4c4203e2b66cca',
 'scripts/test_gramsetu_marketplace_http.py': '48fa9e95313a24abeee2b6230febbf9044b8af3938e148ffa94696ea8c9a6f41'}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '46496abe233194c6633788000ab461584627a75410ab809f31f22fae1866597b':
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
