# GramSetu — Product Architecture, Scope & Execution Plan

**Document ID:** GRAMSETU-PRODUCT-CONSTITUTION  
**Version:** 1.0.0  
**Date:** 11 December 2026  
**Status:** OWNER-SCOPE-INCORPORATED / ENGINEERING-DESIGN-BASELINE / NOT-A-PRODUCTION-RELEASE  
**Geography:** Madhya Pradesh, India; statewide product scope with phased, serviceable rollout  
**Repository:** manish91082-coder/manish91082-coder.github.io  
**Project directory:** gramsetu/  
**Marketplace workspace:** gramsetu/marketplace/  
**Delivery lead:** ChatGPT in the central GramSetu execution conversation

> This document incorporates the original GramSetu master constitution and the owner's 11 December 2026 product clarification. It is the detailed product and architecture contract. It does not mean every listed capability has already been implemented. Master continuity/status files record implementation evidence and release state.

---

## 0. Executive definition

**GramSetu is a Madhya Pradesh-first, world-class, lightweight, AI-assisted, multi-sided commerce and rural-enterprise operating platform.**

It connects consumers; individuals, farmers, FPOs, SHGs, cooperatives, artisans, weavers, home enterprises and small manufacturers; local sellers, collection points, stores, fulfilment operators, delivery associates and territorial franchise operators; and central verification, catalogue, finance, customer-support and operations teams.

GramSetu is not just a product-listing website, a rural-theme storefront, a franchise-lead website or an image gallery. It is one connected platform with three distinct product divisions, multiple operating workspaces and one shared commerce, identity, verification, logistics, finance and AI foundation.

**Primary consumer promise:** help a customer discover a genuine Madhya Pradesh product, understand who made or supplied it and where it came from, see an authorised price and real availability, confirm delivery to the customer's location, then place, pay for and track an actual order.

**Primary supply-side promise:** any eligible individual or organisation can apply to register a product or business. The platform guides the applicant through evidence and compliance steps, and publishes only after the required verification, consent and approval.

**Operating ambition:** automate routine work end-to-end as far as technically, economically and legally possible. Keep human review for decisions affecting identity, origin claims, food/product safety, legal compliance, customer disputes, money release and franchise contracts. Maximum automation means zero avoidable repetitive work, not removal of accountability.

## 1. Geography, reach and product scope

- Initial scope is all Madhya Pradesh: districts, cities, towns, blocks/tehsils, villages, gram panchayats and localities.
- Product discovery may be statewide from Day Zero; checkout and delivery promises are limited to verified, active service areas.
- Architecture must permit later expansion to other Indian states and export channels without hard-coding Madhya Pradesh assumptions into every table or workflow.
- Hindi-first UX with English support. Keep wording understandable to a common mobile user; technical complexity belongs in the back office.
- Eligible products must be lawful and pass applicable product, seller, safety, labelling, tax, consumer-protection and rights checks.

## 2. Three distinct product divisions

These are separate customer-facing discovery/shop sections. They share one canonical catalogue and transaction engine. A product may appear in more than one discovery pathway through curated tags, but it must not be duplicated as a second inventory/SKU/listing merely to appear in another section.

### 2.1 Division A — Village-Origin Products (गाँव में उगाए, बनाए, प्रोसेस या पैक किए गए उत्पाद)

**Defining rule:** the relevant product activity genuinely takes place in a Madhya Pradesh village. The producer may be an individual or an organisation. A product does not qualify merely because the seller lives in a village or a district directory mentions the product.

Eligible source/operator types:
- Individual farmer, cultivator, livestock/dairy producer or forest-produce gatherer where lawful.
- Farmer group, FPO/FPC, cooperative and producer collective.
- Women’s Self-Help Group (SHG), SHG federation and village enterprise.
- Individual artisan, home-based producer, family enterprise or micro-manufacturer.
- Village food maker, processor, packer, small factory or other lawful manufacturer.
- Other eligible individual or registered/unregistered enterprise, subject to applicable identity, authority, activity and regulatory evidence.

Illustrative sub-categories:
- Agriculture and horticulture: grains, millets, pulses, oilseeds, vegetables, fruits, spices, herbs, seeds, nursery/plant products and other lawful farm produce.
- Animal husbandry and allied products: dairy and other permitted products subject to category-specific safety rules.
- Forest and natural produce where collection, sourcing, permissions and applicable restrictions are verified.
- Food value-addition: flour, milled products, oils, pickles, papad, snacks, sweets, traditional foods, dehydrated foods, processed produce, packaged foods and other lawful value-added products.
- Non-agricultural village products: household goods, rural manufacturing, furniture, bamboo/wood/metal/clay products, textiles, natural/eco products, approved home-care products and other village-made items.
- Cow-based/bio-based products and other special categories only where producer, ingredients, process, safety and claims are substantiated; no medical or therapeutic claim by inference.
- Processing, finishing, assembly and packing done by village enterprises, with each evidenced stage recorded precisely.

Origin evidence must record actual process stage(s): GROWN, HARVESTED, MADE, PROCESSED, PACKED, ASSEMBLED or another approved activity. Do not display "village-made" if only packing or resale is verified. Display the exact verified claim.

### 2.2 Division B — Madhya Pradesh Local Special Foods (स्थान-विशेष प्रसिद्ध खाद्य उत्पाद)

**Defining rule:** a food or beverage is meaningfully associated with a particular city, town, district, village or locality because it is known, made or traditionally supplied there. Rural origin is not mandatory; urban and semi-urban food makers are included.

Owner-provided examples for discovery taxonomy: Ratlami Sev, Indore Namkeen, Ujjain local food specialities, Sagar/Damoh district- or locality-level special foods, and other village/town-level famous foods. These examples are discovery leads, not automatic GI/ODOP status, seller verification, current availability or approved live listings.

Illustrative sub-categories:
- Namkeen, savoury snacks, farsan and regional mixtures.
- Sweets, mithai, traditional desserts and local confections.
- Bakery, traditional breads, ready-to-eat foods and snacks.
- Pickles, papad, chutneys, masalas, spice blends and condiments.
- Beverages, regional preparations and lawful speciality drinks.
- Local dairy-based foods and other perishable foods.
- Shelf-stable packaged foods and made-to-order local specialities.
- District, city, town, village and locality specialities not restricted to the formal ODOP list.

