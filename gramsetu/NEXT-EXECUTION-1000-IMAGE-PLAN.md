# GramSetu 1,000 Hosted Product-Image Completion Plan

Version: GRAMSETU-1000-PREVIEW-RECOVERY-V2.4.4
Audit date: 11 December 2026
Repository: manish91082-coder/manish91082-coder.github.io
Canonical project path: gramsetu/
Branch: main
Latest observed main SHA before this plan update: 72fc58b327a72c4c94c92190a7e5a35772d5ccbc

## 1. Objective and counting contract

Deliver 1,000 unique SKU-matched, brand-free, GitHub-hosted WebP preview images in the active GramSetu catalogue.

Keep these states distinct:
- active-grid GitHub-hosted preview;
- external-only source reference;
- candidate-ledger WEBP_READY;
- HTML-preview embedded;
- product-form and visual-brand review;
- rights-cleared;
- human-approved and production-eligible.

Only one currently selected, unique SKU whose image URL resolves to a tracked GitHub WebP inside the active catalogue counts toward the 1,000 hosted-preview target. Do not count repository-wide duplicate paths, old retries, hidden historical candidates, external URLs or raw provider hits. A hosted preview is not a production-approved asset.

## 2. Current verified baseline

Source: canonical GitHub `gramsetu/status.json`, live Neon main snapshot, current Git tree, and the completed V7 run 48759269059.

| Metric | Current verified value |
|---|---:|
| Master catalogue | 1,203 SKUs |
| Eligible image queue | 1,110 SKUs |
| Active candidate grid | 676 unique SKUs |
| GitHub-hosted WebP previews in active grid | 584 |
| External-only references in active grid | 92 |
| Remaining to 1,000 active hosted previews | 416 |
| Repository-wide unique WebP SKU filename IDs | 752 (archive metric only) |
| Repository WebP file paths | 1,557 |
| Duplicate/retry WebP paths | 805 |
| Candidate ledger | 2,825 rows / 796 unique SKUs |
| Candidate ledger WEBP_READY | 845 rows / 573 unique SKUs |
| Candidate ledger HTML_EMBEDDED | 134 rows / 81 unique SKUs |
| Media-assets ledger | 102 rows / 89 unique SKUs |
| Media-assets rows with rights PASS | 0 |
| Human-approved / production-eligible | 0 / 0 |

GitHub status timestamp: 2026-12-11T10:01:07.141386Z.
Neon current snapshot timestamp: 2026-12-11T10:01:03.592Z. The active-grid payloads agree at 678 visible / 586 hosted / 92 external / 414 remaining. The snapshot-to-status watermark gap is about 3.55 seconds.

The media-assets ledger is materially older than the current candidate ledger: its latest update is 2026-12-07T07:33:03.939Z. Its 100 rows represent 87 unique SKUs, with 81 unique SKUs marked HTML-embedded and zero rights PASS. Do not treat current candidate-ledger additions as media-assets approvals.

## 3. Completed V2.4 and V2.5 execution evidence

### 3.1 V2.4 Openverse/Commons strategy canary

Immutable manifest:
`gramsetu/parallel-image-factory-v3/MANIFEST-STRATEGY-V2-CANARY-20261211T093541Z.json`

The manifest includes `search_strategy_version: OPENVERSE-COMMONS-V2.4` on its 20 items. Its selected cohort has explicit SKU-form rules. The current canonical rule file has 41 unique SKU rules, and the 20-item V2.4 cohort is covered 20/20. The executable regression runner checks 21 cases: 10 known wrong-form cases must REJECT; 11 cases remain REVIEW_REQUIRED.

GitHub Actions run: **48755561616**
- Prepare job: SUCCESS, including the V2.4 product-form regression runner and manifest validation.
- Discovery: all 20/20 shard jobs SUCCESS.
- Result: 1 review-only WebP candidate, 19 no-clean-match/pending, 0 source-QA rejects, 0 approvals.
- Neon incremental shard sync: successful for completed shards; Neon contains one run-scoped WEBP_READY candidate row for this batch.
- Aggregate: FAILED at `Rebase before merging run status`. The subsequent status merge, final Neon sync and race-safe gallery publication steps were skipped. This run must not be described as a fully published gallery/Pages success.
- The V2.4 one-canary attempt is already recorded as dispatched. Do not replay it or reset its strategy counter.

This is a completed discovery canary with a failed aggregate/publication stage, not a fully released gallery run. Preserve its artifacts and attempt history.

### 3.2 COMMONS-FOCUSED-V2.5 follow-up canary

Immutable manifest:
`gramsetu/parallel-image-factory-v3/MANIFEST-STRATEGY-V2-CANARY-V25-20261211T095907Z.json`

GitHub Actions run: **48759269059**
- Prepare: SUCCESS.
- Discovery: 20/20 shards SUCCESS, 0 failed shards.
- Result: 4 review-only WebP candidates, 16 no-clean-match/pending, 0 source-QA rejects, 0 production-eligible assets.
- Aggregate: SUCCESS.
- Final Neon candidate/dashboard sync: SUCCESS.
- Gallery/status commit was published to main.
- GitHub Pages deployment **48759610050**: SUCCESS for main SHA `72fc58b327a72c4c94c92190a7e5a35772d5ccbc`.

