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


## 7.16 ABC-I re-audit and additional coordination blockers — 10 December 2026

### Current verified baseline (GitHub status.json + retry state + Neon)
- Visible candidate SKUs: 657.
- Currently selected URLs resolving to tracked GitHub-hosted WebP previews: 561.
- External source-only candidate SKUs: 96.
- Production-approved / rights-cleared: 0.
- GitHub tree: 1,519 WebP paths, 720 unique SKU filename IDs, 799 duplicate/retry paths.
- Master eligible queue: 1,110 unique SKUs; retry state contains 1,110 attempt entries. Attempt histogram: 259 at attempt 1, 124 at attempt 2, 211 at attempt 3, 12 at attempt 4, 4 at attempt 5, 500 at attempt 6.
- Latest completed V7 run: 48548207138; 57 requested, 20/20 shards, 1 candidate, 56 no-clean-match, aggregate/gallery/Neon success. It is candidate-only, not a 57-image completion.
- Latest dispatcher: 48550575747 completed with NO_RETRY_IDS for the 57 IDs in its selected latest backlog; it did not launch a new V7 run.
- Pages deployment run 48551058942 succeeded. A later deployment for the latest commit is currently being built separately.
- Neon public snapshot last updated 12:43:37Z, while canonical GitHub status.json was updated 12:56:36Z. The snapshot is stale by ~13 minutes and its embedded legacy sub-ledgers disagree with the newer status reconciliation. Do not use the snapshot's embedded 259/269/777 counters as current totals.

### Additional blockers beyond A-I
J. **Preflight regression harness failure (confirmed root cause).** Runs 48548815828, 48549230464 and 48550885904 failed at the policy-test step with `NameError: name 'sync' is not defined`. Python compilation passed; the inline test referenced `sync` without defining it in the workflow revision used by those runs. The workflow was patched at commit 79b230b41e708513cb22aa7776e7c8545acfde5b to load the sync script and retry-state file, and to trigger on its own workflow file. Run 48551422426 is the fresh validation of that patch; do not declare J closed until it finishes green.
K. **Neon snapshot freshness / generation watermark.** The public snapshot lags status.json and retains older reconciliation structures. Add one run/commit watermark and generated_at to status, snapshot and page; publish snapshot only after GitHub aggregate commit, then deploy Pages; page must display the same watermark or explicitly show stale state.
L. **Retry exhaustion and accounting mismatch.** All 1,110 IDs have attempt entries; 500 are exactly at attempt 6 in AUTO-RETRY-STATE, while status currently reports 563 exhausted. The 63-ID difference must be reconciled from explicit exhausted-ID sets, not inferred from counters. Latest selected 57-ID backlog was reported as 6/6 and dispatcher returned NO_RETRY_IDS. Never silently reset or inflate attempt counters. Category-specific Openverse/Commons queries are committed, but no positive candidate-yield proof yet; use a separate strategy-version attempt ledger (e.g. category-open-license-v2) so a materially different search method can be measured without erasing historical retry history.
M. **Production rights/approval boundary.** 561 hosted images are review previews only. Rights cleared=0 and human approved=0. Production target cannot be claimed complete until rights and human approval are separately recorded. Keep review-preview completion separate from production completion.
N. **Preflight-to-dispatch coordination gap.** The dispatcher can report success while selecting zero safe IDs. A successful dispatcher run is not a successful image wave. The orchestrator must gate V7 dispatch on: fresh preflight green, manifest >0, unique IDs, per-SKU strategy attempt available, no active run, and exact manifest commit hash. Record explicit NO_SAFE_IDS as a terminal control-plane result, not as a successful discovery wave.
O. **Candidate and image ledgers are not transactionally aligned.** Candidate ledger (2,748 rows / 765 unique SKUs) and media_assets (100 rows / 87 unique SKUs in last Neon snapshot) are different ledgers. Do not equate HTML_EMBEDDED in either table with the 561 currently hosted previews. Reconciliation must join by SKU + canonical path + SHA-256 + run watermark.
P. **HTML/static catalogue and dynamic candidate grid are different surfaces.** status reconciliation reports 79 static SKU image references and 657 dynamic candidate cards. The page must not label dynamic candidates as static product catalogue images or imply all are approved. Verify actual image network loads and unique SKU render count after each Pages deployment.
Q. **Legacy baseline and current status drift.** CONTINUITY.md had stale baseline values (brand/form pass 63/61, older BRAND-FREE-v1 policy) while status.json is newer (64/62 and BRAND-FREE-v2). Canonical status.json plus live Neon SQL is the source of truth; continuity must be regenerated from those sources after each run.

