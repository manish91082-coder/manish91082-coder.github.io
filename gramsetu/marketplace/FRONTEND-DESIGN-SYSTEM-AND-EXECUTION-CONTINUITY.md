# GramSetu Marketplace — Frontend Design System & Execution Continuity

**Document ID:** GRAMSETU-MP-FRONTEND-CONTINUITY-002  
**Version:** 1.0.0  
**Date:** 14 December 2026  
**Status:** ACTIVE · FINAL-V2 SOURCE QA IN PROGRESS  
**Canonical repository:** `manish91082-coder/manish91082-coder.github.io`  
**Application root:** `gramsetu/marketplace/`  
**Active branch:** `gramsetu-front-end-space-efficiency-final-v2`  
**Main baseline at branch creation:** `abd602ee4834669058288a5ee26a1bbae0b6a21d`  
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
- All 22 browser-undecodable source paths are quarantined from the public resolver and replaced only with pre-existing family/category references where available.
- Original failed image paths are retained in manifests for audit.
- A fallback card/modal must visibly say **Category reference fallback** and show the original failed path plus displayed source SKU.
- Never label a category reference fallback as the exact SKU photograph.
- V2.6 gallery still has 12 aggregate-published candidates: 4 manually relevant preview-only, 2 provisional, 1 exact product-form hold and 5 rejected. The latter 8 remain Operations-only. CRAFT-0038 remains an aggregation exception, not a published image.

---

## 4. Canonical image truth and release counts

The current source branch's image index is authoritative for storefront product image candidates.

| Image class | Count | Permitted meaning |
|---|---:|---|
| Prior exact-SKU QA previews still decodable | 125 | SKU-specific visual preview only; rights pending |
| Manual visual relevance previews | 4 | SKU-specific visual preview only; source rights and seller provenance pending |
| Category references | 1,059 | Product-family/category reference, not exact SKU photography |
| Generated category illustrations | 8 | Generated fallback, not product photography |\n| Public product records | 1,196 | All have an image candidate |
| Products with no candidate | 0 | — |
| Browser-undecodable source paths quarantined | 22 | Original paths retained for audit; not active in resolver |
| Rights-cleared | 0 | Not approved for commercial publishing |
| Seller-photo-verified | 0 | No seller-authenticity claim |
| Production-eligible | 0 | No production product photography claim |

Invariant: **125 + 4 + 1,059 + 8 = 1,196**.

The 22 rejected paths are enumerated in `catalogue-image-index-v1.json` under `decode_rejected_source_paths`. Active resolver source count is 131. The service worker cache is `gramsetu-ui-v9-space-efficiency-image-audit`; its precache derives from active index sources plus the V2.6 review manifest.

Legacy image manifest: 584 records remain. 21 display entries use labelled category-reference fallbacks and one entry uses a generated category illustration; each original failed path is preserved in `original_image_path`. Image-review manifest: 28 records remain, with six display fallbacks represented in the review manifest and labelled by the Operations card/modal.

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

### Main baseline and prior release
- Clean branch base main: `abd602ee4834669058288a5ee26a1bbae0b6a21d`.
- PR #12 merged at `31bba74f74300858e69f295c5ea30edc08dead1c`; Pages deployment `49265032958` SUCCESS; live Desktop + Mobile QA `49265036323` 120/120 passed.
- Main-source run `49265036117`: 117 passed, 2 failed, 1 flaky. It exposed further HTTP-200 but browser-undecodable WebP files; source integrity was not accepted.

### Active clean release branch
- Active branch: `gramsetu-front-end-space-efficiency-final-v2`.
- Latest code checkpoint: `a5b18cd9ba044461616ca7d367f3347c481b4454`.
- First canonical design-document commit: `99938aa4fa4429b811eb834e3db72f65c9cdd933`.
- Run `49290463525` was cancelled after a continuity-document commit; it was not a test failure. Run `49291386764` started on the pre-consolidation documentation head. The consolidated documentation checkpoint supersedes it; inspect the newest Actions run and confirm it tests the current branch head exactly.
- No PR, merge, Pages deployment or live QA exists yet for final-v2.

### Implemented
- `app.js`: slim homepage catalogue-scope notice; six real catalogue examples; service-only MP-0030 excluded.
- `experience.css`: compact desktop header/hero/stage/trust/division spacing; 2560px product grid has nine columns with minimum 180px card width; responsive mobile/tablet layout.
- `experience.js`: text-first division cards; no duplicate homepage category-tile photos; one three-image editorial stage; product-card imagery retained; fallback cards/modals expose category-reference/generated-illustration state and original failed-source provenance; FRD-044 blank path uses an explicit generated illustration.
- `catalogue-image-index-v1.json`: 22 undecodable originals quarantined; 1,196 public products covered by 125 QA-pass SKU previews + 4 manual relevance preview-only candidates + 1,059 category references + 8 generated category illustrations.
- `legacy-hosted-image-manifest.json`: 584 records / 562 unique display paths / 21 category-reference fallbacks / one generated illustration.
- `image-review-manifest.json`: 28 records / 23 unique paths / six fallbacks.
- `v26-image-candidates.json`: 12 aggregate-published candidates; CRAFT-0038 remains a non-published aggregation exception.
- `sw.js`: cache `gramsetu-ui-v9-space-efficiency-image-audit`; precaches 131 active index paths plus V2.6 review assets; network-first catalogue refresh remains intact.
- `e2e/marketplace.spec.cjs`: exact 567-path inventory; HEAD and browser decode checks; 22-source quarantine assertion; offline cache count; 2560px minimum card width; compact header; one homepage editorial photo surface; no duplicate division/category images; early category/product discovery.