Every local-speciality record must identify locality scope (district/city/town/village/cluster), basis for the speciality claim, current maker/seller, actual production location and supporting source/evidence. A regional name or popularity statement is not automatically a protected geographical indication. Use GI wording only under the registered GI scope and applicable authorised-user rules.

Delivery modes:
- Local/nearby delivery by an approved seller, store or delivery partner.
- Same-day or scheduled delivery only where the operator confirms capacity and timing.
- Statewide/national home delivery for products whose shelf life, packaging, food-safety and courier conditions permit it.
- Chilled/frozen or time-sensitive delivery only where real cold-chain capability and service coverage are verified.
- Store pickup or franchise collection where the customer chooses it and the location is actually active.

### 2.3 Division C — Madhya Pradesh Arts, Crafts & Handloom (कला, हस्तशिल्प और बुनाई)

**Defining rule:** the product is made by a Madhya Pradesh craftsperson, artisan, weaver, maker or eligible enterprise, whether the production location is a village, town or city. Village origin is not required for this division.

Illustrative sub-categories:
- Handloom, woven fabrics, sarees, garments, home textiles and related work.
- Handicrafts, utility crafts, decorative objects and handmade gifts.
- Wood, bamboo, cane, stone, clay, terracotta, metal and other lawful material crafts.
- Painting, prints, folk/tribal art forms, surface decoration and traditional visual arts.
- Embroidery, zari, textile printing, dyeing, stitching and hand-finishing.
- Traditional toys, dolls, accessories, jewellery and artisan-made household objects.
- Other documented Madhya Pradesh art forms and craft traditions.

Capture artisan identity, craft type, material, production process, workshop/cluster location, handmade/handloom claim evidence, design/ownership rights, dimensions, care instructions, customisation options, production lead time and stock/made-to-order state. A GI-tagged product or protected craft name may be claimed only when the producer and product qualify under current GI rules and, where required, the seller is an authorised user.

Delivery modes: direct home delivery, local delivery, seller dispatch, franchise/store dispatch, collection/pickup and made-to-order delivery with a truthful production lead time.

### 2.4 Shared catalogue rule for the three divisions

Use a canonical classification:
- product_division = VILLAGE_ORIGIN | LOCAL_SPECIAL_FOOD | MP_ARTS_CRAFTS_HANDLOOM
- category, subcategory, tags and locality_scope for finer discovery.
- producer_activity[] and separately verified origin claims.
- discovery_channels[] for approved cross-listing in more than one storefront section without duplicating SKU, inventory or order accounting.

Examples:
- A village SHG making namkeen may qualify for Village-Origin and Local Special Foods discovery. One canonical SKU/listing can be surfaced in both.
- A Chanderi handloom product made by an urban workshop belongs in Arts/Crafts/Handloom even though village origin is not claimed.
- A farmer's raw grain belongs in Village-Origin; a packaged speciality food made from that grain may be a separate sellable SKU with its own maker, processing, pack and compliance records.
- A famous food's locality claim must be separately evidenced; do not derive it solely from the seller's postal address.

## 3. Customer-facing product and service experience

### 3.1 Main navigation
1. Home.
2. Village-Origin Products.
3. MP Local Special Foods.
4. MP Arts, Crafts & Handloom.
5. Discover by District / City / Town / Village.
6. Producers and Artisans.
7. Local Stores / Delivery / Franchise Network (only where active).
8. About GramSetu, verification policy, help, grievance and contact.

### 3.2 Consumer features
- Search across Hindi, English, transliterations, spelling variants, synonyms and local names.
- Discovery by three divisions, category, subcategory, district, locality, producer, craft, food type and serviceability.
- Product details: exact product/variant/pack, producer and seller identity, production/origin claim and its verified process stage, specifications, ingredients/materials/allergens where applicable, licence/label details where applicable, source/image provenance, authorised current price, stock, delivery options and returns/support terms.
- Locality/district pages that distinguish a discovery reference from a currently verified, orderable product.
- Seller and producer profile pages with consented public information only.
- Cart, guest or authenticated checkout as decided by risk review, delivery address, serviceability, shipping choice, payment, invoice, order confirmation and tracking.
- Multi-seller cart handling through separately accountable seller sub-orders and clear delivery/charge splits.
- Cancellation, return, refund, complaint, grievance escalation and customer support.
- Language switch, accessible controls, low-data mobile layout, image lazy-loading and PWA install/offline shell.
- Honest availability labels; no fabricated ratings, testimonials, prices, discounts, stock or delivery times.

### 3.3 Home delivery and local delivery

Delivery options are calculated from live serviceability and capacity, not a static district label:
- Seller-to-customer courier dispatch.
- Local store/franchise delivery.
- Village/cluster collection and consolidated dispatch.
- Customer pickup at a verified store/collection point.
- Scheduled, made-to-order or bulk delivery.
- Cold-chain/perishable delivery only where an approved partner and equipment exist.

At checkout, the system re-checks SKU listing state, current price, inventory/lot, customer pincode, service-area capacity, product shipping constraints and partner availability. If not serviceable, the customer sees a clear unavailable or alternative pickup message; no delivery promise is invented.

## 4. Producer, seller and organisation registration

**Any eligible individual or organisation may submit an application.** This is an application opportunity, not automatic seller verification or permission to sell any product.

Applicant paths:
- Individual producer / artisan / food maker.
- Farmer / cultivator / livestock or allied producer.
- SHG / women’s group / federation.
- FPO/FPC / cooperative / producer collective.
- Proprietorship / partnership / company / MSME.
- Village manufacturer / processor / packer.
- Existing local shop / distributor / seller.
- Other organisation or authorised representative.

Required workflow:
1. Select applicant type and role (producer, processor, packer, seller, artisan, organisation, fulfilment partner or combination).
2. Verify contact and account ownership.
3. Capture legal/operating name, public display name, authorised representative and organisation membership where relevant.
4. Capture actual production/workshop/store locations down to village/locality, gram panchayat, block/tehsil, district, state and pincode.
5. Capture activities genuinely performed at each site.
6. Request category-specific identity, authority, licence, safety, tax and supporting evidence according to current rules and risk.
7. Collect privacy notice and purpose-specific consent; do not collect sensitive documents that are not required.
8. Run AI-assisted extraction, completeness, duplicate and risk checks.
9. Route exceptions and consequential decisions to a verifier.
10. Record decision, reviewer, date, evidence, expiry/reverification date and reason.
11. Only then create active seller/producer status and permit approved actions.

