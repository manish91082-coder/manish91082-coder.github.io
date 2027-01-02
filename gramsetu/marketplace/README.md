## Latest staging execution checkpoint — 18 December 2026

**Tested application SHA:** `dca118a0dc8ade8b480851e499a771b4c2ad6f1c`  
**PR #47:** OPEN / DRAFT / UNMERGED. Main remains `1839676b3c22fd730c07df63256f8748e64b4bed`.

- Exact-head Browser QA [50235893426](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50235893426): **202 passed, 0 failed** (196 Chromium desktop/mobile + 6 WebKit). Artifact [17200252482](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50235893426/artifacts/17200252482).
- Exact-head Image Normalization [50235893302](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50235893302): **SUCCESS**. Artifact [17199941484](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50235893302/artifacts/17199941484).
- Browser suite includes the role-gated staging reviewer inbox boundary and the Neon public discovery overlay boundary.
- Vercel exact tested-code deployment `dpl_FBZUm3uYv5ZEmoV1oxb4S5JSq9J4` is READY. Stable branch Preview: https://gramsetu-marketplace-preview-git-gramse-ac415e-manish91082-1603.vercel.app/gramsetu/marketplace/ . SSO remains enabled.
- Neon development branch `br-fancy-credit-bitdm3xt` has migrations `0001–0010`. The public-safe discovery view exposes 1,196 reference rows and zero orderable rows. Reviewer queue and decisions are server-side role-gated; no real reviewer role is provisioned.
- Synthetic applicant/reviewer integration tests were completed and cleaned. One existing owner QA `PRODUCER / SUBMITTED` intake remains preserved. No real organisation/profile/listing/price/stock/order was created.
- Current images remain preview-only: 66 exact-SKU WebPs; 1 separate AI concept; 1,129 products pending; rights-cleared 0; production-eligible 0.
- TinyFish is prohibited and was not used.

**What this means:** the feature Preview has a real isolated development backend for applicant intake, applicant-owned status, public-safe catalogue discovery and role-gated reviewer workflow. It is not a production commerce launch. Public seller profiles, verified product publication, seller pricing/inventory, checkout, payments, orders, fulfilment and notifications remain gated or not implemented.

**Outstanding release gates:** owner browser verification on the current stable Preview, explicit reviewer authorisation before any live reviewer role is assigned, physical Android/iOS and screen-reader acceptance, Hindi/contrast/focus/task usability, and independent media-rights review. `production_ready=false`.

---

# GramSetu Marketplace Workspace

## Current release checkpoint — 17 December 2026 (PR #47 staging)

**Live marketplace:** https://manish91082-coder.github.io/gramsetu/marketplace/  
**Current main SHA:** `1839676b3c22fd730c07df63256f8748e64b4bed`

- PR #38 added consent-aware public Producer/Seller directory/detail routes and deterministic role-demo reset isolation.
- PR #39 expanded the real Pages smoke suite to cover public-profile empty states, local-draft non-disclosure and reset preservation.
- Exact PR #38 and PR #39 branch suites each passed **174 Chromium Desktop/Mobile + 6 WebKit Desktop/Mobile**.
- Current-main Pages deployment [49702756976](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702756976) succeeded.
- Current-main deployed-origin live QA [49702760152](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702760152) passed **28/28** Desktop/Mobile critical-path checks.
- Current-main full source QA [49702760183](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702760183) passed **174 Chromium Desktop/Mobile + 6 WebKit**, artifact [16956186816](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702760183/artifacts/16956186816).

**Owner acceptance still required:** physical Android/iOS walkthroughs, TalkBack/VoiceOver or equivalent screen-reader, Hindi/Devanagari readability, focus/contrast and real task clarity. Use [OWNER-ACCEPTANCE-CHECKLIST-v1.0.md](./OWNER-ACCEPTANCE-CHECKLIST-v1.0.md). Public Producer/Seller directories and details stay NOT_PUBLISHED until genuine consent, verification and human publication gates pass.

This remains a session-only frontend preview. No production authentication, secure intake, database writes, real listing, stock, prices, checkout, payments, orders, courier, settlement or notification is enabled. Rights-cleared / seller-photo-verified / production-eligible images remain 0. `production_ready=false`.

---

This directory is the dedicated consumer marketplace application workspace. It must remain separate from the existing image-operations dashboard at **gramsetu/index.html**.

## Product boundary

GramSetu is a Madhya Pradesh-first, three-division commerce ecosystem: (1) Village-Origin Products, (2) MP Local Special Foods from villages, towns and cities, and (3) MP Arts, Crafts & Handloom from across the state. These divisions share one catalogue/SKU, seller, stock, orders, fulfilment and AI/operations foundation.

**Primary consumer action:** discover an eligible MP village-origin product, inspect verified maker/origin and product details, check serviceability and place a real order.

## Current workspace state

- Status: Current main is PR #39 merge SHA `2d5dbd50797a4137d782c0c2cc7df3db0086e83f`. Full exact-main browser QA run 49702760183 passed 174 Chromium + 6 WebKit; Pages deployment 49702756976 and Live Pages 49702760152 (28/28) are successful. Current frontend acceptance is owner-controlled at FE-G13; public Producer/Seller directory/detail routes intentionally remain not-published until verified/consented public records exist. Frontend simulation only, not live registration or production commerce.
- No production checkout.
- No real seller accounts, live inventory, customer addresses, payment collection or delivery.
- Catalogue seeds are discovery records only.
- The source prototype is browser-local and must not be exposed as an operational store.
- **gramsetu/index.html** remains the image-operations dashboard and must not be replaced.

## Canonical project files

- **../PROJECT-MASTER-CONTINUITY.md**: project constitution, phases and release gates.
- **../PROJECT-MASTER-STATUS.json**: project-wide machine-readable status.
- **../NEXT-EXECUTION-1000-IMAGE-PLAN.md**: separate image-preview workstream.
- **SOURCE-RECOVERY.md**: recovered prototype and catalogue lineage.
- **PRODUCT-DATA-MODEL.md**: entity, state, transaction, access and AI design.

## Design system baseline — proposed v1.0 tokens

Use Hindi-first language with familiar English technical terms and a lightweight, mobile-first responsive PWA. The visual direction is trustworthy Madhya Pradesh origin, contemporary Indian commerce and rural enterprise.

| Token | HEX | Use |
|---|---|---|
| Constitution Blue | #173F6B | Trust, navigation, headings |
| Forest Green | #176B45 | Primary actions, producer/origin |
| Leaf Green | #55A66B | Positive/supporting accents |
| Saffron / Warm Gold | #E99A32 | Restrained discovery highlight |
| Ivory | #FFFDF7 | Main canvas |
| Soft Neutral | #F3F6F4 | Cards and page surfaces |
| Charcoal | #1C2B31 | Body text |
| Muted Grey | #65747B | Secondary text |
| Food Accent | #B85B35 | Small food-section accents |
| Arts/Craft Accent | #7656A5 | Small craft-section accents |