Four newly retained candidates and source caveats:
1. `KBR-01-007`: source title identifies Heritage probiotic curd on BigBasket; licence metadata is blank. Brand, form and rights remain PENDING/UNKNOWN.
2. `KBR-01-014`: source is a coriander-flavoured-buttermilk food-blog page; licence metadata is blank. Brand, form and rights remain PENDING/UNKNOWN.
3. `LOCAL-0032`: Wikimedia Commons “Banana Chips from India”, CC BY-SA 4.0. This is a product-type reference; the image does not prove Burhanpur seller/origin provenance.
4. `MP-0156`: Wikimedia Commons “Samosa with tamarind chutney and tomato sauce”, CC BY-SA 4.0. The source title describes a prepared samosa/dip scene, not an isolated tomato sauce/chutney product photograph.

Neon records show all four as WEBP_READY with visual_brand_status=PENDING, product_form_status=PENDING and rights_status=UNKNOWN. These four count as hosted previews under the current catalogue counting contract, but they are not confirmed exact-product images and must not be promoted to production. The source/title audit flags potential product-only and provenance mismatches for human review.

## 4. V2.4 SKU-form rule coverage

Canonical artifacts:
- `gramsetu/parallel-image-factory-v3/V24-PRODUCT-FORM-RULES.json`
- `gramsetu/parallel-image-factory-v3/V24-REGRESSION-CASES.json`
- `scripts/test_gramsetu_product_form_gate_v24.py`

Current rule file:
- Version: `SKU-FORM-GATES-v7`
- `fail_closed: true`
- 41 unique SKU-specific rules.
- V2.4 and V2.5 canary cohorts are covered by explicit SKU rules; V2.4 selected cohort coverage is 20/20.
- Regression suite: 21 unique cases, comprising 10 REJECT and 11 REVIEW_REQUIRED.
- The runner extracts and executes the real worker gate, checks each rule's positive aliases and forbidden aliases, validates the 10 known wrong-form rejections, and confirms unknown SKUs fail closed.

Important scope limit: 41 rules are not coverage for all 1,110 eligible SKUs. Every future wave must prove 100% rule coverage for its own immutable selected manifest before dispatch. The similarly named file `MANIFEST-STRATEGY-V2-CANARY-V24-20261211T120000Z.json` is not the executed V2.4 strategy manifest: its items lack the required per-item strategy-version field. Use the immutable 093541Z manifest as the V2.4 execution record; do not dispatch the malformed 120000Z file.

## 5. Exact-main preflight and publication status

Latest observed main SHA at the start of this audit: `72fc58b327a72c4c94c92190a7e5a35772d5ccbc`.

Latest V7 Code Preflight visible during the audit: run **48759111221**, SUCCESS, but it tested SHA `e7e7fe5bd91a94d86ecdf13694f9c30ca274400b`, not the current main SHA. Therefore, there was no verified green V7 Code Preflight for the exact main SHA `72fc58b327a72c4c94c92190a7e5a35772d5ccbc` at audit time.

Latest Pages deployment: **48759610050**, SUCCESS on `72fc58b327a72c4c94c92190a7e5a35772d5ccbc`. The deployment check is green; independent browser-side live-page verification was not available in this audit.

This plan update is intended to trigger a fresh V7 Code Preflight through the workflow's watched path. After the final project-file commit, verify that the newest completed `GramSetu V7 Code Preflight` has exactly the same `head_sha` as the newest main commit. A successful preflight on an earlier SHA does not satisfy the gate.

## 6. Release blockers and safe next execution

Do not dispatch the stale V2.3 50-SKU trigger. Do not replay the already-used V2.4 or V2.5 one-canary attempts.

Immediate sequence:
1. Verify exact-main V7 Code Preflight for the latest main SHA.
2. Keep the four V2.5 candidates explicitly review-only until actual pixels, source provenance, product-form and brand status are reviewed. Remove any source that violates the product-only, brand-free or exact-form policy from the active selection; recompute the hosted count after any removal.
3. Preserve the historical V2.4 aggregate failure. Its failure point was the rebase step; do not rewrite its run outcome. Confirm future aggregate/rebase recovery from the successful V2.5 publication path.
4. Reconcile candidate rows, media-assets records, GitHub gallery, status.json, HTML visible/hosted/external counts, Neon current snapshot and Pages deployment. The candidate table and the media-assets ledger are different ledgers; keep their counts separate.
5. Prepare a fresh 50-SKU cohort only after the V2.5 source audit is complete. Use only SKUs without an existing accepted active hosted image or exhausted strategy attempt; carry exact rejected-source URLs forward; require an explicit SKU rule for every selected ID; freeze a new immutable strategy manifest; pass exact-main preflight; dispatch only that manifest.
6. Report requested, searched, raw results, accepted candidates, download rejects, unique hosted SKUs added, duplicates, no-clean-match, source-QA rejects, rule coverage, Neon sync, HTML reconciliation and Pages deployment for every wave.
7. Increase from 50 to 100 only after two consecutive clean, fully reconciled waves. Increase to 200 only if source precision, provider throughput, aggregate commit, Neon sync, HTML counts and Pages remain green.

The next wave is not automatically authorized by the 4/20 preview yield alone. The candidate source audit and exact-main preflight are still gates. No rule, brand, source-QA, rights or human-review gate may be relaxed to improve the numeric count.

## 7. Non-negotiable release gates

- All configured shard manifests have terminal outcomes; no missing shard or SKU.
- Every selected SKU has an explicit matching SKU-form rule.
- No duplicate active SKU selection, duplicate binary or repeated rejected source URL.
- Every retained image has a tracked GitHub WebP path and verified SHA-256.
- Rejected candidates are absent from active HTML selection.
- Candidate rows reconcile by SKU, source and binary identity; media-assets records remain separate and auditable.
- GitHub status.json, active HTML and Neon snapshot agree on visible, hosted and external-only unique SKU counts and share the same run/SHA watermark.
- Pages deployment for the exact published commit is SUCCESS.
- Rights-cleared, human-approved and production-eligible stay at zero unless independent evidence and review explicitly change them.
- Historical/hidden ledger rows remain excluded from active counts unless revalidated.

