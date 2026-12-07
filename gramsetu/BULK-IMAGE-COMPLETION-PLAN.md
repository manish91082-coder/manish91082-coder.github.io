# GramSetu Bulk Image Completion Plan
**Track:** BULK-IMAGE-COMPLETION-v2 FAST EXECUTION  
**Updated:** 7 December 2026  
**Scope:** Only /gramsetu/ in manish91082-coder/manish91082-coder.github.io  
**Baseline:** v1.50 Batch42C, 1,203 SKUs; 1,110 eligible image records.

## Mission and speed commitment
Complete image coverage for all 1,110 eligible SKUs. Do not pause discovery or preview publishing for human approval. As soon as a distinct, exact-form, brand-free candidate passes the available visual and binary checks, publish it to the review/preview catalogue and record it. Human approval and rights clearance remain separate final gates before production promotion.

## Five-response execution structure
The work is split into five large execution waves, each targeting approximately 200–225 eligible SKUs (total target 1,110):
1. Wave A: finish selected-200 backlog and close remaining first-wave manifest.
2. Wave B: next 220 unique eligible SKUs.
3. Wave C: next 220 unique eligible SKUs.
4. Wave D: next 220 unique eligible SKUs.
5. Wave E: final 250 unique eligible SKUs and reconciliation.
These are throughput targets, not claims that all source images already exist. Carry unresolved SKUs forward by exact ID; never invent or reuse images to hit a quota.

## Execution mechanics
- Discovery batches: 100–200 SKU IDs at a time, category-aware and deduplicated against all historical candidate/media records.
- Binary publish: chunks of 20–25 images per existing GitHub Actions workflow run.
- Use existing image pipeline and gallery; do not rebuild existing tools.
- Every candidate row records product_id, source page, direct image URL, product-form evidence, pixel brand check, duplicate check, binary/hash status, preview URL and reason/status.
- Publish preview candidates immediately after the available checks; do not wait for human approval.
- Use NO_EXACT_SOURCE / NEEDS_NEW_PHOTO only after targeted search; continue next SKU instead of endlessly searching one SKU.
- Update manifest, triage, Neon ledger, gallery, status.json and CONTINUITY.md after each wave.

## Non-negotiable matching controls
- Exact product identity, material and form must match.
- No visible company/seller logo, brand name, watermark, QR or barcode in image pixels.
- No packaging-only/label-led hero image where a product-only image is required.
- One distinct image per SKU; global URL and SHA-256 duplicate check.
- Never present generated imagery or a generic category image as a real product photo.
- Preview publishing does not imply rights clearance, human approval or production readiness.

## Live baseline (must be refreshed from Neon before each update)
Selected-200: 73 preview-published / rights-pending; 6 mapping holds; 121 pending discovery at last verified checkpoint.  
Wave 001 manifest: 100 SKUs. Source triage at last checkpoint: 29 rows covering 25 unique SKUs; 75 unique IDs had no triage row.  
Latest live Neon aggregation: candidate statuses HTML_EMBEDDED 47, PENDING 29, REJECTED 260, REMOTE_CANDIDATE 167, WEBP_READY 39; media assets asset_role=product_type_reference 100. These are distinct pipeline counters and must not be summed as unique completed SKUs. Selected scope remains 73 / 6 / 121.  
Human-approved count: 0. Production bucket images: 0.

## Reporting truth
Report separate counts for source-triaged, exact candidates, rejected, held, binary downloaded, WebP generated, preview published, HTML embedded, rights cleared, human approved and production embedded. Never call a candidate or remote URL a completed image. Do not claim the 1,110 queue complete until every eligible SKU has a rendered image in the catalogue and reconciled asset record.

## Immediate sequence
Continue Wave 001 from its 75 untriaged unique IDs. Research in 10–20 SKU tranches while keeping the 100-SKU manifest immutable. When a valid candidate is found, inspect pixels and publish it through the existing batch workflow in 20–25 image chunks. Then create the next 200–225 SKU wave from the live eligible queue, deduplicating against all prior IDs and media hashes.


