"""Verify exact reviewed synthetic signed-child diagnostics successor source only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_boundary_attribution as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-request-correlation.inventory'
SELECTOR = 'scripts/verify_gramsetu_request_correlation.py'
HELPERS = {'scripts/qa/producer-request-correlation/binding-test.cjs': 'bcd5d00e8569f11dd5438d8a52d3e3b7898fe9f87dc633801e22401d3838702e', 'scripts/qa/producer-request-correlation/check.py': 'a8d60cdc6a5ad67273c8623a88966f1ce7edeb882a71f9d62b5b26e1697e6185', 'scripts/qa/producer-request-correlation/observer.mjs': '8574372f681625b1f3c06e6a46cc8a356f0948ee3aa94a0108e519db25c06064', 'scripts/qa/producer-request-correlation/runner.py': 'c777f4805f95a896ca459adb8ed56e07a2434395a9cb1e2cf720b109b0f2e4d1'}
CHANGED = {'.github/workflows/gramsetu-rich-shell-integration-qa.yml': '03def97a12c2f5287898fe4d8bbd8810a13cba49eb7f4fc32cc7823382291c80', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': 'a5761e9f3d9fd73eca4cf99c0a7e04bd5475cfd9c63af81e1638f22ae1b7b1f7', '.github/workflows/gramsetu-marketplace-database-qa.yml': '6b855d5cbdadb6e81154ad8cad554bcb75597740e765f92325c6e74fd7840d52', '.github/workflows/gramsetu-batch-signed-v5-review.yml': 'cdb41e0f61203e1044adc26afaf6d77e65e3d2ea59365a0ad420fe7b0aa65ef8', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': 'df83b0dba74a3325e21e5ecf7eff312a745902fba3a41217068600ffd3ea5d2e', '.github/workflows/gramsetu-actor-runtime-closed-review.yml': '35b98cb314be4331b3efb8bd5904f7f9449d1d9543567e99cbcb522b60fb7654', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '00073a8a8cdfa90ffaba4fe980d8e66b0c2baed816c9f8f94458dbd996c22b50'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != 'a8ebd821b3781ee94e0cbba5b3208144e016d2cd220eb3a8028973b99cbf396c':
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
    if current[PRIOR] != {'mode': '100644', 'sha256': 'a8ebd821b3781ee94e0cbba5b3208144e016d2cd220eb3a8028973b99cbf396c'}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected producer orders stage diagnostics helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
