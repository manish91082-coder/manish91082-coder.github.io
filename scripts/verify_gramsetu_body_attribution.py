"""Verify exact reviewed synthetic signed-child diagnostics successor source only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_listing_attribution as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-body-attribution.inventory'
SELECTOR = 'scripts/verify_gramsetu_body_attribution.py'
HELPERS = {'scripts/qa/producer-body-attribution/check.py': '02544792be77dcda56799b0ec2c09cbaba1c1712c166b96167bf5ca7bc032142', 'scripts/qa/producer-body-attribution/runner.py': '6be3e62b8d25bd913a43481fbc4b47123fb5bd0157a80a841ca024d6a0fe93f7'}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': '27359bbad13596c8ee51f6fe9441e605297a8bde1fb42c788247e021f6eb046c', '.github/workflows/gramsetu-batch-signed-v5-review.yml': '35dd8eb497d78726ff806bf6de68f7b960810ac1460f4dd697edeec56a348a62', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '4863fc9e5ccb919732050d85b0edab787ecf91f1d1c9af9999c03830fae550b5', '.github/workflows/gramsetu-marketplace-database-qa.yml': '0890e859235f07b58318ebc706c8c642616be0060082ab986ab773f666003c38', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': 'adae1136ddfab8406e0445261d797c2c8d6795408079bffdcf0ead0eec582c78', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '981f50004e72d6ff7cd4a92dff73d7f81e967b8334000b01bf120229a98bd767', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '3409dbf88c648ebb38b1c8f7a5a2b2ac6b45fe97fa492b128c6cc86566b4a8e9'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != 'd2096319b83fbc9cf0a059f67f3e1c464e34def0ac74761f131966d5b639fd18':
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
    if current[PRIOR] != {'mode': '100644', 'sha256': 'd2096319b83fbc9cf0a059f67f3e1c464e34def0ac74761f131966d5b639fd18'}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected producer orders stage diagnostics helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
