# GramSetu pending-address lifecycle V3 – detached source-only review

This is an isolated synthetic review, not an ordered production migration, public route, deployable app, or live approval. Do not register these SQL files in the canonical migration chain or mount the UI in the marketplace. Existing 0168/0235/0245 and earlier proof artifacts remain unchanged.

## Reproduce
Use Node and Python 3 (Python cryptography AESGCM available), an existing offline installed PGlite 0.6.4 / Playwright 1.56.1 dependency tree, and the pinned Chromium Linux headless-shell executable. No dependency download or service provisioning is performed. The source root needs the exact historical 132 canonical files, 0205–0245 review files, and pinned Python fixture/adapter files; it may be a read-only export, not a Git clone. The dependency roots contain package.json and the already installed node_modules for their respective tools; they need not be in the source root.

```sh
sha256sum -c SOURCE-SHA256SUMS
export GS_REVIEW_SOURCE_ROOT=/absolute/path/to/pinned-source
export GS_REVIEW_PGLITE_ROOT=/absolute/path/to/pglite-dependency-root
export GS_REVIEW_PLAYWRIGHT_ROOT=/absolute/path/to/playwright-dependency-root
export GS_TEST_CHROMIUM=/absolute/path/to/pinned-headless-shell
TMPDIR="$(mktemp -d)"
export TMPDIR
trap 'rmdir "$TMPDIR"' EXIT
node verify-native-status.mjs
```

Missing explicit environment inputs fail closed. The runner checks exact canonical and prior migration bytes, baseline manifest, helper source and dependency metadata/binary pins. It materializes exact Python helpers and the dependency-root-only adapted PGlite adapter in a private temporary directory; no mutation or dependency installation in the frozen source. Both temporary database and helper directories are removed by the runner. The original V3 proof hashes and exact transformations are preserved in PROVENANCE.json; only runner and browser dependency path resolution changes, plus the newly derived portable adapter.

## Actual execution evidence
Actual portable native/browser replay exit 0: exact 132 canonical + 41 closed review migrations, original profile verifier unchanged, both detached write/status schemas default closed; temporary role grants only inside rollback synthetic fixture. Chromium desktop 1440 and mobile 390/320 actual explicit consent, encrypted native create/replay/edit, current owner-only metadata and exact unknown-result lookup, committed recovery vs absent remains unknown, fresh separately admitted owner session reload, existing pending root selection/revoke, duplicate unresolved root denied, foreign lookup indistinguishable from absent, wrong role/tampered/expired/revoked request denies, no browser persistence, actor-switch clear, no checkout/payment. Fifteen native revisions (nine encrypted, six revoked), all twelve canonical table digests including existing confirmed address and synthetic historical order snapshot sentinel unchanged; same canonical ₹30 pickup quote; rollback removed all temporary grants and test records. No real HOME order provenance proof for the seeded sentinel; not a claim of PostgreSQL17 concurrency, real provider, actual managed login or hosted service acceptance.

The fixture uses only conspicuously synthetic QA data, controlled session provider and test-only independent dual-signed role/session admissions. It never returns plaintext address, ciphertext or fingerprint from status. No actual private-address review, approval or real data. Missing exact status is UNKNOWN_NOT_PROVEN, never rejected; absent prior noncommitted attempt after reload cannot be reconstructed without a durable attempt journal. One unresolved owner root per signed profile prevents duplicate mint if the prior write committed. Actual private retention, cross-profile/key rotation recovery, independent review to new canonical address and exact commercial host release remain gated. This source-only review contains no data, credentials, logs, browser binaries, repository checkout, ZIP, or database.
