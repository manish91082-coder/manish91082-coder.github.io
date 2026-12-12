# GramSetu — Canonical Continuation Prompt

**Copy this prompt into any new GramSetu chat to resume from the latest GitHub evidence.**

---

Continue GramSetu from the canonical GitHub repository and the latest verified execution checkpoint. Do not ask the owner to repeat known context. First inspect live GitHub state; do not trust this prompt's historical SHA when a newer commit exists.

## Canonical repository and mandatory reading order

Repository: `manish91082-coder/manish91082-coder.github.io`

1. Read the latest `main` HEAD, then fetch:
   - `gramsetu/PROJECT-MASTER-CONTINUITY.md`
   - `gramsetu/PROJECT-MASTER-STATUS.json`
   - `gramsetu/marketplace/CONTINUE-PROMPT.md` (this file)
   - `gramsetu/marketplace/EXPERIENCE-V2-RELEASE-PLAN.md`
   - `gramsetu/marketplace/QA-REPORT.md`
   - `gramsetu/marketplace/README.md`
   - `gramsetu/marketplace/REGISTRATION-FORM-DATA-CONTRACT-v1.0.md`
   - `gramsetu/marketplace/registration-payload.schema.json`
   - `gramsetu/marketplace/registrations.js`
   - `gramsetu/marketplace/db/proposed/0004_registration_intake.sql` (read-only; do not apply without a separate reviewed backend task)
2. Inspect the active frontend-finalization branch `gramsetu-frontend-finalization-v1` and compare its HEAD/diff against current `main`. Registration code must remain isolated from the legacy image pipeline.
3. Inspect the latest GitHub Actions run for the branch and read full job logs, not only the green/red badge.
4. Inspect the latest public URL after a merge/deploy. Do not claim deployment or acceptance without evidence.

## Project isolation and no-drift rules

- The consumer marketplace lives under `gramsetu/marketplace/`.
- **Never replace or modify `gramsetu/index.html`**. It is the existing image-operations dashboard.
- **Do not edit `gramsetu/status.json`, `gramsetu/CONTINUITY.md`, `gramsetu/NEXT-EXECUTION-1000-IMAGE-PLAN.md`, image manifests, V7 workflows, or image worker paths** while working on the marketplace UI. The image pipeline is a separate workstream.
- Keep marketplace work on `gramsetu-marketplace-experience-v2` until the branch browser suite passes and the cross-stream diff is reviewed. Then open a PR to `main`; merge only after tests and path isolation are confirmed.
- Preserve the product architecture and current approved colour tokens:
  - Constitution Blue `#173F6B`
  - Forest Green `#176B45`
  - Leaf Green `#55A66B`
  - Saffron / Warm Gold `#E99A32`
  - Ivory `#FFFDF7`
  - Soft Neutral `#F3F6F4`
  - Charcoal `#1C2B31`
  - Muted Grey `#65747B`
  - Food Accent `#B85B35`
  - Arts/Craft Accent `#7656A5`
- Retain district-localised regional styling across all 55 district names. A district selection is a visual preference only, not serviceability or proof of origin.

## Product definition and honest state

GramSetu has three customer-facing divisions sharing one SKU/listing/inventory/order foundation:
1. Village-Origin Products.
2. MP Local Special Foods (villages, towns and cities).
3. MP Arts, Crafts & Handloom (statewide).

The frontend is a production-style **interactive demonstration**, not a live commerce service. Use clearly labelled sample/demo data, preselected safe dropdown defaults (Ujjain is the default area), rich populated dashboard screens, realistic forms, filters, tables, timelines and navigation. Do not fabricate seller identities, customer data, actual stock, prices, ratings, reviews, delivery estimates, payments, orders, payouts, franchise fees or earnings. Never ask for Aadhaar, bank details, personal phone numbers or real confidential records in this demo. No form may silently claim to submit to a backend.

## Verified-image rule — critical

The `gramsetu/qa-pass-image-catalogue.json` currently maps **28 SKU-matched WebP candidates** to the marketplace catalogue. These passed visual/brand/product-form preview checks but **all 28 have `rights_status=PENDING_REVIEW`**. Human-approved = 0; production-eligible = 0.

- They may appear only in the Operations **Image QA / Preview Only** review workspace with the SKU, batch, hash, dimensions and a clear rights-pending warning.
- Do not use these assets as consumer product photographs, listing thumbnails, promotions or advertisements.
- Never say “rights-cleared”, “human-approved” or “production-verified” until source provenance/licence and human approval have been recorded.
- Keep the image preview manifest in `gramsetu/marketplace/image-review-manifest.json`; images are referenced from the existing `../qa-pass-images/` directory. Do not copy/move image files.

## Current implementation stream

Branch: `gramsetu-marketplace-experience-v2`

Experience v2 adds:
- `experience.js` + `experience.css`, loaded through the marketplace `index.html`.
- Full populated role-page renderer for Customer, Producer, Seller, Partner, Franchise and Operations workspaces.
- Operations tabs for Image QA Preview and Design/Settings.
- Demo forms and usable select defaults; Ujjain area is preselected.
- 28-image visual QA gallery with rights-pending warnings only.
- PWA service-worker cache version updated for the new experience assets.
- Expanded Playwright desktop/mobile coverage for every dashboard tab and the image review gallery.
- All real transaction endpoints remain disabled.

## Latest verified checkpoint — 12 December 2026

### Existing published experience
- Experience v2 + legacy hosted-image visual audit are already on main. The existing marketplace UI, SVG logo, tricolour/approved colour styling, 584 legacy image preview library and 579 exact SKU image matches remain unchanged by the registration frontend branch.
- Existing live URL: https://manish91082-coder.github.io/gramsetu/marketplace/
- Old image-operations dashboard `gramsetu/index.html` and image pipeline are a separate workstream and must not be changed.

