# 0220 separate review-only transaction isolation gate

Overlay this increment after independent 0219 source increment. Prior
frozen source unchanged. Run node combined-0220-increment.test.mjs from
actor-runtime-review, using existing exact npm lock. Source SHA
5868f8c70b62d9755432a0b69bdca9a6e4d18b19cf53990ddaf073efd2308863.
One private helper body-only change; all prior grants, owners, canonical
metadata, triggers and lane ACL preserved.

The 0218 guard now explicitly rejects transaction isolation other than READ
COMMITTED and rejects session_user mismatch to the exact four physical
operation lanes before any grant/packet proof. This addresses stale fixed
snapshot risk when lock-only revocation changes no parent row. No broader
privileges or lock-order changes. The actual native driver still must
explicitly set and confirm transaction isolation. 0219 separately remains
TEST-only direct legacy-auth recovery, not a production lane.

Combined replay once uses exact prior 132+0205–0220 and native rollback
fixtures. After closing that same disposable DB and running rollback cases,
copy the compiled temp DB into a second exact temp directory for independent
committed sequential 0218 and 0220 tests. No duplicate canonical replay;
both disposable DB paths destroyed by runner finally. 0218 commits resolver,
then revoke, then fresh signed mutation denies on still-current grant.
0220 tests same immutable grant under REPEATABLE READ/SERIALIZABLE and wrong
lane deny, then explicit READ COMMITTED succeeds exactly one dispatch/receipt
with stock balance and no payments. No blind retries, no provider access.
True simultaneous multi-session PostgreSQL lock wait not tested. Possible
shared-to-exclusive lock upgrade deadlock remains safe failure: caller must
read back immutable action outcome before any explicit same-key retry.
Do not activate or deploy. Native TLS/session/role/merchant/field/release
gates remain separate. Origin fixture source hash recorded; only relative
path/SQLSTATE bridge substitutions.
