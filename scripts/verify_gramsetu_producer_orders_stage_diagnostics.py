"""Verify exact reviewed synthetic signed-child diagnostics successor source only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_producer_orders_diagnostics as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-producer-orders-stage-diagnostics.inventory'
SELECTOR = 'scripts/verify_gramsetu_producer_orders_stage_diagnostics.py'
HELPERS = {'scripts/qa/producer-orders-stage-diagnostics-successor/build.py': '0fe24d48441363b02c063d7ad052587caa4fa196c7fb850d8e77eb08a737149f', 'scripts/qa/producer-orders-stage-diagnostics-successor/caller.py': 'e2c1777487ad8659d7bfa69ca3928c497e3244758f3406be0eeb2539e6d461c6', 'scripts/qa/producer-orders-stage-diagnostics-successor/check.py': '7d3634c1a1a0fe09a2cb5e8178e568bf75cf6f4152a6cae8d0b829bda0f68e31', 'scripts/qa/producer-orders-stage-diagnostics-successor/stage4.py': 'e0b8ee42314845422bf8c3324d807d1dc15b8a506faf1bc98529c2acdb5b28f6'}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': 'c33d8be7c7d3c6a41fd0f3e128c72c1bde1b5bf3518673880260c4e97b6c9859', '.github/workflows/gramsetu-batch-signed-v5-review.yml': 'e1c7f8cb8158eb86dea5f1cdbf3cf285469e659d015e86a8127e039b4d61b98d', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': 'cb2bd8e612a91e6974f8659bce5e1eafdee69083071e964e8177a4e6a139ae00', '.github/workflows/gramsetu-marketplace-database-qa.yml': '3823aa1271e003f17b3b9f7585f71fe48795f8fa3c3d4edbea027f5aea2f9c3b', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '6c7d352790e753bd4b0568abe249a1ab8be082191427eb80556472dcb2267bbe', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '55d60aac31affed2a423e3873c2b863194dc5afd5505dae3513afb98de495538', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '897e22b3565628f198393d2fe151a026d512fa3772dc718a07f2797c051d045a'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != '5f36c07a366066d4a0cefff4cc820ab0f22e968a44a61be06aeedee58dc72511':
        raise ValueError('prior producer orders diagnostics inventory mismatch')
    expected = json.loads(raw)['files']
    current = json.loads((args.repo / PIN).read_bytes())['files']
    if not set(CHANGED) <= expected.keys():
        raise ValueError('unexpected changed source path')
    if current.keys() != expected.keys() | {SELECTOR, PRIOR} | set(HELPERS):
        raise ValueError('unexpected producer orders stage diagnostics successor source path set')
    for path, record in expected.items():
        entry = dict(record, sha256=CHANGED.get(path, record['sha256']))
        if current[path] != entry:
            raise ValueError('unexpected producer orders stage diagnostics source or mode: ' + path)
    if current[PRIOR] != {'mode': '100644', 'sha256': '5f36c07a366066d4a0cefff4cc820ab0f22e968a44a61be06aeedee58dc72511'}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected producer orders stage diagnostics helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