### Updated execution plan (dependency ordered)
1. Close J: wait for run 48551422426 and inspect the actual test-step log. If green, record the commit SHA and pin it as the current preflight revision. If red, fix only the exact failed assertion and rerun preflight.
2. Close K/O/P: introduce a single reconciliation watermark (source V7 run ID + Git commit SHA + generated_at). Refresh Neon snapshot from canonical status after aggregate commit; publish Pages only after snapshot sync. On the page show hosted-preview, external-source-only, unique repository files, duplicate paths and production-approved as distinct metrics.
3. Close L/N: reconcile explicit attempt-6 IDs against exhausted IDs and the 57 latest-manifest IDs. Keep historical attempts immutable. Add strategy-version-scoped attempts for a materially new category-specific Openverse/Commons method. Select a 20-SKU canary only from IDs not terminally held and with a new strategy-version allowance. If no IDs qualify, do not dispatch.
4. Execute canary only after steps 1–3. Capture provider query counts, raw candidate counts, exact-form QA pass/reject, distinct SHA-256, hosted WebP count, Neon rows and page render. Scale to 50, then 100, then larger batches only if candidate yield and QA precision are demonstrated.
5. Continue preview coverage toward 1,000 unique SKUs; do not use duplicate files or external URLs to inflate progress. Then run rights clearance and human approval as a separate production phase.

### Stop/go criteria
- GO: green preflight; zero active V7 run; exact manifest committed; unique SKU IDs; strategy version recorded; QA/source/brand/product-form gates green; aggregate + Neon + Pages watermarks agree.
- STOP: no eligible strategy-version IDs, stale Neon snapshot, missing manifest/run provenance, duplicate SKU/hash, failed preflight, or any attempt to promote UNKNOWN rights into production.

### Honest completion statement
At this checkpoint, 561/657 visible candidate SKUs have GitHub-hosted WebP previews; 96 are external-only; production-approved remains 0. The 1,110 eligible queue has attempt history for all IDs, but it is not image-complete. The immediate goal is to prove a higher-yield, category-specific search strategy and synchronize all three surfaces before scaling.


## 7.17 Preflight repair verified — 10 December 2026
- Root cause of preflight failures 48548815828, 48549230464 and 48550885904 was a missing `sync=Path("scripts/gramsetu_sync_v7_neon.py").read_text()` binding in the inline regression test at the commit those runs checked out. The test then referenced `sync`, producing `NameError: name 'sync' is not defined`.
- Patched `.github/workflows/gramsetu-v7-code-preflight.yml` at commit `79b230b41e708513cb22aa7776e7c8545acfde5b`: explicitly load sync and AUTO-RETRY-STATE, assert retry-state structure, and include the preflight workflow itself in push path filters.
- Fresh run `48551422426` completed SUCCESS on the patched commit. Blocker J is CLOSED and regression harness is now green.
- The screenshot's connection timeout did not stop GitHub Actions. It interrupted ChatGPT response delivery; GitHub run history continued independently.

### Next controlled execution gate
Preflight is now green, but no new image wave is authorized yet. First reconcile retry-state explicit IDs (attempt histogram has 500 at 6/6; exhausted set has 563 IDs, with 121 exhausted-below-6 and 58 attempt-6-not-exhausted), refresh the stale Neon snapshot with a common Git SHA/run watermark, and verify the latest Pages deployment. Then use a separate strategy-version counter for a genuinely different category-specific Openverse/Commons canary. Never reset historical attempts or re-dispatch the same 57 exhausted IDs. If no eligible strategy-v2 IDs can be selected, stop and report NO_SAFE_IDS rather than counting a dispatcher success as an image run.


### Retry-ID set audit detail — 10 December 2026
- Retry state: 1,110 attempt records; attempt histogram 1:259, 2:124, 3:211, 4:12, 5:4, 6:500.
- `retry_ids_exhausted`: 563 IDs; `backlog`: 57 IDs; all 57 backlog IDs are at attempt 6.
- Explicit membership: 442 IDs are both attempt-6 and exhausted; 121 exhausted IDs are below attempt 6; 58 attempt-6 IDs are not in exhausted set. Symmetric difference = 179 IDs. This is not a simple 63-counter discrepancy.
- Source QA holds: 82 IDs. Some overlap with exhausted/attempt-6 sets; do not blindly union or reset.
- There are 409 IDs below attempt 6, not in exhausted set and not in source-QA holds, but this alone does not authorize retry: dispatcher eligibility also considers pending state, existing hosted preview and run history. These IDs need reason-coded reconciliation before canary selection.
- The latest Pages build for commit 84ee6d43b213e794b5230ac76afa3ba7735dd9cb succeeded (run 48551731729). A newer dashboard HTML correction commit 855c05403bcc7679cdff0d91b7bef6a4e07a48c6 is building in run 48551931724 at audit time.


