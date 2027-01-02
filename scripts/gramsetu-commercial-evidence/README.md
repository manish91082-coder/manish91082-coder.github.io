# Private catalogue evidence retrieval contract (0169)

Dormant, read-only server capability; not the private storage implementation or
an upload/review approval. No credentials/logins created and no migration
applied to hosted data. Only the trusted private evidence service provisions
immutable exact artifact locators. The user-facing app never receives a locator,
bucket name, source path, secret or provider URL.

## Server boundary
- Configure separate login (owner-approved later) granted only
  `gramsetu_commercial_catalogue_evidence_runtime`, using SET ROLE in its
  isolated service; never grant it to Neon/browser roles/shared app account.
- Exact server-only SQL:
  `SELECT gramsetu_catalogue_evidence_runtime.authorize_review_artifacts($1::uuid,$2::uuid,$3::uuid)`
  parameters verified canonical reviewer user ID, draft ID, manifest ID.
  The DB resolves current independent scoped reviewer and current exact producer
  consent, seller/producer activation, canonical draft, policy and evidence.
  Returns only bounded logical descriptors to server. Missing exact locator,
  wrong hash, wrong account, revoked approval or incomplete manifest denies.
- Host POST same-origin, secure cookie-managed auth, CSRF/origin check and
  request-size/rate-limit gates. Body exactly `{draftId,manifestId}`, no user ID,
  storage key, URLs, token, role, grant or arbitrary fields. The host passes
  independently verified session context to
  `createCatalogueEvidenceRetrieval({auth,db,storage})(requestContext,body)`.
- `auth.verifyReviewer(requestContext)` does actual server-side provider session
  verification, returns `{userId}` canonical UUID; no browser role inference.
- `db.authorizeReviewArtifacts(userId,draftId,manifestId)` only the above
  parameterized SQL over dedicated scoped role; no general SQL execution.
- `storage.getBytes(logicalKey,maxBytes)` actual authorized private bounded byte
  retrieval, returning Buffer or Uint8Array; must stop while reading at
  maxBytes+1, never follow URLs, arbitrary object keys, local filesystem paths
  or redirects. No default external adapter is implemented. Map only trusted
  logical namespace `catalogue-evidence/<manifest-uuid>/<opaque-id>`.
- Module validates exact descriptor set, per-text 256,000 bytes, per-image
  8 MiB, total 12 MiB, exact byte lengths, hashes and MIME allowlist; verifies
  strict UTF-8; image header check server plus exact byte hash and actual browser
  decode by catalogue component. All responses are all-or-nothing. Reverify
  provider identity and exact DB authorization after reading and before delivery.
- Successful JSON response (Cache-Control: no-store, no URL/token/key):
  `{manifestText,originText,rightsText,complianceTexts:{type:text},mediaBase64,mediaType}`.
  Host no-store and no request/response logging. Browser injected loader converts
  mediaBase64 to Uint8Array as `mediaBytes`; module 0163 rechecks exact SHA and
  decodes image before review confirmation. Evidence texts must be rendered via
  textContent, never HTML. Error is generic `commercial_evidence_unavailable`,
  no private path/evidence/provider error echoed to browser.
- Author/producer/Ops cannot retrieve reviewer evidence merely through an
  enrollment or role; reviewer can only retrieve current exact site-granted
  independent reviewed candidate. No successful retrieval itself approves or
  publishes anything.

Initial scope supports exact UTF-8 evidence artifacts and PNG/JPEG/WebP images.
PDF or other formats require a reviewed safe preparation pipeline and exact
artifact hash; don't mislabel or silently substitute transformed evidence.
No real private content was retrieved in tests.
