# GramSetu parallel delivery override — 17 December 2026

**Canonical repository:** `manish91082-coder/manish91082-coder.github.io`  
**Active feature branch:** `gramsetu-parallel-delivery-20261217`  
**Pull request:** [#47](https://github.com/manish91082-coder/manish91082-coder.github.io/pull/47)  
**Main SHA (unchanged):** `1839676b3c22fd730c07df63256f8748e64b4bed`  
**Feature head tested:** `d279716d1ed9d2db4c6284e4bc59f0a31f9d0555`  
**Production status:** `production_ready=false`

## 1. Governing owner instruction

The owner directed the frontend and backend to advance in parallel and explicitly prohibited TinyFish. This is the latest sequencing authority and supersedes earlier frontend-first-only instructions. It does not waive privacy, production, image-rights, security, device acceptance or legal gates. PR #47 stays draft/unmerged until the exact current branch, deployed Preview and owner acceptance criteria pass.

## 2. Zero-cost execution stack

| Need | Selected mechanism | Current status |
|---|---|---|
| Source control and PR | Existing GitHub repository/feature branch | Active |
| Automated browser testing | Existing GitHub Actions Playwright 1.56.1, Chromium desktop/mobile + WebKit | Exact head passed 188 checks |
| Browser evidence | GitHub Actions artifacts | Active |
| Repository edits/checkpointing | GitHub connector; atomic branch commit | Active |
| Database/auth staging | Existing Neon development branch only | Active, migrations 0001–0007 |
| Deployed-origin branch Preview | Vercel Hobby, separate project rooted at `gramsetu/marketplace` | Blocked until owner GitHub Login Connection |
| TinyFish / paid external browser agents | Not used | Prohibited |

No new paid browser service is part of the plan. The Vercel team is reported as Hobby. Vercel project creation was attempted and failed before creating any project because the Vercel account needs a GitHub Login Connection. No Vercel project/deployment was created.

## 3. Frontend workstream

### Verified now
- Exact feature head `d279716d1ed9d2db4c6284e4bc59f0a31f9d0555`.
- Browser run [50072165813](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50072165813): 182 Chromium desktop/mobile tests plus 6 WebKit tests, **188 passed**.
- Current application includes six workspaces / 47 role tabs, five registration journeys and 20 public/dynamic route families.
- Exact-head image normalization run [50072165924](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50072165924) succeeded.

### Remaining frontend acceptance
1. Obtain the isolated Vercel Preview URL from the exact feature branch, not the production GitHub Pages URL.
2. Run a deployed-origin Playwright smoke/critical-journey pass against that exact Preview.
3. Owner verifies on physical Android and iPhone/Safari: Hindi/Devanagari readability, keyboard/focus, contrast, touch targets, offline/slow-network recovery and screen-reader behavior (TalkBack/VoiceOver).
4. Record findings in `OWNER-ACCEPTANCE-CHECKLIST-v1.0.md`; fix any reproduced defects and rerun exact-head CI.
5. Only after evidence and owner acceptance, decide whether PR #47 is ready for review/merge. Do not auto-merge.

Automated tests do not replace actual hardware/screen-reader acceptance.

## 4. Backend workstream

### Verified staging foundation
- Neon project: `wild-glitter-21378769`.
- Branch: `br-fancy-credit-bitdm3xt` (`marketplace-schema-dev`), isolated from production.
- Migrations 0001–0007 are applied.
- Neon Auth points to this branch; email/password signup and required email OTP are enabled.
- Neon Data API is active; it exposes only `marketplace`, with the GitHub Pages origin configured for CORS.
- Both registration intake/reviewer event tables have RLS and FORCE RLS. Direct authenticated table writes are denied; the authenticated allow-listed `submit_registration` RPC is the intended write path; anonymous read/submit are denied.
- Rollback-only synthetic positive and negative RPC/RLS tests passed, and a subsequent count verified zero persisted synthetic rows.

### Next backend milestones
1. Owner connects GitHub to Vercel (steps in Section 7). Deploy the exact branch to a separate Preview.
2. Add only that exact Preview hostname to the browser staging allowlist and Neon Auth trusted origins. Do not allow broad wildcards.
3. Owner uses the authorized QA mailbox to create/verify a fictional test account. OTP is entered by the owner in the staging web page; never request/store password or OTP in repository/chat.
4. Verify sign-up, OTP, login, session restore, sign-out, and failure/loading states.
5. Submit one fictional Producer or Seller application through the UI; verify server-side consent binding, idempotency, applicant-only visibility and reviewer scope; confirm anonymous and direct-table-write denial. Label all test material synthetic.
6. Keep private evidence uploads, Aadhaar/PAN/bank data, public profiles/listings, seller activation, price/stock, checkout, payments, actual orders and fulfilment disabled.
7. Expand backend workflows only after this registration slice passes: review queue/RBAC, organization membership, evidence metadata (without file bytes yet), seller/product moderation and audit/reporting. Each new capability needs a migration, RLS/RPC tests, rollback tests and browser E2E before enablement.

## 5. Exact-SKU image workstream

Current exact-head normalizer result:
- 1,196 unique catalogue products.
- 133 exact-SKU source candidates.
- 66 staged exact-SKU 720×540 WebP previews.
- 70 review outputs (66 current + 4 additional review-only).
- 63 rejected/failed; 1,129 still image-pending.
- Rights-cleared 0; human-approved 0; production-eligible 0; public images 0.

Keep all previews review-only. No category/cross-SKU fallback, no generated concept treated as a product photograph, no brand/text/watermark compromises, and no publication before exact product-form, source, commercial rights and human review. Four additional manual holds remain: `KBR-01-014`, `KBR-01-018`, `MP-0166`, `MP-0181`.

The V7 automatic retry dispatcher remains paused. Run exact-current-main V7 preflight before any V7 canary/dispatch. Do not conflate storefront product images with the separate V7 image-factory dashboard.

## 6. Production and merge gates

Keep all of the following false until separately accepted: production-ready, public registration, public profiles, producer/seller activation, live stock/prices/serviceability, checkout, payment, orders, courier/fulfilment, private KYC/evidence storage and production AI actions. Do not touch production Neon. Do not merge PR #47 until exact-branch browser QA, deployed Preview QA, backend OTP/RPC E2E, owner device/accessibility acceptance and required rights/legal approvals have been evidenced.

## 7. Single owner authorization step

Vercel returned: **“You need to add a Login Connection to your GitHub account first.”** No Vercel project was created. The Vercel team plan is Hobby.

Owner action:
1. Open [Vercel Dashboard](https://vercel.com/dashboard).
2. Select profile/avatar → **Settings** → **Authentication**.
3. Under **Login Connections**, connect the GitHub account that owns `manish91082-coder/manish91082-coder.github.io`.
4. In the GitHub/Vercel authorization flow, grant Vercel access to this repository (minimum scope needed).

After this, create `gramsetu-qa-preview` as a separate Vercel project rooted at `gramsetu/marketplace` and deploy only the feature branch to a Preview URL. Do not assign the production domain or replace GitHub Pages. The Preview domain must be verified and added explicitly to the Neon development branch trusted origins before sign-in is tested.

## 8. Current durable checkpoint

- Browser: [run 50072165813](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50072165813) — SUCCESS, 188 passed.
- Image normalizer: [run 50072165924](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50072165924) — SUCCESS, review-only assets.
- Neon dev target: Auth and Data API URLs verified; migrations/RLS tests pass; real OTP pending Preview.
- PR #47: open, draft, unmerged.
- Main: unchanged.
- TinyFish: prohibited/not used.
- Production: disabled.
