"""Verify the reviewed Hindi district locality test assertions successor, exact committed source only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_hindi_locality_display as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-hindi-locality-assertions.inventory'
SELECTOR = 'scripts/verify_gramsetu_hindi_locality_assertions.py'
HELPERS = {}
CHANGED = {'gramsetu/marketplace/e2e/marketplace.spec.cjs': '622384f6d9b582fd41160489219a86e3f1b6bf56ee378bec5f1b1f6d03c1aa9a', '.github/workflows/gramsetu-actor-runtime-closed-review.yml': '7ff40d3eb50fdbb105d7729114ade668f6439ae85d27160afa094ff66f783e9c', '.github/workflows/gramsetu-batch-signed-v5-review.yml': 'cdb985800b7e4f2837091b11965a2e3128ff0d748dfd0376323b520548532d0e', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '738e479f757e3dd9761839bfe79ac3540dbd0068dca91ee5ab1d1d8f203f2dac', '.github/workflows/gramsetu-marketplace-database-qa.yml': '5e86331076dc250c622d7868f8bbd2932493405c43410d73c53d0018fc879b2c', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '3efa3ab32e98fc859f401d49c9c74a30aba71e751f85631083eac4eb58ffc7b3', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '4858603b18f6b79dd256cebe1e6a77102e39a17ef1560986dd33eb8a57e7ebed', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '6ae58629ab366576bd1c3684d4a7100e050a7e624dfbb1dbc308bdbd534060d9'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '7cb2dbf954206c1a874f800941827731ab9ba05b34dfe6481117a4de2c845a0f':
        raise ValueError('prior Hindi locality display inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if not set(CHANGED) <= expected.keys():
        raise ValueError('unexpected changed source path')
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected Hindi locality assertions successor source path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected Hindi locality assertions successor source or mode: ' + path)
    if current[PRIOR] != {'mode': '100644', 'sha256': '7cb2dbf954206c1a874f800941827731ab9ba05b34dfe6481117a4de2c845a0f'}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected Hindi locality assertions helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
