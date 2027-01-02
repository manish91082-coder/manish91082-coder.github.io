"""Verify the seller and operations suggestion readbacks and current source."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_seller_billing as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-workspace-suggestions.inventory'
SELECTOR = 'scripts/verify_gramsetu_workspace_suggestions.py'
HELPERS = {}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': '0a8fc2eb8d7e7d5e7ff456e125f6c66284d7b7bc0a4ee2a2c979217bb094e771',
 '.github/workflows/gramsetu-batch-signed-v5-review.yml': 'e47cd38a36790ab035778f4ad85e7558a89e07031f3d8c418b44aebe31028abc',
 '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '82af5946f71052371fdf97917663dbe523108626bbaaf6e9de9c2dd05f2879a3',
 '.github/workflows/gramsetu-marketplace-database-qa.yml': '4d6883bb090899850fddb19079efcdab4fbafa1c94264197385eff78213b96a3',
 '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '4b0c06416d2845521826fa78ec4e3186caaef582be1a5cf06e0f3777f2244d39',
 '.github/workflows/gramsetu-rich-shell-integration-qa.yml': 'ad0e0c695b5a5dac15496ad34fff08fe0494bf3df825bcab8ec21c202717e7e1',
 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '97a360df9e1da8335b69300b731bb5fd9a7bfd821d78bbc091525a786da6883c',
 'gramsetu/marketplace/e2e/franchise-p0-restore.cjs': 'd7310cb5d6cdf96807200c9f24af454edb1cd6438dc74ed4e5dee5d7f5537a3f',
 'scripts/test_gramsetu_marketplace_http.py': '132047e1ab4c7e94115540567324a13d95a3019299926a39fd054d743a318bea'}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != 'b5f5b7985c532961282d977208b06673b0a7382acec99202a1dc491c4d569790':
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
