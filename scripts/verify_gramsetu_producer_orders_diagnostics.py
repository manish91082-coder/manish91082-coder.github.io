"""Verify exact reviewed synthetic signed-child diagnostics successor source only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_producer_orders_composer as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-producer-orders-diagnostics.inventory'
SELECTOR = 'scripts/verify_gramsetu_producer_orders_diagnostics.py'
HELPERS = {'scripts/qa/producer-orders-diagnostics-successor/caller.py': 'e34cb7bdfe70fce501b78a8417978df48369d54b79b00d72d8af3db89aed1710', 'scripts/qa/producer-orders-diagnostics-successor/check.py': 'adbd8b4f4f1e0327bf5c6f7f94b9f05260b1e784be37e9017a45574df1ccfdb6', 'scripts/qa/producer-orders-diagnostics-successor/diagnostics.py': '73f503e0e3e083778f22e09922de1ab6a33d237b8977ce3ab9685f15e7758f8b', 'scripts/qa/producer-orders-diagnostics-successor/transform.py': 'd1a74ceb25687f330b82c55f08684d13521c561bae4ffee7ef7c8f55e366fa75'}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': '329b182ce8f4d13efeace01dbc59c8197dbf4200ec0594c20acd59b6adbadcdb', '.github/workflows/gramsetu-batch-signed-v5-review.yml': '405b1a4e6d0bffc706f4efafd04680671ec0bd89df3c65cb091d9eac7be40fb1', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '14064a779ef461c3a49b2214f82eed2d02de2d4532412d39b37e1674839050f5', '.github/workflows/gramsetu-marketplace-database-qa.yml': 'eb8065e58d54d66812b9bfb7ace9e47e27e456be5839231f71280c36a7cefced', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': 'e9f761a8766c0c1cd876c25768e89e3bde287fc9d3d46e294bca58db2a32d682', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '9d15859c0294cd57f132eed225540cf75d50256c0e6738498691a9821f9597e6', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '638c68d2a5e8b8e3826fb0832b696803af977741de619e299be355e71393c920'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '26e5e385ad5770db7d88cfd2118a20f30e061b0b02bf977510439d9cfe0dd487':
        raise ValueError('prior producer orders composer inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if not set(CHANGED) <= expected.keys():
        raise ValueError('unexpected changed source path')
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected signed diagnostics successor source path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected signed diagnostics source or mode: ' + path)
    if current[PRIOR] != {'mode': '100644', 'sha256': '26e5e385ad5770db7d88cfd2118a20f30e061b0b02bf977510439d9cfe0dd487'}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected signed diagnostics helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
