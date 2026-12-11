# GramSetu Live Reconciliation Blocker Register

Audit date: 2026-12-11
Canonical branch: main
Repository: manish91082-coder/manish91082-coder.github.io
Neon project: gramsetu-media-catalog (`wild-glitter-21378769`), main branch `br-dry-firefly-bipkh5qy`.

## Current trusted GitHub baseline
- Status timestamp: `2026-12-11T04:53:22.948Z`
- Last completed V7 wave: `48708943255`
- Active candidate grid: 681 visible unique SKUs / 587 GitHub-hosted WebP previews / 94 external-only / 0 production-approved.
- Historical output counters `new_webp_files=1162` and `new_html_embedded=785` are not live unique-card or production-approved counts.

## Live Neon database facts
- `gramsetu_image_candidates`: 2,811 rows / 790 unique product IDs.
- WEBP_READY: 840 rows / 568 unique SKUs.
- HTML_EMBEDDED: 134 rows / 81 unique SKUs.
- REJECTED: 790 rows, mixed with other states across SKU IDs.
- `gramsetu_media_assets`: 100 rows / 87 unique SKUs; 87 `html_embedded=true` rows / 81 unique SKUs; rights PASS = 0.
- Neon `gramsetu_public_dashboard_snapshot` current row last updated `2026-12-11T04:03:38.089Z`, about 50 minutes older than GitHub status. Its payload says 671 visible / 577 hosted / 94 external and still references deployment commit `434f1eea2a8a036f099483f7b2f77695ea445a66`.

## Current audit update — 11 Dec 2026, 08:44 UTC
- Latest green code preflight: 48735341836 SUCCESS, main SHA 1955599262ac6455e6e496281e6c157e645c4d20.
- Latest Pages deployment: 48735338843 SUCCESS on the same SHA.
- GitHub active grid: 681 visible / 587 hosted / 94 external-only; 413 remaining; 0 production eligible.
- Neon snapshot reconciliation object patched at 2026-12-11T08:43:55.345Z to 681 / 587 / 94 and 413 remaining. This is not a full snapshot rebuild; candidate selection and browser refresh remain open.
- Neon candidate table: 2,811 rows / 790 SKUs. Media table: 100 rows / 87 SKUs, 81 distinct HTML-embedded; rights PASS 0. Batch 48708943255: 50 expected / 21 candidates / 21 binaries / 0 approved / 21 candidate-gallery entries.
- V2.4 fail-closed worker and executable regression test are in green preflight, but only 18 SKU-specific rules exist. No V2.4 image canary has run. Broad discovery remains blocked until next 20-SKU scope has complete rules.

## Blockers and remediation
### B1 [PARTIALLY RESOLVED] Neon dashboard snapshot lags GitHub
The current reconciliation object was patched to GitHub's 681 visible / 587 hosted / 94 external / 413 remaining at 2026-12-11T08:43:55.345Z. Full snapshot payload and shared Git SHA/run ID watermark are not yet refreshed. Verify browser-side fetch before closing.

### B2 [OPEN] Candidate canonicalization can select the wrong SKU image
HTML merges GitHub `visual_candidates` with Neon `visual_candidates`, deduplicating on `product_id` using a coarse score. This can let stale or semantically weak sources win. Canonical selection must first exclude REJECTED / brand REJECT / form REJECT, then prefer exact product-form PASS and brand PASS, then a verified GitHub-hosted WebP path, then newest timestamp. Do not allow REMOTE_CANDIDATE/PENDING to displace a valid hosted alternative.

### B3 [RESOLVED] Preflight stale assertions and test harness
Obsolete legacy assertions and duplicate test blocks were corrected. Latest run 48735341836 completed SUCCESS, including OCR runtime, Python compilation, source-QA/approval gate checks and V2.4 regression runner.

### B4 [OPEN] Neon candidate ledger is historical/multi-attempt, not active catalogue
2,811 rows / 790 IDs include multiple states with one SKU represented in several source attempts. Preserve audit records; create a deterministic per-SKU selected-candidate view rather than treating all rows as active cards.

