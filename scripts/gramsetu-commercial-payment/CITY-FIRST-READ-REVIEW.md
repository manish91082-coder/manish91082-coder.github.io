# City first hosted TEST read slice

This detached server composition is closed without reviewed server ports. The
canonical Rich client and application configuration stay closed. The reference
package requires an independent host/runtime review before deployment.

| Same-origin POST | First read scope |
| --- | --- |
| `/api/gramsetu/auth/session` | Read the already issued, current managed session. Return only the admitted synthetic user ID and its expiry. |
| `/api/gramsetu/rpc/guest/list_city_commercial_pickup_offers` | Search an admitted synthetic PIN through the TEST-filtered collection query with `ALL`. |
| `/api/gramsetu/rpc/guest/list_city_commercial_pickup_collection_offers` | Read one existing product collection at an admitted synthetic PIN in TEST mode. |
| `/api/gramsetu/rpc/private/list_my_city_commercial_orders` | Read the current synthetic owner's order summary with a limit of 20. Compare the expected actor and independently re-read the same session before releasing rows. |

The route wall rejects payment, checkout, fulfilment, receipt issuance and all
other business mutations before their ports can run. It also rejects app
sign-in and sign-out in this first read slice. A separately admitted managed
Auth path must issue the session cookie for the synthetic actor. The existing
read-only owner query does not mint a receipt. In the Rich shell, the exact
two guest routes, owner summary and session-only manifest selects a read
view. It shows a PIN and collection picker and the signed-in owner's test
order status. Checkout, payment, cancellation and pickup actions are absent.
Ignore in-flight results for the previously selected collection and clear the
old summary when the managed actor changes. Other reviewed route manifests
retain their existing UI capabilities.

## Independently reviewed runtime bindings

- The outer ingress must verify current Vercel viewer protection, exact
  generated Preview origin, current workload and independently signed
  Tech/Ops observations. Use the established reviewed raw ingress boundary for
  path/header normalization, request deadlines and disconnects. The
  `observeAdmission` port returns only the verified, current observation of
  owner, project, Preview deployment, Git SHA, workload issuer, audience and subject,
  isolated Neon branch/database, runtime version, Auth endpoint and reviewer
  digests. Compare both reviewed JWKS digests. Observations have the existing
  protected ingress's maximum 30-second lifetime. The route wall compares that observation to the exact private
  binding before dispatch and again before publishing a response.
- Wire `getCurrentSession` to the current uncached, cookie-backed Neon Auth
  verifier from `neon-auth.mjs`. The Auth endpoint must match the TEST
  database in the private binding. Actor IDs must be issued and approved
  synthetic users. Never use caller-supplied actor IDs, tokens, cached session
  claims or a broad database login as authority.
- Bind two distinct roles and fixed SQL ports. The catalogue port uses
  `marketplace.list_city_commercial_pickup_collection_offers` with explicit
  TEST mode. Its approved-stock SQL may acquire row locks. Its role must have
  only the reviewed execute scope and no direct table writes. The owner
  summary port uses `marketplace.list_my_city_commercial_orders`, exact current
  actor context and a read-only transaction. Neither port accepts generic SQL,
  offers an unfiltered legacy fallback or can issue a receipt. Review
  effective current grants rather than inferring them from local SQL.
- No trusted origin, session issuance, runtime attachment or role changes
  are made by the source package. Release the protected synthetic read UI only
  after the independently reviewed runtime, role ACLs and session issuance are
  available. Verify scope against the exact approved branch and deployment
  before configuring only the required generated origin. Merchant TEST,
  physical devices and owner release approval are later gates.

Local transport, canonical signed-cookie fixture and route cases run with
`node --test scripts/gramsetu-commercial-payment/city-first-read-review.test.mjs`.
Actual provider admission and synthetic user issuance are separate evidence.
