# GramSetu Experience v2 — Implementation and Release Plan

**Workstream:** Consumer marketplace frontend  
**Branch:** `gramsetu-marketplace-experience-v2`  
**Base:** `main` at `c5f6cd1f1a60fb9e7a7b0c22d60ca0b6341fbc4f`  
**Target:** Production-style, populated, mobile-first interactive frontend simulation before backend work.

## Product styling baseline

The experience retains the owner's approved v1.0 design tokens and their roles: Constitution Blue `#173F6B`, Forest Green `#176B45`, Leaf Green `#55A66B`, Saffron `#E99A32`, Ivory `#FFFDF7`, Soft Neutral `#F3F6F4`, Charcoal `#1C2B31`, Muted Grey `#65747B`, Food Accent `#B85B35`, Arts/Craft Accent `#7656A5`. Regional themes remain district-sensitive and are not used as authenticity or serviceability claims.

## Experience v2 implementation

- Added `experience.css` for responsive information density, role workspaces, tables, progress/checklists, forms, image review cards, modals, action buttons and reduced-motion support.
- Added `experience.js` as the marketplace entry module; it imports the existing router/application and enhances its workspace route screens.
- Extended Operations with `media-review` and `system` tabs.
- Replaced empty dashboard placeholder experiences with role-specific populated UI views:
  - Customer: orders lifecycle, wishlists/reference suggestions, area form, support.
  - Producer: onboarding, profile, products, orders, settlement and verification.
  - Seller: listings, product draft, inventory, orders, service area and billing.
  - Partner: tasks, coverage, delivery, settlement and training.
  - Franchise: six-level territory model, application, operations, billing gates and training.
  - Operations: overview, seller/origin review, catalogue, image QA review, orders, logistics, finance, partners, AI, audit and design settings.
- Select controls use usable defaults; Ujjain is the starting district. Personal identity, banking and customer address data are not prefilled.
- All demo actions show local preview results only; no backend request or real operational record is created.

## Image policy and current evidence

The current QA-pass manifest has **28 exact-SKU-matched visual candidates**. Every item has `rights_status=PENDING_REVIEW`. Human-approved = 0 and production-eligible = 0.

The candidates are loaded only in Operations > Image QA / Preview Only with visible SKU, batch, dimensions, SHA-256 and rights warnings. No image is used on a consumer listing or advertisement. They remain in the existing `gramsetu/qa-pass-images/` directory and are referenced without moving or altering the image stream.

## Browser release gates

1. All 6 role workspaces and every role tab open non-empty, role-specific pages.
2. Three division routes and 55 district routes continue to pass.
3. Form default values, local-only submit result and navigation actions work.
4. All 28 image-review assets load in desktop and mobile Chromium; their rights warnings remain visible.
5. Mobile width/scroll and desktop shortcut checks pass.
6. Axe scans run and findings are reviewed; manual contrast, screen-reader, focus, reduced-motion and touch-target work remains separately tracked.
7. GitHub Actions tests the checked-out branch via a local GitHub Pages mirror, not the old deployed `main` site.
8. Only after branch acceptance: PR diff review, merge, GitHub Pages deployment/public URL smoke.

## Explicitly not in this frontend release

Authentication, server-side producer submission, KYC/document upload, approved sellers, live prices, real stock, cart/checkout, payment/COD, orders, refunds, courier dispatch, serviceability promises, franchise contracts and connected AI services remain disabled until backend, security, privacy, legal and operational gates are implemented and tested.

## Verified merge and deployment — 11 December 2026

- PR #2 merged to `main`; merge SHA `2b10aafef54e438c663d466d459cbc8bd654de33`.
- Pages deployment run `48818584412` completed successfully.
- Main browser run `48818586853`: 22/22 passed on Desktop Chromium and Mobile Chromium emulation.
- Artifact ID `16539597322`; expires 25 December 2026.
- Public fetch after deployment succeeded for the marketplace page, `experience.css`, `experience.js` and `image-review-manifest.json`.
- The main browser suite used a local Pages mirror of the checked-out main snapshot; GitHub Pages deployment is separately confirmed by the Pages workflow.
- 28/28 SKU-matched QA WebPs load in Operations > Image QA / Preview Only. All remain rights-pending; human-approved 0; production-eligible 0.
- The legacy dashboard and image pipeline remain isolated and unchanged.

