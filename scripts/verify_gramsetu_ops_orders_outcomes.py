"""Verify the counter order readback and current source."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_counter_teardown as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-ops-orders-outcomes.inventory'
SELECTOR = 'scripts/verify_gramsetu_ops_orders_outcomes.py'
HELPERS = {}
CHANGED = {'gramsetu/marketplace/e2e/franchise-p0-restore.cjs': '95cbb71ecb62245638f2148be02a46c3fad2ec75f79a575ea7c8a2a7003a35a5', 'scripts/test_gramsetu_marketplace_http.py': 'd91b95efe3ac0c6c66c229627563a76ff948014a9792e926c56c185f624fa53f', '.github/workflows/gramsetu-batch-signed-v5-review.yml': 'd536d451a487273f7a1f1893ba8864c7e3561578f4d44b0fdfde2dfa3658248c', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '59bfcec10bcad5a16a85b0f931e2762204dc90f236a181e670d7897e698dcf14', '.github/workflows/gramsetu-actor-runtime-closed-review.yml': '5c987b976b008cea1159d84e73fe077e29de220053f09d1c89f959fcbf661834', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '1cc53b843b5a7bbe18a33faab7f512b4afb5f70750b09c82c92823a1444e018f', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '88efd044e8d8f8a246e806bc61144085c555178cf54120eee9e0e19e309fd346', '.github/workflows/gramsetu-marketplace-database-qa.yml': '465a08ca5a19efa01a75a620596f6796735a07421867d50af486810d24996d2e', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': 'cb08acfe5c9cfcf3568dd14fb12b3e70bc285f75705bf5999bba450e4845f8c5'}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '9041070cb8b4d64d64565bdc0e60ea4bbcadc48ae8ec5a0b93d12ed448b2919c':
        raise ValueError('prior delivery inventory mismatch')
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
