"""Verify the customer offers and producer intake readbacks and current source."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_scoped_capacity as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-original-overviews.inventory'
SELECTOR = 'scripts/verify_gramsetu_original_overviews.py'
HELPERS = {}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': '49605c7ca76ee91238a000c41ac02052ca631789f1cbd0d730019fff629e74ed',
 '.github/workflows/gramsetu-batch-signed-v5-review.yml': 'dad8e9ea7bd6b21226f006bfc2d30a65d2468c7ec82e0961832d94fe4e9fdf5f',
 '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '62d2c7a9b10ffba09d13da07f79cc0cd5a8ed3e82b22bffb5053b8e3fc8bda56',
 '.github/workflows/gramsetu-marketplace-database-qa.yml': '5c8241bc2b170ed12d93d49b4d81ac5f038baaf544a3f1f65933c31a961f01a0',
 '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': 'adeeec65bd47b29ceb7ba84fdb0a42c494904d05060623fefcace4a103a11df7',
 '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '071a2737a2a97ed035abe045547d7573ba16b819b562d5f36955d7fb6288dc38',
 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '29b0253c0879b7e863028246228ce34092efc574266f5b3803ddbd597bda1395',
 'gramsetu/marketplace/e2e/franchise-p0-restore.cjs': 'ea145b3f4daaaaeb20f38968eac41ff6105cabb78d2d98a2d835fe689569fb56',
 'gramsetu/marketplace/e2e/registration-restore.cjs': '87350289598d547aa012990c901c472a97acfb389c0534157b5d6d2af71aa247',
 'scripts/test_gramsetu_marketplace_http.py': '47dfc76b9a3e70dd6084323b858d2094c77b758b57d92deba6dcd4b6a3986cb3'}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '37c0eeca3b3134d275393077aa1035d63c1c6533790d4f7477eb80bba5ba7942':
        raise ValueError('prior delivery inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected joined diagnostic path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected joined diagnostic source or mode: ' + path)
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected joined diagnostic helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
