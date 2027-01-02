"""Verify the partner capacity and operations demand readbacks and current source."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_workspace_suggestions as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-scoped-capacity.inventory'
SELECTOR = 'scripts/verify_gramsetu_scoped_capacity.py'
HELPERS = {}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': '43968085c78e5963a1a9edcb7b4fa0c8cb88f139057612e3e7b0197e86237b1b',
 '.github/workflows/gramsetu-batch-signed-v5-review.yml': '1824d8fe1d30c386ace03645b6af57959beea96578231b1f3ceeb63d9f89713b',
 '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '01fd7de831af595cec1484635f74db50c391591372255101b8ddebfffce58cc6',
 '.github/workflows/gramsetu-marketplace-database-qa.yml': '8c65a4889f3032f8909bf295b0b0cf529cde4e88814f32496842cfbb53f93ead',
 '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': 'a4ac867f31be2e37b07186f5aad9f6d80331eb2e37156217ffa108c039ebb97c',
 '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '1496e0a5ecbb4ff63baa000c65a5dd255ef02ac83b5cfe8a0a0f11e6599290dd',
 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '69a0ffd766c7f362908d408de88f439721098bf0ea1342fdeed5887874b04166',
 'gramsetu/marketplace/e2e/franchise-p0-restore.cjs': 'd0aa281b9943cde287da8f0e5eef35bbe9d48ac5666681bf1d6a9fd91576fc71',
 'scripts/test_gramsetu_marketplace_http.py': '98270a0d6dabd25d0e8cbc7ff1f1132424796830b6ef4b59b4d40c49f3780db6'}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '7f4ae5842eab354341b4c19a21d68469d069754ec6a3434ca8cef198f888f8d8':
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
