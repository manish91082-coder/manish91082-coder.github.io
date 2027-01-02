# 0213/0214 ADDITIVE LOCAL REVIEW ONLY

Overlay the separate increment files onto the exact frozen 41-file 0212
review tree. No 0212 source or CI modifications. This extension deliberately
does not change the existing default CI workflow.

From the actor-runtime-review directory, with the existing exact lockfile:

    npm ci --ignore-scripts --no-audit --no-fund
    node --test increment-0213-0214/payment-buyer-preflight.test.mjs
    node combined-0214-increment.test.mjs

The combined incremental runner retains the base's exact 132-byte-source
manifest/replay and all 0205–0212 regression checks. Before closing the same
disposable database, it applies exact frozen 0213 and 0214, checks canonical
function metadata and RLS parity, 0213 empty binding registry and closed
NOLOGIN lane with exactly two callable signatures (no raw records), and
0214 exact one null-safe body-only change. Both modes remain default closed.
The runner invokes synthetic, SQL-only subprocess tests using the identical
embedded database. All fixture changes rollback. Fixture-source hashes are
recorded in FIXTURE_SOURCE_SHA256.json; local SQLSTATE/JSON bridge substitution,
removal of already-unused browser imports and explicit separate local payment
fixture naming are portability-only. Home regression intentionally preserves
upstream skips of separate browser flows. The exact migration and callback
bytes are not modified.

0213 payment principal proof tests:
- Current owner/order, offer/release, merchant account, provider, mode,
  session hash, operation, expiry and transaction/PID MAC scope.
- Wrong identity, order, scope, session, mode, account, expired/revoked
  binding and forged proof deny. Native SQL raw access and money worker
  invocation denied.
- START for accepted unpaid order; one canonical bound OPEN intent replay.
  Ambiguous unbound claim cannot restart; VERIFY is not allowed until bound.
  Merchant sales stop blocks START, but existing VERIFY/STATUS remain.
  Canonical synthetic capture and refund replay are ledger-only test fixtures;
  no provider calls or money. Exact owner read and complaint/return/refund/
  settlement paths exist in the broader test; all aggregates roll back.
- JS callback mock validates fixed scope and transaction commands, bad
  challenge/result, abort, failure, uncertain COMMIT all fail closed.
  Injected connector is fake; NOT evidence for native TLS or real session.

0214 status-only correction:
- Actual TEST home/cash fixture reaches the prior-assessment branch using
  explicit rollback-only test substitutions to exercise null/missing status.
  Both fail to PRIOR_RELEASE_ASSESSMENT_REQUIRED. All four authorization
  switches remain false. No approval, address access or live ordering.
- Expanded home checkout, delivery mock capture, exact owner/handover,
  return/correction/refund journal and known cash packet native test remains
  synthetic. Existing independent browser/field/hosted proof is not replaced.

Never use these migration files automatically for a real database. The
private reviewed lane remains NOLOGIN, wiring literal false. Real provider
session, independent reviewer active identity and role lock, exact release,
merchant authority, secure key/role issuer, proven native connector (including
effective persistent CREATE denial and TLS), rate/timeout/rollback, and
independently validated actual financial-worker claim/capture gates require
separate release evidence. Read-only preflight is not atomic with provider
money operations; runtime must recheck same principal and canonical financial
claim. No real spend, actor access, live release, commercial readiness,
public deployment or production changes are established here.
