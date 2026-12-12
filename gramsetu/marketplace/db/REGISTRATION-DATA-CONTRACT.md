# GramSetu Registration Data Contract

**Contract:** `gramsetu-registration/1.0`  
**Status:** Frontend preview contract + verified database mapping; NOT a live API contract or executed migration.  
**Frontend:** `gramsetu/marketplace/registrations.js`  
**JSON Schema:** `gramsetu/marketplace/registration-payload.schema.json`  
**Neon project:** `wild-glitter-21378769`  
**Development branch:** `marketplace-schema-dev` (`br-fancy-credit-bitdm3xt`)  
**Database schema:** `neondb.marketplace`  
**Reviewed:** 12 December 2026

## 1. Five registration journeys

| Journey | Payload application type | Organisation type | Role table after review |
|---|---|---|---|
| Producer / manufacturer | PRODUCER | PRODUCER, SHG, FPO or MANUFACTURER | producer_profiles |
| Seller / reseller | SELLER | SELLER, MANUFACTURER, PRODUCER or FPO | seller_profiles |
| Franchise / territory operator | FRANCHISE | FRANCHISE_OPERATOR | franchise_applications |
| Local service partner | PARTNER | LOCAL_PARTNER | partner_profiles |
| Delivery partner | DELIVERY | LOCAL_PARTNER | partner_profiles with partner_type=DELIVERY |

Each flow has four steps: identity/contact, operating site, role-specific activity and capacity, evidence availability and consent. The form generates a versioned local-preview payload only.

## 2. Shared fields and validation

**Identity:** applicant type, legal name, public name, contact person and role, email, Indian 10-digit mobile, optional WhatsApp, preferred contact method and optional website.

**Operating site:** site/facility name, street address, landmark, village/town, Gram Panchayat, block/tehsil, canonical MP district, state and six-digit PIN code. Service-area districts are multi-selects drawn from the catalogue's 55 canonical districts. PIN lists are separately validated.

**Evidence:** applicants tick document types that they have available. No Aadhaar/PAN number, bank account number, driving-licence number or actual file is requested in this public preview.

**Consent:** separate required acknowledgements for privacy notice, data accuracy/authority, and the fact that applying does not automatically grant seller verification, territory, partner approval or delivery assignment. Contact-message consent is optional. Notice version: GRAMSETU-REGISTRATION-1.0.

Role-specific conditional rules include food handling vs FSSAI status, authorised-brand evidence, six-digit service PINs, and motor-vehicle licence applicability.

## 3. Role-specific captured data

**Producer:** producer type; product divisions; activity stages (GROWN, HARVESTED, MADE, PROCESSED, PACKED, ASSEMBLED); product categories; portfolio description; photo/content rights; production capacity and unit; production-site count; seasonality; food handling; FSSAI, GST and Udyam status.

**Seller:** seller model; divisions/categories; portfolio; brand/trademark and resale authority; photo/content rights; SKU count; daily dispatch capacity; fulfilment model; stock-record method; returns/complaints readiness.

**Franchise:** proposed territory type/name/district/block/PIN; service model and capabilities; premises status/area; storage; team size; daily service capacity; experience; optional setup-resource band; vehicles; operating hours. No franchise fee, royalty, ROI, earnings, exclusivity or territory availability is promised.

**Local partner:** partner type; service capabilities; one or more MP districts; optional service PINs; facility and premises status; area; team size; daily capacity; vehicles; cold-chain and operating hours.

**Delivery partner:** vehicle type(s) including bicycle; vehicle ownership/fleet count; one or more service districts/PINs; maximum one-way route; daily deliveries; shift hours; operating days; cold-chain; driving licence, RC and insurance availability; smartphone access.

## 4. Existing Neon tables and field mapping

The reviewed schema already contains 49 marketplace tables. Initial applicant data must be retained in a protected generic intake record first; operational tables are populated only after identity, authority, origin, compliance and territory review.

| Data | Existing tables | Mapping constraints |
|---|---|---|
| Applicant / organisation | neon_auth.user, organisations, organisation_members | Verified Neon Auth user ID is required. organisations.created_by and organisation_members.user_id are non-null FK values. Never accept these IDs from an untrusted browser. |
| Producer type / summary | producer_profiles | producer_type enum is already constrained. Capacity and full product portfolio remain in the intake payload until dedicated relations exist. |
| Producer work site | producer_sites | site_name, village, Gram Panchayat, block, district, state, pincode, activity_types. village and district are NOT NULL. Full street address is not a column in this table. |
| Origin activity | origin_claims, origin_evidence | Activity enum must be GROWN / HARVESTED / MADE / PROCESSED / PACKED / ASSEMBLED. A claim needs a real organisation and producer_site. Evidence files use private object keys or reviewed source URLs. |
| Seller profile / documents | seller_profiles, seller_documents | seller profile has limited public fields. seller_documents.private_object_key is required. Files must not be stored in public GitHub Pages paths. |
| Franchise proposal | territories, franchise_applications, franchise_agreements | franchise_applications.territory_id and applicant_user_id are NOT NULL. Server/Ops must resolve a real approved territory; an applicant-entered district/name is not a valid FK. |
| Local / delivery partner | partner_profiles, service_areas, partner_territories, later partner_assignments | partner_type enum includes DELIVERY. Each selected district/PIN becomes a normalised service-area or approved territory relation, not a comma-separated territory assignment. |
| Consent | consent_records | Requires authenticated user_id, purpose, notice_version, consent_state and timestamp. Required privacy/accuracy and optional contact consent are distinct purposes. |
| Review / audit | audit_events | Reviewer status changes and decisions are server-created, append-only audit events. |
| Actual product listings | seller_listings, product_skus, product_media, product_compliance_records | An application does not publish a listing. SKU, seller authority, product photo rights, compliance and human approval remain distinct gates. |