### B5 [OPEN] HTML first-paint fallback counters remain hard-coded
Several HTML counters have static literal defaults and are later partially replaced by JS. A failed/slow Neon script yields visibly different stats from the live snapshot. All counts must derive from one canonical payload; show source timestamp and stale/fallback state explicitly.

### B6 [OPEN] Media-assets ledger lags candidate discovery and has no rights-cleared asset
Media ledger last update `2026-12-07T07:33:03Z`; latest candidate ledger rows `2026-12-11T04:03:38Z`. Rights PASS=0. Candidate WebP entries are review-only and must not be silently converted into media approvals.

### B7 [REPAIRED; RULE-COVERAGE GATE OPEN] V2.3 product-form gate previously failed open
Worker now consumes V24-PRODUCT-FORM-RULES.json and fails closed for unknown/missing rules. Executable regression script is included in green preflight; 18 SKU rules exist and all 10 known wrong-form cases are tested as rejects. Remaining 11 cases stay review-required. Only 18 IDs are mapped, so broad waves remain blocked until the next selected 20-SKU scope has explicit SKU-specific rules and passes a fresh V2.4 canary.

### B8 [OPEN] Batch embedded counter is semantically ambiguous
Batch `GRAMSETU-V7-RUN-48708943255` has `embedded_assets=21`, but those are candidate-gallery entries rather than rights-cleared production embeds. Separate gallery-published, HTML-preview-embedded, media-ledger-embedded and production-bucket-approved counts.

## Execution gate
STOP expansion beyond the next controlled V2.4 precision canary until B1-B8 are closed or explicitly reclassified. Preserve historical retries and rejected candidates. Rights clearance and human approval remain a separate mandatory production gate.

## Follow-up 2026-12-11 (latest audit)
- Green fail-closed validation: V2.4 worker commit `b9b8c41a19aacf921f04f4f6c58e382d09fb3bbe`, preflight run `48733529293` SUCCESS. The worker compilation and policy checks passed with unknown product-form SKUs defaulting to REJECT.
- Follow-up preflight assertion initially failed because its own function-boundary locator used an escaped newline literal. Corrected workflow commit `105f6e07a80e587905c5825dd1d5a715adf2fadb`; run `48733717953` is in progress at latest check.
- Stale-generation selector fix: commit `6e30d430c779ef182f2f26e020b74129866c9e72`. It no longer merges old Neon candidates into newer GitHub `status.json`. It filters rejected candidates and uses deterministic QA/hosted-image ranking inside the selected generation.
- HTML fallback counters were refreshed in commit `2f5ad6d581fc25d6692bece15ca6bdce594bdd7e`; Pages deploy `48733259736` SUCCESS. Current counters are 1,203 master SKUs, 1,110 queue, 200 selected, 7 staged, 681 visible, 587 hosted, 94 external-only; production approved 0.
- GitHub status still says updated_at `2026-12-11T04:53:22.948Z`; Neon snapshot current row remains `2026-12-11T04:03:38.089Z`. Neon was not written during this audit, so B1 remains OPEN.
- Full source-title audit found 21 new gallery candidates with clear semantic mismatches; at least 10 clear mismatches were identified in status. All V2.3 candidates remain non-production and require product-form/visual review.

## V2.4 regression artifacts (11 Dec 2026)
- Added `gramsetu/parallel-image-factory-v3/V24-PRODUCT-FORM-RULES.json` (commit `9bd04660a542a78b9f0e4f9bedada4140ea6dbfc`): SKU-specific positive/forbidden source-form aliases for 18 affected SKUs; these are evidence gates, not production approvals.
- Added `gramsetu/parallel-image-factory-v3/V24-REGRESSION-CASES.json` (commit `8b11a318bcbaabd97a53d594db9a567f3cd06603`): all 21 V2.3 gallery cases preserved; 10 are explicit known-wrong source-title rejection cases and the rest remain review-required. No candidate is auto-promoted.
- Worker `passes_product_form_gate()` now fails closed for unsupported SKUs, but currently the worker does not yet load/consume the new JSON rule file. That integration and automated unit test execution are still required before a V2.4 image wave.
- Current preflight run `48733914285` was queued/in progress at the previous poll; prior failures were preflight assertion/test plumbing, not proof that the worker code itself was invalid. Verify final outcome.

