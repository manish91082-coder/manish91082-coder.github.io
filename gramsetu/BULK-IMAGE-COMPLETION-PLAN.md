# GramSetu Bulk Image Completion Plan
**Track:** BULK-IMAGE-COMPLETION-v1  
**Checkpoint date:** 7 December 2026  
**Scope:** Only `/gramsetu/` in `manish91082-coder/manish91082-coder.github.io`. Neon project `gramsetu-media-catalog`, branch `br-dry-firefly-bipkh5qy`.

## Mission
Complete the verified product-image coverage for the 1,110-SKU eligible image queue in the 1,203-SKU catalogue. The selected-200 scope remains the first controlled pilot tranche; after its queue is exhausted, continue the remaining eligible records without restarting or duplicating prior work.

## Verified starting checkpoint
- Selected-200 tracker (live Neon): 200 unique SKUs.
- `AI_QA_PASS_PREVIEW_PUBLISHED_RIGHTS_PENDING`: 73.
- `PIXEL_QA_PASS_MAPPING_HOLD`: 6.
- `PENDING_DISCOVERY`: 121.
- Human approvals: 0.
- Production embeds: 0.
- Latest review gallery source: `gramsetu/batch60-review-gallery.html`, 47 image tags.
- BATCH66: one review-only WebP for `KBR-05-046`; no production promotion.
- Master catalogue baseline: v1.50 Batch42C, 1,203 SKUs; eligible queue 1,110. Do not claim v1.69 as verified.

## Batch architecture
Use 100-SKU discovery waves, with a 200-SKU maximum only where category and source quality allow. Split every wave into:
1. **Discovery manifest (100 SKUs):** exact SKU, product name, category, source page, direct image URL, material/form evidence, visible-brand screen, duplicate check, source-access result.
2. **Candidate preflight:** reject branded pixels, packaging-only photos when product-only is required, wrong material, wrong product form, collages, generic stock images and reused images. Record holds/rejections rather than forcing a match.
3. **Binary pipeline:** download original, validate content type and image signature, compute SHA-256, convert to WebP, verify dimensions/size/hash, publish to review-only GitHub Pages gallery and/or Neon review bucket.
4. **Ledger sync:** candidate row, media asset row, batch ledger, selected-scope tracker, dashboard snapshot, status.json and CONTINUITY.md must agree.
5. **Review gate:** visual brand/product-form screen can qualify a review candidate; full-resolution pixel QA, rights review and human approval remain separate gates.
6. **Production gate:** only human-approved and rights-cleared assets may be copied to production storage and embedded in the live catalogue.

## Throughput plan
- Wave size: 100 SKU IDs, one immutable manifest per wave.
- Binary upload chunks: 20–25 images per GitHub Actions run to reduce timeout and isolate failures.
- Discovery and source triage can proceed in parallel across category slices; binary publishing is sequential per chunk to avoid race conditions.
- Target cadence: 10–12 discovery waves to cover the eligible queue, with 4–5 binary sub-batches per 100-SKU wave.
- Do not equate 100 researched SKUs with 100 completed images. Report found, rejected, held, download-failed, preview-published, full-resolution-passed, rights-cleared, human-approved and production-embedded separately.
- First finish the 121 pending selected-200 SKUs and resolve 6 mapping holds. Then process the remaining eligible queue, deduplicating against all historical candidates and media assets.

## Hard quality controls
- No visible company/seller logo, brand name, watermark, QR or barcode in the product pixels.
- Exact SKU product form and material must match; product-page evidence alone cannot override contradictory pixels.
- One distinct image per SKU; global duplicate URL/hash checks before publish.
- Never remove photographer/copyright watermarks.
- No AI-generated substitute is to be represented as a real product photograph.
- Review assets stay preview-only until rights and human approval are complete.
- Keep failed downloads and rejected candidates in the audit trail; never count them as published assets.

## Per-wave acceptance criteria
A wave closes only when all 100 SKU IDs have a terminal discovery state (candidate, no-source, mapping hold, or rejected) and all successful binary sub-batches reconcile across GitHub and Neon. Unresolved SKUs roll forward with their exact reason; they are not silently dropped.

## Next execution sequence
1. Resume from the 121 pending selected-200 rows in Neon, preserving their exact IDs and statuses.
2. Build the next 100-SKU manifest from live pending rows, prioritizing exact-form product-only sources and accessible direct binaries.
3. Run duplicate/brand/form preflight before any download.
4. Publish successful candidates in 20–25 image chunks, update gallery and all ledgers.
5. After the selected-200 queue, continue the remaining eligible rows in 100-SKU waves until the 1,110 queue is exhausted.

## Current truth / non-claims
This plan is committed as the operating strategy. It does not claim that the 1,110 images are already sourced, uploaded, rights-cleared or approved. Current selected-200 state remains 73 preview-published, 6 mapping holds, 121 pending discovery; 0 human approvals and 0 production embeds.
