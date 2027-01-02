# HOME COD current 7d4 review · limited TEST initial stage, no runtime
Exact committed 7d4c54cdac6c33dd170757090ecf6e8be85d4a65 current source.
Run `GS_REPO_ROOT=<root> ./run-review.sh`. Source pins verify original
canonical and fixture files. A private temporary copy replays 132 canonical
migrations and 0205–0247, then the detached 0256 **review-only** candidate.
The exact historical 0247 predecessor and ACL/RLS metadata are preserved.
No hosted DB, no credentials, no real user/test payment, cash, delivery,
commercial activation, production flags or remote writes. Candidate SQL
refuses any DB name not matching isolated test format; no runtime role
grant, no public/authenticated execution. All fixture data rolled back.

## Current native gates, not a shipped COD feature
- The same current source/lot/route/contract and actual verified synthetic
  buyer can use HOME online in reviewed PIN 456001, before any COD review.
  Outside PIN 456002 is not in that route's HOME coverage; do not describe
  it as a second valid HOME area with COD disabled. Actual 0216 exact
  current review status on 456001 is nonauthorizing, wrong PIN/build/
  collector role and review revocation deny. Existing online source,
  delivery fee, reservation, simulated provider capture, custody, return/
  refund and settlement gates stay intact; actual sandbox COD payment
  insert is denied. Current 0018/0092 legacy COD proposals are not included
  in the canonical 132+0205–0247 stack.
- New 0256 is a private non-payable **initial review reservation** only.
  It requires the actual accepted unpaid canonical HOME order and current
  stock/slot/role/contract, exact current 0216 nonauthorizing result,
  amount, actor, review PIN/terms/source, current shift, distinct Tech/Ops
  and exact synthetic receipt/depot/daily control digests. An independent
  packet is inserted by disposable privileged fixture only, not browser
  or trusted service-role-as-buyer. Actual caller subject from current
  fixture JWT claim, no authenticated role grant. No change to old 0216
  meaning. Exact intent result always sale_ready/cash/receipt/delivery/
  ledger false; one immutable selected row and exact request replay, no
  actual sale or COD collection.
- Additive payment guard prevents any payment insert/update for that exact
  intent-reviewed order, locks the same HOME order; other online orders
  retain existing guards. Single review lock and conservative collector-
  day lock prevent additional review budgets from being reused in the
  disposable model. Cancelled/expired intent budget is intentionally not
  reusable until a separately reviewed release/reconciliation exists.
  Real concurrent PostgreSQL and multi-review tests remain required;
  local PGlite transaction assertions are not concurrency proof. No
  settlement, receipt, cash handover, payout, signed native browser route
  or public capability.
- A separate legacy-only database replays original 0001/0010/0014/0015/
  0018/0092 (no current HOME tables). Legacy native evidence, distinct
  generic assignment custody, 5 events/10 balanced postings, duplicate/
  conflicting replay, short/missing deposit, courier membership revoke
  and independent Finance shift read are existing isolated evidence,
  not a current HOME action. Legacy 0092 collection-only preview cannot
  establish downstream deposit or bank reconciliation; no settlement
  approval inferred even if counted amount matches collected receipts.

## Execution provenance
1. Initial canonical 0247 fixture with added current HOME COD checks
   passed exact HOME source/online/wrong PIN/build/role and rollback,
   then failed isolated legacy attempt with 42883 (legacy migrations
   absent). Initial failure log SHA256
   7ac8d3b87223b29b2d0a5ed07aba82b7fa3c17384ee8ea2574a24f2a7d418b79.
   Current schema unchanged; legacy moved to separate exact migration stack.
2. Separate legacy-only run exit0 SHA256
   227bf83c80a22eecb782731590ea5e8e67b7fb2fdd31133a135003d51578f412.
3. Initial 0256 compiled but positive fixture denied. Diagnostic-only run
   retained prior source/authorization checks and showed exact failure:
   `HOME_COD_PREDECESSOR_REVIEW_REQUIRED`; current actor, order/amount,
   terms, control binding, shift, packet, no payment and no assignment
   all true. Existing 0191 requires reviewed return REVIEW/RECEIVE
   assignments; old test installed them only in post-delivery aftercare.
   Initial log SHA b7dc0ed9674b9bec1495c62a020480641fac6e35ba5df97aad41c38a11602afa;
   sanitized diagnostic log SHA 3b6c13bbb21097c58d9f956078f9513f6fc4b57b0f0e040c95a6b73a0ab45ed3.
   Fixture now applies the same existing independent seller REVIEW and
   center RECEIVE assignment earlier inside isolated rollback; no
   assessment weakening. Exact stale pin preflight detected a local source
   edit; corrected candidate pin before rerun.

See HOME-COD-ATOMIC-CONTRACT.md for the actual remaining native design and
acceptance: channel-specific reservation and paid-state distinction,
independent seller and courier custody, atomic buyer proof/cash recognition/
receipt/stock/slot handover, separate depot/Finance/daily/bank reconciliation,
failed-delivery recovery, refund/settlement isolation and signed native
host/role/real-device testing. Do not claim Q11 complete from this package.

4. Final full exact native and separate legacy runner exit0, log SHA256
   0ca1e8db63deeb8c6c5d9d4c66ec4eecebd4f077491a114dd52bd564259ae1fb.
   Both pre-existing fee-policy variants passed actual canonical accepted
   unpaid HOME TEST intent review, wrong amount/build/buyer/current
   authenticated role/revoked packet and conflicting replay denial,
   exact replay once, no cash/delivery/receipt/ledger and exact-order
   payment guard. Intent rollback left zero rows; original 0174 provider
   simulated capture, 0175 paid custody/handover, 0219 held recovery,
   return/refund and settlement native fixture then passed, followed by
   distinct isolated legacy runner. No full HOME COD runtime claim.
   Candidate SQL SHA256
   e3eff463d18d3a6a7921b2785672323be3e2fa48ac4dfb097a8758443c9ca461.
