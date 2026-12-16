# GramSetu — Frontend-First Completion Charter v1.0

**Decision date:** 15 December 2026  
**Decision owner:** Project owner  
**Execution lead:** ChatGPT project execution lead  
**Repository:** `manish91082-coder/manish91082-coder.github.io`  
**Branch:** `gramsetu-frontend-first-completion-v1`  
**Base main SHA:** `e04faa194e832dd8efb25155d065c9b2758fd199`  
**Application path:** `gramsetu/marketplace/`  
**Published preview:** https://manish91082-coder.github.io/gramsetu/marketplace/  
**Status:** ACTIVE FIRST DELIVERY GOAL — FRONTEND ONLY  
**Production readiness:** `false`

## Current implementation checkpoint — 16 December 2026

The current frontend release is merged to `main` at `2d5dbd50797a4137d782c0c2cc7df3db0086e83f`. PR #38 adds consent-aware public Producer/Seller directory/detail surfaces with honest unpublished states and isolated role-demo reset/replay. PR #39 extends the deployed-origin smoke suite to cover those new paths.

**Exact release evidence:**
- PR #38: [49696151953](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49696151953), 174 Chromium Desktop/Mobile + 6 WebKit Desktop/Mobile passed.
- PR #39: [49701606379](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49701606379), 174 Chromium Desktop/Mobile + 6 WebKit Desktop/Mobile passed.
- Pages deployment for main SHA `2d5dbd5…`: [49702756976](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702756976), SUCCESS.
- Live Pages QA: [49702760152](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702760152), 28/28 Desktop/Mobile checks passed.
- Full main-source QA for the same SHA: [49702760183](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702760183), 174 Chromium Desktop/Mobile + 6 WebKit passed; artifact [16956186816](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702760183/artifacts/16956186816).

The remaining owner-controlled gate is FE-G13: physical Android/iOS, actual TalkBack/VoiceOver or equivalent screen-reader use, and owner-led human task/usability walkthroughs. The executable checklist is [OWNER-ACCEPTANCE-CHECKLIST-v1.0.md](./OWNER-ACCEPTANCE-CHECKLIST-v1.0.md). Automated tests do not replace this physical acceptance. Public Producer/Seller directories remain honestly empty until real consented, verified and human-approved profile records exist. All preview state remains local/session-only; `production_ready=false`.

---


## 1. Owner directive and execution-order correction

The owner has made the delivery order explicit:

> First complete the entire GramSetu frontend. It must be integrated end-to-end, prefilled with all safe/default information available from the project data, and usable by real people in real conditions. Only after this frontend-first milestone is accepted should the project proceed to the remaining implementation stages defined by the master project goal and scope. The execution lead is responsible for analysis, planning, correcting the approach, and driving completion without repeatedly asking the owner to redesign the plan.

This directive **supersedes any earlier suggestion to lock a procurement operating model or begin backend/database implementation before frontend completion**.

The first milestone is not a homepage redesign and is not satisfied by a visually polished static landing page. The target is a coherent, complete, task-oriented frontend across all GramSetu user groups and operating surfaces.

## 2. First-step goal

### Goal FE-FIRST-01 — Complete the human-usable GramSetu frontend

Deliver one consistent, responsive, Hindi-first and English-capable marketplace application in which a real human can understand the platform, navigate the correct workspace, explore available reference data, complete every safe preview workflow, see the resulting state in the relevant connected screens, understand what is verified versus pending, and recover from errors without confusion.

The frontend must be designed for actual operating conditions: mobile-first use, smaller screens, touch interaction, variable network quality, ordinary Android devices, desktop work, keyboard navigation, assistive technology, clear Hindi/Devanagari rendering, and users with different levels of digital literacy.

All screens, controls, forms, dashboards, data displays, dialogs, navigation paths and cross-role hand-offs must be complete and internally coherent. A control must either perform its advertised frontend action or be explicitly disabled with the reason and the exact dependency that is still unavailable.

