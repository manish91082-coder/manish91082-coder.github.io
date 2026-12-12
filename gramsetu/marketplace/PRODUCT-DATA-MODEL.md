# GramSetu Marketplace — Product Data Model and Frontend/Backend Contract

**Version:** 1.0.0  
**Date:** 12 December 2026  
**Status:** domain contract for frontend implementation and future backend integration; not a DB migration or production schema approval  
**Canonical source:** `gramsetu/GRAMSETU-PRODUCT-ARCHITECTURE-AND-EXECUTION-PLAN-v1.0.md`  
**Existing SQL:** migrations 0001–0003; proposed migration 0004 remains unapplied  
**Current registration payload:** `gramsetu-registration/1.1`

---

## 1. Modelling principles

1. The three divisions are discovery channels, not three isolated commerce systems.
2. A product family, an exact SKU, a seller listing and a customer order are separate entities.
3. A single exact SKU can be discoverable through one or more approved channels without duplicating stock or order accounting.
4. A source-catalogue reference is not automatically a product family, verified producer, seller listing or orderable SKU.
5. Origin, locality-speciality, GI, compliance, media rights, seller verification, price, inventory and serviceability each have independent states and evidence owners.
6. Frontend demo state is ephemeral. Real operational state must be server-authorised and auditable.
7. Product data, private evidence and customer PII have separate access scopes.

## 2. Three division model

| Canonical code | Consumer label | Eligibility basis |
|---|---|---|
| `VILLAGE_ORIGIN` | गाँव में उगा / बना उत्पाद | Evidence-backed activity in an MP village: grown, made, processed, assembled or packed |
| `LOCAL_SPECIAL_FOOD` | मध्य प्रदेश के खास स्थानीय स्वाद | Locality-specific MP food/beverage speciality from village, town or city; evidence required |
| `ARTS_CRAFTS_HANDLOOM` | कला, हस्तशिल्प और हैंडलूम | MP artisan/craft/handloom identity from village, town or city; evidence required |

A family/SKU may have multiple `discovery_channels` records. The canonical SKU does not change when a user finds it through a different division or locality page.

## 3. Entity map

### 3.1 Identity and organisations

- `users`: authenticated platform identity, provided by the selected auth system.
- `organisations`: legal/operating identity, public name, organisation type and state.
- `organisation_members`: user membership and scoped role within one organisation.
- `platform_roles`: verifier, moderator, support, finance, operations admin and super-admin grants.
- `organisation_sites` (future extension): reusable addresses/operating sites for sellers, producers, partners and franchise operators. Existing `producer_sites` covers producer operating sites; seller/partner site needs should not be overloaded into the producer-only table.

### 3.2 Producer and origin

- `producer_profiles`: producer type and production summary.
- `producer_sites`: physical/operating site, village, gram panchayat, block/tehsil, district, state and pincode; records activities actually performed.
- `origin_claims`: one claim per organisation/site/SKU/activity/location. Status is independent from seller status.
- `origin_evidence`: evidence metadata and private object key; never public by default.
- `seller_documents`: organisation-specific regulated/identity document metadata; a real private object key is required before a row exists.

### 3.3 Catalogue and product identity

- `catalogue_seed_imports`: immutable import identity, source version, row count and checksum.
- `catalogue_seed_records`: raw incoming source row and import warnings; preserve source data.
- `catalogue_families`: normalized product/concept family crosswalk to source seed record and source/evidence metadata.
- `product_skus`: exact sellable variant/pack/unit identity.
- `discovery_channels` (recommended forward addition): `product_sku_id`, `division_code`, `category_code`, `locality_scope`, curated state and review owner. Use this instead of duplicate family/SKU records for multi-channel discovery.
- `product_specifications`: ingredients/materials, allergens, storage, shelf life and category-specific properties.
- `product_compliance_records`: category-specific licence/certificate state and review record.

### 3.4 Seller/listing/price/inventory

- `seller_profiles`: organisation's public seller presentation and verification state.
- `seller_listings`: seller organisation + exact SKU + authorised origin claim, currency, unit price, listing status and price validity.
- `price_history`: immutable seller-authorised price changes.
- `inventory_locations`: seller/partner stock-holding location.
- `inventory_lots`: stock lot, received/available quantity, manufacturing and expiry dates, state.
- `inventory_movements`: append-only quantity changes with actor and reference.
- Never treat a catalogue seed's historical/benchmark price as an authorised selling price.

### 3.5 Media and rights

