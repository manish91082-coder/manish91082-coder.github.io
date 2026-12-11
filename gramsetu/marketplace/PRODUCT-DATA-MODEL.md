# GramSetu Marketplace: Product Data Model and Lifecycle

**Version:** 0.2  
**Date:** 11 December 2026  
**Status:** Updated to align with GRAMSETU-PRODUCT-ARCHITECTURE-AND-EXECUTION-PLAN-v1.0.md; three-division taxonomy approved; schema implementation pending

This document defines the commerce domain before production migrations are applied. It is intentionally stricter than the browser-local prototype.

## 1. Core domain boundaries

Keep these concepts separate:

1. **Catalogue family:** a discovery reference or generic product family, e.g. a district crop, regional food, craft type or rural product opportunity.
2. **Producer:** the person, group or enterprise that actually grows, makes, processes, packs or manufactures a product.
3. **Seller account:** the legal/operating seller responsible for the consumer transaction, which may be the producer or an approved marketplace seller.
4. **Sellable SKU:** the exact product/variant/pack sold to a consumer.
5. **Seller listing:** a seller's offer for that SKU, including authorized price, stock and service region.
6. **Inventory lot:** quantity from a specific batch/lot with applicable dates and traceability.
7. **Media asset:** a photograph or illustration with product match, creator, rights, approval and usage scope.
8. **Order:** a consumer's commercial commitment using immutable price, address and item snapshots.
9. **Partner:** a local operator providing actual services such as collection, local retail, fulfilment or delivery.
10. **Franchise agreement:** a reviewed, signed territorial services contract. It is not synonymous with an application or referral record.

## 2. Catalogue evidence classes

The recovered v0.5 seed contains 1,197 records in six record classes. Every seed row is seller-unverified; no row is automatically orderable.

| Record class | Seed records | Initial state |
|---|---:|---|
| Legacy Kuber Raj product master | 624 | SEED_REVALIDATION_REQUIRED |
| MP product / value-add catalogue | 214 | DISTRICT_REFERENCE_ONLY |
| Rural product / value-add opportunity | 106 | PROPOSED_OPPORTUNITY |
| Local speciality directory | 95 | LOCALITY_REFERENCE_ONLY |
| MP handicraft / craft catalogue | 91 | CRAFT_FAMILY_REFERENCE_ONLY |
| Freedom / user supplied product profile | 67 | OWNER_PROFILE_UNVERIFIED |
| **Total** | **1,197** | **Not live inventory** |

Source references support discovery, not the existence of a current producer. A district ODOP mapping, cuisine reference, craft location, or historical product name does not establish a seller, current production, stock, permission to use a GI name/logo, or product safety.

## 3. Record lifecycles

### Producer/seller
DRAFT → SUBMITTED → CONTACT_PENDING → IDENTITY_REVIEW → ORIGIN_REVIEW → ACTIVITY_COMPLIANCE_REVIEW → VERIFIED → ACTIVE

Alternative states: NEEDS_INFORMATION, REJECTED, SUSPENDED, EXPIRED, CLOSED.

Seller identity verification and producer-origin verification are independent controls. An approved seller does not automatically prove the origin of every SKU. Reverification may be required after ownership, address, licence or operating-activity changes.

### Producer-origin evidence
Each origin claim records:
- producer/producer-group reference;
- village, gram panchayat, block/tehsil, district and state;
- activity performed at the claimed location: grown, harvested, made, processed, packed or assembled;
- evidence type, source, uploaded document/media reference, issuer/creator, dates and expiry;
- reviewer, decision, confidence and reason;
- permitted customer-facing claim and the exact claim scope.

States: UNSUBMITTED, SUBMITTED, UNDER_REVIEW, VERIFIED, NEEDS_INFORMATION, REJECTED, EXPIRED.

Do not show a generic "village made" badge when only one process stage is evidenced. Display the actual verified stage.

### Catalogue family and sellable SKU
SEED / PROPOSED → SOURCE_REVIEWED → PRODUCER_LINKED → SPECIFICATION_REVIEWED → COMPLIANCE_REVIEWED → MEDIA_REVIEWED → SELLER_LISTING_READY.

A family may remain discoverable even when no seller exists, but it must be labelled as a discovery reference and have no cart action. A SKU needs exact variant, pack/unit, ingredients/materials as applicable, net quantity, shelf life/use instructions where applicable, mandatory declarations, tax classification where required, image match, seller, price, stock and serviceability before listing.

