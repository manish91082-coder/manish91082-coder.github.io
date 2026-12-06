# GRAMSETU — Permanent Project Continuity

**Updated:** 6 December 2026, 18:00 IST  
**Project key:** `GRAMSETU-IMAGE-CATALOGUE`  
**Current policy:** `BRAND-FREE-v1`  
**Primary goal:** Complete product images for the 1,203-SKU GramSetu catalogue and keep the updated catalogue online.  
**Language:** Hindi-first

## 1. User's controlling image instruction (highest priority)

The user clarified that the task is NOT to search only for licensed images and NOT to make licence research the primary image-selection gate.

Find the correct, recognisable product image with **no visible company, manufacturer, retailer, seller or local-business brand identity**.

Examples:
- Wheat SKU → plain wheat grains/kernels.
- Pani puri SKU → pani puri/golgappa.
- Phenyl SKU → plain phenyl liquid or an unbranded bottle.
- Flour SKU → flour, not a wheat field.
- Cow-dung manure SKU → actual manure or granules.

Rules:
1. Reject visible company/seller logos, brand names, shop names, branded product labels, QR/barcodes that identify a brand, and commercial watermark overlays.
2. Plain unbranded paper, pouch, jar, bottle, carton or container is allowed.
3. If a brand name appears only on a removable wrapper/label or an unimportant edge, crop or retouch that branded area while preserving the true product appearance. Record what was edited. Do not alter product identity, quantity, colour, texture or claims.
4. If branding cannot be removed cleanly, reject the candidate and find another.
5. Do not remove photographer/copyright watermarks. Reject those images or find a clean alternative.
6. Do not use a generic substitute for a different product form. When uncertain, leave the SKU pending.
7. Generic product-type references must not be described as GramSetu seller, maker, batch, lot, quality, stock or Madhya Pradesh origin photographs.
8. Keep source URL and attribution/provenance metadata when available, but do not make licence research the main selection queue or a blocker requested by the user. Commercial reuse can still carry copyright risk; never claim that brand removal clears copyright.

## 2. Canonical catalogue baseline

The last complete, independently checksum-verified archive recovered is **v1.50 Batch42C**, not v1.69.
- Unique SKUs: 1,203
- Photo Pending: 1,058
- Remote Commons references: 52
- Legacy AI concept SKU records: 93 (64 unique concept image assets)
- Eligible actual-image refresh queue: 1,110 = 1,058 pending + 52 remote references
- v1.50 archive SHA-256: `724cdb141da6dfb538d57776744e8963030e5e55f94c2f1a964b272b73c9ea91`
- ZIP CRC and sidecar: PASS
- v1.69 full archive, sidecar, 936-row queue and matching ledgers: NOT RECOVERED

Never relabel v1.50 as v1.69. If a newer authoritative release is recovered, reconcile by exact product IDs before changing the baseline.

## 3. Current selected 200-SKU work scope

The selected 200 SKUs are one unique scope. The category batches below are overlapping slices of those same 200, not additional products:
- Batch43 Gobar: 32
- Batch44 Gomutra + Panchagavya: 64
- Batch45 Biogas: 33
- Batch46 Crafts + Textiles: 52
- Batch47 Food + Spices: 19
- Total unique selected scope: 200

## 4. Verified cloud state (Neon)

Neon project: `gramsetu-media-catalog`  
Project ID: `wild-glitter-21378769`  
Branch ID: `br-dry-firefly-bipkh5qy`

Buckets:
- `gramsetu-review-staging` — private originals
- `gramsetu-review-previews` — public review previews (currently empty)
- `gramsetu-product-images` — approved production images (currently empty)

Database tables:
- `gramsetu_media_assets`
- `gramsetu_media_batches`
- `gramsetu_image_policy`
- `gramsetu_project_continuity`

Persisted policy: `BRAND-FREE-v1`  
Persisted continuity key: `GRAMSETU-IMAGE-CATALOGUE`

Seven Batch42D originals exist in private staging and their source SHA-1 and binary SHA-256 were verified:
- `MP-0137` dried ginger slices
- `MP-0138` crystallized ginger/candy reference
- `MP-0161` dried turmeric fingers
- `MP-0162` turmeric powder
- `MP-0177` millet flakes
- `MP-0179` ginger powder
- `CRAFT-0046` bamboo basket

