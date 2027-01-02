"""Verify the exact synthetic producer reload gate diagnostic source successor only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_producer_supply_shape as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-producer-gate-diagnostics.inventory'
SELECTOR = 'scripts/verify_gramsetu_producer_gate_diagnostics.py'
HELPERS = {'scripts/qa/producer-request-correlation/gate-diagnostic-check.py': 'e0ffec6ace165ddbac8ef9891d3d9bafdb7130c385cc47e53e81070728d336f3', 'scripts/qa/producer-request-correlation/gate-diagnostic-test.cjs': '28762e416b7d4292e4c7fd0a357f5a43acfcd9c1bd6bfb9d1f8c9678e3ecc4b4'}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': 'ec909c8a7f929369bd66ed8881d055bd4ad51977a1bc46901dbe7f42eb9f2e3d', '.github/workflows/gramsetu-batch-signed-v5-review.yml': '63a93987fa3b613415f3ec0b1cfcc689ed42d448eb292ec55f2cbb8b49c82035', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '7d4af391f5a3af1932dc0ce4e8e59549e8a3ee9d80f32b4ec21ebc03cff7eb11', '.github/workflows/gramsetu-marketplace-database-qa.yml': 'bc35105f177d504ec22336ae438a73bf8ec3176ae4b2d9c79e592254a5852913', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '9fc9eaf6546b6835b47a6ee662698bb4dcf6458567ade22e141e614e498c0a3d', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': 'dab4d3f1c6dc01528b249a702887e155182ae31240a4183fb4f683ba2598abbe', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '6043929b6b88b4e9cb8d33751f9122466983223a93d132e5abb81d87e0b0d68e', 'scripts/qa/producer-request-correlation/observer.mjs': '6f44beb75a6a30b77069b5d90b0ae47f4e4d29c5b15c4fd086db65959093c381', 'scripts/qa/producer-request-correlation/runner.py': 'a9689bbc177466d97cddf9f2933f6f1615bdbf606b8d9633bf1b6156e9e0f56d'}
PRIOR_SHA256 = '3e0c071cdc6da0cb4d9fdab8024898749ab09f315067d8827e146c35bc9033dc'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != PRIOR_SHA256:
        raise ValueError('prior producer supply shape inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if not set(CHANGED) <= expected.keys():
        raise ValueError('unexpected changed source path')
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected producer gate diagnostic successor source path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected producer gate diagnostic source or mode: ' + path)
    if current[PRIOR] != {'mode': '100644', 'sha256': PRIOR_SHA256}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected producer gate diagnostic helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
