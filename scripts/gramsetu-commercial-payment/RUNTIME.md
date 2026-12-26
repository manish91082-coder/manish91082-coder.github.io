# Commercial payment HTTP and deployment boundary (0151)

**Dormant server modules only. No hosted route, provider account, credentials, live money, settlement, or actual provider sandbox evidence.** The existing public catalogue and sandbox APIs must remain unchanged. These modules contain no merchant secrets and must not be published as public static assets; use an explicit allow-listed static build directory. The public client may call only a separately deployed, reviewed same-origin server route.

## Exact HTTP contract
All four routes require POST and the configured exact public HTTPS origin/hostname. No query string, redirects, wildcard origins, credentialed CORS, browser key secret, token in URL, or arbitrary query endpoint.
- `/api/gramsetu/payment/session`: JSON `{orderId}`; authenticated buyer only, canonical seller acceptance and inventory eligibility checked in 0144/0149 before provider order creation. Response `{orderId,checkout:{keyId,providerOrderId,amountMinor,currency,mode}}`. The key ID is public checkout configuration; never send key secret, claim ID, or merchant configuration. Repeated session returns existing valid open order; ambiguous POST never retried.
- `/api/gramsetu/payment/checkout`: JSON `{orderId,providerPaymentId,providerOrderId,signature}`; signature must match exactly bound provider order, canonical buyer ownership, authoritative provider GET and durable evidence. Returns the same safe status projection as status. Never mark paid from a JS callback alone.
- `/api/gramsetu/payment/status`: JSON `{orderId}`; owner-bound projection `{orderId,status,amountMinor,currency}`. A CAPTURED response describes canonical payment evidence, not pickup permission, settlement, or bank receipt. Ambiguous/review state is REVIEW, no false success. No payment intent is 404. The existing canonical order page still represents order workflow separately.
- `/api/gramsetu/payment/webhook`: raw JSON bytes, x-razorpay-signature and x-razorpay-event-id. No browser bearer required. Raw HMAC before adapter gate, exact merchant/account match, authoritative GET, durable canonical evidence (repeated event safe), generic ACK `{received:true}` only after accepted durable record, never an assertion of capture. Separate old webhook key rotation allowed. Invalid signature, malformed event, unknown provider response and failed DB commit not acknowledged.

Buyer routes require exact Origin and explicit verified Bearer token; cookie alone insufficient. The raw body limit is 16 KiB for buyer routes and 512 KiB for signed provider webhook, including streamed/chunked requests. Unexpected fields or content encoding/types rejected. Response JSON only, no-store, no sensitive error detail. Provider network uses fixed Razorpay API URL, timeout and no redirects. HTTP/gateway request timeouts, outer network-level rate limiter, persistent shared rate limiter and body limits must also be configured at actual deployment.

## Binding the private runtime
- `createCommercialPaymentHandler({enabled,config,store,fetchImpl,verifySession,limitRequest,allowedOrigin})` is framework-neutral WHATWG Request→Response. `enabled` defaults false and config mode defaults off; enabling alone is insufficient. Use server-only deployment config. `verifySession({accessToken})` must validate the exact approved auth issuer/audience/JWKS/signature/expiry/revocation and active account; return `{verified:true,active:true,userId,expiresAtMs,sessionId}` for the internal payment runtime request with `includeSessionId:true` only when the mapped canonical user and active session are proven. Other existing verifier callers retain the original response shape; the session identifier is never a browser response field. Do not implement by decoding unverified JWT or trusting browser user ID or header. Auth integration has not been provisioned or verified against hosted Neon sessions.
- `limitRequest({scope,subject})` must use a persistent atomic limiter shared across all server instances, not a per-instance counter. Shared pre-auth and webhook ingress limits; authenticated buyer-specific limit; verified merchant webhook limit. Returns `{allowed:true}` only within policy. Denied/failed limiter fails closed. Use reviewed traffic budgets and gateway-level network limiting; never trust a client-supplied forwarded IP. No limiter datastore has been provisioned.
- `createCommercialPostgresLedgerPort({runCommitted})` now invokes only the 0151 schema wrappers. The old 0144 private routines remain inaccessible to the runtime role. `runCommitted` must use the exact dedicated server DB login, parameterized statements, transaction commit confirmation, statement timeout, bounded pool, retries only for read operations or known-safe transaction failure prior to execution. Never retry ambiguous provider creation. No generic SQL proxy; the driver and connection credential are not provisioned. Do not share the application's browser/Data API token or a privileged DB owner.
- 0151 creates a NOLOGIN, NOINHERIT, NOSUPERUSER, NOCREATEROLE, NOCREATEDB, NOREPLICATION, NOBYPASSRLS runtime role, private schema, exactly nine SECURITY DEFINER wrappers with fixed search_path, no table grants. No membership or login creation. A new deployment-specific credential and reviewed membership/SET ROLE strategy must be provisioned securely by authorized infrastructure owner. Migration intentionally rejects a preexisting runtime role (review global cluster role before reuse). Never grant role to anonymous/authenticated, public user or owner/migrator. Confirm native PostgreSQL role and wrapper ACLs after deployment; rotate credential, network-restrict, monitor anomalous scope use. Trusted runtime can write validated provider evidence across configured merchant scopes; separate isolated backend/role for a new merchant or environment if required by threat model.
- Host adapter is required to preserve the actual public request URL/origin (not trust arbitrary Host or forwarded headers) and exact raw body. Server-side secrets must never enter build output or logs. Logging: safe request ID/route/status/duration only; never Authorization, raw webhook, signature, PII, secret, full request body, database URL or private provider response. Make client text Hindi-first and distinguish PENDING / REVIEW / CAPTURED. No real payment UI displayed before backend and merchant gates.

