"""Verify exact reviewed synthetic signed-child diagnostics successor source only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_permission_native_binding as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-response-capture.inventory'
SELECTOR = 'scripts/verify_gramsetu_response_capture.py'
HELPERS = {'scripts/qa/producer-response-capture/check.py': 'b31ff25f57ddf6f0081ea9637364551157fc0b469db4ff8d0cde7e0c103f39e8', 'scripts/qa/producer-response-capture/run.py': '90d1841d5952b6e6b05b3c15838d15e6c21d4cd0e953d52f12ec3efd7808e56e'}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': 'a2c9ca120b94b72acdb367ee39aa1d451629806019c64283cabcfcbf1a2e9871', '.github/workflows/gramsetu-batch-signed-v5-review.yml': '6d3e98df8ab3f975e75a211637ff99a3f0c400bad75212cd886ae8658597def4', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': 'bc29effed0aee62b0ef93b47abddea5cbf0d545254108e633cfa687633ec96d3', '.github/workflows/gramsetu-marketplace-database-qa.yml': '243ce197909619e51497b34bc14e0d466171ac6d7912a636428b7a7ec9d59685', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '3a4ea89f644fc8ac28cc98601bc1bdbb49439931c4ebd707779ef52ed81d8b8b', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '940ea4df6de2aaf522f927e8bb652a8cf4d34ba04537d5492bcc8f2c5e644f9f', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '8949b03a295405bb3acb9b8226a2dade7bd2a44b335a1ad383187cdd858cbd30'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '565eaebd9f99127e57326a963fff5b161471a9742496b05578359ff3c477516a':
        raise ValueError('prior producer orders diagnostics inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if not set(CHANGED) <= expected.keys():
        raise ValueError('unexpected changed source path')
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected producer orders stage diagnostics successor source path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected producer orders stage diagnostics source or mode: ' + path)
    if current[PRIOR] != {'mode': '100644', 'sha256': '565eaebd9f99127e57326a963fff5b161471a9742496b05578359ff3c477516a'}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected producer orders stage diagnostics helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
