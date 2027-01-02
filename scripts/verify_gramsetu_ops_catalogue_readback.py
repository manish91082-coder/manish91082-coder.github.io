"""Read back the published catalogue draft on the original Ops route."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_ops_application_routes as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-ops-catalogue-readback.inventory'
SELECTOR = 'scripts/verify_gramsetu_ops_catalogue_readback.py'
CHANGED = {
    ".github/workflows/gramsetu-actor-runtime-closed-review.yml": "38ef81e8755a877ee9dd1f1e9d6e0af3080b929b252e447e606c136a8ce9a3e2",
    ".github/workflows/gramsetu-batch-signed-v5-review.yml": "4359b85b9403c1cb7654d41438fb24c9e66f38f4561d42ae26fe1563f49d6a65",
    ".github/workflows/gramsetu-home-cod-postgres17-contention.yml": "008dbc58561535eb092803d061c2d406f3571fcc0dcc5f3090bc5e78b61b6898",
    ".github/workflows/gramsetu-neon-fetch-request-recovery-review.yml": "87811f5c1a8a1a5adee5d42605338c7cd1f3fc97f9a862a9f6156ba1acf99f9a",
    ".github/workflows/gramsetu-rich-shell-integration-qa.yml": "2e2e93bdcefe3d9a279e4f4f4787222574f6147c35ece4519e20d87c46c6937c",
    "gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py": "bbe1985e9ba5e71511ffc20ee231e2edc026399f1ef178bb2a455cf344dab4d5",
    "gramsetu/marketplace/e2e/current-signed-batch-journey.py": "99fc2451cb0345fe5525c9490014ad8937d11ff2dc46aab7e043d1dfa2c17c09"
}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != 'c048cb4e397df26f1ab2b450be1a34975ed4c81f4770a1864cc73c900f510a2d':
        raise ValueError('prior catalogue inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if current.keys() != expected.keys() | {SELECTOR, PRIOR}:
        raise ValueError('unexpected catalogue application path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected catalogue application source or mode: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR}
canonical.PIN = PIN
if __name__ == '__main__':
    main()
