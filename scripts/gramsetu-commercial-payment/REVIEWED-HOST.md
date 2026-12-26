# Exact reviewed commercial provider host

**No deployed host, provider sandbox account, remote requests, real payment,
database grant, signer issuance, public activation or production-ready claim.**
CLOSED and separately authorized PROTECTED_TEST still cannot pay and cannot
load provider origins, regardless of client flags. This is an isolated host
capability and release boundary, not commercial GO.

## Candidate preparation

- Run the existing closed packager and protected binder with exact reviewed
  source and SHA. The new import-only Python helper
  `bind_reviewed_payment_test(protected, output, expected_parent_sha256=...)`
  validates exact protected manifest bytes and all assets, uses a fresh output,
  then toggles only the existing client payment flag in the TEST artifact. It
  does not issue an approval, change original artifacts, accept secrets, or
  create a LIVE packet. Mode becomes REVIEWED_PAYMENT_CANDIDATE with
  payment_mode=test, pinned source, parent digest, exact HTTPS origin and per-file
  integrity. production_ready remains false.
- Deployment bootstrap (not in the browser or packet) supplies the host-observed
  deployment ID, a signed exact scope, private trusted reviewer role-to-public-key
  roster, and the existing distinct reviewed committed DB runners, Auth/provider
  transports and secrets. The scope binds the canonical manifest fingerprint,
  source SHA, origin, deployment ID, mode, provider/merchant/key ID, Neon
  Auth/Data API/site cookie/issuer/audience, an evidence digest map, issue and
  expiry. `commercialManifestFingerprint` and `commercialApprovalMessage`
  define deterministic JSON, domain-separated signing bytes, not a signing tool.
  Approval expiry is checked on every request (no more than 24 hours). Only safe
  integer timestamps are accepted. The package never contains signers or grants.
- Reviewer identity, public keys and deployment identifier are provisioned as
  independent trusted host config. Do not supply them from request, hostname
  override, app data, reviewer body or public file. The launch process must check
  the actual private approved evidence corresponding to its digest before it
  signs. A valid signature proves signer/packet binding, not the truth of the
  external evidence. TEST requires the assigned TEST_TECH key and distinct
  protected host, restricted-role and sandbox merchant review evidence.
- No authorization bypass: the existing email/password/session proxy still
  verifies the real hosted session/cookie/token. Browser payment never gains SQL
  authority, and the existing runtime uses the separate canonical DB provider
  authorizer at START/VERIFY, scoped amounts, idempotent durable intent and verified
  evidence. Key prefixes and account/mode match the reviewed scope.
- The private interface accommodates a future separately created exact LIVE
  artifact only with unique Tech, Operations and Owner keys and identities,
  ordered approvals, the complete business/merchant, sandbox, hosted, permission
  and operations evidence fingerprints, plus a private bounded
  `verifyLiveStillApproved(scope, {signal})` revocation/current release-record callback
  (false/error/absent or 1.5 s timeout denies). No live builder, signer or release-record service
  is supplied, and the independent existing SQL live entitlement remains
  mandatory. Do not provide an always-true callback. A genuine deployment record,
  revocation service, eligible host/license, exact JS/provider/merchant
  configuration, protected sandbox evidence and owner approval remain separate.

## HTTP boundary

Only reviewed candidates receive the fixed provider script URL and exact
payment iframe origin in CSP; no wildcard, unsafe-inline, global frame allowance,
or browser merchant secret. Additional provider CSP requirements, if observed
in the authorized provider sandbox, require a separate exact review. See
[Razorpay Web Standard Integration](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps)
and the [official browser payment package’s CSP notes](https://www.npmjs.com/package/@razorpay/razorpay-js).
There is no external script fetching or third-party account request in the tests.
Allowed Auth and Data API endpoints are exact and on the same reviewed branch
and region. Same-origin app auth, unmodified raw request into webhook signature
verification, hashed public build bytes, no-store response/asset behavior and
existing static allowlist stay in the same host adapter. Data below the runtime
boundaries stays private and independently role-scoped.

## Test commands and result

```sh
node --test scripts/gramsetu-commercial-payment/host-adapter.test.mjs \
  scripts/gramsetu-commercial-payment/reviewed-host-binding.test.mjs
```

Tests use isolated temporary static artifacts, generated synthetic test keys
and completely mocked Auth/provider/DB. Existing closed/static behavior, parent
binder asset integrity, missing/malformed review, manifest/deployment/branch/mode
mismatch, expiry, hostile origin, hosted same-origin active vs revoked mocked
identity, one mock provider test order POST across exact retry, canonical
readback/callback, preserved raw synthetic webhook bytes, and independently denied
SQL live gate were exercised. No test tried to initiate a LIVE provider call.
If CI uses an explicit payment test list, add the reviewed host test there.
