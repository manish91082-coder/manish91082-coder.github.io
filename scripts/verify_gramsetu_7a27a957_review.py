"""Verify the explicitly selected successor using the unchanged V6.1 inventory engine."""
import argparse
import hashlib
import json
import pathlib

import verify_gramsetu_reviewed_v6_1_source as canonical

HISTORICAL = canonical.PIN
APPLICATION = 'scripts/reviewed-gramsetu-v6-1-source.7a27a957.inventory'
SUCCESSOR = 'scripts/reviewed-gramsetu-7a27a957-selector.inventory'
SELECTOR = 'scripts/verify_gramsetu_7a27a957_review.py'
CALLERS = {'.github/workflows/' + name + '.yml' for name in (
    'gramsetu-batch-signed-v5-review', 'gramsetu-actor-runtime-closed-review',
    'gramsetu-neon-fetch-request-recovery-review', 'gramsetu-rich-shell-integration-qa',
    'gramsetu-home-cod-postgres17-contention',
)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', type=pathlib.Path, required=True)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    for path, digest in (
        (HISTORICAL, '2d2fd843cdee3f59f389610d420419bcddd2893638aedf62ac2ec7c259946efc'),
        (APPLICATION, 'ed10f1b2f13da18a5e82127ee22cfaa043737eb039ae70db8a777362fa49e377'),
    ):
        if hashlib.sha256((args.repo / path).read_bytes()).hexdigest() != digest:
            raise ValueError('reviewed reference inventory mismatch: ' + path)
    original = json.loads((args.repo / APPLICATION).read_bytes())['files']
    current = json.loads((args.repo / SUCCESSOR).read_bytes())['files']
    if current.keys() != original.keys() | EXTRA or any(
        current[path] != original[path] for path in original.keys() - CALLERS
    ):
        raise ValueError('unexpected change outside the reviewed selector integration')
    canonical.main()


EXTRA = {SELECTOR, HISTORICAL, APPLICATION}
canonical.SINGLE = canonical.SINGLE | EXTRA
canonical.PIN = SUCCESSOR
if __name__ == '__main__':
    main()
