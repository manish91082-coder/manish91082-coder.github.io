# Portable reviewed TEST host deployment entry

**No host provisioned, account activated, provider/DB/auth contacted, bill incurred,
LIVE entry enabled or external credential supplied.** Local synthetic tests only.
The new trusted bootstrap wires existing host, payment/identity/SQL guards and
storage ports; it is not a public deployment or release command.

## Bootstrap contract

Use a separately reviewed server-only bootstrap. Supply the actual platform
observed immutable version/deployment ID and private bindings to
`createCommercialDeploymentEntry({env,observedDeploymentId,neon,authFetch,providerFetch})`.
Never take those values from HTTP body, URL or forwarded headers.

- `env.GRAMSETU_MANIFEST_JSON` exact packet bytes and separately reviewed
  `GRAMSETU_MANIFEST_SHA256`; `GRAMSETU_PRIVATE_RUNTIME_JSON` contains the
  exact origin, sourceSha, deploymentId, testModeAuthorized, privateConfig,
  roles, reviewedBinding. Missing, malformed, unsigned/mismatched reviewed
  scope or LIVE input fails closed. CLOSED requires no active config/roles.
  A normal PROTECTED_TEST cannot enable payments. A reviewed TEST packet
  additionally requires the exact independently signed reviewer scope from
  REVIEWED-HOST.md. It still requires the actual canonical SQL payment gate.
- Roles contain one exact connectionString, expected hostname/database/login,
  roleVerified and reviewEvidenceSha256. The required and only enabled role
  set derives from private authorized switches, and every login must differ
  and match the reviewed Neon Data API endpoint's branch/database. The
  bootstrap must have checked actual login grants and corresponding review
  evidence independently; this wrapper is not an automated privilege audit.
  Neon serverless driver injection must be a pinned reviewed package:
  [Neon HTTP driver](https://neon.com/docs/serverless/serverless-driver).
- Pass explicit Auth and TEST provider Fetch transports in the bootstrap;
  never let client arguments select URL, DSN, key, provider or role. Handler
  receives the platform's original Fetch Request unchanged. Incoming host/path
  is checked by the existing adapter, and webhook raw bytes stay untouched.
  No secret or private config serialization to the client, logs or assets;
  failure response is generic private no-store.
- ASSETS binding is a private trusted asset fetch port, not a user URL fetch.
  Only exact manifest names map to the fixed asset path. Binary reader checks
  response status, no redirects, declared and actual stream bounds (5 MiB);
  existing host verifies each actual SHA-256 before serving. Put only the
  allowlisted static files in the asset directory, not raw manifests, config,
  keys or private documents. Do not place an ungated static CDN path in front.
- PRIVATE_REVIEW_OBJECTS, APPROVED_MEDIA_OBJECTS, PRIVATE_INTAKE_OBJECTS
  are distinct private object namespaces/buckets, not publicly accessible bucket
  URLs. Retrieval and derivative are read-only ports and validate key scope.
  Intake is a conditional atomic create with If-None-Match: *, bounded verified
  bytes, private metadata, no overwrite/delete/list. A failed precondition
  triggers existing exact-byte readback verification; no substitute content
  or blind success. Each object read is stream-bounded to requested size and
  max 8 MiB. Independent trusted review/publisher service must provision exact
  approved source/derivative links; this is not an auto-approval or rights grant.

## Cloudflare candidate mapping (not deployed)

Current official evidence: [Node crypto compatibility](https://developers.cloudflare.com/workers/runtime-apis/nodejs/crypto/),
[static ASSETS binding](https://developers.cloudflare.com/workers/static-assets/binding/),
[exact HTML handling](https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling/),
[R2 object API and conditional PUT](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/),
[Neon serverless](https://neon.com/docs/serverless/serverless-driver).
Candidate Worker uses nodejs_compat, reviewed supported compatibility date,
assets.run_worker_first: true (otherwise static bypasses authorization),
assets.html_handling: none, and default no fallback. No secrets/private records
in static assets. Use the host's actual version metadata and map to an observed
identifier such as worker_<UUID>. A version is known after upload: resolve its
reviewed private binding from a restricted private runtime config service/record
after exact protection/review, rather than trying to pre-guess version ID or
changing it in public configuration. Secret-manager credentials remain separate
and server-only. Example bootstrap wiring concept (not a deployable script):
```
const handler = createCommercialDeploymentEntry({
  env: resolvedPrivateBindings, observedDeploymentId: actualVersionIdentifier,
  neon: reviewedPinnedDriver, authFetch: trustedAuthFetch,
  providerFetch: authorizedTestProviderFetch
});
return handler(originalRequest);
```
This also works in a portable Node Fetch server with separately trusted TLS
request URL and equivalent private asset/object ports. Cloudflare VFS is not
persistent evidence storage ([fs docs](https://developers.cloudflare.com/workers/runtime-apis/nodejs/fs/)),
so do not store documents in it. No automatic provisioning or vendor choice.
[R2 pricing](https://developers.cloudflare.com/r2/pricing/) depends on usage,
and static Worker-first requests can incur runtime charges. Commercial account
eligibility, capacity, actual data-location/processor terms, hard spending cap,
bucket privacy, reviewed credentials, real mail/merchant/protected host
acceptance and owner-approved costs remain external. No permanent zero-cost
or commercial eligibility claim.

## Local runnable acceptance

```sh
node --test scripts/gramsetu-commercial-payment/deployment-entry.test.mjs
```
Three tests cover real local packager static bytes with fully mocked ASSETS,
closed/protected/explicit signed TEST activation, exact mode/branch/login,
manifest/source/header tamper and no LIVE, provider CSP enabled only in reviewed
TEST. Mock object binding validates conditional replay/no overwrite, hash and
namespace rejection, oversize and bounded stream rejection. Test fixture source
identity is synthetic; no provider network call or real storage implementation
tested. Platform acceptance still requires the exact selected runtime's
metadata/config resolution, asset behavior, credential/role denial, signed
checkout replay, verified private object upload/read, sizing and rollback.
