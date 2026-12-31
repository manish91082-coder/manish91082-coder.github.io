"""Verify exact reviewed synthetic signed-child diagnostics successor source only."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_producer_orders_second_width_diagnostics as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-producer-orders-reload-readback-diagnostics.inventory'
SELECTOR = 'scripts/verify_gramsetu_producer_orders_reload_readback_diagnostics.py'
HELPERS = {'scripts/qa/producer-orders-reload-readback-diagnostics-successor/build.py': 'a55378b915d5ade8f6b217af0f142de9e3158986313c11d437a8313d53283a17', 'scripts/qa/producer-orders-reload-readback-diagnostics-successor/caller.py': '71e5d894b388c425bbe39144a925c5db370d29fe7d0707f987e229520a2ba71d', 'scripts/qa/producer-orders-reload-readback-diagnostics-successor/check.py': 'ec9f1d2016be19fc88963210c8ded45201d32fa1a32840ca2af20ce453f59c04', 'scripts/qa/producer-orders-reload-readback-diagnostics-successor/stage6.py': '74ae354c323a83ed213b355fe87245b9a3dd3be294177771c4d7ae44a51aaf68'}
CHANGED = {'.github/workflows/gramsetu-actor-runtime-closed-review.yml': 'c9c3bf7da66696e8f8c96adab18de8702b736fa1a22233713a25effb2bb1b101', '.github/workflows/gramsetu-batch-signed-v5-review.yml': '01137d45d7aa26c5679df693fa34d3d3e7bb96626939d31c67caa9207e6abd6f', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': 'd8cec823522875c65e0f54fe334ac7735676dfb68aa37eb3a2b103e5cb378921', '.github/workflows/gramsetu-marketplace-database-qa.yml': 'aad49382cd50a1fe475b04c1c05a6d6e047c30df9cc979e8d96751d05bdc1c25', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': '22845950c9c3e9862d2493b77781e9847da20abe582a7d2369ffd98b1a3b674d', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '8aeb7418c09d5c0053e26eba2a72c527a89dc4e98a2d4fecf2d71774ea4679d5', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '891121f440b342e452544f3283ccd78bd0ed22a04894bf26d9454db1596cf231'}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    args = parser.parse_args()
    raw = (args.repo / PRIOR).read_bytes()
    if hashlib.sha256(raw).hexdigest() != 'bc88f945660219f768694bc114b8d685feec4800db07a64afd415bf0694b359d':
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
    if current[PRIOR] != {'mode': '100644', 'sha256': 'bc88f945660219f768694bc114b8d685feec4800db07a64afd415bf0694b359d'}:
        raise ValueError('unexpected prior inventory source or mode')
    for path, digest in HELPERS.items():
        if current[path] != {'mode': '100644', 'sha256': digest}:
            raise ValueError('unexpected producer orders stage diagnostics helper: ' + path)
    canonical.main()


canonical.SINGLE = canonical.SINGLE | {SELECTOR, PRIOR} | set(HELPERS)
canonical.PIN = PIN
if __name__ == '__main__':
    main()
