"""Verify the reviewed buyer food warning recovery successor."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_wholesale_quote_recovery as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-food-bag-recovery.inventory'
SELECTOR = 'scripts/verify_gramsetu_food_bag_recovery.py'
HELPERS = {}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': 'ea952680f3d60c25a5888a5254916504486870bfa61775aad1408cf8fea78d22', '.github/workflows/gramsetu-batch-signed-v5-review.yml': '49a42ad42fbe6bfab72aa7cd656d9c40a21a594705e17d497ab92c2f7d0e8d5e', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': 'eb225e4f88aaa4a243cc8584a7a4378bbc92b3df65ce166d05b682cddf035a69', '.github/workflows/gramsetu-marketplace-database-qa.yml': 'c791fed88404b4b49c2c4d5acde325d6ae014c2c7a5c68e5b0939f5f9349e970', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '2369817d849e00c6e6555907239e2ba69b7121c6f23ef175bc39e7b9adaa588b', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '6a07e5611e22fb0d096860550650990b19f8f94ac117a5612115eb5374cc6dfb', 'gramsetu/marketplace/city-commercial-buyer.js': 'e1b4920dfaac673774b8ed8737b88f3b4e503a49b1c818087e6722c5b3148799', 'gramsetu/marketplace/e2e/city-commercial-buyer-restore.cjs': '01a3d7a01380d9f09a8592b6d80321f37de6574ebc06446928aeda6f2018f550', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '4d74df72a82dc7e3f6ad667fe3b9a98195c1e1815a4bff12067507e550893fcb'}
PRIOR_SHA256 = '0ea8ec471c4cebe9b6a56b549735279a7a1168d784bf36980e8ed65d41ca6e58'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != PRIOR_SHA256:
        raise ValueError('prior wholesale quote inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if not set(CHANGED) <= expected.keys():
        raise ValueError('unexpected changed source path')
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected buyer food warning recovery successor source path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected buyer food warning recovery source or mode: ' + path)
    if current[PRIOR] != {'mode': '100644', 'sha256': PRIOR_SHA256}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected buyer food warning recovery helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
