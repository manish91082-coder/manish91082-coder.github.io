## CURRENT AUTHORITATIVE OVERRIDE — 16 December 2026 (read this before older history)

**Canonical repository:** `manish91082-coder/manish91082-coder.github.io`  
**Live marketplace:** https://manish91082-coder.github.io/gramsetu/marketplace/  
**Current main SHA:** `2d5dbd50797a4137d782c0c2cc7df3db0086e83f`  
**Current milestone:** FE-09 owner acceptance. FE-06, FE-07, FE-08 and FE-09C implementation increments are merged.

### Latest verified release

- PR #38 added public Producer/Seller directory and detail routes, honest NOT_PUBLISHED states, private-local-draft non-disclosure and scoped deterministic role-demo resets that preserve the shared journey/cart. Exact PR QA [49696151953](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49696151953): **174 Chromium Desktop/Mobile + 6 WebKit Desktop/Mobile passed**, artifact [16952168649](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49696151953/artifacts/16952168649).
- PR #39 expanded live Pages smoke coverage for public-profile privacy and role-reset isolation. Exact PR QA [49701606379](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49701606379): **174 Chromium + 6 WebKit passed**, artifact [16956126066](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49701606379/artifacts/16956126066).
- Exact-main Pages deployment [49702756976](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702756976): **SUCCESS** for SHA `2d5dbd50797a4137d782c0c2cc7df3db0086e83f`.
- Exact-deployed Live Pages QA [49702760152](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702760152): **28/28 passed** across Desktop + Mobile; artifact [16955489587](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702760152/artifacts/16955489587).
- Exact-main full source QA [49702760183](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702760183) passed **174 Chromium Desktop/Mobile + 6 WebKit**, artifact [16956186816](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702760183/artifacts/16956186816).

### Current application scope

Six workspaces / 47 tabs; 20 public/dynamic route families; five registration journeys; MP LGD reference data (55 districts / 313 blocks / 445 sub-districts). The defined cross-role session journey connects Customer, Producer, Seller, Partner, Franchise and Operations/Admin. Generic roleDemo / opsDemo fixtures remain separately synthetic; PR #38 adds deterministic scoped resets and E2E proof that they do not clear DEMO-JOURNEY-001 or the Customer cart.

Producer/Seller directory and detail routes exist, but are intentionally empty / NOT_PUBLISHED because no real consented, verified and human-approved public profile data exists. Never fabricate public profiles or surface local drafts. Image rights-cleared, seller-photo-verified and production-eligible counts remain 0.

### Exact next action: owner acceptance only

Complete [OWNER-ACCEPTANCE-CHECKLIST-v1.0.md](./OWNER-ACCEPTANCE-CHECKLIST-v1.0.md) on actual Android and iPhone/Safari hardware, including TalkBack and VoiceOver (or equivalent), slow/offline recovery, keyboard/focus, contrast, Hindi/Devanagari readability and real task walkthroughs. Record findings and owner decision. Automated Chromium/WebKit/Axe results do not substitute for these physical-device and assistive-technology checks. Keep `completion_accepted=false` until FE-G13 and FE-G14 are accepted.

### Strict boundary

All user workflows remain browser-session previews. No API/database/Neon writes, auth, real registration/KYC, public activation, live price/stock/serviceability, checkout/payment/order/refund/payout, courier/dispatch, production notifications or production AI. Do not touch `gramsetu/index.html` or V7 image-pipeline workflows. Do not begin backend work before FE-G01..FE-G14 and owner acceptance. `production_ready=false`.

---

## Superseded historical checkpoints

The prior 15 December checkpoints below are retained for audit history only. Use the 16 December override above as the current execution source of truth.

---

# Historical continuity retained below

## Historical checkpoint (superseded by authoritative checkpoint above)

