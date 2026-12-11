# GramSetu Experience v2 — Implementation and Release Plan

**Workstream:** Consumer marketplace frontend  
**Branch:** `gramsetu-marketplace-experience-v2`  
**Base:** `main` at `c5f6cd1f1a60fb9e7a7b0c22d60ca0b6341fbc4f`  
**Target:** Production-style, populated, mobile-first interactive frontend simulation before backend work.

## Product styling baseline

The experience retains the owner's approved v1.0 design tokens and their roles: Constitution Blue `#173F6B`, Forest Green `#176B45`, Leaf Green `#55A66B`, Saffron `#E99A32`, Ivory `#FFFDF7`, Soft Neutral `#F3F6F4`, Charcoal `#1C2B31`, Muted Grey `#65747B`, Food Accent `#B85B35`, Arts/Craft Accent `#7656A5`. Regional themes remain district-sensitive and are not used as authenticity or serviceability claims.

## Experience v2 implementation

- Added `experience.css` for responsive information density, role workspaces, tables, progress/checklists, forms, image review cards, modals, action buttons and reduced-motion support.
- Added `experience.js` as the marketplace entry module; it imports the existing router/application and enhances its workspace route screens.
- Extended Operations with `media-review` and `system` tabs.
- Replaced empty dashboard placeholder experiences with role-specific populated UI views:
  - Customer: orders lifecycle, wishlists/reference suggestions, area form, support.
  - Producer: onboarding, profile, products, orders, settlement and verification.
  - Seller: listings, product draft, inventory, orders, service area and billing.
  - Partner: tasks, coverage, delivery, settlement and training.
  - Franchise: six-level territory model, application, operations, billing gates and training.
  - Operations: overview, seller/origin review, catalogue, image QA review, orders, logistics, finance, partners, AI, audit and design settings.
- Select controls use usable defaults; Ujjain is the starting district. Personal identity, banking and customer address data are not prefilled.
- All demo actions show local preview results only; no backend request or real operational record is created.

## Image policy and current evidence

The current QA-pass manifest has **28 exact-SKU-matched visual candidates**. Every item has `rights_status=PENDING_REVIEW`. Human-approved = 0 and production-eligible = 0.

The candidates are loaded only in Operations > Image QA / Preview Only with visible SKU, batch, dimensions, SHA-256 and rights warnings. No image is used on a consumer listing or advertisement. They remain in the existing `gramsetu/qa-pass-images/` directory and are referenced without moving or altering the image stream.

## Browser release gates

1. All 6 role workspaces and every role tab open non-empty, role-specific pages.
2. Three division routes and 55 district routes continue to pass.
3. Form default values, local-only submit result and navigation actions work.
4. All 28 image-review assets load in desktop and mobile Chromium; their rights warnings remain visible.
5. Mobile width/scroll and desktop shortcut checks pass.
6. Axe scans run and findings are reviewed; manual contrast, screen-reader, focus, reduced-motion and touch-target work remains separately tracked.
7. GitHub Actions tests the checked-out branch via a local GitHub Pages mirror, not the old deployed `main` site.
8. Only after branch acceptance: PR diff review, merge, GitHub Pages deployment/public URL smoke.

## Explicitly not in this frontend release

Authentication, server-side producer submission, KYC/document upload, approved sellers, live prices, real stock, cart/checkout, payment/COD, orders, refunds, courier dispatch, serviceability promises, franchise contracts and connected AI services remain disabled until backend, security, privacy, legal and operational gates are implemented and tested.

## Verified branch acceptance — 11 December 2026

- Source commit: `fb8a8f02c1f7ceb10abf18b24eabc781845a17fc`.
- GitHub Actions run `48817888788`: **22/22 passed** across desktop and mobile Chromium.
- Coverage: 58 route matrix, all role tabs, 28/28 image-review WebPs loaded, form defaults/local-only preview, utility navigation, mobile overflow, desktop keyboard shortcut and automated Axe scan execution.
- Artifact: `gramsetu-marketplace-browser-qa`, ID `16540417985`.
- Fixed during browser QA: mobile utility nav visibility; dashboard heading locator; Operations Catalogue table row/cell contract.
- Branch is ready for cross-stream diff review and PR to `main`; not yet deployed publicly.

**Next:** open PR to `main`, ensure only marketplace paths and the existing browser QA workflow are changed, run tests on the PR/main commit, merge after green, then verify the public GitHub Pages URL and deploy output. Afterwards continue manual accessibility / physical device acceptance.

**Release state:** Experience v2 branch acceptance PASS; PR/main deployment pending. Do not set `production_ready=true`.
