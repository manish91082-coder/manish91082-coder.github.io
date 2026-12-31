"""Verify the producer verification readback and current source."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_producer_verification as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-producer-verification-dispatch.inventory'
SELECTOR = 'scripts/verify_gramsetu_producer_verification_dispatch.py'
HELPERS = {'gramsetu/marketplace/e2e/producer-verification-dispatch.cjs': 'e6bb14230e84757e1c3ec6629610c5f35314ce618f27d609fd5712226b1ed779'}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': '4618f5458fbe76000aab892ff010ba30dfcd2b97e1cddba850ffa2e56560edb6',
 '.github/workflows/gramsetu-batch-signed-v5-review.yml': '689a624ce6a5c6e758ca92f49729402ca50b14db367ea5f0bd6efc06412a3166',
 '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '05a6be2df75034f462c6ba7810f9a3fbc6ecb4aa1918144a8e98b9b6023e306c',
 '.github/workflows/gramsetu-marketplace-database-qa.yml': '1a84ba7e9a225b76901d5f2f88fb53bdf6461f98d93b62974d65bd421987ebe0',
 '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '2e1d6d8cd679f67a1fa7071a0fefbe96e6d44aeee2fa81007cbc6c62b9965586',
 '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '7538ff5588c0a2cdf8a207eebf37a65428db7c16b3517d3fa77179ce0d52bd7c',
 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '08dd9fe378902aeefe2a5551ea576c6096b20e68ed9b838bfbcd70211f4844b7',
 'gramsetu/marketplace/e2e/registration-restore.cjs': '3b2681fe252037fd68e232eec38c42c99b58c69bcce84b5af7f6778bc2ca5727',
 'gramsetu/marketplace/experience.js': '00ef444debdbd91a214cbcaf972c26dc717798c147c2da7a60a9eef168a90b6a'}
def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '341084200a8c5a4542b756521a20c193a79603351352cfca64c0ad3e5d5893e5':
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