## 9. Manual pixel/source audit update - 11 December 2026

The four V2.5 WebPs were downloaded from run-scoped GitHub Actions shard artifacts, checked for dimensions and SHA-256, visually inspected at full image resolution and compared with source-page metadata. Canonical report: `gramsetu/parallel-image-factory-v3/runs/48759269059/gallery/MANUAL-PIXEL-SOURCE-QA-AUDIT.json`.

| SKU | QA outcome | Evidence |
|---|---|---|
| KBR-01-007 | REJECTED | 500×500 image visibly contains Heritage branding and retail curd tub/package. Not brand-free/product-only. |
| KBR-01-014 | RETAINED PREVIEW ONLY | 600×800 coriander buttermilk in two glasses, no visible brand. Lifestyle/decorative composition needs product-only review; recipe page licence/creator not documented. |
| LOCAL-0032 | RETAINED PRODUCT-TYPE REFERENCE | 1200×1600 unbranded banana chips, no logo/text. Commons creator Barthateslisa and CC BY-SA 4.0 recorded. Attribution and ShareAlike obligations must be preserved. Burhanpur origin is not evidenced. |
| MP-0156 | REJECTED | 1600×1067 samosa meal with two chutney bowls, not an isolated tomato sauce/chutney product. Earlier TradeIndia labelled pouch source remains rejected. |

Neon marks the two rejected SKUs `REJECTED`; their attempt/source history remains in the audit ledger. The two retained records are brand/product-form screen PASS but preview-only. LOCAL-0032 licence metadata is recorded; rights remain PENDING_REVIEW until attribution/ShareAlike obligations are surfaced. KBR-01-014 rights and product-only suitability remain pending.

### Reconciled active-grid baseline after manual QA

| Metric | Current |
|---|---:|
| Master catalogue | 1,203 |
| Eligible refresh queue | 1,110 |
| Active visible unique SKUs | 676 |
| Active GitHub-hosted WebP previews | 584 |
| External-only candidates | 92 |
| Remaining to 1,000 | 416 |
| Candidate ledger | 2,825 rows / 796 unique SKUs |
| Candidate ledger WEBP_READY | 845 rows / 573 unique SKUs |
| Candidate ledger REMOTE_CANDIDATE | 1,019 rows / 631 unique SKUs |
| Candidate ledger REJECTED | 795 rows / 383 unique SKUs |
| Media-assets ledger | 102 rows / 89 unique SKUs |
| Media-assets HTML-embedded | 87 rows / 81 unique SKUs |
| Media-assets rights PASS | 0 |
| Human-approved / production-eligible | 0 / 0 |

The same deterministic selection order used by the V7 Neon reconciler (exclude rejected, then prefer product-form PASS, brand PASS, tracked GitHub WebP and state/timestamp) now yields 676 / 584 / 92. The two rejected SKUs were removed from active selection; no historical rows or files were deleted.

### Dispatch safety correction

The existing auto-retry trigger was still labelled as a V2.3 50-SKU wave despite referring to the completed V2.5 one-canary. It has now been paused. Do not dispatch it. A new 50-SKU immutable manifest is required only after exact-main preflight, 100% SKU-form rule coverage, unused strategy attempts, exact rejected-source exclusions and GitHub/Neon/HTML/Pages reconciliation.

## 10. New-chat continuity contract

Start with this plan, then read:
- `gramsetu/status.json`
- `gramsetu/CONTINUITY.md`
- `gramsetu/LIVE-RECONCILIATION-BLOCKERS.md`
- `gramsetu/parallel-image-factory-v3/EXECUTE-V7.json`
- `gramsetu/parallel-image-factory-v3/AUTO-RETRY-TRIGGER.json`
- `gramsetu/parallel-image-factory-v3/AUTO-RETRY-STATE.json`
- the exact immutable manifest named by EXECUTE-V7.json
- latest GitHub Actions runs and the live Neon current snapshot.

Never infer project state from a prior chat message. Fetch current main, current manifest, run artifacts, Neon current snapshot, active HTML and Pages deployment before continuing.


## V2.6 fresh 50-SKU wave prepared — 11 December 2026

Manifest frozen:
`gramsetu/parallel-image-factory-v3/MANIFEST-STRATEGY-V2-CANARY-V26-20261211T120500Z.json`
Strategy: `OPENVERSE-COMMONS-V2.6`; 50 unique SKUs; all 50 selected-scope records verified as `PENDING_DISCOVERY` with `review_assets_count=0`.

### Cohort shape

- Biogas: 26
- Crafts: 10
- Gobar products: 7
- Spices: 2
- Textiles: 5
- Explicit V2.4 SKU-form rules now total 91 unique IDs; V2.6 manifest coverage is 50/50.
- The 50 SKUs have no overlap with the earlier V2.4 and V2.5 canary cohorts.
- 144 rejected source-page/image URLs and 75 rejected source titles carried forward per SKU; exact URL and title duplicates are excluded from its preseed candidate list.
- 103 historical remote candidate rows were available; 98 remain as preseed candidates after blocking rows overlapping rejected URL/title history. These records are search hints only and must pass the current worker's material, source, identity, product-form, visual-brand, OCR and Source-QA filters.
- No auto-promotion; all resulting assets are review-only and production eligibility remains false.

### V2.6 regression and execution barriers