### Seller listing
DRAFT → SUBMITTED → MODERATION → APPROVED → PUBLISHED → PAUSED / SOLD_OUT / SUSPENDED / WITHDRAWN.

Only PUBLISHED listings may enter customer checkout, and only if stock and delivery serviceability are valid at the time of purchase. Moderation, legal hold, recall or rights rejection must block checkout.

### Media asset
UPLOADED → PROVENANCE_RECORDED → PRODUCT_MATCH_REVIEW → RIGHTS_REVIEW → BRAND/PIXEL_REVIEW → APPROVED_FOR_LISTING.

Alternative states: PREVIEW_ONLY, REJECTED, QUARANTINED, EXPIRED. Generated category art and generic product concepts must be tagged as illustrations, not seller photographs. Preview-only and rights-pending images cannot appear as exact product photos.

## 4. Commerce entities

### Identity and organisation
- users: authenticated identity, linked to the configured auth provider.
- organisations: producer, SHG, FPO, manufacturer, seller business, local partner or franchise operator.
- organisation_members: user membership and scoped role.
- seller_profiles: public business identity and verification state.
- producer_profiles: producer identity, ownership/authority and production details.
- seller_documents: private document metadata; raw documents in private object storage only.
- verification_cases and verification_events: reviewer decisions and immutable evidence trail.

### Location and origin
- mp_admin_areas: canonical district, block/tehsil, gram panchayat, village, ward and pincode references with source/version.
- producer_sites: actual operating locations and activity types.
- origin_claims and origin_evidence: claim, evidence, reviewer, scope, validity and decision.
- service_areas: territory/pincode serviceability and operating capacity. Do not infer it from a partner's district string alone.

### Catalogue and listing
- catalogue_families: general product family / locality / opportunity record, separate from SKUs.
- catalogue_seed_imports and catalogue_seed_records: imported source version, exact source row, raw record and data warnings.
- product_skus: exact consumer item/variant/pack identity.
- product_specifications: structured attributes, allergens/materials, ingredients, weight/volume, size, shelf-life and storage as applicable.
- seller_listings: seller-owned offer, price state, tax/pack details, listing status and validity.
- product_media: image/video file, checksum, source/creator, rights, consent, product-match and human-review state.
- product_compliance_records: activity/product/category-specific licence and label review. Do not infer applicability solely from turnover or category name.

### Inventory and fulfilment
- inventory_locations: seller, warehouse, store, collection point or fulfilment location.
- inventory_lots: batch/lot, quantity, production/expiry dates, recall state and source seller.
- inventory_movements: immutable receive, reserve, release, pick, dispatch, return, damage and adjustment events.
- service_areas: pincode/ward/tehsil coverage, capacity, working hours and suspended intervals.
- partner_profiles, partner_territories, partner_capabilities and partner_assignments: real responsibilities, permitted scope and assignment history.

### Customer and transaction
- customer_profiles: minimal customer profile; store only necessary personal data.
- customer_addresses: encrypted/private personal location data and serviceability verification.
- carts, cart_items: temporary shopping intent, not an order.
- orders: customer, seller/fulfilment model, address snapshot, money totals, state, idempotency key and timestamps.
- order_lines: immutable SKU, seller, title, pack, quantity, tax/price and discount snapshots.
- order_events: append-only state history and actor.
- payments, payment_events, refunds: provider references, signed webhook state, idempotency and reconciliation.
- shipments, shipment_events: partner/courier assignment, tracking, handover and proof of delivery.
- returns, complaints, support_tickets: consumer remedies and grievance resolution.

### Partner and franchise
- partner_applications: application and review state.
- partner_profiles: operational identity, approved services, capacity and serviceable area.
- territories: non-overlapping, explicitly bounded operating territory.
- franchise_applications: application to an identified territory and service model.
- franchise_agreements: reviewed contract version, execution date, term, scope and status.
- partner_commissions / settlement_lines: approved service fees and completed transaction basis.
- partner_performance_events: fulfilment/service evidence, complaints and SLA outcome.

Franchise tiers are operational scopes (state/region, district, tehsil/block, village/ward/store, delivery/collection associate). No referral/downline rewards or recruitment commission are permitted. Fees, commission, exclusivity and earnings are not published until unit economics and contracts are approved.

