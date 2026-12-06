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
- Brand review PASS: 0
- Human-approved: 0
- Public review copies: 0
- Production bucket images: 0
- New production HTML embeds: 0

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

Online hosting path (LIVE): `https://manish91082-coder.github.io/gramsetu/`. Existing root `index.html` and `privacy.html` were not modified. Deployment commit: `e8b3feecea941c0ef4eed5c6e287905b99538d22`.

## 7. Exact current blocker

- GitHub Pages repository exists, is public, has Pages enabled, and current user has push/admin permission. Root has `index.html` and `privacy.html`; project files belong under `gramsetu/`.
- **Online progress/control page is LIVE:** `https://manish91082-coder.github.io/gramsetu/`.
- GitHub Pages deployment workflow succeeded for commit `e8b3feecea941c0ef4eed5c6e287905b99538d22`.
- This page is a progress/control snapshot only; it is not yet the 1,203-SKU product catalogue and is not yet connected to Neon through a browser API.
- Static local Autopilot v3.1 is not an online database-connected application.
- Neon database and object storage exist; public review/production image buckets are empty.
- Existing seven image binaries have not yet passed brand/product-form visual review and have not been embedded.

## 8. Immediate next actions — resume exactly here

1. The online progress/control page and continuity document are deployed to GitHub Pages `/gramsetu/`; the Pages workflow succeeded.
2. Keep the live URL `https://manish91082-coder.github.io/gramsetu/` and root homepage/privacy files intact.
3. Connect the online control page to a secure Neon API/database path; do not expose database-owner credentials in browser JavaScript.
4. Re-review the seven existing staged originals using only the user's brand-free and product-form rules; crop/retouch brand labels where appropriate, but do not remove photographer watermarks.
5. Generate optimized WebP and embed/publish only after brand/product-form review.
6. Process the selected 200 SKU in 50-SKU batches; then continue remaining eligible queue until 1,110 eligible records are handled.
7. Update both `gramsetu_project_continuity` and this file after each completed batch. Record searched, candidate, rejected-brand, crop/retouch, approved, WebP, public URL and HTML-embedded counts separately.
8. Replace the status snapshot on the live page after every completed batch. Keep the online catalogue as the source of truth; offline HTML is a secondary backup.

## 9. Rules for future chats

- Resume from this file and Neon continuity row `GRAMSETU-IMAGE-CATALOGUE`.
- Do not ask the user again what image policy they want; it is recorded above.
- Do not restart from Batch42D or recreate the 1,203-SKU baseline.
- Do not add category slices to the 200 total; they overlap.
- Do not say an image is complete merely because a URL, candidate, hash or private staged binary exists. Completion means the correct product form is shown, visible brand identity is absent, image is published, and the live HTML renders it.
- Do not tell the user to install another extension or run another local dashboard unless all direct cloud routes fail and the user explicitly needs a fallback.