### Next execution — P2-004
1. Review Axe scan findings and document fixes/exceptions.
2. Manually test screen-reader labels, keyboard focus order, colour contrast, Devanagari rendering, reduced motion and touch-target sizes.
3. Capture owner feedback on the public and dashboard information hierarchy, Hindi labels, section naming and regional styling.
4. Verify physical Android/iOS devices and WebKit/Safari; do not equate Chromium emulation with physical-device certification.
5. After UX acceptance, continue the isolated backend/data stream for canonical taxonomy, locality/source registry and consent-gated producer onboarding.

**Release state:** Experience v2 is merged to main, Pages deployment successful and main Chromium acceptance 22/22 PASS. Frontend simulation only; `production_ready=false`.

---

## Registration frontend completion — 12 December 2026

**Workstream branch:** `gramsetu-frontend-finalization-v1`  
**Main base when created:** `71d932f17615c53ef5f02dec92c41749573e4315`  
**Tested code checkpoint:** `3e64ac5bd1f70d15ad255d9c1237100b224ce656`  
**Browser run:** [48952114016](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48952114016) · **46/46 passed** desktop + mobile Chromium  
**Evidence artifact:** [ID 16606938575](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48952114016/artifacts/16606938575), expires 26 December 2026.

### Five registration journeys delivered

- Producer / maker
- Seller / shop / distributor
- Local collection / fulfilment partner
- Independent delivery rider / fleet
- Franchise / regional operator

Each route has a five-step workflow: applicant type; organisation and contact; operating location; role-specific product/service/capacity; evidence readiness and consent. Join hub, homepage/footer links and workspace tabs point to the corresponding journey.

### Field and schema contract

- JSON Schema version `gramsetu-registration/1.1`, with five application types.
- 64 role-specific profile properties were cross-checked against the form controls; all schema-required profile fields exist on their corresponding UI.
- 87 unique field keys exist across shared and role-specific forms.
- Final payload test checks every schema-required root key; nested organisation, applicant, site, evidence, consent and database-mapping groups; and non-empty required profile data for all five applicant types.
- Contact email/mobile/WhatsApp are masked in the review/payload preview. The preview excludes raw contact values.
- Partner vehicle/transport types are multi-select and serialised as an array. `NONE` cannot be combined with actual vehicle types.
- Delivery driving-licence, RC and insurance readiness is conditionally required for motorised vehicle choices.
- Franchise PINCODE territory makes the Step-4 `requested_pincodes` field required. The Step-3 operating-site `pincode` remains independent.
- All journeys include evidence-readiness checklists; no document upload is provided in this demo.

### Privacy and submission boundary

The UI produces only an in-memory, masked `DRAFT_PREVIEW_ONLY` payload. Browser tests assert that no non-GET/HEAD request is made. No personal data is posted, persisted to browser storage, sent to GitHub/Neon, or uploaded. The forms must not ask for real Aadhaar/PAN/bank identifiers or private documents in this demo.

### Database target and migration status

- The form-to-database map is documented in `REGISTRATION-FORM-DATA-CONTRACT-v1.0.md`.
- `db/migrations/0001-0003` are restored as source files whose blob hashes reconcile to the development database migration ledger.
- `db/proposed/0004_registration_intake.sql` defines an authenticated intake envelope and append-only review events. It explicitly revokes public/anonymous table access and grants authenticated SELECT/INSERT only, with RLS. There is no broad UPDATE/DELETE grant. Review status transitions and withdrawal need narrow server-controlled RPCs.
- Neon project `gramsetu-media-catalog`, branch `marketplace-schema-dev`: versions 0001-0003 applied; registration intake/review tables absent. Migration 0004 is not applied. No database writes were performed.

### Release gate