**Frontend-connected** means that navigation, shared entities, filters, previews, state changes, timelines, task progression and dashboards behave consistently inside the application. It does not mean that a static browser page is allowed to pretend it has a production database, live payment gateway or real delivery network.

The frontend may use safe reference data and clearly labelled synthetic demonstration fixtures to prove full user journeys. It must never misrepresent demo data as live transactions or verified businesses.

## 3. Strict phase boundary

During this first milestone:

- Implement and complete the frontend, interaction model, shared client-side state, reference-data presentation, preview workflows, error/empty/loading states, responsive behavior, accessibility and automated frontend tests.
- Define stable, versioned API-facing contracts where needed to prevent frontend rework, but do not start the backend implementation.
- Do not apply Neon migrations, modify database schemas or policies, create production database writes, connect authentication, enable real registration submissions, collect real KYC, enable checkout, accept payments, create real orders, book couriers or send production notifications.
- Do not alter the existing image-operations dashboard at `gramsetu/index.html`, the V7 image discovery/dispatcher/workers/manifests, the Neon image-pipeline orchestration, or unrelated workstreams.
- Do not use TinyFish.
- Keep all production transaction controls disabled until the later backend, security, compliance, finance and operational gates have passed.

Backend, identity, payment, email delivery, courier, inventory persistence and production automation are deliberately sequenced after frontend acceptance. Their future integration points may be visible and documented; their real execution must not be simulated as successful.

## 4. Canonical product experience to complete

The application has six connected workspaces. Preserve the existing product information architecture, routes and useful functionality. Complete, consolidate and improve it rather than rebuilding parallel copies.

### 4.1 Public customer marketplace

A customer must be able to:

1. Understand GramSetu and its three discovery divisions:
   - Village-Origin Products.
   - Madhya Pradesh Local Special Foods.
   - Madhya Pradesh Arts, Crafts and Handloom.
2. Search by product, category, producer reference, district and locality where source data supports it.
3. Browse categories, filters, sort/order options and paginated results without losing the selected search/filter context.
4. Open a complete product detail page with product identity, category, product form/variant fields where known, source/evidence, location scope, seller/origin verification states, image provenance, compliance fields and honest unavailable states.
5. Save/remove a wishlist item and add/remove/update a cart item in the frontend preview.
6. Enter or select a delivery locality, understand that a district directory entry is not proof of delivery serviceability, and see a truthful serviceability-pending state where no verified service-area data exists.
7. Walk through address, delivery, order-review and order-confirmation previews without submitting a real order or collecting production personal data.
8. Explore an illustrative order timeline, cancellation/return/refund request and help/support journey, with an unmistakable DEMO/PREVIEW label.
9. Understand customer support, policies, consent, privacy and grievance routes.

### 4.2 Producer workspace

A producer must be able to explore a complete frontend journey for:

- Producer profile and producer type (farmer, FPO, SHG, village food maker, artisan, weaver, home enterprise or other eligible producer).
- State, district, block, tehsil/sub-district and village/site selection using the versioned MP administrative reference data.
- Producer activity, site, capacity and origin-claim draft.
- Evidence/document checklist with clear private-document and verification warnings.
- Product proposal, SKU/product-form information, variants, pack/specification fields and image-evidence selection.
- Draft, preview, submitted-for-review (simulation only), changes-requested, approved and rejected state examples.
- Product, listing, inventory, order and settlement readiness views.
- A visible explanation of what the producer can and cannot publish before human verification.

### 4.3 Seller / product-owner workspace

A seller must be able to explore:

- Seller/business profile and relationship to producer/manufacturer where relevant.
- Service-area and fulfilment preferences.
- Product/SKU draft creation and editing with category-specific specifications.
- Media upload/selection preview, exact-SKU match and rights/provenance checklist.
- Seller-authorised price fields clearly marked as draft/quote-pending until a genuine authorised price exists.
- Stock/inventory movement preview with lot/batch and stock-state concepts.
- Listing lifecycle and moderation feedback.
- Order acceptance, pick/pack, handover and exception walkthroughs.
- Invoice, settlement and reconciliation views that never fabricate payable amounts.

