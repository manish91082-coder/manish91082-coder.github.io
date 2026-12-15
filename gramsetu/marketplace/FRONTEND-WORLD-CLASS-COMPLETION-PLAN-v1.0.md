# GramSetu — World-Class Frontend Completion Plan

**Document ID:** GRAMSETU-FRONTEND-COMPLETION-PLAN  
**Version:** 1.0.0  
**Date:** 12 December 2026  
**Scope:** Marketplace frontend only; public storefront, discovery, five registrations, six role workspaces and Operations/Admin experience  
**Canonical repository:** `manish91082-coder/manish91082-coder.github.io`  
**Application root:** `gramsetu/marketplace/`  
**Current main baseline at audit:** `ddeead66d44a6aa7be2cba81b76f3ff0136bd070`  
**P2-007 feature PR:** [#7](https://github.com/manish91082-coder/manish91082-coder.github.io/pull/7)  
**P2-007 current source QA:** [run 48989515366](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48989515366), exact head `1c1d724c50e27ced261848632cdd963bcd04a3a4`; in progress at document creation.  
**Release class:** complete, clickable frontend simulation with explicit preview boundaries; not live commerce.

---

## 1. Executive decision

GramSetu must be completed as a credible, modern, multi-sided commerce experience, not a rural-themed catalogue page. The authoritative scope remains the owner-approved Product Architecture v1.0 in `gramsetu/GRAMSETU-PRODUCT-ARCHITECTURE-AND-EXECUTION-PLAN-v1.0.md`.

The frontend completion target contains:

1. Three consumer divisions: Village-Origin Products; MP Local Special Foods; MP Arts, Crafts & Handloom.
2. One shared product/SKU, seller, price, inventory, discovery-channel and order model.
3. Search, category filters, district/locality discovery, product detail and transparent evidence.
4. Five complete role-specific registration journeys: Producer, Seller, Local Partner, Delivery Partner and Franchise.
5. Six complete workspaces: Customer, Producer, Seller, Local Partner, Franchise and Operations/Admin.
6. A central Operations experience covering verification, catalogue moderation, media review, orders, fulfilment, finance readiness, partner network, AI assistance, audit and settings.
7. Database-ready form/product contracts and clear API hand-off, without direct browser writes or unsafe unauthenticated DB access.
8. Responsive PWA behaviour, accessibility, low-bandwidth behaviour and verified route/action coverage.

**Frontend definition of done:** every public route and dashboard tab renders a coherent page; every visible control has a real, tested preview action or an honest disabled state; the core user journeys can be explored end-to-end in browser-only simulation; no fabricated price, seller, stock, rating, availability, verification, delivery or income claim appears.

The frontend does **not** become production-ready merely because the demo is clickable. Authentication, RLS-backed APIs, private evidence upload, real approvals, real inventory, payment, order fulfilment and legal sign-off remain separate backend/release gates.

## 2. No-drift product scope

The following rules are fixed:

- Division A requires genuine village activity: grown, made, processed, assembled or packed in an MP village, supported by evidence.
- Division B covers MP locality-specific foods from village, town or city. Rural origin is not compulsory; the speciality/location claim must be evidenced.
- Division C covers MP arts, crafts and handloom from village, town or city. Village origin is not compulsory.
- The same canonical product/SKU can be discoverable through multiple approved channels. Do not duplicate stock, seller listings or order accounting just to appear in more than one division.
- Separate product reference, candidate family, exact SKU, seller listing and orderable listing states.
- Never convert seed references or historical product masters into verified seller listings.
- Do not invent prices, stock, MRP, discounts, ratings, customer reviews, sellers, income, franchise fees, commissions, delivery times or territory exclusivity.
- AI can assist low-risk, reversible work; it cannot approve identity, origin/GI claims, regulated compliance, refunds, payouts or franchise agreements.
- Keep `gramsetu/index.html` and the V7 image-operations stream separate. Do not modify its workflows, manifests, database, batch workers or HTML from marketplace work.
- Do not apply Neon migration 0004 while this phase is frontend-only.

## 3. Verified baseline and evidence

### 3.1 Public app and catalogue

| Area | Verified baseline | What it means |
|---|---|---|
| Marketplace workspace | `gramsetu/marketplace/` | Separate from image-operations dashboard |
| Catalogue | 1,197 unique records | Discovery/reference data, not approved listings |
| Category dictionary | 16 source categories | Existing browse taxonomy |
| MP directory | 55 districts | Exact-name directory and locality labels |
| Division counts | 921 village-origin; 100 local foods; 175 arts/crafts/handloom | Division discovery scope |
| Service-only rows | 1 excluded from tangible-product search | Must remain non-product |
| Seller verification | All seed rows unverified | No live seller claim |
| Price/stock | All seed records quote-pending | No live offer / checkout |

### 3.2 Media state

| Media collection | State | Permitted use |
|---|---|---|
| Legacy hosted preview library | 584 unique old SKU image references; 579 exact catalogue matches; 5 unmatched | Existing visual preview only; unmatched stay separate |
| Separate image QA queue | 28 SKU-matched candidate previews | Operations review only |
| Human-approved rights-cleared images | 0 | None approved for production |
| Seller-photo verified | 0 | Do not describe generic/legacy image as seller's actual SKU photo |
| Production-eligible images | 0 | No consumer commercial publishing claim |

Image discovery and licensing are **not** a prerequisite for completing the frontend interaction, layout, routes, forms or admin demo. Use currently hosted preview images only with clear preview/rights labels. If an exact photo is unavailable, use a neutral, intentional placeholder; never attach a mismatched image to another SKU.

### 3.3 Registration and database state

- Five separate application journeys already exist, each with a five-step wizard.
- Payload schema: `gramsetu-registration/1.1`.
- The schema has 108 declared field paths, 87 unique frontend field keys and 64 role-specific profile properties.
- Each wizard has client validation, conditional requirements, a review summary and masked in-memory preview payload.
- `DRAFT_PREVIEW_ONLY` is intentional; the browser does not POST, write localStorage, store KYC, or upload documents.
- Existing migration files: 0001 Marketplace Core, 0002 listing release gates, 0003 migration ledger.
- Proposed `db/proposed/0004_registration_intake.sql` creates the generic intake/review design but is not applied.
- Current RLS policies are read-focused; no safe public registration insert path is enabled.
- Existing tables have non-trivial constraints: franchise application requires a real `territory_id`; a seller document row requires a real private object key. A checkbox/document checklist must not be written as a real uploaded document.

### 3.4 Current QA state

- Existing main frontend had a 58-route route harness and six role workspaces.
- Existing registration milestone passed 46/46 desktop/mobile browser executions on main.
- P2-006 accepted 29 scenarios per browser project (58 executions), Pages deployment and live Pages QA; its then-current Axe route set had zero violations.
- P2-007 added provenance detail and product-detail Axe routes. One failed run identified a test-selector issue (corrected). A subsequent run identified serious contrast issues on product SKU and locality metadata (corrected in source at SHA `1c1d724c...`). The exact-head run 48989515366 must be inspected before P2-007 is accepted.
- Physical Android/iOS, WebKit/Safari and manual assistive-technology review are not yet certified.

Full milestone evidence remains in `QA-REPORT.md`, `CONTINUE-PROMPT.md` and the P2-specific QA reports.

## 4. Current frontend gap register

### P0 — must close before calling the frontend complete

| Gap | Current observation | Required completion |
|---|---|---|
| Premium visual language | Approved blue/green/ivory/saffron tokens exist, but 10–12px metadata, mixed card density and a generated hill/emoji hero make parts of the UI feel like a concept demo | Consistent typography scale, whitespace, grid, professional photo treatment, state styling and responsive hierarchy |
| Public journey continuity | Routes exist; several CTAs merely navigate into another generic demo form | End-to-end clickable discovery → product detail → producer/seller application context → review preview |
| Product detail completeness | P2-007 adds source/image provenance; live seller, SKU, compliance, price, inventory and serviceability remain unknown | Clear product identity, division, locality scope, evidence, media rights, seller verification, orderability and disabled action explanations |
| Registration UX context | Five forms and schema mapping exist; product CTA does not consistently carry source SKU/product context into the wizard | Preserve only non-personal product reference context through URL state and show it in the form review |
| Dashboard authenticity | 46 role tabs are declared; several show static counters, generic placeholders or training checklists | Each tab becomes a useful, populated demo scenario with explicit synthetic/sample labels and meaningful in-memory actions |
| Operations/Admin | Verification, orders, logistics, finance, partners, audit and AI pages are primarily static panels | Review queues, search/filter, record detail, simulated decisions, state history, operational hand-offs and safe empty/error states |
| Click coverage | Existing tests check route render, tabs and selected interactions, not every visible action | Audit all buttons/links/form submissions; remove inert controls or provide tested preview actions |
| Accessibility | Automated scans need broad route coverage; current P2-007 contrast finding must be confirmed resolved | 15+ route Axe scan, zero critical/serious violations, documented remaining issues, keyboard/focus and touch-target checks |

### P1 — should be completed in the same frontend programme

- Responsive navigation that remains usable on small phones and desktop.
- Better product browse controls: query, division, category, exact district, locality scope, clear filters, result count, pagination and zero-results recovery.
- Public producer/artisan/seller profile preview with consent and verification states; no unverified identity or contact details.
- Consistent loading, empty, error, pending, disabled and confirmation states.
- Registration evidence checklist separated from actual document upload.
- Mock training and role dashboards must visibly state that data/actions are simulated, not real operational records.
- Catalogue/Operations tables need filter, sort, detail and pagination patterns, not just a ten-row sample.
- A complete frontend hand-off document for the product, SKU, discovery, listing, price, inventory, serviceability and order entities.

### P2 — deferred by design, not frontend blockers

- Rights-cleared exact product photography and the remaining image catalogue.
- Physical device lab and WebKit/Safari after the primary Chromium acceptance.
- Production APIs, account identity, RBAC/RLS, private upload, payment, courier, messaging and AI providers.
- Legal, tax, FSSAI, consumer protection, franchise and production security sign-off.

## 5. World-class visual direction

Retain the owner-approved palette; improve discipline rather than invent a competing brand:

| Token | HEX | Primary use |
|---|---|---|
| Constitution Blue | `#173F6B` | Header, trust, page titles |
| Forest Green | `#176B45` | Primary action and maker/origin identity |
| Leaf Green | `#55A66B` | Secondary positive accent only |
| Saffron | `#E99A32` | Restrained highlight |
| Ivory | `#FFFDF7` | Main canvas |
| Soft Neutral | `#F3F6F4` | Panels and cards |
| Charcoal | `#1C2B31` | Body and high-contrast metadata |
| Muted Grey | `#65747B` | Secondary text only when contrast passes |
| Food Accent | `#B85B35` | Small division cue |
| Craft Accent | `#7656A5` | Small division cue |

### Typography and interaction rules

- Target body text 15–16px desktop and 15–16px mobile; labels and helper text should normally remain at least 13px.
- Product title, SKU, locality, verification status, price/quote status and actions must have clear separate hierarchy.
- Use fewer emoji as primary iconography. Use the approved GramSetu mark, clean line icons and real product imagery where permitted.
- Use controlled radius, restrained shadows, consistent spacing, editorial composition and precise crop ratios.
- Search should be prominent and persistent. Main division navigation should never be hidden behind decorative sections.
- Keep Hindi first, with concise English technical terms where familiar.
- High-emphasis actions use one primary colour per view; status colours must not be confused with marketing accents.
- Show media source/rights state adjacent to each preview-only image.
- Respect reduced motion, visible focus, keyboard navigation, large touch targets and low-bandwidth phones.

### Homepage target structure

1. Utility strip: service area selection clearly labelled as preference, help/contact and language.
2. Compact professional masthead with searchable input and account/workspace entry.
3. Three clear division entry cards, each with an exact explanation and honest reference count.
4. A restrained editorial hero/photo grid from exact-SKU preview assets; no illustrated hill/product emoji scene as the principal hero.
5. Product discovery rail with real catalogue filter entry points and “reference only” notice.
6. District/locality discovery and maker onboarding panels.
7. Trust explanation: reference vs candidate vs verified producer vs orderable listing.
8. Footer with policies, grievance, about, support, partner and registration routes.

Images that are rights-pending remain preview-only and must not be presented as seller photos or commercial assets.

## 6. Execution sequence and exit gates

### F0 — Reconcile P2-007 and finish product provenance (in progress)

- Resolve the exact-head contrast/accessibility QA.
- Retain source name, URL, evidence note, institution status, image license/creator/source page and claim fields.
- Ensure source omissions are disclosed, not interpreted as negative trust judgements.
- Keep service-only MP-0030 out of product detail and shopping results.

**Exit:** exact-head desktop/mobile E2E passes; 15-route Axe reports reviewed; no critical/serious violations; Pages deployment and live Pages browser QA succeed after merge.

### F1 — Professional design system and storefront refresh

- Make the header/search/navigation enterprise-grade and consistent across route families.
- Replace the generated hill/emoji-led home art with an editorial three-division photo grid using only exact existing preview matches.
- Introduce a coherent spacing/type scale, responsive page container, product-card system, trust/status chips and better empty/error/loading states.
- Fix small typography, muted contrast and mobile card density.
- Audit category cards, product cards, division cards, district cards and detail page across 1365px, 1024px, 390px and 360px viewports.

**Exit:** screenshots reviewed for home, each division, search results, product detail, join hub and mobile menu; no horizontal overflow; typography and contrast rules pass.

### F2 — Complete the public marketplace journey

- Search and filter by division/category/district/locality; preserve filters and pagination.
- Add locality/district discovery with exact match vs cluster/region/multi-location/pending states.
- Complete product detail information architecture and navigation to the relevant producer/seller application.
- Add public producer/artisan/seller profile preview routes using consented, verified-only fields; no invented public profile data.
- Add “interested/save” browser-session preview state with a clear non-persistent demo label.
- Keep cart/checkout visibly disabled until there is a genuine approved listing, authorised price, inventory and serviceability.

**Exit:** public link graph is complete; no dead buttons; query and filters survive route changes; product context is visible in application entry.

### F3 — Complete the five registration experiences

- Preserve producer, seller, partner, delivery and franchise as separate journeys.
- Add helpful role descriptions, field hints, conditional requirements, step completion, validation summaries and a final review.
- Carry selected product/reference SKU context into producer/seller forms as a read-only, non-personal source reference.
- Add exact database mapping labels for every payload section and show what happens after secure submission in the future.
- Keep document checklists distinct from upload. Do not collect actual KYC, bank, phone or home-address data in this preview.
- Keep application preview in-memory only; no HTTP submit, localStorage, DB writes or analytics.

**Exit:** all five schemas validated, all conditional rules and step validation tested, every field group mapped, no sensitive data persists.

### F4 — Complete all six role workspaces

| Workspace | Required frontend simulation |
|---|---|
| Customer | Profile/preferences, saved items, service-area preview, order lifecycle explainer, help/grievance form preview |
| Producer | Profile/application, site/activity/origin claims, product draft, evidence readiness, product status, order/settlement explainers |
| Seller | Store profile, product/SKU draft, listing lifecycle, price/stock preview, service area, sample orders/returns/billing explanations |
| Local partner / delivery | Facility, service coverage, vehicle/capacity checklist, task queue, delivery handover/exception states, settlement explainers and training |
| Franchise | Territory hierarchy, requested scope, service model/capacity, application progress, operating checklist, legal/economic gates and training |
| Operations/Admin | Applicant queue, organisation and site review, origin/compliance review, catalogue family/SKU moderation, media rights review, listing gates, order exceptions, logistics/capacity, partner network, finance readiness, AI suggestions, audit log and settings |

Operations priority:
1. Verification inbox: applicant → organisation/site → evidence → reviewer checklist → needs-information/reject/approved-in-principle simulation; no seller activation.
2. Catalogue review: searchable full source records, division/category/locality filters, record detail, provenance and “hold / request evidence” preview actions; never approve a seed record to sell.
3. Media QA: keep both 584 legacy preview and 28 image candidates distinct, with rights and product-match gate.
4. Orders/logistics: synthetic, unmistakably labelled scenario cards for workflow walkthrough; no real money or courier claims.
5. Finance: no invented amount or tariff; show ledger/reconciliation structure with values absent until real backend data/approved commercial terms exist.
6. Partner/franchise: proposed territory, capabilities and non-overlap rules; no fee, ROI or exclusive territory promise.
7. Audit: every simulated action creates a session-only sample audit row with actor/target/time/action label and a reset action.
8. AI: mock recommendations as suggestions with evidence/source placeholder and human decision; no autonomous approval.

**Exit:** every tab is populated, meaningful, accessible and clickable; demo state is in-memory only; explicit synthetic labels are shown; no backend request or fabricated real record occurs.

### F5 — Product and database hand-off

- Keep one canonical family → SKU → seller listing hierarchy and multiple discovery channels.
- Complete `PRODUCT-DATA-MODEL.md` with field definitions, state machines, evidence, media, inventory and serviceability relationships.
- Maintain five registration payload mappings to applicant/organisation/site/profile/evidence/consent.
- Reconcile proposed 0004 and migrations 0001–0003 before backend work. Do not apply migrations in frontend phase.
- Provide API contract placeholders and route-to-domain mappings; no secrets or privileged database keys in static JS.

**Exit:** a backend engineer can implement the API and secure DB connection from the documented, versioned contracts without inferring UI semantics.

### F6 — Acceptance and publish

- Unit/static checks: JS syntax, data/schema validation, CSS checks and asset integrity.
- Browser acceptance: all public routes, all 46 role tabs, every registration step, all visible controls, filtering, pagination, modals, search and in-memory flows.
- Axe: home, division, search, product details (all provenance variants), join, all five forms, six workspaces and admin module variants.
- Browser projects: Desktop Chromium and mobile Chromium emulation; physical Android/iOS and WebKit/Safari separately recorded.
- Live-site workflow: verify exact successful GitHub Pages deployment SHA, public asset HTTP 200 and full live browser run.
- Attach route/action report, screenshots, Axe JSON and failed traces. Do not call any milestone complete without exact-head evidence.

**Exit:** exact source SHA, exact Pages deployment SHA, live browser artifact, zero critical/serious Axe violations, owner-facing gap report and updated continuity.

## 7. Zero-cost tools and testing model

- GitHub branch/PR/code review: existing repository connection.
- Browser tests and screenshots: GitHub Actions public-repository standard hosted runner with Playwright and axe-core.
- Hosting: existing GitHub Pages.
- Static data/contract validation: Node.js scripts in the repository.
- No TinyFish, paid browser agent, paid runner, unapproved metered service or new hosting subscription.
- Browser testing is not replaced by a source-code inspection. Published-site evidence must come from the live Pages workflow after a successful deployment for the exact SHA.

## 8. Backend boundary after frontend completion

Only after the owner accepts the frontend and its contracts should the backend phase start:

1. Reconcile migration source and Neon dev migration ledger.
2. Apply the reviewed registration-intake migration to the isolated development branch only.
3. Authenticated user identity and server-derived organisation/membership creation.
4. Server-side JSON Schema validation, rate limits, duplicate detection and idempotency.
5. Applicant-owned SELECT/INSERT RLS, reviewer-only event stream and narrow transition/withdrawal RPCs.
6. Private evidence storage, signed upload/download, MIME/size/malware/retention controls.
7. Product catalogue, seller approval, origin claims, media rights, seller-authorised pricing and stock APIs.
8. Orders, serviceability, payment sandbox, webhooks, refunds, shipment, audit and reconciliation.
9. Cross-tenant negative RLS tests, API security, load, backup/restore and end-to-end transaction tests.

Never connect the current static frontend directly to a privileged database URL. Live payment, regulated food-commerce, KYC, courier and communication providers may introduce unavoidable commercial costs; do not promise a permanently zero-cost production marketplace.

## 9. No-drift protocol

- Product Architecture v1.0 remains authoritative for product scope.
- Project Master Continuity remains authoritative for workstream boundaries and release gates.
- `PROJECT-MASTER-STATUS.json` must contain evidence-backed DONE / IN_PROGRESS / BLOCKED / NOT_STARTED states.
- `CONTINUE-PROMPT.md` must name the latest exact branch head, latest exact QA run, remaining blockers and next action.
- The marketplace must not edit `gramsetu/index.html`, image pipeline jobs/manifests, V7 database or batch workers.
- The image stream may supply a rights-reviewed crosswalk later; it does not block F1–F6 frontend work.


## 10. Verified implementation checkpoint — 13 December 2026

The F1 marketplace frontend and role-workspace/Ops implementation is delivered on branch `gramsetu-world-class-frontend-f1-ops-v1b` in draft PR [#9](https://github.com/manish91082-coder/manish91082-coder.github.io/pull/9).

Latest tested application head: `9e9974c89ab205ebf888b44c8553d0b525da6ecc`. Source QA [run 49103449490](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49103449490) passed **92/92** Desktop + Mobile Chromium executions (46 Playwright scenarios). Evidence artifact [16672076295](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49103449490/artifacts/16672076295) was inspected: Axe Desktop 17 routes / 0 violations; Mobile 17 routes / 0 violations.

The accepted frontend includes:
- All three divisions, 1,197 catalogue reference records, 55-district discovery, filters/pagination and product-source transparency.
- Five separate five-step registration journeys, schema `gramsetu-registration/1.1`.
- Producer/Seller product-detail CTAs carry the selected `product_id`; the registration wizard displays a read-only `REFERENCE ONLY` panel and does not auto-fill applicant ownership or declaration fields.
- Six workspaces and 46 tabs, with session-only Customer, Producer, Seller, Partner and Franchise workflows.
- Twelve Ops/Admin tabs with session-only verification, catalogue moderation, order/logistics scenarios, finance/partner readiness, AI human-disposition, audit and reset controls.
- Core role actions and exception paths are browser-tested. No real backend state is created.

Recent acceptance sequence:
- run 49101370130 — 90/90; Axe 15+15, zero.
- run 49101969427 — 90/90; product-context handoff added and accepted.
- run 49102977642 — 92/92; Ops/admin action hardening accepted.
- run 49103449490 — 92/92; Axe expanded to 17 routes per viewport, zero violations.

Current PR branch work is not yet released to main. Required next release gates: documentation-inclusive exact-head QA, PR review/merge, exact-SHA GitHub Pages deployment, distinct live Pages asset/browser QA, then main continuity/status sync. Physical Android/iOS, WebKit/Safari and manual screen-reader/owner acceptance remain separate.

**Production readiness remains false.** Registration remains preview-only; no authentication, applicant POST, private upload, seller/origin approval, live price/stock/serviceability, checkout, payment, order, courier, payout or production AI provider is enabled. Rights-cleared, seller-photo verified and production-eligible image counts remain zero. Image-pipeline/V7 paths and migration 0004 remain untouched.

## 11. Main release and live-site acceptance — 13 December 2026

Merged PR: https://github.com/manish91082-coder/manish91082-coder.github.io/pull/9
Main merge SHA: 7da83efd0471475074e4451a0374ac9b8d872d29

- Pages deployment run 49104654110 succeeded for the exact merge SHA.
- Main source Browser QA run 49104655683 passed 92/92 Desktop + Mobile Chromium executions; artifact 16672560898.
- Live Pages Browser QA run 49104655719 passed 92/92 Desktop + Mobile executions after exact-deployment-SHA verification and public asset smoke; artifact 16672017727.
- Both source and live Axe reports: Desktop 17 routes / 0 violations; Mobile 17 routes / 0 violations.

F1–F6 browser-only frontend simulation is now merged and deployed. Remaining manual release work is owner UX acceptance, physical Android/iOS, WebKit/Safari, screen-reader/keyboard/reduced-motion and touch-target review. Backend authentication, secure applicant intake, RLS/RBAC, private document storage, human approval, real offers/inventory/serviceability, checkout/payment and fulfilment remain a separate phase. production_ready=false.

## 12. MP administrative master data and role-dashboard defaults — 13 December 2026

Accepted feature branch `gramsetu-mp-master-data-compact-dashboard-v1`, exact tested SHA `e1209fb8fba980297c1b8f59eeabccf8efd38f83`; Playwright run [49125151666](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49125151666), 106/106 Desktop + Mobile executions passed.

The versioned MP LGD reference asset covers 55 districts, 313 development blocks and 445 sub-districts/tehsils (state code 23, snapshot 07Dec2026, extracted 13Dec2026). It feeds the searchable Ops/Admin master directory, Franchise territory views, Producer/Seller/Partner/Customer locality controls, and all five registration journeys. Ujjain and Madhya Pradesh are interface defaults; dependent block/tehsil options are populated, not preselected as facts about an applicant.

All 55 districts were browser-tested against exact child records in Owner/Admin and Franchise. Desktop and Mobile Axe audits each cover 19 routes with zero violations. Compact card density, master-data readability and mobile toast/nav clearance are included in the test suite.

**Deployment state:** source-branch acceptance only. Merge, exact-SHA Pages deployment and live public-site QA remain release gates. The dataset is not a live territory/serviceability API; dashboards remain session-only preview, and production readiness remains false.


## MP LGD administrative master and compact dashboard release — 13 December 2026

PR #10 merged to main as `1dfc82031e7ea0f4858e00f09c220df2efc1b5a1`. Pages deployment 49129511615 succeeded on the exact merge SHA. Source Browser QA 49129512941 and live Pages Browser QA 49129512862 each passed 106/106 Desktop + Mobile Chromium executions. Both source and live Axe reports cover 19 routes per viewport with zero violations; artifacts 16683035900 and 16682682612 were downloaded and inspected.

The MP master provides 55 districts, 313 development blocks and 445 sub-districts/tehsils; it is integrated into Owner/Admin, Franchise, Producer, Seller/Product Owner, Partner/Delivery, Customer and all five registrations. Ujjain and Madhya Pradesh are initial defaults; child selectors populate from district without auto-assuming an applicant location. The compactness pass constrains dashboard card padding/heading size, preserves minimum directory text size, checks mobile overflow and positions feedback clear of mobile navigation.

Remaining manual acceptance: owner UX, physical Android/iOS, WebKit/Safari, screen-reader, keyboard/focus, reduced-motion and touch-target review. Backend authentication, persistence, verified origin/seller, territory allocation, real serviceability and commerce remain separate approval gates. `production_ready=false`.


## 13. Image coverage and high-density storefront release — 14 December 2026

PR #11 merged to main at `36218cdd2bf87068f0d0e3a1d2b81f826e887d24` and the exact-SHA GitHub Pages deployment succeeded (run 49245405262). The exact main-source browser run 49245407594 and live Pages browser run 49245407674 both passed **114/114** Desktop + Mobile Chromium executions (57 scenarios per environment).

Delivered:
- Complete public SKU visual-candidate coverage: 1,196 public products; 149 exact-SKU preview candidates and 1,047 labelled category/division references; zero missing candidates.
- Responsive density: 6/8/9 desktop columns at 1366/1920/2560px; two product columns at 390/360px; three compact discovery images in one mobile hero row; visible mobile search; no horizontal overflow.
- Offline reliability: 149/149 distinct image assets precached and fetchable offline; catalogue remains network-first with cache refresh and offline fallback.
- Source and live Axe audits: 19 Desktop routes and 19 Mobile routes each, zero violations.

Image rights remain unapproved: rights-cleared = 0, seller-photo-verified = 0 and production-eligible = 0. The 1,047 category-reference images are not exact product photographs. All visuals remain previews.

**Frontend publication gate:** source QA, deployment and live Pages QA are complete for PR #11.  
**Remaining gates:** P2-004 owner-led manual UX/accessibility and physical Android/iOS + WebKit/Safari acceptance; separate secure backend/RBAC/RLS and commerce work; separate V7 image-pipeline exact-SHA preflight. Do not enable real listings, seller approval, stock, checkout, payment or fulfilment. `production_ready=false`.


## 14. Final-v2 compact marketplace and image-integrity release — 14 December 2026

PR #14 completed the owner-requested whole-marketplace space-efficiency architecture; PR #15 quarantined remaining browser-undecodable image originals and repaired display fallbacks. Main SHA: `b46ea5c551e20f3f8f86062573dc4233ffdbcc35`. Pages deployment 49354413731 succeeded. Main-source QA 49354418360 passed 124/124; live Pages QA 49354418428 passed 124/124. Axe audits cover 19 Desktop and 19 Mobile routes in each environment, zero violations.

Delivered: a single three-division editorial photo stage; no repeated large images in text-first division cards; compact trust/navigation; categories and six source-backed product examples earlier; readable Hindi; 6/8/9 Desktop grid columns, 2 Mobile columns, visible search and no horizontal overflow. Geometry limits are header <=115px, hero <=275px, photo stage <=245px, trust strip <=76px and division cards <=160px at 1366×768.

Final public image inventory: 1,196 products = 104 exact-SKU QA previews + 3 manual relevance previews + 1,081 category references + 8 generated illustrations; zero missing candidates. Active catalogue image paths 108; 45 undecodable originals quarantined; legacy 584 rows / 539 display paths / 44 category fallbacks / 1 generated; QA 28 rows / 17 paths / 12 fallbacks; V2.6 gallery 12 candidates; union 543. Rights-cleared, seller-photo-verified and production-eligible remain zero.

**Automated publication gates are complete.** Next work: owner-led P2-004 physical Android/iOS, Safari/WebKit and manual screen-reader/keyboard/focus/contrast/reduced-motion/touch-target acceptance. Backend/auth/security/commerce are separate approval phases. Keep `production_ready=false`.


## Authoritative frontend checkpoint — 15 December 2026 (PR #23 + PR #24)

This section supersedes older execution notes that predate the shared journey and customer Cart Preview merges.

- **Canonical repository:** `manish91082-coder/manish91082-coder.github.io`; application `gramsetu/marketplace/`.
- **Current main SHA:** `c2072f79626242a0964fec35c44621b341982f60`.
- **PR #23 shared journey:** merged at `4a1c847e78442e919b63e104dc3b604bfffbb858`; exact-head run [49519518946](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49519518946) passed 136/136 Desktop + Mobile Chromium tests; artifact [16867303620](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49519518946/artifacts/16867303620).
- **PR #24 Customer Cart Preview:** [merged PR](https://github.com/manish91082-coder/manish91082-coder.github.io/pull/24), branch head `b43962e49c7549a351ca38e416284f5f47a96679`, merge SHA `c2072f79626242a0964fec35c44621b341982f60`. Exact-head run [49525193777](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49525193777) passed 138/138; artifact [16871980193](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49525193777/artifacts/16871980193).
- **Merge-SHA Pages deployment:** [run 49526329518](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49526329518) SUCCESS on exact SHA `c2072f79626242a0964fec35c44621b341982f60`.
- **Exact-main source QA:** [run 49526332487](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49526332487), in progress when this checkpoint was recorded.
- **Exact-deployed-live Pages QA:** [run 49526332646](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49526332646), exact deployment and public asset smoke-check passed; Desktop + Mobile browser suite was in progress when this checkpoint was recorded.
- **Current frontend surface:** 6 workspaces / 47 tabs (Customer 6, Producer 7, Seller 8, Partner 8, Franchise 6, Operations/Admin 12); 17 public/dynamic route families; 5 five-step registration journeys; MP administrative master 55 districts / 313 blocks / 445 sub-districts.
- **Cart boundary:** catalogue reference IDs + requested quantities + district/block/sub-district preference only, in browser `sessionStorage`; separate from wishlist; no authorised offer/price/live stock/serviceability, no reservation, no actual order or payment. Review is explicitly `DEMO ORDER PREVIEW · NOT SUBMITTED`.
- **Next execution:** connect cart references into the PR23 shared session-only journey; implement Customer event timeline/tracking/cancel/return/support; then complete Producer/Seller and Partner/Franchise/Operations workflows and all-controls matrix.
- **Never enable:** backend/API/DB writes, authentication, real registration/KYC intake, live price/stock/serviceability, checkout/payment, actual order, payout/refund, courier, notification or production AI in this frontend phase. Keep `production_ready=false`.


## Frontend continuation checkpoint — 15 December 2026

Main is now `2442febc23d3faffbe119134ab8e2f9a9b3cc92f` after PR #32. Exact main source QA run 49570945076 passed 150/150 Desktop + Mobile tests (artifact 16896600117); Pages deployment run 49570939644 succeeded; exact deployed Live Pages run 49570945079 passed 18/18 critical-path tests (artifact 16896012333).

FE-04 Producer/Seller is merged in PR #30. FE-05 Partner/Delivery + Franchise is merged in PR #32. FE-06 Operations/Admin shared journey is the active feature-branch increment: schema 1.4, shared review ID DEMO-OPS-REVIEW-001, evidence request / human hold / reviewed-not-approved actions, audit timeline, explicit Operations gate, and stale review invalidation after Producer edits. It remains branch-only pending exact-head QA, PR merge and deployment verification.

FE-06 does not complete the full frontend. FE-07 route/control certification (17 routes, 47 tabs, five registration journeys), FE-08 accessibility/real-world conditions and FE-09 owner acceptance remain open. No backend or real transaction work is authorised; `production_ready=false`.
