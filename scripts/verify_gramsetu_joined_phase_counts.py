"""Verify the joined-phase count diagnostic and current source."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_stock_lot_identity as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-joined-phase-counts.inventory'
SELECTOR = 'scripts/verify_gramsetu_joined_phase_counts.py'
HELPERS = {
    "scripts/qa/joined-phase-proposal/caller.py": "b3a711ac4282c70ed7ba71292c61ba0f1a9182c1f5c9ba6e1fe300aaf42c2dff",
    "scripts/qa/joined-phase-proposal/check.py": "72d7a7bf1a5fd414954bf1883878dc0325cbdfaa8d117ee63efc50a2e834045a",
    "scripts/qa/joined-phase-proposal/compose.py": "900a1b5f2209fcfb307a9cb5da365a634a83b746ca9f2021bead9edb3938d779"
}
CHANGED = {
    ".github/workflows/gramsetu-actor-runtime-closed-review.yml": "d03037e977b1a28dc183a3c755396acfad35bb0ef4e5f7a5722f93665f53fbb1",
    ".github/workflows/gramsetu-batch-signed-v5-review.yml": "15cc4e6e538c38da7eb35a0c815f251d9823962816e03f356008f9aa55292782",
    ".github/workflows/gramsetu-home-cod-postgres17-contention.yml": "db56e0b7b8a2b1cd6124e4f112de3869d3e6326cce1538419091f169f8603147",
    ".github/workflows/gramsetu-neon-fetch-request-recovery-review.yml": "cf66ad314cc427b3aa0be3574db35e438ecf2376e8bfa293a57228a6c5cc4608",
    ".github/workflows/gramsetu-rich-shell-integration-qa.yml": "7ccc0dda1a890bb58501b139cdbcd6262f087c4a54978be6dd2590036842f27d",
    "gramsetu/marketplace/e2e/current-signed-batch-journey.py": "eafe2222f575a0e00c33ce7502bf6be7d443b6d100b4883a68284a7cb51432ab"
}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '8ad097741c77b2ef6c269f5db7c7b36ebe5d9fca81f9af08b7e206cacad8edbd':
        raise ValueError('prior stock identity inventory mismatch')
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
