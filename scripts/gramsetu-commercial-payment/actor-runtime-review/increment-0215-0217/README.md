# Additive 0215–0217 default-closed review

Overlay this increment onto frozen 41-file 0212 and 33-file 0213/0214
review packages. The original 74 files remain identical. Existing CI job and
normal migration/deployment remain untouched. From actor-runtime-review,
after the exact existing npm lock install:

    node --test increment-0213-0214/payment-buyer-preflight.test.mjs
    node --test increment-0215-0217/refund-status-read.test.mjs
    node combined-0217-increment.test.mjs

One local disposable exact 132 + 0205–0217 compile, base closed assertions
retained, subsequent two role-specific synthetic tests supersede earlier
0212/0214 fixture scripts without repeating the baseline or those fixtures.
Fixture source hashes and portable stdlib SQLSTATE bridge adaptation recorded
separately. 0210 assigned and 0207/0208 standalone synthetic cases retained.
No secrets, remote DB, genuine provider, real merchant/payment or deployment.
The two exact native callbacks remain default-disabled.

0215: exact canonical schema parity, issuer NOLOGIN with exactly sole
issue_reviewed_packet_action EXECUTE, four role-specific lane digests match,
raw private tables denied, registry empty and wiring false. Actual local
opaque receipt/inspection/dispatch/receipt handle issue/read/list, replay,
foreign, unknown/revoked, exact digest and completed-only status; independent
source lineage and stock movement verified inside an outer test transaction,
all rollback. Server-only resolver payload is NOT a browser/public endpoint.
**Activation blocker:** resolve and subsequent custody mutation transaction
must atomically bind packet review and revocation state. The resolver's row
lock does not protect a subsequent separate transaction after it releases
the reviewed original grant. Recheck/lock within typed business action or
atomically revoke linked grant; no live activation without independent
positive and negative cross-transaction evidence. Cannot promote proof of
same-transaction local fixture into production concurrency claims.

0216: cash candidate foundation is status only, no consumer, no cash worker.
Four new private FORCE-RLS history tables, immutable review and revocation,
exact role and mode/route/merchant/source/capacity checks; five false outputs.
TEST-only center cash append guard rejects missing order. Native HOME_COD
predecessor/legacy source and revoked assertions, CENTER_CASH exact predecessor,
wrong build/revocation and existing 0190 TEST receipt, no real cash/receipt/
ledger activation. Future actual cash collection/count/finance/custody and
shift discrepancy/recovery are separate operational and legal business gates.

0217: two dedicated NOLOGIN read-only signatures, empty binding/Finance scope
and default false, direct raw records denied, canonical metadata/RLS unchanged.
Synthetic exact owner and assigned Finance after sales disabled, APPROVED and
REFUNDED states, wrong role/order/refund/scope/session/expiry/revocation denied.
Minimal canonical ledger status projection, no provider references. JS mock
callback rejects cross-origin, bearer, actor/role injection, stale session,
mismatched result, abort/uncertain commit, defaults disabled. Native connector
is injected; TLS or genuine managed sessions not proven. 0213 payment
preflight retained in same synthetic chain. No financial claim, charge,
refund/payout, provider calls or commercial records created by these lanes.
Future real reviewer/approver auth and role revocation locks, issuer scope,
server rate/timeouts/TLS, exact release/merchant and actual economic
reconciliation are required before activating any route.
