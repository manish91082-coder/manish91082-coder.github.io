"""Verify the pickup review event history and current source."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_ops_media_references as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-ops-audit-history.inventory'
SELECTOR = 'scripts/verify_gramsetu_ops_audit_history.py'
HELPERS = {'gramsetu/marketplace/e2e/ops-audit-row-format.test.mjs': '1eb902ab94ffb4c948983aaffe7aba784f2555c840bbfe88a6b10d8ebece13be'}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': '482eaf797e0c954ea14b87a72eff93807f8d918d9afc8a1c6d1fc33d6bfe36b2',
 '.github/workflows/gramsetu-batch-signed-v5-review.yml': '623ee38cfeff4970d9ade7dd803722a9a62f06678796dc19826e16ce040e34c4',
 '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '751ce7245c04d0953877b3ca66fe2284d06b062e4ac09d5f7cf95d8742f6e9a3',
 '.github/workflows/gramsetu-marketplace-database-qa.yml': '3c58a49c7c8dbc2a2b0ae33467ddccbfe6a9bcd907c50b480697e4b46ce3c9fd',
 '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '236de5e79380e0c578ced1f71d47888f4f7c60bc40e342f0da60caf79146db98',
 '.github/workflows/gramsetu-rich-shell-integration-qa.yml': 'b01fad96ea3704c6f2a93eccf0e93f42b76b003a7d8d7aebff5867ce4b56b097',
 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '2732f462923f2bcdda8db5b88347b2577d2fd53bb529a465d1b50d6dcb3dc747',
 'gramsetu/marketplace/e2e/pickup-finance-restore.cjs': '500afa495437f7f0e63f0d1279523b039a7bfe55978973b1d3c60774ee3a8a67',
 'gramsetu/marketplace/experience.js': '982dd5b68dd9efa0c375f5d41a4106f89d1d65814b6b76d79cbc6af4ccb9f583',
 'gramsetu/marketplace/pickup-finance-fixture.js': '55274fa8c979fc2d038f32c665d71022e2562203f308d074a56516d4295e8af7',
 'scripts/test_gramsetu_marketplace_http.py': '6d12e8b5f698633383a43b34dff153de7034aff6180bd6435432720ea4722d02'}
def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != 'e9220b0014824f026f67fa6019648f41352836ae3ad0939031af67970655b0b8':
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
