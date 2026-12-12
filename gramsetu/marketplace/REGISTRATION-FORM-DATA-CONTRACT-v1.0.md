# GramSetu Registration Form and Database Contract v1.0

**Status:** Frontend contract complete; browser demo only. No registration submission API is active.  
**UI schema version:** GRAMSETU-REGISTRATION-DEMO-1.1  
**Repository:** manish91082-coder/manish91082-coder.github.io  
**Development database inspected:** Neon project gramsetu-media-catalog, isolated branch marketplace-schema-dev (branch id br-fancy-credit-bitdm3xt). No database writes were performed.

## 1. Registration routes and entry points

| Applicant journey | Public route | Workspace route |
|---|---|---|
| Producer / maker | #/apply/producer | #/workspace/producer/application |
| Seller / shop / distributor | #/apply/seller | #/workspace/seller/application |
| Franchise / regional operator | #/apply/franchise | #/workspace/franchise/application |
| Local collection / fulfilment partner | #/apply/partner | #/workspace/partner/application |
| Independent delivery rider / fleet | #/apply/delivery | #/workspace/partner/delivery-application |

All five journeys are linked from the Join GramSetu hub (#/join), the home hero CTA, header/footer navigation and their corresponding workspace tabs.

## 2. Shared five-step form

1. Applicant: applicant type, organisation type, representative name and representative role.
2. Organisation and contact: public name, legal name, contact email/mobile, business stage and public reference URL.
3. Operating location: site/pickup/office name, village or locality, gram panchayat/ward, block/tehsil, district, state, pincode and optional address summary.
4. Activity and capacity: applicant-specific product, service, fulfilment, territory, vehicle, storage, seasonal and capacity fields.
5. Evidence readiness and consent: document availability checklist, missing-evidence notes, compliance questions, application-processing consent and follow-up consent.

Every step has required-field validation, required multi-select validation, previous/next navigation, a progress indicator and a review step. No file is uploaded. No form value is sent to an API, database, analytics service or local persistent storage. The completion message is a local preview only.

## 3. Applicant-specific fields

### A. Producer / manufacturer

- producer_type: FARMER, SHG, FPO, ARTISAN, WEAVER, FOOD_MAKER, VILLAGE_MANUFACTURER, HOME_ENTERPRISE, OTHER.
- organisation_type: PRODUCER, SHG, FPO or MANUFACTURER.
- division: VILLAGE_ORIGIN, LOCAL_SPECIAL_FOOD or ARTS_CRAFTS_HANDLOOM.
- activity_types[]: GROWN, HARVESTED, MADE, PROCESSED, PACKED and ASSEMBLED. Only activities actually performed should be selected.
- product_examples, production_summary, capacity_summary, seasonality and storage_facilities.
- Site and locality fields: site_name, village, gram_panchayat, block_or_tehsil, district, state and pincode.
- Evidence readiness: entity registration, authority letter, site proof, activity/origin evidence, product photo, FSSAI/GST/other licence where applicable.

Database normalisation after authenticated submission and human review:
- organisations: organisation_type, legal_name, public_name, created_by, organisation_status.
- producer_profiles: producer_type, production_summary, verification_status.
- producer_sites: site_name, village, gram_panchayat, block_or_tehsil, district, state, pincode, activity_types.
- origin_claims: one claim per claimed activity and site, with a valid activity_claim value. Claims remain SUBMITTED / UNDER_REVIEW until human evidence review.
- origin_evidence: evidence metadata and a private object key created only after secure document upload.

### B. Seller / shop / distributor

- organisation_type: SELLER, MANUFACTURER, FPO or SHG.
- seller_relationship: OWN_MANUFACTURE, PRODUCER_GROUP, DISTRIBUTOR, LOCAL_RETAIL or MIXED.
- division, selling_categories, fulfilment_mode, pickup_hours and seller_capacity_summary.
- gst_status and fssai_status are applicability/readiness states only. The demo does not collect GSTIN, PAN, FSSAI number or financial identifiers.
- Pickup/store site fields are gathered for future serviceability review.

Database normalisation:
- organisations: SELLER / MANUFACTURER / FPO / SHG and public/legal names.
- seller_profiles: public_description, contact_email, public_contact_phone, verification_status.
- seller_documents: document_type, private_object_key, document_number_hash, issued_on, expires_on and review_status, only after secure authenticated upload.
- Existing schema has no dedicated generic seller pickup-site or supplier-relationship table. These fields must first be held in the application intake payload and later normalised to an approved organisation-site / seller-business-details structure.

### C. Franchise / regional operator

- organisation_type: FRANCHISE_OPERATOR.
- territory_type uses the existing territory enum: STATE, REGION, DISTRICT, BLOCK, VILLAGE, WARD or PINCODE.
- requested_territory_name and district/locality details preserve the applicant's request; this does not assign exclusivity or make a territory available.
- service_model: STATE_OPERATIONS, REGIONAL_COORDINATION, DISTRICT_OPERATIONS, BLOCK_FULFILMENT, VILLAGE_STORE, COLLECTION_NETWORK, DELIVERY_NETWORK or MIXED_SERVICES.
- franchise_services[], capacity_notes and proposed_start_window.
- Commercial fees, deposits, royalty, commission, ROI, income and exclusivity are not promised or collected.

Database normalisation:
- organisations: FRANCHISE_OPERATOR.
- franchise_applications: applicant_user_id, optional organisation_id, territory_id, service_model and application_status.
- franchise_agreements: created only after approval and legal agreement preparation.
- Requested territory text and service/capacity details require the generic intake payload because franchise_applications currently does not contain these extended applicant fields.

**Important schema dependency:** franchise_applications.territory_id is NOT NULL and references marketplace.territories. The inspected development branch has zero territory rows. An application cannot safely become a franchise_applications row until Operations has resolved the requested territory to a real territory_id. The initial registration intake must therefore preserve the requested territory separately and not invent a territory UUID.

### D. Local / delivery / collection partner

- organisation_type: LOCAL_PARTNER.
- partner_type exactly matches the database check values: COLLECTION, LOCAL_STORE, FULFILMENT, DELIVERY, DISTRICT_OPERATIONS or REGIONAL_OPERATIONS.
- service_capabilities[]: pickup, local store, packing, fulfilment, last-mile delivery, handover and local customer support.
- vehicle_types, capacity_notes, team_size, service_hours and handling_capabilities.
- The form does not collect driving licence numbers, vehicle registration numbers, insurance numbers or document images. It records whether relevant evidence can be supplied later.

Database normalisation:
- organisations: LOCAL_PARTNER.
- partner_profiles: partner_type, capacity_notes, capability_status.
- territories: territory_type, territory_name, district, pincode and parent_territory_id after Operations creates/validates the service boundary.
- partner_territories: partner_profile_id, territory_id and assignment_status. New coverage starts PROPOSED, not ACTIVE.

## 4. Common field-to-table contract

| Form field group | Stable UI payload keys | Future database destination |
|---|---|---|
| Applicant and representative | applicant_type, representative_name, representative_role | Authenticated neon_auth user + registration_intakes.intake_payload; membership role assigned only after review |
| Organisation | organisation_type, public_name, legal_name, business_stage | marketplace.organisations |
| Contact | contact_email, contact_phone, public_reference_url | Private intake payload first; seller_profiles contact fields only where authorised; recommend organisation_contacts table for common contacts |
| Site / pickup / office | site_name, village, gram_panchayat, block_or_tehsil, district, state, pincode, site_address_summary | producer_sites for producer sites; recommend organisation_sites for seller / partner / franchise generic sites |
| Producer activity | producer_type, division, activity_types[], product_examples, production_summary, capacity_summary, seasonality, storage_facilities | producer_profiles, producer_sites, origin_claims and origin_evidence as applicable |
| Seller operations | seller_relationship, selling_categories, fulfilment_mode, gst_status, fssai_status, pickup_hours, seller_capacity_summary | registration intake payload initially; later seller_business_details, organisation_sites and product_compliance_records |
| Franchise proposal | territory_type, requested_territory_name, service_model, franchise_services[], capacity_notes, proposed_start_window | registration intake payload first; franchise_applications only after real territory_id exists |
| Partner operations | partner_type, service_capabilities[], vehicle_types, capacity_notes, team_size, service_hours, handling_capabilities | partner_profiles and registration intake payload; partner_territories after territory approval |
| Evidence readiness | documents_available[], documents_pending_notes, compliance_questions | registration intake payload; never seller_documents until private object key exists |
| Consent | consent_application_processing, consent_contact_followup, consent_public_profile, notice_version | consent_records per authenticated user and per purpose; public profile consent remains separate/optional |
| Review metadata | application_status, review_assigned_to, reviewed_at, reviewer_note, decision | proposed marketplace.registration_intakes plus audit_events |

## 5. Existing development database findings

Read-only schema inspection was performed on the isolated marketplace-schema-dev branch:

- Registration-related tables are present: organisations, organisation_members, producer_profiles, producer_sites, seller_profiles, seller_documents, franchise_applications, franchise_agreements, partner_profiles, partner_territories, territories, consent_records, origin_claims, origin_evidence and audit_events.
- All inspected marketplace tables have row-level security enabled.
- The current registration-related RLS policies are SELECT policies. No INSERT policy for public registration exists. The browser must not write directly to Postgres or an unauthenticated REST endpoint.
- The ten core registration tables queried on this branch were empty. This is a development branch inspection, not proof about a separate production environment.
- marketplace.schema_migrations reports versions 0001-0003. The repository tree did not expose the corresponding SQL migration files at the ledger paths, so migration-source reconciliation is required before any database migration is applied.
- partner_profiles has a controlled partner_type enum/check list; the UI uses the exact values.
- franchise_applications requires a territory_id and territories currently contains no seeded records.
- seller_documents.private_object_key is NOT NULL. A checkbox/document checklist must not be inserted as a seller_documents row without a real private object key and secure upload flow.

## 6. Recommended database intake format

Add a generic marketplace.registration_intakes table before enabling any public registration API. It should store:

- id UUID primary key;
- application_type: PRODUCER, SELLER, PARTNER, DELIVERY or FRANCHISE;
- applicant_user_id referencing neon_auth.user;
- organisation_id nullable until organisation creation is authorised;
- application_status with SUBMITTED, UNDER_REVIEW, NEEDS_INFORMATION, APPROVED_IN_PRINCIPLE, REJECTED and WITHDRAWN;
- form_schema_version;
- intake_payload JSONB object containing the stable UI keys above;
- consent_snapshot JSONB with notice version and separately recorded purposes;
- server-generated idempotency_key;
- submitted_at, created_at and updated_at;
- private review assignment, decision, reviewer note and audit metadata must live in a separate reviewer-only append-only event table or audit stream, not the applicant-readable intake row.

After review, normalise accepted fields into the existing domain tables. Do not treat JSONB intake as a replacement for the producer, seller, territory or partner domain model. A proposed, unapplied SQL draft is stored at db/proposed/0004_registration_intake.sql.

## 7. Security and production enablement gates

Before any real submission is activated:

1. Reconcile and version the existing 0001-0003 migration source files in GitHub.
2. Add the registration_intakes migration through the repository's migration process and apply only to the isolated development branch first.
3. Require authenticated user identity; create an organisation and OWNER membership only through a server-controlled transaction.
4. Add applicant-owned INSERT/SELECT policies, active OWNER/ADMIN scoped organisation reads, and operations/reviewer-only state transitions. Keep private reviewer notes and decision metadata in the separate reviewer-only append-only review-event table, never in an applicant-readable intake row. Implement applicant withdrawal through a narrow server-controlled RPC rather than granting broad row UPDATE.
5. Add private object storage and an authenticated upload route for documents. Validate size, MIME, malware scan, expiry and access scope.
6. Record purpose-specific consent in consent_records and append audit_events on every application state transition.
7. Add server-side validation, rate limiting, idempotency, duplicate detection, abuse controls, retention/deletion and user-facing privacy notice.
8. Test RLS with cross-user and cross-organisation negative tests before public launch.

## 8. Current status

The five forms are interactive, multi-step browser previews with client-side validation and a review summary. They do not persist any data. This is intentional until identity, consent, server validation, storage and RLS write policies have passed their independent gates.


---

## 9. Registration completeness v1.1 — five separate application journeys

**Frontend implementation:** `registrations.js`  
**Payload schema:** `registration-payload.schema.json`  
**Payload version:** `gramsetu-registration/1.1`  
**UI notice version:** `GRAMSETU-REGISTRATION-DEMO-1.1`  
**Client state:** `DRAFT_PREVIEW_ONLY`

### Separate public journeys and dashboard entry points

| Journey | Public route | Workspace entry |
|---|---|---|
| Producer / manufacturer | `#/apply/producer` | Producer → Application / Profile |
| Seller / reseller / distributor | `#/apply/seller` | Seller → Business registration |
| Franchise / regional operator | `#/apply/franchise` | Franchise → Application |
| Local service partner | `#/apply/partner` | Partner → Partner registration |
| Delivery rider / delivery fleet | `#/apply/delivery` | Partner → Delivery registration |

Join GramSetu hub contains five individual cards. Local partner and delivery partner are no longer merged into one ambiguous journey.

### Shared field groups

**Applicant:** applicant type, organisation type, representative name and role.  
**Organisation:** public name, legal name, business stage.  
**Contact:** email, mobile, optional WhatsApp and preferred contact channel.  
**Operating site:** site name, locality/village, Gram Panchayat/ward, block/tehsil, district, state, PIN and address summary where applicable.  
**Evidence readiness:** applicant-specific document availability, missing-evidence notes and compliance applicability questions. No document upload or sensitive document number is collected in this frontend demo.

### Role-specific completeness

**Producer / manufacturer**
- Producer type, divisions and product categories, activity stages, site and products.
- Product examples, portfolio description and production-process summary.
- Product image/content rights declaration.
- Quantified production capacity, capacity unit and number of work sites.
- Seasonality, food-handling status, FSSAI, GST and Udyam/MSME applicability states.
- Storage and packing capability.

**Seller / shop / reseller / distributor**
- Seller relationship and seller model.
- Operating divisions, product categories and portfolio.
- Brand/trademark status, authorisation readiness and product photo/content rights.
- Estimated SKU count and daily dispatch capacity.
- Fulfilment method, inventory control and returns/complaints readiness.
- GST/FSSAI readiness and pickup hours.

**Franchise / regional operator**
- Requested territory type/name, requested district, block and optional PIN codes.
- Service model and franchise responsibility checklist.
- Premises ownership/status and area.
- Storage capacity, team size, daily service capacity and prior experience.
- Optional non-binding resource band; available vehicles and operating hours.
- Proposed start window and operating capability summary.
- No fee, deposit, royalty, ROI, earnings, exclusivity or territory availability is quoted or promised.

**Local service partner**
- Partner class and supported capabilities.
- One or more service districts selected from the canonical 55-district list using a searchable checklist; optional service PIN codes.
- Facility type, premises status and optional area.
- Multiple vehicle / transport types (bicycle, two-wheeler, e-rickshaw, loading auto, car, van, light commercial vehicle, truck or no-vehicle service), team size, daily capacity, cold-chain and handling capability, operating hours.
- Service district selection is a proposal only; it does not activate serviceability.

**Delivery partner**
- Multiple vehicle types including bicycle, two-wheeler, e-rickshaw, loading auto, car, van, light commercial vehicle and truck.
- Vehicle ownership/arrangement, fleet count and one or more service districts.
- Optional service PIN codes, maximum one-way route, daily delivery capacity, shift hours and operating days.
- Cold-chain readiness, smartphone/GPS access and readiness for driving licence, vehicle RC and insurance.
- Licence/RC/insurance fields become required only when a motorised vehicle is selected; bicycle-only applicants are not asked for motor-vehicle licence evidence.

### Consent and review safeguards

- Required acknowledgements are separated into application-processing/privacy notice, accuracy declaration and approval-boundary acknowledgement.
- Contact follow-up and public-profile interests are optional and independent.
- The review summary masks email, mobile and WhatsApp values.
- The collapsible JSON preview uses `gramsetu-registration/1.1`, `DRAFT_PREVIEW_ONLY`, nested organisation/applicant/site/profile/evidence/consent/database mapping.
- The preview excludes raw contact fields, actual identity/document numbers and bank identifiers.
- No HTTP POST, localStorage write, upload or database write is performed. The submit control only produces a masked in-memory preview.

### Proposed database mapping

Initial authenticated application intake should go to `marketplace.registration_intakes` (proposed, not created/applied) with application types:

`PRODUCER | SELLER | PARTNER | DELIVERY | FRANCHISE`

Store versioned JSONB `intake_payload`, a distinct `consent_snapshot`, authenticated `applicant_user_id`, optional `organisation_id`, server-generated idempotency key and workflow timestamps. The applicant browser must never assign its own user ID, organisation ID, reviewer ID, franchise territory UUID or service-coverage approval.

After Operations review:
- Producer details → organisations, producer_profiles, producer_sites, origin_claims and private origin_evidence.
- Seller details → organisations, seller_profiles and seller business/site structures; listing publication remains a separate approval gate.
- Franchise details → franchise_applications only after a real approved territory UUID is resolved server-side.
- Local partner and delivery details → partner_profiles and normalised service_areas / partner_territories / partner_assignments after service-boundary approval.
- Document availability checkboxes remain intake metadata; they are not uploaded documents and must not create seller_documents rows.
- Reviewer notes and decisions remain in reviewer-only append-only events.

**Migration safety:** `db/proposed/0004_registration_intake.sql` includes all five application types, explicit `REVOKE` / `GRANT` statements and row-level security. Authenticated applicants receive only `SELECT` and `INSERT` privileges, further restricted by RLS; reviewers can append review events. No broad `UPDATE` or `DELETE` grant is provided. Status transitions and withdrawal must be implemented later as narrow server-controlled RPCs. This SQL file remains a proposal. No migration was applied to Neon and no database write was performed.

### Frontend acceptance gate

Each of the five public application routes and its workspace entry must render the same wizard; each of the five journeys must pass client-side required validation, review summary and masked JSON-payload checks. Negative browser assertions must confirm zero POST/PUT/PATCH/DELETE requests, zero file inputs and no local-storage persistence.


## 10. Verified UI-to-payload completeness and release evidence — 12 December 2026

The frontend field inventory was cross-checked against all 64 properties in the versioned schema's role-specific `profile` object. Every property is represented in one of the five applicant journeys. Schema-required profile fields are also checked against actual controls on each route. Shared applicant, organisation, operating-site, evidence and consent groups are covered.

The final browser test must inspect the generated payload values, not just the HTML field names:
- every top-level schema-required key exists;
- required nested organisation, applicant, site, evidence, consent and database-mapping keys exist;
- every role-specific required profile value is non-null / non-empty;
- multi-select values are serialised as arrays;
- contact values remain masked;
- the payload stays `DRAFT_PREVIEW_ONLY`;
- no non-GET/HEAD request or database mutation is sent.

Local Partner vehicle/transport types are collected as a multi-select array. `NONE` is mutually exclusive with actual vehicle types. Franchise में territory type `PINCODE` चुनने पर Step 4 का `requested_pincodes` field required होता है। Step 3 का actual operating-site `pincode` इससे स्वतंत्र रहता है।

**Database state remains development-only and unchanged:** migration versions 0001-0003 are recorded in the `marketplace-schema-dev` ledger. `registration_intakes` and `registration_review_events` do not yet exist there. The 0004 SQL remains proposed, not applied. Registration front-end submit is therefore a masked local preview only, not a live application intake.


### Final desktop/mobile acceptance — 12 December 2026

- GitHub Actions run: [48952114016](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48952114016)
- Tested branch commit: `3e64ac5bd1f70d15ad255d9c1237100b224ce656`
- Result: **46/46 passed** across Desktop Chromium and Mobile Chromium emulation.
- Evidence artifact: `gramsetu-marketplace-browser-qa`, ID `16606938575`, retained until 26 December 2026.
- The test opens all five registration routes, completes each five-step form, validates schema-required root/nested/profile values, confirms contact masking, and asserts no non-GET/HEAD registration submission.
- Local Partner vehicle types are a multi-select array, with the no-vehicle option mutually exclusive.
- Franchise PINCODE territory requires the visible Step-4 `requested_pincodes` control; the actual operating-site pincode remains separate.
- The schema inventory exposes 64 role-specific profile properties; every required profile key is mapped to a form control. Shared applicant, organisation, site, evidence, consent and database-mapping objects are represented in the generated payload.

The successful browser run validates the frontend contract only. The 0004 migration is not applied, no registration intake tables or applicant records have been created, and all registration submissions remain local, masked previews.

### Final merged-main acceptance — 12 December 2026
- PR #4 merged to main at c9f3041e2a127b166bda4fc88d607f46421b7bb1.
- Pages deployment run 48954319426 succeeded.
- Main browser run 48954320850 passed 46/46 desktop/mobile Chromium tests.
- Evidence artifact 16608527137, expires 26 December 2026.
- Public marketplace shell and versioned JSON Schema fetched after deployment.
- All five public/workspace registration journeys are merged and browser-accepted; live data intake is not enabled.