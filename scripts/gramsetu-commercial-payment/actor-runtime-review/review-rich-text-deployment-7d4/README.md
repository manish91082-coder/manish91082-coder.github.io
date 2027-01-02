# Rich V8 TEST approved-text deployment sub-adapter review
Exact committed 7d4c54cdac6c33dd170757090ecf6e8be85d4a65 source/archive review,
not a deployed host. Historical 9a8b83769c7b2040bcc2af29f41da68c66013416 review
remains distinct (historical package manifest SHA256
bc044cc6409c440d518ae0a52abd4d8b6a8a6e1ed81134664b7128eef587c464). The previous
rich binder is preserved; binder-text.patch is the exact optional change
against SHA256 74ccb37965e3d956f5a164bd2f46df4adb82162ef23f21c1b4b1aba42d02aede.
The previous approved-text-handler.mjs is reused byte-for-byte (SHA256
c6f1e8120355170a85ad565dd336122f842972508b25d9833d64bb82d62b6f8a).
No duplicate authorization algorithm or production modifications.

Run `GS_REPO_ROOT=<repo> ./run-review.sh`. This rebuilds the exact committed
7d4 closed source packet (archive b80d4b2a4a22a5aec6403799a53ef3e59d2759e786c5606ca7259512d800dbbd,
closed manifest e65ec54dc77970defb7a66082f75087433099091b500720ec6a9e807aa3dfc53).
All test signers are ephemeral synthetic Ed25519 keys. No real credentials,
account, provider or network. Current root can be later if pinned code is
unchanged; the archive itself is still the exact committed 7d4 commit.

## Exact reusable interfaces
- Existing legacy `deployment-entry.mjs`/`host-adapter.mjs` are not a rich
  V8 deployment path. They accept legacy CLOSED/PROTECTED_TEST/
  REVIEWED_PAYMENT_CANDIDATE manifests, and their static asset port can
  serve content-addressed terms. Never use that static path for private V8
  approved texts.
- Optional `prepareRichTestArtifact({...existing,opsTextApproval})` validates
  exact canonical GS_RICH_OPS_UI_BINDING_V1 and artifact manifest via the
  existing canonical loader, TEST full_synthetic mode, source/route digest,
  narrowly allowed groups and all required existing operations. Only
  RICH_CITY_OPS_UI_BUILD is enabled in addition to existing RICH_CITY_BUILD,
  all other 17 declarations stay null, source assets identical. The
  manifest includes approvedTextManifestSha256; parent signed artifact
  fingerprint covers the precise build bytes and content digest. No
  approved text bytes or static artifact directory enters the archive.
- Parent `host.approvedTextAdmission(req,opsManifestSha256,artifactManifestSha256)`
  requires both exact signed digests, matching HTTPS origin, exact method
  and content path, current host review; generic `admit` and payment
  admission are unchanged. This is path admission, not authorization.
- `createReviewedTextDeploymentAdapter({enabled,artifact,host,
  observedDeploymentId,authenticate,verifyGrantCurrent,registrations,
  clock,deadlineMs})` returns `{enabled,handles,handle}`.
  Absent/false configuration stays closed. `registrations` is a finite
  private registry (<=16) of signed TEST actor/session/generation/role
  scopes, independent approvals, trusted reviewers and approved immutable
  bytes; it is not an automatic signer or account activation. The
  trusted current cookie lookup is bounded and selects a registry key,
  never a browser caller-supplied role/scope or header actor. The existing
  secure handler independently checks current host, signed grant and
  cookie session before and after exact immutable bytes. A registry entry
  with invalid signature/content is fail-closed by the underlying handler.
  enabled means configured candidate, not proof every registry entry is valid.
- Future dispatcher must reserve `/api/gramsetu/ops/artifacts/text` and
  `/gramsetu/marketplace/commercial-artifacts` including their slash
  subpaths across **all** methods; call adapter.handle only when expressly
  commissioned for the exact signed artifact, otherwise deny. Never let
  an unavailable/invalid/404/403 result fall through to legacy API,
  static storage, CDN, generic RPC or alternate actor. The existing
  browser wrapper still deliberately rejects GET unless a separately
  reviewed mount is commissioned; the actual canonical browser offer
  loader is tested via this exact local adapter.

## Verified integration and unchanged boundaries
Actual archived build reconstructed, two declaration delta only, signed
host binder exact inventory and bytes, current separate text admission,
actual canonical enrollment/terms/privacy/document and buyer offer GET
loaders through this adapter. No network. Original eleven rich binder
tests passed with only exact source pin reissued including no generic GET, old default closed,
payment admission, actor/cookie view disposal, timeouts and stale review.
Five new integration groups passed including wrong source/host artifact
fingerprint with same content manifest, unauthorized group, extra static
file, revoked host, wrong current actor/session/role/generation and policy,
reserved malformed path and explicit disabled boundary.
The preexisting canonical managed auth test additionally proves that an
ordinary same-origin GET without Origin is denied **before upstream
fetch**. See final source pins, not logs.

## Actual commissioning still required
Existing `createNeonCommercialAuth.currentSession` checks exact Origin
even for GET. Vanilla canonical V8 offer GET has no Origin header in
normal browser Fetch. Do not forge/inject Origin or bypass this check.
An independently reviewed exact GET-only managed-session adapter must
validate trusted same-origin Fetch metadata + exact approved offer hash
route, then retain existing uncached cookie and signed branch JWT
validation. Current managed session ID is opaque string (up to 200
characters), not guaranteed UUID, and no issuer generation is provided.
A real trusted issuer mapping must bind an opaque reviewed session
identifier/generation, actor, exact role, expiry/revocation and scope
without treating claims/hash as authority or exposing raw session ID.
The native canonical policy/document/offer grant verification callback
must likewise establish current ownership/assignment, versions and
reviewed role; no direct service-role blanket or unauthenticated text
fallback. Actual independent exact current source and host approval,
separate host dispatcher wiring, real issuer fixture and real protected
host/browsers, CDN/cache, rate/rollback evidence are outstanding. The committed staff-correction source was reassembled here byte-for-byte; historical 9a8 proof remains separate. No source SHA relabeling. No real data, provider, live commerce, deployment, credentials
or release flag was changed. Do not commit archives, logs, secrets or
private paths.

The independent dispatcher and GET-only managed session verifier are developed
by a separate review stream. Their exact current-source integration must
use this prepared artifact token and these pinned modules, not the old
9a8 binder or an opaque injected callback.