### Image truth
1,196 public products = 125 QA-pass SKU previews + 4 manual relevance previews + 1,059 category references + 8 generated category illustrations. Active index paths 131; legacy 584 rows / 562 display paths; QA 28 rows / 23 paths; V2.6 12 paths; combined display union 567. Rights-cleared 0, seller-photo-verified 0, production-eligible 0.

### Next deterministic action
1. Inspect the newest source browser run for this branch and match its SHA to the current branch head.
2. On failure, inspect logs/artifacts and fix the actual code, image, layout or selector issue. Never weaken assertions to force green.
3. Once source Desktop + Mobile QA passes, review the complete diff and open a scoped PR.
4. Merge only after source pass, with expected-head SHA; verify Pages deployment and separate live Desktop + Mobile QA.
5. Update this document, master continuity/status, QA report and continue prompt with exact evidence. Keep `production_ready=false`.

### Scope boundary unchanged
Marketplace frontend only. Do not change `gramsetu/index.html`, V7 discovery/dispatcher/workers, Neon, DB migrations, TinyFish, backend/authentication, registration APIs, checkout, orders, payments or seller verification. Physical Android/iOS, WebKit/Safari, screen reader, keyboard/focus, reduced-motion and touch-target acceptance remain pending.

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

**Decision:** quarantine all 22 paths from the active resolver. Replace with existing family/category references only; downgrade exact-SKU claim where the original exact file failed; preserve original failed paths and show a visible fallback label. Do not hide the failure by weakening browser tests.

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

> Resume ONLY GramSetu marketplace frontend space-efficiency work. First read `gramsetu/marketplace/FRONTEND-DESIGN-SYSTEM-AND-EXECUTION-CONTINUITY.md` in the active branch, then read `gramsetu/PROJECT-MASTER-CONTINUITY.md`, `gramsetu/PROJECT-MASTER-STATUS.json`, `gramsetu/marketplace/QA-REPORT.md` and `gramsetu/marketplace/CONTINUE-PROMPT.md`. Inspect current main SHA, active branch head, open PRs and latest Actions runs before changing anything. Continue from the exact run/commit/next action recorded here; do not repeat completed work or trust stale branch claims.

> Active branch: `gramsetu-front-end-space-efficiency-final-v2`. Code checkpoint `a5b18cd9ba044461616ca7d367f3347c481b4454`; first continuity-document commit `99938aa4fa4429b811eb834e3db72f65c9cdd933`. Runs `49290463525` and `49291386764` were cancelled/superseded by documentation commits, not browser-test failures. First fetch the current branch head and newest Actions run; confirm exact SHA match.

> Locked design: compact header; one three-division editorial image strip; text-first division cards; no duplicate homepage category photos; category grid and six source-backed catalogue examples early; readable product cards; 6/8/9 desktop columns at 1366/1920/2560 with minimum 180px cards at 2560; two mobile columns at 360/390; no horizontal overflow.

> Image contract: 1,196 public products = 125 QA-pass SKU previews + 4 manual visual-relevance previews + 1,059 category references + 8 generated category illustrations. Active index 131 paths. Legacy gallery 584 rows / 562 display paths / 21 category fallbacks / 1 generated illustration. QA gallery 28 rows / 23 paths / 6 fallbacks. V2.6 gallery 12 paths. Combined union 567. All 22 corrupt original paths stay quarantined and preserved; never re-add without successful browser Image.decode(). Rights-cleared/seller-photo-verified/production-eligible remain zero.

> Scope: marketplace frontend only. Do not touch `gramsetu/index.html`, V7 discovery/dispatcher/workers, Neon, DB/migrations, TinyFish or backend. Run exact-SHA Desktop + Mobile source QA, inspect logs/artifacts and fix real failures without relaxing assertions, then PR, expected-head merge, Pages deployment and separate live Desktop/Mobile QA. Update continuity/status/QA/prompt after each material checkpoint. Keep `production_ready=false`.

---

## 9. Release acceptance checklist

- [ ] Source branch JS/manifest syntax checks pass.
- [ ] Homepage: compact 1366 × 768 geometry passes; only one set of three division photos; division cards text-first.
- [ ] Category grid and six source-backed product examples are visible early.
- [ ] Desktop product density: 6/8/9 columns at 1366/1920/2560.
- [ ] Mobile product density: 2 columns at 390/360; mobile search visible; no horizontal overflow.
- [ ] Product images remain useful; metadata and actions are readable.
- [ ] All 1,196 public product records have an active image candidate.
- [ ] Exact inventory remains 131 index + 562 legacy + 23 QA + 12 V2.6 unique paths; union 567; every displayed path returns HTTP success and browser-decodes.
- [ ] All 22 rejected original paths remain quarantined and preserved for audit.
- [ ] All 584 legacy Operations records and 28 QA review records remain searchable/paginated.
- [ ] Fallback cards/modal explicitly distinguish category reference from exact SKU photo.
- [ ] Five registration journeys, six workspaces, Ops/Admin tabs, route harness and role actions remain intact.
- [ ] Source Desktop + Mobile Chromium suite passes on exact PR head.
- [ ] Pages deployment succeeds on exact merge SHA.
- [ ] Live Desktop + Mobile Chromium suite passes on exact deployed SHA.
- [ ] Owner physical-device, WebKit/Safari and manual accessibility review remains correctly marked pending until performed.
- [ ] Backend and production-commerce boundaries remain unchanged; `production_ready=false`.
