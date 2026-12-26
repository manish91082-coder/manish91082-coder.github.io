# Proposed 0146: verified actor capability, default off

No policies, identity proofs, site reviews, credentials or live roles are
seeded. Do not install or activate on hosted/production before approved
business inputs and exact release plan. The synthetic pilot is unchanged.

0146 consumes exact 0143 enrollment. A trusted identity service records an
opaque private reference and verified identity manifest hash, bound to the
enrollment and actual authenticated subject, with verification/expiry/revoke
timestamps. A trusted private verification service records the exact
business site review, linked to the current private evidence manifest and
independent verifier. No client table writes or policy/proof enabling RPC.

A buyer may explicitly activate only their own current accepted enrollment
with an existing current trusted verified identity proof. This creates/reuses
the canonical customer profile; that profile alone is not commerce eligibility.
For each business role, distinct Operations rechecks current prior reviewed
intake, attestation, bound pending entity, current active verifier and Ops,
identity and exact MP site review matching original intake. Existing unexpected
profile/site/service records on the pending organisation make activation fail
closed. It activates the linked organisation/member and only scoped capability:
- Seller: verified seller profile and matched inventory location.
- Producer: verified supported producer type, verified village/activity site
  and matched inventory location. No product origin or SKU inherited.
- Franchise: verified franchise-operator organisation, active LOCAL_STORE
  profile and matched inventory location. No service area/route/assignment.
- Distributor: explicit immutable activation role DISTRIBUTOR with generic
  LOCAL_PARTNER organisation and exact reviewed inventory location. No
  fictitious FULFILMENT or LOCAL_STORE profile; wholesale purchase/stock
  custody, eligible route and commercial terms still need their own contract.

All require explicit confirmation and exact idempotency. No product, listing,
stock, route, service area, payment, merchant or order is created.

## Internal eligibility contract (no client execute)
Read-only STABLE functions:
- city_commercial_buyer_is_current(customer_profile_id)
- city_commercial_seller_is_current(organisation_id)
- city_commercial_seller_site_is_current(organisation_id,inventory_location_id)
- city_commercial_producer_site_is_current(organisation_id,producer_site_id)
- city_commercial_franchise_is_current(partner_profile_id,inventory_location_id)
- city_commercial_distributor_is_current(organisation_id,inventory_location_id)

Each returns boolean, exact current active policy, identity, verified evidence,
attestation and canonical actor/site state; no inference from generic org.
For writes, use same arguments with prefix lock_city_commercial_ and suffix
_current (e.g. lock_city_commercial_seller_site_current). These VOLATILE
functions resolve exact current activation, acquire FOR SHARE on exact
activation/enrollment/policy/identity/attestation/role/intake/review/manifest/site
and canonical org/member/profile/location dependency rows, then recheck
eligibility. Locks last until caller commit. Call after canonical order/payment/
offer/merchant lock and before stock/slot mutation. Do not treat a prior read
helper or generic active status as authorization. Admin revocation modifies
specific dependency only; no broad scan or reverse order lock.

Revoked/expired policy, proof, active staff role, manifest, site review or
canonical state fail current checks. A rejected intake suspends its linked
organisation/member via 0143. Do not reactivate revoked evidence automatically;
renewal/reverification has a separate approval flow. Any legacy catalogue or
order path not enforcing current commercial helpers is not a commercial release
path. Root's catalog/route and checkout gates must consume these exact helpers.

## Local evidence and remaining work
Actual full 67-migration PGlite replay and native Python-style test passed:
buyer, seller, producer, franchise, distributor scoped activation, independent
actors, current locks, exact replay, direct ACL denial, rejection, exact
revocation and unrelated scope isolation. Separate core-only 0001–0009 + 0143 +
0146 replay passed. All approval metadata is synthetic rollback test data.
Native concurrent row-lock contention still needs exact two-session CI; local
PGlite single-session verification proves current semantics, not race behavior.

Real launch requires trusted identity/evidence services, private storage and
retention controls, actual per-role policy documents, confirmed locations and
specific capacity/route authorizations, product proof/rights, tested field
operations, and authorized merchant/provider/payments. No legal or commercial
approval is inferred from this software test.