### Finance, controls and audit
- price_books and price_history: seller-authorized current price, tax treatment and validity; retain historical snapshots.
- settlement_batches and settlement_lines: payable calculations with reconciliation references.
- consent_records: purpose, notice version, timestamp, user and withdrawal.
- audit_events: actor, tenant, action, target, before/after hash, source request and time; append-only.
- outbox_events: reliable asynchronous notification/integration dispatch with retries and idempotency.
- ai_suggestions: model/provider/version, prompt version, input evidence references, output, confidence, reviewer and disposition.

## 5. Order state machine

CART → CHECKOUT_VALIDATED → ORDER_CREATED → PAYMENT_PENDING / COD_REVIEW → CONFIRMED → SELLER_ACCEPTED → PICKING → PACKED → PARTNER_ACCEPTED → DISPATCHED → DELIVERED.

Exceptional states: SELLER_REJECTED, PAYMENT_FAILED, CUSTOMER_CANCEL_REQUESTED, CANCELLED, RETURN_REQUESTED, RETURN_APPROVED, RETURNED, REFUND_PENDING, REFUNDED, DISPUTED.

Rules:
- Every transition checks the previous state and actor's permission on the server.
- Payment webhooks are signature-verified and idempotent.
- The server rechecks price, inventory and serviceability at checkout.
- Order lines retain the exact price and product details purchased, even if catalogue data later changes.
- Stock reservation and release are transactional and auditable.
- Do not mark delivered from a UI click alone; require approved delivery evidence.
- Refund and seller/partner settlement are separate, reconcilable ledger events.

## 6. Access-control baseline

The app must use server-side identity verification and tenant scoping. Browser UI visibility is never an authorization control.

| Role | Permitted scope |
|---|---|
| Public visitor | Reviewed public catalogue, seller public profile, public policies |
| Customer | Own profile, addresses, carts, orders, returns, support tickets |
| Producer member | Own producer/site records and submitted evidence, subject to role |
| Seller operator | Own approved listings, own stock and own orders/fulfilment |
| Local partner | Assigned orders and territory-specific service tasks only |
| Franchise operator | Approved territory metrics, permitted service operations and own agreement |
| Support agent | Minimum necessary support data; no seller financial or KYC access by default |
| Verifier/moderator | Assigned verification queues and evidence; no payment execution |
| Finance reviewer | Payment, refund and settlement ledger; sensitive seller documents masked |
| Operations admin | Operational configuration with audited, scoped elevation |
| Platform super-admin | Break-glass access only, MFA, reason and immutable audit event |

### RLS and API rules
- Start deny-by-default for every commerce table.
- Public catalogue access should be a reviewed projection/view, not direct table access to operational records.
- Do not grant anonymous or authenticated broad access to seller, order, payment or KYC tables.
- Use a narrow application DB role for server routes; no privileged connection string in browser assets.
- Confirm the exact Neon Auth token/JWT claim mapping before implementing policies that depend on user claims.
- If the app server sets transaction-scoped tenant context, use parameterized SQL and transaction-local settings; never trust client-supplied tenant IDs.
- Add negative tests: one seller cannot read another seller's listing drafts, inventory, orders or settlement; one customer cannot read another customer's addresses/orders.

## 7. AI and automation controls

AI is advisory and evidence-linked:
- Search and product query rewriting.
- Hindi/English translation and producer-form assistance.
- Catalogue normalization, duplicate detection and missing-field warnings.
- Origin evidence summarization for a human verifier.
- Product image mismatch, branding and packaging flags.
- Demand forecasts after sufficient real order history.
- Stock replenishment and partner-capacity suggestions.
- Customer-support triage and order summaries.
- Route/batch optimization when actual service-area and capacity data exist.

Every AI suggestion stores evidence references, model and prompt version, confidence, action requested and human disposition. AI cannot create verified origin, invent inventory/price, approve licences/KYC, accept a seller's contract, charge/refund money, release settlements, or promise delivery without authorization.

## 8. Minimum launch metrics

Measure only from real production events:
- Search-to-product-view and product-view-to-cart conversion.
- Checkout completion and payment success/failure.
- Order cancellation, refund and return rates.
- Seller acceptance and fulfilment time.
- On-time delivery and serviceability coverage.
- Stock accuracy and out-of-stock cancellations.
- Product evidence completeness and origin verification rate.
- Complaint resolution time and repeat purchase.
- Contribution margin per fulfilled order and partner service economics.

Never display fabricated metrics, reviews, ratings, customers, testimonials or market-share claims.

## 9. First production vertical slice

Implement and test one complete route before broad feature expansion:

