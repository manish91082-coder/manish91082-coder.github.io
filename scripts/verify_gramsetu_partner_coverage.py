"""Verify the assigned pickup capacity readback and current source."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_producer_verification_dispatch as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-partner-coverage.inventory'
SELECTOR = 'scripts/verify_gramsetu_partner_coverage.py'
HELPERS = {}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': '58ae90da2919a42f12d6d2c94aa0d7d4a1b89ff3fdafbff2b73dca2b5a7fd26f',
 '.github/workflows/gramsetu-batch-signed-v5-review.yml': 'df101ecfebdb5075e72486a52e863afaa30be19782d92dd69b105ac329ae8a79',
 '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '841e5a61216581fb8b79ba1e8876edba6e224db11bc6432ec2eb6178502903ae',
 '.github/workflows/gramsetu-marketplace-database-qa.yml': '06af86db8575a016a37f0e21e30cdee5e71d239b04374a572b9f44f20be8ff88',
 '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': 'f7563ed8a9e169afc4d6bcde46f595e099cc9c8c0981cd95c72abc2f0f27163a',
 '.github/workflows/gramsetu-rich-shell-integration-qa.yml': 'a0a9ac457630ffa727f0c33d493be4af8267dbad991d4ba8dd51970667433e02',
 'gramsetu/marketplace/app.js': '76c3ecde634d01a53c0f8c7c7ee778a3cb7fdf4d5e64898d977e7dfa2d6a82ef',
 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '688fd224123d5a310829cfaa121058f1cee67fae2953676943da6c2feff07d39',
 'gramsetu/marketplace/e2e/franchise-p0-restore.cjs': '4e73324e7b57c94f245783bf457925a665dc3395647c5aa12749cfc90d95de87',
 'gramsetu/marketplace/gaon-walkin-fixture.js': 'ebc313d97f8cc30e6833c0d3c5914f1abd62241e60a755643439995adeaf33d6',
 'scripts/test_gramsetu_marketplace_http.py': 'b6d81f7e6f6753a8c19d4b052b947d2935af7709c49075ceb13b3995da98680b'}
def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '4745362abb3b594181f59b817eb124b213bd8d27db5691094165b7399d6150d1':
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
