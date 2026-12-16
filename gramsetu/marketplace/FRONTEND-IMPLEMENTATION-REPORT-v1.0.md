# GramSetu Frontend Implementation Report v1.0

**Date:** 11 December 2026  
**Version:** 1.0.0  
**Branch:** \`gramsetu-marketplace-foundation\`  
**Workspace:** \`gramsetu/marketplace/\`  
**Release class:** static, read-only product experience preview

## Product experience delivered

The frontend implements the three owner-approved customer-facing divisions:
1. Village-Origin Products: agricultural and non-agricultural village products, with actual village activity as an evidence requirement.
2. MP Local Special Foods: locality-specific foods from villages, towns and cities; rural origin is not required.
3. MP Arts, Crafts & Handloom: MP-wide makers and artisans from village, town or city.

The divisions have distinct navigation cards, tones and catalogue views. They share one underlying seed record identity and do not clone stock or orders.

## Page and workspace inventory

### Public discovery
- Home and product division entry.
- Village-origin browse and category facets.
- MP local-special-food browse and category facets.
- Arts, crafts and handloom browse and category facets.
- Global search, district directory, district detail pages and product reference detail.
- Producer network, verification explainer, franchise explainer and application routes.
- About, help, safety/policy and AI assistance routes.

### Role dashboards and nested pages
- Customer: overview, orders, wishlist, addresses, support.
- Producer: overview, profile, application, products, orders, settlements, verification.
- Seller: overview, products, add product, inventory, orders, delivery area, billing.
- Local partner: overview, tasks, service coverage, deliveries, settlement, training.
- Franchise: overview, territories, application, operations, billing, training.
- Operations: overview, verification, catalogue, orders, logistics, finance, partners, AI, audit.

## Interaction design
- Hash-based client routing. All primary page navigation is internal and does not require a framework/build pipeline.
- Search by product, locality, district and source text.
- District filters and local-theme preference for role dashboards.
- Responsive desktop/tablet/mobile layout and a five-action mobile bottom navigation.
- Browser voice recognition with Hindi locale when supported; typed search stays available as fallback.
- Speech read-out uses browser speech synthesis where supported.
- Visible keyboard help; / and Ctrl/Cmd+K focus search; Alt+1 through Alt+5 navigate the common areas; Tab/Shift+Tab/Enter follow standard accessible navigation.
- Demo application forms make the workflow visible but do not send or store personal information.
- Product reference details show source/evidence notes and explicitly withhold live pricing/cart until the true offer is verified.
- AI centre exposes intended capabilities and only performs simple local navigation/search in this preview; it does not call a live model.

## Cultural visual system

The base palette follows the GramSetu v1.0 tokens:
- Constitution Blue #173F6B
- Forest Green #176B45
- Leaf Green #55A66B
- Saffron #E99A32
- Ivory #FFFDF7
- Soft Neutral #F3F6F4
- Charcoal #1C2B31
- Muted Grey #65747B
- Food accent #B85B35
- Arts/Craft accent #7656A5

Division-specific visual accents distinguish village products, local foods and craft/handloom. District selection applies a regional UI skin across workspaces. The patterns are contemporary design interpretations inspired by regional colour/material/geometry, not reproductions or claims that a product is a verified traditional artefact.

Cultural references guiding the direction include MP Tourism descriptions of Chanderi, Maheshwari, Bagh and Nandna prints, Zardozi, Dhokra, Gond and Bhil forms. GI claims remain a separate legal/data-verification process and are not inferred from the visual theme.

## Product-data treatment
The v0.5 catalogue has 1,197 seed records, 16 category definitions and 55 district references. Three product browse divisions expose 1,196 product-related references; the single service-only reference remains outside the product shop. Catalogue images with generated-concept, category-reference or product-type-only status are not presented as seller product photos. Product cards use category icon artwork until rights-cleared exact-SKU assets are available.

## Technology
- HTML5 application shell.
- CSS custom-property design system and responsive breakpoints.
- Vanilla JavaScript SPA router and delegated interaction handling.
- JSON catalogue served as a static reference asset.
- Web App Manifest and service worker for PWA shell/offline static assets.
- Browser Web Speech API for voice input/read-out where available.
- No external JavaScript runtime framework, paid map SDK, payment client or AI provider dependency.

## What is intentionally not connected
- Authentication, user registration and server-side role enforcement.
- Producer/seller onboarding API, KYC, evidence uploads or moderation.
- Product publication, current seller prices or stock.
- Cart, checkout, payment, COD, invoicing, refunds or settlement.
- Courier booking, local delivery, partner assignment or tracking.
- Email, SMS, WhatsApp, voice/IVR provider integrations.
- Live AI model adapter, automation worker or AI approvals.
- Real personal data, file upload storage or production APIs.

The preview must not accept real personal documents, real payment details or real customer orders.

## Next engineering sequence
1. Publish the static preview at the separate GitHub Pages subpath while preserving \`gramsetu/index.html\`.
2. Run actual Chromium desktop/mobile smoke tests against the published URL.
3. Fix visual/accessibility defects and test keyboard/screen-reader flows.
4. Update the data dictionary and isolated migration 0005 for product division, discovery channels, locality scope, source registry and consent states.
5. Implement authenticated producer/seller onboarding and verifier API.
6. Continue through one secure order-to-fulfilment vertical slice; keep checkout disabled until all safety, legal and operational gates pass.


## Published image coverage and information-density release — 14 December 2026

PR #11 merged to main as `36218cdd2bf87068f0d0e3a1d2b81f826e887d24`. GitHub Pages deployment 49245405262 succeeded. Exact main-source browser QA 49245407594 and live Pages browser QA 49245407674 each passed 114/114 Desktop + Mobile Chromium executions (57 scenarios per environment). Source and live Axe audits each covered 19 routes on Desktop and 19 on Mobile with zero violations.

The public catalogue has 1,196 product records (one service-only record is excluded from product search). Every public product now has a visible image candidate: 149 exact-SKU preview candidates with brand and product-form metadata QA PASS, and 1,047 category/division reference images. There are zero products without an image candidate. All 149 distinct indexed image assets are precached and available offline; catalogue JSON refresh remains network-first with offline fallback.

The storefront now uses six/eight/nine product columns at 1366/1920/2560px, two product columns at 390/360px, a compact mobile three-image discovery strip, visible mobile search and no horizontal overflow. These are Chromium browser results; physical-device and Safari/WebKit acceptance remains separate.

Image licensing boundary is unchanged: rights-cleared = 0, seller-photo-verified = 0, production-eligible = 0. Category references are not exact SKU photos. Frontend forms/workspaces remain previews; no authentication, server persistence, checkout, payments or fulfilment is connected. `production_ready=false`.


## Final marketplace space-efficiency and image-integrity release — 14 December 2026

PR #14 delivered the compact whole-marketplace hierarchy and PR #15 delivered the final image-decode quarantine. Main SHA `b46ea5c551e20f3f8f86062573dc4233ffdbcc35`; Pages deployment 49354413731 SUCCESS; main-source QA 49354418360 124/124; live Pages QA 49354418428 124/124. Axe: 19 routes on Desktop and Mobile in both environments, zero violations.

The final layout uses one editorial three-division image stage, text-first division cards, compact trust/navigation and category plus six source-backed product discovery earlier; 6/8/9 desktop grid columns and 2 mobile columns, visible search and no horizontal overflow. Public catalogue: 1,196 records = 104 exact-SKU QA previews + 3 manual relevance previews + 1,081 category references + 8 generated illustrations; zero image candidate gaps. 108 active image paths and 45 quarantined decode-failed originals. Rights-cleared, seller-photo-verified and production-eligible remain zero.

Automated frontend release is complete. Remaining: owner-led P2-004 device/WebKit/accessibility review. Backend/authentication/secure intake, seller verification and live commerce are not connected. `production_ready=false`.


## Frontend continuation checkpoint — 15 December 2026

Main is now `2442febc23d3faffbe119134ab8e2f9a9b3cc92f` after PR #32. Exact main source QA run 49570945076 passed 150/150 Desktop + Mobile tests (artifact 16896600117); Pages deployment run 49570939644 succeeded; exact deployed Live Pages run 49570945079 passed 18/18 critical-path tests (artifact 16896012333).

FE-04 Producer/Seller is merged in PR #30. FE-05 Partner/Delivery + Franchise is merged in PR #32. FE-06 Operations/Admin shared journey is the active feature-branch increment: schema 1.4, shared review ID DEMO-OPS-REVIEW-001, evidence request / human hold / reviewed-not-approved actions, audit timeline, explicit Operations gate, and stale review invalidation after Producer edits. It remains branch-only pending exact-head QA, PR merge and deployment verification.

FE-06 does not complete the full frontend. FE-07 route/control certification (17 routes, 47 tabs, five registration journeys), FE-08 accessibility/real-world conditions and FE-09 owner acceptance remain open. No backend or real transaction work is authorised; `production_ready=false`.


## FE-06 Operations/Admin shared journey release — 15 December 2026

PR #33 merged to main as `288f0c66808bea222e4b38cf94735551b7785980`. The exact PR head passed 150/150 Desktop + Mobile Chromium tests (run 49582786906; artifact 16901307425). Exact-main source QA passed 150/150 (run 49584061301; artifact 16900463842). GitHub Pages deployment succeeded on the exact merge SHA (run 49584057196). Live Pages Desktop + Mobile critical-path QA passed 18/18 (run 49584061191; artifact 16900552915).

The shared demo journey schema is 1.4. Operations review `DEMO-OPS-REVIEW-001` links to `DEMO-JOURNEY-001` and renders the Producer draft/evidence references, Seller disposition, Partner task/coverage, Franchise request and audit timeline. Evidence request, human hold and checklist-reviewed-not-approved states are session-only. Customer progression is gated on the Operations disposition; Producer revisions invalidate stale Seller/Operations decisions. No production approval, KYC, listing, territory allocation, agreement, notification, database write or real transaction is performed.

## FE-07 route/control certification — active branch

Active branch: `gramsetu-fe07-route-control-cert-v1`, based on main `288f0c66808bea222e4b38cf94735551b7785980`. Added work includes an inspect-all-controls matrix across 47 workspace tabs, Axe WCAG 2.1 A/AA coverage for all 47 tabs plus the existing public/registration/product routes, explicit accessible-name/action/link/form-label checks, mobile form controls at 16px and 44px minimum height, larger mobile actions, focus-visible treatment and reduced-motion behavior. This branch's exact-head QA is pending; no pass is claimed until the full Desktop + Mobile workflow completes.

## Remaining first-milestone gates

FE-08 still requires offline/slow-network, error/recovery, contrast, keyboard/focus, screen-reader, Devanagari, physical Android/iOS and WebKit/Safari acceptance. FE-09 requires owner-led task walkthrough and sign-off against FE-G01..FE-G14. Frontend completion is not yet accepted; `production_ready=false`. Backend, auth, payment and real commerce remain blocked.


## Frontend release checkpoint — 16 December 2026

**Current main:** `2d5dbd50797a4137d782c0c2cc7df3db0086e83f`  
**Live:** https://manish91082-coder.github.io/gramsetu/marketplace/

PR #38 adds the public Producer/Seller directory and profile-detail surface with honest empty/not-published states, private local-draft non-disclosure, and deterministic scoped role-demo resets. PR #39 adds deployed-origin smoke coverage for those profile routes and reset isolation.

Exact release evidence:
- PR #38 full Desktop/Mobile Chromium + WebKit: run [49696151953](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49696151953), 174 Chromium + 6 WebKit passed; artifact [16952168649](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49696151953/artifacts/16952168649).
- PR #39 live-smoke coverage change: run [49701606379](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49701606379), 174 Chromium + 6 WebKit passed; artifact [16956126066](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49701606379/artifacts/16956126066).
- Exact-main full source QA: run [49702760183](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702760183), 174 Chromium Desktop/Mobile + 6 WebKit passed; artifact [16956186816](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702760183/artifacts/16956186816).
- Exact-SHA Pages deployment: run [49702756976](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702756976), SUCCESS.
- Exact-deployed Live Pages QA: run [49702760152](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702760152), 28/28 Desktop/Mobile passed; artifact [16955489587](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/49702760152/artifacts/16955489587).

The frontend now covers 20 public/dynamic route families, 6 workspaces, 47 workspace tabs and five registration journeys. The defined primary cross-role journey is session-only and connected across all six workspace roles. Generic roleDemo/opsDemo fixtures remain separately synthetic by design; their scoped reset/replay preserves the shared journey and Customer cart.

No real public Producer/Seller profiles are currently published. The directory/detail routes remain empty/not-published until real consent, identity/authority verification and human publication approval exist. Never expose local drafts or fabricate public profiles.

**Remaining owner acceptance:** physical Android/iOS walkthroughs, TalkBack/VoiceOver or equivalent, keyboard/focus, contrast, Devanagari and real task clarity. Complete [OWNER-ACCEPTANCE-CHECKLIST-v1.0.md](./OWNER-ACCEPTANCE-CHECKLIST-v1.0.md). All commerce state remains session-only. `completion_accepted=false` until owner FE-G13/FE-G14 acceptance; `production_ready=false`.
