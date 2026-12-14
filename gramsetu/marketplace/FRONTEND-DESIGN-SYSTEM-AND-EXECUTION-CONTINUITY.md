# GramSetu Marketplace — Frontend Design System & Execution Continuity

**Document ID:** GRAMSETU-MP-FRONTEND-CONTINUITY-002  
**Version:** 1.0.0  
**Date:** 14 December 2026  
**Status:** ACTIVE · FRONTEND SPACE-EFFICIENCY RELEASE IN PROGRESS  
**Canonical repository:** `manish91082-coder/manish91082-coder.github.io`  
**Application root:** `gramsetu/marketplace/`  
**Active branch:** `gramsetu-front-end-space-efficiency-v1`  
**Main baseline at branch creation:** `31bba74f74300858e69f295c5ea30edc08dead1c`  
**Published marketplace:** https://manish91082-coder.github.io/gramsetu/marketplace/

---

## 1. Why this document exists

This file is the durable design decision record and resume checkpoint for GramSetu marketplace frontend work. It exists to prevent repeated interpretation, context drift, accidental scope expansion and loss of the exact last execution point when a chat thread ends or an execution is interrupted.

This file is subordinate to the owner-approved Product Architecture v1.0 and the project-level governance in `gramsetu/PROJECT-MASTER-CONTINUITY.md`. It does not change product scope, commerce-state policy or backend authorization boundaries.

### Owner intent captured from this execution

1. Continue the frontend work recorded in the previous GramSetu chat threads, especially the work on published catalogue imagery and public-page completion.
2. Newly discovered images had already been generated/discovered, but did not appear in the published HTML/product cards. Reconcile the frontend resolver, asset paths and public display.
3. The published marketplace wastes too much vertical and visual space. Images and objects dominate the screen; product discovery is pushed down.
4. Use world-class marketplace information architecture informed by large catalogues such as Amazon and Alibaba, without copying another brand's visual design.
5. Optimize the complete published marketplace, not just one hero or one screenshot. Product lists, category tiles, division cards, header, dashboards and Operations image galleries must share consistent density rules.
6. Save the assistant's interpretation, decisions, changed files, exact branch/commit, QA results, blockers and next action in repository continuity files so a new chat can resume without asking the owner to explain the whole project again.
7. Keep the work frontend-only and isolated from the image discovery pipeline, Neon and backend work.

### Screenshot evidence

The owner supplied two 1366 × 768 screenshots on 14 December 2026:

- Screenshot 1: a tall utility/header/navigation stack and a large two-column hero with a three-image editorial stage; the first viewport is almost entirely consumed by the hero.
- Screenshot 2: the three division cards repeat large photos for grain, food and craft after those same three division images have already appeared in the hero. The cards are tall and push category/product discovery below the fold.

The primary visual root cause is duplicate image hierarchy: the hero already presents three division photographs, then `experience.js` inserts another large image into each division card. A second root cause is oversized vertical geometry: hero/photo-stage height, section padding, division-card minimum height, category spacing and product-card image height combine to delay actual catalogue content.

---

## 2. Design research and interpretation

This is a design-pattern adoption, not a clone of Amazon or Alibaba.

### Research-derived principles

- Baymard Institute's 2026 homepage/category-navigation research highlights how homepage and navigation information architecture can bury useful category entry points when promotional or editorial content dominates.
- Product-list usability research emphasizes useful attributes, visible filter state, clear category paths and efficient comparison rather than oversized imagery alone.
- Alibaba's official buyer journey is built around search/discovery, narrowing choices, assessing supplier information and then contacting/requesting a quote. GramSetu must retain its own verification and evidence gates rather than invent seller assurance.

Source references for future reviewers:
- Baymard homepage/category navigation: https://baymard.com/blog/homepage-category-navigation
- Baymard product-list information: https://baymard.com/blog/product-listing-information
- Baymard product-list filtering: https://baymard.com/blog/product-listing-filtering
- Alibaba buyer/supplier discovery: https://buyer.alibaba.com/

### GramSetu-specific design rule

