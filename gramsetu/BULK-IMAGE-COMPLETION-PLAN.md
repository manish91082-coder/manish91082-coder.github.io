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
