"""Verify the reviewed Hindi reference search usability successor, exact committed source only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_ops_audit_history as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-hindi-search-usability.inventory'
SELECTOR = 'scripts/verify_gramsetu_hindi_search_usability.py'
HELPERS = {'gramsetu/marketplace/e2e/hindi-search-usability.test.mjs': '5af89b7f627b4fe8c35e7ab4810b5a0e253028dd9608222c3461d274b386a574'}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': 'dd56a9a9dd33c1bac553a3975268b4e3b364b3bc3635fc8fbaa98cc60fb03e3e', '.github/workflows/gramsetu-batch-signed-v5-review.yml': 'e1bb3cfec5622de24290d39754c6068d39610ef13b1c6c07460d76397380c016', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '2007faaab026663c7b0cfb2cd2e430eb792aeaf6f9412d7f651c2bad4b0c8303', '.github/workflows/gramsetu-marketplace-database-qa.yml': '283e130b4f4d6affa64021d59f5960e48e49efab5773bef0eac0ced968c377c9', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '312098c31200efa2b34719aeb3bc048be65f8d44ef33d250e1443f42b0932a0a', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '5a3b0cc15c1e8f17d6b04c511fea54a438396044c33d997e83bb71a1c753b48e', 'gramsetu/marketplace/app.js': 'dca1c44a2aaa38610b01ff62c2495fd80c375636f2c05186d6dc4288f166a269', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': 'ff80e71a4eb807f1069b614a36794d9f2345a81dd2491c05e3f31ae3c04321a7'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != 'f4e862af9990661ae1e7044e94215b50adf0b49713ce580f01a82adaa8c658d6':
        raise ValueError('prior Ops Audit inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if not set(CHANGED) <= expected.keys():
        raise ValueError('unexpected changed source path')
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected Hindi search successor source path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected Hindi search successor source or mode: ' + path)
    if current[PRIOR] != {'mode': '100644', 'sha256': 'f4e862af9990661ae1e7044e94215b50adf0b49713ce580f01a82adaa8c658d6'}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected Hindi search helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