### Registration frontend finalization
- Main base when the integration branch was created: `71d932f17615c53ef5f02dec92c41749573e4315`.
- Current work branch: `gramsetu-frontend-finalization-v1`.
- Last browser-accepted code SHA: `3e64ac5bd1f70d15ad255d9c1237100b224ce656`.
- GitHub Actions run: [48952114016](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48952114016), **46/46 passed** across Desktop Chromium and Mobile Chromium emulation.
- Evidence artifact: [gramsetu-marketplace-browser-qa · ID 16606938575](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48952114016/artifacts/16606938575), retained until 26 December 2026.
- The latest branch also contains registration documentation updates; rerun CI on the exact docs-inclusive branch HEAD before opening/merging the PR.

### Five registration journeys
- Producer: `#/apply/producer`
- Seller / shop / distributor: `#/apply/seller`
- Local collection / fulfilment partner: `#/apply/partner`
- Independent delivery rider / fleet: `#/apply/delivery`
- Franchise / regional operator: `#/apply/franchise`

Each journey is a five-step, Hindi-first wizard with required validation, role-specific fields/capacity, district choices, evidence readiness and consent, a field-by-field review and masked schema 1.1 payload. Join hub and workspace tabs expose all five routes.

### Verified field and interaction coverage
- Schema: `gramsetu/marketplace/registration-payload.schema.json`, version `gramsetu-registration/1.1`.
- The 64 role-specific profile properties in the schema are represented in the forms; 87 unique field keys are present across shared and role-specific fields.
- The browser suite validates actual generated payload values for all five roles, including root keys, nested organisation/applicant/site/evidence/consent/database-mapping groups and required profile values.
- Email/mobile/WhatsApp are masked in the review/payload preview; no raw contact values are included.
- Local Partner can select multiple vehicle types. Its payload preserves an array; `NONE` is exclusive.
- Delivery driving-licence/RC/insurance readiness is conditional on motorised vehicle selection.
- Franchise territory `PINCODE` makes the visible Step-4 `requested_pincodes` field required. The Step-3 actual operating-site pincode remains independent.
- The form submits only an in-memory `DRAFT_PREVIEW_ONLY` preview. Browser acceptance confirms no non-GET/HEAD registration requests; there is no document upload.

### Database reality and safety boundary
- Neon project: `gramsetu-media-catalog`; development branch: `marketplace-schema-dev` (`br-fancy-credit-bitdm3xt`).
- Schema migration ledger 0001-0003 is present/applied. `registration_intakes` and `registration_review_events` are not yet created.
- `db/proposed/0004_registration_intake.sql` is proposal-only, with RLS and explicit authenticated SELECT/INSERT grants. It does not grant broad UPDATE/DELETE; future status/withdrawal transitions require narrow server-controlled RPCs.
- No Neon writes or registration records were created. Do not apply 0004 as part of a frontend-only task.
- Real contact/identity/bank data and private documents must not be submitted through this demo. Seller activation, origin approval, franchise allocation and delivery assignment remain human-controlled.

## Immediate next execution sequence

1. Fetch the current main SHA and current branch SHA. Inspect the complete diff; it must remain within the marketplace frontend, registration schema/contract/migrations and dedicated browser QA workflow. No image-pipeline or legacy-dashboard edits.
2. Run the browser suite on the exact docs-inclusive branch HEAD; read the full job log and retain its evidence artifact.
3. Open a PR from `gramsetu-frontend-finalization-v1` to `main`. Resolve mergeability/checks; do not merge unless branch and PR acceptance are green.
4. After merge, run main-branch browser acceptance and GitHub Pages deployment. Verify all five public registration routes and links using the published main snapshot; keep workflow evidence distinct from direct URL fetch results.
5. Update project master continuity/status, QA report, release plan, README and this prompt with the merge SHA, exact test run and Pages deployment run.
6. Next backend-only phase: authenticated application intake API, identity derived from auth context, RLS, narrow review/status-transition RPCs, append-only reviewer/audit events, private document storage, consent retention/deletion, rate limiting and idempotency. Apply migrations only after separate code review and isolated branch tests.
7. Preserve human approval for seller/origin/territory activation. Keep `production_ready=false` until legal, privacy, security, fulfilment, payment and production QA gates pass.

## Canonical links

- Public marketplace: https://manish91082-coder.github.io/gramsetu/marketplace/
- Repository: https://github.com/manish91082-coder/manish91082-coder.github.io
- Master Continuity: https://github.com/manish91082-coder/manish91082-coder.github.io/blob/main/gramsetu/PROJECT-MASTER-CONTINUITY.md
- Master Status: https://github.com/manish91082-coder/manish91082-coder.github.io/blob/main/gramsetu/PROJECT-MASTER-STATUS.json
- Image pipeline plan (read-only reference during marketplace work): https://github.com/manish91082-coder/manish91082-coder.github.io/blob/main/gramsetu/NEXT-EXECUTION-1000-IMAGE-PLAN.md

- Registration form / database contract: https://github.com/manish91082-coder/manish91082-coder.github.io/blob/main/gramsetu/marketplace/REGISTRATION-FORM-DATA-CONTRACT-v1.0.md
- Registration payload schema: https://github.com/manish91082-coder/manish91082-coder.github.io/blob/main/gramsetu/marketplace/registration-payload.schema.json

**Execution principle:** resume from the newest verified GitHub artifact and completed test, not from chat memory or assumptions. No project drift. No false production claims.