- `product_media`: exact SKU match, object key/source URL, creator, rights basis/state, product-match, visual and media moderation state.
- Public media requires rights, brand, product-form, identity and moderation gates.
- A generic category image, AI concept or legacy hosted preview is not an exact seller/SKU photo.
- Store public derivatives separately from private evidence. KYC/origin evidence never belongs in a public folder.

### 3.6 Customer, cart, order, money and fulfilment

Existing core entities:
- `customer_profiles`, `customer_addresses`
- `carts`, `cart_items`
- `orders`, `order_lines`, `order_events`
- `payments`, `payment_events`, `refunds`
- `shipments`, `shipment_events`, `returns`, `support_tickets`
- `settlement_batches`, `settlement_lines`

A multi-seller cart creates accountable seller sub-orders. Order lines snapshot SKU, quantity, seller listing, unit price, tax and product identifiers at the time of order. Never rely on mutable catalogue data to reconstruct a historical invoice.

### 3.7 Territory, serviceability and partner

- `territories`: versioned hierarchical service boundaries (state/region/district/block/village/ward/pincode).
- `partner_profiles`: service capabilities, capability review state and operating capacity.
- `partner_territories`: proposed/active/expired territory assignment.
- `service_areas`: service capacity at pincode/locality/district granularity.
- `partner_assignments`: operational assignment to an order.
- `franchise_applications`, `franchise_agreements`: application and signed agreement are separate records. A requested territory is not an assigned territory.
- `franchise_applications.territory_id` is non-null in the current schema; no UUID may be invented. Preserve a request in the generic intake payload until Operations resolves a real territory.

### 3.8 Governance and automation

- `consent_records`: separate consent purpose, notice version and state.
- `audit_events`: append-only actor/target/action/time and request correlation.
- `outbox_events`: reliable asynchronous delivery and retry.
- `ai_suggestions`: model, prompt version, evidence references, suggestion, confidence and human disposition.
- AI suggestion state is not a verification or approval state.

## 4. Core state machines

### 4.1 Seed and product lifecycle

`RAW_SOURCE_REFERENCE → IMPORTED_REFERENCE → FAMILY_CANDIDATE → PRODUCER_CLAIMED → EVIDENCE_REVIEW → SKU_DRAFT → PRODUCT_COMPLIANCE_REVIEW → MEDIA_RIGHTS_REVIEW → LISTING_REVIEW → ACTIVE_ORDERABLE`

Terminal/exception states may include `HELD`, `NEEDS_INFORMATION`, `REJECTED`, `SUSPENDED` and `ARCHIVED`. These are domain intentions; align exact status vocabularies with reviewed migrations/API contracts before backend coding.

### 4.2 Separate approval dimensions

Do not use one generic “verified” boolean for:
- applicant identity/authority;
- organisation;
- producer site and activity;
- origin/local-speciality/GI claim;
- product/SKU exactness;
- safety/compliance;
- media creator/rights/product match;
- seller listing;
- price authorisation;
- inventory/lot;
- serviceability;
- franchise agreement.

A product is orderable only when every required gate for that category and transaction model is satisfied.

### 4.3 Order lifecycle (future real backend)

`CART_DRAFT → SERVICEABILITY_CHECKED → CHECKOUT_REVIEW → ORDER_PLACED → SELLER_ACCEPTED → PICK_PACK → HANDOVER → DISPATCHED → DELIVERED → CLOSED`

Exceptions: `SELLER_DECLINED`, `CANCELLED`, `PAYMENT_FAILED`, `DELIVERY_FAILED`, `RETURN_REQUESTED`, `RETURNED`, `REFUND_PENDING`, `REFUNDED`. Actual money movement must use verified gateway events, idempotency and an auditable ledger.

## 5. Five registration payload mappings

Payload root: `gramsetu-registration/1.1`. Required root sections:

| Payload section | UI purpose | Future destination |
|---|---|---|
| `schema_version`, `application_type`, `client_state` | Schema/type/preview state | Server validates schema and ignores client claims of privileged state |
| `organisation` | Legal/public name and entity type | `organisations` after authenticated server transaction |
| `applicant` | Applicant type, representative, masked contact, contact preference | Auth-derived user plus private `registration_intakes.intake_payload` |
| `operating_site` | Operating/pickup/office location | `producer_sites` or a reviewed generic `organisation_sites` extension |
| `profile` | Role-specific fields | Producer/seller/partner/franchise domain tables only after review |
| `evidence` | Document types available, pending notes and compliance questions | Intake payload first; private object upload and reviewer states later |
| `consent` | Notice version, processing, accuracy, approval boundary and optional contact/public profile consent | `consent_records` via authenticated API |
| `database_mapping` | Client-side mapping preview only | Server-controlled normalisation plan; client must not choose table writes |
| `submission_note` | Explicit no-network preview note | Replaced by server-generated receipt only after backend launch |