### 4.4 Local partner / delivery workspace

A local partner must be able to explore:

- Individual/business capability profile and contact preferences without sending data to a server.
- Proposed district/block/tehsil/village coverage and service capabilities.
- Collection, pickup, fulfilment, local delivery and reverse-logistics roles.
- Availability/capacity preview.
- Assigned-task demonstration, accept/reject, pickup, handover, delivered/failed and exception states.
- Proof-of-pickup/proof-of-delivery checklist previews.
- Customer communication, issue escalation and settlement explanations.
- A clear distinction between a proposed coverage area and an approved, serviceable territory.

### 4.5 Franchise / territorial partner workspace

A franchise applicant must be able to explore:

- The six service-based territorial levels already defined in the master constitution: state, division/region, district, tehsil/block, village/ward/local store and delivery/collection/fulfilment associate.
- A hierarchy-aware territory selector with cascading administrative references.
- Requested territory, service model, local facilities, staffing, capacity and operational responsibility.
- Territory overlap/conflict indicators as provisional reference checks, never as a live allocation decision.
- Application checklist, review stages, training, agreement and activation gates.
- Territory performance and service-readiness examples, labelled as demonstration data.
- Commercial-term placeholders that state `Pending approved terms`; no invented fee, royalty, commission, ROI, earnings, exclusivity or return promise.

The six levels are operational service responsibilities, not a recruitment or downline commission structure.

### 4.6 Operations / Admin workspace

Operations must have task-oriented frontend surfaces for the complete operating model, including:

- Master Directory for Madhya Pradesh administrative data.
- Producer and seller application review.
- Identity/origin/evidence review states and human-decision checklists.
- Product/SKU/catalogue review and taxonomy.
- Product media/image QA with exact-SKU, category-reference, generated illustration, manual-review, decode and rights states.
- Listing publication readiness.
- Inventory and stock visibility.
- Procurement / sourcing / inbound / receiving / inspection / supplier-invoice / payment-readiness screens as scoped frontend workflows, without locking an unapproved procurement operating model or implementing backend procurement.
- Order/sub-order, pick-pack, dispatch, delivery, cancellation, return and refund exception surfaces.
- Local partner capacity and territory review.
- Franchise application and agreement-gate review.
- Customer support, complaints and grievance queues.
- Finance readiness, payment reconciliation and settlement views, clearly marked not connected.
- Notification/template/outbox preview and delivery-state explanations; no real email/SMS/WhatsApp send.
- User/role/permission views, audit/event timeline previews, risk flags, system settings and operational reports.

Every module must expose a usable list/search/filter/detail/action pattern where appropriate. Empty queues must explain that no live records are connected, rather than inventing pending cases.

## 5. Reference data and safe defaults

### 5.1 Data classes

Every displayed record must belong to one visibly distinguishable class:

1. **MASTER_REFERENCE** — authoritative reference snapshots such as the Madhya Pradesh LGD administrative hierarchy. Display source/date/version and do not infer a user's actual residence, business location, origin or eligibility from a default.
2. **CATALOGUE_REFERENCE** — discovery leads, product concepts, historical records or regional references. These are not automatically verified listings, current sellers or orderable stock.
3. **DEMO_FIXTURE** — synthetic records used only to demonstrate a workflow. Show a persistent DEMO label and make reset/replay possible.
4. **LIVE_VERIFIED** — reserved for a future authenticated backend response with source, timestamp, verification state and permissions. No existing static browser record may be silently promoted into this class.

### 5.2 Prefill policy

Use the best existing project data wherever it is safe and meaningful:

- Madhya Pradesh administrative snapshot: 55 districts, 313 development blocks and 445 sub-districts/tehsils, with their exact source identifiers and provenance.
- The existing 16-category catalogue taxonomy and three discovery divisions.
- Existing catalogue identifiers, titles, descriptions, categories, source links, source names, image evidence and locality-scope states where present.
- Existing product-to-division, product-to-category and product-to-location relationships only when explicitly present in source data.
- MP and Ujjain may be used as a convenient initial selector context already adopted by the project, but must not be treated as the user's personal address, producer site, seller location, serviceability or approved franchise territory.
- Forms may prefill non-personal project context such as a selected catalogue product ID/name when explicitly opened from that product. Ownership, applicant identity, declaration, bank, tax, contact and legal fields must remain user-entered.

