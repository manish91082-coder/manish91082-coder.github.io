# Current rich E05 V4 action review on 0be4fab

Exact base commit: `0be4fab38740b56ba8740ccb5f812c590d97f936`. Detached target SHA-256: module `4e55c0e68b64fa33467e7692eff06eb7d08d18757bffde47a681c905fa96c697`, original-base patched shell `f90db521f57f302b6b09e7fbf6bfe247ab078e27576a8638517b481de84ab75d`; no target commit created. The two
runtime files in source-overlay are detached proposals; current-runtime.patch
applies the module changes and the **single shell path addition** without
replacing any independent payment UNKNOWN recovery changes. Do not copy the
whole shell over a separately changed shell. The existing `RICH_CITY_BUILD`
and `RICH_CITY_BATCH_TEST_UI_BUILD` remain default-null. No new runtime asset,
production endpoint, credentials, deployment or database change.

The frozen V4 independently reviewed native test profile hardcodes canonical
sibling checkout totals 3000/3000, confirmation amount 3000, capture amount
3000 and receipt capture 3000; the canonical pickup fee fixture is 500. A
different amount must not be silently generalized in the browser. This
proposal validates bounded integer values from the exact canonical READ or
receipt, binds the batch/scope/slot, distinct order/seller IDs, accepted A
and declined B, both fee/total values and receipt arithmetic to that fixed
fixture, then displays and submits the resulting amount from the read.
Alternate 3100 is refused, not treated as a successful purchase. The future
native boundary needs a versioned signed profile binding both canonical
checkout amounts, exact sibling IDs and immutable quote/fee totals and a new
reviewed native confirmation/capture path, not a UI-only change.

Current module adds V4-specific BUYER payment confirmation, receipt and
proof recovery, SELLER pack, and designated COUNTER handover. Every operation
requires exact signed V1 TEST capability, same origin/actor/source/route
manifest/review and fresh current owner view, and is locally restricted to
the operation's allowed calls. Receipt is not tax invoice or delivery proof.
No blind repeat after a mutation is uncertain. A definite failed synthetic
reauth can be retried; raw recovery proof remains browser memory only.

## Actual test in this package

Source text files are reviewed detached; current shell browser test obtains
all other assets from exact Git blobs in base commit. No actual DB, remote
login, provider, money, production or native concurrency in this particular
run; all HTTPS responses intercepted with local synthetic Ed25519 capability
and synthetic canonical-shaped readback. Frozen V4's prior actual disposable
native proof remains separate and unmodified.

```
cd gs-batch-current-0be4-portable
TMPDIR=/path/to/scratch GS_BASE_REPO=/path/to/exact/base/repo \
GRAMSETU_TEST_CHROMIUM_EXECUTABLE=/path/to/pinned/headless_shell \
node tests/current-batch-browser.mjs
```

Actual final run exit 0 and 17 PASS lines, at 1440/390. Default-null batch gate;
valid fixed ₹30 and checked sibling; alternate ₹31 rejection; wrong slot,
seller, accepted sibling, review, signed actor; uncertain payment no repeat;
receipt matching ID and arithmetic; pack/handover; proof recovery definite
incorrect password denial then hash-only reissue, explicit reveal and dispose.
SHA256SUMS covers the portable source/patch and test. No deployment or
production claim.

## Combined candidate replay (no production activation)

To re-run against a combined, exact Git commit after independent recovery shell
hunks are composed, leave the reviewed batch action module unchanged, pass the
full 40-character combined commit and the combined working-tree marketplace
folder. The harness verifies the action module SHA and exact narrow shell gate,
uses the combined shell directly (never overwrites it), and serves every other
asset from that combined committed Git tree. Provide a pre-existing scratch
TMPDIR outside this frozen package:

```
TMPDIR=/path/to/scratch GS_BASE_REPO=/path/to/combined/repo \
GS_BASE_SHA=<full-combined-commit> \
GS_RUNTIME_ROOT=/path/to/combined/repo/gramsetu/marketplace \
GRAMSETU_TEST_CHROMIUM_EXECUTABLE=/path/to/pinned/headless_shell \
node tests/current-batch-browser.mjs
```

No logs, copied base snapshots, temporary browser files or secrets are part
of this frozen package. The original test evidence remains separately in the
detached review directory.