- `scripts/test_gramsetu_product_form_gate_v24.py` now validates 91 SKU rules, exact 50-SKU V2.6 immutable manifest membership, per-item strategy-version pinning and rejected-source/preseed exclusion.
- `.github/workflows/gramsetu-image-factory-v7.yml` supports the `DISPATCH V2.6 WAVE` guarded commit trigger.
- Before prepare/discovery begins, the V7 image workflow now requires a successful `GramSetu V7 Code Preflight` for the exact checked-out main SHA. It rechecks for up to five minutes and fails closed if missing.
- The historical auto-retry trigger remains disabled and paused. V2.6 does not use the legacy auto-retry dispatcher.
- The V2.6 manifest is frozen but not yet referenced by `EXECUTE-V7.json`; no image workflow has been dispatched from this cohort yet.

### Current catalogue baseline

- Active grid: 676 visible / 584 GitHub-hosted WebP / 92 external-only / 416 remaining.
- Neon current snapshot reconciled at `2026-12-11T11:59:31.511941Z` to the same active-grid counts.
- Candidate ledger and media-assets ledger are separate: candidate ledger 2,825 rows / 796 SKUs / 573 WEBP_READY unique; media assets 102 rows / 89 SKUs / 81 HTML-embedded unique; rights-cleared 0.
- Exact next action: verify green preflight for the latest preparation commit, then update `EXECUTE-V7.json` to the frozen V2.6 manifest. That change starts the V7 workflow, which independently enforces exact-main preflight before prepare. Verify 20/20 shard terminal outcomes, aggregate commit, Neon sync, HTML active-grid count and Pages before considering any further wave.


## 11. V30 two-SKU retry completed — 17 December 2026

### Execution and exact scope
- Frozen manifest: `gramsetu/parallel-image-factory-v3/MANIFEST-STRATEGY-V2-CANARY-V30-2SKU-20261217.json`.
- Strategy: `OPENVERSE-COMMONS-V2.7`; only MP-0092 (कोदो कुटकी आटा) and MP-0133 (तैयार पकाने योग्य दाल मिश्रण). One attempt per SKU; no historical preseed candidates.
- Exact V7 preflight passed for the checked-out main SHA. All 91 SKU-form rules and V30 two-ID/source-exclusion regression passed; V30 scope coverage was 2/2.
- Factory run **49960566976** completed SUCCESS: 2/2 shards completed, 0 failed, 0 missing, 0 candidate images, 2 NO_CLEAN_MATCH, 0 source-QA rejects, 0 production-eligible. The two saved shard artifacts were reconciled without re-running discovery.
- MP-0092 produced downloadable search results, but download/decode, OCR brand-text and retail-packaging gates rejected every result. MP-0133 had no post-filter candidate; providers returned no clean exact match.
- Old V28 page URLs, image URLs, source titles, raw-source SHA-256 and converted-WebP SHA-256 values are hard exclusions in the V30 manifest and worker. No old source or binary was reused.
- Neon final reconciliation: both queue rows remain `PENDING_DISCOVERY`; source fields, object_key, public_url and published_at remain NULL; four historical V28 candidate rows remain REJECTED; V30 inserted zero candidate rows and zero media-assets rows.
- No category/generic image was substituted. Public V30 gallery is metadata-only with zero images.

### Aggregate recovery and release verification
- First aggregate attempt exposed an undefined `ROOT` path in the status metrics update. Only the aggregate job was rerun against the original two saved worker artifacts; discovery workers were not rerun.
- Fix commit: `43c5d9148da9de3a1af55eb8dfd84cccc22ed213`. V30 aggregate, rebase, Neon sync and race-safe gallery publish all then passed.
- Final V30 gallery/status commit: `a418902bf5d04f2c8763f32be8124544cbe52368`.
- Pages deployment **49961753555** completed SUCCESS on that final commit. Live Pages browser QA **49961559136** completed SUCCESS on the deployed public origin; its exact source checkout was `43c5d914...`. V29 CRAFT-0035 decode-rejection fix remains live.
- `gramsetu/status.json` now reports V30 as latest V7 run, 2/2 shards, 0 candidates, 2 pending/no-clean-match, 0 worker failures, 0 production eligible. Retry dispatcher completed SUCCESS without dispatching a stale wave.

### Current gates and next exact execution point
1. Do not repeat the V30 two-SKU discovery attempt or use its rejected page/image URLs, titles or hashes. Both SKUs remain PENDING_DISCOVERY until materially new product-only evidence exists.
2. Complete MP-0005 anonymous public-read and byte-level WebP decode/hash verification against Neon; preserve CONCEPT_ONLY disclosure and published_at NULL.
3. Build the 1,196-row media manifest only from Neon queue rows with exact product_id mapping and honest source/AI-concept provenance.
4. Complete the single-SKU manifest-to-storefront path, live Desktop/Mobile image decode and service-worker offline/cache acceptance.
5. Only after that path passes, select a fresh immutable 10-SKU cohort with zero prior candidates/media assets, 100% V7 SKU-form rule coverage and no overlap/rejected-source reuse.
6. Continue Hindi descriptions: 1,185 research-pending, 2 needs-review, nine source-backed. Keep rights-cleared, seller-photo-verified and production-eligible counts at zero. Keep `production_ready=false`.


## 12. V31 fresh zero-history discovery completed — 17 December 2026

