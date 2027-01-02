"""Verify the counter order readback and current source."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_delivery_readback_current as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-counter-order-readback.inventory'
SELECTOR = 'scripts/verify_gramsetu_counter_order_readback.py'
HELPERS = {
    ".github/workflows/gramsetu-marketplace-database-qa.yml": "69bf9462637978ed86170457a4022d20e185cbb848a53faec5c93afa989aadde",
    "scripts/test_gramsetu_marketplace_http.py": "dac9571a87633aabed9bc6aef96a2f952747ecd094c2dc8300d331ff11250235"
}
CHANGED = {
    ".github/workflows/gramsetu-batch-signed-v5-review.yml": "ab2a4aafb509c192245a01eb5d44e363fededb3653a0628c43a3283f8108b9c9",
    ".github/workflows/gramsetu-home-cod-postgres17-contention.yml": "eb609c76548358317cccb4102ed3d2a20ad5d5e692162d5cffd7f771b4748729",
    ".github/workflows/gramsetu-actor-runtime-closed-review.yml": "4db233916e2f36e7682dd804f9adc26074cf805d887661751714cc3b1eca42cb",
    ".github/workflows/gramsetu-rich-shell-integration-qa.yml": "0ec3a374150b80cc561cd02ffa895ff3ca9edfb82141174f8a95295198bce2ad",
    ".github/workflows/gramsetu-neon-fetch-request-recovery-review.yml": "d943c8c0b7607ca2d8495b8f6416f3c0c822efce7fac9be43bb30e83f53aa4bb",
    "gramsetu/marketplace/e2e/current-signed-batch-journey.py": "65fd39f547f2dcd21b9c5d4bafa59f90a4a7d3f29d3f6a0c10a4b3dfcd42454f",
    "gramsetu/marketplace/e2e/franchise-p0-restore.cjs": "deb43a4115124a2b3c4ef088c018eb1a1de7f715f933fe356acdc4fddfc74d8b"
}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != 'f349f84159d948ac9f7ee3c3d0a65b28bd1d12ad567afa4a87f2bcc6de896933':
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
