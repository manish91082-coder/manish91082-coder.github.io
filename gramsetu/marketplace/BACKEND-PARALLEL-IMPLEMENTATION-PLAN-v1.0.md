## Latest execution update — 18 December 2026 (exact-head verified)

**Tested application code SHA:** `dca118a0dc8ade8b480851e499a771b4c2ad6f1c`  
**PR #47:** OPEN / DRAFT / UNMERGED. **Main:** `1839676b3c22fd730c07df63256f8748e64b4bed`, untouched.  
**Preview:** Vercel deployment `dpl_FBZUm3uYv5ZEmoV1oxb4S5JSq9J4` READY, stable branch alias https://gramsetu-marketplace-preview-git-gramse-ac415e-manish91082-1603.vercel.app/gramsetu/marketplace/.

### Exact-head automation results
- Browser QA run [50235893426](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50235893426): **196 Chromium desktop/mobile + 6 WebKit = 202 passed, 0 failed**. Artifact [17200252482](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50235893426/artifacts/17200252482).
- Image normalization run [50235893302](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50235893302): SUCCESS; private review artifact [17199941484](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50235893302/artifacts/17199941484).
- The browser suite verifies the Neon anonymous discovery API and the staging-only reviewer inbox boundary on Desktop and Mobile Chromium.
- TinyFish is prohibited and was not used.

### Applied Neon migration sequence
Migrations `0001–0010` are applied to the Neon development branch only (`wild-glitter-21378769 / br-fancy-credit-bitdm3xt`):
- `0008_public_discovery_catalogue.sql`: public-safe discovery-only view; 1,196 tangible product references from 1,197 source records, 16 categories, service-only `MP-0030` excluded. All rows stay not verified, not listed, no authorised offer, no stock and not orderable.
- `0009_reviewer_queue_and_decision_rpc.sql`: minimal role-gated queue and atomic/idempotent reviewer decision RPC, with status-transition and evidence-category allowlists. Approval-in-principle never creates an organisation, profile, seller verification, SKU, listing, price, stock or order.
- `0010_rls_auth_identity_helper.sql`: narrow Marketplace SECURITY DEFINER identity wrapper; rewrites 22 RLS policy expressions so end-user roles do not require broad USAGE on the Neon-owned `auth` schema.

### Behavioural verification
- Anonymous Neon SDK/API smoke read 1,196 unique discovery rows, verified 16 categories, excluded private/operational fields and `MP-0030`, and confirmed zero orderable records.
- Synthetic authenticated applicant and temporary VERIFIER tests used actual PostgreSQL `SET ROLE authenticated`: applicant-only intake visibility, reviewer-only queue, non-reviewer queue/decision denial, reviewer direct table INSERT denial, event/state transition and idempotent replay all passed.
- Synthetic accounts, role, application, reviewer events and test audit events were deleted. Final database baseline is 1 preserved owner QA intake (`865cbc39-0a74-457d-9475-097468697d76`), 0 reviewer events, 0 platform roles, 1 original submission audit, 2 original Auth users and no synthetic test rows.
- Reviewer inbox UI is staging-only. The real owner account has no reviewer role; it must remain denied until an authorised reviewer is explicitly provisioned.

### Commercial and release boundaries
- Public discovery rows are not sellable SKUs. Orderable public catalogue rows: 0. Seller listings, verified profiles, authorised price, stock, serviceability, checkout, payments, orders and fulfilment remain unactivated.
- 66 exact-SKU image previews remain staging-only; 1,129 products remain pending; rights-cleared / human-approved / production-eligible = 0.
- Owner current-host authenticated applicant check, deliberate reviewer-role authorisation, physical-device/accessibility/Hindi acceptance and exact-current-main V7 preflight remain outstanding. Historical retry dispatcher remains PAUSED.
- `production_ready=false`. Do not merge PR #47, alter production Neon, or activate real commerce.

---

## Staging execution update — 18 December 2026

### Exact deployed application
- Application code head `60d9a1224a5a61d483bb0fe38808a173fd6ebe3a`; PR #47 open/draft/unmerged; main remains `1839676b3c22fd730c07df63256f8748e64b4bed`.
- Browser QA run [50216517479](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50216517479) passed **192 Chromium desktop/mobile + 6 WebKit = 198**.
- Image normalization run [50216517478](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50216517478) succeeded.
- Vercel exact-head deployment `dpl_BFqdemSrurxHCv8Rd1ZrbxBqLiE8` is READY. Deployed HTML, `backend.js`, `experience.js` and image manifest each returned HTTP 200.
- Exact deployment host: https://gramsetu-marketplace-preview-d6q6ih3qa-manish91082-1603.vercel.app. The previous stable-looking alias still maps to old code SHA `91f1bc28ea3a029734515fd0063393c38fceeb87`; do not use it for latest-head QA.

### Native Neon Auth and API configuration
- Backend source uses Neon Better Auth native `signUp.email()`, `emailOtp.verifyEmail()`, `signIn.email()` and native session pair. The old Supabase compatibility adapter and generic `verifyOtp()` signup mapping are absent from the current branch source.
- Development branch: `wild-glitter-21378769 / br-fancy-credit-bitdm3xt`; migrations 0001–0007 applied. Email OTP and mandatory verification active; shared Neon provider sender `auth@mail.myneon.app`.
- Exact Preview origin added to Neon Better Auth trusted origins and Data API CORS allowlist. No wildcard.
- Final Data API configuration verified: `db_schemas=["marketplace","public"]`, `db_anon_role="anonymous"`, `db_max_rows=100`, aggregates enabled, `jwt_role_claim_key="$.role"`, OpenAPI disabled, exact allowed-origin list only.
- **Operational warning:** a CORS-only `update_data_api` call caused the API to return `db_schemas=["public"]`; this was immediately repaired by explicitly resubmitting the complete known settings and re-reading the config. Future Data API updates must preserve the full settings object, not just CORS.
- Security verified by SQL: both intake tables RLS + FORCE RLS; anonymous SELECT/INSERT and anonymous RPC EXECUTE denied; authenticated direct INSERT denied; authenticated SELECT and authenticated narrow RPC EXECUTE allowed.
- One previously recorded owner QA Producer submission remains: 1 intake row, 1 unique idempotency key, consent snapshot present, 1 audit event, verified applicant Auth user, no sensitive fields recorded per prior verification. Review-event table currently 0. Do not create a duplicate or mutate the row.
- Auth directory: 2 users, 1 verified. Auth logs returned no event records; absence of logs is not evidence of delivery failure. The shared-provider administrative test-mail endpoint is not a valid test of the shared sender.

