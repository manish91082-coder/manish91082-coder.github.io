# HOME COD atomic TEST contract · design pending implementation/approval

## Exact current blocker (7d4c54c)
0216 is an independently reviewed eligibility evidence foundation only. Even
when exact source lot, route, slot, courier admission, coverage, roles, PIN,
finance/Tech/Ops and release bundle match, the canonical function deliberately
returns `HOME_COD_REVIEWED_RUNTIME_NOT_AUTHORIZED` and false for all enable,
receipt, ledger and real cash fields. 0219 establishes the current real-source
fixture can reach that nonauthorizing state. 0174 and 0175 are online
merchant/provider paths. 0175's payment guard permits only RAZORPAY for a
canonical HOME order; pack, custody and completed handover all require
commercial_payment_ready_for_fulfilment. 0018 is legacy trusted evidence
intake for an order **already DELIVERED** and a sandbox COD payment; it cannot
perform the actual HOME COD handover or issue a current buyer receipt.
Do not insert a fake provider capture, force a delivered state, bypass
the stock/slot/assignment triggers, amend a prior payment, or treat legacy
custody postings as a real bank deposit. 0092 daily shift preview only sums
collected receipts, not the downstream handover/deposit; it is insufficient
as a settlement release gate.

## Required new native isolated TEST-only lane (not yet mounted)
1. A new immutable exact COD checkout selection and review binding, linked
   to the same canonical order, lot, slot, buyer, seller, courier admission,
   route/PIN, receipt issuer, depot/collector/member, quote version,
   amount/fee/tax and currency. Must lock exact current 0216 review (and
   independent evidence reference, exact selected release and scope,
   collector, receiver, shift cap, max order/shift and revocation rows).
   Existing HOME online checkout remains identical; no generic status or
   trigger bypass. New TEST-only DB/name, separate independent Tech/Ops
   scoped authorization and exact typed actor/session/grant/receipt
   challenges, least privileges on exact wrapper functions only.
2. Explicit COD-only order checkout/reservation: same canonical stock and
   slot holds, quote amount and proof consent; never create online provider
   intent. Atomically bind method=HOME_COD before seller acceptance and
   permit only one channel per order. Separate selector/admission function
   may permit **synthetic COD preparation** before cash collection, never
   treat an obligation as paid. Current online 0174 gateway and
   `commercial_payment_ready_for_fulfilment` retain semantics; they must
   deny this exact COD order and remain unmodified for all other orders.
3. New COD-only reviewed pack/offer/receive wrappers under a native predicate
   requiring every current order, role, site/courier assignment, stock hold,
   slot and exact contract/review/shift constraints but not paid status.
   Update existing 0175 order, payment, custody and reservation invariants
   only with explicit discriminator plus immutable new action evidence;
   normal paths remain byte-for-byte behavioral equivalent. No generic
   payment flag, money/ledger or provider edit at pack/dispatch.
4. Atomic courier delivery and collection: order/stock/slot/assignment/
   COD review and cap locks in deterministic order, actor independent from
   buyer/seller/depot/finance, exact one-use buyer handover proof and
   destination review, current eligible PIN, pack/quantity/seal match,
   actual observed cash amount and consent. If exact expected amount
   not collected, no DELIVERED, no captured payment/receipt, no consumed
   hold, no extra charge; record reviewed failed attempt/recovery separately.
   Exact amount: one transaction inserts immutable scoped synthetic cash
   collection event, one canonical cash liability/payment record (separate
   COD-specific state, not RAZORPAY event), one buyer receipt with precise
   label TEST/cash collected, canonical handover, consumed reservation and
   completed assignment. No provider journal/capture. Unique order and
   payment collection reference, request replay exact only; conflict or
   transaction interruption rolls back all steps. Concurrent duplicate
   and last-shift-cap tests must pass on real isolated PostgreSQL.
5. Independent deposit and Finance reconciliation: depot receiver distinct
   actor/org verifies exact custody and amount with proof reference, append
   one deposit/handover. Daily close aggregates every assigned collection,
   failed/cancelled attempt, exact receipt, depot handover, deposit and
   reconciliation evidence, including prior open unresolved variances;
   matching total counted alone insufficient. Explicitly separate physical
   count, depot custody, actual bank evidence and Finance final review.
   Discrepancies remain open and block affected settlement/new cash work;
   safe unrelated online work stays. Immutable historical receipts never
   edited. Finance is separate from collector and receiver, exact payout
   gate separately commissioned; no actual refund/disbursement path here.
6. Require complete failure/return reconciliation before re-enabling COD;
   no automatic refund, payout or collection retry. Native 0219 recovery,
   refund and finance settlement contracts must recognize COD as a separate
   channel, with provider-specific logic untouched. Q11 safety includes
   current area-capacity verified only, no COD outside eligible PIN, no
   claim based on synthetic proof.

## Acceptance tests before mounting
- Both source-proven 456001/eligible and unverified 456002 not orderable by
  COD; online choice remains available at verified route; expiry, wrong PIN,
  stale review/source, role and scope, limits, revoked courier/receiver/
  finance/Tech/Ops deny current COD while safe online unaffected.
- Fresh buyer checkout and seller acceptance; unpaid COD movement only on
  explicit COD path, direct status/table update and online intent denied;
  no cash at failed delivery. Actual buyer proof → courier handover and
  exact immutable receipt; wrong proof/actor/amount/partial/replay denied.
- Race last stock/slot and daily amount/count caps, same order distinct
  collection references, rollback after every stage, duplicate request
  exact replay; no double collection, no double stock, no duplicate ledger.
- Receiver and Finance different people; missing/short/excess deposit,
  missing bank evidence, stale review, duplicate deposit, cancelled shift,
  current role revoke and one closed day overlapping another deny matching
  release. Historical buyer receipt and open discrepancy remain.
- Same-build online provider TEST regression, return/refund and settlement
  isolation; protected hosted signed TEST identity, exact current-source
  manifest and UI, no public activation, real courier or real cash.

This is an actionable next atomic implementation contract, not a migrated
or executable positive HOME COD lane. Existing source/authorization cannot
satisfy the positive completion path without separately reviewed native
schema and guard changes, so this review deliberately does not implement a
second disconnected order system or pass an online paid order as COD.