### Frozen scope and execution
- Manifest: `gramsetu/parallel-image-factory-v3/MANIFEST-STRATEGY-V2-CANARY-V31-10SKU-20261217.json`.
- Strategy: `OPENVERSE-COMMONS-V2.7`; fail-closed rules: `SKU-FORM-GATES-v7`, 101 explicit SKU rules.
- Cohort: CRAFT-0025, CRAFT-0026, CRAFT-0042, CRAFT-0016, CRAFT-0008, MP-0001, MP-0034, KBR-02-002, KBR-02-003 and KBR-02-014.
- All ten were selected only after live Neon main, candidate/media-assets/selected-scope history, old V8–V16 scopes and the retry attempt ledger were reconciled. The prepared V2.6 50-SKU manifest was excluded because its IDs had candidate history.
- Exact-main preflight passed; factory run 49988791608 completed 10/10 shards, 0 failures, 0 missing.

### Reconciled outcome
- One retained CRAFT-0016 Chanderi saree candidate; nine SKUs returned NO_CLEAN_MATCH.
- CRAFT-0016 source was an IndiaMART listing. Brand and product-form status remain PENDING; rights remain UNKNOWN; human approval false. No creator/licence information was captured.
- The converted WebP exists only in a short-lived Actions review artifact. The guessed GitHub Pages image URL returns 404. The candidate is not a public image and is not embedded in the consumer catalogue.
- The run's root `published` field is the historical candidate collection. The V31 results record was corrected to set the item-level `published=false`, with explicit metadata-only publication status. Review gallery has zero public binaries and zero consumer catalogue embeds.
- Pages deployment 49989174135 succeeded for the metadata-only gallery/status commit. Newer live browser QA for the publication-integrity correction must be checked independently; do not reuse older 34/34 results as proof for the new SHA.

### Neon state
- Queue remains 1,196 rows: 1,195 PENDING_DISCOVERY, one MP-0005 STORED_IN_NEON concept, zero PUBLISHED_TO_MARKETPLACE, zero non-null published_at.
- V31 added no media-assets rows and no product object URL/published timestamp.
- Candidate IDs 4508 and 4509 exist for CRAFT-0016. One has a `source:` pseudo-object key; the other has a GitHub Pages key/URL that returns 404. This is an acknowledged integrity defect. No direct Neon mutation was performed; exact two-row correction requires explicit scoped approval.
- Existing media-assets ledger remains 102 preview_only rows, all rights PENDING_REVIEW, zero rights PASS.

### V7 integrity correction
- Final sync now uses source URL identity rather than inventing a Pages URL, leaves public_object_key NULL for review-only binaries, and counts only Git-tracked public images.
- Shard sync no longer writes `source:<url>` as an object key.
- Aggregate semantics now explicitly distinguish metadata-record publication from public binary publication: item-level published=false, metadata_record_published=true, public image URL null, public_gallery_image=false, consumer_catalogue_embedded=false.
- Regression tests validate these rules. Exact commits: `d9c0a0e018652197ac0fa92c4c60319bf02c1358`, `398774d9003fea1358d6eb20b632f955956e168b`, `35d01dcfd25c2d6afe8b3eb1de0582f4a58b1661`, `8b3b83677a8f81af46f43a185d0434641dd4b507`.

### Next execution order
1. Confirm exact-main V7 code preflight and deployed-origin live browser QA for the publication-integrity patch.
2. Review CRAFT-0016 full-resolution image and exact product form; independently verify image rights or obtain written commercial permission. Keep pending until all gates pass.
3. Correct CRAFT-0016 Neon candidate rows 4508/4509 only with scoped approval; do not set queue object key, public URL or published_at.
4. Keep the other nine V31 SKUs pending. Their attempt budget is consumed; do not retry the same sources or recycle evidence.
5. Do not resume the autonomous retry dispatcher. Select any future cohort only from current live zero-history candidates with 100% explicit SKU-form rule coverage and an immutable manifest.
6. Keep Hindi description research active: 9 source-backed, 2 needs-review, 1,185 research-pending. Maintain product-specific source citations and avoid invented local-origin/seller claims.
7. Preserve MP-0005 as a disclosed AI concept. Do not claim Chinnor cultivar or seller/lot proof.
8. Keep production-eligible, rights-cleared and published product images at zero until independent source, pixel, permission and human-approval gates pass. Keep `production_ready=false`.

### Counting contract reminder
A search result, remote candidate, converted WebP, metadata review record, GitHub Actions artifact, Git-tracked preview and Neon object are different states. Never count one state as another. Only a verified, publicly reachable, correctly mapped asset with evidence and required approvals can proceed to a consumer catalogue binding; no V31 result reached that state.


## 13. V31 follow-through — exact-SHA deployed QA and CRAFT-0016 rights review (17 December 2026)

### Release gates now passed
- Exact-main V7 code preflight: run 49990477356 SUCCESS on `b1ed7dd245bce4149531119a9356044e794d2e60`. The 101-rule SKU gate, existing V2.8/V29/V30 guards, code compilation and source-policy assertions passed.
- GitHub Pages deployment: run 49990475272 SUCCESS on the same SHA.
- Deployed-origin Playwright: run 49990477440 SUCCESS, 34/34 tests (17 desktop Chromium and 17 mobile Chromium). This is the configured critical-path selection, not the complete 142+ browser scenario suite.
- Autonomous retry dispatcher: run 49994000221 SUCCESS_NO_DISPATCH; `enabled=false`. Do not reactivate it automatically.

### CRAFT-0016 binary inspection
- Review-only Actions artifact 17086003225 was recovered before expiry.
- The 500×500 WebP depicts a folded dark-green saree/textile with metallic-looking motifs and a broad metallic border/pallu. No obvious logo/watermark/text was seen in this preview.
- Exact binary SHA-256: `8764353483addf9c020e8697ec50d03e26e781f559e41647a81f10e1b35ca6d9`; size 35,748 bytes.
- Physical saree form is plausible; Chanderi origin, handloom provenance, fibre composition, seller identity, GI authenticity and copyright ownership are unverified.
- Review record: `gramsetu/parallel-image-factory-v3/runs/49988791608/gallery/MANUAL-REVIEW-CRAFT-0016.json`. It is a preliminary AI-assisted review, not human approval.

