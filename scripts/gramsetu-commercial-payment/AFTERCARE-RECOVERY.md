# 0197: separate existing pickup aftercare recovery (default OFF)

The static public host, signed live release gate, sales permission, checkout,
auth and API routes are untouched. This is a private operator-scheduler module
only; no HTTP route, credentials, provider calls, new login, merchant policy,
runtime scheduling or actual monetary action is provisioned.

- The existing 0153/0164 refund worker retains its sole, durable, canonical
  issuance path and exact independently reviewed approval. This recovery runner
  deliberately exposes **no issue/claim/POST**, even when evidence commit enabled.
  It only reconciles an existing REVIEW/WORKING/BOUND/REFUNDED refund with a
  **durable known provider refund reference**, using exact merchant/mode/claim/
  order/payment/reference/amount and historical approvals. REVIEW without a
  reference remains unresolved, no search or guessed candidate.
- Trusted independent reviewers must choose a specific existing canonical job.
  A trusted private provisioning process reads the exact
  `marketplace.city_pickup_aftercare_recovery_packet(refundId, account, mode)`
  and records only its refund ID and fingerprint in an authenticated private
  job queue. This internal function is not an authenticated/browser or worker
  public discovery/list RPC. No wildcard, bulk scan, request-body selection,
  synthetic review, or new approval substituted. That integration and real
  reviewer process remain deployment gates.
- 0197 fingerprint binds immutable canonical order/payment/refund refs, amount,
  provider account/mode, original refund request, claim and approval evidence.
  Cancellation requires both exact 0164 Finance/Ops case reviews. Delivered
  return requires historical 0153 Finance return approval plus matching
  Finance/Ops merchant release policy; a replaced/unavailable historical
  policy fails closed for manual review. A refund-policy disable or sales
  revocation alone does not prevent recording evidence of existing issued
  funds. Scope is Razorpay pickup only, not home, cash, bank or POS.
- Dedicated NOLOGIN NOINHERIT NOBYPASSRLS role
  `gramsetu_commercial_aftercare_recovery` has only five exact wrapper functions.
  No access to generic payment/refund runtime, marketplace tables or claim.
  Each wrapper rechecks the exact packet. Reviewed configuration needs an
  independently verified dedicated login membership and pinned DB hostname,
  database, login and role; no login created. The Node restricted runner
  admits only the five exact parameterized SQL statements and returns committed
  results. Neither provider secrets nor raw provider response are returned.
- Runtime defaults OFF. Explicit mode, allowRead + test/live gate required.
  With no allowEvidenceCommit, reconcile does authenticated exact GETs and
  read-only canonical view; no writes. Result VERIFIED_PROVIDER_ONLY is not
  refund posted or settled. Commit opt-in performs the existing canonical
  verified refund binding/journal/finalize path through packet-scoped wrappers.
  No capture candidate, no new provider money; all provider transport guarded
  to GET only and precise account/ref paths with redirect rejection. Canonical
  pending/partial/excess/mismatch/unavailable state remains uncertain/review.
  No automatic retries or new provider refund reference.
- For a canonical full cancellation refund, optional commit-only observation
  records terminal paid-order complete attempt snapshot. It still requires
  separate existing 0160 independent Finance/Ops release reviews; never
  restores stock or capacity or closes cancellation itself. Delivered return
  finalization only closes existing quarantined return; no sellable restoration.
- Real provider late capture following sales revocation may be in
  PAYMENT_REVIEW_SUSPENSE and is NOT an eligible pickup refund until a separately
  authorized incident-recovery path resolves it. This runner never captures,
  allocates suspense, authorizes new refunds, bypasses merchant verification,
  or changes independently reviewed launch gates. Unknown provider reference,
  missing exact packet, replaced policy evidence, disputed/over-refunded money,
  unbound external candidate, or merchant verification revoked are frozen for
  independent review, not auto-repaired.

Local tests use synthetic provider responses and a disposable canonical DB.
No claim of live validation, legal/customer-rights closure or bank settlement.