## 7.18 Live-page freshness and strategy-versioned canary — 10 December 2026
### Fresh browser and database audit
- The connected browser tab for the public catalogue rendered stale dashboard values: latest V7 recovery 48511476985 and 822 WEBP_READY rows / 166 unique SKUs. The canonical GitHub status.json is newer (13:03:17Z) than the Neon public snapshot (12:43:37Z); candidate ledger's latest update is also 12:43:37Z and media-assets ledger latest update is 7 December.
- Root cause: index.html merged `{...fallback, ...live}`, allowing the older Neon payload to overwrite newer GitHub counters. The page now compares timestamps and uses the newer metrics source while still merging/deduplicating candidate records.
- Current reconciled candidate-grid counts remain 657 visible unique SKUs, 561 hosted GitHub WebP previews and 96 external-only. Production-approved remains 0.
- GitHub contains 1,519 WebP paths / 720 unique SKU filenames / 799 duplicate or retry paths. 159 unique SKU image files are not safe to bulk-publish: 80 rejected, 65 remote-candidate, 10 pending, 3 WEBP_READY and 1 HTML_EMBEDDED; source, image and SKU matching need reconciliation.
- Neon candidate ledger: 2,748 rows / 765 unique SKUs; WEBP_READY 822 rows / 552 unique; HTML_EMBEDDED 134 rows / 81 unique. Neon media-assets ledger: 100 rows / 87 unique, 81 HTML-embedded unique; rights PASS 0.

### Provider root cause from run 48548207138
- The 57-SKU wave completed 20/20 shards and aggregate/Neon sync successfully, but retained only 1 candidate and left 56 no-clean-match.
- Worker logs repeatedly showed Openverse raw results = 0 and Commons raw results usually = 0. Provider error counters were 0 because the Commons/Openverse helpers swallowed exceptions without exposing their error messages.
- DDGS returned hundreds of raw image results per SKU, but high rejection categories included material evidence missing, blocked source, identity overlap, bad image URL and product-form mismatch. The bottleneck is source relevance and provider observability, not worker parallelism.
- Strategy V2 broadens Openverse search by removing photograph/large-only filters, keeps a commercial-compatible CC/public-domain license gate, removes the brittle `filetype:bitmap` token from Commons search, and records provider exception samples. Existing identity, product-form, source, OCR and manual-rejection gates remain mandatory.

### Strategy V2 canary policy
1. Legacy retry attempts remain immutable. A new `strategy_attempts["OPENVERSE-COMMONS-V2"]` namespace grants one attempt per SKU.
2. Select exactly 20 unique non-hosted, non-terminally-rejected SKUs, category round-robin and priority-aware.
3. Run only one canary. Automatic follow-on waves are disabled.
4. Record raw provider yield, provider errors, source-QA rejects, exact-form passes, unique WebP hashes, GitHub-hosted unique SKUs, Neon rows and HTML-rendered unique SKUs.
5. GO to 50 only if the canary demonstrates useful yield and acceptable QA precision. STOP if providers fail, licensing is unknown/unsupported, duplicates occur or any cross-system watermark diverges.
6. Review-only candidates do not become production approved. Rights clearance and human approval remain independent gates.

### Current honest baseline
657 visible candidate SKUs / 561 hosted previews / 96 external-only; 439 additional hosted unique SKU previews are required to reach 1,000. Production-approved: 0.


## 7.19 V2 manifest routing failure and recovery — 10 December 2026
- Run 48585720253 reached V7 prepare, compiled all scripts, then failed the exact manifest validation because the workflow only accepted the `MANIFEST-AUTO-RETRY-` prefix. The committed V2 manifest was `MANIFEST-STRATEGY-V2-CANARY-20261210T155308Z.json`.
- No discovery shards ran and no shard artifacts were produced. This run contributes zero images and zero strategy attempts.
- The aggregate job was incorrectly configured with `if: always()`, so it ran after prepare failed and then failed on an empty `GRAMSETU_SOURCE_MANIFEST`. This is a secondary orchestration defect, not a worker failure.
- Fixes: permit both approved manifest prefixes; aggregate only when `needs.prepare.result == 'success'`; add preflight assertions for both. The exact 20 V2 strategy counters were reverted because no worker attempt occurred. Legacy six-attempt counters were not modified.
- Re-dispatch only after green preflight. Reuse the same 20 IDs. The canary remains single-run, review-only, no automatic scale-up.


