"""Verify the reviewed producer orders composer successor, exact committed source only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_producer_orders_readback as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-producer-orders-composer.inventory'
SELECTOR = 'scripts/verify_gramsetu_producer_orders_composer.py'
HELPERS = {'scripts/qa/producer-orders-composer-successor/compose.py': 'd49bcded3eebe44bebc78651b2fd2eebfa7d8e56ad50cd7351ba070ad6ac323f', 'scripts/qa/producer-orders-composer-successor/caller.py': '75d7223dd5dc18785e88ad62b64dfdea91dadf3be2a4b22f6badb3e8e4808f59', 'scripts/qa/producer-orders-composer-successor/check.py': '6cd73ce1116125887a1ad2a955c3c509d2b282a024ac5aba7a7d578045949383'}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': 'ef41d0626c3fb7eb8ae8eec72203a899946c3eff08a8dbaaee1303efa29f84ab', '.github/workflows/gramsetu-batch-signed-v5-review.yml': 'f33685701c06b6a17b36799648b22244e7d1a71d22f046ff3cfcfa0156529493', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '48c2c58687f8d4241bdb752e3d2490a0e3459acfb8a45620712d2cf6885bb34c', '.github/workflows/gramsetu-marketplace-database-qa.yml': 'bf90bdf4b1c721d5e4ac258973dd6147fb375dfdc53b1a372b147409644b6e86', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '47cb9ab698e941d2664f6becf96b8ac4154d2ca2f1a125d1959a1fdd94019784', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '1eca1e5301037fdfa17603ec6b8afaede43417b9b57762d81b3b103f0b0f5371', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': 'd67860247be5aa2462f944a69f684e8b2c1e0c9777046390fd429495c2b88c9f'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '8352a2b8f0c073290badfd7af504e96c21a746ce9e33e4cf97dd014dd18ca0f0':
        raise ValueError('prior producer orders readback inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if not set(CHANGED) <= expected.keys():
        raise ValueError('unexpected changed source path')
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected producer orders composer successor source path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected producer orders composer successor source or mode: ' + path)
    if current[PRIOR] != {'mode': '100644', 'sha256': '8352a2b8f0c073290badfd7af504e96c21a746ce9e33e4cf97dd014dd18ca0f0'}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected producer orders composer helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
