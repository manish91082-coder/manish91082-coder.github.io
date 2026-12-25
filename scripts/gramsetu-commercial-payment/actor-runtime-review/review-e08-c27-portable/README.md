# Portable E08 c27 controlled TEST review

Source-only recipe for the frozen E08 browser and durable-commit proof. No real/test hosted credentials, private customer data, logs, database archives, ZIP files, caches, or installed dependency binaries are packaged. The untouched ORIGIN-SHA256SUMS is the complete original frozen package inventory (including hashes of privately retained logs; the logs are deliberately absent). The original browser harness was changed only to resolve and verify the supplied Playwright module and explicitly selected local Chromium binary. No UI, payment, route, SQL, gate, or fixture semantics changed.

Base commit: `c27ff918b2b34c17dae3c031d73fb3840ea9b86b`. SOURCE-PINS.json lists exactly 217 tracked source paths and SHA-256 digests, including the 132 prior canonical migrations and exact 0205–0246 review migrations. Runner retrieves each source blob from the existing local Git commit (no fetch, checkout or network), verifies every byte, stages only those sources and the reviewed detached overlays/fixtures in a new private temporary directory, then removes the stage and all disposable databases. Original cash component `7dceda8d7ee75b0777b44f9ee110743b41d069d868963c88349709db95321b33`; exact rich v4 binding `5a271c6826a632e2bfd92e1ea8c1c8cdaeccbdd6db32bffd3b6e5486502b3cc9` are source-pinned. The canonical fixture file SHA checks are maintained in the frozen verification scripts.

## Prerequisites
- Local canonical Git repository with the exact c27 commit already present (CI fetch depth/commit preparation must include it; the recipe does not fetch).
- Node.js 22+ (local evidence used Node 24), Python 3.11+, Git; no Python package installs.
- PGlite 0.6.4 from the c27 actor-runtime-review package lock; Playwright 1.56.1 and matching Chromium 1194 installed by independently authorized CI setup. The recipe validates both explicit package manifests by name and exact version; the Playwright loader resolves the same manifest from the package and loads that exact package. Chromium executable is an explicit absolute, existing, executable file selected by the operator (no browser download, no implicit executable discovery; use the matching browser revision; no sandbox bypass).
- CI can use trusted preinstalled dependency directories or install PGlite with its exact c27 package-lock in a separate temp dependency dir, and provision the exact Playwright package/browser via an approved dependency-install stage. This source-only runner intentionally does no network dependency install. The local run used existing reviewed dependency packages and Chromium headless shell.

## Run

From the recipe directory, set these paths to your own approved dependency and source locations:

```bash
sha256sum -c SHA256SUMS
export GS_PGLITE_MODULE=/absolute/path/to/node_modules/@electric-sql/pglite/package.json
export GS_PLAYWRIGHT_MODULE=/absolute/path/to/node_modules/playwright/package.json
export GRAMSETU_TEST_CHROMIUM_EXECUTABLE=/absolute/path/to/reviewed/chromium-1194/headless_shell
python3 run.py --repo /absolute/path/to/canonical/repository --lane both
```

Separate CI lanes may use `--lane browser` or `--lane committed`. Committed lane requires only PGlite (no Playwright/browser). Each invocation independently stages exact sources and creates/cleans its own private synthetic database.

## Verification boundaries
Browser lane uses the original c27 rich-v4 cash component with narrow frozen UNKNOWN UX overlay, explicit independently signed short TEST cap, managed synthetic signed session and fixed native SQL dispatch. Eight Chromium role/tab component stages: explicit buyer choice; simulated acknowledgement loss leading to UNKNOWN; same-tab reload/new authorized same actor session permits only readback, exact committed fixture result and no repeat mutation; three ₹29 mismatch stages, original frozen discrepancy closure and independent correction, separate actual matching ₹30 order; owner receipt. Native browser fixture intentionally runs within outer rollback. No hosted/full-site navigation, real cash, digital capture, payout or production role grant.

Separate committed lane compiles original frozen typed SQL (final browser SQL only changes historical read AUTHORIZE/LIST; CHOOSE/READBACK unchanged). Real disposable local PGlite commit followed by response discard, database connection and process closure, fresh connection with different transaction ID, exact readback and count one canonical payment/cash order/dispatch receipt, zero digital capture. Disposable database then deleted. Not hosted PostgreSQL17, provider/payment, or actual network fault injection on a hosted commit.

**Cash remains default-off.** Long-lived recovery after browser/tab close or original cap expiry/revocation remains fail-closed. No automatic repeat mutation, payment-method fallback, reopen or payout. A separately reviewed and signed read-only successor recovery admission (bound to prior exact actor/order/request and immutable ledger, not a new payment authority) would require independent approval, implementation and evidence. Not activated here. Hosted scoped ACL, signed provisioning, approved ingress throttling, actual devices, real operator/merchant/business release remain separate gates.

Previous original exact evidence hashes are retained in ORIGIN-SHA256SUMS. New portable replay evidence is reported to the project controller separately; raw logs deliberately excluded from this package.
