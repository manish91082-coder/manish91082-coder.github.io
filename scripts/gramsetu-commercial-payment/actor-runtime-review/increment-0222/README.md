# 0222 exact scoped historical refund discovery (local review)

Overlay 0221 and 0222 as independent new directories and combined runner
onto frozen prior 110 files. Run:
    node --test increment-0222/refund-status-discovery.test.mjs
    node combined-0222-increment.test.mjs

Exact SQL e26d47c776c68e939ecea52351391793e652ac753ed59cf88ec0f60e622564d8.
Only three dedicated callable signatures, exact allowlist digest, NOLOGIN,
empty binding/default=false, no raw refund or 0217 role access. Canonical
metadata/RLS unchanged. Original 0217 binding independently current with
distinct key ID/material; separate role, release/site/merchant/source
components, scoped owner or assigned Finance current role/evidence. Opaque
HMAC handle binds session, actor, role, source, mode/release/offer, merchant,
order/refund. Projection removes raw order/refund UUID and order_number
which contains customer/request identifier. Minimal canonical ledger
status, no provider reference or mutation. Owner/Finance APPROVED and
REFUNDED, new sales disabled, canonical recorded/refunded amount exact.
Wrong actor/action/role/offset/session/expiry/handle, stale assigned Finance
grant and role, original/new binding expiry/revoke fail closed. Actual
same synthetic business chain, all money/role/order/return records reverted.

JS mock fixed route, exact private response shape and body, bounded limit,
no-store same-origin cookie host, expected actor and unexpired session checked
before/after read, wrong/cross actor and stale session denied. Native
connector injection is fake; not genuine managed provider or actual TLS.
Read permission valid as of committed database read; staff role revocation
after read commit but before HTTP delivery not an atomic-with-transport
guarantee. Current session freshness rechecked, actual reviewer active/banned
identity requirements and role locks remain release gates. Bounded offset
pagination can shift with newly inserted records; stale handle on changed page
fails closed and user must re-list, no history completeness beyond bound.
No actual real money, provider, deployment or live route activation.
Origin fixture hashes recorded with stdlib SQLSTATE/relative-path adaptations.
