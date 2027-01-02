# E04 current seller draft uncertain result fence, controlled TEST only
Exact current base 24f90fa1c862282dc8ea7815de2285e454f6de0c. Old actual
city-commercial-catalogue.js SHA8a54b30b5d0d4a7c5502a25ebb63f9243d16cea7595e0184bb0729843d4818bb.
At lines63–67 previous pending signature allowed re-dispatch of the same
unresolved request after a missing confirmation. Actual original module
controlled Chromium regression reproduced two sends of the SAME draft ID
after absent own queue; canonical idempotence protects duplicate exact
record, so this does NOT claim two actual records or hosted failure.

One source module change (git apply --check exact base PASS), new
SHA2b0ff03be6bf05d4ca7f76b82c4f47520abc63bf6cede45543906090ea73af58.
Only controlled seller ADD-PRODUCT author form: each same-document current
actor gets one unresolved draft fence established BEFORE dispatch, including
on acknowledged response until independently verified server readback. Fence
contains draft UUID and SHA256 of visible immutable canonical comparison tuple
(policy, trimmed product/variant/materials, quantity/unit/price/activity).
No raw form text, localStorage, sessionStorage or persistence. Current actor
and route context checked before dispatch, existing scope and role validation
unchanged. Missing/malformed/ambiguous multiple match/full capped 30 row
queue/foreign author/mismatched tuple/current seller revoked cannot clear or
send any additional draft. Independently correlated exact ID, current author
permission, matching canonical visible tuple and refreshed current seller
role/session clear the fence. Distinct actor can never read another actor's
fence; same-document navigation/remount or account switch back retains own
unresolved fence. Bounded memory 32 unresolved actor fences; fail closed on
capacity. No production flags, auth route, canonical native mutation, grant or
default mount changed. This is NOT durable hard reload/device/server operation
lookup or proof of all hidden source metadata. A missing/limited queue never
proves no commit; hard-reload safe recovery needs separate reviewed exact
request lookup/issuance, not blind retry.

Canonical existing 0212 submission accepts actual draft UUID and persists
immutable actor/source/family/policy/trimmed visible tuple; own work list is
limit<=50 and current UI requests30, projection has exact draft id and
visible comparison fields; permission endpoint supplies is_author/materials.
No generic new route or backend mutation. Actual current module test uses
controlled canonical-shaped synthetic adapter and current role reads, not
actual native server. Existing historical E04 signed native fixture remains
unmodified; its source pins differ from current shell/binding/catalogue,
so do not relabel as current managed identity or native write evidence.

Actual Chromium old vs corrected regression EXIT0: old same-request retry
reproduced; corrected absent/mismatched/foreign/duplicate/capped/revoked read
blocked; same-document actor switch/remount isolated; positive exact own
tuple clears and only explicit separately confirmed new distinct draft
dispatches; ACK with absent own queue remains closed. Log SHA65ab6c734ff6925df856b1c6d6979a7f5d7c58da1c14c08b000922575f2d53d3; no logs/private data in package.
Reproduce:
```
GS_BASE_REPO=<read-only exact24f90fa source> GRAMSETU_TEST_CHROMIUM_EXECUTABLE=<pinned headless Chromium> node tests/seller-draft-fence.mjs
```
Apply current-runtime.patch only. Keep prior E04/other portable source pins
immutable; separately reissue affected exact current app/native/closed
archive acceptance and root current source verifier hashes.
