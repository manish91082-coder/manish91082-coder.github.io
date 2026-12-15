## CURRENT AUTHORITATIVE OVERRIDE — 15 December 2026 (newest verified checkpoint)

**Canonical repository:** `manish91082-coder/manish91082-coder.github.io`  
**Current main:** `2442febc23d3faffbe119134ab8e2f9a9b3cc92f`  
**Accepted main release:** PR #32, Partner/Delivery + Franchise shared workflow.  
**Main source QA:** run [49570945076](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49570945076), 150/150 Desktop + Mobile combined, artifact [16896600117](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49570945076/artifacts/16896600117).  
**Pages deployment:** run [49570939644](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49570939644), exact main SHA deployed successfully.  
**Live Pages QA:** run [49570945079](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49570945079), 18/18 critical-path tests passed; artifact [16896012333](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49570945079/artifacts/16896012333).

### Current execution phase: FE-06 Operations/Admin shared journey

The active feature branch is `gramsetu-fe07-ops-shared-journey-v1`, based on the accepted main SHA above. Its current head before PR creation is `303b59f871e3d0e60d72df0370507944646af8d3`. **This branch is not merged; do not treat it as published or accepted.**

FE-06 implementation on the branch:
- Canonical shared demo schema `gramsetu-cross-role-demo/1.4`, stable Operations record `DEMO-OPS-REVIEW-001` attached to `DEMO-JOURNEY-001`.
- Operations reads the same product-linked Producer evidence, Seller disposition, Partner task, Franchise territory request and event history.
- Evidence-request, human-review hold and checklist-reviewed-not-approved actions update the same session-only event stream.
- Customer request progression is blocked until the explicit Operations checklist disposition is recorded.
- A later Producer revision invalidates the older Seller and Operations decisions and rewinds the journey for a fresh review.
- Legacy `roleDemo` / `opsDemo` scenario queues remain labelled synthetic; they are not falsely represented as one production backend queue.
- No KYC/identity/source verification, seller activation, listing publication, real approval, territory allocation, agreement, notification, order, payment, courier or database write is performed.

### Exact next execution
1. Inspect the latest feature branch files and confirm current branch HEAD; do not use the stale SHA above if later commits exist.
2. Run the existing full Desktop + Mobile Chromium workflow on the exact branch head. Read failure logs, fix root causes and rerun the corrected exact head.
3. Open the FE-06 PR only after source-level tests are understood; merge only the exact fully passing head.
4. Run source QA on the merged main SHA, exact-SHA Pages deployment, then exact-deployed Live Pages critical path and evidence upload.
5. Update this handoff, `FRONTEND-GAP-REGISTER.json`, route/action inventory and implementation report with exact run IDs, artifacts and SHAs.
6. Only after FE-06 acceptance proceed to FE-07 route/control certification across 17 public/dynamic route families, 47 workspace tabs and five registration journeys, then FE-08 accessibility/real-world conditions and FE-09 owner acceptance.

### Correct phase numbering
The canonical gap register governs milestone numbering: FE-04 Producer/Seller (PR30) is merged; FE-05 Partner/Delivery + Franchise (PR32) is merged; FE-06 is Operations/Admin; FE-07 is route/control certification; FE-08 is accessibility/real-world conditions; FE-09 is owner acceptance. The current branch name contains `fe07` historically, but its actual work is **FE-06 Operations/Admin**, not FE-07.

### Non-negotiable project boundary
Finish frontend first. Preserve truthful image states: exact-SKU preview, category reference, generated illustration and pending image are distinct. Current verified rights-cleared, seller-photo-verified and production-eligible images remain 0. Do not touch `gramsetu/index.html` or V7 image pipeline; do not use TinyFish, paid browser agents or paid runners; no database/Neon migrations, API writes, auth, real KYC, live inventory, checkout, payment, orders, refunds, dispatch, notifications or production AI until FE-G01 through FE-G14 and owner acceptance are complete. `production_ready=false`.

---

# RESUME HANDOFF — CURRENT CHECKPOINT (15 December 2026)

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

> **Read this current section first.** It supersedes older “46 tabs”, “cart absent”, “PR #17 pending”, “duplicate renderer” and “P2-004 next” notes further down this historical hand-off.


## Authoritative frontend checkpoint — 15 December 2026 (PR #23 + PR #24)

This section supersedes older execution notes that predate the shared journey and customer Cart Preview merges.

- **Canonical repository:** `manish91082-coder/manish91082-coder.github.io`; application `gramsetu/marketplace/`.
- **Current main SHA:** `c2072f79626242a0964fec35c44621b341982f60`.
- **PR #23 shared journey:** merged at `4a1c847e78442e919b63e104dc3b604bfffbb858`; exact-head run [49519518946](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49519518946) passed 136/136 Desktop + Mobile Chromium tests; artifact [16867303620](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49519518946/artifacts/16867303620).
- **PR #24 Customer Cart Preview:** [merged PR](https://github.com/manish91082-coder/manish91082-coder.github.io/pull/24), branch head `b43962e49c7549a351ca38e416284f5f47a96679`, merge SHA `c2072f79626242a0964fec35c44621b341982f60`. Exact-head run [49525193777](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49525193777) passed 138/138; artifact [16871980193](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49525193777/artifacts/16871980193).
- **Merge-SHA Pages deployment:** [run 49526329518](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49526329518) SUCCESS on exact SHA `c2072f79626242a0964fec35c44621b341982f60`.
- **Exact-main source QA:** [run 49526332487](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49526332487), SUCCESS with 138/138 passed; artifact [16870899790](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49526332487/artifacts/16870899790).
- **Exact-deployed-live Pages QA:** [run 49526332646](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49526332646), exact deployment and public asset smoke-check passed; Desktop + Mobile browser suite was SUCCESS with 138/138 passed; artifact [16872890172](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49526332646/artifacts/16872890172).
- **Current frontend surface:** 6 workspaces / 47 tabs (Customer 6, Producer 7, Seller 8, Partner 8, Franchise 6, Operations/Admin 12); 17 public/dynamic route families; 5 five-step registration journeys; MP administrative master 55 districts / 313 blocks / 445 sub-districts.
- **Cart boundary:** catalogue reference IDs + requested quantities + district/block/sub-district preference only, in browser `sessionStorage`; separate from wishlist; no authorised offer/price/live stock/serviceability, no reservation, no actual order or payment. Review is explicitly `DEMO ORDER PREVIEW · NOT SUBMITTED`.
- **Next execution:** connect cart references into the PR23 shared session-only journey; implement Customer event timeline/tracking/cancel/return/support; then complete Producer/Seller and Partner/Franchise/Operations workflows and all-controls matrix.
- **Never enable:** backend/API/DB writes, authentication, real registration/KYC intake, live price/stock/serviceability, checkout/payment, actual order, payout/refund, courier, notification or production AI in this frontend phase. Keep `production_ready=false`.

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