**Use imagery to identify a division or product, not as a substitute for information architecture.** One editorial image-stage can introduce the three divisions. The following division navigation should be compact and text-led. Category tiles and product cards should make the catalogue immediately scannable.

### Homepage information order

1. Compact utility and navigation system with persistent search and account/workspace entry.
2. Compact two-column hero: value proposition and actions on the left; one three-division editorial photo strip on the right.
3. Compact trust / evidence strip.
4. Three text-first division cards, with no repeated large photos.
5. Compact category discovery grid.
6. Six source-backed catalogue examples so users reach real catalogue records early.
7. District/locality discovery.
8. Producer/maker onboarding and supporting region/culture storytelling.

The three-division photo strip is the only large division-level image surface above the first category/product discovery areas. The photo stage must not be duplicated inside the division cards.

---

## 3. Space-efficiency design contract

### Header and top-of-page

- Desktop sticky header target: at most 115px at the 1366px acceptance viewport, including the compact masthead/navigation treatment in the measured header element.
- The utility strip, masthead, navigation and preview banner must stay compact, aligned and readable.
- Search remains prominent and visible. Compactness must not hide search, account/workspace entry, primary navigation or mobile shortcuts.
- Avoid extra blank bands and repeated promotional notices.

### Hero and division hierarchy

- Desktop hero target: at most 275px total height.
- Editorial photo stage target: at most 245px desktop; only three division images in one row.
- Mobile photo stage: one row of three division images, target at most 245px high; no horizontal overflow.
- Division cards are navigation cards, not a second photo gallery: target at most 160px high desktop and compact two-column layout mobile.
- Division cards use the same semantic counts, names and entry links. Do not create alternative seller, SKU, price or order objects.

### Category and product discovery

- Desktop category grid: six columns at normal desktop widths; up to eight at very wide displays if labels remain legible.
- Tablet category grid: four columns.
- Mobile category grid: two columns.
- Home product rail: six real source-catalogue examples from the canonical product records; exclude service-only record MP-0030. Label them as catalogue/reference records, not verified or orderable listings.
- Product grid remains 6 columns at 1366px, 8 at 1920px and 9 at 2560px.
- Mobile product grid remains two columns at 390px and 360px.
- Product image stage: 124–132px desktop and at least 108px mobile. The image must remain useful, not be reduced to a tiny icon.
- Product card titles, source/reference ID, district/locality, status and CTA remain readable. Description truncation is acceptable only when the complete information remains available in product detail.
- Never add fake “best seller”, “trending”, ratings, reviews, stock, price or delivery promises to fill visual space.

### Typography and component density

- Keep the existing Constitution Blue / Forest Green / Saffron / Ivory palette.
- Use predictable spacing tokens: 4, 8, 12, 16, 24 and 32px.
- Use consistent radii, subtle borders, low-elevation shadows and aligned baselines.
- Body text should normally remain 13–16px. Dense secondary metadata must not become illegible; mobile metadata should normally stay at or above 10.5–11px, with primary product titles and actions clearly larger.
- One primary action emphasis per block. Status chips must communicate actual evidence state, not marketing decoration.

### Marketplace browse/list pages

- Keep search, division/category and exact district filtering visible.
- Result count, active filters and clear-filter actions should remain easy to scan.
- Do not turn category pages into repeated hero pages. The user's next useful action is to compare products/records.
- Product card content order: image/reference visual → name → source/reference ID and locality → concise description → seller/verification state → price/stock/availability pending state → detail CTA.
- Product-list images and category/division references must keep explicit distinctions.

### Operations image galleries

- Keep all 584 legacy gallery records and 28 QA records. Use compact grids and preserve existing search/filter/pagination.
- All 13 browser-undecodable source paths are quarantined from the public resolver and replaced only with pre-existing family/category references where available.
- Original failed image paths are retained in manifests for audit.
- A fallback card/modal must visibly say **Category reference fallback** and show the original failed path plus displayed source SKU.
- Never label a category reference fallback as the exact SKU photograph.
- V2.6 gallery still has 12 aggregate-published candidates: 4 manually relevant preview-only, 2 provisional, 1 exact product-form hold and 5 rejected. The latter 8 remain Operations-only. CRAFT-0038 remains an aggregation exception, not a published image.

