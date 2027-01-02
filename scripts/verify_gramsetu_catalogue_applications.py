"""Producer and seller application readbacks on the franchise application profile."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_franchise_application_readback as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-catalogue-applications.inventory'
SELECTOR = 'scripts/verify_gramsetu_catalogue_applications.py'
CHANGED = {
    ".github/workflows/gramsetu-actor-runtime-closed-review.yml": "92a508d53604da86e3f32e0ec5b97c9e1789c6accc613678b2948d93f2a366a1",
    ".github/workflows/gramsetu-batch-signed-v5-review.yml": "41d21a3c5a4fbf14c3477f7982888b0e81ad6b2a2ac9c33360bd83dbb07bb473",
    ".github/workflows/gramsetu-home-cod-postgres17-contention.yml": "cd2e5f719ecd042ee8984431f1f0f4be9c0d3c1c86eb796abaa9588a8ab5849b",
    ".github/workflows/gramsetu-neon-fetch-request-recovery-review.yml": "e56b0123e8f7b1eed92f49f0e5e3235d6e97aff747d99accffc02e3c5c7ad0b8",
    ".github/workflows/gramsetu-rich-shell-integration-qa.yml": "01d0861ac7fdefb8d7959a09c6926dc2c0388f3c75e1da5fd586174f84ea293a",
    "gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py": "73547a064e31fb7e188ede482eeb8f97be226dfdd7f233c96ce42ead49f06979",
    "gramsetu/marketplace/e2e/current-signed-batch-journey.py": "8a531de7b30e2c87b74975b2769b132d9155984114420c08be03b22af63b4085"
}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '9e0df8f65a04a4e6e64d8579d1da6e46a4389abe5b062957914d84e0459bb734':
        raise ValueError('prior franchise inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if current.keys() != expected.keys() | {SELECTOR, PRIOR}:
        raise ValueError('unexpected catalogue application path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected catalogue application source or mode: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR}
canonical.PIN = PIN
if __name__ == '__main__':
    main()