## Operational gaps / exact acceptance
Native test against actual deployed authorized auth and PostgreSQL role remains pending. Hosted provider sandbox must prove one authentic synthetic order, signed callback/webhook, duplicate/delay, unknown/mismatch evidence, fresh-login receipt, refund observation, reconciliation and failed/outage recovery. Implement separate internal authorized dispute/refund initiation, suspense resolution, cancellation/release and settlement payout workflow before actual commercial activation (no payout/refund creation in this lane). Public live payment and provider test mode remain OFF, no external calls made. Root actual commercial checkout+fulfilment integration is independently tested; do not claim these HTTP mock tests are hosted or real sandbox evidence.

Local results: 9 mock HTTP contract tests, 2 parameterized PostgreSQL port tests, actual 74 P0 replay migrations plus 0151 ACL/disposable PGlite test. Native CI and exact deployed configuration pending.

## Future tokenless same-origin payment boundary — detached review only

The runtime supports explicit server-selected `principalMode:'same_origin_server'`
only with an injected, reviewed `currentSession(request)` and independently
authorized read-only typed `authorizeBuyer(scope)` adapter. No existing host
binding enables this mode. Do not switch the rich storefront to payment on a
synthetic QA host or on a flag alone. The mode is not a production deployment,
provider acceptance, role grant, money/settlement readiness or substitute for
the 0144/0193/0199/0202 canonical gates. The actual typed native payment scope
wrapper and exact reviewed binding are separate required integrations.

Browser request: same origin POST with secure HttpOnly cookie,
`X-GramSetu-Expected-Actor` continuity identifier (not authority), JSON exact
existing operation body, no Authorization bearer. Server obtains verified
same managed session, account, actor and expiry from the pinned Auth service.
The typed scope callback receives server-only
`{provider:'RAZORPAY', mode, accountId, userId, sessionSha256, orderId, operation, signal}`;
`operation` is START, VERIFY or STATUS. Exact response echoes all fields
except signal plus `authorized:true`; wrong actor, scope, provider, mode,
account or order is denied. The callback must independently enforce exact
historical/current order owner, release/order-state proof and lane role;
never derive approval from user-supplied data, never mutate money or stock,
and never provide raw canonical table authority. START includes lawful
readback of a previously opened provider intent for that owner and exact
current release, not a second intent. Finance/provider workers remain
separately scoped, not authenticated browser routes.

Legacy payment mode also rechecks the original verified session identifier
and actor before the operation, after asynchronous provider/ledger results
and immediately before returning private data. Tokenless mode repeats the
typed scope check around private response release. Session expiry, revocation,
replacement or changed actor denies the response; a provider POST or
authoritative capture already in flight must still produce durable canonical
record/reconciliation evidence, never reverse accounting or blindly retry.
This narrows the disclosure window; it is not atomic provider/Auth
revocation. Signed webhooks retain independent raw-byte verification and
durable evidence without a buyer session. Refund creation remains an
internal approved worker, never an owner-browser POST. Existing reviews,
canonical permissions and external merchant/legal/device gates remain closed
until separately verified. Local synthetic/mock contract tests establish
only software behavior, not real provider or payment acceptance.
