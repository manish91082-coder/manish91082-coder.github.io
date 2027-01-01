"""Verify exact reviewed synthetic signed-child diagnostics successor source only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_response_capture as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-listing-attribution.inventory'
SELECTOR = 'scripts/verify_gramsetu_listing_attribution.py'
HELPERS = {'scripts/qa/producer-listing-attribution/check.py': '4d01da4f93c10d3c60ba11e66c0bffbdc7f99ba38c63c85644274ebcaac81511', 'scripts/qa/producer-listing-attribution/runner.py': 'a884ecae7a9bcb83aea567d9621a8619b8a50ae002b7d97527b30c2d95168437'}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': 'cb2ff2fb42d65285f6b04f0a4e4551c9c64b0e45077cdb05766a67eb12f94134', '.github/workflows/gramsetu-batch-signed-v5-review.yml': 'bd30902612cd1cbde5239e2e47bdeea195a25a3a1a4e0c9b41198087b8561519', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': 'ea3c56f2b972fdb24e4f6c37a9ce77bdc2aa5e0c3a38e1f3d7d22c973f8cccaa', '.github/workflows/gramsetu-marketplace-database-qa.yml': '02e3eda2540035d0b3830922e235ddd841604fcb847a520e2b0c2f560006f82b', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '69f229e2fca73734218d39954f723f7153811bfa56905d7393e0f20703aa5f77', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': 'efa3e1008446479271367f522995e35d82f7e819d2f62d5da4302cfc01c33ed1', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '45e310f5acbd08c46787d460db2582ec56c42987bd0667ac94da4b1ea9cfeba2'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '9b79deba0bbe79761d01694cbfd181f8f12e524019d2a174ab9bbfb6a24f41bd':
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
    if current[PRIOR] != {'mode': '100644', 'sha256': '9b79deba0bbe79761d01694cbfd181f8f12e524019d2a174ab9bbfb6a24f41bd'}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected producer orders stage diagnostics helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