Use mostly ivory/neutral surfaces, forest green and constitution blue as brand anchors, and restrained saffron. Category accents are navigation identifiers, not verification badges. Validate contrast/accessibility before release. The current generated homepage concept is a visual reference, not approved final copy.

## World-class frontend completion plan

- **FRONTEND-WORLD-CLASS-COMPLETION-PLAN-v1.0.md**: complete frontend audit, gap register, phase order and release gates.
- **PRODUCT-DATA-MODEL.md**: canonical product/SKU/listing/source/origin/media/inventory/serviceability/order and registration mapping for the future backend.
- **FRONTEND-GAP-REGISTER.json**: machine-readable current gap state and verified baseline.

## Three product divisions

1. **Village-Origin Products:** agricultural and non-agricultural items actually grown/made/processed/packed in MP villages by eligible individuals or organisations.
2. **MP Local Special Foods:** locality-specific food specialities from villages, towns and cities; local authenticity is evidenced separately and rural origin is not mandatory.
3. **MP Arts, Crafts & Handloom:** art forms, crafts, handicrafts and handloom from anywhere in Madhya Pradesh; village origin is not mandatory.

One canonical SKU/listing may surface in multiple approved discovery channels, but it must never duplicate stock or order accounting. See the project-level Product Architecture v1.0 document for the complete category, source, Day-Zero, revenue, franchise, AI, legal and execution contract.

## Development guardrails

1. No product can enter live checkout until seller, village origin, product details, compliance, price, stock, fulfilment coverage and image rights are verified.
2. Do not display invented prices, discounts, stock, ratings, reviews, seller names, testimonials, delivery promises, franchise fees or earnings.
3. Keep seed records visibly distinct from approved live listings.
4. Keep real customer and seller personal data server-side. Never store it in browser localStorage.
5. AI outputs remain suggestions until verified; consequential approvals require a human reviewer.
6. Every order, payment, refund and settlement must be auditable and idempotent.
7. Every branch and deployment must be tested; a static success page is not a transaction-ready marketplace.


## Frontend experience v1.0

- Hindi-first responsive public website with keyboard and browser-native voice search.
- Home, three division landing/browse pages, category filters, search, 55 district pages and source-record product details.
- Customer, producer, seller, local partner, franchise and operations workspaces with nested pages.
- Visible AI assistance centre, keyboard shortcut help and speech read-out where the browser supports it.
- District-specific regional visual skins across workspaces; selected district is saved only as a non-sensitive interface preference.
- PWA manifest and conservative service-worker cache for static UI files and the catalogue after it is first fetched.
- Product reference cards deliberately use category illustrations rather than unverified exact-SKU seller photographs.

### Routes
- \`/#/\` Home
- \`/#/browse/village-origin\`, \`/#/browse/local-food\`, \`/#/browse/arts-crafts\`
- \`/#/districts\`, \`/#/district?name=...\`, \`/#/product/...\`, \`/#/search?q=...\`
- \`/#/producers\`, \`/#/verification\`, \`/#/franchise\`, \`/#/apply/producer\`, \`/#/apply/partner\`, \`/#/apply/franchise\`
- \`/#/workspace/customer/...\`, \`/#/workspace/producer/...\`, \`/#/workspace/seller/...\`, \`/#/workspace/partner/...\`, \`/#/workspace/franchise/...\`, \`/#/workspace/ops/...\`
- \`/#/ai\`, \`/#/help\`, \`/#/about\`, \`/#/policies\`, \`/#/workspaces\`

### Technology choices
- Lightweight static HTML/CSS/JavaScript; no frontend framework or build step required.
- Responsive CSS with accessible semantic links/forms/buttons.
- Browser Web Speech API when available; keyboard search and standard navigation remain available as fallbacks.
- Web App Manifest + Service Worker. The service worker caches the static application shell and caches the catalogue after it is fetched.
- Source JSON remains a reference dataset, not a live product or offer API.

### Demo and safety boundary
- Login/authentication, data submission, seller verification, live prices, stock, cart/checkout, payments, COD, order, delivery, notifications, franchise contracting and AI model APIs are not connected.
- Application forms are local visual demonstrations and do not submit or store entered personal information. Do not enter real identity, bank, phone or confidential documents.
- No verified seller/product photo is implied by an illustration or a source record.
- The old \`gramsetu/index.html\` image-operations dashboard remains a separate application and must not be overwritten.


---

## Experience v2 main merge and deployment checkpoint — 11 December 2026

**PR:** [#2](https://github.com/manish91082-coder/manish91082-coder.github.io/pull/2) · merged  
**Main merge commit:** `2b10aafef54e438c663d466d459cbc8bd654de33`  
**GitHub Pages deployment:** [run 48818584412](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48818584412) · success  
**Main-branch browser QA:** [run 48818586853](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48818586853) · **22/22 passed**  
**Artifact:** [gramsetu-marketplace-browser-qa · ID 16539597322](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48818586853/artifacts/16539597322) · expires 25 December 2026.

### Public deployment verification
After the Pages deployment job reported success, public fetch of the marketplace URL and the new `experience.css`, `experience.js` and `image-review-manifest.json` assets succeeded. The merged main browser suite then passed all 22 tests. The browser suite tests the checked-out main snapshot through a local Pages mirror, whereas the separate GitHub Pages workflow confirms deployment; these are recorded as distinct evidence.

### What is now on main
- Experience v2 is merged and deployed under `gramsetu/marketplace/`.
- Six role workspaces and all their tabs have populated, responsive, product-style demonstration screens.
- District-specific UI themes, default Ujjain selection, usable dropdowns, local-only demo forms, tables, checklists, timelines, modals and interaction feedback are present.
- Operations has Image QA / Preview Only and Design / Settings tabs.
- 28 SKU-matched WebP assets are loaded and tested in the Operations review gallery. Every candidate remains `rights_status=PENDING_REVIEW`; human-approved = 0 and production-eligible = 0. None is authorised for consumer listings or advertising.
- The legacy image-operations dashboard and the image pipeline were not changed.

### Release boundary and next step
This is a production-style **frontend simulation**, not live commerce or production readiness. Login, server-side applications, seller KYC/verification, live seller pricing/stock, cart, checkout, payment, orders, courier, notifications and AI backends remain disabled.

**Next execution: P2-004 — manual accessibility acceptance, owner UX review and physical-device/WebKit validation.** Review the Axe scan results, screen-reader labels, keyboard order, contrast, Devanagari, reduced motion and touch targets; capture owner feedback on final visual hierarchy and Hindi terminology. Keep `production_ready=false`.


---

## Legacy hosted image integration and visual audit — 11 December 2026

**PR #3** is merged to `main` at `a03d865ea67ce44e6db3294cb7f5f55a5eee19a1`. The published marketplace remains at:

https://manish91082-coder.github.io/gramsetu/marketplace/

The source inventory is `legacy-hosted-image-manifest.json`: 584 unique previews referenced by the old candidate-preview HTML, all with exact GitHub files present; 579 match current catalogue SKUs and five unmatched IDs remain Operations-only. The 155 image references found in the older `gramsetu/index.html` are within this 584-image set.

The storefront now renders the SVG logo, agreed palette, home photo stage, three photographed divisions and exact SKU-matched images in product/category previews. Operations has a searchable, filterable, paginated 584-image review gallery and per-image source/rights detail.

**Verification:** GitHub Actions main browser run 48846461824 passed 26/26 desktop/mobile Chromium tests. GitHub Pages deployment run 48846458665 completed successfully. A direct public page fetch from the verification runtime timed out, so deployment success and browser-mirror acceptance are recorded as distinct evidence.

**Do not overstate image verification:** presence in old HTML and GitHub verifies legacy hosting and source reference only. It does not prove ownership/licence or seller authenticity. All 584 remain preview-only; seller-photo-verified = 0. Five unmatched legacy SKU images are not mapped to unrelated products. The separate 28-image QA queue retains its prior rights-pending Operations-only status.

The old `gramsetu/index.html` image-operations dashboard and its pipeline are unchanged. Login, seller onboarding, live offers, checkout, payments and backend commerce remain disabled.


---

## Five-role registration frontend — 12 December 2026

The Join GramSetu hub now exposes five separate registration journeys:
1. Producer / maker
2. Seller / shop / distributor
3. Local service / collection / fulfilment partner
4. Independent delivery rider / fleet
5. Franchise / regional operator

Every route has a five-step wizard, role-specific activity/capacity questions, district selection, required-field validation, multi-selects, evidence-readiness checklist, purpose/accuracy/approval-boundary consent, a complete field-by-field review and a versioned masked payload preview.

### Routes
- Public: `#/apply/producer`, `#/apply/seller`, `#/apply/partner`, `#/apply/delivery`, `#/apply/franchise`
- Workspace: Producer Application, Seller Business Registration, Partner Registration, Delivery Partner Registration and Franchise Application tabs.

