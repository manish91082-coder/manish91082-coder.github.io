# Approved Hindi text host route review only (TEST)
Exact browser contracts from source 9a8b83769c7b2040bcc2af29f41da68c66013416.
The pending staff queue correction does not change the pinned modules. It is
not folded into this historical source SHA, not an authorization to mount
these endpoints, and not an actual deployed artifact.
Run with Node supporting Fetch and WebCrypto:
```
GS_REPO_ROOT=<exact-source-root> ./run-review.sh
```

This is a detached **server boundary candidate**, not an issuer, route
registration, real host, standalone claims-based authorization, or
commercial activation. Canonical V8 loader tests execute actual existing
code with a controlled local Fetch adapter and ephemeral independent
TEST Tech/Ops keys, exact synthetic approved Hindi terms, privacy notice,
card template and buyer offer terms. No external network, real identity,
real credentials, payment, raw private record or production access.

- The existing loader POST path is exactly
  `/api/gramsetu/ops/artifacts/text/<lowercase sha256>`. It accepts only
  an exact two-byte JSON `{}` body, matching expected-actor header and
  exact same-origin browser Fetch metadata. No generic RPC or arbitrary
  file access. GET cannot read these artifacts.
- The existing V8 buyer offer loader GET is exactly
  `/gramsetu/marketplace/commercial-artifacts/<lowercase sha256>.txt`,
  with no request body/actor header. Cookie identity must come from an
  independently trusted current session adapter. It requires the exact
  offer scope UUID, revision, digest, BUYER role and private pickup quote
  route in the approved manifest. No public fallback or static cache.
- Both independently sign the scope and exact manifest digests with
  distinct trusted keys and reviewer IDs. Grant fields bind kind, exact
  policy/template/offer UUID and version/hash; session UUID and generation,
  actor, role, source, observed origin, deployment, parent host manifest
  fingerprint, and expiry are signed. Trust inputs must come from
  immutable trusted runtime config, not requests or public manifest data.
  Every request rechecks host approval, exact current session, and exact
  current policy/grant before and after bounded bytes. No caching of
  authorization. Session/grant callback must enforce actual current
  issuer/role/assignment/consent/revocation (including document template
  ownership, because the browser's document manifest carries no role).
  Signed scope alone is explicitly insufficient.
- Synthetic artifact bytes are copied from a bounded in-memory allowlist,
  256,000 bytes each, strict UTF-8 and exact SHA-256; not a filesystem path,
  directory listing, object-store URL, private document record or derived
  payment information. Duplicate hashes within a scope fail closed rather
  than guess which policy applies. No raw identifier/error disclosed in
  generic denial. No CORS/redirect/cache, attachments, HTML, range access,
  token header, private POST body expansion or other HTTP method.
- One in-flight request, 24 well-formed scoped attempts per rolling minute,
  aggregate 8s deadline (shorter controlled tests), caller abort observed.
  Non-cooperative callbacks retain pending capacity until they settle;
  timeout does not prove upstream work stopped. Parent hosted admission
  must additionally enforce global ingress throttling and distributed
  concurrency; instance-local review budget is not that enforcement.
- Tests cover genuine canonical byte/hash checking, buyer GET, wrong
  role/actor/session/generation, expiry/revocation, immutable bytes,
  scope/signature/manifest mismatches, wrong path/method/body/version,
  no auth bypass, private/offer method separation, current policy and
  host revocation before response, rate/concurrency/timeout, client-side
  account change and invalid template/role rejection before fetch.

## Still blocked: real mounting
The pinned existing rich reviewed host binder deliberately denies both
artifact GET and private artifact POST; its scoped browser wrapper
also denies GET. Do not change it or mount this package automatically.
Before any real use: exact new source and route admission review with
current host manifest and signed Tech/Ops authorization; canonical
issuer and native policy/offer acceptance adapter with actual same-session
generation, revocation and owner assignment; separately reviewed immutable
approved bytes store (including lawful non-personal Hindi content and
correct artifact policy versions); exact no-store CDN/signed proxy and
GET/POST ingress isolation; browser and actual protected host evidence,
timeouts/rollback and launch permissions. No real key, current issuer,
hosted identity, private data, signed native admission or live policy is
established by these local tests. The current grant callback is synthetic;
its actual canonical implementation remains required. Do not publish
these fixture bytes as commercial terms or certificate templates.

No root canonical files, host configuration, production data, keys, live
provider, or release flags were changed. No logs/private paths belong in
a durable source commit.

## Exact 2f CI test-runner correction
GitHub job 159943049739 (Node22) passed the first four approved-text
assertions, then cancelled the noncooperative timeout test because
AbortSignal.timeout's unreferenced timer was the only remaining event-loop
handle. The next assertion was also cancelled by the runner; do not count
either as a CI pass. A real in-flight HTTP socket holds the loop. This
test-only change holds a referenced timer while asserting the original
timeout, signal abort, concurrent denial and late release behavior, then
clears it in finally. Production handler, actual timeout duration, scope,
headers and permissions remain byte-identical. The exact six local
assertions passed on installed Node24; Node22 CI revalidation pending.