### Remaining backend acceptance
1. Owner verifies the current exact Preview using the staging URL in `CONTINUE-PROMPT.md`; credentials and OTP remain browser-only.
2. Verify current-head applicant-only status list and reload/session restore/sign-out invalidation without re-submitting the existing QA row.
3. Reviewer workflow is blocked until an authorised reviewer role is explicitly provisioned; do not self-assign or broaden grants.
4. Re-run the exact-host authenticated acceptance after owner action. No production Neon, real KYC files, listing activation or transaction path.

---

# GramSetu Parallel Backend Implementation Plan v1.0

**Date:** 17 December 2026  
**Repository:** `manish91082-coder/manish91082-coder.github.io`  
**Feature branch:** `gramsetu-parallel-delivery-20261217`  
**Production baseline:** `dab1eb8ed8c704e7b8c9ae028e4899ac98910f2d`  
**Environment:** Neon development branch only (`br-fancy-credit-bitdm3xt`)

## Objective

Implement an auditable, low-risk backend foundation in parallel with the existing marketplace frontend. The first backend milestone is authenticated application intake for Producer, Seller, Local Partner, Delivery Partner and Franchise registrations. It is not a production commerce launch.

## System boundary

- Browser: static catalogue and UI, optional development-mode authentication and registration submission.
- Identity: Neon Auth email/password with OTP verification on the development branch.
- Data API: Neon Data API exposing only the `marketplace` schema.
- Database: RLS-backed application intake and reviewer event tables plus the narrow `submit_registration` RPC.
- Evidence storage: not enabled for registration uploads; private evidence upload is a later milestone.
- Audit: append-only submission audit event, timestamp, application type, schema version and idempotency key.

## Applied schema sequence

| Migration | Purpose | Status |
|---|---|---|
| 0001 | Marketplace core entities, RLS and member access | Existing |
| 0002 | Strict public listing release gates and indexes | Existing |
| 0003 | Migration ledger | Existing |
| 0004 | Registration intake and reviewer event tables | Applied to dev |
| 0005 | Authenticated, allow-listed, consented and idempotent submit RPC | Applied to dev |
| 0006 | Align optional fields with the five frontend forms | Applied to dev |
| 0007 | Bind retained consent fields to the server-validated consent snapshot | Applied to dev |
| 0008 | Add public-safe discovery-only catalogue projection | Applied to dev |
| 0009 | Add role-gated reviewer queue, atomic review decisions and review idempotency | Applied to dev |
| 0010 | Use a SECURITY DEFINER identity helper for Marketplace RLS policies | Applied to dev |

## Security invariants

- Caller identity comes from `auth.uid()`; no user ID is trusted from browser payload.
- RPC is SECURITY DEFINER with a fixed search_path.
- The browser cannot set review status, role, organisation ID, approval, public listing status or seller verification.
- The registration payload has a 32 KiB ceiling and explicit top-level/per-group field allowlists.
- Credentials and email identity remain in Neon Auth; no email is copied into marketplace applicant payload.
- Aadhaar, PAN, bank/IFSC, OTP, passwords, tokens, private document bytes and private KYC documents are not accepted.
- Required consent is versioned. Idempotency is unique per applicant.
- Authenticated direct INSERT/UPDATE/DELETE on registration_intakes is revoked; RPC is the only submit path.
- Anonymous RPC execution is denied. RLS is enabled and forced.
- No update/delete endpoint for review history is provided.

## Frontend contract

Normal public URL: preview-only, no server writes.  
Development staging URL: exact marketplace host plus `?gs_backend=staging`.

The UI uses a Neon SDK version pinned to `@neon/neon-js@0.10.3`. Auth sign-up/login/OTP and a single registration RPC are the only wired operations in this increment.

## Acceptance tests

- Unauthenticated RPC returns AUTH_REQUIRED.
- Anonymous RPC execution denied.
- Authenticated direct table INSERT/UPDATE/DELETE denied.
- Authenticated RPC execution granted.
- Required consent, exact version, payload size, group allowlists, sensitive-field bans and idempotency verified.
- Applicant can read only their own intake; designated reviewer roles can read review queue.
- Reviewer events append-only.
- Normal public URL never initializes the remote SDK or sends registration data.
- Staging mode can sign up/login/verify OTP and submit fictional application data.
- No public profile, organisation approval, seller listing, stock, price, payment, order or fulfilment side effect.

## Remaining production gates

Legal/privacy notice and data-controller details; private evidence/KYC upload; retention/deletion flow; abuse/rate limits; formal security review; owner acceptance on physical Android/iOS and assistive technology; verified email sender/domain; operational reviewer administration; production auth/Data API configuration; payment/commerce workflows. All are intentionally out of scope for this development staging milestone.

## Current result

Migrations 0004–0006 applied to dev. Ledger and grants/RLS audit pass. Unauthenticated call returns AUTH_REQUIRED. OTP round-trip and successful form submission remain pending because no user test account has been created/verified in this session.


## 2026-12-17 backend audit update

The development branch migration ledger confirms migrations `0001` through `0007` applied. Migration `0007_registration_consent_snapshot_binding.sql` binds the immutable consent snapshot to the allowlisted registration envelope and enforces fixed schema version, payload limits and identity guards. Effective RPC signature: `marketplace.submit_registration(text,text,jsonb,jsonb,uuid)`, SECURITY DEFINER with fixed search_path. Force-RLS remains enabled on registration intake and review events. Authenticated direct INSERT/UPDATE/DELETE remains denied; anonymous RPC execution remains denied; authenticated RPC execution is granted. Applicant reads are limited to the caller's own intake, and reviewer access is role-gated.

