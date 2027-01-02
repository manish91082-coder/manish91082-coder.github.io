"""Verify the reviewed split pickup partial read successor."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_split_pickup_empty_read as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-split-pickup-partial-read.inventory'
SELECTOR = 'scripts/verify_gramsetu_split_pickup_partial_read.py'
HELPERS = {}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': 'bdffdaf6897cf4851f1320b79b7b28694bf766ea1b7c3c0d09305c7299a567a9', '.github/workflows/gramsetu-batch-signed-v5-review.yml': 'b62ad2ed80a22d75ca21c0577efaf26b64bf36a4b9ea98909ee6ca81422cc92a', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': 'e898e20e0f97610ddfd1eacc5554e1decf6195c05254bbbce4e48aad0adace6d', '.github/workflows/gramsetu-marketplace-database-qa.yml': '0a12f8e1064e3030bbb4687d7c648b10ab65bce2272384392be983666e1ef4ea', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '67488259c95a57a7dfc3f4d3fda4cc710f6b6eab3f36560d9ef727e7011d3f62', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': 'f45fe3b686b9ad9a684e1c8936abba328bbe1dee604c6a77ba6867daee97b34b', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '353099d760cbdaa22889fa40770e43c3174d42fe6cc300d621cce7abad507c1e', 'gramsetu/marketplace/e2e/marketplace.spec.cjs': '9bbf96c159155036765cfd873695f7bdec1c52ae3166df819d3c8ca6467a2e73', 'gramsetu/marketplace/p0-split-pickup.js': '87524a1c2f245a6d22e1c0f6a6318ccd0831a89ddd2498a1ca8ef0749017fb79'}
PRIOR_SHA256 = '6de4266f14a016326dd2c9405c058e138779e0ed82e26904b240f0347df27829'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != PRIOR_SHA256:
        raise ValueError('prior split pickup empty read inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if not set(CHANGED) <= expected.keys():
        raise ValueError('unexpected changed source path')
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected split pickup partial read successor source path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected split pickup partial read source or mode: ' + path)
    if current[PRIOR] != {'mode': '100644', 'sha256': PRIOR_SHA256}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected split pickup partial read helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
