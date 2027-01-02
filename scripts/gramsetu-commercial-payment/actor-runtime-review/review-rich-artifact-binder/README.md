# Exact rich TEST artifact binding proposal (review-only, no deployment)
Pinned 9a8b83769c7b2040bcc2af29f41da68c66013416. Rebuild the canonical closed archive using the exact existing packager:
```
python "$GS_SOURCE_ROOT/scripts/package_gramsetu_rich_city_closed.py" --repo "$GS_SOURCE_ROOT" --sha 9a8b83769c7b2040bcc2af29f41da68c66013416 --out /tmp/rich-closed-review.zip
unzip /tmp/rich-closed-review.zip -d /tmp/rich-closed-review
GS_CLOSED_ROOT=/tmp/rich-closed-review/gramsetu/marketplace node --test test.mjs
```
Set GS_SOURCE_ROOT to the exact checked-out source root. Canonical archive SHA256
4fda3223421dcbd57ffeed04aa6de37410208df430d7acba92b3a44440aaeaf6 (129 members, 128 source).
Manifest raw SHA256 7b352a02efe921f126c2af879dd14bf8f03bea5fef307e30fbf8391729f8c1ac.
Do not commit extracted archive, keys, test logs, private paths, or deployed secrets.

- Creates candidate in memory from exact original closed static bytes only. One
  declaration (RICH_CITY_BUILD) is replaced by exact canonical V8 validated TEST
  config. Eighteen other flags, legacy runtime, CSP, all other assets unchanged.
  No real host, deployment, payment action or provider contact occurs.
- Existing canonical commercial fingerprint and Ed25519 approval domain reused,
  independent TEST_TECH and TEST_OPERATIONS keys/reviewer identities; scope
  binds exact canonical artifact hash, closed parent hash, source, route digest,
  observed deployment ID and HTTPS origin, optional separate payment approval
  digest, distinct evidence and <=24h expiry. Host identity must be obtained from
  trusted immutable deployment metadata, not any request or manifest. Every
  admission requires a current independent approval/revocation check. The host
  must actually enforce this on every request. Verifies all actual deployed bytes
  and exact static inventory before exposing admission; requires immutable
  deployment enforcement thereafter. Callback shape is not real host evidence.
- Payment routes default closed; independently digest-bound payment admission
  permits only TEST session/checkout/status and separately typed webhook.
  It is NOT payment authorization: combine with reviewed hardened payment
  boundary's independently verified approval and actual restricted DB actor,
  rate and ledger roles. Payment approval's hostReviewSha256 must be an
  independent evidence digest, not this enclosing signed manifest digest
  (avoid a circular hash). No refund creation or live mode.
- Canonical V8 cookie/actor-pinned binding is used; old view rejected and cleared
  on identity change/denial, and current host approval checked before/after fetch.
  Browser wrapper is an isolated demonstration, not a server security boundary.
  Noncooperative timed-out callbacks may continue; never automatically retry.
- **Still not a deployable artifact**: unchanged CSP disallows external
  Razorpay SDK, and canonical rich shell paymentEnabled remains false. Actual
  hosted composition, independent artifact CSP/SDK/security review, actual
  payment UI wiring, server route registration, real protected host and
  securely provisioned approved merchant TEST credentials, restricted DB
  connections and native signed lanes, provider TEST evidence and signed
  Tech/Ops approval remain required. No spend, network, public release, or
  real keys. This is a scoped candidate proving exact-source admission, not a
  claim of genuine provider sandbox or commercial readiness.

## Hardened review boundary
The previous package digest is retained in ORIGIN-9A8-PREHARDENED-SHA256SUMS.
Module source is a trusted immutable local filesystem directory, with the
pinned file reads and imports bounded in aggregate (5s). Do not supply an
untrusted remote path; imports already in progress cannot be cancelled.
Closed archive reads share one 10s deadline; deployed inventory and all
asset reads share one 15s deadline (both allow only shorter controlled test
values). Abort signals are passed to callbacks and checked before subsequent
reads, so late noncooperative completion cannot continue or admit. A deadline
does not prove underlying work terminated. Immutable host enforcement is
still required after startup.

Browser fetch is bounded (at most 12s, additionally respecting canonical
request and view lifecycle abort signals). Response body is buffered with
a 98,304 byte cap before canonical validation. Fetch/body failure, timeout,
or review denial aborts/disposes the view; late results cannot be returned,
nor can the same disposed wrapper automatically or manually retry. This is
review-only Node composition of canonical browser logic, not browser bundle
code or proof that the actual host enforces these callbacks.

The first hardened test run exposed canonical bind returning an unavailable
view instead of throwing; wrapper now rejects if disposal occurred during bind.
Final regression includes that failure route, stalled body, late noncooperative
fetch, aggregate closed/deployed read deadlines and explicit content GET denial.

**Path admission is not actor authorization.** Each actually registered
server handler must still independently enforce current cookie identity,
expected actor, role, scope, stock/order constraints, signed native capability
and CSRF/replay as appropriate. Webhook requires exact provider signature and
ledger verification independent from the route allowance.

**Terms/artifact GET remains closed** in this review candidate, including
canonical loadApprovedOfferTerms. An actual content-addressed authenticated
or explicitly public versioned terms route, exact manifest digest and
independent approved offer scope, bounded UTF-8 bytes and content type,
non-personal data review, expiry/revocation, host cache/body/GET isolation,
and real route evidence must be independently reviewed before admission.
No generic artifact directory or broad GET access is introduced.
