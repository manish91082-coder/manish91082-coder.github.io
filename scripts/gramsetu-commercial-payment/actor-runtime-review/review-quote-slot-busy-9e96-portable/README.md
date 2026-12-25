# Pickup slot-load quote action: reviewed source correction
Base exact local commit 9e96e3a47f9a7c87669de9391e9c74204cfe5551, tree 2d7e722b5f87d5a642a7dba4766619db982fd11f. Original current buyer module SHA 59b76629… (original source retained separately). Native exact source failed before submit at pickup offer/terms: the asynchronous slot list was still in flight while a visible quote action could discard a click because the global guarded operation was busy. Direct browser-held-response reproducer fails on original and passes patched source on desktop/mobile.

Apply both source patches from repo root, or compare and copy the exact replacement files. Put test `city-commercial-quote-slot-busy.test.cjs` in `gramsetu/marketplace/e2e/`, append its invocation to current Rich Shell integration QA after buyer-offline test. Run from e2e with its lock-installed Playwright and Chromium:
```bash
node city-commercial-quote-slot-busy.test.cjs
node city-commercial-buyer-restore.cjs
node city-commercial-buyer-offline-restore.cjs
node city-commercial-cancellation-restore.cjs
node --test city-commercial-buyer-pack-validation.test.mjs
```
Use existing workflow-installed browser, or optional GRAMSETU_TEST_CHROMIUM_EXECUTABLE exact pinned browser. Test does not require overlay env when mounted. Native accepted/cancel buyer component files require their own integrated canonical native fixture and cannot be run standalone.

Quote action disabled + aria-busy/status during pending list/quote, actor/config changes/offline. A resumed old slot remains displayed as previous selection only, no auto RPC; user explicitly requests read-only current slot list. If its old slot remains current, preserve it; if removed, blank selection requires explicit new choice and fresh quote/consent. No auto submit/payment/cancellation/retry. Existing reviewed quote/terms hash, request identity, stale control and actor protections unchanged. No live mode, host, credentials, provider or commercial activation changed.

Evidence: original delayed test RC1 (enabled action); final delayed test RC0 8/8; buyer restore and offline restore each RC0 desktop/mobile including actor, consent, stale slots and unknown outcome assertions. Native retry remains separate and requires exact final immutable source and full rollback. Browser held responses are controlled mocks, not genuine provider or hosted acceptance.

Final current focused regressions: cancellation restore RC0 desktop/mobile (explicit confirmation, exact ambiguous retry, ledger-only refund, account denial), canonical pack validation RC0 3/3. Accepted/cancel native components invoked without their fixture correctly denied local configuration; not counted as tests passed.