**Canonical repository:** `manish91082-coder/manish91082-coder.github.io`  
**Live application:** https://manish91082-coder.github.io/gramsetu/marketplace/  
**Current main SHA:** `288f0c66808bea222e4b38cf94735551b7785980`  
**Merged FE-06:** PR [#33](https://github.com/manish91082-coder/manish91082-coder.github.io/pull/33), merge SHA `288f0c66808bea222e4b38cf94735551b7785980`.

### Exact release evidence

- PR #33 exact-head Desktop + Mobile Chromium QA: [run 49582786906](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49582786906), **150/150 passed**, artifact [16901307425](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49582786906/artifacts/16901307425).
- Exact-main source QA: [run 49584061301](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49584061301), **150/150 passed**, artifact [16900463842](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49584061301/artifacts/16900463842).
- Exact-SHA GitHub Pages deployment: [run 49584057196](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49584057196), **SUCCESS**.
- Live GitHub Pages Desktop + Mobile critical-path QA: [run 49584061191](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49584061191), **18/18 passed**, artifact [16900552915](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49584061191/artifacts/16900552915).

### FE-06 completed and published

PR #33 connects Operations/Admin to the shared schema `gramsetu-cross-role-demo/1.4` and shared journey `DEMO-JOURNEY-001`, including stable Operations review `DEMO-OPS-REVIEW-001`, Producer evidence references, Seller disposition, Partner task/coverage, Franchise territory request, event timeline, evidence-request / human-hold / reviewed-not-approved dispositions, explicit gate before Customer request progression and stale-review invalidation after Producer revision. All actions remain session-only previews. No actual identity/source verification, approval, publication, agreement, notification, order, payment, dispatch or database write occurs.

### Current execution phase: FE-07 route/control certification

Active branch: `gramsetu-fe07-route-control-cert-v1`. Base: `288f0c66808bea222e4b38cf94735551b7785980`.  
The merged FE-07/FE-08 increment provides:
- Control naming/action/link/label/touch-size inspection for every one of the 47 workspace tabs.
- Axe WCAG 2.1 A/AA scan across all 47 workspace tabs plus the existing public, registration and product-context routes.
- Mobile workspace form controls with 16px text and 44px minimum height; larger touch-safe workspace actions.
- Visible keyboard-focus treatment, reduced-motion handling and readable task-critical text without replacing the existing compact marketplace layout.

**Historical FE-07 functional-branch checkpoint:** `bbe75f26c97ca4c989e9d394946c3e06b7aaf228`. That feature branch was later superseded and merged through PR #34; FE-07/FE-08 are now included in the accepted main release above and the exact-main suite is green.

### Immediate execution sequence

1. Finish/inspect the FE-07 test and CSS changes; update canonical checkpoint docs.
2. Open the FE-07 PR and run exact-head full Desktop + Mobile Chromium QA, including all-tab control audit and Axe coverage.
3. Fix root causes, rerun the corrected exact head, and merge only when every required check passes.
4. Run exact-main source QA, Pages deployment and live Pages critical-path QA for the merged SHA.
5. Complete FE-08 offline/slow-network, error/recovery, performance, contrast, keyboard/focus, screen-reader, Devanagari and human-device acceptance.
6. Complete FE-09 owner walkthrough/sign-off against FE-G01..FE-G14.

### Correct phase numbering

FE-04 Producer/Seller (PR #30) merged; FE-05 Partner/Delivery + Franchise (PR #32) merged; FE-06 Operations/Admin (PR #33) merged and live-verified; FE-07 route/control certification active; FE-08 accessibility and real-world conditions; FE-09 owner acceptance.

### Strict project boundary

Frontend only until FE-G01 through FE-G14 and owner acceptance are complete. Do not touch `gramsetu/index.html`, the V7 image-pipeline workflows/queues/manifests or Neon image orchestration. No TinyFish. No backend/API/database writes or migrations, authentication, private KYC/evidence intake, production price/stock/serviceability, checkout, actual order, payment/refund/payout, courier/dispatch or transactional notifications. Rights-cleared, seller-photo-verified and production-eligible image counts remain 0. `production_ready=false`.

---

# GramSetu Marketplace — Canonical Resume Handoff

**Read this file first in every new GramSetu chat.**  
Checkpoint: 15 December 2026, Asia/Kolkata.  
Repository: https://github.com/manish91082-coder/manish91082-coder.github.io  
Canonical app path: `gramsetu/marketplace/`  
Published app: https://manish91082-coder.github.io/gramsetu/marketplace/  
Verified UX v3 code/deployment SHA: `8691cc7f9e7272984f8aa0acfa8e8d6a84c6437d`. Later main commits update continuity documents only; always re-read the current main HEAD before making new changes.

## Owner's latest request, preserved

The owner asked to resume the interrupted `gram setu new 8` thread and complete the full published frontend. Screenshots showed oversized/repeated object images, poor space utilization and product discovery too low. The owner explicitly requested world-class ecommerce architecture patterns inspired by Amazon/Alibaba and others, across the full published HTML, and required every prompt interpretation and execution point to be saved so another chat can continue without drift.

Implementation interpretation:
- Search-first discovery, compact navigation, category-first browsing, early product examples, scannable cards and responsive density.
- One editorial three-division image stage, not repeated large images across adjacent homepage blocks.
- Text-first division navigation cards; category discovery and six source-backed product examples moved upward.
- Space efficiency via grid layout and hierarchy, never tiny Hindi text, hidden controls or unusable touch targets.
- Apply across all marketplace routes, product detail, registrations, role workspaces and Operations. Do not call a homepage-only polish complete.
- Use ecommerce patterns as reference, not a visual clone or copy of any brand.

## Latest release: UX v3 full-marketplace ecommerce refresh — merged and live — 15 December 2026

| Gate | Result | Evidence |
|---|---|---|
| PR #16 full-marketplace UX v3 | Merged | [PR #16](https://github.com/manish91082-coder/manish91082-coder.github.io/pull/16) |
| Exact UX v3 merge/deployment SHA | `8691cc7f9e7272984f8aa0acfa8e8d6a84c6437d` | [Commit](https://github.com/manish91082-coder/manish91082-coder.github.io/commit/8691cc7f9e7272984f8aa0acfa8e8d6a84c6437d) |
| GitHub Pages deployment | SUCCESS | [Run 49499877862](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49499877862) |
| Main-source Desktop + Mobile Chromium | 128/128 passed | [Run 49499880284](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49499880284) · [Artifact 16859208365](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49499880284/artifacts/16859208365) |
| Direct live Pages Desktop + Mobile Chromium | 126 passed; 2 transient retries; 0 terminal failures | [Run 49499880238](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49499880238) · [Artifact 16859638638](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49499880238/artifacts/16859638638) |
| Automated Axe accessibility | 19 Desktop routes + 19 Mobile routes, zero WCAG 2.1 A/AA violations in each project | Included in source/live browser QA artifacts |

The two live-run retries were transient `ECONNRESET` responses on HEAD requests against static image files. Both tests passed on retry; the overall live workflow conclusion is SUCCESS. The direct-live workflow verified that Pages deployment succeeded for the exact merge SHA, smoke-checked the deployed shell/assets, then ran the full desktop/mobile suite against the public URL.

### UX v3 implementation
- Category-reference images are no longer presented as the exact photograph of a different SKU. Public cards show exact-SKU QA/manual previews, generated-category artwork or clearly labelled category identity placeholders.
- Category tiles and home editorial images avoid reusing photos already visible on the same page.
- Operations image-review and legacy gallery shared fallback thumbnails appear once on the source-SKU row; linked rows display source-SKU markers while retaining original failed paths and evidence metadata.
- Product-detail imagery and information density are more compact; product title, description, navigation, status and evidence typography are more readable while keeping two mobile columns.
- Service-worker cache: `gramsetu-ui-v12-world-class-frontend-ux`.

### Current truthful image ledger
- 1,196 public products: 98 exact-SKU QA previews + 3 manual visual-review previews + 1,077 category references + 18 generated category illustrations. Zero records without a display candidate.
- 102 active unique catalogue-index paths; 51 undecodable originals quarantined. No quarantined path remains in active record sources or category/division fallback maps.
- Legacy Operations archive: 584 rows, 533 unique displayed paths, 48 category-reference fallbacks and 3 generated illustrations.
- QA review gallery: 28 rows, 17 unique paths and 12 shared category-reference fallback records.
- V2.6 gallery: 12 aggregate-published candidates; 3 manual relevance previews, 2 provisional references, 1 product-form hold, 5 rejected and 1 prior-source decode fallback.
- Rights-cleared = 0; seller-photo-verified = 0; production-eligible = 0. Category references/generated illustrations are not exact SKU photographs.

## Historical final-v2 merged release state

| Gate | Result | Evidence |
|---|---|---|
| PR #14: full marketplace final-v2 space-efficiency architecture | Merged | `f5f8fe1b65ae93757aa21b679022f722fe6ed39a` |
| PR #15: final image-integrity quarantine and fallback repairs | Merged | `b46ea5c551e20f3f8f86062573dc4233ffdbcc35` |
| Exact-SHA Pages deployment | SUCCESS | [Run 49354413731](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49354413731) |
| Main-source Desktop + Mobile Chromium | 124/124 passed | [Run 49354418360](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49354418360) · [Artifact 16791543760](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49354418360/artifacts/16791543760) |
| Direct live Pages Desktop + Mobile Chromium | 124/124 passed | [Run 49354418428](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49354418428) · [Artifact 16789509565](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49354418428/artifacts/16789509565) |

Both source and live Axe audits cover 19 routes on Desktop and 19 routes on Mobile: zero violations. Live QA verifies exact deployment SHA and public assets before browser tests.

## Delivered layout contract

- One three-division editorial image stage; duplicate large division/category imagery removed from adjacent text-first cards.
- Compact trust/evidence strip and navigation; category discovery plus six source-backed product examples moved earlier.
- At 1366×768: header <=115px, hero <=275px, image stage <=245px, trust strip <=76px, division cards <=160px.
- Product grid: 6 columns at 1366px, 8 at 1920px, 9 at 2560px; 2 columns at 390px and 360px mobile. Search remains visible; no horizontal overflow.
- Hindi typography remains readable. Existing routes, five five-step registration journeys, six workspaces and 12 Operations tabs remain covered.
- These values passed main-source and direct live Desktop/Mobile runs on the exact main release SHA.

## Image integrity: current truthful counts — v3

There are 1,197 catalogue records; one service-only record is excluded from public product browsing. The 1,196 public products resolve to:
- 98 exact-SKU QA previews.
- 3 manually visually relevant SKU previews; rights and seller provenance pending.
- 1,077 category-reference candidates, never shown as another SKU's exact product photograph.
- 18 generated category illustrations.
- Zero products without a display candidate.

Additional image facts:
- 102 active unique catalogue-index paths.
- 51 original paths failed browser image decoding and are quarantined from active image sources and category/division fallback maps; original paths and affected SKU IDs remain in audit evidence.
- Legacy Operations gallery: 584 rows, 533 unique display paths, 48 labelled category-reference fallbacks and 3 generated category illustrations.
- QA review gallery: 28 rows, 17 unique display paths and 12 labelled category-reference fallbacks.
- V2.6 gallery: 12 aggregate-published candidates; 3 manually relevant preview-only, 2 provisional, 1 product-form hold, 5 rejected and 1 prior-source decode fallback. `CRAFT-0038` remains a shard-only aggregation exception, not a published binary.
- Source image-path union across catalogue, legacy, QA and V2.6 manifests: 537.
- Service-worker cache: `gramsetu-ui-v12-world-class-frontend-ux`.
- Rights-cleared = 0; seller-photo-verified = 0; production-eligible = 0. Category references/generated illustrations are not exact SKU photographs.

## Scope lock

Do not modify `gramsetu/index.html` or the existing image-operations dashboard; V7 discovery/dispatcher/manifests/workers/queues; Neon; DB migrations; TinyFish; authentication/backend/registration writes; private evidence uploads; seller activation; live price/stock/serviceability; checkout/orders/payments/fulfilment; or production AI.

Keep `production_ready=false`.

## Current deterministic execution point — 15 December 2026

**Authoritative owner decision:** complete the entire human-usable frontend first. The previous line saying “frontend implementation and automated publication gates are complete; next P2-004” is superseded and must not be used as the project next step. The published UI is a substantial preview, not a complete integrated frontend.

### Canonical first-step goal

- Charter: [FRONTEND-FIRST-COMPLETION-CHARTER-v1.0.md](./FRONTEND-FIRST-COMPLETION-CHARTER-v1.0.md), merged through PR #18, merge SHA `b1fa5364c75021d5f5fa02bfc4feb9075dd0d125`.
- Acceptance contract: FE-G01 through FE-G14.
- Current main after PR #19: `c71ad0254b046865a89aa829fc7aebe2ef5e1c78`.
- Live application: https://manish91082-coder.github.io/gramsetu/marketplace/
- Six workspaces / 46 tabs; 5 registration types; MP master 55 districts, 313 blocks, 445 sub-districts; catalogue 1,197 rows / 1,196 public product references.
- Complete frontend acceptance is NOT yet passed. `production_ready=false`.

### Current technical evidence

1. **PR #19 merged**: service worker now uses `gramsetu-ui-v13-json-network-first`; mutable same-origin marketplace JSON is revalidated network-first, cache refreshed after success, last good copy retained offline.
   - PR: https://github.com/manish91082-coder/manish91082-coder.github.io/pull/19
   - Merge SHA: `c71ad0254b046865a89aa829fc7aebe2ef5e1c78`.
   - Exact-head source QA run: [49513649859](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49513649859) — SUCCESS, **130 total tests passed across Desktop + Mobile Chromium**, zero failed.
   - Artifact: [16865463089](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49513649859/artifacts/16865463089).
   - Exact merge-SHA live Pages QA: run [49514653053](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49514653053) was created and pending at this checkpoint. Verify its final conclusion and deployment SHA before claiming live acceptance.
2. **PR #17 image placeholder fix remains open**:
   - Branch `gramsetu-ux-v3-image-review-fix-2026-12-15`, head `6e770eab69689fef5d794deae023a8d108787e15`.
   - New test now targets the village-origin page 5 that contains generated illustrations and checks distinct non-text SVG artwork geometry plus reference-only label.
   - Previous run [49505519117](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49505519117) failed the old page-one test. No new exact-head green run has been verified yet. Do not merge until rerun passes.
3. **Route/action inventory**:
   - Document: [FRONTEND-ROUTE-ACTION-INVENTORY-v1.0.md](./FRONTEND-ROUTE-ACTION-INVENTORY-v1.0.md).
   - Audit branch source base was `0e781b7f3e3ae1fe980d95586e44637143090d92`; app/experience JS are unchanged by PR #19. Inventory is being carried into current main through route-audit PR.
   - Source findings: duplicate workspace render ownership in `app.js` and `experience.js`; separate `roleDemo` and `opsDemo` state; no customer cart-to-checkout preview journey; every tab/control still needs expected-result certification.
   - Route inventory is source-backed; action-by-action acceptance and human/device acceptance remain open.

### Next implementation sequence

- **FE-01A:** create/verify route × role × component ownership matrix; converge the duplicate workspace renderer only after exact parity tests.
- **FE-01B:** build one shared, non-sensitive demo entity/event graph for Customer → Seller → Operations → Partner → Customer tracking, with stable demo IDs and reset/replay.
- **FE-01C:** add the safe session-only customer cart → locality/serviceability review → checkout review → DEMO ORDER PREVIEW (not submitted) → order timeline/tracking → return/cancellation/support journey. Wishlist remains separate. Never reserve stock or initiate payment.
- **FE-01D:** certify all primary/secondary controls and 5 registration journeys; no dead clicks, silent no-ops or success-like false confirmations.
- **FE-02:** finish PR #17's image visual regression; verify exact-SKU/reference/illustration/pending image presentation and decoding.
- **FE-03 onward:** finish producer/seller, partner/franchise, Operations/Admin end-to-end journey integration, accessibility, slow/offline behavior, desktop/mobile and physical device/WebKit acceptance.

### Strict boundaries

Do not touch `gramsetu/index.html` or the V7 image-operations workflows/manifests/queues, Neon schema/policies/migrations, authentication, production KYC, real registration submission, real prices/stock/serviceability, payments, orders, refunds, courier, email/SMS/WhatsApp or production AI during this frontend-first stage. Do not use TinyFish. Keep every demo record explicitly synthetic. Preserve the current compact layout; change it only where a tested task/usability defect proves necessary.

## New-chat startup instruction

Read this file, then `gramsetu/PROJECT-MASTER-CONTINUITY.md`, `gramsetu/PROJECT-MASTER-STATUS.json`, `gramsetu/marketplace/QA-REPORT.md` and `gramsetu/marketplace/CONTINUE-PROMPT.md`. Verify current main SHA, open PRs and Actions first. Never ask the owner to repeat requirements already saved here. Keep marketplace frontend, V7 image pipeline and backend workstreams isolated.
