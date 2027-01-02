# Q48 — isolated authorized-center cash refund review
Exact source 7d4c54cdac6c33dd170757090ecf6e8be85d4a65. This is a private,
disposable TEST candidate; no actual cash, payment, refund, bank movement,
payment-provider call, real account, identity proof, deployment or live route.
No existing canonical SQL, grants, payment readiness, or refund guard changed.

Audit: 0183 rejects canonical cash refund creation; 0153/0164 authorize only
original-method verified provider capture. 0190 establishes a matched center
cash liability and deposit, not cash refund. The separate private review
consumes real canonical synthetic return receipt/quarantine and original
TEST center cash liability from the same delivered order. The exact original
₹30 liability and full non-food return under NONE pickup-fee rule imply ₹25
review-only disbursement; ₹5 pickup fee is retained. Other amounts, partial
returns and policy exceptions are deliberately not admitted.

A distinct authorized Ops actor records a scoped synthetic identity-review
event for the exact return/original receipt/buyer/assigned receiver, not raw
identity documents, OTP, or actual identity proof. Finance separately prepares
that immutable scope and exact amount, after current role/expiry and canonical
return checks. Assigned active receiver alone records one explicitly synthetic
disbursement receipt; immutable exact replay, altered or duplicate request,
wrong actor, amount, wrong original receipt/buyer and revocation are denied.
Identity and claim expire within 15 minutes. Finance/Ops and cash-policy
authority checked again; owner-only historical read survives revocation and
contains no identity evidence, actor or private fields. No public grants.
Balanced review-only postings, no canonical refunds or payment-status changes.
Identity verification here uses the existing trusted local actor fixture,
not real host authentication or physical identity.

Actual exact 132+0205–0246 disposable native replay reused the original source,
producer/source/stock chain, existing center cash match, pickup handover and
0190 liability/deposit, then canonical full received return quarantine (not
restocked). Direct canonical refund INSERT was denied 55000. First harness
attempt failed on a nonunique fixture marker; corrected exact marker and both
initial and hardened native runs passed including role/expiry/revocation,
owner readback, duplicate/amount checks, balanced review-only postings and
full fixture rollback. Source pins preserve canonical fixture inputs.
No actual refund route enabled; genuine provider TEST refunds remain separate.

From actor-runtime-review parent with locked PGlite installed:
`(cd review-q48-center-cash-refund && sha256sum -c SHA256SUMS)`
then `node review-q48-center-cash-refund/verify.mjs`.
Future hosted implementation needs independently scoped role/identity issuer,
native signed actor transport, real physical custody/policy and fiscal review,
concurrency proof, immutable audit and same-build field evidence.
