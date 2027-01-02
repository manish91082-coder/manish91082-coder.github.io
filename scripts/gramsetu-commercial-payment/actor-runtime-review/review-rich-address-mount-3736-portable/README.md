# GramSetu rich-shell pending-address V3 – exact local TEST derivative

Source-only private review. This is NOT a production build, deployed host, real login, actual-address approval, SQL migration registration, or permission to open commerce. The existing canonical customer address and HOME order workflow remain unchanged.

## Current shell join
Pinned current local source commit 3736f79a91b55003827184ad16f34f9452db1f1a, Git tree 8caa294f6303fe8bc34b76c46fe139dbfd99c800; 712 actual tracked frontend file SHA-256s in RICH-SOURCE-PINS.json. Three reviewed source overlays are included with a minimal patch reproducing the modifications. The two previously proven pending-address browser modules are byte-identical under rich-shell names. The existing exact /workspace/customer/addresses route now retains its independently gated original 0235 confirmed owner metadata read; only if separate pending write AND status approvals are present under the current TEST view, it dynamically loads the separate pending lifecycle. The current actor/session/view is checked around the async client creation and every request; parent panel disposal clears both summary and lifecycle. New build exports are null by default. No other route changed. The new pending form never alters the old confirmed address; it only sends conspicuous QA data to a separate independent review lane and displays metadata/status. No booking/payment/new canonical address.

## Reproduce isolated native + actual rich shell
Use exact source and dependency roots, as in the previous portable status V3 review. No downloads or external network.

```sh
sha256sum -c SOURCE-SHA256SUMS
export GS_REVIEW_SOURCE_ROOT=/absolute/path/to/pinned-native-prior-source
export GS_RICH_SHELL_ROOT=/absolute/path/to/exact-current-rich-source
export GS_REVIEW_PGLITE_ROOT=/absolute/path/to/pglite-dependency-root
export GS_REVIEW_PLAYWRIGHT_ROOT=/absolute/path/to/playwright-dependency-root
export GS_TEST_CHROMIUM=/absolute/path/to/pinned-linux-headless-shell
TMPDIR="$(mktemp -d)"
export TMPDIR
trap 'rmdir "$TMPDIR"' EXIT
node verify-rich-address-mount.mjs
```

The native runner pins original exact baseline/helper/adapter/package metadata and Chromium executable (same PGlite 0.6.4, Playwright 1.56.1, Chromium1194). The rich browser test responds only to its isolated .invalid origin using the actual pinned HTML/scripts/CSS/assets; every served unchanged frontend file is verified by SHA. The controlled TEST manifest binds the original source commit plus exact review overlay digest, not a fabricated current deployed commit. An independently profile-signed 0235 read lane is added in the ephemeral fixture alongside the already proven separate write and read-only status lanes. The private fixture uses actual synthetic buyer enrollment/activation, exact native 0168 owner confirmation, actual encrypted native pending revisions. The test-only current-session provider is not a real managed host session; independent transport/status/current scope is exercised with actual native PGlite. Temporary grants and all synthetic rows rollback; fixture/database/helper/browser temp state are not part of this package.

## Actual execution
Terminal RC0: exact 132 canonical + 41 closed 0205–0245 native files, unchanged original verifier; exact V3 write/status SQL compiled default-closed. Actual existing rich-shell customer address route at 1440/390/320. Real original 0235 owner summary on-screen and read-only old address, separate pending write/status only when all scoped capabilities present. Default-null, missing existing read gate, summary-only, wrong status digest, denied current scope, seller/extra path, no new route writes. Native keyboard consent, encrypted create/edit/revoke, same-request replay, duplicate unresolved root denied, committed unknown exact status lookup only, missing unknown remains locked, current owner A2 independently admitted fresh reload owner list/recovery, B foreign lookup unknown/empty own list, held actor switch clears stale view. Final 15 native revisions: 9 encrypted, 6 revokes; canonical 12 table content hashes, existing confirmed address and directly seeded synthetic historical order snapshot sentinel, same ₹30 quote unchanged. No real HOME provenance claim, no PG17 concurrent session claim. Fixture rollback, no real data, no production flag or hosted mount.

Remaining real-world gates: actual separately approved auth/session and host runtime, independent key management and private review to new canonical address, retention/erasure, cross-profile rotation, durable attempt journal for unknown noncommitted request after reload, actual HOME order-bound proof. Absent exact status is UNKNOWN_NOT_PROVEN, not rejected. One unresolved per signed profile prevents duplicate root when earlier attempt committed. No actual order/booking/payment. Original V3 source and portable proof frozen separately; no old evidence overwritten.

Final path-only portable rerun also completed terminal RC0 with the explicit Playwright dependency root, identical source and native assertions at all three widths. The original local path-based browser proof is retained in provenance.
