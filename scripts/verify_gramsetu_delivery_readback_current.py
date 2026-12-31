"""Verify the delivery application readback and current source."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_joined_phase_counts as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-delivery-readback-current.inventory'
SELECTOR = 'scripts/verify_gramsetu_delivery_readback_current.py'
HELPERS = {
    "scripts/qa/delivery-application-successor/caller.py": "3e1cb6cdeb2d45baeb197f9520ad39d317e21e87c2786138e32026aee8c3c2ca",
    "scripts/qa/delivery-application-successor/check.py": "7fa514edd3e7fec7b33a33cd927749c5784fa25dd1854ddfd35bb1ed2d567b38",
    "scripts/qa/delivery-application-successor/compose.py": "9ccc4e23265eff08d422cde576b54999e8e8a4843fb37a73d5d73ee85fae8cd5",
    "scripts/qa/delivery-application-successor/insertion.txt": "545685f6293576e7024fc8c49e791f5498fcaeda9add51634a408c2e1c1b2b3c"
}
CHANGED = {
    ".github/workflows/gramsetu-actor-runtime-closed-review.yml": "488bf15a4cd37fd31f5d5bc3d5f36750e6905272b012f8099a8f24da481b1162",
    ".github/workflows/gramsetu-batch-signed-v5-review.yml": "b7ce84e55235d299ff8dd4c252f9607cca8656da3ddae2aa373c43b9e0f24c4f",
    ".github/workflows/gramsetu-home-cod-postgres17-contention.yml": "5ca6391f8460b1f8e4982a78f7f60156521c8e0cc26a63406092a5afa9bcce0e",
    ".github/workflows/gramsetu-neon-fetch-request-recovery-review.yml": "f3ae2f09ba23a183a791db6c60f76dc4f5b3d7b46cc6a2e32e54b92b35c55018",
    ".github/workflows/gramsetu-rich-shell-integration-qa.yml": "fecff4602392f9d25c9f0c5667a4970a6c15a0cb30698e00784475115360993e",
    "gramsetu/marketplace/e2e/current-signed-batch-journey.py": "1387a1ae769d0983c9f2571c49e3bc5bdab8e774e9c1a7a8cc3cf5b802ccae6a"
}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '56b2bd128075a760e4aea72187976fd5c3242112fb3a2bd83354226196305a1f':
        raise ValueError('prior joined-phase inventory mismatch')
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
