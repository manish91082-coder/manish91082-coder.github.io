# cc394 exact synthetic replay bundle, portable CI recipe

Observed full PASS already frozen: cc3942140b6db5a7e3d21ecbd44c70d0f001161e,
top-level tree a11a9f05c1b642dd988efa581f867d877c308500, marketplace
tree 631e30ae1f73a732d7e9e037a929b670995764ef. This addition is
review harness and documentation only, not a new runtime build or hosted
acceptance. Original exact cc394 source/archive and executable bytes remain
unchanged. V2 manifests corrected only provenance README metadata.

## Install the exact source overlay

Copy only the 76 listed files under `files/` into corresponding repo
paths. Each complete frozen manifest is preserved (including historical
source manifests). Copy `OVERLAY.sha256` and `run-cc394-review.sh` into
`scripts/gramsetu-commercial-payment/actor-runtime-review/review-cc394-ci-bundle/`.
Do not commit the `files/` wrapper, browser cache, installed packages,
logs, generated certs, keys, proof data, or historical archives. The
overlay manifest SHA256 is
9a4c9b2f5734bb339cd1aa6ce06fac8cd178c07006157c75b90b0e2b0f81d2be.
The independently verified current V2 source packages are:

- review-current-native-enrollment-cc394-q90-v2:
  afab21f588380cb98810191fc3ad14ca40a8222d14778245177d03bc87764292
- review-rich-dispatcher-current-cc394-q90-v2:
  3f5b1167d9e68c85b936f75b5f15c9372addd4998bc95ec11de9c8be3ff2c3d7

Exactly four of 21 SOURCE-PINS were absent from immutable cc394 before
overlay. The other 17 match byte-for-byte. Three complete prior source
packages supply these four, preserving their separate frozen outcomes:

- review-0258-city-slot-replace-v2 (manifest
  6609f3e425f31bf145cd2d51eb3ceebed76d9229774fc8a54fbe08ff8e42fec1):
  city-slot-replace-TEST.sql
  b98666e928e104610f5b51f035b603cbe8fcef7d898e47e7dd801eca4a73a10b
- review-0258-slot-replace-signed-ui-v2 (manifest
  5454c4893ff77a39891204c769a51f3595dea5ddd3802dd8e086cf5132b12154):
  signed-slot-route-TEST.sql
  843033073f4129a7b54e38e270023a90eddb6aa11118e527cd7bb03861d679d5
- review-0258-slot-rich-integration (manifest
  e1e9b163b4fa37c14950e1f87f9e3d2eb2ebd10d2adf45d9a34619266f7ddbde):
  slot-replacement-http.mjs
  b09f94e7b8a26d9774d01c8814f64c9163891581396f167a7c4bee53af89333c;
  pinned-slot-replacement-driver.mjs
  00c8a464613e654170029d6d2ccd72361ab1ea902f59c36bb52499beac47a0a9

## CI

Insert job-fragment.yml as a separate job in the existing closed-review
workflow; add its job ID to required aggregate only when reviewed by
maintainer. No old gate should change. The script checks actual trigger
source equivalence with reviewed V4 inventory; checks immutable cc394
separate exact tree, confirms all committed overlay member hashes, and
copies only those members into a fresh detached exact SHA checkout.
No historical marketplace or non-review runtime file overlaid. The
original deterministic archive 1a6e2ea... and manifest49265ed... must
match exact bytes. No fallback to branch head if exact SHA fetch fails;
make cc394 reachable from the intended PR ancestry for reliable fetch
or retain existing exact immutable ref. PGlite 0.6.4 comes from npm ci;
Node22, Chromium headless-shell revision1194 from Playwright 1.56.1,
Python Playwright 1.62.0 (matches observed local configuration). Existing
900000ms outer QA watchdog unchanged. Native runner must execute all
19 role ACLs, same-order complete rollback and original100 continuation.

Exact original browser host (not an unreviewed derived transport) is
executed by default. It retains a local CONNECT teardown pattern
previously observed to intermittently fail in unrelated historical CI.
If such a failure occurs, record it as failure and consider a separately
pinned fixture-only transport derivation after evidence, not a silent
runtime or authorization change.

## Static verification of this portable bundle

From separate git archive of exact cc394 actor-runtime-review tree,
overlaying only the listed source files: all five package manifests PASS,
21/21 SOURCE-PINS PASS, actual native contract imports emitted exactly
19 lane contracts, transformed exact Python fixture source compiled,
Node host/dispatcher syntax passed, Q90 signed transport/client test
3/3 passed. Trigger equivalence verifier independently passed on actual
cc394 checkout. Workflow fragment YAML parse and run script bash
syntax passed. No duplicate full long runtime rerun was performed for
this source-only portability recipe; the original separately frozen
cc394 exact same host/native EXIT0 remains evidence. No actual hosted
account, real provider/funds or public deployment claim.
