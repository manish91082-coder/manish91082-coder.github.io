"""Explicit directory completeness successor of the reviewed directory recovery source profile."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_directory_review as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-directory-complete.inventory'
SELECTOR = 'scripts/verify_gramsetu_directory_complete.py'
CHANGED = {
    ".github/workflows/gramsetu-actor-runtime-closed-review.yml": "6b1a4a98a392a4e5319bfb266037c5c44403e8eaa21a524cfab4701521f0e0e0",
    ".github/workflows/gramsetu-batch-signed-v5-review.yml": "59fe621bf3e1f4b8eda1252d17a2fecf947072f7cd5476457be9ed11b9b6384a",
    ".github/workflows/gramsetu-home-cod-postgres17-contention.yml": "232e02ec2dc04d5aea8c3373253bea9fb599922f3bbfe0766c9a4ef91df89a25",
    ".github/workflows/gramsetu-neon-fetch-request-recovery-review.yml": "b1d3c46c4a23b07ea84729c128a11feaa7d19053843d3440c0002d408d7efc19",
    ".github/workflows/gramsetu-rich-shell-integration-qa.yml": "81136b9696c1e83c3dbf7c0b73facfe8378aff6fde363ce5c3dd4b7d37de8638",
    "gramsetu/marketplace/e2e/current-signed-batch-journey.py": "c7e26930326701b70f5afd2403678f30364c6838d7aa238ca99a4b23c9c935de",
    "gramsetu/marketplace/experience.js": "75e35d2a6963bc8f4a69bec4bbab40eb98d72ed34f517605d2d826b144e82691"
}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '556a5e865144ddd5519fccdf7a73978ecaff9d6516deab995966ff06def7c1ca':
        raise ValueError('prior directory recovery inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if current.keys() != expected.keys() | {SELECTOR, PRIOR}:
        raise ValueError('unexpected directory path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected directory source or mode: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR}
canonical.PIN = PIN
if __name__ == '__main__':
    main()
