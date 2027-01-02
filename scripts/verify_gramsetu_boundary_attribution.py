"""Verify exact reviewed synthetic signed-child diagnostics successor source only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_body_attribution as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-boundary-attribution.inventory'
SELECTOR = 'scripts/verify_gramsetu_boundary_attribution.py'
HELPERS = {'scripts/qa/producer-boundary-attribution/c12_compose.py': 'ed5b1843cd4a1d2f10376a493a347c57756143a9742e6ba4f4341c6d4d8037aa', 'scripts/qa/producer-boundary-attribution/check.py': '429fdfe9f5ba62928fc7400105dd46b547377716f32c0ee9c83f6dcf2a5ff210', 'scripts/qa/producer-boundary-attribution/runner.py': '5a1023bbe8774473f63cfcb46776beb471080cb279e9ccd12c0bb7828cda37bd', 'scripts/qa/producer-boundary-attribution/transform.py': 'b1cdc3b68f11f010e618eea1921f9f4cb1952a029731993ddb38c7bd226b92e9'}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': '4412ead97b85aa183e6bd1ae28ed19967edea50e1f2004ed687ecfe4b58d40db', '.github/workflows/gramsetu-batch-signed-v5-review.yml': '7d32b114ccb6fa02ff13be6c5165c8b8b496715c143e59f58d16de0a651d5647', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': 'c92a79314c48c2d2fd9576f8acf09c45fb62e27413c37b47fc3d139fa6e7cbcb', '.github/workflows/gramsetu-marketplace-database-qa.yml': 'ae70c4e463f9cca33060074787ce5b7a0a25fe3a02c852f6e2fe223a5e9df302', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '9e3a1d902990c38e058e9fdb4a3b396d091901317062cd42964922585c69ec27', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '04467a14a8b348a61accd9da30e1fdbe7f66f5be667580e6666e3ecfd06de247', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '42671c21f8ee27f86e99393ed52648bf13f656e8d2d3f2c6366faabfacfd9ec4'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != 'e99cd402c72c1d2363c308f530a6ebb37602ab4bd524cc2484410e9d03e461f0':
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
    if current[PRIOR] != {'mode': '100644', 'sha256': 'e99cd402c72c1d2363c308f530a6ebb37602ab4bd524cc2484410e9d03e461f0'}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected producer orders stage diagnostics helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
