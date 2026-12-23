# Private reviewed LIVE pickup-online software boundary

**No actual live release, credentials, reviewer keys, provider requests, account
provision, host deployment, spend or funds.** Positive configuration tests use
synthetic signatures, synthetic gate records and injected fake transports only.
This new LIVE-capable entry is independent of the previous TEST-only entry.

## Private artifact and independent release review

- Import-only `assemble_inert_live_pickup` accepts an exact CLOSED packet,
  independently reviewed public LIVE binding SHA and approved text artifacts. An exact provider-qualified deployment ID must be nominated: VERCEL `dpl_[A-Za-z0-9]+` or CLOUDFLARE_WORKERS `cfw_<lowercase UUID>`. This nomination does not attest deployment or grant launch.
  It reuses prior exact validation in a private temporary workspace, retains
  original closed parent manifest digest, prepares a separate live-mode candidate
  and all optional flags off. It does not promote any TEST packet or credentials,
  sign/issue any grant, attest evidence truth or deploy. Packet still marks
  production_ready false.
- `preflightInertLivePickup` validates exact private release packet bytes
  against the signed completeReleasePacket fingerprint. It checks exact
  source/deployment/provider/origin with the current v2 readiness packet; per-scope hosted synthetic evidence coverage and approval digest over both evidence arrays; low-risk village nonfood and MP Art/Handloom first
  scope rows (CITY_FRANCHISE/PICKUP/ONLINE only); all software/external evidence
  layers and distinct report references/digests/timestamps; independent
  Tech/Operations/Owner review identity and order; exact static build hash;
  no optional capability silently enabled. Existing private readiness checker
  must verify actual evidence and authorized reviewer roster separately:
  structure/signature never proves the factual content or real-world eligibility.
  Standalone preflight always returns activationEnabled false.
- The private `createReviewedLivePickupDeployment` requires observed immutable
  deployment ID, exact manifest bytes/hash, separate private review binding,
  signed exact scope and completed independent business/merchant, real device,
  actual provider sandbox and host readiness evidence. It requires new private
  0193 release record ID (not a browser value), same immutable release packet
  bytes, and three distinct least-privilege verified database login identities
  for rate, payment, and launch readback. Test authority/keys cannot activate
  this path. Existing CLOSED/PROTECTED_TEST and TEST-only deployment entry
  retain their default restrictions. All home/cash/COD/POS and other optional
  flags are false; no automatic public signup or payout.

## Mandatory independent DB gate (0193)

The live entry grants no database privileges or records; it invokes only
`SELECT gramsetu_live_launch_runtime.read_release($1::uuid) AS value` through
a reviewed login of the separate NOLOGIN-role grant. It fails closed if the
exact configured release doesn't exist or is inactive, expired, revoked,
scope-inconsistent, unverified, mismatched, or unavailable. The reviewed host
independently checks the gate on **every** request. Existing payment START/VERIFY
SQL authorization remains required. Direct browser Data API cannot rely on the
host check; migration 0193 must independently block direct JWT live mutations
outside current exact release scopes, including revocation. Do not wire the live
entry until that native DB release gate and role-denial evidence pass.

The signed host binding and readback must agree on exact release UUID, source
SHA, observed deployment, hostname, database, provider account, mode/service/
method, release packet evidence, validity and backend binding SHA. The backend
binding digest is SHA-256 of UTF-8 canonical sorted JSON of these exact strings:
sourceSha, origin, dataApiUrl, authBaseUrl, authIssuer, authAudience,
authCookieName, merchantAccountId (`liveBackendBindingFingerprint`).
Every offer scope row must match the reviewed PIN/category, exact shared daily limit (the DB aggregates across offer scopes) and exact report SHA from that PIN/category's v2 scope_evidence entry. Third categories are rejected. The release `scope_evidence_sha256` must equal SHA-256 of canonical sorted JSON
of the approved readiness packet candidate.scope array, sorted by pin/category
(`liveScopeEvidenceFingerprint`). Host validates returned exact distinct
offer scope rows against approved pin/category rows and sum of offer daily limits
per pin/category ≤ approved daily limit, with all approved rows represented.
The DB gate independently enforces current offer/merchant/seller/quantity/
value/order limits and historical evidence. Merely typing a digest or boolean
is not sufficient business approval.

If new sales are revoked or the release record is not current, the public
host denies operations. An already approved private recovery/finance worker
must still safely reconcile pre-existing provider late captures, voids or
refunds under immutable original provenance and independent authorization;
never reopen customer sales just to handle old money.

## Local tests and rollout boundary

```sh
node --test scripts/gramsetu-commercial-payment/live-candidate-preflight.test.mjs
```

Tests create inert temporary candidate bytes from the actual packager with a
synthetic source identity, generate only ephemeral synthetic signer keys,
mock all database/Auth/provider transports, and prove positive configuration
verification + denial on missing reports, wrong merchant, wrong evidence or
scope, unsupported service, missing independent signatures, wrong backend
binding/role, revocation, or broadened daily limit. No real payment initiated.
The exact native 0193 ACL and direct-RPC tests must independently pass; these
host mock tests do not substitute actual database deployment or provider sandbox.

The first actual release still needs owner-reviewed business, eligible hosting
and cost, actual tested Auth mail/account behavior, approved merchant and exact
provider sandbox, secure image/source artifact pipeline, actual seller-of-record,
real device and physical handover, support policy and reviewed scoped business
controls. Actual platform-specific version metadata and private review record
resolution must be verified. Do not describe this as public ready or send an
actual customer payment until separate authorization and all launch gates.
