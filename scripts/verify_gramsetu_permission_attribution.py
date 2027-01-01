"""Verify exact reviewed synthetic signed-child diagnostics successor source only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_producer_native_failure as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-permission-attribution.inventory'
SELECTOR = 'scripts/verify_gramsetu_permission_attribution.py'
HELPERS = {'scripts/qa/producer-permission-attribution/check.py': '87cb08d91e0f5951533821e6bd5853c0b5e8d9af53ebfeb1ff3410df168b3962', 'scripts/qa/producer-permission-attribution/compose.py': '02e1960e84abac679628b68d8580542547c6cdb23a9ab349c408243c6585ab84'}
CHANGED = {}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '92b91ed89216e39236fc22c3a209a47b516568740e5e9b8cd6a284b5561c10fa':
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
    if current[PRIOR] != {'mode': '100644', 'sha256': '92b91ed89216e39236fc22c3a209a47b516568740e5e9b8cd6a284b5561c10fa'}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected producer orders stage diagnostics helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