### Source/rights finding
- Intellectual Property India lists Chanderi Sarees as registered GI application 7; Government of India material describes traditional Chanderi as a handwoven silk-warp/cotton-weft saree with zari.
- IndiaMART Terms of Use restrict commercial copying/reproduction of site content unless otherwise agreed and state that the marketplace cannot verify third-party sellers' IP rights. The IndiaMART candidate is not a commercial image licence. Obtain written permission from the actual photo rights-holder.
- References: https://search.ipindia.gov.in/GIRPublicSearch/Application/Details/7 ; https://handicrafts.nic.in/CmsUpload/12222017102212GI%20BOOK%20FINAL%202-5-17_resized.pdf ; https://www.indiahandloombrand.gov.in/pages/downloadFile/chanderi-saree.pdf ; https://www.indiamart.com/terms-of-use.html

### Neon reconciliation remains gated
- Candidate 4508 has a `source:` pseudo-object key; candidate 4509 has a false GitHub Pages URL/object key whose path returns 404.
- Both remain BRAND=PENDING, PRODUCT_FORM=PENDING and RIGHTS=UNKNOWN. No product media object, media-assets record, queue public URL or published_at has been created.
- Safe V7 sync/aggregate code is fixed and exact-SHA tested, but old Neon records were not retroactively modified. Wait for explicit approval scoped to candidate IDs 4508 and 4509 before any SQL update/deletion.
- The proposed correction must preserve source URL/title/hash provenance, clear invalid object pointers, prevent public image counting and leave queue publication fields null.

### Next execution
1. Secure written commercial-use image rights and seller/weaver verification, or replace the IndiaMART file with a rights-cleared photo.
2. Obtain explicit approval for the two exact Neon candidate rows before mutating them.
3. Keep the other nine V31 NO_CLEAN_MATCH items pending; no same-source retries.
4. Only after the source, Neon and review state reconcile may a new zero-history immutable discovery scope be considered.
5. Keep MP-0005 as CONCEPT_ONLY and keep production approval/publication counters at zero.


---

## 14. Parallel delivery plan and acceptance audit — 17 December 2026

### Execution baseline and change isolation

- Canonical production branch at start: `dab1eb8ed8c704e7b8c9ae028e4899ac98910f2d` on `main`.
- All new work is isolated on `gramsetu-parallel-delivery-20261217`; no change has been merged into `main`.
- Existing public marketplace remains the previously accepted static/session-only experience until the feature branch passes source and deployed-origin acceptance.
- The last New 17 media checkpoint was CRAFT-0016 candidate integrity. Read-only reconciliation now confirms Neon candidate 4508 has its invalid `source:` pseudo-object key cleared and candidate 4509 has its false Pages object pointer cleared. Source URL/title/hash are preserved; rights and product-form review remain pending. No media asset or published queue object was created.

### Workstreams running in parallel

**A. Frontend and product-image integration**
- New exact-SKU manifest: `gramsetu/marketplace/product-image-manifest-v2.json`.
- Current manifest reconciliation: 1,196 queue product IDs; 133 exact-SKU source candidates; 1 AI concept (MP-0005); 1,062 image-pending.
- Exact image source paths: 133 unique; 0 duplicate paths.
- Product cards no longer borrow category references, another SKU's photo or generic category illustrations. Missing images use a neutral 4:3 pending frame. MP-0005 remains a clearly disclosed concept outside the image element.
- E2E acceptance was rewritten to assert exact-ID mapping, honest pending states, image decode, Hindi content, 4:3 geometry, manifest integrity and offline cache behaviour.
- Current status: implementation committed on the feature branch; branch tests are pending.

**B. Neon registration backend**
- Only the isolated branch `marketplace-schema-dev` (`br-fancy-credit-bitdm3xt`) was changed.
- Applied migrations 0004–0006 after the pre-existing 0001–0003.
- Added applicant-owned registration intake, append-only reviewer event stream and `marketplace.submit_registration` RPC.
- The RPC checks authenticated caller identity, form version, application type, required consent, payload size, top-level and per-group allowlists, sensitive-field exclusions and idempotency; it writes an audit event.
- Authenticated users have no direct INSERT/UPDATE/DELETE privilege on the intake table. Anonymous callers cannot execute the RPC. RLS is enabled and forced.
- Email/password + email OTP are enabled on the dev branch only. The staging UI is guarded by `?gs_backend=staging`; the normal public URL remains demo-only.
- Migration/privilege audit passes; live sign-up/OTP and successful form submission still need a fictional test account and end-to-end validation.

**C. Fixed-size image pipeline**
- A new worker creates lossless-to-layout, 720×540 WebP review artifacts from exact-SKU source candidates without cropping away content.
- It rechecks source identity and form flags, decodes source bytes, enforces a minimum source resolution, runs multi-pass English/Hindi OCR over the full image and overlapping regions, and fails closed if credible text is detected or OCR fails.
- It does not erase, retouch or crop out brand marks/watermarks. It never publishes to Pages or Neon. Outputs and a machine-readable report are short-retention review artifacts only.
- Workflow and static regression test are committed. The workflow has not yet completed on this branch. Normalized binary count remains zero until an actual run succeeds.

### Image policy, now authoritative for consumer product cards

