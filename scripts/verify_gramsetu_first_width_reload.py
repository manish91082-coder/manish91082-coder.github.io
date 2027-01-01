"""Verify the reviewed first-width reload successor."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_split_pickup_hydration as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-first-width-reload.inventory'
SELECTOR = 'scripts/verify_gramsetu_first_width_reload.py'
HELPERS = {'scripts/qa/producer-request-correlation/first-width-reload-check.py': '21c75b99044fd259344decfd5c6c91075b6512c071d7ca6a0231055c083eb980'}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': 'e1708c91259088a97d3f3eb2e779a6bc0251fce5c28eca67dd8b93754c92c6d9', '.github/workflows/gramsetu-batch-signed-v5-review.yml': '930a253f2f8e7c51a402a9890f6c21558b4b93e90698213973fb41609a2eb1db', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '4b6c597ae37d7cd415d897fc1174b593a9a6a7e495b5fce102af19c96a111834', '.github/workflows/gramsetu-marketplace-database-qa.yml': 'b425b148b381ff1e775c253ccc4032353ffb4affc4a4abc8701625e9e4d62306', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': 'c0cbe9b10a1d084c960877609de52d1ffcaf69f9de6927ffe13a5749d9ea090f', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': 'ecd1b04ac5e7d2e11fd83030f936650e9ff3b59c6e4d2333d61c22fce3986fa8', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': 'bc80b5c586f35c3eb67547af5427afde9bbf79030490fd053e07cb4b818c5221', 'scripts/qa/producer-request-correlation/runner.py': 'b3072f2ce7240b57f37046e9cdc90a7408bcc8134f0a0c81c839614f38d6711a'}
PRIOR_SHA256 = '98ac69a42d50b9d76a38ef92e74a614a669ef1a2918d8b9d5d9cf61b1d99dfef'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != PRIOR_SHA256:
        raise ValueError('prior split pickup inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if not set(CHANGED) <= expected.keys():
        raise ValueError('unexpected changed source path')
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected first-width reload successor source path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected first-width reload source or mode: ' + path)
    if current[PRIOR] != {'mode': '100644', 'sha256': PRIOR_SHA256}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected first-width reload helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