The frontend registration suite is accepted at **46/46** on the tested code checkpoint. The documentation is being brought to the same release point; re-run the branch suite on the exact docs-inclusive head, inspect the complete diff against main, open a PR, then require main browser acceptance and Pages deployment. No real registration collection begins with this frontend-only release.

### Next execution after frontend merge

1. Merge only after the latest docs-inclusive branch run passes and the PR diff is reviewed.
2. Run main-branch acceptance and GitHub Pages deployment; verify the public route/link map.
3. Design authenticated application intake and reviewer APIs, strict RLS, status-transition/withdrawal RPCs and audit events.
4. Add private document storage, explicit purpose-specific consent and retention/deletion controls.
5. Only after security/privacy review enable real applications; maintain human approval for seller/origin/territory activation.

Release state: five-role registration frontend merged to main, Pages deployment successful and main browser acceptance 46/46 PASS. Live submissions remain disabled; production_ready=false.

## Main merge and five-role registration acceptance — 12 December 2026
- PR #4 merged to main: c9f3041e2a127b166bda4fc88d607f46421b7bb1.
- Pages deployment 48954319426: success.
- Main browser run 48954320850: 46/46 passed on Desktop Chromium and Mobile Chromium emulation.
- Evidence artifact 16608527137; expires 26 December 2026.
- Five independent five-step journeys; 87 unique frontend keys and 64 role-specific profile properties passed schema/control tests.
- Frontend UI/schema contract is complete for demo preview. Live registration submission is not enabled.

Next: P2-004 manual accessibility, owner UX and physical-device/WebKit acceptance. Then a separate backend phase for authenticated intake, server validation, RLS, review events/RPCs and private document storage.

Release state: registration frontend merged, Pages deployment successful and main browser acceptance 46/46 PASS. Live submissions disabled; production_ready=false.

## P2-004 follow-up — 12 December 2026

PR #5 closes the single-choice checkbox array contract defect. The fix was merged to main at `d7fb8083793a1cd78d18b44e75b420c05683c988`; branch QA 48956974318 passed, main QA 48961082353 passed and Pages deployment 48961081135 succeeded.

PR #6 (`gramsetu-frontend-p2-004-audit-v1`) adds readable Hindi typography while preserving compact information density, expands Axe scans to Home/Join/five public registration journeys/six workspace routes, and adds SKU product-photo loading/alt checks. Run 48961436376 on SHA `70157bf64118822731b67cb36bcf2ef15ea5ce8b` failed 46/48: both failures were the new image test reading lazy-loaded images before decode. Referenced image files exist in the branch tree. Fix commit `5837c8e4122d9a326b0228aeef28fe2bb65a7b9d` makes image loading deterministic and writes desktop/mobile Axe JSON to the uploaded artifacts folder; it also gates critical/serious findings. Review the exact-head rerun and JSON evidence before merge.

Manual physical-device, WebKit/Safari, screen-reader, owner UX and any remaining Axe remediation gates remain open. Do not claim production readiness.


## P2-004 expanded Axe findings and source remediation — 12 December 2026

Exact-head run 48962127022 on SHA d1b12200dfcbf59ce05e2c087dfa8be883deb93f failed with 44/48 passes. The image test failure was a strict-mode locator API error, not a confirmed missing image. Desktop/Mobile Axe JSON reported 57/21 serious contrast node occurrences and six critical select-name nodes. The source audit identified low-contrast footer brand accent, homepage/regional text, registration step progress labels, active workspace navigation, and unnamed district/filter selects. A source correction now uses evaluateAll() and applies accessible select names and targeted contrast styles. Next gate: rerun exact branch head, review fresh Axe JSON and image checks, then review PR diff. Do not merge until green.

## P2-004 second exact-head QA result — 12 December 2026

Run 48968329206 on SHA 9fda64da5821b764018596c1de6b47e7538ddbda completed 46/48. All Desktop and Mobile Axe reports were clean (zero violations across 12 routes each); only the image-alt test failed because it treated decorative category/division thumbnails as product photos. Those thumbnail images intentionally have empty alt text inside links with visible text labels. The test now scopes non-empty alt checks to img.gs-product-photo, while retaining image load/decode checks and explicit decorative-image semantics. Rerun exact-head QA before merge; production_ready remains false.

