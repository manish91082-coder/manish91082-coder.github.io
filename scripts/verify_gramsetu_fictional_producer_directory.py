"""Verify the reviewed producer first click successor."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_producer_first_click as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-fictional-producer-directory.inventory'
SELECTOR = 'scripts/verify_gramsetu_fictional_producer_directory.py'
HELPERS = {'scripts/qa/fictional-producer-directory/boundary.test.mjs': '5f99a4270786b675b159488d4c0583acb8314f07761775489e5edc3f3609fafd', 'scripts/qa/fictional-producer-directory/decision.mjs': 'e574232f875eede5bd22630ca7fb15d9916faa58ab0ab2cf68d7c80ae3d656b4', 'scripts/qa/fictional-producer-directory/duplicate.test.mjs': '64bcb610121a550b567f7d7b68b2cb3d4962c462a6b4b442808ed9a9d83b51f1', 'scripts/qa/fictional-producer-directory/fixtures.mjs': 'b02fa722510e66a7be8d8e8ee6de9b030ed42ee9399821964acf0b40af0fcbb7', 'scripts/qa/fictional-producer-directory/render.mjs': 'db8119a100dde0d7122e0d11f6036f2a2e72544d8a1fda5d0e178845fddcda13', 'scripts/qa/fictional-producer-directory/screen.cjs': '6d8dbea4b2f412d0b1f27ff302e426a7d4fa615116569eab3447b4541aa19110', 'scripts/qa/fictional-producer-directory/test.mjs': '2f3c99da49705be7f2aa77b694e037af33015d880ae1d77ae458eced746dabf1'}
CHANGED = {'.github/workflows/gramsetu-rich-shell-integration-qa.yml': '842846702a50090b825877c3b62db996530b859c414307e40cff9320613a925e', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '1926a9ae83a1d568b388cb5384346f47597f22e687089009c6e8a2e995031cbd', '.github/workflows/gramsetu-marketplace-database-qa.yml': 'e0dabe0aff5a89962de91ccdc542b1cd010d9297e4831c27e5e99a09a2b43b73', '.github/workflows/gramsetu-batch-signed-v5-review.yml': '1f024b7d3e55e8e6694535a5d8091837b9c5c1928a73ea9ea9321fffc362f962', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': 'c9744f9fae00cc6246149c17efd98561774ca07c67398232fd3c4f08adc21fe8', '.github/workflows/gramsetu-actor-runtime-closed-review.yml': '8dfae331907210016144f44f049487e82b1dc154237453538519cf5bc67fd29d', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '4a54c0330d9ec06289737e7755ac69d5217d739df06718ec13237612413a22b3'}
PRIOR_SHA256 = '639d54cf2cba970bbe2f7fe0823adde2ff96b4dd1d8fbaa19e073170d2d325b2'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != PRIOR_SHA256:
        raise ValueError('prior split pickup partial read inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if not set(CHANGED) <= expected.keys():
        raise ValueError('unexpected changed source path')
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected split pickup partial read successor source path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected split pickup partial read source or mode: ' + path)
    if current[PRIOR] != {'mode': '100644', 'sha256': PRIOR_SHA256}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected split pickup partial read helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