---

## 4. Canonical image truth and release counts

The current source branch's image index is authoritative for storefront product image candidates.

| Image class | Count | Permitted meaning |
|---|---:|---|
| Prior exact-SKU QA previews still decodable | 134 | SKU-specific visual preview only; rights pending |
| Manual visual relevance previews | 4 | SKU-specific visual preview only; source rights and seller provenance pending |
| Category references | 1,058 | Product-family/category reference, not exact SKU photography |
| Public product records | 1,196 | All have an image candidate |
| Products with no candidate | 0 | — |
| Browser-undecodable source paths quarantined | 13 | Original paths retained for audit; not active in resolver |
| Rights-cleared | 0 | Not approved for commercial publishing |
| Seller-photo-verified | 0 | No seller-authenticity claim |
| Production-eligible | 0 | No production product photography claim |

Invariant: **134 + 4 + 1,058 = 1,196**.

The 13 rejected paths are enumerated in `catalogue-image-index-v1.json` under `decode_rejected_source_paths`. Active resolver source count is 140. The service worker cache name remains `gramsetu-ui-v8-v26-review-and-catalogue`; its precache derives from active index sources plus the V2.6 review manifest.

Legacy image manifest: 584 records remain. 13 display entries use labelled category-reference fallbacks; each original failed path is preserved in `original_image_path`. Image-review manifest: 28 records remain, with five display fallbacks represented in the review manifest and labelled by the Operations card/modal.

---

## 5. Strict project boundaries

This release is **marketplace frontend only**.

Allowed:
- `gramsetu/marketplace/app.js`
- `gramsetu/marketplace/styles.css`
- `gramsetu/marketplace/experience.css`
- `gramsetu/marketplace/experience.js`
- `gramsetu/marketplace/index.html` only if a real shell/script/accessibility change is required; avoid replacing it
- `gramsetu/marketplace/e2e/marketplace.spec.cjs`
- Marketplace-specific image manifests and catalogue image index where needed for user-visible image correctness
- Marketplace-specific design/QA/continuity documents
- Marketplace-specific GitHub Actions workflows

Forbidden in this stream:
- Do not replace or modify `gramsetu/index.html`, the separate image-Operations dashboard.
- Do not modify V7 discovery/dispatcher workflows, parallel image workers, source discovery, retry queues, shard files or batch manifests.
- Do not modify Neon projects, schemas, tables, migrations or orchestration.
- Do not use TinyFish. The owner explicitly said not to use TinyFish in the GramSetu stream.
- Do not connect authentication, server persistence, registration POST, evidence upload, live seller approvals, live price/stock, serviceability, checkout, payments, orders or fulfilment here.
- Do not change proposed migration 0004.
- Do not present preview imagery as rights-cleared or seller-photo verified.

Keep `production_ready=false`.

---

## 6. Exact execution state — 14 December 2026

### Last known main state before this release

- PR #12 merged to main: `31bba74f74300858e69f295c5ea30edc08dead1c`.
- GitHub Pages deployment run 49265032958 succeeded.
- Live Pages browser run 49265036323: 120/120 Desktop + Mobile Chromium tests passed.
- Main-source browser run 49265036117: 117 passed, 2 failed and 1 flaky. It found ten additional undecodable WebP paths in the older source index even though the deployed live suite had passed.
- That source failure was treated as a real source data issue. The current branch quarantines all 13 known undecodable paths and expands the full-source image decode audit.

### Current feature branch work completed so far

Branch: `gramsetu-front-end-space-efficiency-v1`

