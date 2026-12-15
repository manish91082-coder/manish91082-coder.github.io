# GramSetu Marketplace — Canonical Resume Handoff

**Read this file first in every new GramSetu chat.**  
Checkpoint: 15 December 2026, Asia/Kolkata.  
Repository: https://github.com/manish91082-coder/manish91082-coder.github.io  
Canonical app path: `gramsetu/marketplace/`  
Published app: https://manish91082-coder.github.io/gramsetu/marketplace/  
Verified main HEAD: `a56aaa893afedbce991e2d6847661b04d1c37fbd` (latest commits after the UX v3 merge update continuity/QA documentation only; the deployed code SHA remains `8691cc7f9e7272984f8aa0acfa8e8d6a84c6437d`).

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

## Next deterministic task

The requested frontend implementation and automated source/live publication gates are complete. Do not start another redesign from scratch. The next owner-led work is P2-004:
1. Inspect the live storefront on real Android/iOS and Safari/WebKit.
2. Review screen reader, keyboard/focus, Hindi readability, contrast, reduced motion and touch targets.
3. Record actual findings and fix concrete defects; do not fabricate manual acceptance.
4. Keep backend/auth/commerce in separate explicitly approved phases.
5. For V7 image pipeline work, require a successful Code Preflight on the exact current main SHA before dispatch.

## New-chat startup instruction

Read this file, then `gramsetu/PROJECT-MASTER-CONTINUITY.md`, `gramsetu/PROJECT-MASTER-STATUS.json`, `gramsetu/marketplace/QA-REPORT.md` and `gramsetu/marketplace/CONTINUE-PROMPT.md`. Verify current main SHA, open PRs and Actions first. Never ask the owner to repeat requirements already saved here. Keep marketplace frontend, V7 image pipeline and backend workstreams isolated.