The form payload uses `village_or_town` while the existing producer_sites column is named `village`. Server mapping must preserve the original locality type in the intake payload, then map to the site's required village/locality value only after review. The UI state label is Hindi (`मध्य प्रदेश`); server-side normalisation should store the database's canonical state value (`Madhya Pradesh`).

## 5. Generic intake layer still required

The reviewed schema has role tables but no single first-stage application table that captures all five multi-step payloads. A generic intake table is therefore proposed, not yet created:

`marketplace.registration_applications` (PROPOSED / NOT APPLIED)

Suggested fields:
- id UUID primary key; application_type PRODUCER / SELLER / FRANCHISE / PARTNER / DELIVERY.
- applicant_user_id UUID NOT NULL FK to neon_auth.user after verified sign-in.
- organisation_id UUID nullable until an organisation is created or linked.
- territory_id UUID nullable until Ops resolves a proposed territory.
- application_status DRAFT / SUBMITTED / UNDER_REVIEW / NEEDS_INFORMATION / APPROVED_IN_PRINCIPLE / REJECTED / WITHDRAWN.
- schema_version TEXT; payload JSONB; payload_hash; idempotency_key.
- created_at, updated_at, submitted_at, reviewed_at and reviewer identity.

The server endpoint validates `registration-payload.schema.json`, normalises the payload, derives organisation/partner types, attaches the authenticated identity, applies idempotency and writes a consent record plus audit event in one transaction. After acceptance, the service creates or updates role-specific tables. Franchise territory IDs must be resolved against an approved territory registry. A private document flow must create private object keys and reviewer-only access.

## 6. Neon security / authentication findings

Verified on development branch `marketplace-schema-dev` (`br-fancy-credit-bitdm3xt`):
- Neon Auth email/password sign-up is enabled; email verification is required and configured through OTP. Phone-number sign-in is disabled.
- Trusted origin contains `https://manish91082-coder.github.io`.
- All 49 marketplace tables have RLS enabled.
- The current policies are SELECT-only. No current INSERT/UPDATE/DELETE application write policy is present; several internal tables have no policy at all.
- Therefore, do not perform browser-to-Neon writes. Do not create blanket authenticated INSERT policies. Use a server-side Neon Function/API with verified identity, organisation-membership checks, schema validation, rate limits, idempotency, and reviewer-only state transitions.
- Seller and origin evidence documents belong in private object storage. Never expose private object keys or unreviewed files in the consumer page.

The current frontend does not call Neon or a write endpoint and does not store application data in localStorage. Preview values remain in page memory only.

## 7. Restored applied migration sources

The following SQL files are restored from the exact Git blobs recorded in marketplace.schema_migrations. The rows are already marked applied on the reviewed development branch. Restoring the source files does not re-run or re-apply them.

| Version | File | Recorded Git blob SHA | Ledger state |
|---|---|---|---|
| 0001 | db/migrations/0001_marketplace_core.sql | f0a87beadb6441fc23e602a3daa4168ab69f7c8f | Applied |
| 0002 | db/migrations/0002_public_listing_release_gates.sql | ebc5754e13c7206a71e1adfe5b05aa4f4bb0b762 | Applied |
| 0003 | db/migrations/0003_migration_ledger.sql | 766585bbd9a7262bb6cba114ef51c2d584189a0f | Applied |

Never execute an already-applied migration again. For future changes, create a reviewed, numbered migration, test on the development branch, record its checksum, and deploy through a controlled procedure.

## 8. Gates before live application submission

1. Verify email/OTP sign-in and bind the authenticated Neon user ID.
2. Approve the generic application intake table and the exact RLS/write model.
3. Implement a server submission endpoint with schema/version checks, role mapping, idempotency, spam/rate controls, and atomic consent/audit writes.
4. Resolve franchise territories and partner service districts against existing approved territory records.
5. Implement private file upload with least privilege, file/type scanning, expiry, reviewer decision and retention/deletion rules.
6. Add authenticated application tracking and an operations review queue.
7. Browser-test valid, invalid, duplicate, expired-session, unauthorised and cross-organisation access.
8. Keep checkout, payment, seller activation and live delivery assignment separate until their release gates pass.

**Release truth:** five frontend registration journeys and the versioned local-preview payload are implemented. Authentication screens, API writes, private upload, live application tracking, reviewer workflow and database submission are NOT connected yet.