### Field/data contract
See:
- `registration-payload.schema.json` — JSON Schema 1.1, five application types, shared nested objects and role-specific profile requirements.
- `REGISTRATION-FORM-DATA-CONTRACT-v1.0.md` — field inventory, database mapping, privacy boundaries and migration status.
- `registrations.js` — wizard rendering, field validation, conditional requirements, review and masked payload builder.

The schema has 64 role-specific profile properties, all represented by the forms. The total frontend field inventory is 87 unique keys. Partner vehicles are a multi-select array; motor-vehicle compliance fields are conditional on a delivery vehicle choice. A Franchise PINCODE territory requires the Step-4 `requested_pincodes` field, separate from the applicant's operating-site pincode.

### Acceptance
- GitHub Actions run [48952114016](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48952114016): **46/46 passed**, desktop + mobile Chromium emulation.
- Artifact: [16606938575](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48952114016/artifacts/16606938575), expires 26 December 2026.
- Tests validate five public routes, five-step form completion, field-by-field review, required nested payload data, masked contact values, no non-GET/HEAD submission, partner multi-vehicle arrays, delivery compliance conditions and franchise PINCODE requirements.

### Important data boundary
The forms currently produce only an in-memory `DRAFT_PREVIEW_ONLY` payload. They do not POST data, save to local storage, create applicant records or upload documents. The live intake database migration `db/proposed/0004_registration_intake.sql` remains proposed and unapplied. Neon `marketplace-schema-dev` contains applied migrations 0001-0003 but has no registration intake/review tables yet. Secure authenticated intake, RLS-backed review, private document storage and controlled status-transition RPCs are separate backend/security milestones.

Do not collect real Aadhaar/PAN/bank data or private identity documents in this frontend demo. Do not describe a preview as an approved seller, partner, delivery operator or franchise.

---

## Five-role registration frontend — main release (12 December 2026)

PR #4 merged: https://github.com/manish91082-coder/manish91082-coder.github.io/pull/4
Main code SHA: c9f3041e2a127b166bda4fc88d607f46421b7bb1
Marketplace: https://manish91082-coder.github.io/gramsetu/marketplace/

Five public entry points:
- Producer: #/apply/producer
- Seller: #/apply/seller
- Local Partner: #/apply/partner
- Delivery Partner: #/apply/delivery
- Franchise: #/apply/franchise

Each has a five-step Hindi-first wizard, validation, role-specific activity/capacity questions, evidence readiness, consent, full review and masked schema preview. The Join hub and workspace tabs link to all five.

Field contract: 87 unique frontend field keys, 64 role-specific profile properties and JSON Schema gramsetu-registration/1.1. Multi-select choices serialize as arrays; 55-district service-area controls are searchable; vehicle compliance and Franchise PINCODE fields are conditional.

Verification: main run 48954320850 passed 46/46 desktop/mobile Chromium tests; artifact 16608527137 expires 26 December 2026. Pages deployment 48954319426 succeeded.

Database boundary: migration sources 0001-0003 match the Neon development ledger. Proposed migration db/proposed/0004_registration_intake.sql is not applied. UI creates only an in-memory DRAFT_PREVIEW_ONLY payload: no POST, localStorage, database write, applicant record or document upload.

## Zero-cost public-site verification checkpoint — 12 December 2026

- Hard policy: no paid browser automation, paid API, paid hosting, paid runner, or metered third-party service for GramSetu. TinyFish and other paid browser services are not part of this project.
- Use the canonical public GitHub repository, GitHub Pages, and standard GitHub-hosted Actions runners only. Keep runner label `ubuntu-latest`; never use larger runners. Standard GitHub-hosted runners in public repositories are free according to GitHub documentation: https://docs.github.com/en/actions/concepts/billing-and-usage and https://docs.github.com/en/billing/concepts/product-billing/github-actions.
- Verified main source head before this documentation/workflow update: `42302849780792029b2d24e5570ac6144f7370e3`.
- Main browser acceptance run `48972352026`: SUCCESS, 48/48 (24 Desktop Chromium + 24 Mobile Chromium). The 58-route traversal also checks uncaught JavaScript page errors; none occurred.
- QA artifact `16615369865`: Desktop Axe report covers 12 routes / 0 violations; Mobile Axe report covers 12 routes / 0 violations. Both JSON files inspected.
- GitHub Pages deployment run `48972350350`: SUCCESS on the same source SHA.
- Existing workflow `.github/workflows/gramsetu-marketplace-browser-e2e.yml` tests a checked-out source snapshot using a local Pages mirror.
- New workflow `.github/workflows/gramsetu-marketplace-live-pages-e2e.yml` triggers only after the normal Marketplace Browser QA workflow completes successfully. It checks GitHub Actions API read-only for a successful Pages deployment matching the exact same SHA, then smoke-checks the real public URL and runs the full Desktop + Mobile Playwright + axe-core suite against the deployed site.
- The live workflow uses `contents: read` and `actions: read` only, no secrets beyond the ephemeral default read token, no third-party paid services, and seven-day artifact retention.
- The initial live public-site run is expected after the next exact-head main browser-QA completion; inspect terminal status and artifact before declaring direct live-browser QA complete.
- Continue zero-cost-only implementation and verification for all subsequent frontend, content, catalogue, asset, integration and QA work.
- Frontend remains a preview, not production commerce. Forms are `DRAFT_PREVIEW_ONLY`; no POST, localStorage or database writes; rights-cleared images = 0; seller-photo verified = 0; production-eligible = 0; `production_ready=false`.
- Remaining gates: physical Android/iOS, WebKit/Safari, screen-reader/manual assistive-technology review, authenticated intake backend, RLS/privacy/security, private evidence handling, retention/deletion, seller verification and operational sign-off. Migration 0004 remains proposed/unapplied. Do not touch `gramsetu/index.html`, V7 image workflows/manifests or Neon.