Do not invent or prefill actual seller names, producer identities, origin approvals, licences, stock, order volumes, customer data, ratings, reviews, prices, discounts, delivery promises, territory allocations, application decisions, payouts or earnings.

When a data element is unavailable, use a clear state such as `Not provided`, `Awaiting verification`, `Quote pending`, `No live data connected`, `Not serviceable yet` or `Feature not connected`. Do not put invented values into blank spaces merely to make a dashboard look populated.

### 5.3 Catalogue truth

The current audited catalogue has 1,197 source records, with one service-only record excluded from product discovery and 1,196 public product references. Records must retain their classification, source and reconciliation state. Concepts, regional references, historical product masters, media candidates and sellable seller-owned SKUs are different entities and must never be conflated.

## 6. Image and visual-evidence acceptance

Correct product imagery is a core product requirement, not decoration.

### 6.1 Image selection rules

- Prefer an approved, rights-cleared, seller-authenticated exact-SKU photograph that matches the product identity, physical form, material/ingredients, pack/variant and relevant presentation.
- An exact-SKU candidate that has not cleared rights and seller/source approval is still a preview. Display its correct review label.
- A category or division reference image may be used only as a clearly labelled discovery/category reference. It must not be presented as a photograph of another SKU.
- A generated illustration may clarify a category or unavailable-image state; label it as an illustration/reference, never a real product photo.
- A manually reviewed visual candidate remains preview-only until its source, product match, rights and human approval gates are complete.
- Do not use unrelated stock imagery, another SKU's photo, logos/packaging where the project image policy forbids them, fabricated product shots or visually deceptive substitutions.
- Preserve original source, creator, source URL, licence/rights state, product-match state, review state, decode status and image transformation history.
- If no safe candidate exists, render a well-designed SKU/category placeholder with a clear `SKU PHOTO PENDING` state. Preserve layout dimensions and accessible text.
- Decode-test every active image in target browsers. A successful HTTP response alone is not proof that an image can render.

### 6.2 Current image boundary

As of the audited main image index for this checkpoint, the 1,196 public product references resolve to a mixture of exact-SKU QA previews, manual-review previews, category-reference candidates and generated illustrations. The latest exact counts must always be read from the current main-branch manifest rather than copied from an older report. Rights-cleared, seller-photo-verified and production-eligible counts are currently zero.

The first frontend milestone must make all image states understandable and visually coherent. It does not waive the separate image pipeline's source, licensing, seller-photo or human-approval requirements.

## 7. Shared interaction and state model

The six workspaces must behave as one product, not six disconnected mockups.

- Establish one shared frontend route/navigation model and consistent page shell, breadcrumbs, contextual actions and back-navigation behavior.
- Establish canonical frontend entity identifiers for catalogue record, product/SKU draft, producer, seller, territory, partner, task, cart line, order preview, support case and notification preview.
- Shared filters and selected entity context must survive expected route transitions.
- A product reference opened from consumer discovery must carry its non-personal product context into producer/seller draft routes without inventing ownership or filling declarations.
- A proposed territory opened from Franchise must retain the selected administrative path in its preview and appear consistently in the relevant application summary.
- Preview task/order state changes must appear in their related dashboard, detail page and timeline during the same demo session.
- Provide clear reset/replay controls for synthetic demonstration journeys. Reset must not erase user-authored draft text without warning.
- Use accessible validation, inline field errors, confirmation for destructive preview actions, success/failure messages, empty states, loading states and recoverable errors.
- No browser-only interaction may claim a server save, application submission, email delivery, payment, courier booking, actual stock movement or final approval.

