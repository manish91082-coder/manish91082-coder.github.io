# P2-005 — Product discovery correctness and navigation audit

**Date:** 12 December 2026  
**Workspace:** `gramsetu/marketplace/` only  
**Purpose:** make product-reference discovery complete, filterable and honest without enabling commerce.

## Evidence baseline

- Catalogue source: `catalogue-v0.5.json`, 1,197 records, 1,196 product-related references plus one explicitly service-only record.
- Service-only record: `MP-0030`, Narmadapuram local nature/rural experience; `kind=service`, `category_group=services`; it is not a tangible product SKU.
- Previous storefront result helper showed a maximum of 48 cards but did not provide next/previous navigation. Browse, global search and district pages could silently hide matching records after the first 48.
- Global search used the raw 1,197-record array and could classify the service-only record as a village-origin product via the fallback division mapping.
- District directory counts also included the service-only record.

## P2-005 implementation

1. Introduced one canonical product-reference selector excluding both `category_group=services` and `kind=service`. Division counts, global search, district listings and product details now use the product-only collection. The source record itself is preserved.
2. Added accessible previous/next pagination to browse, global search and district results. The 48-card page size is retained; exact result ranges and total counts are displayed.
3. Pagination preserves active category, division, search-term and district filters.
4. Global search now exposes division and district filters; filter submission resets pagination to page 1.
5. Browse search now preserves existing category/district filters while updating the query.
6. District changes reset the browse page number so a narrower filter cannot leave the customer on a stale out-of-range page.
7. Added automated regression tests for 100-record local-food pagination, search division/district filters and service-only record exclusion.

## Non-goals and guardrails

- No prices, stock, seller names, ratings, origin approvals, delivery promises or checkout actions are fabricated.
- No API, database, localStorage, authentication, identity or payment behavior is introduced.
- Legacy image dashboard `gramsetu/index.html`, V7 image workflows/manifests, Neon and proposed migration 0004 are untouched.
- Existing preview-image and rights warnings remain unchanged.

## Acceptance gates

- Exact-head standard Chromium desktop/mobile suite must pass.
- Dedicated live GitHub Pages workflow must test the same deployed SHA.
- Inspect both desktop/mobile Axe JSON reports and the live run artifact.
- Keep `production_ready=false`.


## P2-005 Playwright locator correction — 12 December 2026

- First direct live run on source SHA `fe08586e87590d3d81846df7ac30ccd36d12d03e` completed the real Pages deployment verification and public asset smoke-check, then reported **52 passed / 2 failed**. Both failures were the same strict-mode ambiguity in the new global search filter test: non-exact accessible-name matching for `खोजें` also matched the header voice-search button labelled `बोलकर खोजें`. This was a test locator defect, not a storefront click or filter implementation error.
- Corrected the selector to `getByRole("button", { name: "खोजें", exact: true })`; no app runtime or user-facing behavior change. The same selector is now unique across Desktop and Mobile.
- The next exact-head source QA and direct live Pages QA are mandatory; do not carry forward the 52/54 attempt as acceptance.


## P2-005 locator scope refinement — 12 December 2026

- Exact-head source run [48976995470](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48976995470) on SHA `f6287f90a00de8027c474f2555d8c87b245efcc2` completed **53 passed / 1 failed**. The mobile project passed the new global search flow. Desktop alone failed because the header global-search icon button has `aria-label="खोजें"`, which is also an exact accessible-name match; therefore `exact: true` still found both the header icon and the form submit button.
- Refined the test to scope the submit locator to `#search-page-form` before looking for its accessible button name. This isolates the form submit while leaving the global header search action unchanged.
- The P2-005 source QA and direct live Pages suite on the corrected next SHA are still mandatory; 53/54 is not accepted as a green release result.


## P2-005 final acceptance evidence — 12 December 2026

**Accepted implementation SHA:** `5abc6c5f6e0a175f63f98263936300e5fab45efc`.

| Gate | Evidence | Result |
|---|---|---|
| Source QA | [48977357603](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48977357603) · artifact 16617758948 | 54/54 PASS |
| Pages deployment | [48977356063](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48977356063) | SUCCESS |
| Live Pages QA | [48977357567](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48977357567) · artifact 16617794502 | 54/54 PASS |
| Axe Desktop | Source + live JSON, 12 routes each | 0 violations |
| Axe Mobile | Source + live JSON, 12 routes each | 0 violations |
| Exact published SHA gate | Live QA job step | PASS |
| Public static asset smoke check | Live QA job step | PASS |

### Final defect closure
- Pagination is active for all product browse, global search and district results, with previous/next controls and visible result ranges.
- Global search now filters by division and district; pagination and browse search retain current filter state.
- Service-only source record `MP-0030` remains in the catalogue reference dataset but does not appear as a tangible product, a product-detail record or district product count.
- The final form submit test locator is scoped to `#search-page-form`; the previous failed attempts were test-only accessible-name ambiguity and are superseded by the accepted 54/54 runs above.

**Release boundary:** preview-only; no live seller or consumer transactions. `production_ready=false`.

**Next:** P2-006 catalogue taxonomy/locality semantics audit; preserve provenance and do not manufacture geographic or origin mappings.
