# GramSetu parallel delivery override — 17 December 2026 (current checkpoint)

**Canonical repository:** `manish91082-coder/manish91082-coder.github.io`  
**Feature branch:** `gramsetu-parallel-delivery-20261217`  
**Pull request:** [#47](https://github.com/manish91082-coder/manish91082-coder.github.io/pull/47)  
**Main SHA (unchanged):** `1839676b3c22fd730c07df63256f8748e64b4bed`  
**Current feature head / tested head:** `91cde54a425ce97bdb19792ced3847d5038a789a`  
**Branch relation:** 84 commits ahead, 0 behind main  
**Production:** `production_ready=false`; PR #47 remains DRAFT / UNMERGED.

## 1. Governing owner instruction

The owner explicitly directed frontend and backend work to proceed in parallel and prohibited TinyFish. This supersedes older frontend-only sequencing notes. It does not waive owner acceptance, privacy, security, product-image rights, legal or production-release gates.

## 2. Zero-cost execution stack

| Requirement | Selected mechanism | Verified status |
|---|---|---|
| Source control and PR | Existing GitHub repository, feature branch and PR #47 | Active |
| Browser QA | GitHub Actions Playwright 1.56.1, Chromium desktop/mobile + WebKit | Exact head: 188 passed |
| CI evidence | GitHub Actions artifacts | Browser artifact 17129136929; image review artifact 17127284522 |
| Backend staging | Existing Neon development branch `marketplace-schema-dev` | Migrations 0001–0007; Auth/Data API active |
| Branch preview | Separate Vercel Hobby project `gramsetu-qa-preview` | READY; stable alias mapped to current deployment |
| TinyFish / paid external browser agents | Not used | Prohibited |

No paid external browser agent or TinyFish wallet is needed for this execution path.

## 3. Exact preview deployment and checks

- Vercel project: `gramsetu-qa-preview` (`prj_iaSGq1LaMBesZvZILVEe1vQQK9qY`), Hobby team.
- Latest deployment: `dpl_4dTCpQrMmKA2u2Q5qXSULgYAaMRQ`, state `READY`, deployed from exact feature head `91cde54a425ce97bdb19792ced3847d5038a789a`.
- Stable alias: [GramSetu QA Preview](https://gramsetu-qa-preview.vercel.app/gramsetu/marketplace/).
- Deployment-specific URL: https://gramsetu-qa-preview-ak3ynobkw-manish91082-1603.vercel.app/gramsetu/marketplace/
- Static deployment contains 86 files, including all 66 current exact-SKU WebP previews. Internal continuity/approval documents, migrations and test sources are excluded.
- Vercel SSO protection is enabled. User-scoped Preview access is recorded as granted to the owner-authorized email. Do not disable SSO or create a public share link as a substitute.
- Using the connected Vercel access path, the stable alias returned HTTP 200 for the Hindi marketplace HTML, `experience.js`, `styles.css` and `product-image-manifest-v2.json`. The manifest has 1,196 records: 66 exact-SKU previews, 1 concept held separately and 1,129 pending.
- This verifies deployed static assets, not the complete browser-interaction suite on the deployed origin. Deployed-origin Playwright remains a separate acceptance task.

## 4. Frontend exact-head QA

- Playwright run [50080259569](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50080259569) completed SUCCESS on `91cde54a425ce97bdb19792ced3847d5038a789a`: **182 Chromium desktop/mobile + 6 WebKit = 188 passed**.
- Browser evidence artifact: [17129136929](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50080259569/artifacts/17129136929).
- Image normalizer run [50080259588](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50080259588) completed SUCCESS on the same head; review artifact [17127284522](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50080259588/artifacts/17127284522).
- The public experience still contains six workspaces / 47 tabs, five multi-step registration journeys and 20 public/dynamic route families.
- Remaining owner-controlled frontend gates: actual Android and iPhone/Safari walkthroughs; TalkBack/VoiceOver; keyboard/focus; contrast; Hindi/Devanagari readability; touch targets; slow/offline recovery; and task clarity. Record findings in `OWNER-ACCEPTANCE-CHECKLIST-v1.0.md`.

## 5. Backend staging and exact Preview origin

- Neon project: `wild-glitter-21378769`; development branch: `br-fancy-credit-bitdm3xt` (`marketplace-schema-dev`) only.
- Migrations 0001–0007 are installed. Neon Auth requires email OTP; the Data API is active and exposes only the `marketplace` schema.
- Neon Auth trusted origins and Data API CORS explicitly include the GitHub Pages origin and stable Preview origin `https://gramsetu-qa-preview.vercel.app`; no wildcard was added.
- `backend.js` only activates staging on an approved exact origin, the `/gramsetu/marketplace/` path and query switch `?gs_backend=staging`.
- Force-RLS, allow-listed authenticated `submit_registration` RPC, direct table-write denial, anonymous access denial and rollback-only synthetic positive/negative tests are verified. Test writes were rolled back; persistent synthetic rows remain zero.
- Real email OTP, session restoration and a fictional registration RPC submission remain pending the owner completing the browser sign-in. The mailbox address and all passwords/OTP values stay out of public files and chat.

**Owner staging link:** [Open the isolated Producer test form]( https://gramsetu-qa-preview.vercel.app/gramsetu/marketplace/?gs_backend=staging#/apply/producer )

Use only fictional business/application data. Enter the owner-authorized email and password directly in the browser. The OTP is entered directly in the browser, never shared in chat. The form requires its contact email to match the authenticated staging account; that email is excluded from the registration payload. Do not enter real phone numbers, street addresses, Aadhaar, PAN, bank details or documents.

## 6. Exact-SKU images

- Catalogue products: 1,196.
- Exact-SKU source candidates: 133.
- Normalized review outputs: 70 (66 current previews + 4 manual-review-only outputs).
- Automatic rejects/failures: 63.
- Staged exact-SKU WebP previews: 66 unique binaries, 720×540 (4:3).
- Image pending: 1,129.
- Rights-cleared: 0; human-approved: 0; production-eligible: 0; publicly published: 0.
- Manual holds: `KBR-01-014`, `KBR-01-018`, `MP-0166`, `MP-0181`.
- No category/cross-SKU fallback. No image may move to production before exact product/form, source, commercial rights and human review pass.

The V7 retry dispatcher remains paused. Run code preflight on exact current `main` before any further V7 canary/dispatch; do not reuse older green preflight on a different SHA.

## 7. Release and merge gates

Keep `main` unchanged and PR #47 draft/unmerged. No production Neon, public registration, KYC/evidence upload, public profiles/listings, producer/seller activation, live price/stock/serviceability, checkout, payment, order, courier/fulfilment or production AI. Do not mark production-ready on the basis of green CI or a ready Preview deployment.

## 8. Next execution order

1. Owner completes Neon Auth sign-up, email OTP verification and login on the staging Producer form.
2. Verify genuine browser session restore, fictional registration RPC submission, idempotency replay, applicant-only visibility, reviewer scope and denial cases on Neon dev.
3. Run deployed-origin Playwright against the stable Preview alias, with the deployment pinned to `91cde54a425ce97bdb19792ced3847d5038a789a`.
4. Complete the physical-device/screen-reader/Hindi owner acceptance checklist; fix any defects and rerun exact-head CI.
5. Complete source/right/human review of the 66 preview images and continue only approved exact-SKU discovery. Keep the V7 queue paused pending exact-main preflight.
6. Reassess PR #47 readiness only after the above evidence. No auto-merge.

**Current status:** feature exact-head QA PASS; Vercel Preview READY; Preview static assets HTTP 200; Neon dev configuration verified; real OTP/RPC browser E2E pending owner action; physical-device owner acceptance pending; `production_ready=false`.