Use browser memory/session state only for non-sensitive preview state. Do not store identity documents, passwords, authentication tokens, bank information, payment details, sensitive personal information or real KYC evidence in localStorage, IndexedDB, URLs or public static files.

## 8. Human-conditions design requirements

- Hindi-first labels and instructions with an English language option; preserve correct Devanagari shaping and typography.
- Mobile-first screens, including 360px and 390px widths; desktop coverage at 1366px, 1920px and wide layouts.
- Keep the existing compact information-density contract unless usability testing demonstrates a better alternative: prominent search, early product discovery, clear category navigation, no repeated large imagery, readable product cards and no unnecessary vertical stacking.
- Secondary text should remain legible (target minimum 13px except carefully justified compact metadata); headings, body text, labels, values and warnings must have a clear hierarchy.
- Touch targets should be comfortably usable; keyboard focus must remain visible and logical.
- No horizontal overflow, clipped Hindi text, inaccessible dialogs, hidden focus, color-only status communication or hover-only actions.
- Respect reduced-motion preferences and avoid interactions that require precise gestures.
- Handle slow/interrupted network access gracefully; distinguish cached reference data from fresh data and show stale/offline states clearly.
- Avoid layout shift while images load; keep stable aspect ratios and useful alt text.
- Show progress for long forms and multi-step flows, save/review/exit affordances where safe, and clear recovery paths.
- Every critical action must be understandable to a first-time user without project-internal knowledge.

## 9. Required connected frontend journeys

At minimum, automated tests must traverse the following complete frontend-only journeys:

1. Customer: home → division → category/search → results/filter/pagination → product detail → wishlist/cart → locality/serviceability preview → checkout review → demo order timeline → cancellation/return/support preview.
2. Producer: producer entry → administrative location selection → activity/site/origin draft → evidence checklist → product proposal → review summary → demo review state → related profile/dashboard update.
3. Seller: seller entry → profile/service area → product/SKU draft → specifications/media evidence → price/stock placeholders → listing review → order/fulfilment preview → settlement-readiness screen.
4. Partner: partner entry → capability/coverage → availability → task acceptance → pickup/handover/delivery or exception → proof checklist → task timeline and settlement preview.
5. Franchise: territory selection → capacity/service model → conflict/readiness explanation → application checklist → review status → agreement/activation gate.
6. Operations: queue/master directory → record search/detail → human-decision preview → audit timeline → related role dashboard state refresh.
7. Cross-role hand-off: selected customer product reference → producer/seller product context; demo order → seller fulfilment task → partner delivery task → customer tracking; simulated issue → customer support/operations queue.
8. Recovery: invalid input → validation; empty search/queue → useful explanation; offline or stale reference data → explicit warning; back/refresh → no accidental loss of non-sensitive demo state.

A journey passes only when the state and entity context remain consistent across all connected screens, not merely when a route loads.

## 10. Definition of done (frontend acceptance gates)

The frontend milestone is accepted only when all gates below are evidenced:

| Gate | Required evidence |
|---|---|
| FE-G01 Scope and continuity | Charter, route map, current branch/commit, source inventory and gap register are aligned. |
| FE-G02 Six workspaces | Customer, Producer, Seller, Partner/Delivery, Franchise and Operations/Admin routes are complete and connected. |
| FE-G03 Screen inventory | Every existing role tab/module is audited; no dead-end, placeholder-only or misleading action remains. |
| FE-G04 Default/reference data | Safe source-backed data is prefilled; every record has an intelligible provenance/state class. |
| FE-G05 Human workflows | All required journeys in Section 9 pass from start to completion/reset in Desktop and Mobile Chromium. |
| FE-G06 Forms and validation | All five existing registration journeys and all major role forms have complete field help, validation, summaries and explicit preview-only submission boundary. |
| FE-G07 Product imagery | Every image has correct relation, dimensions, alt text and provenance state; exact-SKU, category, illustration and pending states cannot be confused. |
| FE-G08 Responsive UX | No horizontal overflow; target viewport geometry and Hindi readability pass; no clipped/overlapping controls. |
| FE-G09 Accessibility | Automated Axe checks pass on all routes; keyboard/focus, contrast, reduced-motion, screen reader and touch-target checks are documented. |
| FE-G10 Reliability | No uncaught JS errors; broken navigation and decode failures are fixed or explicitly quarantined; offline/stale states are usable. |
| FE-G11 Honest transaction boundary | No preview can be mistaken for a real submission, approval, price, stock, payment, order, dispatch, email or settlement. |
| FE-G12 Browser/deployment acceptance | Exact-head source QA, Pages deployment for the exact merge SHA and independent live Desktop/Mobile QA pass. |
| FE-G13 Human acceptance | Owner-led device checks cover Android/iOS and Safari/WebKit plus real task walkthroughs; findings are recorded and closed or explicitly accepted. |
| FE-G14 Continuity | Master continuity, project status, gap register, QA report and resume hand-off identify the same exact accepted SHA and next action. |

