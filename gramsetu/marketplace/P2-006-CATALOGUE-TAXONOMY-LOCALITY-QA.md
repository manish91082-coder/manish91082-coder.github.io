# P2-006 — Catalogue taxonomy and locality semantics audit

**Date:** 12 December 2026  
**Workspace:** `gramsetu/marketplace/` only  
**Status:** Implementation committed; exact-head QA pending.

## Verified catalogue baseline

- `catalogue-v0.5.json`: 1,197 unique records, 16 category groups, 55 district-directory entries.
- Raw `district` field contains 119 distinct values. 297 records have a value that matches the canonical district directory when the five Narsinghpur rows are included.
- 775 records use the generic `MP rural clusters` value. Other records use regional, multi-locality, locality-pending, maker-bundle or other area references. They must not be silently assigned to one district.
- The five source rows tagged `Narsinghpur` were previously excluded from the misspelled directory value `Narsingpur`. The Government of Madhya Pradesh District Portal spells the district “Narsinghpur”.
- The 55-district list includes Maihar, Mauganj and Pandhurna. Their ODOP note is only about the referenced ODOP source table; it does not mean the marketplace has no products, producers or potential sellers.
- Direct `source_url` is present on 399/1,197 records. Legacy Kuber Raj, user-supplied and opportunity records have source names/evidence notes but no direct URL; UI must not invent a clickable source link.

## Taxonomy and locality display contract

| Raw district/locality field | UI scope label | District count/filter |
|---|---|---|
| Exact 55-directory district name | जिला निर्देशिका से exact match | Included only for that exact district |
| “MP rural clusters” / named cluster | क्लस्टर/समूह संदर्भ | Not assigned to any district |
| “Nimar region” / “Malwa region” | क्षेत्रीय संदर्भ | Not assigned to any one district |
| Multiple localities or districts | बहु-स्थान संदर्भ | Not split or assigned automatically |
| “to confirm” locality text | स्थान की पुष्टि बाकी | Not assigned automatically |
| “multi-maker bundle” | बहु-निर्माता संदर्भ | Not assigned automatically |
| Other locality text | स्थानीयता संदर्भ | Not assigned automatically |

## P2-006 changes

1. Corrected directory spelling `Narsingpur` to `Narsinghpur` without changing the 55-item directory or any source product record.
2. Added a source-preserving locality classifier derived from the raw `district` value and canonical directory names.
3. Product cards and detail pages display the raw location value plus an explicit scope label.
4. Detail pages show the source record name and evidence note where provided; a direct-source link still appears only if `source_url` is non-empty.
5. District directory, district pages, browse and global search disclose exact-name district count/filter semantics. Regional/cluster/multi-location/pending references are not auto-assigned; zero rows is not proof of no local enterprise or product.
6. Added regression tests for the Narsinghpur exact-match count and all six locality scope classes.

## Integrity guardrails

- No rewriting of raw product district values, no guessed tehsil-to-district crosswalk, no inferred origin, GI status, seller or production location.
- No merging of multi-locality strings into individual districts.
- No seller, stock, price, verification, checkout or order behavior introduced.
- No modifications to legacy `gramsetu/index.html`, image V7 pipelines/workflows/manifests, Neon or migration 0004.
- Keep `production_ready=false`.

## Acceptance

- Standard source desktop/mobile browser suite must pass on exact head.
- GitHub Pages deployment must succeed for that SHA.
- Direct live Pages Desktop/Mobile suite must pass on that same SHA.
- Inspect source and live Desktop/Mobile Axe JSON reports.
