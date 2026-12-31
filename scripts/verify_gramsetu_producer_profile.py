"""Verify the producer profile fixture and current source."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_original_overviews as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-producer-profile.inventory'
SELECTOR = 'scripts/verify_gramsetu_producer_profile.py'
HELPERS = {}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': 'b1a9ab687e10484c90190d6a5c96f7af15c954b9ea00ff02b80684cfacb4d922',
 '.github/workflows/gramsetu-batch-signed-v5-review.yml': '7c1f992759e4192f0798e7fc0778e4339afa957ca4790a6c81bc24d2722d5221',
 '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '5b7f49a74125ebbca50ea3b2411fdaa500cd24aa399a221eca44d21f8fb9ed4f',
 '.github/workflows/gramsetu-marketplace-database-qa.yml': 'ec994b4df88d4a2638092ea80b84c2e7285e67bef29643fd4420719459ef287a',
 '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': 'eeee7efb849caa4512706407ffac36e92c2863159c6cd3725009cd0bf600f446',
 '.github/workflows/gramsetu-rich-shell-integration-qa.yml': 'd06f861ec995d8aae3dbf37d6b6822b69e256eb233edf8082fd872b1b9d336f5',
 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': 'd0eb13e27b654a34bb159f2dbe493ab845ec8b62124461f6878beda785a7e934',
 'gramsetu/marketplace/e2e/registration-restore.cjs': '1a29e088b89e1c2dc3bdc85ab9ef7a34b63b671dac07be49bf8e424e323b3ef3',
 'scripts/test_gramsetu_marketplace_http.py': '0ae58b8cf2d4a19197fb414ca7ad0fc2a2d27d02cc9dee1af755774d04023996'}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '8b09efaacaaf2d3e1a86690a3a21d0407bde44630686f092b40fd39e7814a5c7':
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