1. Exact product identity is mandatory: the manifest product ID, source product ID and source physical form must refer to the same catalogue SKU.
2. Visible text, logos, brands, watermarks and packaging/label text are rejected. OCR must pass; OCR infrastructure failure is a rejection, not a pass.
3. Every output binary must be exactly 720×540 pixels, WebP, on a neutral white 4:3 canvas using contain-fit. No source cropping or retouching to conceal marks.
4. No cross-SKU/category borrowing. No category references or generic illustrations on product cards.
5. If any gate fails or there is no clean source, render IMAGE PENDING, not an approximate product.
6. AI concepts are a separate state and cannot be represented as a seller/lot photograph.
7. Rights clearance and human visual approval remain independent. Existing QA metadata does not prove commercial image rights. Production-eligible, rights-cleared and published counters remain zero.

### Release gates and no-drift rules

- No merge to `main` until exact-head CI, source browser QA, deployed-origin QA, offline/service-worker, accessibility and security checks pass.
- No claim that public registration, live commerce, KYC, payment, orders, seller onboarding or producer verification is operational.
- No real personal or sensitive data in staging. Use only fictional test details. No Aadhaar, PAN, bank account/IFSC, real private address or identity-document bytes in the intake payload.
- A staging submission is not organisation verification, approval, seller activation, public profile or listing.
- Keep `production_ready=false`.
- Any future image publication requires independent product/form review, source rights and human approval.

### Immediate next sequence

1. Open the branch as a draft PR and let the exact branch workflows run.
2. Resolve every failed source or mobile/Desktop test before approval.
3. Inspect image-normalization artifact/report; update the manifest only for sources that pass exact SKU, OCR, size, visual and rights review.
4. Test Neon Auth OTP and the registration RPC with fictional data. Verify duplicate idempotency, authenticated owner visibility, reviewer scope, anonymous denial and direct-write denial.
5. Record final PR head, workflow run IDs, QA totals, Neon ledger and remaining release gates in this status, then request owner acceptance. Do not self-merge or enable production.


## 2026-12-17 image review and branch publication checkpoint

The 133 exact-SKU source references were not equivalent to 133 clean publishable images. Normalizer run `50048770391` generated 70 distinct 720×540 WebP review artifacts, rejecting 60 sources for OCR text/brand, 2 duplicate binaries and 1 low-resolution source. Visual review holds four further candidates: `KBR-01-014` (visible watermark), `KBR-01-018` (whole block rather than cubes), and `MP-0166` plus `MP-0181` (form/ingredient match uncertain). The current feature-branch allowlist is 66 SKUs.

The publisher verifies exact manifest hash, exact product/source ID, OCR-gated status, unique binary SHA-256 and 720×540 WebP format. It updates the v2 manifest to 66 exact-SKU staging previews, 1 separate AI concept and 1,129 pending products; no category/cross-SKU fallback. The 67 non-allowlisted candidates are retained as `image_candidate` metadata for future review. Images are committed to the feature branch only, with rights review still pending for all 66. Rights-cleared, production-eligible and main-published counts remain zero. The normalizer can re-read retained candidate metadata in future runs.

The browser workflow is coupled to the exact-head normalizer/publisher run and checks out the updated branch after publication. Do not merge until desktop, mobile, WebKit, accessibility and offline/service-worker tests pass, then sync with current main. Keep production readiness false.


## 2026-12-17 verified staging and next-wave checkpoint

PR #47 feature head `06a37c8e6d2449d669016fd2d7450c0f054bf503` passed 182 Chromium desktop/mobile tests and 6 WebKit tests in browser run 50059664263. Normalizer/publisher run 50059664118 also passed. Catalogue: 1,196 products; 133 exact-source candidates; 70 normalized review outputs; 63 automatic rejects/failures; four manual visual holds; 66 exact-SKU staging previews; one AI concept; 1,129 pending products.

The feature branch contains 66 unique 720×540 WebP staging previews. The four manual holds are KBR-01-014 (watermark), KBR-01-018 (whole block instead of cubes), MP-0166 (onion paste exact form uncertain), MP-0181 (ginger paste/pickle exact identity uncertain). No category/cross-SKU fallback. Rights-cleared, production-eligible and main-published remain zero.

The historical retry trigger is disabled and paused. A fresh V31 10-SKU manifest using OPENVERSE-COMMONS-V2.7 and 10/10 SKU-form rules is configured for the V7 main-only workflow. Dispatch requires exact-main preflight and Neon credentials. Continue with main-history sync, exact-head QA, Neon OTP/RPC tests, owner acceptance and rights review. Keep production disabled.


## 2026-12-17 synchronized PR #47 checkpoint

PR #47 branch `gramsetu-parallel-delivery-20261217` is synchronized with current main `1839676b3c22fd730c07df63256f8748e64b4bed`, zero commits behind and 55 ahead. Sync commit: `4b5a68367569ee059001d4fa276ac38be6dfae50`. Synced-head browser run 50062702446 passed 182 Chromium desktop/mobile tests plus 6 WebKit tests. Normalizer/publisher run 50062702453 passed.

The contact sheet has 70 normalized review outputs, including four manually held images; it is not the 66-image staging allowlist. The feature branch contains 66 exact-SKU 720×540 WebP previews, with unique paths and zero duplicate binaries. Manifest counts: 1,196 records, 66 previews, one AI concept and 1,129 pending. Normalizer: 70 outputs, 63 automatic rejects, 4 holds. Rights-cleared/production-eligible/main-published are zero.