Dev branch: `wild-glitter-21378769 / br-fancy-credit-bitdm3xt`. No production/main database changes were made. There are no test registration-intake or review-event rows. Email OTP round-trip, fictional successful submission, idempotency replay, applicant-only visibility and reviewer behavior are **not yet executed**. Migration and privilege checks are not a substitute for those behavioral E2E tests. The normal public URL remains demo-only; remote writes require the staging query flag.


## 2026-12-17 development-branch security verification

Neon development branch `br-fancy-credit-bitdm3xt` now has migrations 0001–0007 applied. A fresh read-only audit confirmed force-RLS on `registration_intakes` and `registration_review_events`. Authenticated direct INSERT/UPDATE/DELETE on intake are denied; authenticated execution of `marketplace.submit_registration(text,text,jsonb,jsonb,uuid)` is granted; anonymous intake SELECT and anonymous RPC execution are denied. Applicant reads are owner-scoped with active-organisation/reviewer role gates; review-event reads and writes are operations/reviewer scoped and append-only.

Current table counts: zero registration intake rows and zero review-event rows. Email OTP round-trip, fictional successful registration RPC submission, idempotency replay and applicant/reviewer behavioral tests are not yet executed because no QA mailbox is available. The SQL grants/policies audit is not a substitute for behavioral tests. Production Neon is untouched.


## 2026-12-17 synchronized PR #47 security checkpoint

Current PR branch `gramsetu-parallel-delivery-20261217` is synchronized with main and zero commits behind. Synced-head browser run 50062702446 passed 182 Chromium desktop/mobile and 6 WebKit tests. Exact-head normalizer run 50062702453 passed.

Neon development branch `br-fancy-credit-bitdm3xt` has migrations 0001–0007 applied. Force-RLS is enabled on registration intake and review-event tables. Authenticated direct intake INSERT/UPDATE/DELETE are denied; authenticated submission RPC execution is granted; anonymous intake SELECT and RPC EXECUTE are denied. Applicant and reviewer access remains role-scoped.

There are currently zero registration intake rows and zero review-event rows. Email OTP, fictional registration submission, idempotency replay and applicant/reviewer behavioral verification remain unexecuted because no authorized QA mailbox is available. Production Neon is untouched. Do not treat grant/policy review as a substitute for those behavioral tests.


## 2026-12-17 PR #47 live Neon verification

Project `wild-glitter-21378769`, development branch `br-fancy-credit-bitdm3xt` (`marketplace-schema-dev`) was checked read-only. Migrations 0001–0007 are installed. Both `marketplace.registration_intakes` and `marketplace.registration_review_events` have RLS enabled and FORCE RLS enabled.

Verified privileges: authenticated SELECT on registration intakes is granted; authenticated direct INSERT/UPDATE/DELETE are denied; authenticated execution of `marketplace.submit_registration(text,text,jsonb,jsonb,uuid)` is granted. Anonymous SELECT/INSERT and anonymous RPC execution are denied. Applicant, organisation owner/admin and platform reviewer visibility is policy-scoped; review-event read/write is reviewer-scoped.

Current counts: registration intakes 0; review events 0; registration-submission audit events 0. Email OTP and authorized fictional registration/RPC/idempotency behavior have not been executed because no authorized QA mailbox is available. No synthetic or real application rows were written. Production Neon remains untouched. Do not infer successful sign-in or end-to-end registration from SQL privilege checks.


## 2026-12-17 Neon rollback-only behavioral verification

A bounded synthetic test was executed against the isolated Neon development branch `wild-glitter-21378769 / br-fancy-credit-bitdm3xt`. All test writes were contained inside a PL/pgSQL exception subtransaction and intentionally rolled back. A subsequent independent count confirmed zero synthetic test users, zero synthetic platform-role rows, zero registration intakes, zero registration review events and zero registration-submission audit events.

**PASS scenarios:** authenticated `submit_registration` accepted a valid synthetic Producer intake; replaying the same idempotency key returned the same intake ID; the applicant could read their own intake; a different authenticated applicant could not read it; a synthetic `VERIFIER` could read the intake; the verifier could append and read a `STARTED_REVIEW` event; the applicant could not read that review event; direct authenticated INSERT into `registration_intakes` was denied; UPDATE and DELETE on `registration_review_events` were denied; anonymous intake SELECT was denied.

This establishes database RPC/RLS/role behavior on the dev branch, not a real Neon Auth login. No actual email OTP was requested or received, no real applicant account was used, and no persistent test data was retained. Email OTP roundtrip remains pending an authorised QA mailbox. Production Neon remains untouched.


## 2026-12-17 registration validation rejection tests

A second rollback-only synthetic test passed all fail-closed negative cases on the isolated Neon dev branch:
- Consent payload and server snapshot mismatch rejected as `CONSENT_SNAPSHOT_MISMATCH`.
- Unapproved top-level bank-account field rejected as `UNSUPPORTED_REGISTRATION_FIELD`.
- Unapproved applicant email field rejected by the allowlist.
- Oversized registration payload rejected as `REGISTRATION_PAYLOAD_TOO_LARGE`.
- Missing authenticated subject rejected as `AUTH_REQUIRED`.

All writes were contained in an exception subtransaction and rolled back. Independent post-test counts remained zero for synthetic users, registration intakes, review events and registration-submission audit events. These are DB/RPC validation tests only; real email OTP and a real browser Auth session remain pending.


## 2026-12-17 parallel execution override and live target verification

The owner explicitly authorised parallel frontend/backend execution. This overrides older frontend-only sequencing notes for the isolated development workstream; it does not authorise production writes or real KYC/commerce. The active target remains Neon project `wild-glitter-21378769`, branch `br-fancy-credit-bitdm3xt` (`marketplace-schema-dev`). Read-back verification confirms the browser `backend.js` Auth URL and Data API URL point to this branch; Data API is active, exposes only the `marketplace` schema, and its CORS origin is the GitHub Pages host. Neon Auth email/password sign-up is enabled with required email OTP verification and the owner's host is trusted. Migrations 0001–0007 and force-RLS/grant policies remain applied; rollback-only synthetic positive/negative RPC/RLS behavior tests passed, with zero persistent synthetic intake/review/audit rows afterward.