## Test source review correction — 12 December 2026

A literal escaped-newline sequence was found in the test-source refinement on intermediate SHA 72dd7fe4a2ee046f103322df33108bea5c3aba8a. The code is corrected in the following branch commit; any in-progress workflow on the intermediate SHA is not eligible for acceptance or merge approval.


## Final P2-004 exact-head acceptance — 12 December 2026

- Final docs-inclusive branch head is pending this documentation commit; source implementation was tested successfully on SHA `b3a4b2a4aa64ac9c47322b2b322edcfbece5a0a9` in workflow run [48968929987](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48968929987).
- Desktop Chromium: 24/24 passed. Mobile Chromium: 24/24 passed. Overall: **48/48 PASS**.
- Axe JSON reports: 12 audited routes on Desktop and 12 on Mobile; zero violations of every impact level in both reports (critical, serious, moderate and minor all zero). Artifact ID: `16614925925`.
- Visible image load/decode checks passed. Product-photo alt-text checks are limited to actual `.gs-product-photo` images; category/division thumbnail images retain intentional empty alt text within visibly labelled links.
- Route coverage: 58 routes, including all 55 district detail routes; six workspace roles; all five registration journeys and schema-required field mapping passed.
- PR #6 remains open until the final docs-inclusive exact-head workflow passes. Then mark ready, merge only the reviewed head, and verify the resulting `main` SHA and Pages deployment.
- No production claims: forms remain `DRAFT_PREVIEW_ONLY`; no POST, storage or database writes. Rights-cleared images = 0; seller-photo verified = 0; production-eligible = 0.
- Physical Android/iOS, WebKit/Safari, screen-reader/manual assistive-tech, authenticated backend, privacy/security and operational readiness gates remain open. `production_ready=false`. Migration 0004 remains proposed/unapplied.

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


## P2-005 — product discovery completeness

P2-005 closes silent result truncation, separates service-only source records from tangible product discovery, adds global search division/district filters, and ensures pagination/filter state is retained. Acceptance requires source QA and a direct live Pages Desktop/Mobile browser run against the exact deployed SHA with Axe JSON review. This remains a preview; live stock, pricing, seller identity, checkout and payment are not enabled.


## P2-005 release acceptance — 12 December 2026

**Status: ACCEPTED** on implementation SHA `5abc6c5f6e0a175f63f98263936300e5fab45efc`.

- Source Chromium Desktop/Mobile: [run 48977357603](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48977357603), 54/54; artifact 16617758948.
- GitHub Pages deployment: [run 48977356063](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48977356063), success on the exact SHA.
- Direct public Pages Desktop/Mobile: [run 48977357567](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48977357567), 54/54; artifact 16617794502.
- Axe: 12 routes per viewport, zero violations in both source and live reports.

The public discovery layer now provides complete pagination, division/district search filters, state-preserving browse navigation, and separation of service-only references from tangible product results. Registration, authentication, seller verification, live inventory/pricing, checkout/payment/order fulfilment remain disabled. `production_ready=false`.

**Next proposed milestone P2-006:** catalogue taxonomy and locality semantics audit, beginning with explicit-source coverage of category, district, locality, production-origin and evidence fields. Only source-backed mappings should be surfaced; ambiguous district labels remain “locality to confirm” rather than being auto-normalised.


## P2-006 — catalogue taxonomy and locality semantics

P2-006 is a provenance-first locality correction, not geographic enrichment. The 1,197-row catalogue has 119 raw locality labels, including 775 records with the generic `MP rural clusters` value. Corrected the district-directory typo `Narsingpur` to `Narsinghpur`; added explicit locality scope labels to distinguish exact district matches from cluster, region, multi-locality, confirmation-pending and multi-maker bundle references. District count/filter semantics are explicit; raw source strings are preserved and not auto-assigned. Product source name/evidence note are displayed without fabricating direct source links. Exact-head QA pending.

