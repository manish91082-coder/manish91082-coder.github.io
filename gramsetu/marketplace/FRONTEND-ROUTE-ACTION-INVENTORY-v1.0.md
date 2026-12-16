# GramSetu Frontend Route, Workspace and Control Inventory v1.2

**Audit date:** 16 December 2026  
**Audited application-code baseline:** `2d5dbd50797a4137d782c0c2cc7df3db0086e83f` (main after PR #39 live-smoke coverage release).  
**Current main:** `2d5dbd50797a4137d782c0c2cc7df3db0086e83f`.  
**Canonical app:** `gramsetu/marketplace/`  
**First delivery goal:** `FE-FIRST-01` in [Frontend-First Completion Charter](./FRONTEND-FIRST-COMPLETION-CHARTER-v1.0.md)  
**State:** FE-06/07/08 AND FE-09C MERGED; 47-TAB CONTROL/A11Y, OFFLINE/RECOVERY AND WEBKIT AUTOMATION ACCEPTED; PR #39 LIVE PROFILE/RESET SMOKE ADDED; FE-G13 PHYSICAL DEVICE/SCREENREADER/OWNER ACCEPTANCE PENDING  
**This is not a production-readiness certification.**

---

## CURRENT VERIFIED FRONTEND CHECKPOINT — 16 December 2026

**Live application:** https://manish91082-coder.github.io/gramsetu/marketplace/  
**Main SHA:** `2d5dbd50797a4137d782c0c2cc7df3db0086e83f`  
**Merged PRs:** #33 FE-06 Operations/Admin; #34 FE-07 route/control; #35 FE-08 offline/recovery; #36 Help-route recovery hotfix; #38 FE-09C public Producer/Seller profile detail + deterministic role-demo reset; #39 live Pages profile/reset regression coverage.

- PR #38 exact-head QA: run [49696151953](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49696151953), 174 Chromium Desktop/Mobile + 6 WebKit Desktop/Mobile passed; artifact [16952168649](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49696151953/artifacts/16952168649).
- PR #39 exact-head QA: run [49701606379](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49701606379), 174 Chromium Desktop/Mobile + 6 WebKit Desktop/Mobile passed; artifact [16956126066](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49701606379/artifacts/16956126066).
- Exact-main Pages deployment for this SHA: run [49702756976](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702756976), SUCCESS.
- Exact-deployed Live Pages QA: run [49702760152](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702760152), **28/28 passed** across Desktop and Mobile; artifact [16955489587](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702760152/artifacts/16955489587).
- Main full-source QA run [49702760183](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702760183) passed 174 Chromium Desktop/Mobile + 6 WebKit, artifact [16956186816](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702760183/artifacts/16956186816).

The public Producer/Seller directory and detail routes are implemented, but correctly remain empty/not-published because no consented, verified, human-approved public profile data exists. The local Producer/Seller workspace drafts are never exposed publicly. Five role-demo fixture resets and the separate Operations reset are deterministic and preserve the shared Customer cart and `DEMO-JOURNEY-001`.

**Owner-controlled gate still open:** real Android/iOS device walkthroughs, TalkBack/VoiceOver (or equivalent), and final human task/usability acceptance. Use [OWNER-ACCEPTANCE-CHECKLIST-v1.0.md](./OWNER-ACCEPTANCE-CHECKLIST-v1.0.md). Automated browser success cannot substitute for actual device and assistive-technology acceptance.

All commerce actions remain session-only previews. No authentication, backend writes, real KYC, seller activation, listing publication, checkout, payment, orders, courier or notification execution is enabled. Image rights-cleared / seller-photo-verified / production-eligible counts remain 0. `production_ready=false`.

---

## 1. Executive finding

The published frontend contains six role workspaces and exactly 47 registered workspace tabs, 20 public/dynamic route families, five multi-step registration journeys, the MP administrative master and a reference catalogue/image layer.

FE-06 is now merged and live-verified. PR #33 connects the Operations/Admin review record to the same session-only `DEMO-JOURNEY-001` used by the existing Producer/Seller, Customer, Partner/Delivery and Franchise previews. The exact PR head passed Desktop + Mobile Chromium QA (150/150); merge SHA `288f0c66808bea222e4b38cf94735551b7785980` passed main-source QA (150/150), GitHub Pages deployment, and Live Pages critical-path QA (18/18). Operations evidence requests, human holds, checklist-reviewed-not-approved disposition, audit timeline and stale-review invalidation remain browser-session previews, not backend transactions.

The customer cart and order timeline are linked into the shared demo lifecycle. The product-family draft and Seller review share stable catalogue-linked IDs. Partner task/coverage/handover previews and Franchise territory requests are represented in the same shared journey. The six role areas are therefore connected for the defined end-to-end demo journey, with unrelated legacy `roleDemo` / `opsDemo` fixtures still separately marked synthetic.

### Remaining completion sequence

1. **FE-07 — automated route/control certification: ACCEPTED.** 20 public/dynamic route families, 47 workspace tabs and five registration journeys are inventoried; visible control names/actions/links/labels/touch dimensions and automated Axe checks are green.
2. **FE-08 — automated accessibility/resilience: ACCEPTED.** Chromium + WebKit, offline/slow-network, catalogue retry/recovery, degraded optional-manifest and Help navigation checks are green. Physical Android/iOS and actual screen-reader use remain owner-led.
3. **FE-09 — owner acceptance: OPEN.** Complete [OWNER-ACCEPTANCE-CHECKLIST-v1.0.md](./OWNER-ACCEPTANCE-CHECKLIST-v1.0.md) on real devices and record findings/owner decision. Automated browser tests cannot replace this.

Truthful image boundary remains unchanged: rights-cleared = 0, seller-photo-verified = 0, production-eligible = 0. Exact-SKU preview, category-reference, generated illustration and pending states must remain distinct. No authentication, secure intake, database write, live price/stock, checkout/payment, actual order, dispatch, settlement or production notification is enabled.

---

## 2. Audited route architecture

### 2.1 Public and dynamic routes

| Route family | Current purpose | Frontend completion requirement |
|---|---|---|
| `#/` | Marketplace home, discovery divisions, primary navigation | Complete discovery entry, responsive merchandising and clear provenance/availability state. |
| `#/browse/:division` | Product discovery for Village-Origin, Local Food, Arts/Crafts/Handloom | Search, category/district filters, sort, pagination, empty/error/stale states and correct media per SKU. |
| `#/search?q=...` | Global search | Consistent query semantics, Hindi/English spelling support, filters and no-result recovery. |
| `#/districts` | Madhya Pradesh district directory | Source/date, administrative hierarchy and accessible search. |
| `#/district?name=...` | District landing/reference page | Source-backed locality and products only; never infer seller or delivery serviceability. |
| `#/product/:id` | Product reference detail and provenance | SKU/form detail, source/evidence and image labels; producer/seller hand-off; safe cart preview and non-submitted checkout review. |
| `#/producers` | Producer information and joining call-to-action | Distinguish a directory/reference from a verified active producer. |
| `#/sellers` | Seller information and public directory | Keep the directory honestly empty until consent, verification and publication gates pass; never treat a local Seller draft as public. |
| `#/producer/:reference` | Producer public-profile detail | Show a safe not-found/not-published state unless the referenced profile is explicitly consented, verified and published. Never reveal local workspace drafts. |
| `#/seller/:reference` | Seller public-profile detail | Show a safe not-found/not-published state unless the referenced profile is explicitly consented, verified and published. Never reveal local workspace drafts. |
| `#/verification` | Consumer-facing verification explanation | Clear process, evidence types, decision ownership and pending states. |
| `#/franchise` | Six-tier territorial operating model | Clear service responsibilities, application path and no invented commercial offer. |
| `#/join` | Role entry into onboarding | Route users to the correct producer, seller, franchise, partner or delivery flow. |
| `#/workspaces` | Role/workspace selection | Explain role purpose and preview/login boundary. |
| `#/workspace/:role/:tab` | 47 role tabs | Full role-specific task completion and shared cross-role entity state. |
| `#/apply/:type` | Registration wizard | Five supported application types, field validation, safe drafts, review summary and explicit no-server-submit state. |
| `#/ai` | Hindi search/navigation voice preview | Helpful fallbacks; do not imply production AI is connected. |
| `#/help` | Help and FAQ | Contextual support and useful resolution paths from every core flow. |
| `#/about` | Platform purpose | Correct three-division scope and producer-first model. |
| `#/policies` | Trust, consent and privacy explanation | Accurate data-handling boundary and future privacy/grievance links. |

Routes containing `:division`, `:id` or `:role/:tab` are parameterised. Their actual values must be tested from the canonical data rather than assumed from a single URL.

### 2.2 Workspace tab inventory — exactly 47 tabs

Current route names and labels are read from the canonical `ROLES` map in `app.js`. The “current interaction” column describes the source implementation, not a production transaction.

| # | Role | Tab / route suffix | Current UI behaviour | Required first-phase completion |
|---:|---|---|---|---|
| 1 | Customer | `overview` | Discovery links, area preference and saved/support counters | Shared profile preview, recommendations from valid reference data and links into one cart/order journey. |
| 2 | Customer | `orders` | Empty live-order state and explanatory lifecycle | End-to-end demo order preview and a coherent tracking, cancellation/return and help timeline. |
| 3 | Customer | `cart` | Multi-item session-only Cart Preview, unique reference lines, quantity/remove, MP area preference and `DEMO ORDER PREVIEW · NOT SUBMITTED`; no active offer, seller price, stock, serviceability, reservation or payment | Connect its references to the shared demo journey and Customer tracking/cancel/return/support preview. |
| 4 | Customer | `wishlist` | Session-only save/remove of catalogue references | Keep wishlist separate from cart; preserve selected product context, compare and recover after navigation. |
| 5 | Customer | `addresses` | District/block/tehsil preference selector; no actual address collection | Safe locality selection, explicit serviceability result states and no false delivery promise. |
| 6 | Customer | `support` | Session-only support-preview record | Contextual issue categories, linked demo order/product, SLA/explanation and Operations hand-off. |
| 7 | Producer | `overview` | Profile, checklist, product-draft and location summaries | Shared producer profile, onboarding progress, task feed and cross-role product state. |
| 8 | Producer | `profile` | Producer profile / registration preview | Full producer identity/activity/site draft, consent, evidence checklist and review summary. |
| 9 | Producer | `application` | Multi-step producer registration wizard | Complete draft/review/validation/return path; explicit non-submission until secure API exists. |
| 10 | Producer | `products` | Product draft preview and catalogue reference comparison | Product family → exact SKU/form → specification → media evidence → seller/ownership relation. |
| 11 | Producer | `orders` | Empty real-order feed and attribution explanation | Shared order attribution view after the demo seller order advances; no fabricated producer payee. |
| 12 | Producer | `settlements` | Readiness checklist, no amounts or payment records | Explain attribution, invoice, deductions, reconciliation and approval without invented amounts. |
| 13 | Producer | `verification` | Identity, organisation, site, activity, compliance and consent checklist | Evidence matrix, request-more-information state, reviewer rationale and audit preview. |
| 14 | Seller | `overview` | Listing/inventory/order counters and release checklist | Shared seller workspace dashboard tied to product drafts, listing gates and fulfilment scenario. |
| 15 | Seller | `application` | Multi-step seller registration wizard | Seller authority, business/site, consent and evidence validation with review summary. |
| 16 | Seller | `products` | Listing draft/review gate cards | Manage seller-owned product listings, media, approval states and exact SKU relationship. |
| 17 | Seller | `add-product` | Local product draft form | Guided SKU/specification/variant/media flow, validation and recoverable draft review. |
| 18 | Seller | `inventory` | Synthetic stock row with local quantity +/- controls | Lot/batch, location, expiry, reserved/available/blocked states, movement reason and audit preview; synthetic quantities always labelled. |
| 19 | Seller | `orders` | Synthetic order scenario with next-stage/exception actions | Seller acceptance, pick/pack, handover and exceptions linked to one shared order-preview ID. |
| 20 | Seller | `service-area` | Area preference/serviceability explanation | Proposed service area vs verified coverage, capability/capacity and no false serviceability. |
| 21 | Seller | `billing` | Invoice/payment/refund/settlement readiness with no live figures | Invoice snapshot and finance workflow preview; no fabricated rates, payable values or tax treatment. |
| 22 | Partner | `overview` | Service task, coverage and training summaries | Shared assignments and capacity view across logistics/Operations. |
| 23 | Partner | `application` | Partner registration wizard | Capability, operating site, service model, consent and evidence readiness. |
| 24 | Partner | `delivery-application` | Delivery-partner registration wizard | Delivery-specific role, vehicle/capacity and compliance checklist; no personal documents in static demo. |
| 25 | Partner | `tasks` | Session task progression and exception controls | Accept/decline, assign, pickup, in-progress, handover, failed and complete preview linked to order. |
| 26 | Partner | `coverage` | District/block/tehsil coverage preference and capability | Proposed vs approved service territory, operational capacity and conflict/pending explanation. |
| 27 | Partner | `deliveries` | Delivery/handover proof checklist preview | Pickup/hand-over events, proof checklist, exception and customer tracking linked to the same demo order. |
| 28 | Partner | `settlement` | No payment data; service-payment readiness | Explain job completion, partner share/contract, invoice and reconciliation without invented money. |
| 29 | Partner | `training` | Training checklist toggles | Structured role-specific modules, progress, knowledge checks and safety reminders; preview only. |
| 30 | Franchise | `overview` | Territory/application/operation metrics with no live allocation | Territory proposal summary, coverage readiness and linked application/task state. |
| 31 | Franchise | `territories` | Six service-level territory cards | Cascading state/division/district/block/village selection, hierarchy, overlap warnings and approval gate. |
| 32 | Franchise | `application` | Multi-step franchise application wizard | Applicant, service model, site, team/capacity, requested territory, checklist and review timeline. |
| 33 | Franchise | `operations` | Operating-model preview | Local collection, storage, fulfilment, delivery, support and SLA task view. |
| 34 | Franchise | `billing` | Commercial terms not set; no live amount | Explicit pending terms, cost/revenue model placeholders and finance/legal review states; no fee/ROI promises. |
| 35 | Franchise | `training` | Training preview | Operating standard, territory responsibilities, customer protection and escalation modules. |
| 36 | Operations | `overview` | Control-room metrics, sample queues and release guardrails | One queue dashboard backed by shared demo entities, filters, ownership and event activity. |
| 37 | Operations | `verification` | Synthetic producer/seller/delivery applicant review cards | Review individual evidence dimensions, request information, hold and record reviewer rationale. |
| 38 | Operations | `catalogue` | 24-record page, search/division filter, evidence-request/hold preview | Complete SKU/source reconciliation, moderation, duplicate/merge and listing-readiness review. |
| 39 | Operations | `legacy-images` | 584 legacy hosted preview gallery with search/filter/load-more | Preserve review-only boundary; show provenance/QA/licence/match and never publish a preview by gallery selection. |
| 40 | Operations | `orders` | Three synthetic order scenarios, stage and exception actions | Same shared demo order as seller, partner and customer; show sub-orders and all timeline events. |
| 41 | Operations | `logistics` | Synthetic tasks, assignment/handover/exception | Territory, capacity, task queue, route placeholder, proof and failed-delivery handling. |
| 42 | Operations | `finance` | No live balances; checklist and session-only review mark | Reconciliation/settlement readiness, exceptions, immutable financial-event preview and approval boundary. |
| 43 | Operations | `partners` | Synthetic partner capability/evidence review and six-tier model | Linked partner/franchise application, area proposal, capacity and human decision. |
| 44 | Operations | `ai` | AI assistance capability plan and synthetic suggestions | Evidence-linked suggestion queue, confidence/limitations, human disposition and audit trail. |
| 45 | Operations | `audit` | Session-only event view/clear in demo state | Shared event timeline with actor/role/entity/action/time and append-only semantics in future backend. |
| 46 | Operations | `media-review` | 28 existing QA previews + 12 V2.6 candidates, filters and image details | One accurate review model across source, exact-SKU match, product form, decode, rights, seller photo and human decision. |
| 47 | Operations | `system` | MP administrative reference master, regional theme and settings | Version/source/refresh visibility, data integrity, role/configuration preview and no live permission change. |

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

## 6. Updated implementation order (15 December 2026)

1. **FE-01 foundation (merged):** PR #22 canonical workspace body, PR #23 shared `DEMO-JOURNEY-001`, PR #19 network-first mutable JSON cache and PR #21 truthful record-specific image placeholders.
2. **FE-02 Customer Cart Preview (merged):** PR #24 separate multi-item session cart and explicitly non-submitted checkout review; exact-head Desktop + Mobile Chromium 138/138 passed.
3. **FE-03 Customer lifecycle:** connect cart IDs/quantities to the shared demo journey and complete non-submitted event timeline, tracking, cancellation/return, support and recovery.
4. **FE-04 Producer/Seller:** product family → exact SKU → variant/specification → media evidence → listing draft → seller review/inventory readiness, all demo-only.
5. **FE-05 Partner/Delivery and Franchise:** shared tasks, coverage/capacity, collection/handover/exception and territory/agreement-readiness previews.
6. **FE-06 Operations/Admin:** shared queues, linked cases, reviewer rationale, timelines, logistics/finance readiness and audit/reset.
7. **FE-07 route/control certification (merged):** 20 public/dynamic routes, 47 tabs, five registration journeys and all-tab control contracts; exact-main source QA is green.
8. **FE-08 accessibility/resilience automation (merged):** Axe, WebKit, offline/slow network, focus/reduced-motion and retry/recovery coverage; manual physical-device/screen-reader work remains with FE-G13.
9. **FE-09 owner acceptance:** complete the owner checklist and accept FE-G01..FE-G14. Only after that may a separate backend proposal be prepared.


## 7. Definition of audit completion

This document records a source-backed route inventory. It does **not** claim that all 47 tabs, controls, business journeys or production features are complete.

Audit follow-up must add:
- unique route IDs and owner component for every public page/tab;
- every clickable control's selector/action key, expected state transition and destination;
- whether the action is real, preview-only, disabled or not yet implemented;
- source/fixture IDs for each demo entity;
- desktop/mobile browser test ID and result;
- accessibility and human test evidence.

**Next execution point:** FE-01A through FE-01D, with FE-021 merged through PR #19 (main commit `c71ad0254b046865a89aa829fc7aebe2ef5e1c78`; source run `49513649859`, 130 passed, artifact `16865463089`). Exact live Pages acceptance is still being checked. The next user-visible feature should be a shared customer→seller→Operations→partner→customer scenario, not a visual-only redesign.



## Authoritative frontend checkpoint — 15 December 2026 (PR #23 + PR #24)

This section supersedes older execution notes that predate the shared journey and customer Cart Preview merges.

- **Canonical repository:** `manish91082-coder/manish91082-coder.github.io`; application `gramsetu/marketplace/`.
- **Current main SHA:** `c2072f79626242a0964fec35c44621b341982f60`.
- **PR #23 shared journey:** merged at `4a1c847e78442e919b63e104dc3b604bfffbb858`; exact-head run [49519518946](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49519518946) passed 136/136 Desktop + Mobile Chromium tests; artifact [16867303620](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49519518946/artifacts/16867303620).
- **PR #24 Customer Cart Preview:** [merged PR](https://github.com/manish91082-coder/manish91082-coder.github.io/pull/24), branch head `b43962e49c7549a351ca38e416284f5f47a96679`, merge SHA `c2072f79626242a0964fec35c44621b341982f60`. Exact-head run [49525193777](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49525193777) passed 138/138; artifact [16871980193](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49525193777/artifacts/16871980193).
- **Merge-SHA Pages deployment:** [run 49526329518](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49526329518) SUCCESS on exact SHA `c2072f79626242a0964fec35c44621b341982f60`.
- **Exact-main source QA:** [run 49526332487](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49526332487), SUCCESS with 138/138 passed; artifact [16870899790](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49526332487/artifacts/16870899790).
- **Exact-deployed-live Pages QA:** [run 49526332646](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49526332646), exact deployment and public asset smoke-check passed; Desktop + Mobile browser suite was SUCCESS with 138/138 passed; artifact [16870899790](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49526332487/artifacts/16870899790).
- **Current frontend surface:** 6 workspaces / 47 tabs (Customer 6, Producer 7, Seller 8, Partner 8, Franchise 6, Operations/Admin 12); 20 public/dynamic route families; 5 five-step registration journeys; MP administrative master 55 districts / 313 blocks / 445 sub-districts.
- **Cart boundary:** catalogue reference IDs + requested quantities + district/block/sub-district preference only, in browser `sessionStorage`; separate from wishlist; no authorised offer/price/live stock/serviceability, no reservation, no actual order or payment. Review is explicitly `DEMO ORDER PREVIEW · NOT SUBMITTED`.
- **Next execution:** connect cart references into the PR23 shared session-only journey; implement Customer event timeline/tracking/cancel/return/support; then complete Producer/Seller and Partner/Franchise/Operations workflows and all-controls matrix.
- **Never enable:** backend/API/DB writes, authentication, real registration/KYC intake, live price/stock/serviceability, checkout/payment, actual order, payout/refund, courier, notification or production AI in this frontend phase. Keep `production_ready=false`.


## 8. Current execution checkpoint — PR #27 merged (15 December 2026)

## Current authoritative checkpoint — 15 December 2026 (PR #25 + PR #27)

**Current main SHA:** `1909e7564a2ef9921f1126c4289e52790528bc7c`

- PR #25 cart hotfix merged at `a6d3ef0ad0a754a106145c7f8caca1c4758a4e95`; exact-head Desktop + Mobile Chromium 140/140, run [49528431457](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49528431457), artifact [16872104099](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49528431457/artifacts/16872104099).
- PR #27 cart-to-shared-Customer-lifecycle merged at `1909e7564a2ef9921f1126c4289e52790528bc7c` from exact head `2fdbf3d136d6ad8b05ad267b58dde292f08cf514`; exact-head Desktop + Mobile Chromium 142/142, run [49531125125](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49531125125), artifact [16873612789](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49531125125/artifacts/16873612789). Both review findings were resolved.
- Exact main source QA: run [49531945410](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49531945410), 142/142, artifact [16876480518](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49531945410/artifacts/16876480518). Exact SHA Pages deployment: [49531935488](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49531935488), SUCCESS.
- Live Pages QA: [49531945527](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49531945527) workflow SUCCESS. It recorded 141 passed and one flaky Desktop legacy-image reachability test: first attempt returned HTTP 503 for `KBR-01-064.webp` under the old V7 gallery path; Playwright retry passed. Artifact [16877780364](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49531945527/artifacts/16877780364). Do not call this a clean first-attempt 142/142 live pass.
- PR #27 attaches cart references, quantities and district/block/sub-district preference to session-only `DEMO-JOURNEY-001` as `DEMO-ORDER-PREVIEW-001`; it adds Customer tracking timeline, request-gated cancellation, delivery-gated return and selected-topic support preview. No actual order, price, stock reservation, payment, seller notification or courier dispatch exists.
- Generic `roleDemo` and `opsDemo` preview stores remain separate outside the defined shared journey. Six workspaces / 47 tabs exist, but all task queues and every control are not yet fully integrated/certified.
- Next FE-04: Producer product-family → exact-SKU/variant → specifications → source/media evidence → draft readiness; Seller receives the same stable draft ID for listing review and synthetic inventory/quote readiness. All states remain synthetic and session-only.
- Then FE-05 Partner/Delivery + Franchise, FE-06 Operations/Admin, FE-07 route/control matrix, FE-08 accessibility/offline/slow-network and human-condition validation, FE-09 owner acceptance.
- Five registration journeys; MP LGD 55 districts / 313 blocks / 445 sub-districts; 20 public/dynamic route families. Automated release is accepted; owner FE-G13/FE-G14 acceptance remains open; `production_ready=false`.
- Do not start backend/API/database/auth/real KYC/live price/stock/serviceability/orders/payments/refunds/notifications/courier or production AI until FE-G01..FE-G14 are accepted. Preserve `gramsetu/index.html` and V7 image-operations workflows.


## FE-06 Operations/Admin shared-journey delta — feature branch only

**Branch:** `gramsetu-fe07-ops-shared-journey-v1`  
**Base main SHA:** `2442febc23d3faffbe119134ab8e2f9a9b3cc92f`  
**Status:** Implemented on branch, not yet QA-accepted or merged.

When `DEMO-JOURNEY-001` exists, the same shared record is rendered in all 12 Ops/Admin tabs. The Ops panel reads the linked catalogue reference, Producer draft/evidence placeholders, Seller review disposition, Partner task and checklist statuses, Franchise territory request and the canonical session event stream. The legacy Ops sample queues remain separately synthetic.

| Control | Expected result / dependency | State boundary |
|---|---|---|
| `ops-shared-evidence` | Records an additional-evidence request only after the same product-linked Producer draft is ready and Seller review is recorded; a non-sensitive reason is required. | Session-only; no message/notification sent. |
| `ops-shared-hold` | Records a human-review hold for the same draft; a reason is required. | Session-only; no actual case escalation. |
| `ops-shared-review` | Records `CHECKLIST_REVIEWED_NOT_APPROVED`; only available after Producer and Seller prerequisites. | Not a verification, approval, activation or publication. |
| `xj-ops-review` | Advances the shared journey only after the explicit Ops checklist disposition. Direct bypass is blocked. | Preview-only transition. |
| Producer revision after prior review | Resets Seller review and invalidates Ops disposition; journey rewinds to Producer draft for fresh review. | Existing audit events retained; fresh disposition required. |
| Ops audit view | Reads the same session event history, including evidence request, hold and reviewed-not-approved events. | No server audit / persistent database. |

E2E coverage includes the six-workspace journey, cart lifecycle, Ops action prerequisites, event visibility and stale Ops invalidation after Producer revision. Exact-head Desktop + Mobile Chromium QA is still pending on this branch. Do not count these controls as merged/live until the branch passes the required source QA, merges, deploys and passes Live Pages verification.


## 7. FE-07/FE-08 implementation and verification plan — 15 December 2026

### 7.1 Automated control matrix

The active branch `gramsetu-fe07-route-control-cert-v1` adds a control audit across every one of the 47 workspace tabs. For visible links, buttons, inputs, selects and textareas it verifies:

- A non-empty accessible name, including ARIA-labelled controls.
- Enabled buttons have an explicit delegated action (`data-gs-action` / `data-action`) or a real form-submit contract.
- Links have a destination and are not empty, placeholder `#` or JavaScript URLs.
- Inputs, selects and textareas have a programmatic label.
- Visible action targets satisfy a minimum desktop/mobile dimension check.

The branch also expands the Axe WCAG 2.1 A/AA scan from a representative subset to all 47 workspace tabs plus the existing public, registration and product-context routes. These control and Axe scans are now merged on main and accepted by exact-main QA run 49702760183 (174 Chromium + 6 WebKit passed).

### 7.2 Readability and device affordances under test

The FE-07/FE-08 CSS increment preserves the compact product-grid and information-density design while raising task-critical explanatory text, form labels, tables and workspace actions. Workspace mobile form controls are set to 16px text and at least 44px height; workspace actions use larger mobile touch targets. Visible keyboard focus receives a high-contrast outline, and reduced-motion preferences suppress workspace animations/transitions.

These readability, focus, reduced-motion and touch-size changes are merged and covered by the exact-main Chromium/WebKit suite; manual device and assistive-technology acceptance remains open.

### 7.3 Manual acceptance that remains required

Automated Chromium/Axe cannot certify physical-device ergonomics, screen-reader speech, real assistive technology, Safari/WebKit, low-end Android performance or actual human task clarity. These remain explicit FE-08/FE-09 checks. No server-backed actions are implied by a passing preview workflow.
