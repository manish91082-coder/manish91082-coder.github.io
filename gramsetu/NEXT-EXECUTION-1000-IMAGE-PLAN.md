# GramSetu 1,000 Hosted Product-Image Completion Plan

Version: GRAMSETU-1000-PREVIEW-RECOVERY-V2.4.1
Audit date: 11 December 2026
Repository: manish91082-coder/manish91082-coder.github.io (main)

## 1. Goal and counting contract
Deliver 1,000 unique SKU-matched, brand-free, GitHub-hosted WebP preview images in the active GramSetu catalogue.

Keep these states separate: hosted preview, visible candidate, product-form/brand visual pass, rights-cleared, and production-approved. A hosted preview is not automatically a production-approved asset.

## 2. Latest verified execution baseline
| Metric | Current |
|---|---:|
| Master catalogue | 1,203 SKUs |
| Eligible image queue | 1,110 SKUs |
| Visible candidate SKUs | 674 |
| GitHub-hosted WebP previews in active grid | 581 |
| External-only references | 93 |
| Remaining hosted unique previews to 1,000 | 419 |
| Repository-wide unique WebP SKU filenames | 748 (archive metric, not active grid) |
| WebP file paths | 1,552 (includes duplicate/retry history) |
| Duplicate/retry paths | 804 |
| Production eligible | 0 |
| Rights-cleared / human-approved | 0 |

Do not count repository filenames, retry copies, external links, candidate ledger rows or raw provider hits toward the 1,000 active hosted-SKU target.

Latest image-producing run: **48750718867**. It requested 20 SKUs; all 20/20 discovery shards succeeded; 2 review-only WebP candidates were retained; 18 SKUs had no clean match or were skipped; 0 source-QA rejects; 0 production-approved. The gallery and aggregate were committed to GitHub. Pages deployment **48751105516** succeeded for aggregate commit `9fcff31e4561f145b8908c49c12ec5ec110cee63`; the follow-up Neon/continuity reconciliation commit requires its own Pages verification.

Latest V2.4 preflight: **48750718495 SUCCESS** on pre-aggregate commit `0079ea4e2566fbbd50b8d5d383283e9a68197fc9`. The aggregate bot commit advanced main to `9fcff31e4561f145b8908c49c12ec5ec110cee63`, so that preflight is not a same-SHA green check for the current main.

## 3. Three-system reconciliation
- GitHub `status.json` and `gramsetu/index.html` report **674 visible / 581 hosted WebP / 93 external-only**. The active grid therefore has **419** unique hosted SKUs left to reach 1,000.
- The public Neon snapshot's `image_reconciliation` payload has the same 674/581/93 counts. The separate `neon_reconciliation` object and `latest_execution_checkpoint` were stale at 681/587/94 and still pointed to run 48708943255; the current recovery workflow must rebuild those watermarks from run 48750718867.
- Neon `gramsetu_image_candidates` contains two final run-scoped `WEBP_READY` rows for `LOCAL-0035` and `MP-0127`, with GitHub-hosted URLs and SHA-256 values. Their visual-brand and product-form statuses remain PENDING; rights remain UNKNOWN.
- These two candidates are preview-only. They are not production-approved. No new `gramsetu_media_assets` production rows or rights approvals were created by this canary.
- The latest gallery is run-scoped and linked from the main HTML. Historical run galleries must not be added to active counts.

## 4. V2.4 precision gate and canary
- `V24-PRODUCT-FORM-RULES.json` now contains **38** SKU-specific rules.
- The immutable 20-SKU canary manifest had **20/20** selected SKU IDs covered by explicit rules.
- `V24-REGRESSION-CASES.json` retains 21 cases: 10 known wrong-form cases expected REJECT and 11 review-required cases. The executable regression test passed in preflight and again in the canary prepare gate.
- Canary run **48750718867** completed all 20 shards. It retained 2 preview-only WebPs, had 18 no-clean-match/pending, 0 source-QA rejects and 0 production approvals.
- Important strategy distinction: worker diagnostics report `V7-LEGACY`. The manifest did not set per-item `search_strategy_version`, so this run validated the V2.4 fail-closed SKU-form gate under legacy discovery. It did **not** validate the Openverse/Commons V2 search strategy. Do not claim otherwise.
- Candidate identities: `LOCAL-0035` (Burhanpuri Mawa Jalebi) and `MP-0127` (garlic seasoning blend). Both are WEBP_READY preview candidates only; brand, exact product-form and rights checks remain pending.

## 5. Fastest safe execution sequence