Separate these concepts: user account, legal/operating organisation, producer, seller of record, workshop/site, origin claim, product SKU, seller listing and fulfilment provider. One person may hold several roles; each role must have scoped permissions.

## 5. Catalogue, default data and Day-Zero strategy

### 5.1 One canonical data model

A record must not be treated as an orderable product until the complete required chain exists:

1. **Source reference / catalogue family:** a district product, local speciality, generic product family, craft tradition or opportunity lead.
2. **Candidate producer/business:** a possible maker, group, organisation or shop found from a permitted source or submitted by a user.
3. **Consented profile:** the business/individual has confirmed or authorised the profile and public information.
4. **Verified producer/seller:** identity, authority, operating role and relevant location checks have passed.
5. **Verified origin/speciality/craft claim:** the exact place, process or tradition claim has evidence and a recorded scope.
6. **Product master:** general product identity and taxonomy.
7. **Sellable SKU:** exact product, variant, pack/weight/size/unit, specifications and compliance data.
8. **Media asset:** exact product match, provenance, rights and human-review state.
9. **Seller listing/offer:** authorised price, tax, availability, fulfilment area and listing validity.
10. **Inventory lot:** real quantity, location, batch, dates and availability.
11. **Orderable listing:** all required controls pass and serviceable stock exists.

A catalogue family can exist with no seller and no stock. It may be shown as a clearly labelled discovery/reference page, with no add-to-cart button. A candidate business with no consent must not be presented as an active GramSetu seller.

### 5.2 Day-Zero bootstrap

The first-day portal must not look empty, but it must not manufacture sellers or inventory. Seed the following separately:

**A. Static/reference foundation (safe to preload after source validation):**
- Madhya Pradesh district, block/tehsil, local-place and pincode reference data with source/version.
- Three product divisions and configurable category/subcategory taxonomy.
- Publicly documented ODOP, GI, handloom cluster, craft and locality reference records.
- Local food/craft discovery topics with source attribution and explicit reference-only status.
- Help content, seller registration, franchise application and waitlist pathways.
- Serviceability rules initially disabled except for tested locations.

**B. Candidate business discovery registry (private/admin-only until consent):**
- Publicly listed FPOs, SHGs, cooperatives, artisan/handloom cluster participants, manufacturers, food processors, district enterprises and shops found through permitted official/public datasets.
- Every candidate stores source URL, source organisation, source date, data licence/terms, collection method, evidence, confidence, last-checked date and contact/consent state.
- Do not copy personal mobile numbers, private contact details, personal data or protected content merely because they are visible online. Do not assume a government directory grants unlimited republication rights.
- Prefer official APIs, downloadable open-data sources and explicit reuse licences. If terms are unclear, store a source reference and link rather than bulk-copying records.

**C. Seller-controlled activation:**
- Send a claim/registration invitation only through a lawful, consent-compatible channel.
- The person or organisation verifies contact, claims/creates the profile, checks the prefilled data, edits it, accepts applicable terms and explicitly authorises publication.
- Identity, producer activity, location, origin, licences and listing evidence then move through the standard verification process.
- Public profile and products appear only after relevant approvals.
- A seller who has not agreed remains a candidate/reference; never infer consent from an old directory.

**D. Public Day-Zero experience:**
- Three fully navigable discovery divisions and district/locality pages.
- Reference records labelled “जानकारी / खोज संदर्भ — अभी विक्रेता या खरीद उपलब्धता सत्यापित नहीं” where no active seller exists.
- “अपना उत्पाद रजिस्टर करें”, “अपने व्यवसाय का दावा/पंजीकरण करें”, “SHG/FPO/किसान के रूप में जुड़ें”, “Franchise/Local Partner के लिए आवेदन करें” and customer interest/waitlist.
- No fake buy buttons, fabricated products, prices, reviews, seller profiles or statewide delivery claims.
- Public checkout opens only after one real seller/SKU passes full publication gates.

### 5.3 Initial default data sources to evaluate

Use sources as discovery/evidence inputs, not as proof of a currently operating seller:
- Invest Madhya Pradesh / state ODOP and district product information.
- District administration websites and official district speciality pages.
- IP India registered GI register and authorised-user records.
- Development Commissioner (Handlooms) cluster and participant information.
- Ministry of Food Processing Industries / PMFME resources and permitted beneficiary/enterprise data.
- SFAC and other official FPO directories.
- MSME / PM Vishwakarma official scheme and artisan information.
- State departments, DICs, agriculture/horticulture, cooperative, rural livelihoods and tourism sources.
- Public local business directories only where their terms permit intended use; otherwise use as discovery links and obtain owner consent.
- Owner-provided leads, clearly tagged as owner-provided and unverified until checked.

For every source maintain a source_registry record: owner, URL/API, licence or terms, allowed fields/use, access date, refresh schedule, reliability, transformation logic, provenance hash and takedown/correction route.

### 5.4 Data trust states

Suggested controlled states:
- REFERENCE_ONLY
- SOURCE_CANDIDATE
- CONTACT_PENDING
- CLAIM_INVITED
- CONSENTED_PROFILE
- IDENTITY_VERIFIED
- LOCATION_VERIFIED
- ORIGIN_OR_SPECIALITY_VERIFIED
- PRODUCT_SUBMITTED
- PRODUCT_COMPLIANCE_REVIEW
- MEDIA_RIGHTS_REVIEW
- LISTING_APPROVED
- ACTIVE_ORDERABLE
- PAUSED, REJECTED, EXPIRED, RECALLED, TAKEDOWN.

AI may suggest transitions and evidence gaps; it cannot silently promote a candidate to a verified public seller or active listing.

### 5.5 Catalogue merge and image stream integration