Current counts:
- Private staged originals: 7
- SHA-1 verified: 7
- SHA-256 verified: 7
- Remote visual image candidates: 10 distinct SKU mappings
- Visual brand-free thumbnail screen PASS: 10
- Human-approved original binaries: 0
- Public review copies: 0
- Production bucket images: 0
- New production HTML embeds: 0
- Additional Pani Puri reference example: 1, but no Pani Puri SKU in recovered v1.50 master
- OPP-0105 phenyl remains pending to avoid reusing FRD-050's same image.

All seven remain `PENDING_REVIEW`; hash verification is not the same as brand/product-form approval.

## 5. Existing tools/builds and their correct status

- Chrome extension v1.2.0: not required for the user's requested workflow; do not make it the main path.
- Local Image Autopilot v3/v3.1: local HTML tools only; not online-hosted, not connected to Neon, and not the production source of truth.
- GramSetu Image Execution v5: engineering/recovery board derived from v1.50; not v1.69 and not image-complete.
- Direct Neon image import: 7 original binaries staged and hashed, but no HTML embedding yet.

## 6. Required target architecture

Primary deliverable is an **online-hosted GramSetu catalogue**, not a sequence of local HTML files.

Preferred flow:
1. Online catalogue / control page.
2. Central Neon database stores product ID, chosen image source, brand-review outcome, crop/retouch notes, image file key, hash, batch and HTML status.
3. Neon object storage keeps original and optimized WebP files.
4. Batch worker discovers/obtains product-form images; brand-review check rejects visible branding; crop/retouch can remove a removable label.
5. Approved WebP files are published to the public production bucket.
6. Online HTML reads the central product/image data and renders the new files.
7. Continuity checkpoint is updated after each batch; HTML and status snapshot are deployed online.

Online hosting path (LIVE): `https://manish91082-coder.github.io/gramsetu/`. Existing root `index.html` and `privacy.html` were not modified. The current progress page includes a remote image-candidate gallery and a Neon read-only status client with static `status.json` fallback. Current confirmed Pages deployment: commit `92dfda55231111aa189b21f43ca54b4713ab5a25` (workflow success).

## 4A. First brand-free visual candidate batch (6 December 2026)

Ten distinct SKU-matched remote image candidates were visually inspected at search-preview resolution and recorded in `gramsetu_image_candidates` with `visual_brand_status=PASS` and `product_form_status=PASS`:
- MP-0137 dried ginger slices
- MP-0138 crystallised ginger candy
- MP-0161 dried turmeric fingers
- MP-0162 turmeric powder
- MP-0164 dehydrated onion flakes
- MP-0165 onion powder
- MP-0167 guava pulp/puree
- MP-0177 millet flakes
- FRD-001 wheat
- FRD-050 phenyl (plain unlabelled bottle)

Pani Puri/Golgappa has one reference-only image example, but there is no matching Pani Puri SKU in the recovered v1.50 master. The same phenyl photo is deliberately NOT assigned to OPP-0105; that SKU remains pending to avoid reusing one generic photo across two SKUs.

Important: These are remote image URLs, not locally downloaded originals or Neon-stored binaries. Thumbnail-level visual review is not full-resolution QA. New WebP files: 0; production HTML embeds: 0. External image URLs can change or block hotlinking.

## 7. Exact current blocker

- GitHub Pages repository exists, is public, has Pages enabled, and current user has push/admin permission. Root has `index.html` and `privacy.html`; project files belong under `gramsetu/`.
- **Online progress/control page is LIVE:** `https://manish91082-coder.github.io/gramsetu/`.
- GitHub Pages deployment workflow succeeded for commit `e8b3feecea941c0ef4eed5c6e287905b99538d22`.
- This page is a progress/control snapshot only; it is not yet the 1,203-SKU product catalogue and is not yet connected to Neon through a browser API.
- Static local Autopilot v3.1 is not an online database-connected application.
- Neon database and object storage exist; public review/production image buckets are empty.
- Existing seven image binaries have not yet passed brand/product-form visual review and have not been embedded.

## 8. Immediate next actions — resume exactly here

