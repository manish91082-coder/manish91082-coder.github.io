"""Verify exact reviewed synthetic signed-child diagnostics successor source only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_request_correlation as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-producer-supply-shape.inventory'
SELECTOR = 'scripts/verify_gramsetu_producer_supply_shape.py'
HELPERS = {}
CHANGED = {'gramsetu/marketplace/dashboard-readonly-summary.mjs': '6da5169ce1f15f01c693f4c844a42aa909070d3fa651e5795e3b34e2606dc909', 'gramsetu/marketplace/e2e/dashboard-readonly-summary.test.mjs': 'cb07c5455d0f02270339941f6bf79baf041007b8d36b3a2d2dd3665b445cda03', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '8c48cee94a93efa4d10c5b061568cbeb98d4d71efd1f662f06b7078b524e6b20', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': 'e478c5ab9470b50f3c39132a293efde9184aea4fb571646c3b70df84ee80c87f', '.github/workflows/gramsetu-marketplace-database-qa.yml': '3ea1375ac9e1910fb782dd937a8798468c938cbe7b409d7a7e3d63130d5531a1', '.github/workflows/gramsetu-batch-signed-v5-review.yml': '63f674f04709c1867722e8c7e1de4be5f5fbb34d91d4c915cc257d5185b95411', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '98072f03e906e6a2c79d9a0fd1d364d1d9b00730cfd92aaa35acbde6ac785ea4', '.github/workflows/gramsetu-actor-runtime-closed-review.yml': 'b8f24d7c97604070351382d944570e77bb564f80cf66cbaf87bace2583bfb0de', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': 'cf496ee2b5c9ecedc39e60887d87c34d59114b4480f5f313195272745a1141cd'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '42ff06592396bc2f37913c41701aa1fbffc89d440c121b5b383dcb13b7b5e799':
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
    if current[PRIOR] != {'mode': '100644', 'sha256': '42ff06592396bc2f37913c41701aa1fbffc89d440c121b5b383dcb13b7b5e799'}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected producer orders stage diagnostics helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