## 7.12 Execution blocker audit — 7 December 2026

### Permissions: NOT the blocker
GitHub repository file writes and GitHub Actions runs are available. The recent Pages deployment completed successfully. No human approval is required to run discovery or publish review-only previews. Rights/human approval remain only for commercial production promotion.

### Actual blockers found
1. Existing BATCH60 bulk discovery workflow successfully processed 152 SKU requests and downloaded 347 candidate image binaries (146 SKUs had at least one candidate; 6 had zero). Workflow run 47753718737 succeeded; artifact 16030853073 is 59,821,201 bytes and expires 10 December 2026. These are raw, unreviewed candidates, not approved or published SKU images.
2. The DDG image-search script has severe semantic false positives. Audited rows show KBR-06-003 Photo Frame receiving a MarriedWiki family photo; KBR-06-004 Coaster Set receiving fetus-in-fetu medical images; KBR-06-008 Key Holder receiving Berlin Checkpoint Charlie maps. Thus DOWNLOADED_UNREVIEWED means only HTTP download and image decoding succeeded. It does not mean product match, brand-free pixels, or rights are verified. Publishing the 347 candidates directly would corrupt the catalogue.
3. Existing review-publish workflow is hash-pinned: it requires expected source SHA-256 and expected WebP SHA-256 per SKU. It can publish only a manually curated exact manifest, not raw DDG results. BATCH60 binary-transfer workflow is narrower: it downloads a fixed artifact run and has two hard-coded asset specs. It is not a generic 20–25 image batch uploader.
4. The 100-SKU Wave 001 manifest is a research register, not a binary image manifest. Its 104 source-triage decisions close discovery accounting only; no binaries were published from those decisions.

### Immediate engineering correction
- Do not treat search results as image approvals or publish raw DDG downloads.
- Reuse the existing 347-image discovery artifact as the first visual-QA input. Extract candidate contact sheets and filter with product identity, material/form, visible brand/logo, duplicates and source-page context. Reject false matches. Keep candidate source evidence and hashes.
- Build a generic review-publish request from only visually confirmed candidate assets, with computed source/WebP SHA-256. Reuse the existing QA-pass publisher in 20–25 SKU chunks. Do not use the fixed two-image BATCH60 transfer workflow for generic batches.
- Upgrade discovery scoring before expanding from 152 to 1,110; current DDG query results are not safe to scale.
- Continue discovery and preview publishing without human approval. Rights status remains PENDING_REVIEW and production remains gated.

### Honest current numbers
- Raw discovery: 152 SKU requests, 347 downloaded candidate binaries, 146 SKU with at least one candidate, 6 with zero.
- Wave 001 triage: 100/100 unique IDs, 104 decision rows.
- Newly published images in latest Wave 001 closeout: 0.
- Selected-200 last verified DB state: 73 preview/right-pending, 6 mapping holds, 121 pending discovery; no human approvals; no production embeds.

### Next action
Audit the 347-image artifact (run 47753718737 / artifact 16030853073), produce a verified shortlist, then publish valid candidates in 20–25 image chunks using the hash-pinned review publisher. In parallel, correct discovery semantic filtering before running the next 200-SKU wave.


## 7.13 Generic preview publishing path implemented — 7 December 2026

The BATCH60 discovery artifact (workflow run 47753718737, artifact 16030853073) was downloaded and unpacked. It contains 347 raw downloaded candidate images for 152 requested SKUs, 146 SKUs with candidates, 6 without. Contact-sheet montage audit confirms the discovery output is noisy and contains unrelated categories; candidate downloads are not safe to auto-publish. The old publisher's source/WebP hash pinning and fixed two-image transfer path were the bottleneck.

A generic 1–25 image preview publisher has now been added:
- `scripts/gramsetu_bulk_preview_publish.py`
- `.github/workflows/gramsetu-bulk-preview-publish.yml`
- `gramsetu/BULK-PREVIEW-PUBLISH-MANIFEST.json`
- outputs `gramsetu/bulk-review-images/`, `bulk-review-index.json`, `bulk-review-gallery.html`

