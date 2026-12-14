# GramSetu Marketplace — Canonical Resume Handoff

**Read this file first in every new GramSetu chat.**  
Checkpoint: 14 December 2026, Asia/Kolkata.  
Repository: https://github.com/manish91082-coder/manish91082-coder.github.io  
Canonical app path: `gramsetu/marketplace/`  
Published app: https://manish91082-coder.github.io/gramsetu/marketplace/  
Verified main SHA: `b46ea5c551e20f3f8f86062573dc4233ffdbcc35`

## Owner's latest request, preserved

The owner asked to resume the interrupted `gram setu new 8` thread and complete the full published frontend. Screenshots showed oversized/repeated object images, poor space utilization and product discovery too low. The owner explicitly requested world-class ecommerce architecture patterns inspired by Amazon/Alibaba and others, across the full published HTML, and required every prompt interpretation and execution point to be saved so another chat can continue without drift.

Implementation interpretation:
- Search-first discovery, compact navigation, category-first browsing, early product examples, scannable cards and responsive density.
- One editorial three-division image stage, not repeated large images across adjacent homepage blocks.
- Text-first division navigation cards; category discovery and six source-backed product examples moved upward.
- Space efficiency via grid layout and hierarchy, never tiny Hindi text, hidden controls or unusable touch targets.
- Apply across all marketplace routes, product detail, registrations, role workspaces and Operations. Do not call a homepage-only polish complete.
- Use ecommerce patterns as reference, not a visual clone or copy of any brand.

## Final merged release state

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

## Image integrity: current truthful counts

There are 1,197 catalogue records; one service-only record is excluded from public product browsing. The 1,196 public products resolve to:
- 104 browser-decodable exact-SKU QA previews.
- 3 manually visually relevant SKU previews; rights and seller provenance pending.
- 1,081 category-reference candidates.
- 8 generated category illustrations.
- Zero products without a display candidate.

Additional image facts:
- 108 active unique catalogue-index paths.
- 45 original paths failed browser image decoding and are quarantined from active image sources; original paths and affected SKU IDs remain in audit evidence.
- Legacy Operations gallery: 584 rows, 539 unique display paths, 44 labelled category-reference fallbacks and one generated illustration.
- QA review gallery: 28 rows, 17 unique display paths and 12 labelled category-reference fallbacks.
- V2.6 gallery: 12 aggregate-published candidates; 3 manually relevant preview-only, 2 provisional, 1 product-form hold, 5 rejected and 1 prior-source decode fallback. `CRAFT-0038` remains a shard-only aggregation exception, not a published binary.
- Combined unique display-path union: 543.
- Service-worker cache: `gramsetu-ui-v11-live-image-decode-quarantine`.
- Rights-cleared = 0; seller-photo-verified = 0; production-eligible = 0. Category references/generated illustrations are not exact SKU photographs.

Four explicit same-family fallback mappings are CRAFT-0028 → CRAFT-0030, CRAFT-0036 → CRAFT-0038, CRAFT-0039 → CRAFT-0040 and LOCAL-0026 → LOCAL-0017. Their original failed paths remain preserved.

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