## V2.4 rule integration status
- Explicit `SKU-FORM-GATES-v7` allowlist is now consumed directly by worker `passes_product_form_gate()`; worker commit `b630024f51260a360eaffaefba8ce5bc480d7a1c`.
- Rule file currently has 18 SKU-specific rules; V2.3 regression file contains all 21 published candidates. 18/21 are mapped to an explicit rule; unmapped items remain fail-closed and review-required.
- The new gate checks rule-file presence/version, exact product_id mapping, forbidden title/path aliases and positive SKU-form aliases. Missing/corrupt rule file or unknown SKU returns False.
- Preflight run `48734110135` was started for worker/rule integration; final result must be inspected before any V2.4 dispatch.
- The regression JSON is preserved as review data; it is not yet executable unit tests. A dedicated runner/assertions and false-positive rule review are still required.

## Counts caveat
- Canonical GitHub `status.json` timestamp remains `2026-12-11T04:53:22.948Z`. Current unique active grid = 681 visible / 587 hosted / 94 external-only; production approval = 0. Do not derive progress from 1,583 total image paths or 746 unique filenames because they include old attempts.

## 11 Dec 2026 follow-up — latest verified state
- Code preflight 48735341836: SUCCESS.
- Pages deployment 48735338843: SUCCESS, same main SHA 1955599262ac6455e6e496281e6c157e645c4d20.
- GitHub active candidate baseline: 681 visible / 587 hosted / 94 external-only / 413 remaining / 0 production eligible.
- Neon current snapshot reconciliation object updated to same counts at 2026-12-11T08:43:55.345Z. Full payload watermark, per-SKU candidate selection and live browser refresh remain open.
- Latest actual image-producing run remains 48708943255; there is no V2.4 image-producing run yet.
- Rule coverage is 18 SKUs only. Prepare rules for the next eligible 20 IDs before dispatch. Do not fire the existing V2.3 trigger.
- Canonical execution instructions: gramsetu/NEXT-EXECUTION-1000-IMAGE-PLAN.md.


## Superseding live audit - V2.4/V2.5 checkpoint, 11 December 2026

This section supersedes the older counts and state statements above where they conflict. The older observations remain historical evidence.

### Current reconciled baseline

- Latest published gallery/status main SHA at the time of audit: `72fc58b327a72c4c94c92190a7e5a35772d5ccbc`.
- Active grid: 678 visible / 586 GitHub-hosted WebP / 92 external-only / 414 remaining to 1,000.
- Neon current snapshot: 678 / 586 / 92 / 414; snapshot updated `2026-12-11T10:01:03.592Z`, GitHub status payload timestamp `2026-12-11T10:01:07.141386Z`.
- Neon candidate ledger: 2,825 rows / 796 unique SKUs; WEBP_READY 847 rows / 575 unique; HTML_EMBEDDED 134 rows / 81 unique.
- GitHub repo archive: 1,557 WebP paths / 752 unique filename IDs / 805 duplicate-or-retry paths. These are not active-grid counts.
- Media-assets ledger: 100 rows / 87 unique SKUs, 81 unique HTML-embedded SKUs, rights PASS 0; latest update `2026-12-07T07:33:03.939Z`. The table remains stale and must not be conflated with the refreshed candidate ledger.
- Production eligible, human-approved and rights-cleared remain 0.

### V2.4 canary and aggregate failure

- Executed V2.4 strategy manifest: `MANIFEST-STRATEGY-V2-CANARY-20261211T093541Z.json`, with explicit `OPENVERSE-COMMONS-V2.4` strategy field per SKU.
- Run `48755561616`: prepare and V2.4 regression gate SUCCESS; all 20/20 discovery shards SUCCESS; 1 review-only WebP, 19 no-clean-match/pending, 0 source-QA rejects.
- Aggregate job FAILED specifically at `Rebase before merging run status`; subsequent status merge, final Neon sync and gallery publication steps were skipped. Preserve this failed outcome. The Neon candidate ledger has one run-scoped WEBP_READY row for that run from shard-level sync.
- Do not replay the one-canary V2.4 attempt.