The image catalogue and commerce catalogue are different identity domains:
- Existing image pipeline: 1,203 master SKU IDs and separate image candidate/preview records.
- Recovered marketplace v0.5 seed: 1,197 unique discovery records, 16 categories and 55 district-directory entries.
- No one-to-one match is assumed. Maintain an explicit crosswalk using stable exact SKU/product identity and human-confirmed mapping where needed.
- Image candidate/preview, external-only, rights-unknown, rejected or ambiguous status is not a production media approval.
- A media asset may enter a live product listing only after exact product-form match, origin/source provenance, permitted use/rights, applicable attribution/ShareAlike conditions, brand/packaging policy and human approval are recorded.
- Do not rewrite existing image dashboard gramsetu/index.html to become the new store. The marketplace is a separate application workspace.

## 6. Franchise, local partners and physical network

The proposed territory hierarchy is:
1. State-level operating/master partner.
2. Division/regional cluster partner.
3. District partner.
4. Tehsil/block partner.
5. Village/ward/local store or micro-reseller.
6. Delivery/collection/fulfilment associate.

These are proposed operational roles, not approved commercial packages. Each assignment needs:
- Explicit territory boundary and parent/child territory relationship.
- Non-overlap and escalation rules.
- Service model and permitted actions.
- Actual facility, storage, staffing, equipment and delivery capacity where required.
- Producer/seller coverage, collection and fulfilment responsibilities.
- Customer support and grievance obligations.
- Order acceptance/dispatch evidence and service-level metrics.
- Settlement and audit treatment.
- Agreement, validity, renewal, suspension and termination states.

Application flow: territory discovery → service model selection → application → identity/entity verification → capability and premises review where applicable → business/unit-economics review → legal agreement → activation → training/onboarding → service performance monitoring.

Rules:
- No recruitment/downline/pyramid reward model.
- No guaranteed income, ROI, sales volume or territory exclusivity claim without approved evidence and contract.
- No fee, deposit, royalty, commission or franchise rate is hard-coded now. These are owner-supplied commercial decisions to be added later through versioned configuration and reviewed contracts.
- A franchise application is not an executed franchise agreement.
- A local seller/partner may provide services without being called a franchise if that is the true legal/commercial relationship.

## 7. Logistics, delivery and fulfilment operating system

- Serviceability is configured by pincode, locality, village, ward, block/tehsil and district. Geographic hierarchy must be canonical and versioned.
- Fulfilment modes: seller dispatch, local store dispatch, franchise hub, collection point, partner fulfilment, courier integration, pickup and scheduled/bulk delivery.
- Store partner capabilities, opening hours, order cut-off, daily capacity, product handling, serviceable zone, holiday/suspension windows and exception state.
- Shipping classes: ambient/non-perishable, fragile, oversized, made-to-order, perishable, temperature-controlled and restricted/not-shippable.
- Route/batch suggestions use confirmed locations, capacity and cut-off. Do not promise delivery from an AI estimate alone.
- Multi-seller orders split into accountable seller sub-orders, shipment groups and settlement lines.
- Inventory reservation, release, picking, packing, handover, dispatch, proof of delivery, failed-delivery handling and returns are state-machine events.
- Every stock adjustment and fulfilment hand-off is logged with actor, time, location and reason.
- Begin with simple pincode/zone rules; add PostGIS, maps, route optimisation and courier APIs only where proven necessary.

## 8. Billing, payments, accounting and customer money

Required modules:
- Seller-authorised price book, price validity and price history.
- Product tax classification and category-specific tax settings reviewed by a qualified tax professional.
- Customer invoice/receipt and seller invoice or marketplace transaction documents as legally appropriate.
- Platform fee/commission invoice where applicable.
- Delivery/handling charges and tax treatment.
- Payment intent, UPI/cards/netbanking/wallet or other provider adapter where legally and contractually available.
- Explicit COD policy, risk rules, delivery collection evidence and reconciliation.
- Signed payment webhooks, idempotency keys, duplicate-event protection and immutable payment events.
- Cancellation, partial/full refund, credit note and refund reconciliation.
- Seller and partner payable calculation, settlement batch, adjustment, hold, approval and payout record.
- GST/TCS/TDS, invoice issuance, e-invoice applicability, seller-of-record and marketplace/FBO obligations must be determined from the chosen operating model and current law before live transactions.

No live payment credential in the browser. Use payment sandbox/test modes first. Real payment collection is blocked until the platform's legal/FSSAI/tax role, gateway agreement, webhook security, refund policy and settlement reconciliation pass review. These integrations may incur unavoidable fees and are not assumed to remain zero-cost.

## 9. Notifications, communication and contact automation

Provide provider adapters for:
- Email: account verification, seller application status, product review, order, invoice, shipment, delivery, refund and franchise case notifications.
- SMS/OTP: account verification and essential transaction/security notices where permitted.
- WhatsApp Business or an approved messaging provider: consented transactional notifications, seller/partner coordination and support.
- Voice/IVR/call: consented service calls, delivery confirmation, missed-call callback and support escalation through a contracted/approved telephony provider.
- In-app notification centre and user notification preferences.
- Admin alerts for failed payment webhook, stuck order, low stock, delayed dispatch, verification expiry and integration failure.

Controls:
- Store channel consent, purpose, template/version, provider message ID, status, delivery failure and opt-out.
- Separate transactional messages from promotional messages. Honour unsubscribe and channel preferences.
- Do not scrape private telephone numbers or run unsolicited automated calls.
- Call recording/transcription only with legally valid notice/consent, access restriction and retention policy.
- Use templates, retries, idempotency, rate limits and delivery receipts. On provider failure, use a permitted fallback channel; do not falsely mark a message delivered.
- Zero-cost email/notification options may be used for development tests only while quotas, terms and deliverability are checked. Production SMS, WhatsApp and voice are expected to have commercial/provider costs.

## 10. AI and maximum-automation design

### 10.1 AI capabilities
- Hindi/English/local-language search normalisation, spelling correction and synonyms.
- Producer form assistant, voice-to-form transcription and document field extraction.
- Catalogue classification, taxonomy mapping, duplicate detection and missing-field checks.
- Origin/local-speciality claim evidence summarisation for verifier review.
- Image/product-form similarity, branding/packaging screening and media metadata checks.
- Translation, title/description drafting and accessible content assistance.
- Listing quality score and compliance checklist suggestions.
- Price anomaly and stock anomaly signals based on valid seller records.
- Demand and replenishment forecasting only after sufficient genuine transaction history exists.
- Serviceability, partner matching, route/batch and capacity suggestions from live operational data.
- Customer-service triage, order summarisation, FAQ assistant, complaint classification and suggested resolution.
- Fraud/risk signals, repeated account patterns, abnormal refunds and operational exception detection.
- Seller coaching, category performance and aggregate marketplace insights.

