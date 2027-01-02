"""Verify the joined-child status diagnostic and current source."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_customer_address_support_readback as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-joined-child-status.inventory'
SELECTOR = 'scripts/verify_gramsetu_joined_child_status.py'
HELPERS = {
    "scripts/qa/joined-child-status/caller.py": "bd8d4eb3112a0075b8fce7feec9f9776a34b1082dff54525179b5df90ad1054b",
    "scripts/qa/joined-child-status/compose.py": "009dea9595861ee2299beb6a723dbb45cee182cafb7e591fac455751a076145a"
}
CHANGED = {
    ".github/workflows/gramsetu-actor-runtime-closed-review.yml": "4b7ecf3035aa4435ce091ba2b8236af4e2d9e5791035fbf90e5b960065b2d5c2",
    ".github/workflows/gramsetu-batch-signed-v5-review.yml": "4df59163775e5f80d3fee1631e8cf33baca8b5663ef84acde46a71eec4642022",
    ".github/workflows/gramsetu-home-cod-postgres17-contention.yml": "10064a3cff4c7b0f4b46b6b739fbfcf947156c2708f88e434b15e7e301dd9e37",
    ".github/workflows/gramsetu-neon-fetch-request-recovery-review.yml": "7b6a1c98a7a9c0c5d2be830cdf1d8dbd3c03fa2b157c81c64c26a3f7aa5614c1",
    ".github/workflows/gramsetu-rich-shell-integration-qa.yml": "0bd3c003b08bd67f47d7aa7b80a6a2648321ec93e484dda3ca6ce65341ca5f57",
    "gramsetu/marketplace/e2e/current-signed-batch-journey.py": "2b8a2498bcaa4c5240a999b19d535c6dcd487a375424acc5108e16fff2d6a38a"
}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != 'ea0134044256c379ff7f09ac8cd2232b5767b9babbab32228a0261c54dafa204':
        raise ValueError('prior catalogue inventory mismatch')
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
