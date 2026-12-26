# P2-007 — Product detail and provenance transparency audit

**Date:** 12 December 2026  
**Status:** SOURCE QA ACCEPTED; LIVE PAGES QA PENDING MERGE  
**Feature branch:** `gramsetu-marketplace-p2-007-provenance-v1`  
**Pull request:** [#7](https://github.com/manish91082-coder/manish91082-coder.github.io/pull/7) (draft; do not merge before acceptance)  
**Source QA run:** [48983009473](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48983009473)  
**Accepted previous milestone:** P2-006, implementation SHA `af125e3c5a778fd2d9cf69cefb4ce8675747d7c4`; follow-on main docs SHA `ddeead66d44a6aa7be2cba81b76f3ff0136bd070`.

## 1. Verified catalogue profile

Catalogue file: `catalogue-v0.5.json`, SHA `3727eba48c9814dbf82f598bb22309a42762fb79`.

| Field | Present | Missing |
|---|---:|---:|
| Unique catalogue records | 1,197 | 0 |
| source_url | 399 | 798 |
| source_name | 983 | 214 |
| evidence_note | 983 | 214 |
| source_status | 91 | 1,106 |
| proof | 1,197 | 0 |
| image_evidence | 1,197 | 0 |

Image evidence match status:
- `RECONCILIATION_REQUIRED`: 1,139
- `CC_LICENSED_PRODUCT_TYPE_PHOTO`: 32
- `AI_GENERATED_PRODUCT_CONCEPT`: 24
- `LICENSED_HERITAGE_REFERENCE_ONLY`: 2

These are metadata-presence counts only. They do not certify source validity, origin, seller identity, product SKU, image rights for a commercial use, or GI registration.

## 2. Implemented frontend changes

Files changed:
- `gramsetu/marketplace/app.js`: product detail displays separate provenance coverage and detailed catalogue metadata. Source links are created only for HTTP(S) URLs. Missing source name/status/evidence are disclosed as missing, not interpreted as a negative trust judgement. Image status, creator, license, source page and visual scope are surfaced.
- `gramsetu/marketplace/styles.css`: responsive provenance panel, mobile layout and readable Hindi typography.
- `gramsetu/marketplace/e2e/marketplace.spec.cjs`: four new scenarios covering URL present, owner-provided lead with no URL, licensed generic image treatment, and service-only record exclusion.
- `.github/workflows/gramsetu-marketplace-browser-e2e.yml`: added only the P2-007 feature branch to the branch trigger list. Uses public-repository standard `ubuntu-latest`, preinstalled Playwright Chromium, source mirror, Desktop + Mobile projects and artifact upload. No secrets, paid service or database.

## 3. Safety and truthfulness semantics

- A source URL is not proof that the cited source supports every product attribute.
- An owner-provided lead remains labelled as owner-provided; missing URL does not delete the lead.
- A licensed generic product-type photograph is not a seller photo, exact SKU image or origin proof.
- AI concept imagery is visibly labelled as AI-generated product-family concept.
- `source_status` absent means “not recorded”; it does not mean “unreliable” or “non-governmental”.
- GI fields are presented as catalogue metadata only; independent official verification is required.
- Service-only record MP-0030 remains excluded from product listing and product detail.
- No source data or locality values were rewritten in this milestone.

## 4. QA gate

Source acceptance run [48989515366](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48989515366) tested exact implementation SHA `1c1d724c50e27ced261848632cdd963bcd04a3a4`: SUCCESS. The suite contains 33 scenarios and passed on both Desktop and Mobile Chromium (66/66 project executions). Artifact [16623710516](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48989515366/artifacts/16623710516) was downloaded. Desktop Axe: 15 routes / 0 violations. Mobile Axe: 15 routes / 0 violations. The three product detail routes MP-0001, LOCAL-0098 and KBR-01-001 are in the Axe set.

The previous 64/66 failure was a Not Found test selector defect; the subsequent 48988295096 run then exposed the real contrast issue. Product SKU/locality text was changed to high-contrast charcoal and at least 13px, with computed-style assertions in the browser test. The latest Axe evidence reports zero violations across all 15 routes per viewport.

P2-007 source QA is accepted. Live Pages QA remains pending until PR #7 is merged and a successful Pages deployment plus direct live-browser run for the exact merged SHA are inspected.

Do not mark accepted until:
1. Run `48983009473` reaches SUCCESS on the exact head.
2. Browser results show 33 scenarios on each Desktop and Mobile project (66 project executions).
3. Desktop and Mobile Axe JSON each show zero critical/serious violations; inspect moderate/minor findings and document rationale.
4. Review actual product-detail page rendering on narrow and desktop viewports.
5. Run equivalent direct live GitHub Pages QA on a published exact SHA after merge and inspect its artifact.
6. Review PR #7 diff and keep the PR draft until every gate is green.

## 5. Production boundary — unchanged

`production_ready=false`. Registration remains `DRAFT_PREVIEW_ONLY`. No API POST, localStorage write, DB write, authentication, seller activation, approval, live inventory/price, checkout, payment, order, delivery or franchise contract was enabled. Rights-cleared images = 0; seller-photo verified = 0; production-eligible = 0.

No TinyFish, paid runner, metered service, external API, Neon/database, V7 image workflow, manifest or legacy `gramsetu/index.html` changes are in scope.

## 6. Next work after P2-007 acceptance

P2-008 should improve producer/seller onboarding conversion UX without enabling live submission:
- clear role selection and explain who should apply;
- map product detail CTAs to producer vs seller journeys with preserved product context, without persisting personal data;
- show five-step application expectations, evidence checklist and consent boundary before starting;
- avoid income promises, guaranteed buyer/seller claims or assumed territorial exclusivity;
- measure UX only through local browser tests; no analytics or personal data collection.

After frontend milestones, backend intake remains a separate security architecture project: authenticated intake API, auth-derived identity, server-side JSON Schema validation, idempotency, strict RLS, reviewer events/RPCs, private evidence storage, retention/deletion and auditability. Do not apply migration 0004 in frontend work.


## 7. First exact-head QA outcome and correction

Run [48983148149](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48983148149) tested SHA `26ba72777d1ec69bd1cd8db0e766dd2d91357880` and failed 64/66 Desktop/Mobile project executions (32 passed / 1 failed in each project).

The sole scenario was the service-only MP-0030 direct detail-route test. The application correctly renders the Not Found page heading `यह रास्ता अभी उपलब्ध नहीं है`; the test incorrectly expected an `.empty-state` element that the Not Found renderer does not use. The failed snapshots show no product detail and no provenance panel. This is a test assertion defect, not an application regression. Correct the assertion to expect no `.provenance-panel` and the Not Found heading.

Artifact `16620119641` was downloaded and inspected. Existing Desktop and Mobile Axe JSON each cover 12 routes with zero violations. These reports did not include P2-007 product detail pages. Add MP-0001 (source URL), LOCAL-0098 (owner lead, no URL) and KBR-01-001 (generic licensed image) to the Axe route list before rerunning.

**Release decision:** P2-007 is NOT accepted. PR #7 remains draft. Required next evidence: exact docs-inclusive head, 33/33 Desktop and 33/33 Mobile scenarios (66/66), 15-route Desktop and Mobile Axe reports, zero critical/serious violations and reviewed remainder. Then PR review, merge, exact-SHA Pages deployment and direct live Pages QA.

## Catalogue text and stored-media inventory

Use `catalogue-v0.5.json` for the current product name, description, evidence and description status. Legacy staging discovery overlays operational state by exact ID. `product-image-manifest-v2.json` supplies exact-ID storefront image provenance. `product-media-manifest-v1.json` records the original stored-media inventory and selected later metadata refreshes. Its description counts apply to that inventory. Current catalogue counts come from the canonical product rows.

The 1,197 source references include the Narmadapuram service reference `MP-0030`. Its separate service page remains available. Product and image coverage use the 1,196 tangible product IDs.