## 7.20 Dispatcher recovery for prepare-only V2 failures — 10 December 2026
- After the manifest-prefix and aggregate guards were fixed, dispatcher run 48586390983 correctly refused to proceed because the latest V7 run 48585720253 was marked failure. The controller had no special path for a failure before any discovery shard began.
- Added a narrow recovery condition: when `status.strategy_v2_canary.blocked_run_id` matches the latest V7 run, status is `BLOCKED_PREPARE_GATE_RETRYABLE`, and `worker_discovery_started=false`, the controller reuses the last successful V7 result set for queue reconciliation.
- This is not a generic failed-run bypass. It only applies to a known prepare-only manifest validation failure with zero discovery workers and zero artifacts. The 20 V2 strategy counters remain unused; legacy attempt history is immutable.
- Preflight now asserts the prepare-recovery branch. Re-trigger only after preflight succeeds.


## 7.21 Strategy V2 canary results and OCR runtime hardening — 10 December 2026
- Run 48586887678 completed 20/20 shards, aggregate SUCCESS, Neon sync SUCCESS and gallery publication SUCCESS. Pages deployment 48587250689 completed successfully.
- Yield: 1 new hosted review-only candidate from 20 SKUs (5%); 19 no-clean-match; 0 production-approved. Provider raw results: DDGS 3,239; Bing 550; Openverse 95; Wikimedia Commons 360. The V2 broad search fixed the earlier Openverse/Commons zero-result bottleneck, but final image QA remains the yield bottleneck.
- Candidate FRD-002 (मक्का) uses a Wikimedia Commons CC0 1.0 photo titled "Corn kernels in bowl - Massachusetts.jpg". Its candidate record is WEBP_READY, but brand review and product-form review are PENDING and rights_status remains UNKNOWN. It is not approved for production.
- Download rejection totals: 57 brand/non-generic OCR text, 12 download/decode errors, 6 low-resolution, 2 packaging markers. These totals describe image attempts, not unique SKUs.
- Several Ubuntu 26.04 worker logs reported no Tesseract binary because the runner's configured apt sources exposed only Microsoft packages. This creates inconsistent OCR verification. Pin discovery/preflight runners to Ubuntu 24.04, install Tesseract from standard Ubuntu repositories, and fail-fast if `tesseract --version` or the English language pack is unavailable.
- Do not scale to 50 yet. First run a separate 20-SKU `OPENVERSE-COMMONS-V2-OCRFIX` canary with its own per-version attempt map, then compare yield and QA precision. Legacy attempts and V2 attempts remain immutable.
- Current HTML target: 657 unique visible SKU images / 562 hosted WebP / 95 external-only; 438 additional hosted unique previews required. Production-approved remains 0.


## 7.22 V2.1 zero-yield audit and V2.2 category-query remediation — 10 December 2026
- V2.1 run 48589939102: 20/20 shards, aggregate SUCCESS, Neon SUCCESS, Pages deployment 48589936171 SUCCESS, but 0 candidates and 20 no-clean-match.
- Tesseract 5.3.4 and English language pack were verified on every sampled worker log; OCR installation is no longer the cause.
- 66 downloads were attempted: 47 OCR brand-like text rejects, 15 download/decode errors, 2 low-resolution and 2 packaging markers. Search filters generated high identity-overlap, source-block, duplicate-URL and material-evidence rejection counts. Do not infer those counts are unique images.
- V2.1 root cause: provider category keys did not match canonical plural categories, and Openverse was queried only once per SKU without category-specific terms. V2.2 normalizes category labels and expands Openverse/Commons query variants.
- V2.2 also persists bounded rejection evidence for source title/URL/provider, OCR tokens, packaging markers, dimensions and exception details. Do not relax the strict brand/OCR, product-form, source, or commercial-license checks to inflate preview counts.
- Code commit 4901c20037c51edca3c8237b528e4223d485c53a. Preflight run 48608330502 is the gate. Wait for green before changing the strategy trigger.
- If green, run one new 20-SKU OPENVERSE-COMMONS-V2.2-CATEGORY-AUDIT canary with its own versioned attempt map. Keep legacy and V2/V2.1 history immutable. No automatic 50-SKU scale-up.
- Baseline: 657 visible candidate SKUs, 562 hosted GitHub WebP previews, 95 external-only, 438 more hosted unique previews required, 0 production-approved.


