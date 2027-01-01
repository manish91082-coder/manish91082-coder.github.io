"""Verify the reviewed wholesale quote date and keyboard recovery successor."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_producer_gate_diagnostics as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-wholesale-quote-recovery.inventory'
SELECTOR = 'scripts/verify_gramsetu_wholesale_quote_recovery.py'
HELPERS = {}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': '61a24209d2cd9fc007bbdf515ba39f94bb28d98d6fdbd421e0aca04271d9b459', '.github/workflows/gramsetu-batch-signed-v5-review.yml': '033fd0b03a678cb1f5e2e275d07da731abe3aed9e5e704d3bd95519bffd7f6bd', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '41f0e39027d76c5392ace043b2db10be6aea9396949c5cbaf0a2ba946ded2705', '.github/workflows/gramsetu-marketplace-database-qa.yml': '8c4ba237beaa55d639838e610c01df1d8470b088a88c82df7fcc8a7283742c8c', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '86e6a09b63e027fc91bc5011c2b9d02a73f0fda5953593952e120b2481ed34b1', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '667040bc0a3db1771a4f55de7c05d1b7f3af80240ede211bcbc43633ad9832fe', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': 'ffda24fcf7b88db9aea3855e41a9e1fbdf5b68847f405c9db2258155c8b30a46', 'gramsetu/marketplace/wholesale-rfq-fixture.js': 'b24d33db3b6585117579d0ad4835f081b51b1654ddac6cc9e61aae4951c3b0c6', 'gramsetu/marketplace/e2e/marketplace.spec.cjs': 'a2cfbb8797d746a3a184c78565794d6f49e97567948ab58e3dd9d696ea876325'}
PRIOR_SHA256 = '52a8a608a05e9245f080ba8460d1fbee41aa1165bbc717c781808a7ececed7cc'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != PRIOR_SHA256:
        raise ValueError('prior producer gate diagnostic inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if not set(CHANGED) <= expected.keys():
        raise ValueError('unexpected changed source path')
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected wholesale quote recovery successor source path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected wholesale quote recovery source or mode: ' + path)
    if current[PRIOR] != {'mode': '100644', 'sha256': PRIOR_SHA256}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected wholesale quote recovery helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
