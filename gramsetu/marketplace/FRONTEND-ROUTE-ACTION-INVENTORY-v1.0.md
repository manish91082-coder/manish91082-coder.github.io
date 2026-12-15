# GramSetu Frontend Route, Workspace and Control Inventory v1.0

**Audit date:** 15 December 2026  
**Audited application-code baseline:** `0e781b7f3e3ae1fe980d95586e44637143090d92` (the subsequent PR #19 changed only `sw.js`, browser tests and the QA workflow; `app.js` and `experience.js` were unchanged).  
**Current main after PR #19:** `c71ad0254b046865a89aa829fc7aebe2ef5e1c78`.  
**Canonical app:** `gramsetu/marketplace/`  
**First delivery goal:** `FE-FIRST-01` in [Frontend-First Completion Charter](./FRONTEND-FIRST-COMPLETION-CHARTER-v1.0.md)  
**State:** SOURCE INVENTORY COMPLETE; HUMAN TASK / CONTROL ACCEPTANCE IN PROGRESS  
**This is not a production-readiness certification.**

---

## 1. Executive finding

The current application is a substantial working UI preview. Source inspection confirms **6 role workspaces and exactly 46 registered workspace tabs**, with 17 public/dynamic route families, 5 multi-step registration types, an MP administrative master and a catalogue/image reference layer.

The primary gap is not a lack of screens. It is the absence of one connected, task-complete user journey across those screens:

1. The role workspaces store their synthetic records in a role-level `state.roleDemo` object.
2. Operations uses a separate `state.opsDemo` object.
3. These stores have separate demo entities and action histories; a customer/producer/seller/partner action is not automatically the same business event that Operations sees.
4. The public product detail explicitly keeps cart/payment disabled until verified seller, exact item, origin, compliance, price, stock and delivery evidence exist. The current customer workspace has a wishlist, but no implemented cart-to-checkout-preview journey is established in the audited source.
5. `app.js` defines a `workspaceContent()` renderer, while `experience.js` defines `rolePage()` and `renderWorkspace()`; the latter appends a second workspace layer and hides the existing rendered content. This dual rendering ownership must be rationalised without breaking accepted route coverage.
6. The existing form, order, stock, task, territory and Operations actions are explicitly session/demo-only. They must never be presented as a server save or an actual transaction.
7. Catalogue media is not equivalent to production-ready product photography. Image provenance, rights and product-match states must remain visible.

**Execution implication:** preserve the useful current UI and compact visual work. Complete the missing journey/state contracts and retire duplicate rendering only after exact parity tests exist. Do not redesign working pages without a demonstrated defect.

## 2. Audited route architecture

### 2.1 Public and dynamic routes

| Route family | Current purpose | Frontend completion requirement |
|---|---|---|
| `#/` | Marketplace home, discovery divisions, primary navigation | Complete discovery entry, responsive merchandising and clear provenance/availability state. |
| `#/browse/:division` | Product discovery for Village-Origin, Local Food, Arts/Crafts/Handloom | Search, category/district filters, sort, pagination, empty/error/stale states and correct media per SKU. |
| `#/search?q=...` | Global search | Consistent query semantics, Hindi/English spelling support, filters and no-result recovery. |
| `#/districts` | Madhya Pradesh district directory | Source/date, administrative hierarchy and accessible search. |
| `#/district?name=...` | District landing/reference page | Source-backed locality and products only; never infer seller or delivery serviceability. |
| `#/product/:id` | Product reference detail and provenance | SKU/form detail, source/evidence and image labels; producer/seller hand-off; safe cart/checkout preview. |
| `#/producers` | Producer information and joining call-to-action | Distinguish a directory/reference from a verified active producer. |
| `#/verification` | Consumer-facing verification explanation | Clear process, evidence types, decision ownership and pending states. |
| `#/franchise` | Six-tier territorial operating model | Clear service responsibilities, application path and no invented commercial offer. |
| `#/join` | Role entry into onboarding | Route users to the correct producer, seller, franchise, partner or delivery flow. |
| `#/workspaces` | Role/workspace selection | Explain role purpose and preview/login boundary. |
| `#/workspace/:role/:tab` | 46 role tabs | Full role-specific task completion and shared cross-role entity state. |
| `#/apply/:type` | Registration wizard | Five supported application types, field validation, safe drafts, review summary and explicit no-server-submit state. |
| `#/ai` | Hindi search/navigation voice preview | Helpful fallbacks; do not imply production AI is connected. |
| `#/help` | Help and FAQ | Contextual support and useful resolution paths from every core flow. |
| `#/about` | Platform purpose | Correct three-division scope and producer-first model. |
| `#/policies` | Trust, consent and privacy explanation | Accurate data-handling boundary and future privacy/grievance links. |

Routes containing `:division`, `:id` or `:role/:tab` are parameterised. Their actual values must be tested from the canonical data rather than assumed from a single URL.

### 2.2 Workspace tab inventory — exactly 46 tabs

Current route names and labels are read from the canonical `ROLES` map in `app.js`. The “current interaction” column describes the source implementation, not a production transaction.

| # | Role | Tab / route suffix | Current UI behaviour | Required first-phase completion |
|---:|---|---|---|---|
| 1 | Customer | `overview` | Discovery links, area preference and saved/support counters | Shared profile preview, recommendations from valid reference data and links into one cart/order journey. |
| 2 | Customer | `orders` | Empty live-order state and explanatory lifecycle | End-to-end demo order preview and a coherent tracking, cancellation/return and help timeline. |
| 3 | Customer | `wishlist` | Session-only save/remove of catalogue references | Keep wishlist separate from cart; preserve selected product context, compare and recover after navigation. |
| 4 | Customer | `addresses` | District/block/tehsil preference selector; no actual address collection | Safe locality selection, explicit serviceability result states and no false delivery promise. |
| 5 | Customer | `support` | Session-only support-preview record | Contextual issue categories, linked demo order/product, SLA/explanation and Operations hand-off. |
| 6 | Producer | `overview` | Profile, checklist, product-draft and location summaries | Shared producer profile, onboarding progress, task feed and cross-role product state. |
| 7 | Producer | `profile` | Producer profile / registration preview | Full producer identity/activity/site draft, consent, evidence checklist and review summary. |
| 8 | Producer | `application` | Multi-step producer registration wizard | Complete draft/review/validation/return path; explicit non-submission until secure API exists. |
| 9 | Producer | `products` | Product draft preview and catalogue reference comparison | Product family → exact SKU/form → specification → media evidence → seller/ownership relation. |
| 10 | Producer | `orders` | Empty real-order feed and attribution explanation | Shared order attribution view after the demo seller order advances; no fabricated producer payee. |
| 11 | Producer | `settlements` | Readiness checklist, no amounts or payment records | Explain attribution, invoice, deductions, reconciliation and approval without invented amounts. |
| 12 | Producer | `verification` | Identity, organisation, site, activity, compliance and consent checklist | Evidence matrix, request-more-information state, reviewer rationale and audit preview. |
| 13 | Seller | `overview` | Listing/inventory/order counters and release checklist | Shared seller workspace dashboard tied to product drafts, listing gates and fulfilment scenario. |
| 14 | Seller | `application` | Multi-step seller registration wizard | Seller authority, business/site, consent and evidence validation with review summary. |
| 15 | Seller | `products` | Listing draft/review gate cards | Manage seller-owned product listings, media, approval states and exact SKU relationship. |
| 16 | Seller | `add-product` | Local product draft form | Guided SKU/specification/variant/media flow, validation and recoverable draft review. |
| 17 | Seller | `inventory` | Synthetic stock row with local quantity +/- controls | Lot/batch, location, expiry, reserved/available/blocked states, movement reason and audit preview; synthetic quantities always labelled. |
| 18 | Seller | `orders` | Synthetic order scenario with next-stage/exception actions | Seller acceptance, pick/pack, handover and exceptions linked to one shared order-preview ID. |
| 19 | Seller | `service-area` | Area preference/serviceability explanation | Proposed service area vs verified coverage, capability/capacity and no false serviceability. |
| 20 | Seller | `billing` | Invoice/payment/refund/settlement readiness with no live figures | Invoice snapshot and finance workflow preview; no fabricated rates, payable values or tax treatment. |
| 21 | Partner | `overview` | Service task, coverage and training summaries | Shared assignments and capacity view across logistics/Operations. |
| 22 | Partner | `application` | Partner registration wizard | Capability, operating site, service model, consent and evidence readiness. |
| 23 | Partner | `delivery-application` | Delivery-partner registration wizard | Delivery-specific role, vehicle/capacity and compliance checklist; no personal documents in static demo. |
| 24 | Partner | `tasks` | Session task progression and exception controls | Accept/decline, assign, pickup, in-progress, handover, failed and complete preview linked to order. |
| 25 | Partner | `coverage` | District/block/tehsil coverage preference and capability | Proposed vs approved service territory, operational capacity and conflict/pending explanation. |
| 26 | Partner | `deliveries` | Delivery/handover proof checklist preview | Pickup/hand-over events, proof checklist, exception and customer tracking linked to the same demo order. |
| 27 | Partner | `settlement` | No payment data; service-payment readiness | Explain job completion, partner share/contract, invoice and reconciliation without invented money. |
| 28 | Partner | `training` | Training checklist toggles | Structured role-specific modules, progress, knowledge checks and safety reminders; preview only. |
| 29 | Franchise | `overview` | Territory/application/operation metrics with no live allocation | Territory proposal summary, coverage readiness and linked application/task state. |
| 30 | Franchise | `territories` | Six service-level territory cards | Cascading state/division/district/block/village selection, hierarchy, overlap warnings and approval gate. |
| 31 | Franchise | `application` | Multi-step franchise application wizard | Applicant, service model, site, team/capacity, requested territory, checklist and review timeline. |
| 32 | Franchise | `operations` | Operating-model preview | Local collection, storage, fulfilment, delivery, support and SLA task view. |
| 33 | Franchise | `billing` | Commercial terms not set; no live amount | Explicit pending terms, cost/revenue model placeholders and finance/legal review states; no fee/ROI promises. |
| 34 | Franchise | `training` | Training preview | Operating standard, territory responsibilities, customer protection and escalation modules. |
| 35 | Operations | `overview` | Control-room metrics, sample queues and release guardrails | One queue dashboard backed by shared demo entities, filters, ownership and event activity. |
| 36 | Operations | `verification` | Synthetic producer/seller/delivery applicant review cards | Review individual evidence dimensions, request information, hold and record reviewer rationale. |
| 37 | Operations | `catalogue` | 24-record page, search/division filter, evidence-request/hold preview | Complete SKU/source reconciliation, moderation, duplicate/merge and listing-readiness review. |
| 38 | Operations | `legacy-images` | 584 legacy hosted preview gallery with search/filter/load-more | Preserve review-only boundary; show provenance/QA/licence/match and never publish a preview by gallery selection. |
| 39 | Operations | `orders` | Three synthetic order scenarios, stage and exception actions | Same shared demo order as seller, partner and customer; show sub-orders and all timeline events. |
| 40 | Operations | `logistics` | Synthetic tasks, assignment/handover/exception | Territory, capacity, task queue, route placeholder, proof and failed-delivery handling. |
| 41 | Operations | `finance` | No live balances; checklist and session-only review mark | Reconciliation/settlement readiness, exceptions, immutable financial-event preview and approval boundary. |
| 42 | Operations | `partners` | Synthetic partner capability/evidence review and six-tier model | Linked partner/franchise application, area proposal, capacity and human decision. |
| 43 | Operations | `ai` | AI assistance capability plan and synthetic suggestions | Evidence-linked suggestion queue, confidence/limitations, human disposition and audit trail. |
| 44 | Operations | `audit` | Session-only event view/clear in demo state | Shared event timeline with actor/role/entity/action/time and append-only semantics in future backend. |
| 45 | Operations | `media-review` | 28 existing QA previews + 12 V2.6 candidates, filters and image details | One accurate review model across source, exact-SKU match, product form, decode, rights, seller photo and human decision. |
| 46 | Operations | `system` | MP administrative reference master, regional theme and settings | Version/source/refresh visibility, data integrity, role/configuration preview and no live permission change. |

## 3. Source-backed data already available to prefill

| Data class | Current source evidence | How the frontend must use it |
|---|---|---|
| MP administrative reference | `mp-administrative-master-v1.json`: 55 districts, 313 blocks, 445 sub-districts; source snapshot 07 Dec 2026 | Cascade district → block → sub-district using exact codes; expose source version/date. Do not infer actual address, village origin, serviceability or approval. |
| Marketplace catalogue | `catalogue-v0.5.json`: 1,197 records, 16 categories; one service-only record excluded from consumer product references | Show as catalogue/search references, not as verified sellers, active listings or orderable stock. |
| Consumer product discovery | Current public scope 1,196 product references over the three divisions | Keep the three divisions and source taxonomy. Show unknown product form/producer/locality as pending, not invented. |
| Image evidence | `catalogue-image-index-v1.json`: 1,196 records, 102 unique indexed image paths | Bind media to the exact record ID; label exact-SKU QA, manual review, category reference, generated illustration or pending. |
| Registration contract | `registration-payload.schema.json`: `gramsetu-registration/1.1`; five application types PRODUCER, SELLER, PARTNER, DELIVERY, FRANCHISE | Prefill only source-backed non-personal context. Applicant identity, consent and sensitive evidence are user-entered only in a later secure intake. |

### 3.1 Exact image-state baseline from the audited main index

- 98 public products with exact-SKU QA-pass preview.
- 3 public products with manual visual-review preview.
- 1,077 public products using category-reference imagery.
- 18 public products using generated category illustrations.
- 0 rights-cleared.
- 0 seller-photo-verified.
- 0 production-eligible.

The categories sum to the 1,196 public product references. A category reference or generated illustration must never appear as an exact product photograph. The last three zero values are the production safety gate, not an inconvenience to be visually hidden.

## 4. Current interaction architecture and verified limitations

### 4.1 Rendering ownership duplication

- `app.js` defines route dispatch, `workspaceContent()`, workspace tabs, public discovery pages and its own baseline workspace view.
- `experience.js` defines `rolePage()`, `renderWorkspace()`, registration rendering and delegated `data-gs-action` handlers.
- `renderWorkspace()` appends `#gs-workspace-experience` and hides prior `.workspace-content` children other than the header/banner region.
- This indicates two rendering owners for one workspace route. The first phase must converge to one canonical workspace renderer after route parity and full tab tests pass. Do not delete legacy code until the single renderer passes all route, data and action tests.

### 4.2 State separation

- Role previews are initialised under `state.roleDemo` for Customer, Producer, Seller, Partner and Franchise.
- Operations preview queues are initialised separately under `state.opsDemo`.
- Each has its own demo event list and separate sample entities. Existing role action handlers mutate role-local objects; Operations handlers mutate Operations-local objects.
- The first-phase target is one versioned, non-sensitive demo scenario with canonical entity IDs and a shared event stream, reflected in the relevant role pages. Reset/replay must be explicit and demo-labelled.
- Never place private identity, KYC, bank, payment or other sensitive information in this browser state.

### 4.3 Cart and checkout journey

The current product detail source explicitly says cart/payment are not available until seller, exact item, origin, compliance, price, stock and delivery are confirmed. The audited role tabs include wishlist but no cart tab; the current order tab is an empty real-order state and lifecycle explanation.

This is the correct production safety boundary, but it leaves the frontend-first preview journey incomplete. Add a separate demo cart and checkout walkthrough with:
- item-reference vs actual active offer distinction;
- seller/price/stock/serviceability-pending gates;
- quantity and line-summary behavior without claiming inventory reservation;
- address/locality preview without collecting sensitive personal data;
- final review labelled `DEMO ORDER PREVIEW — NOT SUBMITTED`;
- order timeline and return/refund/support demonstration;
- reset/replay and clear demo labels.

Do not enable payment or create a real order in this frontend-only phase.

### 4.4 Form and action truth

- Five registration types exist and are driven by a versioned schema and wizard.
- Generic forms display local preview results and state that data was not submitted to a server.
- Role actions such as wishlist, stock +/- examples, seller order-stage, partner task, territory, training and Operations review mutate browser-session demo state.
- Every primary/secondary action needs a route × control × expected-result entry. Controls with no actual implementation must be disabled with the dependency named; no silent no-op or success-like toast is acceptable.

## 5. Known P0 frontend completion work

| Priority | Work ID | Problem | Required implementation | Acceptance evidence |
|---|---|---|---|---|
| P0 | FE-01A | Dual workspace rendering ownership between `app.js` and `experience.js` | Select one canonical renderer and remove/hide legacy duplication only after route parity is proven | 46 tabs render once, no duplicate IDs, same active route and correct role context; full Desktop/Mobile suite green. |
| P0 | FE-01B | Role and Operations demo records are disconnected | Build one shared demo journey/entity graph and event log; wire role and Ops actions to the same IDs | Customer product/order → seller task → Ops queue → partner task → customer tracking all reflect the same state. |
| P0 | FE-01C | Customer cart/checkout preview is absent | Add separate session-only cart, checkout review, order preview, tracking and exception walkthrough | Full customer journey starts at product detail and ends with tracking/support; no real transaction. |
| P0 | FE-01D | Every action/control has not been certified against user intent | Create and maintain the detailed route/control matrix with success/error/empty/disabled behavior | No dead controls, no misleading success messages, each primary/secondary action tested. |
| P0 | FE-01E | Registration journeys need complete end-user validation | Audit five multi-step wizard types, branching, dependent MP selectors, validation, back/forward, preserve draft and review summary | Each application type completes and recovers across desktop/mobile without data submission. |
| P0 | FE-01F | Product reference and sale-ready product/SKU are easily confused | Make lifecycle stages explicit from catalogue reference to seller-authorised exact SKU/offer | No reference can be added to a real cart; unavailable price/stock/serviceability states are clear and testable. |
| P0 | FE-01G | Image states need coherent presentation across cards/detail/review | Correct source choice, no cross-SKU photo reuse, pending placeholder, generated/category labels and decode/accessibility | Per-record image provenance test; every image decodes or has truthful fallback; rights state remains pending. |
| P0 | FE-01H | JSON manifest staleness under service worker | See FE-021 and PR #19 | Stale cached image-index sentinel is replaced by network manifest; offline JSON fallback works in browser. |
| P1 | FE-01I | Full Safari/WebKit and real Android/iOS use not yet accepted | Manual device testing and WebKit run after Chromium journeys settle | Recorded device/browser findings, closed or explicitly accepted. |
| P1 | FE-01J | Shared renderer lacks fully evidenced keyboard/screen-reader task journey | Audit focus order, dialogs, table semantics, Hindi readability and touch targets | Axe plus documented manual screen-reader/keyboard checks. |

## 6. Implementation order from this audit

1. **FE-01: lock this inventory and action matrix.** Keep 46 tabs and existing public URLs stable while identifying single ownership for each screen and control.
2. **FE-02: complete image and data reliability.** Finish PR #17's generated placeholder regression only after exact-head QA; finish service-worker manifest revalidation in PR #19; verify every active image source and fallback.
3. **FE-03: converge workspace rendering and route state.** Remove the duplicate renderer only after route parity tests cover all 46 tabs.
4. **FE-04: create one shared demo entity/event model.** Begin with the cross-role product/order/task scenario and wire each role/Operations page to it.
5. **FE-05: finish customer purchase journey as a safe demo.** Add cart, checkout review, order preview and tracking without live payments or orders.
6. **FE-06: complete producer and seller listing/product/SKU journeys.**
7. **FE-07: complete partner/delivery and franchise territory journeys.**
8. **FE-08: complete Operations/Admin control room with shared queues and linked cases.**
9. **FE-09: full route/control regression, accessibility, offline and human-condition acceptance.**
10. **FE-10: exact SHA release verification and owner sign-off.**

## 7. Definition of audit completion

This document records a source-backed route inventory. It does **not** claim that all 46 tabs, controls, business journeys or production features are complete.

Audit follow-up must add:
- unique route IDs and owner component for every public page/tab;
- every clickable control's selector/action key, expected state transition and destination;
- whether the action is real, preview-only, disabled or not yet implemented;
- source/fixture IDs for each demo entity;
- desktop/mobile browser test ID and result;
- accessibility and human test evidence.

**Next execution point:** FE-01A through FE-01D, with FE-021 merged through PR #19 (main commit `c71ad0254b046865a89aa829fc7aebe2ef5e1c78`; source run `49513649859`, 130 passed, artifact `16865463089`). Exact live Pages acceptance is still being checked. The next user-visible feature should be a shared customer→seller→Operations→partner→customer scenario, not a visual-only redesign.