1. The online progress/control page and candidate gallery are deployed to GitHub Pages `/gramsetu/`; the Pages workflow succeeded for the previous candidate snapshot deployment.
2. Keep the live URL `https://manish91082-coder.github.io/gramsetu/` and root homepage/privacy files intact.
3. Verify the hosted page reads the safe Neon public snapshot table through `@neon/neon-js` with anonymous read-only access; the API grants SELECT only on `gramsetu_public_dashboard_snapshot`, not media tables.
4. Download the ten remote visual candidate originals where source access allows; inspect full-resolution for visible brand/logo and product form.
5. Crop/retouch removable brand labels only; never remove photographer/copyright watermarks.
6. Store originals, generate WebP and embed into the online catalogue after visual check. Do not reuse one generic product image across different SKUs.
7. Process selected 200 SKU in 50-SKU batches; then continue the remaining eligible queue until 1,110 records are handled.
8. Update Neon continuity, public snapshot, `status.json` and this file after each completed batch.

## 9. Rules for future chats

- Resume from this file and Neon continuity row `GRAMSETU-IMAGE-CATALOGUE`.
- Do not ask the user again what image policy they want; it is recorded above.
- Do not restart from Batch42D or recreate the 1,203-SKU baseline.
- Do not add category slices to the 200 total; they overlap.
- Do not say an image is complete merely because a URL, candidate, hash or private staged binary exists. Completion means the correct product form is shown, visible brand identity is absent, image is published, and the live HTML renders it.
- Do not tell the user to install another extension or run another local dashboard unless all direct cloud routes fail and the user explicitly needs a fallback.


## 10. Live online state update — 6 December 2026

- GitHub Pages candidate gallery is published at `https://manish91082-coder.github.io/gramsetu/`; latest confirmed Pages workflow for the 10-candidate snapshot succeeded.
- Neon Data API is enabled on the GramSetu branch with Managed Better Auth. The only anonymous-readable table is `gramsetu_public_dashboard_snapshot`; RLS is on, SELECT only is granted to `anonymous`, and no media tables or writes are exposed.
- Hosted HTML uses `@neon/neon-js` with anonymous read-only mode to read the public snapshot. Browser-side token exchange has not been independently confirmed; `status.json` is the static fallback.
- Ten distinct remote visual candidates are stored in `gramsetu_image_candidates`: MP-0137, MP-0138, MP-0161, MP-0162, MP-0164, MP-0165, MP-0167, MP-0177, FRD-001, FRD-050.
- Pani Puri/Golgappa is an example only; no matching product SKU appears in recovered v1.50. OPP-0105 remains pending because FRD-050 already uses the plain bottle photograph; do not duplicate the same photo across SKUs.
- These ten are remote preview URLs only. Full-resolution QA, download into Neon, WebP creation and product-catalogue embedding are all still 0.
- Local continuity archive SHA-256: `468068d5745bf05f103795e71376d9025fa4184d0055930ec9bc0b07294b217a` (refresh it after any further state change).


## 11. Batch 01 HTML image insertion — 6 December 2026

- Online review board: `https://manish91082-coder.github.io/gramsetu/batch-01.html`.
- Local HTML file: `GRAMSETU-BRAND-FREE-IMAGE-BATCH-01.html`.
- Ten separate SKU image URLs are now placed in HTML img elements: MP-0137, MP-0138, MP-0161, MP-0162, MP-0164, MP-0165, MP-0167, MP-0177, FRD-001 and FRD-050.
- A Pani Puri/Golgappa reference card is shown separately, not assigned to a SKU because no matching Pani Puri SKU was found in the recovered v1.50 master.
- Dashboard link: `https://manish91082-coder.github.io/gramsetu/` → Batch 01.
- The images are rendered from external image URLs. This is a review HTML with ten image tags, not a self-contained binary image package. No local WebP assets have been created, no production Neon image objects uploaded, and full-resolution pixel QA has not yet been completed.
- No product image is shared between two SKU IDs. OPP-0105 remains pending for its own distinct phenyl image.

### Exact resume point
Open Batch 01 HTML and check whether all ten images render. Replace any failed/hotlink-blocked source. Then retrieve original binaries where the source allows, create optimized WebP, store them centrally and embed the approved asset into the main catalogue. Continue the next SKU batch after these ten; do not repeat these IDs.
