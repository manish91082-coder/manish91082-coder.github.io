"""Verify the reviewed customer area preference successor, exact committed source only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_hindi_locality_assertions as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-customer-area-preference.inventory'
SELECTOR = 'scripts/verify_gramsetu_customer_area_preference.py'
HELPERS = {}
CHANGED = {'gramsetu/marketplace/experience.js': '7b3f2ace38cd7b7931bd1aaa150f6474a06086f625ab66d893e635da169eecb0', 'gramsetu/marketplace/e2e/marketplace.spec.cjs': '5edbf4047704ba3a5289400a3a59d3b355f348235ad0256eb0a28a3c43bef823', '.github/workflows/gramsetu-actor-runtime-closed-review.yml': '05918e3962f25624aee7d35ac9f9466655ce10d6c848d9ff98d731fb1348a5d2', '.github/workflows/gramsetu-batch-signed-v5-review.yml': '0f8bb7279f10a581952d5d882ebf35115ba3a70ba4d7adea4ada414604fdb990', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '533196a7fe178cc6a7926342de1981d0235504222b5c6d4a67563054d3ef2d40', '.github/workflows/gramsetu-marketplace-database-qa.yml': '9747bb3998aaa0852c854e01361b820969e20affbd64f711a57de0f70e220afb', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': 'b609d7fe50d9da8533927a3809f3fd4c9ddec9f388aa69e088b8d3c5b4975e73', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': 'a2a9ddabf0ff6336b65b977953bc213e44d505cc06b87ea70d1ed7bfb611d6d5', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '8c2ef463856c02622b44e2eb27c49509d101ef605bc2539b3cf9e3bcc911be63'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '9a6d3f5335020c71bbce4c136cdbadbcbe881b72f51d1cb28d7a190828069a34':
        raise ValueError('prior Hindi locality assertions inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if not set(CHANGED) <= expected.keys():
        raise ValueError('unexpected changed source path')
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected customer area preference successor source path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected customer area preference successor source or mode: ' + path)
    if current[PRIOR] != {'mode': '100644', 'sha256': '9a6d3f5335020c71bbce4c136cdbadbcbe881b72f51d1cb28d7a190828069a34'}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected customer area preference helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
