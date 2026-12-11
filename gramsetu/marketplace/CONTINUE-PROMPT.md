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
2. Inspect the active marketplace branch `gramsetu-marketplace-experience-v2` and compare its HEAD/diff against current `main`.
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

## Latest verified checkpoint — 11 December 2026

- Branch HEAD: `fb8a8f02c1f7ceb10abf18b24eabc781845a17fc`.
- Browser run: [48817888788](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48817888788), result **22/22 passed** (Desktop Chromium + Mobile Chromium emulation).
- Evidence artifact: [gramsetu-marketplace-browser-qa, ID 16540417985](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48817888788/artifacts/16540417985), expires 25 December 2026.
- Added role-specific tabs, default-selected dropdowns, mobile-visible workspace navigation, Operations catalogue table, and 28-image rights-pending review gallery.
- Operations Catalogue table mismatch fixed; render-error diagnostics and no-error test assertion remain in place.
- 28/28 visual QA WebPs load, but every item is rights-pending; human-approved 0 and production-eligible 0.
- Branch tests use a local Pages mirror of the checked-out feature branch; public URL still points to main until merge/deployment.

## Immediate next execution sequence

1. Read the latest main HEAD and exact branch HEAD. Compare the complete PR diff. Only after the green run above, open a PR to main and verify no edits to the image pipeline or `gramsetu/index.html`.
2. Require the PR/main browser workflow to pass; resolve every failure from job logs. Do not hide or weaken real assertions merely to turn the suite green.
3. The browser suite must pass on desktop and mobile Chromium for:
   - public app shell and all static assets;
   - three divisions and 55 district routes;
   - every subpage/tab in all six workspaces;
   - default-selected dropdowns and demo-only forms;
   - 28 Image QA preview assets loading in Operations, every item rights-pending;
   - mobile overflow, desktop keyboard shortcut and automated Axe evidence.
3. Add any missing navigation destinations or meaningful screens discovered by the matrix. Every visible action must have a working demo behaviour or be visibly disabled with a reason.
4. Update `QA-REPORT.md`, `EXPERIENCE-V2-RELEASE-PLAN.md` and this prompt with the exact run ID, test counts, artifact ID and commit SHA.
5. Open a pull request from `gramsetu-marketplace-experience-v2` to `main`. Confirm the diff does not touch the image workstream or the legacy dashboard. Merge only after PR/main workflow acceptance and release review.
6. After merge, verify GitHub Pages public URL and deployment status. Run a public URL smoke test on the exact new main commit.
7. Update project master continuity/status and QA report with the exact merge SHA, run ID and next execution point. Keep `production_ready=false`.

## Canonical links

- Public marketplace: https://manish91082-coder.github.io/gramsetu/marketplace/
- Repository: https://github.com/manish91082-coder/manish91082-coder.github.io
- Master Continuity: https://github.com/manish91082-coder/manish91082-coder.github.io/blob/main/gramsetu/PROJECT-MASTER-CONTINUITY.md
- Master Status: https://github.com/manish91082-coder/manish91082-coder.github.io/blob/main/gramsetu/PROJECT-MASTER-STATUS.json
- Image pipeline plan (read-only reference during marketplace work): https://github.com/manish91082-coder/manish91082-coder.github.io/blob/main/gramsetu/NEXT-EXECUTION-1000-IMAGE-PLAN.md

**Execution principle:** resume from the newest verified GitHub artifact and completed test, not from chat memory or assumptions. No project drift. No false production claims.
