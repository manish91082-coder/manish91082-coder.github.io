"""Verify exact reviewed synthetic signed-child diagnostics successor source only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_permission_attribution as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-permission-native-binding.inventory'
SELECTOR = 'scripts/verify_gramsetu_permission_native_binding.py'
HELPERS = {'scripts/qa/producer-permission-attribution/run.py': '967c3905709a2bdcd642500df23768c581c0cdc0e44694f3ce2f22fc22fe6cb1'}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': 'b8876812aa5d5f2c9894fc0f634921189d4fd20711af8b6ee01f888c03918dd3', '.github/workflows/gramsetu-batch-signed-v5-review.yml': '380192909da50ea57f7991680c6df351e9313e79c9afebb1eaeb29e0ca80d8e4', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': 'a09fed756d5df1e05cfdba1988f6efc9788ea0c86866af6a86ab686c1c72298c', '.github/workflows/gramsetu-marketplace-database-qa.yml': '6755d80d21f51d6b186b45013f4dc8f20086331f3de99d3ad6c07720b006338d', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '7b371ca8c7c7d7fe074e8fa9495e8cd16d6901ebae3f888ba0dac95a49e52f60', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': 'a960e08537ee2b25a54e29e938c56a84373ffe19bda1cce7963364429c75a3e4', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '055a20d84e14906371e53acc1a9aa16bfb87d4b5d459fefba355e7e07a191812'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '2113cad65fee43de6d5d073abad55830424eb64996607192382e6d9b64225750':
        raise ValueError('prior producer orders diagnostics inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if not set(CHANGED) <= expected.keys():
        raise ValueError('unexpected changed source path')
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected producer orders stage diagnostics successor source path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected producer orders stage diagnostics source or mode: ' + path)
    if current[PRIOR] != {'mode': '100644', 'sha256': '2113cad65fee43de6d5d073abad55830424eb64996607192382e6d9b64225750'}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected producer orders stage diagnostics helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