### V2.5 publication

- Run `48759269059`: 20/20 shards SUCCESS; 4 review-only WebP candidates; 16 no-clean-match/pending; 0 source-QA rejects; 0 production-eligible.
- Aggregate and final Neon sync SUCCESS. Pages deployment `48759610050` SUCCESS for commit `72fc58b327a72c4c94c92190a7e5a35772d5ccbc`.
- Four run-scoped candidates: `KBR-01-007`, `KBR-01-014`, `LOCAL-0032`, `MP-0156`. All four remain visual_brand_status=PENDING, product_form_status=PENDING, rights_status=UNKNOWN.
- Source review concerns: BigBasket title identifies Heritage brand and no licence; KBR-01-014 is a food-blog source with no licence; LOCAL-0032 is generic Commons banana chips, with no evidence of Burhanpur provenance; MP-0156 is a samosa-with-chutney scene rather than an isolated sauce/chutney product. Treat all four as candidate previews only.
- Batch `embedded_assets=4` is gallery/candidate bookkeeping, not a count of rights-cleared production embeds.

### Blocker state changes

- B1 [RESOLVED FOR CURRENT SNAPSHOT] GitHub active-grid counts and Neon current snapshot agree at 678/586/92/414 with a 3.55-second timestamp difference. Keep checking exact run/SHA watermark on future waves.
- B2 [OPEN] Candidate selection still needs source/pixel review. The four V2.5 candidate source records above are not enough to establish exact product-only suitability.
- B3 [RESOLVED HISTORICALLY; EXACT-HEAD GATE OPEN] The V2.4 regression runner passes in the canary prepare job. However, at audit time the newest main SHA `72fc58b327a72c4c94c92190a7e5a35772d5ccbc` had no exact-SHA V7 Code Preflight. Latest preflight `48759111221` was SUCCESS on older SHA `e7e7fe5bd91a94d86ecdf13694f9c30ca274400b`. Require exact-head preflight after the final documentation/status commits.
- B4 [OPEN] Candidate ledger remains a historical multi-attempt table: 2,825 rows / 796 unique SKUs. Active selection must continue to exclude hidden/rejected/history records.
- B5 [OPEN] HTML first-paint fallback counters need a single canonical payload and an explicit stale/fallback state.
- B6 [OPEN] Media-assets ledger remains at 100 rows / 87 unique SKUs with latest update 7 Dec and rights PASS 0. Candidate discovery has moved ahead of this ledger.
- B7 [RESOLVED FOR CURRENT CANARY COHORT] Current V2.4 rule file has 41 unique SKU rules; V2.4 cohort coverage is 20/20; 21 regressions include 10 REJECT and 11 REVIEW_REQUIRED; worker test passed in run 48755561616. This does not mean the whole 1,110-SKU queue is mapped.
- B8 [OPEN; SEMANTICS RECLASSIFIED] The V2.5 batch's four gallery candidates are review-only previews. Its `embedded_assets=4` value is not production/media-ledger approval.
- B9 [OPEN] V2.4 aggregate rebase failure at run 48755561616 remains a known historical coordination defect. V2.5 later aggregated and published successfully, but do not rewrite the V2.4 job outcome; inspect future rebase steps and stop on a repeat conflict.

### Execution gate

Do not start a 50-SKU wave until:
1. exact-main V7 Code Preflight is green;
2. the four preview sources pass pixel, exact-form, brand and provenance review or are removed from active selection;
3. candidate ledger, media-assets ledger, HTML, GitHub status, Neon snapshot and Pages are reconciled;
4. a new immutable 50-SKU cohort has 100% explicit SKU-form rule coverage, no duplicate/exhausted strategy attempt and exact rejected-URL exclusions.

Do not dispatch the stale V2.3 scale-50 trigger. Preserve rights, human-approval and product-only gates. No automatic production promotion.


## Superseding audit - manual pixel/source QA, 11 December 2026

This section supersedes prior active-grid counts. Earlier canary totals remain immutable historical execution evidence.