### 10.2 Automation workflow

Event-driven workflow:
1. Trigger from user action, verified event, schedule or integration webhook.
2. Validate identity, scope, consent, state and idempotency.
3. Apply deterministic rules first.
4. Use AI only for extraction/classification/recommendation or bounded tasks.
5. Attach evidence, model/provider/version, prompt version and confidence.
6. Auto-complete only low-risk, reversible actions within policy.
7. Send uncertain or consequential decisions to the correct human review queue.
8. Record decision, side effect, notification, retry and audit event.
9. Reconcile downstream systems and expose exceptions to operations.

### 10.3 Human-approval boundary

Human review is mandatory for identity/KYC approval, producer-origin verification, GI/ODOP/heritage claims, regulated claims, food/product compliance, seller suspension where disputed, high-risk media rights, franchise agreement execution, refund/payout/settlement release above configured thresholds, serious complaints, fraud enforcement and legal exceptions.

**Automation target:** routine, validated workflows should need no repetitive manual data entry. Exceptions and high-impact decisions remain accountable. Never describe the whole system as fully autonomous where legal or safety rules require an authorised person.

## 11. Revenue architecture (candidate levers; not approved prices)

The platform should support configurable revenue sources without hard-coding a rate before the owner supplies and approves commercial terms:

1. Completed-order marketplace commission or transaction service fee.
2. Optional seller tools/subscription tiers (analytics, inventory, catalogue management, multi-user access).
3. Fulfilment, packing, storage, collection and local delivery service charges where a real service is provided.
4. Franchise/territory operating fees, renewal or service charges only after legal, unit-economics and contract approval.
5. B2B, institutional, corporate, hospitality, retail and wholesale procurement facilitation.
6. Product digitisation, photography/media, catalogue onboarding and verified content services.
7. Shared packaging, labelling, quality testing, processing or incubation services through real partners.
8. Clearly disclosed sponsored placements and seller marketing campaigns; sponsored results must be labelled and must not falsify organic ranking or verification.
9. Export-readiness, consolidated sourcing, documentation and logistics coordination where lawful and operationally supported.
10. Contracted private-label/co-brand products only with written ownership, quality, manufacturing and liability agreements.
11. Optional business software/services to producer groups, SHGs, FPOs and franchise operators.
12. Other value-added services approved by the owner and reflected transparently in contracts/invoices.

Revenue design rules:
- Charge only for a defined service, completed transaction or agreed subscription.
- Do not sell verification badges, origin proof, GI claims or favourable moderation.
- Do not publish ROI, guaranteed income, seller earnings or franchise revenue claims without audited evidence.
- No recruitment/downline commissions.
- Every charge is disclosed before acceptance and appears in the applicable invoice/ledger.
- Rates, slabs, free periods, payment cycles, franchise fees and commission percentages remain OWNER INPUT PENDING.

## 12. Launch programmes and growth schemes

### 12.1 Marketplace programmes (proposed, configurable)
- Free/low-friction seller registration during a controlled pilot.
- Introductory listing or first-order service-fee waiver, subject to owner approval and sustainable limits.
- District launch campaigns: one locality/cluster at a time with verified seller supply.
- Local speciality/food discovery weeks and seasonal harvest campaigns.
- SHG/FPO/Artisan spotlight pages with consent and source verification.
- Consumer first-order voucher, repeat-purchase loyalty and referrals with fraud controls.
- Product bundles and curated regional gift boxes.
- Local pickup/collection pilots and serviceable-radius delivery promotions.
- Seller education for product photography, descriptions, packaging, compliance and digital operations.
- Franchise/partner performance programmes based on service quality, customer experience and reconciled order fulfilment, not recruitment.
- B2B buyer onboarding and institutional sourcing programmes.

Each scheme needs an owner, eligibility, budget, start/end date, terms, caps, abuse controls, accounting treatment and measurable result. No coupon or discount value is fixed in this document.

### 12.2 Government scheme discovery (information and assisted-navigation layer)

The platform may maintain a dated scheme directory for eligible producers, artisans, FPOs, SHGs and micro-enterprises. Relevant official starting points include:
- ODOP / Invest MP: district product discovery and state export/ODOP context.
- PMFME / Ministry of Food Processing Industries: food-processing enterprise formalisation, support and official application information.
- PM Vishwakarma / Ministry of MSME: support information for eligible traditional artisans and specified trades.
- 10,000 FPO Formation & Promotion Scheme / SFAC: FPO directory, operational guidance and support information.
- GI Register / IP India: registered geographical indications and authorised-user information.
- Development Commissioner (Handlooms): handloom clusters and official sector resources.
- Relevant Madhya Pradesh departments, DICs, district administrations, rural livelihoods and agriculture/horticulture departments.

The scheme directory is not a government approval channel unless an official integration/agreement exists. Display last-checked date, source link, eligibility caveats and current application window. Never promise subsidy, loan, grant or eligibility; link users to the official portal/DRP/agency and let the authority decide. Government scheme listing is not a GramSetu revenue entitlement.

## 13. Lightweight, world-class technical architecture

### 13.1 Architectural decision

Start with a **modular monolith + asynchronous event/outbox workers**, not a premature microservice estate.

Reason: it is easier to build, secure, test and operate at low cost. Keep domain boundaries explicit so high-volume modules can be split later only when measured traffic, team size or reliability needs justify it.

### 13.2 Logical layers

1. **Presentation:** mobile-first PWA; public consumer experience plus role-based seller, producer, partner/franchise and operations workspaces.
2. **Application/API:** one versioned server-side API with domain modules: identity, organisations, catalogue, verification, listings, inventory, serviceability, cart, checkout, orders, payments, fulfilment, partners, finance, notifications, support and AI.
3. **Domain database:** PostgreSQL with versioned migrations, constraints, transactions, tenant boundaries, RLS and audit/outbox tables.
4. **Private/public media storage:** private KYC/licence/evidence objects; public product media only after moderation and rights clearance; signed upload/download.
5. **Async processing:** transactional outbox plus scheduled/background worker for notifications, media QA, AI tasks, reconciliation, report generation and retry/dead-letter workflows.
6. **AI adapter:** provider-neutral interface, deterministic rules before model calls, model/prompt registry, evidence references, cost/rate controls, fallbacks and human review queues.
7. **Integration adapters:** payment, email, SMS, WhatsApp, voice/IVR, courier, accounting/export and government/public data sources.
8. **Observability/governance:** structured logs, audit events, metrics, alerts, backup/restore and release evidence.

