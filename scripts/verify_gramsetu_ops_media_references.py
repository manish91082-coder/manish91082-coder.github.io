"""Verify the pending media evidence readback and current source."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_partner_coverage as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-ops-media-references.inventory'
SELECTOR = 'scripts/verify_gramsetu_ops_media_references.py'
HELPERS = {}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': '6c4cc618a11ab20961881f8eed5875304496ee576735d0a4d6ec6cfed7a014ad',
 '.github/workflows/gramsetu-batch-signed-v5-review.yml': 'f9a0d11534bd6945e8ff76a10379d94f13469acfd4ad2c7129aeb5a44d1cff6f',
 '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '0678210504b60afa07b5aa46a0f6dd36e8d09b25ea6e2f791399828b7b8a2e29',
 '.github/workflows/gramsetu-marketplace-database-qa.yml': '47a3ebc00a8cfcdadc78bd403d4b8a0fc7126903dffb8f21fe27b5f6dded1a4d',
 '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '5739ed746981c2ac567f60e5bf6dde96a36763b6a12b88b3ddfac93cf19d26cd',
 '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '81abe458ebf52b4d67d93a6fd74b25ecc61a3c6d9532cfacfb391083752a100c',
 'gramsetu/marketplace/city-variant-evidence-fixture.js': '5b17dddf53335bbd61e6fed5e4bbefc3ea09e5c107d5ac7c36a196d3faed97d1',
 'gramsetu/marketplace/e2e/city-p0-variant-evidence-restore.cjs': '143ae2c6e7f730e004d3f45f523462fb14468de5981f5fe242c7ac836f30558e',
 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '77e1cacbdb6b4f21cf9283b365c854d30c44b0a0384983de07df922fc4a0563b',
 'gramsetu/marketplace/experience.js': '5987af6e3e6739e13e4e3c2939da2a59177287b54407ed6fede8ad339e51bac3',
 'scripts/gramsetu_city_p0_draft_site_http_test.py': 'b0a91186da23f0c1f012c3462f6851f7e9ae19d6230d8d12d5f1026d0fbb23e5'}
def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '4337cff18b38014249b30a215ca96e08c5a134d35c753c3dd6aa261a9ad9b427':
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