## Current active checkpoint — 12 December 2026

- P2-004 frontend acceptance remains complete; live published-site run [48973072640](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48973072640) passed 48/48 on SHA `171c1e80c9338fbb1c74fe2b598a01617e9a83d1`. Its exact-SHA deployment run [48972841421](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48972841421) succeeded. Both live Axe reports cover 12 routes each with zero violations.
- P2-005 extends product discovery correctness: 48-result paging for browse/search/district pages, division and district filters in global search, filter preservation through paging, and exclusion of service-only MP-0030 from product listings.
- Exact-head P2-005 QA and deployed-site revalidation are pending. Source-mirror and direct live Pages browser workflows are separate evidence layers.
- Seed records remain references, seller/image rights are not verified, applications are preview-only, and no orders or payment are enabled; `production_ready=false`.


## P2-005 product discovery completion — 12 December 2026

- Accepted code SHA: `5abc6c5f6e0a175f63f98263936300e5fab45efc`.
- Source Browser QA [48977357603](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48977357603): 54/54 pass; artifact 16617758948.
- Pages deployment [48977356063](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48977356063): success.
- Direct live Pages Browser QA [48977357567](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48977357567): 54/54 pass; artifact 16617794502.
- Desktop and Mobile Axe: 12 routes per viewport, zero violations. Live exact-SHA deployment and public asset checks passed.
- New storefront features: pagination across browse/search/district results; division and district filters in global search; preserved query/category/district across navigation; product-only selector excluding service-only MP-0030 from product display while preserving the data record.
- Remaining release gates unchanged: no real registration storage/submission, seller approval, order/payment/fulfilment, or production image-rights claims; `production_ready=false`.
- Next focus: P2-006 catalogue taxonomy and locality semantics, with provenance-first normalization.


## P2-006 catalogue locality semantics — implementation checkpoint — 12 December 2026

- Corrected the district directory spelling `Narsingpur` to `Narsinghpur` without changing its 55 entries or product source rows.
- Added explicit locality scope labels for exact district, cluster, regional, multi-locality, pending-confirmation, multi-maker bundle and other locality references. The raw location value stays visible; no automatic crosswalk or geography inference was added.
- District pages/counts and district filters explain exact-name matching. Zero exact-match rows do not imply no products or producers in an area.
- Product detail now shows source record name and evidence note where present; direct source links remain conditional on an actual URL.
- New regression tests added; exact-head browser/live Pages acceptance pending.

## P2-006 regression-test locator correction — 12 December 2026

- First exact-head source run [48979091104](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48979091104) and direct live run [48979091102](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48979091102) both failed only the same new district test on Desktop and Mobile. Result: **56 passed / 2 failed** on each 58-test run.
- The five-card Narsinghpur district assertion passed. The next assertion `locator('[data-product-id="MP-0031"]')` matched both the product-card article and its nested product-art anchor, causing Playwright strict-mode ambiguity. This was a test selector defect; the product card itself was present and visible.
- Scoped the selector to `.product-card[data-product-id="MP-0031"]`. No application code or catalogue data behavior changed in this correction.
- Both source and live Axe artifacts for the failed run were inspected: Desktop and Mobile each audited 12 routes with zero violations. Exact-head source QA, Pages deployment and direct live QA must be repeated on the corrected SHA; the 56/58 runs remain failed evidence, not acceptance.

## P2-006 locality semantics — accepted 12 December 2026

- Accepted SHA `af125e3c5a778fd2d9cf69cefb4ce8675747d7c4`.
- Source Chromium run [48979773823](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48979773823) SUCCESS; live Pages run [48979773788](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48979773788) SUCCESS; Pages deployment [48979772609](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48979772609) SUCCESS.
- Scope: 29 Playwright scenarios in each of Desktop and Mobile Chromium. Source artifact 16618353495; live artifact 16618797486.
- Source and live Axe reports: 12 Desktop routes / zero violations and 12 Mobile routes / zero violations.
- Narsinghpur spelling corrected in district directory; 55 entries retained. Locality scope is explicit without rewriting raw product location or inferring origin.
- Production boundaries unchanged: `production_ready=false`.

## Madhya Pradesh administrative master data — feature-branch acceptance

The feature branch `gramsetu-mp-master-data-compact-dashboard-v1` adds `mp-administrative-master-v1.json` (LGD snapshot 07Dec2026): 55 districts, 313 development blocks and 445 sub-districts/tehsils. It is connected to Ops/Admin Master Directory, Franchise, Producer, Seller/Product Owner, Partner, Customer and all five registration journeys.

Exact-head source QA: run [49125151666](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49125151666), 106/106 Desktop + Mobile pass; Axe 19 routes per viewport / zero violations. All 55 district-to-block/tehsil mappings are browser-compared in Owner/Admin and Franchise. Ujjain and Madhya Pradesh are defaults; child lists are populated but not preselected. No origin, territory or serviceability claim follows from location selection.

This is feature-branch acceptance, pending PR merge and exact-SHA live Pages verification. It remains a preview with session-only dashboard actions, no authenticated backend or production transactions.


## MP administrative master and compact role dashboards — live release

