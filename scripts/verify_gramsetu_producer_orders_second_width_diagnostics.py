"""Verify exact reviewed synthetic signed-child diagnostics successor source only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_producer_orders_stage_diagnostics as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-producer-orders-second-width-diagnostics.inventory'
SELECTOR = 'scripts/verify_gramsetu_producer_orders_second_width_diagnostics.py'
HELPERS = {'scripts/qa/producer-orders-second-width-diagnostics-successor/build.py': '76ebfc0e9d6cdea9b716e4489f3cb53fcddcba289825fcb9fc5ea928ff1eb2cb', 'scripts/qa/producer-orders-second-width-diagnostics-successor/caller.py': 'c5b6521da2d33f56c41ccccab4018a0e2bb9986ee76eb84c8592a36094cfdbfa', 'scripts/qa/producer-orders-second-width-diagnostics-successor/check.py': '1e4e23dd105ee20cef53d8d1cf1810a7ca193e156694a5f4813c03019ff9dac6', 'scripts/qa/producer-orders-second-width-diagnostics-successor/stage5.py': '6c433a5b8b9a20e88d2cb3d9dd6007e7b6b9e815604c8cb36bfe8c2322ddd5d8'}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': '0338ec061d9a0056dcde2fa45d9b43f35f860788428e08d3b264090bea9f33e4', '.github/workflows/gramsetu-batch-signed-v5-review.yml': 'c1c070779fbe05249177b398b22de70c8d4e97dac957ccae7c4a351ed752b2fa', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': 'f9ccbf880d5b5cc72140dce6db99e360d0278eba309ae84c06880db8387bcd97', '.github/workflows/gramsetu-marketplace-database-qa.yml': 'e0b596676bcc64e2abeab8fe60e25b5cd9516f915060c02d87df816da2f6b2ec', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '7befa753d9a28ebabec2062d66cc1ffe8cd33a8567e0c0bfdfaba5ed7e8f9b11', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '190f62613026d2e4b419a968389cf3dee5324e4731b1a3180a6d1862416fbd19', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': 'a06d0fdb296f6e2d948e90e0e38a4e0c22726e629080156e597e569407d9eaf8'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != 'ef84003e812b7dddf8527362479b24180620276a44546497509083cb41a36ce3':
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
    if current[PRIOR] != {'mode': '100644', 'sha256': 'ef84003e812b7dddf8527362479b24180620276a44546497509083cb41a36ce3'}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected producer orders stage diagnostics helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