Exact PR #47 head `d279716d1ed9d2db4c6284e4bc59f0a31f9d0555` passed browser QA run 50072165813 (182 Chromium desktop/mobile + 6 WebKit). The exact-head image normalizer run 50072165924 succeeded; this does not certify images for production. Genuine browser OTP, session restoration and fictional registration submission remain pending.

A zero-cost Vercel Hobby Preview project was selected to provide an isolated public staging URL without replacing GitHub Pages. Creation was attempted but not completed because Vercel returned a required owner GitHub Login Connection authorization. After the owner connects GitHub in Vercel Account Settings → Authentication → Login Connections, create a Preview-only project rooted at `gramsetu/marketplace`. Then allow-list only its exact hostname in the staging guard and Neon Auth trusted origins. Owner uses the authorized mailbox and enters OTP directly on the site; never store the email, password or OTP in the public repository or chat.

No TinyFish. Existing Playwright CI remains the browser test runner. Never use production Neon. No public registration, KYC file upload, production profiles/listings, orders, checkout, payments or fulfilment. `production_ready=false`.


## 2026-12-17 current Preview and backend hand-off

- Vercel Hobby project `gramsetu-qa-preview` is now created as a separate static Preview rooted at `gramsetu/marketplace`. Latest deployment `dpl_4dTCpQrMmKA2u2Q5qXSULgYAaMRQ` is READY for feature SHA `91cde54a425ce97bdb19792ced3847d5038a789a`; stable alias https://gramsetu-qa-preview.vercel.app/gramsetu/marketplace/. SSO is enabled and owner-scoped access is recorded.
- Preview index, app JS, CSS and product-image manifest have been independently fetched through the Vercel access path and returned HTTP 200. The manifest confirms 1,196 products, 66 exact-SKU preview assets, 1 AI concept held separately and 1,129 image-pending.
- Neon Data API CORS and Auth trusted origins are verified to include the exact stable Preview origin `https://gramsetu-qa-preview.vercel.app` and the existing GitHub Pages origin. No wildcard origins are configured.
- Email/password sign-up with mandatory email OTP is enabled on `br-fancy-credit-bitdm3xt`; the owner-authorized QA mailbox is available, but the owner must enter credentials and OTP directly in the browser. Do not request or persist the password/OTP.
- Staging URL: https://gramsetu-marketplace-preview-manish91082-1603.vercel.app/gramsetu/marketplace/?gs_backend=staging#/apply/producer
- After the owner signs in, execute one fictional Producer registration through `submit_registration`; test idempotency replay, owner-only visibility, reviewer visibility and anonymous/direct-write denial. Do not submit real personal, bank, identity or document data.
- Database positive/negative synthetic tests remain rollback-only; current persistent test intake/review/audit rows are zero. Production Neon remains untouched.



## 2026-12-17 Neon Auth staging incident: diagnosis and correction

**Observed UI error:** `Failed to retrieve user session` in the staging auth status banner after account creation/login. The screenshot's six-digit OTP is treated as exposed and must not be reused; request a fresh code for the next owner test.

**Root cause:** `backend.js` imported `@neon/neon-js@0.10.3/supabase`. The Supabase compatibility adapter calls Better Auth `signUp.email()` and then insists on immediately retrieving a session. This branch has mandatory email verification, so a newly registered user is not supposed to have a session until the verification step is complete. The adapter converted this expected pending-verification state into `Failed to retrieve user session`. The old `verifyOtp({ type: "email" })` mapping was also the passwordless email-OTP sign-in path, not the signup email-verification API.

**Feature-branch correction committed:**
- Import the default/native Better Auth client from `https://esm.sh/@neon/neon-js@0.10.3` rather than the `/supabase` subpath.
- Use `auth.signUp.email({ email, password, name })`; signup success does not require an immediate authenticated session.
- Use `auth.emailOtp.verifyEmail({ email, otp })` for the sign-up verification code.
- Use `auth.signIn.email({ email, password })` for password login.
- Normalize `getSession()` as the native `{ user, session }` object, rather than expecting the Supabase nested session shape.
- Add a Playwright regression assertion for the native auth adapter, correct OTP verification method and session shape.

**Commits:** implementation `f8b477fe674d91d30c7bd3f4792b6a649cc4a361`; regression test `d962e2ebd3a212657cf4ac13fd29baa91dc4086c`. These are isolated feature-branch commits only. PR #47 remains draft/unmerged and production `main` is unchanged.

**Configuration findings:** Neon Auth's exact stable Vercel origin was already trusted; email/password sign-up and required OTP verification are enabled. The auth endpoint's last-24-hour log query returned no records. Neon uses its shared mail provider (`auth@mail.myneon.app`). The provider's administrative test-email endpoint explicitly rejects the shared provider with `INVALID_EMAIL_PROVIDER_TYPE`; that test endpoint is unsupported and does not establish a mail-delivery failure or prove an OTP reached the mailbox. Actual owner mailbox delivery and browser verification remain pending.

**Verification state:** Neon development branch only; registration tables remain empty (0 intake, 0 review-event rows). Real OTP, login/session restoration and fictional registration submission still require an owner-driven browser test after the Preview serves the patched commit. Never ask for or record the password or OTP. Do not submit real personal, identity, bank or document data. Production Neon remains untouched and `production_ready=false`.


## Native Neon Auth fix — regression QA passed; Preview OAuth authorization pending (17 Dec 2026)