Passing automated Chromium tests does not replace physical-device, Safari/WebKit or human workflow acceptance. Frontend acceptance does not mean production commerce is enabled. `production_ready=false` remains in force until all later production gates pass.

## 11. Delivery plan and execution sequence

The execution lead must work from the exact current GitHub source, preserve accepted work and use small, auditable feature branches/PRs.

| Step | Work package | Expected output |
|---|---|---|
| FE-00 | Scope lock and repo reconciliation | This charter, exact main SHA, current open PR/workflow review, updated canonical status and a single ordered frontend backlog. |
| FE-01 | Frontend source/route/state audit | Route and component inventory; every existing tab/action mapped to a user task, shared entity and test. |
| FE-02 | Image resolution and visual system | Reconcile current image manifests, fix the open visual regression, ensure correct SKU/reference/pending presentation and service-worker freshness. |
| FE-03 | Shared application shell and navigation | Consistent workspace switching, route state, search, notifications, language, help and responsive shell. |
| FE-04 | Customer experience completion | Search/discovery, product detail, saved items, cart, locality, checkout walkthrough, order tracking and support preview. |
| FE-05 | Producer and seller completion | Full role dashboards, product drafts, evidence, listings, price/stock placeholders and review/fulfilment previews. |
| FE-06 | Partner and franchise completion | Territory, capacity, service tasks, delivery/exception, franchise application and agreement gates. |
| FE-07 | Operations/Admin completion | All operations modules, review inboxes, detail/action patterns, audit preview, procurement/fulfilment/finance readiness and notification previews. |
| FE-08 | Shared demo data and cross-role state | One coherent seeded demo scenario, provenance labels, replay/reset and consistent cross-role state updates. |
| FE-09 | Accessibility/performance/resilience | Physical-conditions UX, image decode, slow/offline handling, keyboard, screen reader and device compatibility evidence. |
| FE-10 | Exhaustive test and acceptance | Exact-head source/live QA, route/action inventory, all connected journeys, owner walkthrough and final frontend sign-off. |

Do not redo the homepage, compact layout or completed features without a proven defect. The existing main branch already contains a large responsive marketplace release; the task is to finish and integrate the remaining functionality and correctness gaps.

## 12. Existing baseline and known blockers to reconcile

The last published frontend baseline recorded six workspaces and 46 workspace tabs, five multi-step registration journeys, the MP administrative master with 55 districts / 313 blocks / 445 sub-districts, 1,197 catalogue records and a 1,196-record public product discovery scope. The published UX v3 release recorded 128/128 main-source Desktop/Mobile Chromium checks and successful live Pages QA; its separate status record also showed all 19 Axe routes per viewport with zero automated violations.

Known incomplete/approval-gated areas include:

- Role dashboards and Operations interactions are still session-only previews, not server-persisted work.
- Public producer/seller profiles require consent, verification and access control.
- No authenticated registration API, live database writes, payment, live order, dispatch, courier, production notification or production AI provider is connected.
- Existing role-level synthetic stock/order/finance states must remain clearly labelled demo fixtures.
- Physical Android/iOS, Safari/WebKit, screen reader, keyboard/focus, reduced-motion, Hindi readability and touch-target human acceptance remains outstanding.
- Existing image assets are not production-cleared; exact-SKU matches and reference imagery must retain their individual labels.
- Open PR #17 proposes visually distinct generated artwork for records without exact SKU photos. Its latest recorded Desktop/Mobile browser run failed two new assertions because the test's selected browse route did not contain the expected generated-placeholder records. The existing exact-SKU-photo non-reuse checks passed. Correct the test selector/fixture and rerun the exact PR head before merge; do not merge PR #17 while its exact-head test is red.
- Service-worker JSON freshness must be audited against the current code. A `cache: "no-cache"` fetch from page JavaScript does not guarantee fresh JSON if the service worker returns a cache-first response. Ensure mutable manifests revalidate or are versioned and test that a data-only publish is observed.

All blockers must be reconciled against current GitHub main and active PRs. Do not copy counts or status from historical checkpoints without reading the current source manifests.

## 13. Release and governance protocol

- Canonical application remains `gramsetu/marketplace/`; do not overwrite `gramsetu/index.html`.
- Read the current master continuity, project status and frontend gap register before cross-file changes.
- Confirm current main HEAD, feature branch HEAD, open PRs and exact workflow status before each release operation.
- Make no conflicting parallel writes to the same path. Update files sequentially using their latest Git blob SHA.
- Keep every PR scoped. Never merge a failing test or use weaker test thresholds to manufacture a green result.
- Verify the exact SHA at every stage: source test → PR head → merge commit → Pages deployment → live test.
- Update the project status and QA report with run IDs, artifacts, counts and exact SHA only after evidence exists.
- Keep frontend and image-pipeline workstream boundaries intact. Marketplace work may consume reviewed image metadata; it may not silently dispatch image batches or alter the V7 execution pipeline.
- Never describe a planned, queued or demo action as executed, delivered, approved or live.
- The owner should not need to repeat the already documented scope. Ask only for a decision that is genuinely owner-controlled and blocks implementation, such as a commercial rate or legal agreement term. The execution lead decides technical sequencing and UX implementation details.

## 14. Next exact execution point

**Current accepted main SHA:** `2d5dbd50797a4137d782c0c2cc7df3db0086e83f`.  
**Merged product milestones:** FE-06 Operations/Admin (PR #33), FE-07 route/control (PR #34), FE-08 offline/recovery/WebKit (PR #35 and PR #36 recovery hotfix), FE-09C public Producer/Seller profile surfaces and scoped demo reset (PR #38), and live Pages smoke expansion (PR #39).

**Automated release evidence:** PR #38 exact-head 174 Chromium + 6 WebKit passed (run 49696151953); PR #39 exact-head 174 Chromium + 6 WebKit passed (run 49701606379); Pages deployment for current main succeeded (run 49702756976); exact deployed Live Pages QA passed 28/28 (run 49702760152). Full exact-main source QA run 49702760183 passed 174 Chromium + 6 WebKit; artifact 16956186816.

**Only remaining frontend acceptance action:** FE-G13 owner-led physical Android/iOS, TalkBack/VoiceOver or equivalent screen-reader, contrast/focus, Hindi/Devanagari readability and real-user task walkthrough. Use `OWNER-ACCEPTANCE-CHECKLIST-v1.0.md`; record findings and owner decision. Public Producer/Seller detail routes must remain unpublished when no consented, verified and approved profile exists. Role-demo reset isolation is covered by E2E tests; legacy synthetic fixtures remain separate from the canonical shared journey by design.

**Completion status:** `completion_accepted=false` until the owner completes/accepts FE-G13 and FE-G14 documentation is aligned to the same exact accepted SHA. `production_ready=false` remains in force. No backend/API/database/auth/KYC/checkout/payment/order/courier/notification work may begin before FE-G01 through FE-G14 and owner acceptance.

---

*The charter remains the acceptance contract; automated green checks do not constitute owner or production sign-off.*
