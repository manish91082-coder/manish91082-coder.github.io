"""Verify the reviewed producer first click successor."""
import argparse
import hashlib
import json
from pathlib import Path

import verify_gramsetu_producer_first_click as previous

canonical = previous.canonical
PRIOR = previous.PIN
PIN = 'scripts/reviewed-gramsetu-fictional-producer-directory.inventory'
SELECTOR = 'scripts/verify_gramsetu_fictional_producer_directory.py'
HELPERS = {'scripts/qa/fictional-producer-directory/boundary.test.mjs': '5f99a4270786b675b159488d4c0583acb8314f07761775489e5edc3f3609fafd', 'scripts/qa/fictional-producer-directory/decision.mjs': 'e574232f875eede5bd22630ca7fb15d9916faa58ab0ab2cf68d7c80ae3d656b4', 'scripts/qa/fictional-producer-directory/duplicate.test.mjs': '64bcb610121a550b567f7d7b68b2cb3d4962c462a6b4b442808ed9a9d83b51f1', 'scripts/qa/fictional-producer-directory/fixtures.mjs': 'b02fa722510e66a7be8d8e8ee6de9b030ed42ee9399821964acf0b40af0fcbb7', 'scripts/qa/fictional-producer-directory/render.mjs': 'c9e87a64471e0f2440ea60907cc84f23e42220c6828ab54d56484920fc03d93e', 'scripts/qa/fictional-producer-directory/screen.cjs': '679bc8a102abe8fe052dfb0213c8342d9dd0cf85716492ae804e385c3a45853b', 'scripts/qa/fictional-producer-directory/test.mjs': '2f3c99da49705be7f2aa77b694e037af33015d880ae1d77ae458eced746dabf1', 'scripts/qa/mixed-issuer-child-attribution/base/worker.mjs': '0f1c014d71d5fbbf38b2917cbc2b07481cd1400db1c42800ce0f1bac19bb5f09', 'scripts/qa/mixed-issuer-child-attribution/candidate/README-DIAGNOSTIC.md': '7f88754799d97d933d773d6647360a299b294f207ec182933a1293ca30ee10fb', 'scripts/qa/mixed-issuer-child-attribution/candidate/README.md': 'fc70f0ad84ea21f498b49ea1ae5383ad7a6a0b6e2119eb14fb83575da2a6ef75', 'scripts/qa/mixed-issuer-child-attribution/candidate/SHA256SUMS': '159baec7fe82cb0fd06e6dcbccc8fced2a26fba0e70b895683d7da092c7b8aab', 'scripts/qa/mixed-issuer-child-attribution/candidate/attribution.test.mjs': '80c77bfcd53304b9b4f19ea3c41395fbb5e16b8115abe3a0b8b8ef504ed71ba1', 'scripts/qa/mixed-issuer-child-attribution/candidate/fence.mjs': 'ba83d8311c367873737f45735a54560aefb1e2c5c00e6a8eef3360a80f0597f5', 'scripts/qa/mixed-issuer-child-attribution/candidate/qa-diagnostic.mjs': '756d0228ef43750dafdd5ded56b041bbd9ee414b76013762cf7ae2b7b26b4ff4', 'scripts/qa/mixed-issuer-child-attribution/candidate/test.mjs': 'c0e6e65eb0c7e602bb995611cd6f22be4e8ad31931abb95c4d5dca543147d42e', 'scripts/qa/mixed-issuer-child-attribution/candidate/worker.mjs': '615bf89a495f7948924341018fb2b9e0faa60ac0cfee5935c3ca734328c82d02'}
CHANGED = {'gramsetu/marketplace/experience.css': '958d17f4170263d548b845c68f5a1f87ded47ff5c1f93c1b2f68994f80a0bde6', 'gramsetu/marketplace/e2e/rich-city-search-scope-restore.cjs': '1d8b9f326bc49b9792b30810edd90460c526aeb8e35a269794f147a4e750c205', 'gramsetu/marketplace/app.js': '5589d9dd829b94968590be8000f8d50727799968797140089feac04cae825b94', 'scripts/qa/producer-first-click/check.py': '7a8d6ecb5d428974792413a52402e10d48dba1d9b984ec7c7789c6ae2b131fed', 'scripts/qa/producer-first-click/run.py': '3b9ad7e14f4db7044fca880b18b3914c8890580da310821a37f4eb070ec109e4', 'gramsetu/marketplace/e2e/rich-city-seller-payout-schedule-restore.cjs': '18ba7fcc3cdf36b9d38790c746d6cfafdd1c3284b7b69edecaee8fda6ba9f67a', 'gramsetu/marketplace/rich-beneficiary-statement.mjs': 'cf8f8ffd12a76e2efe73793026fad10f57968f1607d21aeffa6051d66c92e48d', 'gramsetu/marketplace/e2e/rich-city-saved-address-v15-restore.cjs': '7be93dc15efa94cd0f668f2320e90473c938e6951646ddcee041301c9ed1d927', 'gramsetu/marketplace/rich-saved-addresses.mjs': 'd7e944b79a75691b1f7c4c0738c114e991aa38e2cf6d50c81319be0afa48a707', '.github/workflows/gramsetu-rich-shell-integration-qa.yml': '123e883a17810b2147e4de3ed7c6d22db34814e5a045cb7fbdfa9e899c5558b2', '.github/workflows/gramsetu-home-cod-postgres17-contention.yml': '1926a9ae83a1d568b388cb5384346f47597f22e687089009c6e8a2e995031cbd', '.github/workflows/gramsetu-marketplace-database-qa.yml': 'e0dabe0aff5a89962de91ccdc542b1cd010d9297e4831c27e5e99a09a2b43b73', '.github/workflows/gramsetu-batch-signed-v5-review.yml': '1f024b7d3e55e8e6694535a5d8091837b9c5c1928a73ea9ea9321fffc362f962', '.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml': 'c9744f9fae00cc6246149c17efd98561774ca07c67398232fd3c4f08adc21fe8', '.github/workflows/gramsetu-actor-runtime-closed-review.yml': '3eaeecf54d480ba4ee9775427b61e951c9adeacb559597c1e555548188a9bd52', 'gramsetu/marketplace/e2e/current-signed-batch-journey.py': '4a54c0330d9ec06289737e7755ac69d5217d739df06718ec13237612413a22b3', 'gramsetu/marketplace/city-commercial-buyer.js': 'e59b94f87e53b6939e153d74948127e3ba337cffc6192a1e966e72e25715c172', 'gramsetu/marketplace/e2e/city-commercial-buyer-pack-validation.test.mjs': '5b3a60c534f212ed4b1da2ddf347edf2ceac72790967917dc1953f200c0dcda0', 'gramsetu/marketplace/e2e/city-commercial-buyer-restore.cjs': '45617c37aa719a63ded1e07068991d8b51dd283a16c2b63a05a83d7218b817d6'}
PRIOR_SHA256 = '639d54cf2cba970bbe2f7fe0823adde2ff96b4dd1d8fbaa19e073170d2d325b2'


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