Five journeys:
1. `PRODUCER`: organisation + producer profile + producer site + origin claims and evidence.
2. `SELLER`: organisation + seller profile + pickup/operating site + seller relationship and categories.
3. `PARTNER`: organisation + partner profile + service area/capability and territory request.
4. `DELIVERY`: individual/fleet/organisation + delivery capability + vehicle/permit readiness + service area.
5. `FRANCHISE`: organisation + requested territory + service model/capacity; not an active territory or agreement.

Important guards:
- A form checklist is not an uploaded document.
- Masking a field in preview is not identity verification.
- Never store raw KYC, PAN, GST, bank or government identity values in client-side storage.
- Franchise territory text is a request until it resolves to an approved `territory_id`.
- No organisation membership/role is granted by a browser-supplied role value.
- A producer/seller application must not automatically publish an SKU.

## 6. Registration intake design

The proposed `db/proposed/0004_registration_intake.sql` creates:
- `registration_intakes`: applicant user, application type/status, schema version, private intake JSON, consent snapshot, server-generated idempotency key and timestamps.
- `registration_review_events`: reviewer actor, event type, decision code, private note, event payload and timestamp.

This is **proposed/unapplied**. Before applying:
1. Reconcile 0001–0003 source files against the development migration ledger.
2. Review migration constraints and security semantics.
3. Apply only to isolated development branch after code review.
4. Require authenticated identity and server-side validation.
5. Add applicant-owned insert/read and reviewer-only event policies; use narrow status/withdrawal RPCs.
6. Test cross-user/cross-organisation RLS denials.
7. Add private storage, signed uploads, file scanning, retention/deletion and audit events.

## 7. Frontend route-to-domain map

| Frontend area | Reads/preview model | Future API domains |
|---|---|---|
| Home and divisions | Source categories, approved discovery channel counts | Catalogue/discovery |
| Browse/search/district | Family/SKU references, locality scope, active approved listings | Search/catalogue/serviceability |
| Product detail | Exact SKU, seller/listing state, origin, compliance, media rights, price/stock | Catalogue/verification/listings/media |
| Producer/Seller profiles | Consented approved public fields only | Organisations/profiles |
| Five registration forms | Versioned form schema and draft payload | Intake/consent/private upload |
| Customer workspace | Profile, saved products, addresses and order states | Identity/customer/cart/orders/support |
| Producer/Seller workspace | Product drafts, listings, stock, orders, finance | Organisation/catalogue/inventory/orders/settlements |
| Partner/Franchise workspace | Capabilities, territories, assignments, training, settlement | Partner/territory/logistics/finance |
| Operations/Admin | Queues, approvals, exceptions, audit and settings | Moderation/verification/logistics/finance/audit |

## 8. Current frontend-vs-backend boundary

Frontend can safely demonstrate:
- form validation and masked in-memory review;
- product/application context navigation;
- sample Operations queues and simulated status transitions;
- demo order/logistics state-machine walkthrough;
- search/filter/pagination and media review controls;
- accessible role-specific workspaces.

Frontend must **not**:
- write directly to Neon or use public anonymous REST for registration;
- mark a user, organisation, producer, seller, site, claim, SKU, image or franchise territory as verified/active;
- upload real private evidence to a public asset path;
- set a live price/stock, reserve inventory or claim serviceability;
- create real orders/payments/refunds/payouts or audit records.

## 9. Canonical file and migration references

- Product architecture: `gramsetu/GRAMSETU-PRODUCT-ARCHITECTURE-AND-EXECUTION-PLAN-v1.0.md`
- Registration payload schema: `gramsetu/marketplace/registration-payload.schema.json`
- Registration contract: `gramsetu/marketplace/REGISTRATION-FORM-DATA-CONTRACT-v1.0.md`
- Migration 0001: `gramsetu/marketplace/db/migrations/0001_marketplace_core.sql`
- Migration 0002: `gramsetu/marketplace/db/migrations/0002_public_listing_release_gates.sql`
- Migration 0003: `gramsetu/marketplace/db/migrations/0003_migration_ledger.sql`
- Proposed migration 0004: `gramsetu/marketplace/db/proposed/0004_registration_intake.sql`

No migration in this document is applied, and no production readiness is implied.