1. A real producer applies and submits identity/authority and village-origin evidence.
2. A verifier approves seller and the specific producer-origin claim.
3. Producer submits an exact SKU with specification, product photo, rights/consent, required compliance and price.
4. A moderator approves the SKU and seller listing.
5. Seller records stock lot and fulfilment location.
6. Customer enters a pincode; API confirms active serviceability and inventory.
7. Customer checks out through payment sandbox or explicitly approved COD pilot flow.
8. Order is assigned to seller/local partner; each actor completes permitted state transitions.
9. Customer sees tracking and support/return options.
10. Payment, refund and seller/partner settlement ledgers reconcile.

Only after this flow passes desktop/mobile browser E2E, authorization negative tests, idempotency, monitoring and backup/restore checks should the product expand to more territories.


## 10. Owner-approved three-division product taxonomy — v0.2

The marketplace has three separate customer-facing product divisions over one shared canonical product, seller, SKU, listing and inventory engine.

### 10.1 Division codes

| Division code | Customer-facing division | Primary evidence rule |
|---|---|---|
| VILLAGE_ORIGIN | Village-Origin Products | Actual village activity such as grown, harvested, made, processed, packed or assembled must be evidenced. |
| LOCAL_SPECIAL_FOOD | MP Local Special Foods | A food speciality must be evidenced as associated with the claimed MP locality (district/city/town/village/cluster); rural origin is not mandatory. |
| MP_ARTS_CRAFTS_HANDLOOM | MP Arts, Crafts & Handloom | The maker/artisan/craft/handloom production and MP location must be evidenced; village origin is not mandatory. |

### 10.2 Cross-cutting data fields

The following are required design fields; they are not yet all implemented in the 49-table development schema:

- product_division: one canonical primary division code.
- category_code and subcategory_code: versioned taxonomy identifiers.
- discovery_channels: approved set of storefront sections in which one canonical SKU/listing may appear.
- locality_scope_type: STATE, REGION, DISTRICT, CITY, TOWN, BLOCK, VILLAGE, GRAM_PANCHAYAT, LOCALITY or CLUSTER.
- locality_reference_id: reference to canonical geographic data, not free-text-only matching.
- producer_activity: one or more evidenced activity stages.
- origin_claim_ids: separately reviewed claims with exact process/location scope.
- local_speciality_claim: separate claim and source/evidence for a locality-speciality food.
- craft_claim: craft/handloom type, maker, technique/material and any registered GI claim evidence.
- source_registry_id and source_snapshot_version: provenance of imported discovery references.
- publication_consent_state: profile/public display permission; distinct from identity verification.
- listing_eligibility_state: distinct from seed/reference and seller verification.

### 10.3 One SKU, multiple discovery channels

A product must not be duplicated to appear in two sections. A village SHG's namkeen may be discoverable in both Village-Origin and Local Special Foods, but it retains one SKU, one seller listing, one inventory source, one stock reservation and one order ledger. Discovery-channel membership is a controlled relationship, not a second commercial offer.

### 10.4 Required Day-Zero data domains

Maintain separate tables/collections or logically isolated records for:
1. Taxonomy and MP geography reference data.
2. Source registry with licence/terms, URL, collection date, source version and allowed use.
3. Catalogue-family/reference records.
4. Candidate businesses and producer leads, private until consent.
5. Consented profiles and organisations.
6. Verification cases, evidence and reviewer decisions.
7. Producer sites, speciality/locality claims and craft claims.
8. Product master and exact sellable SKUs.
9. Product media and rights/approval.
10. Seller listings, price validity, stock lots and service areas.

### 10.5 Public visibility and orderability

- REFERENCE_ONLY: may be shown as an attributed discovery reference; no seller assertion and no cart.
- SOURCE_CANDIDATE / CONTACT_PENDING / CLAIM_INVITED: private intake states; not a public active seller.
- CONSENTED_PROFILE: public profile only within the granted consent scope; not automatically a verified seller.
- IDENTITY_VERIFIED / LOCATION_VERIFIED / ORIGIN_OR_SPECIALITY_VERIFIED: distinct evidence states.
- LISTING_APPROVED: product-level and seller-level reviews passed; still not orderable without authorised current price, live stock, fulfilment and media/compliance requirements.
- ACTIVE_ORDERABLE: all configured publication, inventory and serviceability gates pass.

### 10.6 Schema implementation note

The current marketplace development schema was created before this owner clarification. Do not imply product_division, discovery_channels, locality-speciality/craft claims or source registry are already fully represented. Prepare a forward-only migration 0005 on the isolated Neon development branch after schema review; test data migration and RLS before applying to any production branch.