PR [#10](https://github.com/manish91082-coder/manish91082-coder.github.io/pull/10) merged as `1dfc82031e7ea0f4858e00f09c220df2efc1b5a1` and is live at https://manish91082-coder.github.io/gramsetu/marketplace/.

- Versioned LGD snapshot: 55 Madhya Pradesh districts, 313 development blocks and 445 sub-districts/tehsils (state code 23; snapshot 07Dec2026).
- Connected to Ops/Admin Master Directory, Franchise, Producer, Seller/Product Owner, Partner/Delivery, Customer and all five registration journeys.
- Madhya Pradesh and Ujjain are safe initial defaults; child lists populate from the selected district but are not auto-selected as the applicant's personal or business location.
- Compact role dashboard and public layout checks include responsive overflow, readable minimum master-table text, card/heading density and mobile toast/navigation separation.
- Main source [49129512941](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49129512941) and live Pages [49129512862](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49129512862): 106/106 Desktop + Mobile Chromium executions each; Axe 19 routes per viewport / zero violations. Pages deployment [49129511615](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49129511615) succeeded on the merge SHA.

This remains a static reference-data, session-only frontend preview. It does not make seller/origin claims, serviceability or territory allocations and does not create real applications, orders or payments. `production_ready=false`.


## Final compact marketplace + image-integrity release — 14 December 2026

Published storefront: https://manish91082-coder.github.io/gramsetu/marketplace/

PR #14 merged the whole-marketplace space-efficiency design; PR #15 merged the final image-decode quarantine. Main SHA: `b46ea5c551e20f3f8f86062573dc4233ffdbcc35`. Pages deployment [49354413731](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49354413731) succeeded. Main-source [49354418360](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49354418360) and live Pages [49354418428](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49354418428) each passed 124/124 Desktop + Mobile Chromium tests. Axe: 19 routes per viewport, zero violations in source and live.

The homepage now uses a single editorial three-division image stage, text-first division cards, compact trust/nav, category discovery and six source-backed product examples earlier. Product grid density is 6/8/9 Desktop columns and 2 Mobile columns; search is visible and horizontal overflow is absent.

Image ledger: 1,196 public products = 104 exact-SKU QA previews + 3 manual relevance previews + 1,081 category references + 8 generated illustrations; 45 undecodable originals quarantined; 108 active catalogue paths; zero missing candidates. Rights-cleared, seller-photo-verified and production-eligible remain zero.

Next: owner-led P2-004 real Android/iOS, Safari/WebKit and manual accessibility acceptance. This remains a preview frontend; no live commerce. `production_ready=false`.


## Current first priority — frontend-first completion

The project owner has explicitly set the complete, human-usable frontend as the first delivery goal. The canonical execution contract is [Frontend-First Completion Charter v1.0](./FRONTEND-FIRST-COMPLETION-CHARTER-v1.0.md). It supersedes the earlier suggestion to prioritize backend or procurement-model decisions first.

Current phase: **FE-00 — scope lock and repository reconciliation**. Complete the six connected workspaces, safe source-backed defaults, cross-role preview journeys, correct image states, accessible/responsive behavior and exact-head Desktop/Mobile QA before starting backend execution. The current published UI remains a preview; do not describe it as live commerce. Keep `production_ready=false`.


## Authoritative current execution — 15 December 2026

**Frontend-first is the first delivery goal.** The canonical charter is [FRONTEND-FIRST-COMPLETION-CHARTER-v1.0.md](./FRONTEND-FIRST-COMPLETION-CHARTER-v1.0.md); source inventory is [FRONTEND-ROUTE-ACTION-INVENTORY-v1.0.md](./FRONTEND-ROUTE-ACTION-INVENTORY-v1.0.md). The current UI is a substantial preview, not a fully integrated real-world frontend. FE-G01..FE-G14 remain open until evidence-based completion.

- Current main checkpoint after service-worker fix: `c71ad0254b046865a89aa829fc7aebe2ef5e1c78`.
- PR #19 merged: service worker cache `gramsetu-ui-v13-json-network-first`, mutable marketplace JSON revalidation and offline fallback.
- Source Desktop + Mobile Chromium run [49513649859](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49513649859): SUCCESS, 130 total test passes; artifact [16865463089](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49513649859/artifacts/16865463089).
- Live Pages exact-merge-SHA QA [49514653053](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49514653053) must be checked before claiming public release verification.
- Six workspaces / 46 tabs exist, but duplicate workspace renderer ownership, disconnected role/Operations demo state, missing cart/checkout preview and incomplete control-by-control acceptance remain P0.
- Current image index is 1,196 public references: 98 exact-SKU QA previews, 3 manual-review previews, 1,077 category-reference candidates and 18 generated illustrations; 102 active paths, 51 decode-rejected originals quarantined. Rights-cleared = 0, seller-photo-verified = 0 and production-eligible = 0.
- Backend, database, auth and live commerce are deliberately sequenced after frontend acceptance; `production_ready=false`.

The older historical P2-004/front-end-complete paragraph above describes the previous UI release's automated test scope only. It is **not** the current project-completion status or next execution instruction.


## Authoritative frontend checkpoint — 15 December 2026 (PR #23 + PR #24)

This section supersedes older execution notes that predate the shared journey and customer Cart Preview merges.

- **Canonical repository:** `manish91082-coder/manish91082-coder.github.io`; application `gramsetu/marketplace/`.
- **Current main SHA:** `c2072f79626242a0964fec35c44621b341982f60`.
- **PR #23 shared journey:** merged at `4a1c847e78442e919b63e104dc3b604bfffbb858`; exact-head run [49519518946](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49519518946) passed 136/136 Desktop + Mobile Chromium tests; artifact [16867303620](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49519518946/artifacts/16867303620).
- **PR #24 Customer Cart Preview:** [merged PR](https://github.com/manish91082-coder/manish91082-coder.github.io/pull/24), branch head `b43962e49c7549a351ca38e416284f5f47a96679`, merge SHA `c2072f79626242a0964fec35c44621b341982f60`. Exact-head run [49525193777](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49525193777) passed 138/138; artifact [16871980193](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49525193777/artifacts/16871980193).
- **Merge-SHA Pages deployment:** [run 49526329518](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49526329518) SUCCESS on exact SHA `c2072f79626242a0964fec35c44621b341982f60`.
- **Exact-main source QA:** [run 49526332487](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49526332487), SUCCESS with 138/138 passed; artifact [16870899790](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49526332487/artifacts/16870899790).
- **Exact-deployed-live Pages QA:** [run 49526332646](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49526332646), exact deployment and public asset smoke-check passed; Desktop + Mobile browser suite was SUCCESS with 138/138 passed; artifact [16872890172](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49526332646/artifacts/16872890172).
- **Current frontend surface:** 6 workspaces / 47 tabs (Customer 6, Producer 7, Seller 8, Partner 8, Franchise 6, Operations/Admin 12); 20 public/dynamic route families; 5 five-step registration journeys; MP administrative master 55 districts / 313 blocks / 445 sub-districts.
- **Cart boundary:** catalogue reference IDs + requested quantities + district/block/sub-district preference only, in browser `sessionStorage`; separate from wishlist; no authorised offer/price/live stock/serviceability, no reservation, no actual order or payment. Review is explicitly `DEMO ORDER PREVIEW · NOT SUBMITTED`.
- **Next execution:** connect cart references into the PR23 shared session-only journey; implement Customer event timeline/tracking/cancel/return/support; then complete Producer/Seller and Partner/Franchise/Operations workflows and all-controls matrix.
- **Never enable:** backend/API/DB writes, authentication, real registration/KYC intake, live price/stock/serviceability, checkout/payment, actual order, payout/refund, courier, notification or production AI in this frontend phase. Keep `production_ready=false`.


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
- Five registration journeys; MP LGD 55 districts / 313 blocks / 445 sub-districts; 17 public/dynamic route families. Frontend completion remains unaccepted; `production_ready=false`.
- Do not start backend/API/database/auth/real KYC/live price/stock/serviceability/orders/payments/refunds/notifications/courier or production AI until FE-G01..FE-G14 are accepted. Preserve `gramsetu/index.html` and V7 image-operations workflows.


## Parallel delivery update — 17 December 2026

The historic frontend-first restriction above is superseded only for the new isolated development increment. Frontend image work and the Neon registration backend now proceed in parallel on `gramsetu-parallel-delivery-20261217`; `main` remains unchanged. Neon migrations 0004–0006 are applied only to `marketplace-schema-dev`. The optional registration flow appears only under `?gs_backend=staging` on the exact marketplace route and accepts fictional test data only. The ordinary public experience remains preview-only.

Product cards use `product-image-manifest-v2.json`: 133 exact-SKU source candidates, 1 disclosed AI concept and 1,062 image-pending records. Category/cross-SKU image fallback is disabled for product cards. The intended image output is 720×540 WebP (4:3), but normalized binary outputs and OCR review remain pending. No image has been newly rights-cleared or production-approved. Keep `production_ready=false`.


## PR #47 parallel delivery checkpoint — 17 December 2026

Feature branch `gramsetu-parallel-delivery-20261217` passed exact-head browser QA: **182 Chromium desktop/mobile tests + 6 WebKit tests** in run [50059664263](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50059664263). Exact-SKU image normalization/publisher run [50059664118](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50059664118) also passed.

The feature branch contains 66 unique 720×540 WebP exact-SKU staging previews. Manifest: 1,196 catalogue records, 66 exact previews, one AI concept and 1,129 pending. Normalizer: 70 review outputs, 63 automatic rejects/failures and four additional manual holds. No category/cross-SKU fallback. Rights-cleared, production-eligible and main-published counts remain zero.

Neon development migrations 0001–0007 and force-RLS/privilege audit pass; email OTP and fictional registration RPC behavior remain untested. Public registration and production commerce remain disabled. `production_ready=false`.

PR #47 remains draft. Next: sync feature history with main without merging, rerun exact-head CI, complete OTP/RPC behavior tests, owner device/screen-reader/Hindi acceptance and image-rights review.


## PR #47 synchronized checkpoint — 17 December 2026

Feature branch `gramsetu-parallel-delivery-20261217` is synchronized with current main `1839676b3c22fd730c07df63256f8748e64b4bed`, has zero commits behind and 55 ahead. Synced merge commit `4b5a68367569ee059001d4fa276ac38be6dfae50`; latest continuity/status checkpoint commit `e6eff6039db4b372370db62960da797cf0f7e552`.

Synced-head browser run [50062702446](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50062702446) passed **182 Chromium desktop/mobile tests + 6 WebKit tests**. Normalizer/publisher run [50062702453](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50062702453) passed.

The contact sheet contains 70 normalized review artifacts, including four manual holds; it is not the approved storefront gallery. The feature branch has 66 unique 720×540 WebP exact-SKU staging previews, one AI concept and 1,129 pending products. The 70 normalized outputs include 63 automatic rejects/failures and four manual holds. Rights-cleared, production-eligible and main-published counts remain zero.

Neon development migrations 0001–0007 and force-RLS/privilege audit pass; OTP and fictional registration RPC behavior remain untested. PR #47 remains draft and unmerged. `production_ready=false`.

Remaining gates: authorized OTP/RPC behavioral tests, physical device/screen-reader/Hindi owner acceptance, source-rights review, and V7 Code Preflight on the exact current main SHA before the fresh bounded V31 10-SKU image-discovery canary. Do not dispatch the historical paused retry trigger or enable production commerce.


## Exact application-head checkpoint — 17 December 2026

The latest PR #47 application code head `c276ce059918eeab1673abce6067f5f25b2aabed` passed [browser QA #50064612556](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50064612556): 182 Chromium desktop/mobile tests and 6 WebKit tests. The image normalization run [#50064612608](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50064612608) also passed.

Current feature-only image state: 1,196 catalogue products; 133 exact-SKU source candidates; 66 unique 720×540 WebP exact-SKU staging previews; 70 total normalization review outputs; 63 automatic rejects/failures; four manual holds; one separate AI concept; 1,129 image-pending products. All 66 previews remain rights-review pending. Rights-cleared, production-eligible and published-to-main counts are zero. No category or cross-SKU fallback is used on product cards.

Neon dev branch migrations 0001–0007 and the live RLS/privilege audit pass. Both registration tables are FORCE-RLS protected; direct authenticated intake writes and anonymous reads/submissions are denied. The email OTP and fictional registration RPC behavioral roundtrips have not run; the tables remain empty. Public registration, KYC, profiles, seller activation, live commerce, payment and fulfilment remain disabled.

PR #47 remains draft and unmerged. Source-browser QA is not deployed-origin QA: the Live Pages workflow has main-push/workflow-dispatch triggers only. Keep `production_ready=false` pending live-origin QA, exact-main V7 preflight, Neon behavioral tests, owner device/screen-reader/Hindi acceptance and image-rights clearance.


## Neon dev behavioural check — 17 December 2026

A rollback-only synthetic test on the isolated `marketplace-schema-dev` branch passed: registration RPC submission, idempotency replay, applicant-only visibility, `VERIFIER` access, append/read review event, direct-write denial, anonymous-read denial and review-event UPDATE/DELETE denial. The transaction was fully rolled back and counts returned to zero. This is database behavioural evidence, not email OTP evidence or real-user acceptance. Email OTP still needs an authorised QA mailbox. Production remains disabled and untouched.





## 2026-12-17 Neon Auth staging incident: diagnosis and correction

**Observed UI error:** `Failed to retrieve user session` in the staging auth status banner after account creation/login. The screenshot's six-digit OTP is treated as exposed and must not be reused; request a fresh code for the next owner test.

**Root cause:** `backend.js` imported `@neon/neon-js@0.10.3/supabase`. The Supabase compatibility adapter calls Better Auth `signUp.email()` and then insists on immediately retrieving a session. This branch has mandatory email verification, so a newly registered user is not supposed to have a session until the verification step is complete. The adapter converted this expected pending-verification state into `Failed to retrieve user session`. The old `verifyOtp({ type: "email" })` mapping was also the passwordless email-OTP sign-in path, not the signup email-verification API.

**Feature-branch correction committed:**
- Import the default/native Better Auth client from `https://esm.sh/@neon/neon-js@0.10.3` rather than the `/supabase` subpath.
- Use `auth.signUp.email({ email, password, name })`; signup success does not require an immediate authenticated session.
- Use `auth.emailOtp.verifyEmail({ email, otp })` for the sign-up verification code.
- Use `auth.signIn.email({ email, password })` for password login.
- Normalize `getSession()` as the native `{ user, session }` object, rather than expecting the Supabase nested session shape.
- Add a Playwright regression assertion for the native auth adapter, correct OTP verification method and session shape.

**Commits:** implementation `f8b477fe674d91d30c7bd3f4792b6a649cc4a361`; regression test `d962e2ebd3a212657cf4ac13fd29baa91dc4086c`. These are isolated feature-branch commits only. PR #47 remains draft/unmerged and production `main` is unchanged.

**Configuration findings:** Neon Auth's exact stable Vercel origin was already trusted; email/password sign-up and required OTP verification are enabled. The auth endpoint's last-24-hour log query returned no records. Neon uses its shared mail provider (`auth@mail.myneon.app`). The provider's administrative test-email endpoint explicitly rejects the shared provider with `INVALID_EMAIL_PROVIDER_TYPE`; that test endpoint is unsupported and does not establish a mail-delivery failure or prove an OTP reached the mailbox. Actual owner mailbox delivery and browser verification remain pending.

**Verification state:** Neon development branch only; registration tables remain empty (0 intake, 0 review-event rows). Real OTP, login/session restoration and fictional registration submission still require an owner-driven browser test after the Preview serves the patched commit. Never ask for or record the password or OTP. Do not submit real personal, identity, bank or document data. Production Neon remains untouched and `production_ready=false`.


## Native Neon Auth fix — regression QA passed; Preview OAuth authorization pending (17 Dec 2026)

- Corrected staging Auth adapter/API in `gramsetu/marketplace/backend.js`: native Neon Better Auth client; `signUp.email`; `emailOtp.verifyEmail`; `signIn.email`; native `{user, session}` parsing. The old Supabase compatibility adapter incorrectly demanded an immediate session while signup email verification was still pending.
- Added Playwright regression test: `Neon staging Auth uses native Better Auth email-verification semantics`.
- Exact feature-head browser QA run [50103999294](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50103999294) completed SUCCESS. Job: Chromium desktop + mobile acceptance. Browser artifact [17140447277](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50103999294/artifacts/17140447277).
- Exact feature-head image normalization run [50103999165](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50103999165) completed SUCCESS. Review artifact [17141305704](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50103999165/artifacts/17141305704). This remains review-only, not image rights approval.
- Current branch head: `b99e295bf1e43d49ed00ed8c20b70c66e21db88e`; 91 commits ahead, 0 behind unchanged production `main` `1839676b3c22fd730c07df63256f8748e64b4bed`.
- The stable Preview alias still points to deployment `dpl_4dTCpQrMmKA2u2Q5qXSULgYAaMRQ` built from old app SHA `91cde54a425ce97bdb19792ced3847d5038a789a`. New API Git deployments fail `git_info_fail` because Vercel's team/account has no GitHub Login Connection / linked project. Attempts did not alter the stable alias.
- Owner action: open [Vercel Account Authentication Settings](https://vercel.com/account/settings/authentication), sign into the Vercel account owning `gramsetu-qa-preview`, connect GitHub account `manish91082-coder`, complete OAuth consent, and ensure the Vercel GitHub App has access to repository `manish91082-coder/manish91082-coder.github.io`. Do not share tokens, passwords or OTPs in chat.
- After authorization: create/reuse the Git-linked preview for `gramsetu-parallel-delivery-20261217`, deploy current HEAD as Preview, verify `backend.js` returns the native Auth implementation, then assign the stable QA alias only after smoke tests pass.
- Neon dev branch remains isolated. Registration intake/review rows = 0. Actual owner OTP/browser login/session restoration and fictional registration E2E remain pending. `main` unchanged; PR #47 draft/unmerged; `production_ready=false`.



## New Git-connected staging Preview — 17 December 2026

GitHub authorization is now active for Vercel team `manish91082-1603`; Vercel resolves the GitHub namespace `manish91082-coder` and the canonical repository. A separate Git-linked Vercel project `gramsetu-marketplace-preview` (`prj_ZVmZKHnX6QPj1g39qA25X4LuExZ9`) was created. It is isolated from the pre-existing `gramsetu-qa-preview` project and from production Pages/main. The project repository root is preserved so GramSetu remains under `/gramsetu/marketplace/`; a first root-directory misconfiguration that exposed the repository-root Ghost Hunter page was corrected before the owner QA alias was assigned.

Current owner QA alias: https://gramsetu-marketplace-preview-manish91082-1603.vercel.app/gramsetu/marketplace/
Producer staging route: https://gramsetu-marketplace-preview-manish91082-1603.vercel.app/gramsetu/marketplace/?gs_backend=staging#/apply/producer

The alias `gramsetu-marketplace-preview-manish91082-1603.vercel.app` is assigned to READY Vercel deployment `dpl_GFcmR8nV2tFryn9CAXLmz5QDCxXT`, built from feature branch `gramsetu-parallel-delivery-20261217`, commit `debe3e7bc2e0c133abb0286a4a4e470b42e1a043`. The deployed Hindi marketplace HTML, `backend.js`, `experience.js`, `styles.css`, product-image manifest and registration schema were independently fetched and returned HTTP 200. Deployed `backend.js` contains native Neon Better Auth APIs (not the Supabase compatibility adapter), the `/gramsetu/marketplace/` path guard, and the exact new staging-origin allowlist.

Neon development branch `br-fancy-credit-bitdm3xt` now includes the exact owner QA origin in Better Auth trusted origins and Data API CORS:
`https://gramsetu-marketplace-preview-manish91082-1603.vercel.app`.
Existing GitHub Pages and historical QA origins were retained; no wildcard origin was added.

Exact feature-head browser QA run `50109457010` and image normalizer run `50109456937` are in progress. Prior native-Auth correction run `50103999294` and normalization run `50103999165` both passed. Do not record the newer runs as passed until terminal. Actual owner OTP delivery, sign-in, session restore/sign-out and one fictional registration RPC test are still pending owner browser action.

PR #47 stays DRAFT / UNMERGED. Current main SHA `1839676b3c22fd730c07df63256f8748e64b4bed` remains untouched; current feature branch is 98 commits ahead and 0 behind. No production Pages domain, production Neon branch, public registration, KYC, payments, orders or fulfilment were activated. `production_ready=false`.


## Owner staging login and Neon session verification — 17 December 2026

The owner completed password login in the isolated GramSetu Producer staging UI. Browser tab content shows the authenticated-session label and `Staging login सफल।`; this matches the owner screenshot. No password or OTP is stored in project files.

**Independent Neon development-branch read-only verification** (`wild-glitter-21378769` / `br-fancy-credit-bitdm3xt`):
- Auth user rows: 2 total; verified user rows: 1.
- Password accounts: 2.
- Sessions: 2 total; active unexpired sessions: 2; sessions created in the last 30 minutes: 2.
- Recent sessions associated with verified users: 2; verified users with a recent session: 1.
- Latest session timestamp: `2026-12-17T17:15:39.467Z`; expiry: `2026-12-24T17:15:39.467Z`.
- Neon Auth logs query returned 0 records in the selected last-hour window; this is not treated as proof of no auth activity.
- Registration intake rows: 0; registration review-event rows: 0.
- Both registration tables have RLS and FORCE RLS enabled.
- `marketplace.submit_registration(p_application_type text, p_form_schema_version text, p_intake_payload jsonb, p_consent_snapshot jsonb, p_idempotency_key uuid)` exists and is SECURITY DEFINER.
- Privilege checks: authenticated EXECUTE = true; anonymous EXECUTE = false.

**Interpretation:** Owner-facing login succeeded and Neon contains an active session associated with a verified test user. A deliberate page reload/sign-out/sign-in cycle remains part of final owner acceptance. The registration RPC has been structurally and privilege-checked but has not received a persisted test intake.

**Next owner step:** On the authenticated Producer form at `https://gramsetu-marketplace-preview-manish91082-1603.vercel.app/gramsetu/marketplace/?gs_backend=staging#/apply/producer`, submit exactly one clearly fictional test application using invented non-identifying details and the explicit staging consent. Do not upload files or real personal, identity, bank or address data. This browser submission tests the actual authenticated token, applicant ownership, idempotency key and restricted RPC path. Afterwards verify intake count = 1, applicant-only reads, reviewer permissions and anonymous/direct-write denials.

**Release boundary:** PR #47 stays draft/unmerged. Production `main` and production Neon were not touched. No real seller, listing, public profile, KYC document, payment or order was activated. `production_ready=false`.


## Staging registration draft persistence + fictional demo autofill — deployed 17 December 2026

**Owner problem:** Producer form was blank after reload/login although Neon Auth session remained active. Root cause was no draft persistence; the route wizard is re-rendered and its inputs are regenerated.

**Code and safety behavior (feature commit `91f1bc28ea3a029734515fd0063393c38fceeb87`):**
- Staging-only per-user browser-local draft storage, keyed by exact origin, Neon Auth user ID, application type and product context. 14-day expiry.
- Saves non-sensitive field values, current step and RPC idempotency key. Restores them after route re-render, reload and after authenticated session refresh.
- Excludes password, OTP/token, email, phone/mobile/WhatsApp, private address, identity/bank/document and consent values. Auth email is rehydrated from the current Neon session, not written to localStorage. Address field is reset to the fixed non-private staging placeholder.
- Failed submission keeps draft and idempotency key. Confirmed successful submission clears the draft and records only a local non-sensitive reference receipt to prevent an accidental duplicate.
- Adds a staging-only Test Data Toolkit with per-step demo fill, all-five-step autofill and clear-draft controls. The script uses obvious `DEMO TEST ONLY` values, never auto-submits, and never checks mandatory consent boxes.
- Draft restore, account scoping, sensitive-field exclusion, step persistence, demo fill, consent exclusion and clear-draft Playwright test added.
- User data drafts remain in this browser profile only; no server/Neon/GitHub draft sync.

**Deployment:** Git-linked Vercel Preview project `gramsetu-marketplace-preview` (`prj_ZVmZKHnX6QPj1g39qA25X4LuExZ9`). Deployment `dpl_CSVopxFJU6dNJYWuZmgwv8PsaW3g` is READY from exact feature SHA `91f1bc28ea3a029734515fd0063393c38fceeb87`. Stable owner QA alias `https://gramsetu-marketplace-preview-manish91082-1603.vercel.app` is now assigned to it. Live fetch checks: Hindi Producer staging page HTTP 200; `registrations.js` HTTP 200 and contains draft manager + autofill controls; `experience.css` HTTP 200 and contains draft toolkit styles.

**QA as of checkpoint:** Image normalization run `50120227829` = SUCCESS, review-only. Browser QA run `50120227845` remains IN_PROGRESS at `Run published-site acceptance tests`, with no failure reported as of this checkpoint. Do not report this browser run as green until it reaches a terminal SUCCESS. Deployment-specific smoke checks are complete. Stable alias was assigned despite the still-running browser job so the owner can use the feature; revert it to the previous verified deployment `dpl_GFcmR8nV2tFryn9CAXLmz5QDCxXT` if a concrete regression is found.

**Owner next action:** Hard refresh stable staging URL once (Ctrl+Shift+R), confirm login label, then use `सभी 5 चरण Auto-fill` for an entirely fictional test application. Review all fields, step backwards/forwards as needed (autosave is automatic), manually check all three mandatory consent boxes only after review, and submit once. It is not an approved seller profile or commercial onboarding. Do not enter real phone/address/Aadhaar/PAN/bank details or upload documents.

**Release boundary:** PR #47 remains draft/unmerged. Production `main` and production Neon untouched; `production_ready=false`. No public registration, real KYC, profile/listing, payment, order or fulfilment activated.


## Browser QA correction: isolate local draft harness from Neon origin security — 17 December 2026

Browser QA run `50120227845` reported 184 passed and 2 failed. Both failures were the new draft/autofill test on desktop and mobile: the test expected the toolkit panel on local Playwright origin `http://127.0.0.1:4173`, but the application correctly gates the real staging UI to the exact approved Vercel/GitHub origins. The failure is a test-harness origin mismatch, not a runtime failure on the deployed Vercel staging domain.

Correction:
- Added a separate explicit local-only draft QA mode requiring all three: a Playwright-injected `window.__gsRegistrationDraftTestScope`, loopback hostname (`127.0.0.1` or `localhost`), and exact staging query/path.
- This mode renders only the client-side draft/demo toolkit. It does not render Neon Auth controls, does not call `getStagingSession`, does not make `isBackendStagingEnabled()` true, and does not enable the registration RPC.
- Actual backend/auth submission still uses only `isBackendStagingEnabled()` and its exact allow-listed HTTPS origins.
- Playwright now explicitly asserts `isBackendStagingEnabled() === false` on loopback and verifies no Neon Auth/Data API/SDK network requests occur during draft/autofill tests.

The two failing tests were therefore caught by the intended origin guard. They are being rerun after this test-harness isolation correction. Keep stable owner staging alias on the deployed app only; PR #47 remains draft/unmerged; production main and production Neon remain untouched; `production_ready=false`.


## Owner-submitted Producer intake independently verified in Neon — 18 December 2026

Owner screenshot showed staging confirmation reference `865cbc39-0a74-457d-9475-097468697d76`. Read-only verification against Neon project `wild-glitter-21378769`, development branch `marketplace-schema-dev` (`br-fancy-credit-bitdm3xt`), database `neondb` confirmed:
- Exactly one row exists for that reference: application type `PRODUCER`, status `SUBMITTED`, schema `gramsetu-registration/1.2`.
- Applicant user FK resolves to an existing Neon Auth user with verified email.
- Exactly one distinct idempotency key and one intake row; no duplicate record for that idempotency key.
- All three mandatory server consent flags are true and the retained payload consent fields match the consent snapshot.
- One audit event exists: `REGISTRATION_SUBMITTED`.
- No review events, new organisations or seller listings were created by this intake. That is the correct pending-approval boundary.
- Registration intake and review-event tables have RLS enabled and FORCE RLS. Applicant/reviewer SELECT and scoped policies are present. Anonymous role does not exist on this Neon branch; the submit RPC ACL is only owner + authenticated, and is SECURITY DEFINER.
- Sensitive contact values were not copied into this continuity file. The record is the user's fictional staging test, not a production registration.

**Current test correction:** browser run `50122644307` had 184 passed and two failures. The new local draft test had omitted the required `representative_role=SELF` selection before trying to advance step 1. This was a test-fixture mistake: the live form correctly blocked navigation because the required role was missing. Added that field to the fixture and expanded matrix coverage to all five application types (producer, seller, partner, delivery, franchise), including demo autofill, required-step progression, step-5 reload restore, no-consent autoaccept, local-only persistence and zero Neon network calls.

Keep live staging application intact. Do not delete or re-submit it. PR #47 stays draft/unmerged; production main and production Neon unchanged; `production_ready=false`.
