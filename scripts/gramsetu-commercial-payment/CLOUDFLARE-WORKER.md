# Private Cloudflare Workers entry for reviewed LIVE pickup

**Not hosted, publicly routable or activated. No credentials, R2 namespace, DNS/Access
change, billing, provider request or spend.** This adapter only integrates the existing
server-side review and release controls. It does not activate TEST payment or other channels.

## Runtime boundaries

- The Worker default export is cloudflare-worker.mjs. The inert Wrangler example sets
  nodejs_compat, workers_dev: false, preview_urls: false, no routes and explicit
  GRAMSETU_CF_ACTIVATION: off. The placeholder bucket names are intentionally unusable.
  Independently check any existing Worker has no leftover public aliases or routes.
- The only version input is native env.CF_VERSION_METADATA.id from the
  [Cloudflare Version metadata binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/version-metadata/).
  A valid lower-case version UUID maps to cfw_<UUID>. An absent, malformed or all-zero
  UUID fails closed; request headers, URLs, reviewed packet, traffic-assignment ID and
  Wrangler-local fixture metadata are not real native platform observation. The Worker
  also pins the exact source SHA and custom HTTPS origin fixed in its version variables.
- [Worker-first static routing](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/)
  (run_worker_first: true, html_handling: none, not_found_handling: none) prevents
  direct static bypass. Match only exact allowlisted path and SHA via the bound ASSETS
  reader. Workers' version-specific ASSETS must not have a parallel unauthenticated route.
- PRIVATE_RELEASE_REGISTRY must be a dedicated [private R2 binding](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/)
  with no r2.dev or custom public endpoint. Only get(reviewed-live-pickup/cfw_<observed UUID>.json)
  per request, with bounded and exact observed-size UTF-8 decoding. APPROVED_MEDIA_OBJECTS
  is a separate private derivative bucket; no originals, release packets, applicant
  evidence or identities. In code it is passed as a shaped read-only port, not a
  platform read-only IAM role: separately lock down bucket administrators, deployment
  writers and actual binding resource names. Never map these buckets to asset directories.
- The version's [private Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
  hold independent approved reviewer public keys and separate provider secrets. Store
  no signing private key, owner DSN or database password in R2, static files, logs,
  client config, example config or Git. R2 cannot choose arbitrary keys or secret names.
