"""Verify the reviewed producer first click successor."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_split_pickup_partial_read as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-producer-first-click.inventory'
SELECTOR = 'scripts/verify_gramsetu_producer_first_click.py'
HELPERS = {'scripts/qa/producer-first-click/check.py': '19c64b9b9dd1f2defd89c65699292136cfda548a230e78d11fd82b648830c78b', 'scripts/qa/producer-first-click/diagnostic.py': 'd146fb23771ad84091ed237240e45142c12357c3ddff72427b5a4bf01b8cac9b', 'scripts/qa/producer-first-click/held-diagnostic.py': '7c69bbae4c066989aee7efb8011196edd1d004f4113b0a3850ed453ac884c44b', 'scripts/qa/producer-first-click/run.py': 'e43bc7230e25c322eb9275a0c3ce32089aa0fc74ed7094323ed40c35701756dd', 'scripts/qa/producer-first-click/sink-controls.cjs': '2f2d3556691247e6e1a21e8ef5e244396b6a576236ea8775231574286113ee0f'}
CHANGED = {'.github/workflows/gramsetu-rich-shell-integration-qa.yml': '84b31b899f3128d0bb12ba1bd11eea4d0be93708b818e59f47f4079c18faaa53', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '22f5723ffaa99798b2d3f304e7272b0645d181a77ae961744ac11daa49df11a7', '.github/workflows/gramsetu-marketplace-database-qa.yml': 'f8c7f46e4a280635d9a3ed47f3190ae1ad141c18461dd891819291e11f1e3125', '.github/workflows/gramsetu-batch-signed-v5-review.yml': '65e1d5ac063be5fb3ee9d10389ffb9bdbd29020fb31be9731b25cebd75e580a8', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': 'ea4f44d48b2a769ccd5fcad41387e38b7fae8e18a0678cb343af5423a2cc2f9c', '.github/workflows/gramsetu-actor-runtime-closed-review.yml': '8e1679ff2781af81df6d67dddd382a379d7b964fab8760eefe7f3ec0ac896c0d', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '6b2ccd21c73645ada6e10c44608ae27179138e052016e09d4863457a6b19fc97'}
PRIOR_SHA256 = '1d02d953dce72e746dd77bef6a7109c06ea6e70376c86fd9ca5adaf2525cc966'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != PRIOR_SHA256:
        raise ValueError('prior split pickup partial read inventory mismatch')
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
