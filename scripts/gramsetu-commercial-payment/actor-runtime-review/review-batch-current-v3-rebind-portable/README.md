# Current V3 exact-source pin rebind, no test claim
This script reads exact closed archive and exact target source files; verifies
complete archive asset and source inventories, actual reviewed corrected fee
module, current V3 aftercare module and native canonical 0246 fixture. It
verifies fully passed immutable b9c11cf portable package, then derives only five
private native/browser harness files in a NEW output directory. No root repo
edits. Rebinding is not test success. Actual target exact SHA and manifest
must independently be established and the full native/browser run must finish
zero. The source may have different shell/other static assets; runtime/source/
route pins are independently recomputed.

```
python rebind-current.py \
 --verified-package <gs-batch-current-v3-b9c11cf-portable> \
 --source-root <exact target source export or read-only root> \
 --source-sha <full target SHA> \
 --archive <exact target closed zip> --archive-sha <verified full SHA256> \
 --manifest-sha <verified raw review-manifest SHA256> \
 --out <new private derived output>
```
Then copy source-overlay only into a separate exact owned target source copy,
configure existing pinned PGlite/Playwright dependencies and scratch TMPDIR,
extract exact closed archive, run from actor-runtime-review:
`GS_CLOSED_ROOT=<exact extracted marketplace> GRAMSETU_TEST_CHROMIUM_EXECUTABLE=<pinned headless Chromium> node review-0251/verify-signed.mjs`.
Never run or copy harness into canonical clone; no real host or provider.