- The existing portable exact reviewed gate still checks the current scoped release on
  every operation, and DB SQL independently gates direct calls. Five distinct native
  least-privilege Neon logins: rate, payment, launch, pickup reauth, approved-media read.
  The server constructs fixed bindings and core validators bind reviewed role provenance,
  exact branch and login. No grant is created here; verify native permissions,
  wrapper-only execution, no unrelated table/role inheritance or RLS bypass. The
  [Neon HTTP driver](https://neon.com/docs/serverless/serverless-driver/) is pinned in the
  lockfile. Follow [Neon least-privilege guidance](https://neon.com/docs/security/security-overview/).
- Fixed reviewed Neon Auth base and known Razorpay operations only, HTTPS and no
  redirects or arbitrary URL parameter. Original Fetch Request passed unchanged for
  webhook bytes. Missing assets/config/reviewer root or independently current signed
  release fail before exposure; never cache private responses or reopen new sales for
  recovery/refunds.

## Private config schema and bindings

Registry envelope exact keys: schema_version (integer 1), deployment_id (native-derived
cfw_<UUID>), manifest_json (string containing exact packet bytes), manifest_sha256
(raw byte SHA-256), runtime (object). Max object 1,700,000 bytes; current release packet
string max 1 MiB. Write with application/json metadata through separate authorized
operator channel. The Worker never writes this key.

- runtime keys: origin, sourceSha, deploymentId, testModeAuthorized (false),
  liveModeAuthorized (true), privateConfig, roles, coreCapabilityReviews, reviewedBinding.
- privateConfig keys: mode (live), allowedOrigin, authProxyEnabled, paymentEnabled,
  pickupReauthVerified, publicMediaVerified, customerReceiptsVerified, externalFiscalVerified (authorized true),
  enrollmentReviewVerified (explicit boolean; optional signed staff-only capability), dataApiUrl, auth, payment.
  auth is {baseUrl,issuer,audience,cookieName}; payment is {mode,allowLive,accountId,keyId}.
  No home/cash/COD/POS/batch, public enrolment, password reset or private evidence switches.
- roles keys: rate, payment, launch, reauth, media; each exact
  {expected:{hostname,database,login},roleVerified,reviewEvidenceSha256}. Actual DSN
  instead comes from the fixed version's GRAMSETU_CF_NEON_RATE_DSN,
  GRAMSETU_CF_NEON_PAYMENT_DSN, GRAMSETU_CF_NEON_LAUNCH_DSN,
  GRAMSETU_CF_NEON_REAUTH_DSN or GRAMSETU_CF_NEON_MEDIA_DSN secret.
- coreCapabilityReviews keys: support, pickupReauth, mediaStorage, customerReceipts, externalFiscal
  (reviewed SHA-256), plus enrollmentReview iff optional staff review is enabled.
  Exact customer receipt template map is mandatory, signed and checked against the
  current native launch record per approved offer. Staff review never enables public registration.
  reviewedBinding keys: scope, approvals, releaseId, releasePacketJson. Scope/packet/roles
  are compared by the existing exact reviewed host and canonical SQL gate. R2 runtime
  may not supply trustedReviewers, credentials, or verification callbacks.
- Separate version trust root secret GRAMSETU_CF_REVIEWER_ROOTS_JSON is the exact map
  {TECH,OPERATIONS,OWNER}, with each {reviewerId,key} containing the authorized public
  Ed25519 SPKI PEM. Additional secret-text keys: GRAMSETU_CF_RATE_HMAC_SECRET,
  GRAMSETU_CF_REAUTH_EVIDENCE_SECRET, GRAMSETU_CF_PROVIDER_KEY_SECRET,
  GRAMSETU_CF_PROVIDER_WEBHOOK_SECRET. Privilege separation is an actual operating setup
  requirement, not proven by R2 storage or config field names.

## Staging and noncircular version review

Local-only asset stage (exact manifest and per-file byte hashes; root packet and stray files
never copied). Use a fresh, independently reviewed isolated input and output directory.
The default example looks for .cloudflare-allowlisted-assets next to its config.

~~~sh
python3 scripts/stage_gramsetu_cloudflare_assets.py \
  --candidate <private-inert-candidate-dir> \
  --out scripts/gramsetu-commercial-payment/.cloudflare-allowlisted-assets \
  --manifest-sha256 <independently-reviewed-raw-manifest-sha256>
node --test scripts/gramsetu-commercial-payment/cloudflare-worker.test.mjs
~~~

After separate owner/plan authorization only: privately nominate an immutable version
with the reviewed fixed bindings, source, and exact asset bytes. The assembler checks
deployment-ID syntax but does not incorporate it in manifest/static bytes; any local
synthetic ID used to compare prospective build bytes is not a platform observation,
approval or deployable release. After private upload rebuild with the actual immutable ID
and byte-compare exact asset/manifest; if they differ, do not relabel or activate.
An eligible new version must carry GRAMSETU_CF_ACTIVATION value
eligible-for-independent-live-review before upload but remain unserved with no
review-registry row or public routes. This gate only permits private lookup.

Obtain exact native UUID through the [Worker Version API](https://developers.cloudflare.com/api/workers/versions/methods/get/)
and verify runtime behavior in private hosted rehearsal, including ASSETS exact path,
version ID/trusted runtime, private R2, raw webhook, actual identity, provider sandbox,
native SQL role denial, current release/revocation and independent business evidence.
Only after this separate verified owner/tech/operations approval can the exact signed
record be placed in its server-only version key and canonical DB release agreed.
Changing variables, code, asset bytes or secrets requires a newly observed immutable
version and new review. No public route or open preview before release authorization.

Measure real CPU, memory, request count and DB/R2 latency and validate commercial
terms, regional/privacy/merchant requirements and actual plan/caps before use.
[Worker limits](https://developers.cloudflare.com/workers/platform/limits/) and
[R2 pricing](https://developers.cloudflare.com/r2/pricing/) apply: this conservative
baseline does per-request config and release readback and Worker-first gating, so
it is **not** a permanent free-tier or capacity claim. Do not upgrade by default.

## Local assertion scope

Actual Worker entry with real portable reviewed gate and packaged candidate static
bytes reached protected static 200 in a signed synthetic R2/role fixture, then 503
on revocation, missing template or altered signed receipt template. Exact optional
staff-only review passed under separately signed capability; a registry-only flag or
public signup did not. Invalid native metadata, R2/manifest, DSN roles, forged reviewer roots,
unsigned package, altered scope, direct packet path and forwarded host denied.
No actual platform, provider or Neon credentials/network were used. Current native
ACL, hosted version binding, release approvals and production readiness are not
proven by these checks.