Files changed:
- `catalogue-image-index-v1.json`: remove 13 undecodable paths, use existing category/family references for fallbacks, downgrade ten affected exact-SKU records to CATEGORY_REFERENCE; current counts 134 + 4 + 1,058.
- `legacy-hosted-image-manifest.json`: preserve original failed paths and show 13 explicit category-reference fallbacks.
- `image-review-manifest.json`: preserve original failed paths and show five explicit category-reference fallbacks.
- `app.js`: compact homepage hero; text-first division cards; compact category grid; six source-backed product examples before district/maker/culture content.
- `experience.js`: removed duplicate division-card image insertion from both index and legacy image hydration; added Operations fallback labels/details for QA image cards.
- `experience.css`: appended F1 responsive space-efficiency rules; header, hero, stage, trust strip, division cards, categories and product cards are compact and responsive.
- `e2e/marketplace.spec.cjs`: 13-source quarantine count, 140 offline index paths, 576-union image path/decode test, homepage geometry/duplicate-image/product-rail acceptance, legacy fallback display test, and division-card no-duplicate-photo assertion.
- `.github/workflows/gramsetu-marketplace-browser-e2e.yml`: active feature branch is allowlisted for source browser QA.
- `.github/workflows/gramsetu-marketplace-live-pages-e2e.yml`: public asset smoke-check includes `v26-image-candidates.json`.

Latest feature commits before continuity documents were written:
- Homepage refactor: `85d5b8d4c695054ef8a257cec6271c6629b0efb3`
- Division photo removal and compact CSS: `248df5d995bda3721cf0a65cdb13449e4e7e4719`
- Operations image card/modal repair: `33fe7c30e7be763e9a1eacb3a5217bae7d6f051c`
- E2E acceptance extension: `070457c9115ba4a53efe178824404336178ec17a`
- Source workflow allowlist: `b0fb22d2461fbef2ba7c25c56a27c6092e909169`
- Live smoke manifest: `e9b29d687b1a4193789012dc681935ec1044cc17`
- Image index commit containing 13-source quarantine: `db84b9e11ff42bf8d0fc680f0c83b92c0d0f4fe3`
- Legacy fallback manifest: `95833dbb63cbfeb9a60e43f7801d0f4abbc90569`
- QA preview fallback manifest: `2df1a9a33ca9b560040a1c7fba88b29007596082`
- Experience CSS: `9e879ddbcf66332ed6c4d3a7741f2a063a15a1b2`

**Important:** no source browser QA has yet been run against the latest feature branch commit set. No PR for this feature branch has yet been opened. No new Pages deployment has been triggered for this feature branch. Do not claim the design is live or the release accepted yet.

### Remaining validation gate

1. Re-read the latest branch files and check the exact branch head.
2. Confirm JS syntax / manifest JSON validity and E2E selectors.
3. Run source Chromium Desktop + Mobile browser QA on the exact branch head.
4. Fix any real visual/test/decode failures; never weaken assertions to manufacture a green result.
5. Create a PR with exact evidence and update this document.
6. Merge only after source QA success.
7. Verify Pages deployment for the exact merge SHA.
8. Run live Pages Desktop + Mobile QA against the public deployed URL; verify exact-SHA deployment and public asset smoke checks.
9. Update `PROJECT-MASTER-STATUS.json`, `PROJECT-MASTER-CONTINUITY.md`, `QA-REPORT.md`, and this file with exact release evidence.
10. Preserve `production_ready=false`.

---

## 7. Append-only prompt and decision ledger

### 14 December 2026 — continuation request

**Owner instruction summary:** continue the previous GramSetu New 6/New 7 work, check the canonical GitHub project and continuity, ensure already-discovered images appear in published HTML, finish the requested frontend corrections.

**Interpretation locked:** first reconcile main and public deployment, then image resolver/display, then responsive design and QA. Do not rerun image discovery or touch backend streams.

### 14 December 2026 — screenshot critique

**Owner instruction:** all objects and images use excessive space across the published HTML; space is not being used properly; design architecture should reflect Amazon, Alibaba and other world-class ecommerce marketplaces; finish the work quickly; persist future prompts/interpretations so any new chat can resume at the exact last execution point.

**Interpretation locked:**
- The screenshot's repeated hero and division-card photos are a design defect, not an aesthetic preference to debate.
- Retain three authentic division photographs once in the compact editorial stage; remove the repeated photos from division cards.
- Move category discovery and real catalogue examples up, before district/culture/onboarding storytelling.
- Keep the existing product truth and trust boundary. Do not add commercial claims to imitate other marketplaces.
- Apply a consistent density system to all product/list/category/dashboard/Operations screens, with minimum image usefulness and readable text.
- Create a canonical resume document and update it after each material execution checkpoint.

