# 0256 protected TEST native core composition candidate (not mounted)
Baseline exact source tree 9a8b83769c7b2040bcc2af29f41da68c66013416, signed
0225 profile and 0231 same-order fixture. New files only; no canonical SQL,
role grant, runtime route manifest, host protection, provider, production
state, data, external calls, or credential changed. Root remains default closed.
The historical fixture profile/archive are synthetic and retain their own
source identifiers; this does not attest a deployed 9a8 host.

## Run
From this directory, run `sha256sum -c SOURCE-PINS.txt`; then from the
actor-runtime-review parent with existing locked PGlite dependency:
`node --test review-0256/driver.test.mjs`, then
`node review-0256/verify.mjs`. Native replay reads exact 132 canonical files,
0205–0245 and 0246, restricted local DB adapter and exact current 0231 native
fixture. Source digest of native fixture pin is dcb4200a9196ce1684522415f9ab508e4b0973d326ae70584d915f43e4cc24d4
(the fixture origin hash remains unchanged in earlier manifest). Only five
original core stage invocations are substituted in memory with real Request /
Response adapter boundary, native signed challenge, binding, typed SQL,
confirmation and commit intent. Local outer savepoint stands in for per-RPC
commit, all fixture rows roll back; no claim actual TCP transaction or hosted
same-build. Actual current signer profile and per-role generated keys are
private synthetic fixture memory, not in source or logs.

The complete original 100-stage native fixture includes actual product
provenance, independent inspection/custody, buyer ₹30 quote, reservation,
owner list and independent seller accept, synthetic local payment test,
pickup and return/refund recovery using earlier role-specific grants. In
the new HTTP core, wrong expected actor and unadmitted slot/return endpoints
deny before DB access; session rotation before confirmation rolls back
quote/submit and preserves original order count. Canonical accepted order
has independent alternate cancel/replay/read branch; stock releases exactly
once, nested rollback restores original accepted order to continue the
original same-order fixture. All six core route families have native HTTP
coverage. Other original stages still execute through their exact prior
native 0231 test harness, not through new HTTP assembly.

## Actual release assembly and boundaries
`reviewed-host-composition.mjs` directly uses exact current rich reviewed
host binder, canonical managed Neon cookie authentication and separate
restricted native TEST core driver. Independent backend review must bind
profile SHA, source, origin, deployment and archive to exact candidate artifact.
Independent new committed TEST core rate scopes and review are necessary:
existing auth/payment limiter does not admit these scopes, and reusing
payment scope or permissive callback is forbidden. No rate grants added.
Candidate connector shares existing exact raw ACL and effective function
allowlist audit, full certificate verification, role-specific DSN and bounds;
driver tests use local fake TLS/driver only, not actual Neon connection.
Connection requires approved real role-specific TEST login, never owner
connection or raw claims; fixture uses NOLOGIN roles and local session
authorization solely on disposable PGlite. No raw caller-selected SQL,
role, claim, DSN, key, grant, payment or privileged function.

No full route group is admitted: guest collection, signed slot reader
(candidate pins local auth.uid bootstrap only), signed seller ACCEPT
*worklist* (accept mutation exists but aftercare queue is PACK/HANDOVER),
batch/receipt and staff fulfilment, private return-intent/grant issuer
(0231 independent packet), payment/refund statuses and stock role/site/lot
each require their own same-build route, independent issuer permission,
commit rate and separate per-role connector/preflight. Do not insert them
into core allowlist, reuse a payment or old aggregate-grant key, or forward
unknown paths. Their own previously proven local native lanes are retained.
No actual hosted login, provider, payment or release; no live scope activation.

## Separate hardening revision
Original 0256 source/history and its verified manifest remain untouched. This
revision adds exact `Sec-Fetch-Site: same-origin` and URL-userinfo denial,
a per-request 30-second aggregate deadline, bounded connector/SQL/session/host
stages, late connector disposal and bounded cleanup even if disposal stalls.
Commit request loss still yields outcome-unknown readback, never retry.
Initial backend verifier and rich host binding are deadline-bounded.
`node --test review-0256-hardened/hardening.test.mjs` exercises rejected
same-site, late connector with never-resolving disposal and hanging initial
backend review. No native grant or policy is changed; full 100-stage replay
also rerun using the hardened HTTP boundary.
