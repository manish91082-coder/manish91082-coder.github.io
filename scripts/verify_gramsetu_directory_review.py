"""Explicit directory recovery successor of the reviewed storefront source profile."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_storefront_review as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-directory-source.inventory'
SELECTOR = 'scripts/verify_gramsetu_directory_review.py'
CHANGED = {
    ".github/workflows/gramsetu-actor-runtime-closed-review.yml": "dac1a5081ef8be231c130d0a37c431fef8fa0aa3e9c91fb78de1df1b0067f4fa",
    ".github/workflows/gramsetu-batch-signed-v5-review.yml": "986a7572151fb393eb65157a3e303b3afc81860a1381c60950f8442812030ed7",
    ".github/workflows/gramsetu-home-cod-postgres17-contention.yml": "ae25dd229e467b71682730ebc1d7b24d45c968ee5e758d0aa5ef998e2e5ad485",
    ".github/workflows/gramsetu-neon-fetch-request-recovery-review.yml": "df1fe1b8f1711bd8fac89991c116d646652806bb614d92c602565b87e623fe93",
    ".github/workflows/gramsetu-rich-shell-integration-qa.yml": "dc5234bee4cbcbb456f64d5313d58c74e8d6e0a79eed46cff873afaa460e47fb",
    "gramsetu/marketplace/e2e/current-signed-batch-journey.py": "33a411102b22902be234c91c330cb17dc5b3a56114e52e20534eb89d1f2354fb",
    "gramsetu/marketplace/e2e/marketplace.spec.cjs": "8952a1ae734c77d70070b9780ec729b1a683833bf24659918fa4875415bccaee",
    "gramsetu/marketplace/experience.js": "31ca9e7378a25e5dec761d489a5b0ebbac82aa2d765c68011573bf55c18310f3"
}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != 'd866f6ee55eb57de635bb026c22915e3556bd084f2f8394887c1c2c4ba935f20':
        raise ValueError('prior storefront inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if current.keys() != expected.keys() | {SELECTOR, PRIOR}:
        raise ValueError('unexpected directory path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected directory source or mode: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR}
canonical.PIN = PIN
if __name__ == '__main__':
    main()
