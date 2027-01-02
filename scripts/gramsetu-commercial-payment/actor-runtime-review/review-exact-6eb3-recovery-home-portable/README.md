# Exact 6eb3 local native TLS recovery and HOME/COD reissue
Source-only reproducibility package. Actual terminal RC0 for both **separate** independent local disposable PGlite/Chromium lanes at exact immutable source 6eb3f10a0b12686c86c6b6815a8db04aa4592bb6, tree f5058fa49b1e730d15738db0b643de56ae9a95f0. See EVIDENCE.json for precise scope, omissions and raw terminal log digests. Exact original closed ZIP SHA256 9a1c7e816183effc46d3e89799bc287f1c0e46365551389aa4019227196cb429; 145 reviewed source assets, 146 ZIP entries including manifest. All default-null release gates preserved; not a host deployment or actual commercial acceptance.

Reproduce from a clean local Git checkout at this exact SHA, run with existing lock-pinned official dependencies (PGlite 0.6.4, Playwright 1.56.1 and matching Chromium headless-shell executable), fresh private scratch and no live credentials. No need to install new dependencies if exact versions are already available. Explicit user/CI environment paths:
```bash
export GS_REVIEW_REPO=/absolute/local/exact-checkout
export GS_REVIEW_WORKSPACE=/absolute/private/scratch
export GS_REVIEW_PGLITE_MODULES=/absolute/pinned/actor-runtime-review/node_modules
export GS_REVIEW_PLAYWRIGHT_MODULES=/absolute/pinned/marketplace/e2e/node_modules
export GRAMSETU_TEST_CHROMIUM_EXECUTABLE=/absolute/pinned/chromium/headless_shell
./run-exact.sh prepare  # no browser or DB run; digest/byte reissue only
./run-exact.sh recovery # fresh separate disposable local database and TLS browser
./run-exact.sh home     # separate local disposable same-source HOME/COD chain
```
The runner reassembles and checks exact closed ZIP, rebinds strictly from existing historical frozen source packages (not changing old packages), compares all derivative fixture bytes and manifest, and denies unclean/wrong source. Fresh local TLS cert/SPKI are ephemeral; only the file path is passed, never a raw session or real secret. No override to actual current source. The two native runs must not run concurrently on constrained resources. Capture terminal output privately and compare RC and assertion stages, not the raw log hash (synthetic runtime dates and scratch paths vary). No raw logs, archive binary, DB, generated cert/key, caches, tokens or credentials included. Existing fixture scripts generate independent synthetic local signatures; no external provider calls permitted.

Important: actual native online HOME fulfillment and mock capture uses canonical SQL in a separate fixture branch, whereas same-order synthetic COD is genuinely connected to current rich buyer and role dashboards. Both full branches roll back. No actual merchant TEST transaction, managed hosted identity, physical delivery, cash, refund, bank settlement/payout or public commerce; no inference that these are operationally approved. No claim these fixtures are the same newly enrolled E02–E09 actor chain.
