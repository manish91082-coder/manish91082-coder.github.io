"""Verify the producer verification readback and current source."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_partner_deliveries as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-producer-verification.inventory'
SELECTOR = 'scripts/verify_gramsetu_producer_verification.py'
HELPERS = {}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': 'a299b4ac0ae2e109e5fbffc65d6b78539f9d4be0679dd2b123c7109fb81b9c79',
 '.github/workflows/gramsetu-batch-signed-v5-review.yml': '6abe2cc3e2139d7e7e441d2775a479958c7af563b0a6211881bd238c6e327f48',
 '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': 'e12a11e9ac85c55d33065f1530eaf0d50e183a262727bf1aa1e222eedb09c01f',
 '.github/workflows/gramsetu-marketplace-database-qa.yml': '3f0ecac0cb5c618f2e7f6d42399078541c7f9310bec92a165a46a019fc53fec0',
 '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '50e6ab9556b6aad33d31ab328525858001a7727f0c95ba85514703707f591218',
 '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '35d7cfe6bdacdf91753833552ddb35a95c575a160a68c84d9f0344ba942da9c3',
 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': 'a50504a1f78b51900bab0c9a18e382bc9389791022e93b6c138213691ee70d39',
 'gramsetu/marketplace/e2e/registration-restore.cjs': '937b648dd6016afff4364dd617d64368252b60affd737d261b7bcc54ba4c6cbb',
 'gramsetu/marketplace/experience.js': 'd1ce85a5bf9ded174a805caa52680d400502936eacb612d6cc69b10c3d36cb49',
 'scripts/test_gramsetu_marketplace_http.py': 'db8a02d8971eab0249229b72454a0802d41a52a36c1cf63276b2379a9c5f8350'}
def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '07afefb296b0de961200d4b0c1a071b7c4c4db1834950cb13dbcfae7de9e58e0':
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