### Phase A: Rule and scope preparation
1. Read the canonical 1,110-SKU manifest and product master.
2. Select the next fresh 20 SKUs, excluding current hosted IDs, terminal QA holds, manual-source rejects, and every prior strategy attempt.
3. Build SKU-specific positive product-form aliases from verified product names and taxonomy; broad category words alone are insufficient.
4. Add forbidden aliases for editorial/article/PDF/category pages, wrong forms, branded packaging and wrong material/origin where material to identity.
5. Ensure every selected SKU has an explicit V2.4 rule. Unknown or missing rules fail closed.
6. Add `search_strategy_version: OPENVERSE-COMMONS-V2.4` to each manifest item. The worker activates V2 search only when this item-level field is present.
7. Preserve all historical retry counters and source-specific rejects.

### Phase B: V2.4 strategy canary
1. Create a new immutable 20-SKU manifest with complete rule coverage and the explicit strategy-version field.
2. Update `EXECUTE-V7.json` and the trigger to the new V2.4 strategy manifest.
3. Require green preflight for the exact resulting main SHA.
4. Run 20 workers with mandatory OCR, Source-QA, product-form and brand gates.
5. Account for every shard; aggregate once from the committed manifest; sync candidate rows and snapshot to Neon.
6. Publish a review-only gallery to Pages. Never set production approval from the worker.
7. Audit SKU, source title/page, image pixels, brand, product form, file SHA-256 and rights for every candidate.

### Phase C: Controlled throughput ramp
- Do not dispatch the stale V2.3 trigger. The autonomous retry dispatcher is paused until a V2.4 strategy canary and reconciliation are complete.
- If the new V2.4 strategy canary demonstrates acceptable exact-form precision and all GitHub/Neon/HTML/Pages watermarks agree, advance to one 50-SKU wave.
- After two consecutive clean, fully reconciled waves, move to 100 SKUs per wave.
- Increase to 200 only if provider throughput, source precision, Neon sync, aggregate commit and Pages deployment remain healthy.
- Keep 20 parallel shards and bounded per-provider/download concurrency.
- On missing shards, concurrent commit failure, stale Neon or HTML count mismatch, stop dispatch and reconcile first.

### Phase D: Close the 419-preview gap
Target **419 additional unique active hosted SKU WebPs**, not 419 files. For every wave report requested, searched, raw results, downloaded, source-QA passed, product-form passed, brand passed, hosted WebP created, unique SKU added, duplicates, no-clean-match, rejects, Neon sync, gallery embed and Pages deployment.

Use alternate-source retries for no-clean-match SKUs and preserve source-specific rejects. Never retry the same rejected URL. Recompute the remaining gap from canonical active hosted SKU IDs after each deployment.

## 6. Release gate for every wave
- All configured shard manifests have terminal outcomes.
- Aggregate has no missing SKU/shard records or duplicate active SKU selection.
- Every published candidate has a tracked GitHub WebP path and verified SHA-256.
- Rejected candidates are absent from active HTML selection.
- Neon candidate rows and media records reconcile to the same SKU/source/binary identifiers.
- Neon snapshot and GitHub status share one run ID, commit SHA and timestamp watermark.
- HTML visible/hosted/external counts equal canonical status and Neon snapshot.
- Pages deployment for that exact commit is SUCCESS and live HTTP verification confirms the gallery.
- Production approval remains 0 unless separate rights and human-review evidence exists.

## 7. Immediate next action
Complete the V2.4 recovery reconciliation for run 48750718867: update `latest_execution_checkpoint`, `neon_reconciliation`, remaining-to-1,000 and the Neon snapshot watermark from the same canonical status. Verify the recovery commit's preflight and Pages deployment. Keep the stale V2.3 dispatcher paused. Then select the next fresh 20 SKUs, complete their explicit SKU-form rules, create a new immutable manifest with `search_strategy_version=OPENVERSE-COMMONS-V2.4`, obtain exact-main preflight and execute the strategy canary. Do not scale to 50 until that canary and reconciliation are clean.

## 8. New-chat continuity contract
Start from this file, then `gramsetu/status.json` (`latest_execution_checkpoint`, `image_reconciliation`, `neon_reconciliation`, `next_execution_plan`), `LIVE-RECONCILIATION-BLOCKERS.md`, `CONTINUITY.md`, `EXECUTE-V7.json` and its exact manifest.

Never infer state from a prior chat answer. Fetch current main, latest Actions runs, Neon snapshot_key=current, candidate/media ledgers, HTML and latest Pages deployment before continuing.