## P2-006 regression-test locator correction — 12 December 2026

- First exact-head source run [48979091104](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48979091104) and direct live run [48979091102](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48979091102) both failed only the same new district test on Desktop and Mobile. Result: **56 passed / 2 failed** on each 58-test run.
- The five-card Narsinghpur district assertion passed. The next assertion `locator('[data-product-id="MP-0031"]')` matched both the product-card article and its nested product-art anchor, causing Playwright strict-mode ambiguity. This was a test selector defect; the product card itself was present and visible.
- Scoped the selector to `.product-card[data-product-id="MP-0031"]`. No application code or catalogue data behavior changed in this correction.
- Both source and live Axe artifacts for the failed run were inspected: Desktop and Mobile each audited 12 routes with zero violations. Exact-head source QA, Pages deployment and direct live QA must be repeated on the corrected SHA; the 56/58 runs remain failed evidence, not acceptance.

## P2-006 release acceptance — 12 December 2026

Status: ACCEPTED on SHA `af125e3c5a778fd2d9cf69cefb4ce8675747d7c4`.

- Source Chromium QA [48979773823](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48979773823): SUCCESS, 29 scenarios on Desktop + 29 on Mobile; artifact 16618353495.
- Pages deployment [48979772609](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48979772609): SUCCESS.
- Direct live Pages QA [48979773788](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48979773788): SUCCESS; artifact 16618797486.
- Axe evidence: 12 routes per viewport, zero violations in both source and live reports.
- Locality display is provenance-preserving. Directory spelling corrected to Narsinghpur; 55 districts retained. Regional, cluster, multi-location and uncertain values are not mapped to a single district.

No production commerce is enabled. Keep `production_ready=false`.

## P2-007 — product detail provenance audit (12 December 2026)

Branch `gramsetu-marketplace-p2-007-provenance-v1`, draft [PR #7](https://github.com/manish91082-coder/manish91082-coder.github.io/pull/7). Product detail now has a source/provenance panel with separate source URL, source name, source institution status, evidence note, listing/price/GI metadata and image match/creator/license/source-page/visual-scope fields. Responsive styling and four browser regression tests added. Catalogue field coverage and exact QA gates are recorded in [P2-007-PRODUCT-PROVENANCE-QA.md](P2-007-PRODUCT-PROVENANCE-QA.md). Exact-head source run 48983009473 remained in progress at last inspection; do not call accepted or merge until it and direct live Pages QA pass with Axe artifacts inspected.

## P2-007 browser QA correction — 12 December 2026

- Run [48983148149](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48983148149), SHA `26ba72777d1ec69bd1cd8db0e766dd2d91357880`, failed 64/66 project executions: 32/33 Desktop and 32/33 Mobile. Only the direct product route test for service-only MP-0030 failed because it expected a generic `.empty-state` selector; the correct runtime response is the Not Found heading `यह रास्ता अभी उपलब्ध नहीं है`.
- Artifact 16620119641 inspected. Existing Axe route coverage: Desktop 12 / zero violations; Mobile 12 / zero violations. Provenance product details were missing from the axe route list.
- Fix the test expectation without changing product runtime; add three product-detail variants to Axe route coverage. Keep PR #7 draft until exact-head rerun passes 66/66 and the expanded Axe reports are inspected.


## P2-007 source browser acceptance — 12 December 2026

- Source run [48989515366](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48989515366), exact SHA `1c1d724c50e27ced261848632cdd963bcd04a3a4`: **SUCCESS, 66/66** (33 Desktop Chromium + 33 Mobile Chromium executions).
- Artifact [16623710516](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48989515366/artifacts/16623710516) inspected: Axe Desktop 15 routes / zero violations; Mobile 15 routes / zero violations.
- Product SKU/locality contrast corrected to high-contrast charcoal, minimum 13px; automated CSS assertions plus Axe now pass.
- Service-only record MP-0030 remains excluded; actual Not Found response is asserted.
- P2-007 source QA accepted. Exact-merge-SHA Pages deploy and direct live Pages browser QA remain mandatory before calling the milestone deployed.
