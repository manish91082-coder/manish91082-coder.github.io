"""Verify exact reviewed synthetic signed-child diagnostics successor source only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_producer_orders_reload_readback_diagnostics as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-producer-native-failure.inventory'
SELECTOR = 'scripts/verify_gramsetu_producer_native_failure.py'
HELPERS = {'scripts/qa/producer-native-failure/caller.py': '6a6000f1f5aa5b61ed3d7a31a434a8c6d2879e5c539a45ae68be5e4d357cf7ab', 'scripts/qa/producer-native-failure/check.py': 'df9bc7c165d4b1d096a0929e06c233203be61db435b7e868eac1f379534f5cc9'}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': '1c525058f6e3dc5c6a649b46bb70fa0367787f6450e96b46e27e7880e97d6d98', '.github/workflows/gramsetu-batch-signed-v5-review.yml': '514c8a248db67ba92dd4851572c3a293e2358de14aa1e4619e7b61f9822f2556', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '26af02226be8eb3422243bf8252a590469aac906421e5c7f925434965cc61590', '.github/workflows/gramsetu-marketplace-database-qa.yml': '9eb2b4356df0daf1bc5ae8237fd1f5749afb24569a81932c82ab9170ef5dd24b', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '4f8b6ce6a6ace9031cd2df5ac44a19c1d39f6c4de0b50d69123c47a9d48dd12e', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '4e1a12085dae109ef8965288d2202e5edf19a97a2b0cd08f3c77b9dfa7a67e83', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': 'f9c48e4979c4d0188b1ab3d74a919d152c7950cf2871669176b6612d49f7fb45'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '795d46c696d8552090637c48eae780b93c8654138ab0df034e798436baa3b014':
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
    if current[PRIOR] != {'mode': '100644', 'sha256': '795d46c696d8552090637c48eae780b93c8654138ab0df034e798436baa3b014'}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected producer orders stage diagnostics helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
