"""Franchise application readback on the grouped catalogue source profile."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_catalogue_readback as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-franchise-application-readback.inventory'
SELECTOR = 'scripts/verify_gramsetu_franchise_application_readback.py'
CHANGED = {
    ".github/workflows/gramsetu-actor-runtime-closed-review.yml": "148e8a05a57081148d64c559b1691ee488dac42cadfb978104b9c713ac1061d8",
    ".github/workflows/gramsetu-batch-signed-v5-review.yml": "829d9956182245a90ea1a24d5b5ad8149639c34ed364aef418b57ad801580542",
    ".github/workflows/gramsetu-home-cod-postgres17-contention.yml": "9399426968760e315da1ca52729127f54fde92f5011ff0d93161a89d309d06a0",
    ".github/workflows/gramsetu-neon-fetch-request-recovery-review.yml": "27a1f519f669f757099866dd0fbd887c62a54f0dcb81e0cbc96051b0329667aa",
    ".github/workflows/gramsetu-rich-shell-integration-qa.yml": "ee20a40a3a60fad769f68e8b017ac804e890d573b4dcd6d2948c3e55a5d95e87",
    "gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py": "f40078c7b0e73e9922d24a8f0a3eaef986f67702efb26a158075914f1195e66b",
    "gramsetu/marketplace/e2e/current-signed-batch-journey.py": "87faa6efe6813e7b9b66bf59bb39ee52860af7cf0b09f9cead1124015065d5d3"
}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '74222067ea1951278e5584e9a8d4a4c26756c0291c9a34ecdd3de8e70a3332bd':
        raise ValueError('prior catalogue inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if current.keys() != expected.keys() | {SELECTOR, PRIOR}:
        raise ValueError('unexpected franchise readback path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected franchise readback source or mode: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR}
canonical.PIN = PIN
if __name__ == '__main__':
    main()
