# Current exact-scope split fee correction (local TEST only)
Base exact 495a7d2b622a55a288cae5de72e938b6a914b343.
Actual current joined-browser/native replay failed SUBMIT after successful
AUTH(10), AUTHORIZE(1), exact native QUOTE request/result(1), no route denial.
Canonical unchanged 0246-fixture.py SHA256
2840f84cb7cfcb5f224995c3501d9134e3eadba121f1ab44c1646f0e3e856c3a:
lines 56–57 scope A 2500 goods + 500 pickup; 127–128 scope B 3000
goods + 0 pickup; line150 explicitly checks both totals 3000 and fee A500/B0.
Actual canonical 0155 quote uses per-scope price/fee + quantity and 0173 batch
receipt persists each canonical reviewed fee, sums separately. Current 495a
V4 parser incorrectly required both fees500 in QUOTE and receipt validation.
That predicate necessarily rejects the exact canonical fixture. No native
amount or price changes are justified. The current scoped TEST UI remains
fixed, only on exact signed A/B scope identities, same exact seller/slot/total
validation and separate canonical payment obligation. No business pricing rule.
Accepted original A remains ₹30 incl ₹5 pickup, B ₹30 fee0, original basket
₹60 and aggregate ₹5; after B declined, ₹30 accepted remains and fee ₹5,
B nonpayable. No actual payment authority. No runtime default flag, route,
production pricing, backend, canonical SQL or historical fixtures modified.

Apply `current-runtime.patch` to exact base (git apply --check verified);
only one app module changed. Two existing internal pure validation helpers
are now named exports used by actual UI code, for direct Node regression.
Unchanged status helper copied only for portable imports. Run
`node --test tests/split-fee.test.mjs` (11/11 actual parser tests PASS).
Test cases: exact fees, swapped/misallocated fee preserving aggregate, both
same, incorrect aggregate, wrong total/seller/slot, duplicate order, merged
payment obligation, unchanged current status and no payment authority.

A separately derived existing current browser regression is included
(syntax-only checked; heavy browser intentionally deferred): updates
synthetic mock fee allocation B0 and adds three fee denial cases without
removing old checks. To rerun with installed pinned browser/dependencies:
`GS_BASE_REPO=<repo with exact 495a source> GRAMSETU_TEST_CHROMIUM_EXECUTABLE=<pinned Chromium> node tests/current-batch-browser.mjs`.
New exact joined current source/native/browser reissue remains required;
no hosted/production/real provider or public readiness claim.
