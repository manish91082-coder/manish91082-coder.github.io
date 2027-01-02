# 0257 signed claimless TEST pickup read HTTP candidate
Exact source baseline 7d4c54cdac6c33dd170757090ecf6e8be85d4a65. Review only,
no host, database migration outside disposable local DB, role activation,
provider, real customer, production records or external calls. Two dedicated
NOLOGIN roles, each with precisely challenge and typed read function. Existing
signed profile, canonical functions, ACL, RLS and permissions remain unchanged.
Profile private clone changes exact lane predicate only. Private canonical 0155
slot and 0150 seller acceptance projection clones replace their actor read
with verified explicit actor inside new private schema. Acceptance additionally
filters exact profile offer and slot, preserving canonical seller/current
checkout and existing order-first lock checks. No raw auth claims or set_config.
The signed native request verifies profile, deployment, role, key, scope,
actor/session, transaction/PID, operation, PIN, slot, expiry, bounded limit and
distinct dual-review MAC. Admission/profile revocation lock; result is only
scoped three-field slot or exact nine-field ACCEPT row, no PII/proof/payment.
SLOTS and ACCEPT require different role logins, keys and connection handles.

## Reproduce
Prerequisite preceding portable `review-0256-hardened` (unchanged native fixture
hook digest in source pin). From this folder verify SHA256SUMS/SOURCE-PINS. From
actor-runtime-review parent, with existing pinned PGlite dependencies:
`node --test review-0257/driver.test.mjs`; `node review-0257/verify.mjs`.
Native driver unit is local fake TLS only. Native replay builds exact 132+
0205–0246, adds candidate only in isolated disposable DB, verifies canonical
source/ACL/RLS parity and empty default-closed roles. Then reuses exact 0231
same-order fixture plus 0256 hardened core HTTP boundary, adding two
independently signed synthetic read lanes; no original source file modified.
Actual HTTP slot shows one exact valid slot; signed seller ACCEPT queue shows
same reserved order, then after seller acceptance becomes empty. Wrong role,
missing/invalid dual admission, session rotation, revocation, closed slot and
cross-site/wrong expected actor/wrong request deny or empty as applicable.
Exact orders/stock unchanged by reads. Core quote/submit/owner list/accept,
alternate cancel/replay/rollback and original receipt/return/refund chain
remain same fixture; no hosted proof or actual provider.

## Host integration boundary
`createScopedPickupReads({enabled,profile,profileSha,scope,proofKeys,connect,
hostAdmission,currentSession,limitGlobal,limitActor})` accepts exact same-origin
POST /api/gramsetu/rpc/private/list_my_city_commercial_pickup_slots with
{p_scope}; and aftercare/private/list_my_city_commercial_operations_work with
{p_operation:'ACCEPT',p_limit:1..20}. Other operations deny. Scope exact
{profileSha,sourceSha,origin,deploymentId,archiveSha256,pin}. Proof keys
{SLOTS,ACCEPT}; connect receives only these server-selected operation labels.
`createPinnedPickupReadConnect` provides candidate restricted TLS+ACL driver
with independent profile roles/DSNs/transport review; no actual login
available. Require independently reviewed host/profile/backend binding,
current real managed auth session, committed rate scopes and reviewed
admission issuer before enabling. Existing slot candidate raw local auth.uid
bootstrap is not reused. Existing PACK/HANDOVER, receipt, return/aftercare and
payment lanes are not automatically admitted; their separate existing signed
native grants remain independently required. No broad role/grant interpretation.

## V8 path correction
The original historical 0257 evidence used the private RPC spelling for
ACCEPT. Current V8 puts this operation in the aftercare route inventory.
This separate variant accepts ACCEPT only at
`/api/gramsetu/aftercare/private/list_my_city_commercial_operations_work`
and does not rewrite or alias the private path; PACK/HANDOVER still deny.
The SQL source, role, pin, keys and original 0257 evidence remain unchanged.
