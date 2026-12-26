# Full wrong-item return V3 — isolated approved local TEST capability only
Exact base 8e8a71a67bf6a1f5da60de906130f976f4ace42d.
Preserve legacy V2 exact signed authority, endpoint, amounts and historical test files. Historical ₹5 is original pickup fee, NOT buyer reverse return charge; legacy UI is labeled historical and not final launch acceptance.

New distinct default-null RICH_CITY_BATCH_FULL_RETURN_UI_BUILD, approval version GS_RICH_BATCH_FULL_RETURN_TEST_V1, signed GS_PICKUP_BATCH_AFTERCARE_CAP_V3, endpoint /api/gramsetu/local-test/batch-aftercare-full/ (not implemented on host), same exact protected local .invalid origin + full-synthetic manifest + bound current actor/session/path/order/receipt/refund/slot. Signed scope, response binding and read record explicitly bind ON_FULL_ORDER_RETURN, goods ₹25, original pickup fee refund ₹5, full ₹30, buyer reverse fee ₹0. Finance quote requires ₹30 and its pickup fee component ₹5. Settled read requires ₹30, zero retained, original ONLINE TEST method, exactly one journal, same receipt/refund and quarantine HOLD. Signed capability does not grant real operations or commercial policy; no actual supplier reverse-cost settlement acknowledged.

No generic fallbacks. Cannot activate historical and V3 or general aftercare simultaneously. Same in-document actor/order/return/operation attempt is locked before dispatch (success or ambiguous result) and remains blocked on navigation. Fresh page/process replay must additionally be denied by independently reviewed server state/ledger; this source-only UI is not actual server admission. Existing V2 compatibility intentionally has unchanged historic behavior. No new backend routes, real payments, auth, commercial activation or remote changes.

Apply current-runtime.patch, not entire overlay shell; preserve other changes. Exact base git apply --check PASS. No existing historical test replaced. Actual Chromium 32 intercepted cases passed, including V3 valid full path, V2 status/finance legacy compatibility, wrong ₹25/₹35 (quote and settled), charged reverse fee, wrong actor, version, receipt/refund/method, duplicate journal, binding mismatch, default null, coactive rejection, conflicting result, unknown and in-document repeat after success and unknown. Exact source manifest test hashes below are runtime and synthetic route manifest only, not real payment/provider.
```
sha256sum -c SHA256SUMS
GS_BASE_REPO=/workspace/scratch/98cf6ecc9ead/gramsetu-city-mvp-work \
 GRAMSETU_TEST_CHROMIUM_EXECUTABLE=/workspace/scratch/98cf6ecc9ead/gs-playwright-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell \
 node tests/full-return-browser.mjs
```
Browser harness reads unchanged assets via exact git base blobs; overlay contains only runtime files. Runtime e2e digest 74724bbd4c871a535fce93a655d21ecc7b801667904adf2e94debcfade9ab657; test route manifest digest 360762d2d0335b5d5dd1a9979cb2278be85dc3ce833a383984fe1d7aa44f20e6.