### 13.3 Recommended lightweight implementation baseline

- Frontend: keep existing discovery prototype small; standardise into TypeScript/PWA as transactional modules are built. Use accessible, reusable UI components and route-level code splitting.
- Backend: one server-side application/API with strict domain modules. Do not put secret keys or privileged database URLs in static HTML/JavaScript.
- Database: reuse isolated Neon PostgreSQL development environment for experiments; production database/host remains an owner decision and requires a security/cost review.
- Identity: email/mobile verification and scoped roles; avoid collecting Aadhaar or other sensitive identity data unless a specific lawful requirement and secure provider workflow justify it.
- Search: begin with PostgreSQL full-text/trigram and deterministic filters. Add vector search only if measured discovery quality needs it.
- Location: begin with canonical district/block/village/pincode service areas. Add advanced geospatial routing only after real fulfilment data exists.
- Media: WebP/AVIF variants, thumbnails, lazy loading, responsive sizes, content hash/deduplication and rights metadata.
- Events: outbox table and idempotent workers before adding external queue infrastructure.
- APIs: versioned contracts, schema validation, rate limiting, server-side authorisation and replay protection.
- Testing: unit, integration, RLS negative tests, browser E2E, load, backup/restore and transaction reconciliation.
- Portability: keep domain logic, data exports and file metadata portable; avoid provider-specific logic outside adapters.

### 13.4 Zero-cost development and real-human testing constraints

Until the owner chooses production deployment:
- Prefer existing GitHub, current free-tier hosting/preview, isolated Neon development branch, open-source libraries and free quota services where their current limits/terms permit.
- Do not use production image dashboard/database as a commerce test database.
- Use payment sandbox/test credentials only; do not collect real money during prototype testing.
- For real-human usability testing, use a controlled staging environment, test accounts and consent. Do not collect unnecessary sensitive data or upload real KYC/bank/address documents into public/demo tools.
- Keep free-tier API, AI, email and storage usage within documented limits. Free tiers and quotas can change; do not build a business-critical guarantee around a free quota.
- Avoid costly managed queues, microservices, vector databases, map APIs or analytics products until measured need exists.
- No production domain, live-payment gateway, paid messaging vendor or permanent hosting choice is locked here. The owner will choose the deployment destination after tested readiness.
- A zero-cost prototype can validate UX and workflows; live payments, regulated food-commerce operations, communications, KYC, courier delivery and support may impose unavoidable commercial costs before public launch.

## 14. Design system and brand presentation

**Visual direction:** trustworthy Madhya Pradesh origin, modern commerce, Indian constitutional confidence, rural enterprise and craftsmanship. It must feel world-class and contemporary, not like a government form or a generic discount marketplace.

### 14.1 Proposed colour tokens (v1.0 design baseline; visual QA still required)

| Token | HEX | Use |
|---|---|---|
| GramSetu Constitution Blue | #173F6B | Trust, main navigation, important headings, institutional surfaces |
| Forest Green | #176B45 | Primary brand action, producer/origin identity |
| Leaf Green | #55A66B | Positive status and supporting accents |
| Saffron / Warm Gold | #E99A32 | Discovery highlights and restrained Indian identity accent |
| Ivory | #FFFDF7 | Main content canvas and warm product surfaces |
| Soft Neutral | #F3F6F4 | Cards, page backgrounds and separators |
| Charcoal | #1C2B31 | Primary body text |
| Muted Grey | #65747B | Secondary information |
| Food Accent (secondary) | #B85B35 | Optional food-specific small accents only |
| Arts/Craft Accent (secondary) | #7656A5 | Optional craft-specific small accents only |

Usage proportions: mostly ivory/neutral surfaces; forest green and constitution blue carry the brand; saffron is a restrained highlight. Do not paint every component in tricolour. Category accents identify sections but must not imply verification. Status colours are separate from marketing colours.

### 14.2 Typography and layout
- System-first lightweight typography with reliable Devanagari rendering; test a bundled/local Noto Sans Devanagari option where justified.
- Large, clear Hindi labels and concise bilingual microcopy.
- Mobile-first single-column flow with thumb-reachable actions, large touch targets and simple forms.
- Clear hierarchy: product division → category → locality → product → seller/origin proof → price/availability → delivery → primary action.
- Use consistent cards, restrained shadows, strong spacing and clear empty/error/loading states.
- Optimise for low-bandwidth phones: compressed media, lazy loading, minimal JavaScript, no oversized hero video or giant monolithic HTML.

### 14.3 Core UI components
- Three large division entry cards and district/locality selector.
- Search with language and spelling support.
- Product card showing only verified facts and correct listing state.
- Origin/speciality/craft evidence panel.
- Seller/producer mini-profile.
- Price/stock/serviceability panel.
- Delivery choice and transparent charge breakdown.
- Cart/order progress tracker.
- Seller onboarding stepper and evidence upload state.
- Franchise territory card and application progress.
- Moderation/review queue, audit timeline and exception queue.
- Accessible alert, consent, help and grievance components.

No invented testimonials, client logos, product claims, ratings, stock, delivery commitments or commercial offers.

## 15. Security, legal and trust release gates

- Server-side authentication, authorisation and tenant isolation; deny-by-default for every operational table.
- MFA/step-up authentication for admins, finance and privileged review.
- Sensitive files in private storage with scoped, expiring access; encryption in transit and at rest.
- Purpose-limited data collection, consent and withdrawal, retention/deletion workflow, child-safety safeguards, breach response and privacy notices aligned to current Indian privacy law and commencement rules.
- Food marketplace launch requires specific FSSAI/FBO regulatory assessment, including whether GramSetu’s transaction model requires an e-commerce FBO central licence and what seller information and allocation of responsibilities apply.
- Consumer-protection e-commerce disclosures, grievance handling, seller identity, search/ranking and sponsored placement transparency must be checked against the rules effective on the actual launch date. The 2026 amendment is scheduled to commence 1 January 2027.
- GST, invoicing, marketplace operator/TCS and seller-of-record obligations require written professional assessment for the selected model.
- Product-category requirements: FSSAI and food labelling; weights and measures; textiles/handloom declarations; cosmetics/household chemical safety where relevant; electrical/product standards where relevant; intellectual property, GI and image rights; consumer returns and warranties.
- Franchise agreements, fees, territory/exclusivity, deposits, service obligations, liability, consumer handling and dispute resolution need legal review.
- Human approval for KYC, origin/speciality/GI claims, licences, recalls, high-risk media, payouts, refunds above configured thresholds and franchise contracts.
- Security tests must include cross-seller/cross-customer read and write denial, IDOR, API abuse, webhook replay, file access, privilege escalation and audit integrity.

