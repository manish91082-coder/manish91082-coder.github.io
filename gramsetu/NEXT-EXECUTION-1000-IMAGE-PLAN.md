# GramSetu 1,000 Hosted Product-Image Completion Plan

Version: GRAMSETU-1000-PREVIEW-RECOVERY-V2.4
Audit date: 11 December 2026
Repository: manish91082-coder/manish91082-coder.github.io (main)

## 1. Goal and counting contract
Deliver 1,000 unique SKU-matched, brand-free, GitHub-hosted WebP preview images in the active GramSetu catalogue.

Keep these states separate: hosted preview, visible candidate, product-form/brand visual pass, rights-cleared, and production-approved. A hosted preview is not automatically a production-approved asset.

## 2. Latest verified baseline
| Metric | Current |
|---|---:|
| Master catalogue | 1,203 SKUs |
| Eligible image queue | 1,110 SKUs |
| Visible candidate SKUs | 681 |
| GitHub-hosted WebP previews | 587 |
| External-only references | 94 |
| Remaining hosted unique previews | 413 |
| Repository-wide unique WebP SKU filenames | 746 (archive metric, not active grid) |
| WebP file paths | 1,550 (includes duplicate/retry history) |
| Duplicate/retry paths | 804 |
| Production eligible | 0 |
| Rights-cleared / human-approved | 0 |

Do not count repository filenames, retry copies, external links, candidate ledger rows or raw provider hits toward the 1,000 active hosted-SKU target.

Last image-producing wave: run 48708943255, 50 requested, 20/20 shards, 21 candidate WebPs, 29 no-clean-match, 0 production-approved. Latest code preflight: 48735341836 SUCCESS. Latest Pages deployment: 48735338843 SUCCESS.

## 3. Three-system reconciliation
GitHub status.json reports 681 visible / 587 hosted / 94 external-only. The HTML hosted selector now correctly matches .webp paths. Page fallback counts match the GitHub baseline, but browser-side Neon refresh and stale-state behavior still need browser verification.

Neon facts: gramsetu_image_candidates has 2,811 historical rows / 790 unique SKUs. gramsetu_media_assets has 100 rows / 87 unique SKUs; 81 distinct SKUs are marked html_embedded=true; rights PASS=0. Batch GRAMSETU-V7-RUN-48708943255 records 50 expected, 21 candidates, 21 binary uploads, 0 approved, 21 candidate-gallery entries.

Neon snapshot_key=current was stale at 671 / 577 / 94. On 11 Dec 2026 its reconciliation object was patched to 681 / 587 / 94, remaining 413, production eligible 0; Neon returned updated timestamp 2026-12-11T08:43:55.345Z. This was a targeted reconciliation-object patch, not a full snapshot rebuild. Other historical payload keys and candidate-ledger selection remain to be reconciled.

## 4. V2.4 precision gate
Completed: worker passes_product_form_gate() now fails closed for unknown/missing SKU rules; V24-PRODUCT-FORM-RULES.json contains 18 SKU-specific rules; V24-REGRESSION-CASES.json preserves 21 V2.3 cases (10 known wrong-form rejects, 11 review-required); scripts/test_gramsetu_product_form_gate_v24.py exercises the real worker gate; latest code preflight passes.

Blocking broad discovery: only 18 SKU-specific rules exist. The next 20-SKU manifest must have a reviewed product-form rule for every selected SKU or unknown SKUs will correctly fail closed. The 11 review-required V2.3 cases remain held. No V2.4 image-producing canary has been dispatched.

## 5. Fastest safe execution sequence
### Phase A: Expand SKU rule coverage
1. Read the canonical 1,110-SKU manifest and product master.
2. Build SKU-specific positive aliases from verified product names and product-form taxonomy; broad category words alone are not sufficient.
3. Add forbidden aliases for editorial/article/PDF/category pages, wrong forms, branded packaging and wrong material/origin where material to identity.
4. Require source title or image-path evidence to contain a SKU-specific form alias. Ambiguous evidence remains held/rejected.
5. Test positive exact-form cases, forbidden forms, unknown IDs, missing/corrupt rule files, and all 10 known V2.3 mismatches.
6. Record rules coverage and unmapped IDs in status.json and continuity.

### Phase B: V2.4 20-SKU precision canary
1. Select 20 fresh SKUs with complete rules, category-balanced, excluding currently hosted IDs, terminal QA holds and already-attempted strategy IDs.
2. Preserve historical attempt maps; use a new strategy version and immutable manifest.
3. Run V7 with mandatory OCR, Source-QA, product-form and brand gates.
4. Account for every shard. continue-on-error on discovery is not proof that the wave succeeded.
5. Aggregate once from the committed manifest; sync shard rows and final candidate state to Neon.
6. Publish a review-only gallery to Pages. Never set production approval from the worker.
7. Audit SKU, source title/page, image pixels, brand, product form, file SHA-256 and rights for every candidate.

### Phase C: Controlled throughput ramp
- If the 20-SKU canary rejects all known mismatch patterns and reconciliation is green, advance to 50 SKUs.
- After two consecutive clean, fully reconciled waves, move to 100 SKUs per wave.
- Increase to 200 only if provider throughput, source precision, Neon sync, aggregate commit and Pages deployment remain healthy.
- Keep 20 parallel shards and bounded per-provider/download concurrency.
- Dispatch the next wave only after GitHub, Neon, HTML and Pages watermarks agree.
- On missing shards, concurrent commit failure, stale Neon or HTML count mismatch, stop dispatch and reconcile first.

### Phase D: Close the 413-preview gap
Target 413 additional unique active hosted SKU WebPs, not 413 files. For every wave report requested, searched, raw results, downloaded, source-QA passed, product-form passed, brand passed, hosted WebP created, unique SKU added, duplicates, no-clean-match, rejects, Neon sync, gallery embed and Pages deployment.

Use alternate-source retries for no-clean-match SKUs and preserve source-specific rejects. Never retry the same rejected URL. Recompute the remaining gap from canonical active hosted SKU IDs after each deployment.

## 6. Release gate for every wave
- All configured shard manifests have terminal outcomes.
- Aggregate has no missing SKU/shard records or duplicate active SKU selection.
- Every published candidate has a tracked GitHub WebP path and verified SHA-256.
- Rejected candidates are absent from active HTML selection.
- Neon candidate rows and media records reconcile to the same SKU/source/binary identifiers.
- Neon snapshot and GitHub status share one run ID, commit SHA and timestamp watermark.
- HTML visible/hosted/external counts equal canonical status and Neon snapshot.
- Pages deployment for that exact commit is SUCCESS and live browser/HTTP verification confirms the gallery.
- Production approval remains 0 unless separate rights and human-review evidence exists.

## 7. Immediate next action
Do not dispatch the stale V2.3 trigger. First expand V2.4 SKU rule coverage for the next eligible 20 IDs, add those IDs to a new immutable canary manifest, update EXECUTE-V7.json and the trigger to V2.4, obtain green preflight on the resulting main SHA, then dispatch. The latest successful code preflight is not an image-production run.

## 8. New-chat continuity contract
Start from this file, then gramsetu/status.json (latest_execution_checkpoint, image_reconciliation, neon_reconciliation, next_execution_plan), LIVE-RECONCILIATION-BLOCKERS.md, CONTINUITY.md, EXECUTE-V7.json and its exact manifest.

Never infer state from a prior chat answer. Fetch current main, latest Actions runs, Neon snapshot_key=current, candidate/media ledgers, HTML and latest Pages deployment before continuing.