## 7.23 V2.2 provider/OCR audit and V2.3 correction — 10 December 2026
- Run 48608750607 completed SUCCESS, 20/20 shards, Neon sync SUCCESS, Pages deployment 48608749705 SUCCESS. It produced one raw remote candidate but zero usable or hosted images; CRAFT-0088 (brass vajra) was rejected as the wrong Jhabua lacquerware product identity. No net hosted-preview gain.
- Provider totals: DDGS 3,243; Bing 586; Openverse 0; Commons 148. Query attempts: DDGS 132, Bing 24, Openverse 43, Commons 48; provider errors 0. The V2 global results cap still short-circuited later providers on high-DDGS shards.
- Download rejection totals: 42 OCR brand-like text, 5 low-resolution, 7 download/decode errors, 1 packaging marker; 55 source/OCR rejection samples retained. Short low-confidence OCR fragments may be texture noise, so V2.3 uses Tesseract word confidence >=65. The gate remains fail-closed for high-confidence unknown text and packaging markers.
- V2.3 fixes: always run Bing/Openverse/Commons in V2 strategy with per-provider caps; confidence-aware OCR; percent-encoded Unicode-safe Referer; explicit lacquerware-vs-brass/vajra product-form rule.
- Commit 6ec91e80b90774a4f709498aa14809ff9ae2453a. Preflight 48609992826 is the gate. If green, run one 20-SKU OPENVERSE-COMMONS-V2.3-PROVIDER-OCR canary with independent strategy attempts; no scale-up until results and audit samples justify it.
- Baseline: 657 visible unique candidates, 562 hosted GitHub WebP previews, 95 external-only, 438 more hosted previews required, 0 production-approved.


## 7.24 V2.3 visual QA and 50-SKU scale gate — 10 December 2026
- V2.3 run 48610329478 completed 20/20 shards, aggregate SUCCESS, Neon SUCCESS and Pages deployment 48611099277 SUCCESS. Nine raw WebP candidates, eight automated source-QA retained, one source-QA rejected; eight binaries uploaded and embedded.
- Visual review: six passed visible brand/product-form screening (CRAFT-0066, FRD-033, FRD-044, LOCAL-0015, MP-0008, MP-0090); two rejected (FRD-051 branded cleaner label; KBR-04-009 plant/equipment instead of bottled Bio-CNG with visible BioCNG marks). Both rejects were recorded in Neon and source retry map. Six retained remain rights UNKNOWN and preview-only.
- FRD-044 taxonomy issue: sesame oil is currently categorized as dairy; fix the SKU master category separately after verifying canonical manifest and downstream category consumers.
- Reconciled current totals: 663 visible candidates, 568 hosted GitHub WebP previews, 95 external-only, 432 additional hosted unique previews required. Production-approved 0; rights-cleared 0.
- The static candidate gallery is regenerated from canonical status.json to 568 unique hosted cards; rejected sources are excluded from current grid. Main dashboard's stale hardcoded snapshot paragraph is removed and regression-guarded by code preflight. Neon public snapshot must be updated to match current status before declaring full reconciliation.
- Next scale gate: expand dispatcher from 20 to 50 fresh eligible SKUs using the V2.3 provider-diverse/OCR-confidence code. Exclude already attempted canary SKUs across prior V2 versions, except manual source-rejected SKUs which should be re-queued for alternative source discovery. Preserve immutable attempt history and no automatic scale-up beyond 50. Keep visual brand/form PASS, rights clearance and production approval as separate states.