The historical auto-retry trigger stays paused/disabled. The fresh V31 10-SKU request is configured for OPENVERSE-COMMONS-V2.7 with 10/10 SKU-form rules. Current main still needs an exact-SHA V7 Code Preflight; the last green preflight was for an older main SHA. Dispatch only after that preflight and Neon credentials pass.

Remaining gates: Neon OTP/RPC behavioral tests, device/screen-reader/Hindi owner acceptance, source rights review, exact-current-main V7 preflight, then bounded discovery. Keep production disabled and PR #47 draft.


## 2026-12-17 post-normalization execution checkpoint

Latest tested application head `c276ce059918eeab1673abce6067f5f25b2aabed`; PR #47 remains draft. Browser QA #50064612556 passed 182 Chromium desktop/mobile and 6 WebKit checks. Normalizer #50064612608 passed. The 66 current 720×540 WebP assets are exact-SKU branch previews only; rights-cleared=0, production-eligible=0, main-published=0. Four additional outputs were inspected and held (KBR-01-014, KBR-01-018, MP-0166, MP-0181). The remaining catalogue queue is 1,129 pending; do not use approximate/category/cross-SKU fallback.

### Next execution sequence (gated)

1. Keep exact PR #47 source code isolated; confirm the final branch head and rerun browser QA if marketplace source files change.
2. Run V7 code preflight on exact current main `1839676b3c22fd730c07df63256f8748e64b4bed`. The earlier green preflight on `53f8911ed79eb090e0bde502dd96006e2f5c8ad4` is not valid for this main SHA.
3. Validate Neon sync credentials. On the dev branch, complete an authorized email OTP roundtrip and fictional registration RPC tests: successful submit, idempotency replay, applicant-only visibility, reviewer-scope access, anonymous denial and direct-write denial. Current RLS/grant checks pass, but behavioral auth/RPC remains untested and table counts are zero.
4. Run deployed-origin Live Pages QA only after a permitted preview/deployment or workflow dispatch. Source browser run #50064612556 is not a deployed-origin test.
5. Complete physical Android/iOS, TalkBack/VoiceOver, focus/contrast and Hindi readability owner acceptance.
6. Obtain independent provenance/licence rights review for each of the 66 staging previews. The four visual holds remain excluded.
7. Only after exact-main V7 preflight and Neon sync credentials pass, dispatch the fresh bounded V31 10-SKU discovery manifest. Keep the historical retry trigger disabled. Continue the 1,062 no-exact-source discovery cohort and retained-candidate recovery.
8. Keep public registration, KYC, profiles, seller activation, prices, stock, checkout, payments, orders and fulfilment disabled. Do not merge PR #47 or set `production_ready=true` until all required gates pass.


## 2026-12-17 backend behavioural test checkpoint

Neon development branch `br-fancy-credit-bitdm3xt` passed a rollback-only synthetic registration test: RPC submission, idempotency replay, applicant read isolation, verifier access to intake/review events, append-only review event enforcement, direct-write denial and anonymous-read denial. All temporary test identities, role assignments, intake, event and audit rows were rolled back and independently counted as zero. This does not complete genuine Neon Auth email OTP; an authorised QA mailbox and real browser session remain required. Keep production disabled.

## Current protected Marketplace rollout

The historical active-grid metrics above describe the specialist gallery. The Marketplace storefront has 1,196 products plus one service reference outside the product count. After six additional form or provenance holds, it displays 60 exact-product photo previews and 69 separate SKU-bound AI concepts. There are 1,067 products without any image and 1,136 without an accepted exact-product photo preview. The remaining 60 photos require independent commercial-rights review. Archived source records were located for 53 of the previous 66 preview photos. No rights were cleared. The Hindi catalogue has 68 source-backed descriptions, 1,126 pending research and two under review. References document product families or craft traditions. Seller, lot, price and stock verification remain separate.

### Repeatable batches

1. Run the local planner against the exact reviewed commit. The file is an offline review queue and stays outside Git.
   ```sh
   python -B scripts/gramsetu_plan_image_coverage.py --commit HEAD --output /workspace/work/gramsetu-image-coverage-next.json
   ```
2. In parallel, prepare form rules for unresolved SKUs, look for source evidence for the form-ready cohort, obtain commercial evidence for existing exact previews, and verify Hindi descriptions against official or manufacturer sources. Each workstream can prepare separate rows while the release owner updates the manifests from one reviewed batch.
3. Prioritize initial storefront cards and real MVP stock before the wider catalogue. Keep each discovery cohort at up to ten unique SKUs, pinned to the exact current main preflight and required source credentials. Preserve the existing specialist retry pause.
4. For each new photo, record the original URL or owner-approved file, photo rights, source SKU, product form and visual-review evidence. Exclude overlays, brands and uncertain or wrong product forms. Run the existing multipass OCR and WebP normalization. No category or cross-SKU fallback.
5. When no verified reusable photograph is available, a distinct SKU-bound AI illustration may appear as a clearly identified concept in allowed protected QA. Apply reviewed batches using `python scripts/gramsetu_apply_concept_batch.py --images <normalized-WebP-directory> --reviewed-scopes <visually-approved-SKU-disclosures.json> --ocr-results <OCR-results.json>`. This refuses existing SKU images, duplicate binaries, unreadable assets, wrong dimensions and missing or nonempty OCR results. Keep concept coverage out of photo and commercial approval counts.
6. Verify the resulting protected deployment SHA, exact SKU links, Hindi sources, unbroken desktop/mobile images and offline cache checks. The same hostname revalidates its catalogue when reopened or reloaded. A new Vercel deployment has its own immutable URL and cache. Leave a working page open until a safe reload rather than forcing a refresh during checkout.