Legal rule sets must be versioned and rechecked before launch. This document is an engineering design, not legal advice or a declaration that the platform is licensed/compliant.

## 16. Delivery plan: fastest safe path to a real usable pilot

The architecture is statewide; operations should be activated by verified supply and service capacity. The fastest safe path is a complete vertical slice followed by controlled expansion, not an empty statewide checkout.

### Phase 0 — Product contract and governance
- Adopt this v1.0 document as the product scope baseline.
- Preserve the two isolated engineering streams and central ownership.
- Lock the three product divisions, shared taxonomy and data states.
- Maintain a decision register for all unpriced commercial terms.

### Phase 1 — Catalogue and source-intake foundation
- Canonical 3-division taxonomy and 55-district place directory.
- Source registry, reference-only records and candidate-business registry.
- Seller consent/claim process and data correction/takedown workflow.
- Exact SKU/producer/media crosswalk between commerce catalogue and image pipeline.

### Phase 2 — Consumer and application experience
- Three divisions, district/locality discovery, search, product pages and serviceability.
- Registration/application for individual, organisation, SHG, FPO, producer, seller, artisan and franchise/partner.
- No active checkout until a genuine approved listing and service area exist.

### Phase 3 — Secure backend and onboarding vertical slice
- Authenticated account → organisation → producer site → evidence → verifier decision.
- Product family → exact SKU → compliance/specification → rights-cleared media → seller listing.
- Role/RLS negative tests and audit evidence.

### Phase 4 — First real order vertical slice
- Authorised price and stock → customer serviceability → cart → test checkout/COD pilot → order → seller acceptance → picking/packing → delivery partner → proof of delivery → invoice → settlement/refund/return test.
- The selected pilot location must have real seller, inventory and delivery capacity. Do not claim statewide fulfilment.

### Phase 5 — Franchise and local network
- Territory/application workflows, partner capabilities, assignments, performance and settlement.
- Run one controlled territory before opening further territories.

### Phase 6 — AI and communication automation
- Begin with low-risk search, form assistance, catalogue QA, translation and notification workflows.
- Add forecasting, fraud/exception signals and route suggestions only after genuine event data.
- Verify WhatsApp/SMS/voice provider contracts, consent and cost.

### Phase 7 — Hardening and human usability tests
- Real Chromium/WebKit mobile and desktop E2E.
- Accessibility and low-bandwidth tests.
- Security, RLS, API, payment webhook and file access tests.
- Load, monitoring, backup/restore and end-to-end money/stock/order reconciliation.
- Test with consenting real people in a controlled staging environment; record observed issues and fixes.

### Phase 8 — Owner-directed deployment and controlled launch
- Owner chooses production hosting/domain/provider after test evidence and cost/security review.
- Activate only sellers, SKUs and areas that pass all release gates.
- Roll out district by district as actual supply, local support and delivery capacity are established.

## 17. Proposed revenue and growth metrics

Measure from real, reconciled events only:
- Active verified sellers and producers, by division and district.
- Consented/verified origin claims and approved orderable SKUs.
- Unique active buyers and repeat buyers.
- Search-to-view, view-to-cart and checkout conversion.
- Orders, fulfilled orders, cancellation, returns and refunds.
- Gross merchandise value (GMV) separately from GramSetu net revenue.
- Net contribution per fulfilled order after payment, fulfilment, refunds, customer support and promotions.
- Seller settlement timeliness and partner SLA.
- Serviceable pincode coverage and delivery success.
- Product evidence completeness, food/craft compliance expiry and complaint resolution.
- AI automation success rate, human override rate, false-positive rate and per-task cost.
- Infrastructure and AI cost per active seller/order.

Do not set launch claims or growth targets from synthetic records. Distinguish seed counts, candidate leads, verified accounts, active sellers, listed SKUs, orderable SKUs and real transactions.

## 18. What exists now vs what remains to be built

### Verified completed artifacts as at 11 December 2026
- Original project constitution and separate image-pipeline continuity exist in the canonical repository.
- Recovered v0.4 consumer prototype and self-contained v1.70 reference were inspected from project assets; they are browser-local references, not production commerce.
- v0.5 source dataset was extracted into a separate catalogue asset: 1,197 unique records, 16 category definitions and 55 district-directory entries. All are seller-unverified and quote-pending seed/reference records.
- A separate gramsetu/marketplace/ discovery storefront exists on gramsetu-marketplace-foundation; it loads the v0.5 seed and supports search, category/district filtering, pagination and source/evidence detail.
- Mock-DOM interaction tests and source/static checks passed for that discovery slice. Real-browser E2E was not run.
- Isolated Neon commerce development schema exists on branch br-fancy-credit-bitdm3xt: 49 tables, all 49 RLS-enabled, 43 SELECT-only policies, 95 indexes, one public catalogue view and zero public catalogue rows at the last recorded audit.
- Neon Auth email verification is configured on the development branch.
- Separate image stream remains on repository main; its 1,203-image-master-ID domain is distinct from the 1,197 commerce seed. The 1,000-hosted-preview goal is not the same as rights-cleared production media.
- Two-stream governance has been recorded in the project continuity/status files.

