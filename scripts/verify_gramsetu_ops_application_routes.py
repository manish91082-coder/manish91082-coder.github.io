"""Assigned operations verification and partner application readbacks."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_catalogue_applications as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-ops-application-routes.inventory'
SELECTOR = 'scripts/verify_gramsetu_ops_application_routes.py'
CHANGED = {
    ".github/workflows/gramsetu-actor-runtime-closed-review.yml": "c887405aa1998714c69582320ce6c93be695e597435b279a8addf35d027234fd",
    ".github/workflows/gramsetu-batch-signed-v5-review.yml": "c57084537de7cbd8a84789d0e110396447d27e4e0837916074275b8dd4f55a3b",
    ".github/workflows/gramsetu-home-cod-postgres17-contention.yml": "4f87bbfbff778ae55a0fa92050d75b066f52cdb909ea019ffe4f0a8ef9b1630f",
    ".github/workflows/gramsetu-neon-fetch-request-recovery-review.yml": "05f639fcbffd6020bc860a22d91c48a986f5fb4e76ace78c1d7953f490ac27ee",
    ".github/workflows/gramsetu-rich-shell-integration-qa.yml": "2a09eefe7c5967b1305a96b5bb97ae04e1b3bf57915c0338b86ad06d3eddcb08",
    "gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py": "046ede151275948cc7af3ca78c251e53fdbcae8fb02a9616d99335991d6c9058",
    "gramsetu/marketplace/e2e/current-signed-batch-journey.py": "77be1d9652ee9a9fe342fb4309f8f34638604dcc5386fbdb854907481873259e"
}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != 'f34ae5ec6fabdbd8c5d49e201f655c9f25b2140ea65ae079a88f429edc2dc321':
        raise ValueError('prior catalogue inventory mismatch')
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
