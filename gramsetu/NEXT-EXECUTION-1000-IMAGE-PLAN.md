# GramSetu 1,000 Hosted Product-Image Completion Plan

Version: GRAMSETU-1000-PREVIEW-RECOVERY-V2.4.2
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

Latest image-producing run: **48750718867**. It requested 20 SKUs; all 20/20 discovery shards succeeded; 2 review-only WebP candidates were retained; 18 SKUs had no clean match or were skipped; 0 source-QA rejects; 0 production-approved. Candidate IDs: `LOCAL-0035` (Burhanpuri Mawa Jalebi) and `MP-0127` (Garlic Seasoning Blend). Both remain pending brand/product-form/rights review.

Latest Pages deployment: **48752675229 SUCCESS** for published reconciliation commit `8300cd3d6e8573385a551519446cf8c929afc6c9`. Latest code preflight: **48752586189 SUCCESS** for `e59c931c05d523f210e21d18b7b50822da422615`; it is not a same-SHA preflight for main `8300cd3d6e8573385a551519446cf8c929afc6c9`. The next trigger commit must receive its own exact-main preflight before dispatch.

## 3. Three-system reconciliation
- GitHub `status.json`, active HTML and Neon snapshot image counts match: **674 visible / 581 hosted WebP / 93 external-only**. The active grid has **419** unique hosted SKUs left to reach 1,000.
- Neon candidate-ledger hosted union is **592 unique SKUs**: 570 `WEBP_READY` plus 81 `HTML_EMBEDDED` statuses with overlap. Eleven ledger-hosted SKUs are historical/hidden and are not selected in the active grid; retain them for audit and do not auto-promote them.
- Neon contains two final run-scoped `WEBP_READY` rows for `LOCAL-0035` and `MP-0127`, with GitHub-hosted URLs and SHA-256 values. Brand and product-form statuses remain PENDING; rights remain UNKNOWN.
- The two new WebPs are preview-only. No new production approval or rights clearance was created. Production eligible remains 0.
- Pages deployment for the current reconciled gallery succeeded. The next strategy canary must create its own run-scoped gallery and Pages deployment.

## 4. V2.4 precision gate
- `V24-PRODUCT-FORM-RULES.json` now contains **40** SKU-specific rules.
- The first immutable 20-SKU precision manifest had **20/20** explicit rule coverage. Its run validated the V2.4 fail-closed product-form gate under the `V7-LEGACY` discovery path.
- `V24-REGRESSION-CASES.json` retains 21 cases: 10 known wrong-form cases expected REJECT and 11 review-required cases. The executable regression runner passes against the worker's actual gate.
- Important distinction: run **48750718867** did not activate the Openverse/Commons V2 search strategy because its manifest items lacked `search_strategy_version`. Do not claim it was a V2.4 search-strategy test.
- Two additional rules now cover `MP-0094` (millet dosa/idli/khichdi mix) and `MP-0156` (tomato sauce/chutney), bringing the rule file to 40 entries.

## 5. Next execution: V2.4 Openverse/Commons strategy canary
The next 20-SKU strategy cohort is explicitly rule-gated:
- 18 SKUs that returned no clean match in the V7-LEGACY precision canary and have no prior strategy-version attempt: `MP-0092`, `MP-0121`, `MP-0130`, `MP-0132`, `MP-0133`, `MP-0145`, `LOCAL-0008`, `LOCAL-0033`, `LOCAL-0039`, `LOCAL-0041`, `LOCAL-0053`, `LOCAL-0055`, `LOCAL-0056`, `LOCAL-0058`, `LOCAL-0068`, `KBR-01-007`, `KBR-01-014`, `KBR-02-040`.
- 2 additional fresh, rule-covered SKUs: `MP-0094` and `MP-0156`. MP-0156 has a manual rejection for one prior source URL; the dispatcher must keep the SKU eligible for alternative-source discovery while carrying that exact rejected URL into the manifest exclusion list.
- The two already-hosted review candidates from the previous canary are excluded.
- Every manifest item must carry `search_strategy_version: OPENVERSE-COMMONS-V2.4`. The dispatcher must fail closed if a selected SKU has no V2.4 rule or if fewer than 20 rule-covered SKUs remain.
- The dispatcher is configured for one 20-SKU canary only. After dispatch, it must not fall through to a legacy retry wave or auto-scale.

## 6. Controlled throughput ramp
- Do not dispatch the stale V2.3 scale-50 trigger.
- First complete the V2.4 Openverse/Commons 20-SKU strategy canary and reconcile GitHub, Neon, HTML and Pages.
- If precision and provider yield are acceptable and all release gates are green, advance to one 50-SKU wave.
- After two consecutive clean, fully reconciled waves, move to 100 SKUs per wave.
- Increase to 200 only if provider throughput, source precision, Neon sync, aggregate commit and Pages deployment remain healthy.
- Keep 20 parallel shards and bounded per-provider/download concurrency.
- On missing shards, concurrent commit failure, stale Neon or HTML count mismatch, stop dispatch and reconcile first.

## 7. Close the 419-preview gap
Target **419 additional unique active hosted SKU WebPs**, not 419 files. For every wave report requested, searched, raw results, downloaded, source-QA passed, product-form passed, brand passed, hosted WebP created, unique SKU added, duplicates, no-clean-match, rejects, Neon sync, gallery embed and Pages deployment.

Use alternate-source retries for no-clean-match SKUs and preserve source-specific rejects. Never retry the same rejected URL. Recompute the remaining gap from canonical active hosted SKU IDs after each deployment.

## 8. Release gate for every wave
- All configured shard manifests have terminal outcomes.
- Aggregate has no missing SKU/shard records or duplicate active SKU selection.
- Every published candidate has a tracked GitHub WebP path and verified SHA-256.
- Rejected candidates are absent from active HTML selection.
- Neon candidate rows and media records reconcile to the same SKU/source/binary identifiers; historical/hidden ledger rows remain outside active counts until revalidated.
- Neon snapshot and GitHub status share one run ID and timestamp watermark.
- HTML visible/hosted/external counts equal canonical status and Neon snapshot.
- Pages deployment for that exact commit is SUCCESS and live HTTP verification confirms the gallery.
- Production approval remains 0 unless separate rights and human-review evidence exists.

## 9. Immediate next action
The trigger is prepared for one **20-SKU `OPENVERSE-COMMONS-V2.4`** strategy canary, with 40 rules in the canonical file and 20/20 selected-SKU coverage. Obtain green preflight for the exact new main SHA; the dispatcher then commits an immutable manifest and dispatches that exact manifest. Verify all 20 items carry the strategy-version field, all 20 shards terminate, and the V2.4 form gate remains active. Review candidate yield and reconcile Neon, HTML and Pages before considering a 50-SKU wave.

## 10. New-chat continuity contract
Start from this file, then `gramsetu/status.json` (`latest_execution_checkpoint`, `image_reconciliation`, `neon_reconciliation`, `next_execution_plan`), `LIVE-RECONCILIATION-BLOCKERS.md`, `CONTINUITY.md`, `EXECUTE-V7.json` and its exact manifest.

Never infer state from a prior chat answer. Fetch current main, latest Actions runs, Neon snapshot_key=current, candidate/media ledgers, HTML and latest Pages deployment before continuing.