- Corrected staging Auth adapter/API in `gramsetu/marketplace/backend.js`: native Neon Better Auth client; `signUp.email`; `emailOtp.verifyEmail`; `signIn.email`; native `{user, session}` parsing. The old Supabase compatibility adapter incorrectly demanded an immediate session while signup email verification was still pending.
- Added Playwright regression test: `Neon staging Auth uses native Better Auth email-verification semantics`.
- Exact feature-head browser QA run [50103999294](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50103999294) completed SUCCESS. Job: Chromium desktop + mobile acceptance. Browser artifact [17140447277](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50103999294/artifacts/17140447277).
- Exact feature-head image normalization run [50103999165](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50103999165) completed SUCCESS. Review artifact [17141305704](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/50103999165/artifacts/17141305704). This remains review-only, not image rights approval.
- Current branch head: `b99e295bf1e43d49ed00ed8c20b70c66e21db88e`; 91 commits ahead, 0 behind unchanged production `main` `1839676b3c22fd730c07df63256f8748e64b4bed`.
- The stable Preview alias still points to deployment `dpl_4dTCpQrMmKA2u2Q5qXSULgYAaMRQ` built from old app SHA `91cde54a425ce97bdb19792ced3847d5038a789a`. New API Git deployments fail `git_info_fail` because Vercel's team/account has no GitHub Login Connection / linked project. Attempts did not alter the stable alias.
- Owner action: open [Vercel Account Authentication Settings](https://vercel.com/account/settings/authentication), sign into the Vercel account owning `gramsetu-qa-preview`, connect GitHub account `manish91082-coder`, complete OAuth consent, and ensure the Vercel GitHub App has access to repository `manish91082-coder/manish91082-coder.github.io`. Do not share tokens, passwords or OTPs in chat.
- After authorization: create/reuse the Git-linked preview for `gramsetu-parallel-delivery-20261217`, deploy current HEAD as Preview, verify `backend.js` returns the native Auth implementation, then assign the stable QA alias only after smoke tests pass.
- Neon dev branch remains isolated. Registration intake/review rows = 0. Actual owner OTP/browser login/session restoration and fictional registration E2E remain pending. `main` unchanged; PR #47 draft/unmerged; `production_ready=false`.



## New Git-connected staging Preview — 17 December 2026

GitHub authorization is now active for Vercel team `manish91082-1603`; Vercel resolves the GitHub namespace `manish91082-coder` and the canonical repository. A separate Git-linked Vercel project `gramsetu-marketplace-preview` (`prj_ZVmZKHnX6QPj1g39qA25X4LuExZ9`) was created. It is isolated from the pre-existing `gramsetu-qa-preview` project and from production Pages/main. The project repository root is preserved so GramSetu remains under `/gramsetu/marketplace/`; a first root-directory misconfiguration that exposed the repository-root Ghost Hunter page was corrected before the owner QA alias was assigned.

Current owner QA alias: https://gramsetu-marketplace-preview-manish91082-1603.vercel.app/gramsetu/marketplace/
Producer staging route: https://gramsetu-marketplace-preview-manish91082-1603.vercel.app/gramsetu/marketplace/?gs_backend=staging#/apply/producer

The alias `gramsetu-marketplace-preview-manish91082-1603.vercel.app` is assigned to READY Vercel deployment `dpl_GFcmR8nV2tFryn9CAXLmz5QDCxXT`, built from feature branch `gramsetu-parallel-delivery-20261217`, commit `debe3e7bc2e0c133abb0286a4a4e470b42e1a043`. The deployed Hindi marketplace HTML, `backend.js`, `experience.js`, `styles.css`, product-image manifest and registration schema were independently fetched and returned HTTP 200. Deployed `backend.js` contains native Neon Better Auth APIs (not the Supabase compatibility adapter), the `/gramsetu/marketplace/` path guard, and the exact new staging-origin allowlist.

Neon development branch `br-fancy-credit-bitdm3xt` now includes the exact owner QA origin in Better Auth trusted origins and Data API CORS:
`https://gramsetu-marketplace-preview-manish91082-1603.vercel.app`.
Existing GitHub Pages and historical QA origins were retained; no wildcard origin was added.

Exact feature-head browser QA run `50109457010` and image normalizer run `50109456937` are in progress. Prior native-Auth correction run `50103999294` and normalization run `50103999165` both passed. Do not record the newer runs as passed until terminal. Actual owner OTP delivery, sign-in, session restore/sign-out and one fictional registration RPC test are still pending owner browser action.

PR #47 stays DRAFT / UNMERGED. Current main SHA `1839676b3c22fd730c07df63256f8748e64b4bed` remains untouched; current feature branch is 98 commits ahead and 0 behind. No production Pages domain, production Neon branch, public registration, KYC, payments, orders or fulfilment were activated. `production_ready=false`.


## Owner staging login and Neon session verification — 17 December 2026

The owner completed password login in the isolated GramSetu Producer staging UI. Browser tab content shows the authenticated-session label and `Staging login सफल।`; this matches the owner screenshot. No password or OTP is stored in project files.

**Independent Neon development-branch read-only verification** (`wild-glitter-21378769` / `br-fancy-credit-bitdm3xt`):
- Auth user rows: 2 total; verified user rows: 1.
- Password accounts: 2.
- Sessions: 2 total; active unexpired sessions: 2; sessions created in the last 30 minutes: 2.
- Recent sessions associated with verified users: 2; verified users with a recent session: 1.
- Latest session timestamp: `2026-12-17T17:15:39.467Z`; expiry: `2026-12-24T17:15:39.467Z`.
- Neon Auth logs query returned 0 records in the selected last-hour window; this is not treated as proof of no auth activity.
- Registration intake rows: 0; registration review-event rows: 0.
- Both registration tables have RLS and FORCE RLS enabled.
- `marketplace.submit_registration(p_application_type text, p_form_schema_version text, p_intake_payload jsonb, p_consent_snapshot jsonb, p_idempotency_key uuid)` exists and is SECURITY DEFINER.
- Privilege checks: authenticated EXECUTE = true; anonymous EXECUTE = false.

**Interpretation:** Owner-facing login succeeded and Neon contains an active session associated with a verified test user. A deliberate page reload/sign-out/sign-in cycle remains part of final owner acceptance. The registration RPC has been structurally and privilege-checked but has not received a persisted test intake.

**Next owner step:** On the authenticated Producer form at `https://gramsetu-marketplace-preview-manish91082-1603.vercel.app/gramsetu/marketplace/?gs_backend=staging#/apply/producer`, submit exactly one clearly fictional test application using invented non-identifying details and the explicit staging consent. Do not upload files or real personal, identity, bank or address data. This browser submission tests the actual authenticated token, applicant ownership, idempotency key and restricted RPC path. Afterwards verify intake count = 1, applicant-only reads, reviewer permissions and anonymous/direct-write denials.

**Release boundary:** PR #47 stays draft/unmerged. Production `main` and production Neon were not touched. No real seller, listing, public profile, KYC document, payment or order was activated. `production_ready=false`.


## Producer staging submission RPC schema-cache correction — 17 December 2026

**Owner screenshot error:** `Staging submission नहीं हुआ: Could not find the function public.submit_registration without parameters in the schema cache`.

**Root cause, independently confirmed:**
- Neon development Data API configuration had `db_schemas = ["public"]`.
- The deployed client calls `client.rpc("submit_registration", {p_application_type, p_form_schema_version, p_intake_payload, p_consent_snapshot, p_idempotency_key})` and its `dataApi.options.db.schema` is already set to `marketplace`.
- The real function exists in `marketplace.submit_registration` with arguments `p_application_type text, p_form_schema_version text, p_intake_payload jsonb, p_consent_snapshot jsonb, p_idempotency_key uuid`; it is not a public-schema function.
- Because `marketplace` was absent from the Data API exposed-schema allowlist, the API's PostgREST schema cache could not discover the RPC. This is a server-side Data API schema exposure/cache problem, not an Auth/session failure and not a missing SQL migration.

**Development-branch correction applied:**
- Updated Neon Data API `db_schemas` to `["marketplace","public"]`. The update refreshes the schema cache.
- Preserved `db_anon_role = "anonymous"`, `db_max_rows = 100`, `openapi_mode = "disabled"`, `jwt_role_claim_key = "$.role"`, aggregates enabled, and the exact existing CORS origins.
- Re-read the Data API configuration and confirmed `marketplace` and `public` are now both exposed.
- Re-queried pg_proc: only `marketplace.submit_registration` exists with the expected five named parameters and UUID result. It is SECURITY DEFINER.
- Rechecked privileges: authenticated EXECUTE true; anonymous EXECUTE false.
- Rechecked both intake/review tables: RLS and FORCE RLS enabled.
- Current persisted registration intake count remains 0; review-event count remains 0. No direct writes or synthetic application rows were created.

**Owner retry required:** The browser currently has a failed submission message from the previous request. Reload the Producer staging page to ensure the new PostgREST schema cache is used, confirm the signed-in indicator is present, and click **Staging आवेदन जमा करें** once more. The form's prior draft may remain in the tab; verify its fields before retrying. Use invented non-identifying fictional data only; do not upload documents or enter real address, Aadhaar, PAN, bank or other personal details. The expected result is a staging reference and exactly one intake row. Do not repeatedly click submit if the first request is pending or gives an uncertain response.

**Release boundary:** correction was applied only to Neon development branch `br-fancy-credit-bitdm3xt`. No production Neon branch, GitHub `main`, public registration, KYC, payments, orders or fulfilment were touched. PR #47 remains draft/unmerged and `production_ready=false`.


## Registration wizard: staging draft autosave and test-data toolkit — 17 December 2026

Owner screenshots showed that after a successful Neon login and page reload the five-step Producer form returned to step 1 empty. Root cause: the wizard is freshly generated on route/page render, and there was no local draft persistence or step restoration.

Changes committed:
- Add staging-only, per-Neon-user browser-local draft autosave in versioned localStorage, keyed by exact origin, authenticated user ID, application type and product context.
- Restore field values and current step after login completion, route re-render and browser reload.
- Exclude password, OTP/token, email, phone/mobile/WhatsApp, address, Aadhaar/Aadhaar variants, PAN, bank/account identifiers, document fields and all consent checkboxes from local draft storage. Auth email is repopulated from the active Neon session; fixed staging address placeholder is reapplied.
- Persist the RPC idempotency key alongside unfinished draft state, so a reload/retry after an uncertain network response reuses the same key.
- Keep drafts for up to 14 days. Add a visible staging-only status message, per-step demo fill, all-five-step fictional demo autofill, and an explicit clear-draft action. Demo tools never auto-submit and deliberately leave the three mandatory consent checkboxes unchecked.
- After a successful RPC response, store only a local receipt/reference and suppress accidental duplicate resubmission in that browser. Clear draft only after confirmed successful submission. A failed request preserves values and idempotency key.
- Add Playwright coverage for reload restoration, step restoration, sensitive-field exclusion, all-step demo fill, unchecked consent, and clear-draft behavior.
- This functionality is guarded by the exact staging origin/path/query and is absent from normal public/demo mode.

Drafts are held in this browser profile only; no draft sync to Neon/GitHub/server is performed. Do not enter real personal, identity, financial or address data in staging. User must explicitly check all mandatory consent boxes before submitting.



## Staging registration draft persistence + fictional demo autofill — deployed 17 December 2026

**Owner problem:** Producer form was blank after reload/login although Neon Auth session remained active. Root cause was no draft persistence; the route wizard is re-rendered and its inputs are regenerated.

**Code and safety behavior (feature commit `91f1bc28ea3a029734515fd0063393c38fceeb87`):**
- Staging-only per-user browser-local draft storage, keyed by exact origin, Neon Auth user ID, application type and product context. 14-day expiry.
- Saves non-sensitive field values, current step and RPC idempotency key. Restores them after route re-render, reload and after authenticated session refresh.
- Excludes password, OTP/token, email, phone/mobile/WhatsApp, private address, identity/bank/document and consent values. Auth email is rehydrated from the current Neon session, not written to localStorage. Address field is reset to the fixed non-private staging placeholder.
- Failed submission keeps draft and idempotency key. Confirmed successful submission clears the draft and records only a local non-sensitive reference receipt to prevent an accidental duplicate.
- Adds a staging-only Test Data Toolkit with per-step demo fill, all-five-step autofill and clear-draft controls. The script uses obvious `DEMO TEST ONLY` values, never auto-submits, and never checks mandatory consent boxes.
- Draft restore, account scoping, sensitive-field exclusion, step persistence, demo fill, consent exclusion and clear-draft Playwright test added.
- User data drafts remain in this browser profile only; no server/Neon/GitHub draft sync.

**Deployment:** Git-linked Vercel Preview project `gramsetu-marketplace-preview` (`prj_ZVmZKHnX6QPj1g39qA25X4LuExZ9`). Deployment `dpl_CSVopxFJU6dNJYWuZmgwv8PsaW3g` is READY from exact feature SHA `91f1bc28ea3a029734515fd0063393c38fceeb87`. Stable owner QA alias `https://gramsetu-marketplace-preview-manish91082-1603.vercel.app` is now assigned to it. Live fetch checks: Hindi Producer staging page HTTP 200; `registrations.js` HTTP 200 and contains draft manager + autofill controls; `experience.css` HTTP 200 and contains draft toolkit styles.

**QA as of checkpoint:** Image normalization run `50120227829` = SUCCESS, review-only. Browser QA run `50120227845` remains IN_PROGRESS at `Run published-site acceptance tests`, with no failure reported as of this checkpoint. Do not report this browser run as green until it reaches a terminal SUCCESS. Deployment-specific smoke checks are complete. Stable alias was assigned despite the still-running browser job so the owner can use the feature; revert it to the previous verified deployment `dpl_GFcmR8nV2tFryn9CAXLmz5QDCxXT` if a concrete regression is found.

**Owner next action:** Hard refresh stable staging URL once (Ctrl+Shift+R), confirm login label, then use `सभी 5 चरण Auto-fill` for an entirely fictional test application. Review all fields, step backwards/forwards as needed (autosave is automatic), manually check all three mandatory consent boxes only after review, and submit once. It is not an approved seller profile or commercial onboarding. Do not enter real phone/address/Aadhaar/PAN/bank details or upload documents.

**Release boundary:** PR #47 remains draft/unmerged. Production `main` and production Neon untouched; `production_ready=false`. No public registration, real KYC, profile/listing, payment, order or fulfilment activated.


## Browser QA correction: isolate local draft harness from Neon origin security — 17 December 2026

Browser QA run `50120227845` reported 184 passed and 2 failed. Both failures were the new draft/autofill test on desktop and mobile: the test expected the toolkit panel on local Playwright origin `http://127.0.0.1:4173`, but the application correctly gates the real staging UI to the exact approved Vercel/GitHub origins. The failure is a test-harness origin mismatch, not a runtime failure on the deployed Vercel staging domain.

Correction:
- Added a separate explicit local-only draft QA mode requiring all three: a Playwright-injected `window.__gsRegistrationDraftTestScope`, loopback hostname (`127.0.0.1` or `localhost`), and exact staging query/path.
- This mode renders only the client-side draft/demo toolkit. It does not render Neon Auth controls, does not call `getStagingSession`, does not make `isBackendStagingEnabled()` true, and does not enable the registration RPC.
- Actual backend/auth submission still uses only `isBackendStagingEnabled()` and its exact allow-listed HTTPS origins.
- Playwright now explicitly asserts `isBackendStagingEnabled() === false` on loopback and verifies no Neon Auth/Data API/SDK network requests occur during draft/autofill tests.

The two failing tests were therefore caught by the intended origin guard. They are being rerun after this test-harness isolation correction. Keep stable owner staging alias on the deployed app only; PR #47 remains draft/unmerged; production main and production Neon remain untouched; `production_ready=false`.


## Owner-submitted Producer intake independently verified in Neon — 18 December 2026

Owner screenshot showed staging confirmation reference `865cbc39-0a74-457d-9475-097468697d76`. Read-only verification against Neon project `wild-glitter-21378769`, development branch `marketplace-schema-dev` (`br-fancy-credit-bitdm3xt`), database `neondb` confirmed:
- Exactly one row exists for that reference: application type `PRODUCER`, status `SUBMITTED`, schema `gramsetu-registration/1.2`.
- Applicant user FK resolves to an existing Neon Auth user with verified email.
- Exactly one distinct idempotency key and one intake row; no duplicate record for that idempotency key.
- All three mandatory server consent flags are true and the retained payload consent fields match the consent snapshot.
- One audit event exists: `REGISTRATION_SUBMITTED`.
- No review events, new organisations or seller listings were created by this intake. That is the correct pending-approval boundary.
- Registration intake and review-event tables have RLS enabled and FORCE RLS. Applicant/reviewer SELECT and scoped policies are present. Anonymous role does not exist on this Neon branch; the submit RPC ACL is only owner + authenticated, and is SECURITY DEFINER.
- Sensitive contact values were not copied into this continuity file. The record is the user's fictional staging test, not a production registration.

**Current test correction:** browser run `50122644307` had 184 passed and two failures. The new local draft test had omitted the required `representative_role=SELF` selection before trying to advance step 1. This was a test-fixture mistake: the live form correctly blocked navigation because the required role was missing. Added that field to the fixture and expanded matrix coverage to all five application types (producer, seller, partner, delivery, franchise), including demo autofill, required-step progression, step-5 reload restore, no-consent autoaccept, local-only persistence and zero Neon network calls.

Keep live staging application intact. Do not delete or re-submit it. PR #47 stays draft/unmerged; production main and production Neon unchanged; `production_ready=false`.


## Applicant-owned read-only application status reader — 18 December 2026

The owner-submitted staging intake was independently verified in Neon. A product gap was then identified: after successful intake, the producer workspace still displayed the generic static text "आवेदन जमा नहीं हुआ", so the submitted application was invisible in the applicant workspace.

Implemented on the feature branch:
- Added `listMyRegistrationIntakes()` to the isolated Neon backend. It calls Better Auth getSession, returns no rows when signed out, and performs a read-only Data API query with an explicit `applicant_user_id = session.user.id` filter.
- Only `id, application_type, application_status, form_schema_version, submitted_at` are projected, ordered newest first and limited to 20. No intake payload, consent snapshot, phone, email, address or identity fields are selected. Neon RLS remains the security boundary.
- Added a staging-only "मेरे पंजीकरण आवेदन" panel to Producer, Seller, Partner/Delivery and Franchise workspaces. It shows only the matching account's reference, type, submitted time and status. It is hidden in normal public/demo mode.
- Producer dashboard registration status now uses the read-only application record rather than saying an application was never submitted.
- Login/logout/session changes invalidate the in-memory list; successful submit triggers a refresh. Manual refresh is read-only.
- No status mutation, reviewer decision, organisation creation, profile creation, listing, payment or order path is added.
- Operations verification remains simulation-only because this development branch has no active platform reviewer role assignments. No role was granted and no application status was changed.
- Added Playwright contract checks for minimal projection, explicit applicant filter, staging-only panel and absence of payload projection.

Screenshot reference `865cbc39-0a74-457d-9475-097468697d76` remains exactly one `PRODUCER / SUBMITTED` intake in Neon development branch `marketplace-schema-dev`. Applicant email is verified, mandatory consent snapshot/payload match, one audit event is present. Phone/WhatsApp are null and private street address is not stored. The retained application text is clearly DEMO/TEST-only. Totals: 1 intake, 0 review events, 0 organisations, 0 producer profiles, 0 seller listings.

Production main and production Neon are untouched. PR #47 remains draft/unmerged; `production_ready=false`.


## Account-switch race hardening for the applicant status cache — 18 December 2026

After the full owner-status feature suite passed (190 Chromium and 6 WebKit), an additional security review identified a timing edge: an in-flight status read could resolve after sign-out/account-switch and repopulate a previous user's rows in the browser cache. The underlying query already uses the authenticated user filter and Neon RLS, but the client cache also needs session-generation fencing.

Correction:
- Added a monotonically increasing `stagingApplicationsRequestToken`. Each session change invalidates all earlier query results; stale responses/failures/finalizers may no longer update UI state.
- Each request captures the expected Neon user ID before the query and checks both the current active user ID and returned session user ID before applying results.
- If there is no active staging user, the client clears the application cache and does not issue the status query.
- Sign-out now dispatches the session-change invalidation immediately after clearing the client user scope, before the follow-up auth-session refresh can fail or return.
- Extended the E2E contract test to enforce request-token invalidation and user-ID matching.

This patch changes only the client-side read-only status cache lifecycle; it does not change any database record, permission, role, status, production resource or submitted application. New exact-head browser and image QA required before promoting the stable staging alias.


## MP district/block dependency rendering fix — 18 December 2026

The previous browser QA run `50130639406` completed SUCCESS, but Playwright reported one first-attempt mobile failure in the all-five-role matrix; retry passed. Artifact inspection exposed the specific problem: Partner step 3 had Ujjain selected but the required `block_or_tehsil` selector contained only its placeholder. This could prevent a real applicant from progressing if the public form rendered before the official MP administrative master completed loading.

Root cause:
- `app.js` fires `gramsetu:catalogue-ready` when the catalogue loads.
- `experience.js` could render the public registration wizard as soon as the catalogue was ready, while the independent `mp-administrative-master-v1.json` request was still pending.
- `renderPublicRegistration()` cached its rendered key using only application type and product id. When the LGD master later loaded, the same key caused an early return, so the existing form never rebuilt its district-dependent block options.
- The LGD master is correct: 55 districts, 313 blocks, 445 sub-districts; Ujjain has 6 blocks (Badnagar, Ghatiya, Khacharod, Mahidpur, Tarana, Ujjain).

Fix:
- Public registration now renders a deterministic loading state and does not construct the form until the validated MP master is ready. If the master fetch fails, the form remains safely blocked and shows a retry action; it never silently presents an empty required block list.
- Producer, Seller, Partner/Delivery and Franchise workspace application routes also show the same master-data gate until the LGD data is available.
- The public form render key now includes the master schema version, preventing stale rendered forms when the administrative master changes.
- Added Playwright regression that deliberately delays the MP master request, verifies the wizard is not rendered while pending, then confirms the six Ujjain block options and a successful block selection.

This preserves the applicant's previously submitted Neon record and only fixes future registration rendering. It does not relax required-field validation or permit free-text/unchecked administrative geography.


## MP master gate E2E step-visibility correction — 18 December 2026

Browser run `50132986213` on exact feature head `465d41a4b68e0e7bcbca1145a5824622d27b7ce3` failed in two test cases after the MP administrative-master gate was added. The failure logs show Playwright attempted to select the Partner `block_or_tehsil` control and the Partner step-4 vehicle checkbox while their wizard panels were hidden. The application correctly keeps steps 2–5 hidden until the applicant advances.

Corrections committed to the test suite:
- Added `advanceRegistrationStep(form, step)`, which verifies the visible step before filling and asserts that the Next action actually advances to the next step.
- The delayed MP master regression now completes steps 1 and 2 before checking the step-3 Ujjain district/block/sub-district controls.
- The generic form filler preserves the preselected valid Ujjain district rather than changing it to the alphabetically first district during the same fill cycle as dependent child selectors.
- Dependent LGD child selectors wait until their official option list is populated before selecting.
- Partner vehicle-type and service-district tests now assert step transitions and visibility before interacting with step-4 controls.
- These changes are in the E2E harness only; no production application code, database row, access policy, user session, application status or image asset is mutated by this correction.

The MP master data remains 55 districts, 313 blocks and 445 sub-districts; Ujjain's six block options remain Badnagar, Ghatiya, Khacharod, Mahidpur, Tarana and Ujjain. Browser rerun is pending on the new exact feature head. Image normalizer run `50132986166` succeeded. Production remains untouched; PR #47 remains draft/unmerged and `production_ready=false`.