- V2.5 run 48759269059 originally published four preview WebPs. Pixel/source QA rejects KBR-01-007 (Heritage branded tub) and MP-0156 (samosa/chutney serving scene). KBR-01-014 is retained as a preview hold; LOCAL-0032 is retained as an unbranded banana-chip product-type reference with CC BY-SA 4.0 metadata and unverified Burhanpur provenance.
- Neon candidate table now marks both rejected SKUs REJECTED, while preserving older attempts. Two media-assets preview records were added; neither is HTML embedded or production approved.
- Active grid after manual exclusions: 676 visible / 584 GitHub-hosted WebP / 92 external-only / 416 remaining.
- Candidate ledger: 2,825 rows / 796 SKUs; WEBP_READY 845 rows / 573 unique; REMOTE_CANDIDATE 1,019 rows / 631 unique; REJECTED 795 rows / 383 unique; hosted union 595 unique.
- Media-assets ledger: 102 rows / 89 unique; 87 HTML-embedded rows / 81 unique; SHA verified 68 rows / 55 SKUs; rights PASS 0.
- B2 [PARTIALLY RESOLVED] Four newest V2.5 candidate binaries have pixel/source review. Two rejected candidates are excluded; two remain review-only pending product-only/provenance/licence conditions.
- B6 [UPDATED, STILL OPEN] Media-assets ledger advanced to 102 rows / 89 unique. Rights PASS remains 0; the two new records are preview-only.
- B8 [RECLASSIFIED] V2.5 `embedded_assets=4` is the immutable original candidate-gallery publication count. Manual QA outcome is 2 rejected, 2 preview-only retained, zero production approvals.
- Stale `AUTO-RETRY-TRIGGER.json` is now `pause_dispatch=true` and `enabled=false`. Do not dispatch it or treat its V2.3-labelled description as an active instruction.

Next execution gate: exact-main V7 preflight after the audit/docs updates; then a new immutable 50-SKU scope with 100% explicit SKU-form rule coverage, fresh eligible attempts, exact rejected-source exclusions and fully reconciled GitHub/HTML/Neon/Pages counts. No automatic production promotion.


## V2.6 fresh 50-SKU scope prepared — execution not yet dispatched

- B1 [RESOLVED FOR CURRENT AUDIT] GitHub status and Neon current snapshot agree at 676 visible / 584 hosted / 92 external-only / 416 remaining. Neon snapshot row was updated to `2026-12-11T11:59:31.511941Z`; preserve candidate and media-assets ledgers separately.
- B2 [OPEN] New preview sources still require source/pixel/product-form/brand and rights review before any production approval.
- B6 [OPEN] Media-assets ledger currently has 102 rows / 89 SKUs / 81 HTML-embedded unique / rights PASS 0. This is current after manual audit; candidate ledger is 2,825 rows / 796 SKUs and is not the approval ledger.
- B7 [RESOLVED FOR NEXT COHORT] Rules now contain 91 unique SKU-specific fail-closed gates. Frozen V2.6 cohort has 50/50 rule coverage and the regression runner checks it.
- B9 [RESOLVED AT WORKFLOW GUARD LEVEL] V7 image workflow now requires a green Code Preflight for its exact checked-out main SHA before it can start prepare/discovery. Historical V2.4 aggregate rebase failure remains preserved.
- B10 [PREPARED / NOT DISPATCHED] New 50-SKU manifest is frozen as V2.6. It includes 144 rejected source page/image URLs, 75 rejected titles and 98 eligible remote preseed hints. The V2.6 manifest is not yet in EXECUTE-V7; no V2.6 workflow run has started.
- The 50 selected IDs all remain PENDING_DISCOVERY with zero selected review assets in Neon. Category mix: biogas 26, crafts 10, gobar 7, textiles 5, spices 2.
- The legacy auto-retry trigger remains disabled and must not be reused.
- Next gate: exact-main preflight after the preparation commits. Then update EXECUTE-V7 to the immutable V2.6 manifest. The resulting V7 workflow independently waits for exact-main preflight before running. Do not bypass the gate or auto-scale.
