"""Verify the reviewed split pickup empty read successor."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_split_pickup_receipt_type as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-split-pickup-empty-read.inventory'
SELECTOR = 'scripts/verify_gramsetu_split_pickup_empty_read.py'
HELPERS = {}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': '35b17ad8165399c3f49c6c700fea07fc59f57e8b59759e25c130bcf106fbbc38', '.github/workflows/gramsetu-batch-signed-v5-review.yml': '608f34cbf5650fbfbdcfd9f28b0dcd4d4aadbf58cc4da85214d7e5fa29e05563', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '3983cb5c362286b8d133eef19cef3fe4f67b60d47743e98d5cef46727d33f3f0', '.github/workflows/gramsetu-marketplace-database-qa.yml': '145042567f173427dafccd685dec382607e526c8f0b2ac96254deeceffc6fd92', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '854e4ffee79f75b4a4be23a56d287bac109196a472ee38b3962d5e285f19c4d5', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '86846b9349583a109510e6baa48dac17d5d38bcc297e226784c387ed56a30bc8', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': 'd4f23aebd31d9acdc1ee1b0ea51fc96930afab727c66620aa9db3014ba6211ee', 'gramsetu/marketplace/e2e/marketplace.spec.cjs': 'ca005b54027c80c5437f3aa9a5a61b3d42b3f4ddf8db22ea204dd0470e456601', 'gramsetu/marketplace/p0-split-pickup.js': '8f0386718f91a6468641ed9801806dfacb6908d669bf6cebc210f478553257a6'}
PRIOR_SHA256 = 'ad87634a843cbc3f1544f9c5163ddb4d2103a1c637a7401e1e10e766887e99f0'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != PRIOR_SHA256:
        raise ValueError('prior split pickup receipt type inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if not set(CHANGED) <= expected.keys():
        raise ValueError('unexpected changed source path')
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected split pickup empty read successor source path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected split pickup empty read source or mode: ' + path)
    if current[PRIOR] != {'mode': '100644', 'sha256': PRIOR_SHA256}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected split pickup empty read helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