It downloads each manifest image, validates HTTPS, image decode and >=300px dimensions, computes SHA-256 for original and WebP, blocks duplicate SKU/source/binary within the chunk, converts to WebP, and appends the preview gallery/index. It requires explicit per-item PASS fields for visual QA, exact product match, brand-free pixels and distinctness. It does not require human approval; rights remain PENDING_REVIEW and preview_only=true. An empty manifest scaffold is treated as a no-op. The first empty-manifest workflow attempt failed because the initial script required at least one item; the workflow was corrected to skip empty scaffolds. Verify the corrected Actions run before loading a real chunk.

Live selected-200 Neon state rechecked: 73 AI_QA_PASS_PREVIEW_PUBLISHED_RIGHTS_PENDING, 121 PENDING_DISCOVERY, 6 PIXEL_QA_PASS_MAPPING_HOLD. No new image binaries were published in this setup step. Next: prepare a strictly curated 20–25 item manifest from exact visual matches, execute the publisher, then repeat chunks while expanding the next 200-SKU wave. Do not promote raw DDG false positives.


## 7.14 Full-resolution candidate preflight started

A second reusable workflow was added to remove the next manual bottleneck: `.github/workflows/gramsetu-candidate-preflight.yml` + `scripts/gramsetu_candidate_preflight.py`. It downloads candidate images from a manifest, verifies HTTP/image decode, dimensions, SHA-256 and duplicates, and builds a contact sheet + report artifact. It does not publish candidates or mark full-resolution pixel QA as passed. First queued preflight contains 3 exact compost candidates: KBR-04-023, KBR-04-024 and KBR-04-039. GitHub Actions run 47779951697 was queued at last check. After it completes, inspect the contact sheet, promote only true exact-form/brand-free candidates into the generic publisher manifest. This keeps the 347 noisy legacy downloads from contaminating the catalogue.


## 7.15 First full-resolution preflight result and discovery filter fix

Candidate preflight run 47779951697 succeeded; artifact 16042306662 (213,225 bytes) contains the report and contact sheet. Results: 2/3 binaries downloaded, 1/3 source returned HTTP 404. KBR-04-023 Dry Bio-Slurry downloaded at 640x640 but the image itself contains prominent overlaid text “BIO-SLURRY (DRIED)”, so it fails the product-only image rule and is not published. KBR-04-039 Mushroom Compost downloaded at 646x646 but its pixels show generic dark compost and the linked Lowes page is generic compost, not proof of mushroom compost; reject for exact-form evidence. KBR-04-024 Organic Compost direct image URL returned 404; replace source candidate. Thus this preflight produced zero publish-ready images, correctly preventing catalogue contamination.

Also tightened `scripts/gramsetu_text_image_discovery.py`: blocks common unrelated result classes and requires a stricter product-name/title/page-text relevance threshold before downloading images. This addresses the exact failure mode found in BATCH60 (family photos, medical images, unrelated maps). Next: run strict discovery against Wave 001 unfilled SKUs, preflight candidate binaries in 20–25 chunks, and only then mark the four PASS gates and send to the generic publisher. No approvals required for this process.


## V8 targeted pending-only wave — 8 December 2026

- Historical Neon deduplication found 264 unique SKUs with active candidate/image records. Excluding V7 and controlled-run processed IDs leaves 846 unique pending-only SKUs from the 1,110 eligible master queue.
- V8 wave selects 100 SKUs by category-stratified quotas: dairy=18, crafts=14, spices=12, produce=10, textiles=8, local-food=8, gobar=10, gomutra=5, panchagavya=5, rural-enterprise=5, pantry=5.
- Manifest: `gramsetu/parallel-image-factory-v3/MANIFEST-V8-PENDING-100.json`. Existing V7 workflow is reused; 20 parallel shards; no new infrastructure.
- No user-side approval step. Candidate images auto-publish to review gallery only after technical gates. Rights/semantic checks remain distinct from visual QA; production is not auto-enabled.
- Do not rerun the completed 1,110-SKU manifest.