## 7.25 Live reconciliation, source quarantine and V2.3 scale wave — 11 December 2026
- Latest completed run 48699017316 was a 2-SKU LEGACY-RETRY wave, despite the prior V2.3 trigger. The dispatcher prioritized the non-empty legacy backlog because strategy selection was coded only under if not selected_ids. This is a control-plane bug, not an image-provider failure.
- FRD-051's newly published candidate was a Butterfly-branded 5L floor-cleaner bottle/can source. Manual policy review rejected it under BRAND-FREE-v2. The exact source and hosted WebP are now marked REJECTED in Neon and excluded from the active candidate grid; FRD-051 remains retryable for an alternative unbranded, unpackaged product-only image. Do not count this raw candidate toward hosted preview progress.
- Current reconciled active grid: 664 visible unique candidates / 568 GitHub-hosted WebP previews / 96 external-only; 432 additional hosted unique previews needed for 1,000; 0 production-approved. Repository-wide 728 unique SKU filenames and 801 duplicate/retry paths are archive metrics, not current active previews.
- V2.3 provider/OCR run 48610329478: 20/20 shards, 9 raw WebP candidates, 8 automated Source-QA retained, 6 manual visual brand/product-form pass, 2 manual rejects. All six are rights UNKNOWN and preview-only. Production eligible 0.
- The retry dispatcher is being changed to prioritize an explicit strategy wave even when the legacy queue is non-empty. It selects up to 50 fresh SKU IDs not attempted in any prior strategy version, excludes currently hosted, terminal holds, manual source rejects and source-QA holds, and category-round-robins the selection. Legacy attempt counters remain immutable. A current-main successful preflight is required before dispatch.
- New trigger: OPENVERSE-COMMONS-V2.3-SCALE50, one wave only, maximum 50. Fresh eligible strategy IDs observed: 399; no automatic scale beyond 50. Reconcile and audit its yield before any further scale.


## 7.22 V2.3 scale-50 results and semantic precision gate — 11 December 2026
- Run 48708943255 completed 50/50 requested SKUs, 20/20 shards, 21 candidate WebPs, 29 no-clean-match and 0 production-approved. Neon aggregate recorded 50 expected, 21 candidate rows, 21 binary uploads, 0 approved and 21 candidate-gallery embeds. Pages deployment 48709219154 succeeded.
- Current canonical catalogue: 681 visible candidate SKUs, 587 hosted GitHub WebP previews, 94 external-only candidates. 413 additional hosted unique previews are needed for the 1,000-preview target. Production-approved remains 0.
- Raw provider results: DDGS 7,742; Bing 2,241; Openverse 0; Commons 570. Download rejections: 19 decode/download errors, 21 OCR/download timeouts, 23 brand/non-generic OCR text, 10 low-resolution, 6 non-image responses and 1 packaging marker.
- Important precision failure: `passes_product_form_gate()` has explicit rules for selected SKU classes but returns True by default when no rule matches. The V2.3 candidate set includes obvious mismatches (table runner assigned to bamboo lamp; gobar-gas article assigned to fuel block; asafoetida powder assigned to hing mixture; floor-coating slurry kit assigned to bio-slurry kit; brass diya assigned to bell-metal decor; mango-ginger powder assigned to dry ginger; seedling pot assigned to seedling tray; horticulture film assigned to horticulture pack; generic painting assigned to Gond-style painting; generic flour PNG assigned to kodo-kutki flour).
- V2.4 remediation: fail closed when no exact SKU/product-form rule exists; require title and image-path evidence for form; reject editorial/health/article/PDF/category/transparent-PNG pages; keep provider results review-only and rights UNKNOWN. Regression-test all 21 V2.3 candidates so none of the known mismatches can re-enter.
- No 100-SKU scale-up until V2.4 preflight passes and a fresh 20-SKU canary demonstrates materially better source precision. Preserve all previous attempt counters.


## 7.26 V2.4 precision recovery and 1,000 hosted previews — 11 December 2026
- Current baseline: 681 visible / 587 GitHub-hosted WebP / 94 external-only; 413 more hosted unique SKU previews required; 0 production eligible.
- Last actual image wave 48708943255: 50 requested, 20/20 shards, 21 candidate WebPs, 29 no-clean-match, 0 production approved. Latest green preflight 48735341836; latest Pages deployment 48735338843. These latter runs are code/deployment validations, not new image output.
- V2.4 worker fails closed and consumes SKU-specific form rules. Executable regression runner passes in preflight. Rule file currently covers 18 SKUs; next fresh 20-SKU scope must be explicitly mapped before dispatch. No V2.4 canary has run yet.
- Neon snapshot reconciliation object patched from stale 671/577/94 to 681/587/94 at 2026-12-11T08:43:55.345Z. Full snapshot payload and per-SKU candidate/media ledger remain to be reconciled.
- Do not count 746 archive SKU filenames or 1,550 paths toward active hosted progress. Never relax brand, product-form, source or rights checks to increase counts.
- Canonical next steps and release gates: gramsetu/NEXT-EXECUTION-1000-IMAGE-PLAN.md.