### 14 December 2026 — source image decode finding

**Observed:** main-source browser test found ten additional WebP paths returning HTTP responses but failing browser image.decode(), in addition to the previously rejected three.

**Decision:** quarantine all 13 paths from the active resolver. Replace with existing family/category references only; downgrade exact-SKU claim where the original exact file failed; preserve original failed paths and show a visible fallback label. Do not hide the failure by weakening browser tests.

### Append rule for future turns

Every material owner prompt or scope decision must be logged with:
- date and short prompt summary;
- assistant interpretation, distinguishing owner requirement from suggestion;
- project boundary and files allowed/forbidden;
- actual files changed;
- branch, exact commit SHA and PR/deployment IDs where available;
- tests run, pass/fail counts and failures found;
- current blocker and the one next deterministic action.

Do not record a proposed action as completed. Do not overwrite prior checkpoints. Append a new dated section.

---

## 8. Copy-ready new-chat resume prompt

Paste this into a new GramSetu marketplace chat:

> Resume ONLY the GramSetu marketplace frontend space-efficiency release. First read `gramsetu/marketplace/FRONTEND-DESIGN-SYSTEM-AND-EXECUTION-CONTINUITY.md`, then read `gramsetu/PROJECT-MASTER-CONTINUITY.md`, `gramsetu/PROJECT-MASTER-STATUS.json`, `gramsetu/marketplace/QA-REPORT.md` and the current product-architecture source. Inspect the canonical GitHub repo's current main SHA, active feature branch, open PRs and latest GitHub Actions runs before changing anything. Continue from the exact last checkpoint recorded in the continuity document; do not repeat completed work or rely on old branch/test claims.
>
> Scope: `gramsetu/marketplace/` frontend only. Do not touch `gramsetu/index.html`, V7 discovery/dispatcher/worker files, Neon, DB/migrations, TinyFish or backend integration. Do not add fake seller/price/stock/ratings/checkout.
>
> The owner wants Amazon/Alibaba-informed high-density marketplace architecture: compact header, one 3-division editorial image strip, no duplicate division photos, category grid and real source-catalogue products early, compact readable cards, consistent search/filter and responsive density. The 13 browser-undecodable source paths must remain quarantined; use explicit category-reference fallback labels and preserve original paths for audit. Keep 1196 public records covered and keep rights/seller verification/production counts honest.
>
> Run exact-SHA source browser QA, fix real failures, then PR, exact-SHA Pages deployment and separate live Pages Desktop + Mobile QA. Update this file and the master continuity/status after each material checkpoint. Keep `production_ready=false`.

---

## 9. Release acceptance checklist

- [ ] Source branch JS/manifest syntax checks pass.
- [ ] Homepage: compact 1366 × 768 geometry passes; only one set of three division photos; division cards text-first.
- [ ] Category grid and six source-backed product examples are visible early.
- [ ] Desktop product density: 6/8/9 columns at 1366/1920/2560.
- [ ] Mobile product density: 2 columns at 390/360; mobile search visible; no horizontal overflow.
- [ ] Product images remain useful; metadata and actions are readable.
- [ ] All 1,196 public product records have an active image candidate.
- [ ] All active index/legacy/QA/V2.6 image source paths return HTTP success and browser-decode.
- [ ] All 13 rejected original paths remain quarantined and preserved for audit.
- [ ] All 584 legacy Operations records and 28 QA review records remain searchable/paginated.
- [ ] Fallback cards/modal explicitly distinguish category reference from exact SKU photo.
- [ ] Five registration journeys, six workspaces, Ops/Admin tabs, route harness and role actions remain intact.
- [ ] Source Desktop + Mobile Chromium suite passes on exact PR head.
- [ ] Pages deployment succeeds on exact merge SHA.
- [ ] Live Desktop + Mobile Chromium suite passes on exact deployed SHA.
- [ ] Owner physical-device, WebKit/Safari and manual accessibility review remains correctly marked pending until performed.
- [ ] Backend and production-commerce boundaries remain unchanged; `production_ready=false`.