### Not yet implemented / not yet certified
- Three-division consumer taxonomy and navigation in the actual storefront (this document now specifies it; code migration remains).
- Real seller/producer/SHG/FPO/artisan registration and verification API.
- Consented candidate-business claim workflow and approved Day-Zero public seed publication.
- Formal source registry and provenance/licensing metadata pipeline.
- Explicit product-division, local-speciality and craft-origin classification in the canonical commerce schema.
- Category-specific product compliance, food/FSSAI workflow and legal sign-off.
- Production-ready image rights approval and exact-SKU media integration.
- Seller-controlled prices, real stock, inventory lot operations and serviceability.
- Secure cart, checkout, payment gateway, COD, orders, shipping, returns, refunds, invoices and settlements.
- Local delivery, courier, collection, partner and franchise operations.
- Email/SMS/WhatsApp/voice integrations.
- Production AI adapters and bounded automation.
- Real-browser E2E, accessibility, security/penetration, load, backup/restore and real-human pilot certification.
- Production hosting/domain, paid provider choices and commercial rates. The owner will decide deployment destination and later provide franchise/commission/fee terms.

**Release state:** product architecture defined; implementation is partial; no real customer order or payment should be accepted from the current prototype.

## 19. Owner decisions deliberately deferred

The owner has explicitly reserved these commercial choices for a later addendum:
- Marketplace commission and seller fee.
- Seller subscription and service tiers.
- Franchise/application/territory fees, deposits, renewal and exclusivity.
- Franchise/partner revenue sharing and operating commissions.
- Delivery/handling/packaging charges.
- Introductory free period, coupon and promotion budgets.
- Final payment gateway, communications, courier and production hosting providers.

Implement these as versioned configuration, not hard-coded values. Until supplied and approved, display no invented price or commercial promise.

## 20. Versioning, decisions and no-drift protocol

- This document is the detailed product architecture and scope baseline, Version 1.0.0.
- PROJECT-MASTER-CONTINUITY.md remains the project-level delivery constitution and must link to this document.
- PROJECT-MASTER-STATUS.json is the machine-readable current state; it must distinguish DONE, IN_PROGRESS, BLOCKED and NOT_STARTED with evidence/commit/test.
- marketplace/PRODUCT-DATA-MODEL.md holds the detailed entity/state model and must remain consistent with the three product divisions and one canonical SKU principle.
- CONTINUITY.md, status.json, NEXT-EXECUTION-1000-IMAGE-PLAN.md and image manifests remain authoritative for the separate image stream.
- One central delivery owner coordinates work. The image stream must not edit marketplace backend/app files; marketplace stream must not replace the image dashboard or dispatch image workflows.
- Data-acquisition research may supply candidate source manifests to the marketplace intake lane; it must not publish candidate people/businesses as active sellers without consent and verification.
- No concurrent writes to the same file. Before every change verify branch SHA and exact file SHA; after every change verify commit and test.
- Record every important change in a dated decision log. New scope amendments require a version bump and must state what they supersede.
- Never treat source candidates, AI-generated information, preview media, test accounts, simulated orders or unpublished franchise concepts as production facts.
- Every execution response must state exact completed checkpoint, tests actually run, known blockers and one next action.
- No background completion is assumed. Work is complete only when the artifact or external result has been observed and verified.

## 21. Immediate next execution backlog

1. Add the three-division taxonomy and canonical classification to PRODUCT-DATA-MODEL.md; prepare a forward-only database migration after schema review.
2. Define category/subcategory dictionary, locality-scope dictionary and product eligibility matrix.
3. Build the source registry and Day-Zero candidate intake pipeline with licences/terms, evidence and consent state.
4. Update marketplace UI navigation to the three divisions and implement correct reference-only versus orderable states.
5. Build individual/organisation onboarding and the first verifier workflow.
6. Build exact SKU/listing, product compliance, origin/speciality and media approval workflow.
7. Implement one complete customer order and partner fulfilment vertical slice in sandbox.
8. Run real-browser and behavioural security tests; resolve deployment preview rate limit through a verified alternate preview path if necessary.
9. Add notification and communication adapters only after consent, templates, provider terms and costs are defined.
10. Complete image-pipeline V2.6 exact-main preflight independently; merge approved image assets only through the documented crosswalk and rights gate.

**Next exact engineering action:** update the commerce data model with the three product divisions, their evidence rules and the canonical shared SKU/discovery-channel relationship, then design migration 0005 without touching the image stream's production database or HTML.

---

## 22. Official source and regulatory reference registry (checked 11 December 2026)

These are starting sources for evidence intake and compliance review. The live official source and current rules must be rechecked before ingestion or launch.

1. Invest Madhya Pradesh — Export Promotion / ODOP: https://invest.mp.gov.in/export-promotion/
2. Madhya Pradesh district ODOP example/reference (Dhar / Bagh Print): https://dhar.nic.in/en/odop/
3. IP India — Registered GI and authorised-user register: https://www.ipindia.gov.in/geographical-indications-track-application-list-of-registered-geographical-indications-and-authorised-users-part-a-register-list-of-registered-gi-of-india
4. Development Commissioner (Handlooms): https://handlooms.nic.in/
5. Ministry of Food Processing Industries — PMFME: https://www.mofpi.gov.in/schemes/pmfme
6. SFAC — FPO Scheme resources and state-wise FPO lists: https://sfacindia.com/fpos.aspx
7. MSME CHAMPIONS — PM Vishwakarma scheme information: https://www.ideas.msme.gov.in/Ministry-of-MSME/skills,loan,credit_guarantee,PM-atmnirbhar-Economic-Package,eligibility_criteria,guidelines_Schemes/query_questions_FAQs.htm
8. FSSAI Order dated 18 March 2026 on e-commerce FBOs in ONDC model: https://www.fssai.gov.in/upload/advisories/2026/03/69baca7e9787aCompliance%20Obligation%20ONDC%20Model.pdf
9. PIB — DPDP Rules, 2025 notification background: https://www.pib.gov.in/PressReleasePage.aspx?PRID=2190655&lang=1&reg=3
10. PIB — Consumer Protection (E-Commerce) Amendment Rules, 2026 announcement; commencement stated as 1 January 2027: https://www.pib.gov.in/PressReleseDetailm.aspx?PRID=2308759&lang=2&reg=48
11. Gazette of India — Consumer Protection (E-Commerce) Amendment Rules, 2026, G.S.R. 789(E), dated 9 September 2026: https://egazette.gov.in/WriteReadData/2026/276125.pdf

Scheme availability, eligibility, benefit amounts and applicable legal requirements can change. GramSetu must store source/last-checked/version data and link applicants to the official implementing authority. This registry is not an eligibility guarantee.
