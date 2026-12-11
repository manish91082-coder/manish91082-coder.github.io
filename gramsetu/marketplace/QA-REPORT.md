# GramSetu Marketplace UI QA Report

**Date:** 11 December 2026  
**Branch:** \`gramsetu-marketplace-foundation\`  
**Scope:** first consumer discovery slice and v0.5 catalogue asset

## Verified

- Catalogue JSON parsed successfully: 1,197 records, 16 categories, 55 district-directory entries.
- All catalogue IDs are unique.
- All 1,197 seed rows have \`seller_verified=false\`.
- All 1,197 rows have seller quote / price pending states; no seed price was converted into a live offer.
- All rows retain their source record type and origin/evidence/source metadata where provided.
- JavaScript compile/syntax check: PASS.
- CSS brace-balance check: PASS.
- HTML document, stylesheet and module references: PASS.
- Runtime DOM-harness checks: initial 24-card page; category filter (125 craft references); search; exact Ujjain district filter (15 rows); pagination to 48; product detail dialog with source link; SHG tile navigation to producer section: PASS.
- The UI explicitly shows verification/pending states. No purchase, payment, live stock, login, delivery or franchise application is enabled.

## Test boundary

These are source-level checks and a mocked DOM/runtime harness, not a real Chromium/WebKit browser E2E run, accessibility audit, mobile device lab, API integration test, penetration test, or production smoke test. No claim of production readiness is made.

## Known gaps before a public pilot

1. No live API, secure identity/RBAC/RLS, seller verification or producer-origin evidence workflow.
2. No verified exact-SKU product imagery; current catalogue cards use non-photographic category glyphs.
3. No live seller price, inventory, serviceability, cart, checkout, payment/COD, order tracking, refund or return process.
4. No actual producer/partner/franchise registration or operations workspace.
5. No AI runtime or workflow automation is connected yet.
6. No real-browser E2E, accessibility, security, load, backup/restore or end-to-end business transaction verification.

## Release state

**Prototype milestone only. Not ready to accept real customer orders or money.**

---

## Frontend experience v1.0 QA checkpoint — 11 December 2026

**Branch:** \`gramsetu-marketplace-foundation\`  
**Scope:** full responsive, Hindi-first, multi-role UI experience; no backend integration.

### Verified source/data integrity
- Catalogue JSON parses: 1,197 records, 16 category definitions, 55 district directory entries.
- Product-browsing sections contain 1,196 records across the three divisions: 921 Village-Origin, 100 Local Special Foods and 175 Arts/Crafts/Handloom.
- One \`services\` reference record is intentionally not placed in a product division.
- All source-seed records remain unverified; all seller verification fields are false and prices remain quote-pending.
- Product cards do not render the dataset's AI concept or generic category image references as actual seller product photographs.
- All 55 district names map to a regional cultural UI theme.

### Static checks
- JavaScript syntax: PASS.
- Service-worker JavaScript syntax: PASS.
- CSS brace balance: PASS.
- Hindi document language tag and responsive viewport: PASS.
- PWA manifest JSON parse: PASS.
- Service-worker registration: PRESENT.
- All internal route patterns found in the app map to implemented route families; no placeholder dead route discovered.

### Mock runtime / route tests
- 58 representative routes rendered, 58/58 without the not-found page.
- Tested Home; all three divisions; search; district index; district detail; product detail; customer, producer, seller, partner, franchise and operations dashboards; producer application; AI centre; help and policy routes.
- Link scan across rendered route outputs: 2,430 internal links examined, 213 unique route targets; no unresolved target pattern found.
- The franchise workspace application route displays a franchise form, not the producer form.
- District selector changes the regional colour/pattern skin; this is a visual preference, not proof of delivery availability.
- Voice input uses browser Web Speech API when available and reports a clear fallback when unsupported.
- Keyboard shortcuts and page read-out controls are present.

### Important test limits
- This was source/static validation plus a mocked DOM route harness, not a full Chromium/WebKit browser, actual Android/iOS device lab, screen-reader audit, accessibility conformance test, penetration test, payment test or real customer transaction.
- The UI is a front-end demonstration only. Forms do not contact an API; no real account, seller, order, payment, delivery or notification is created.
- GitHub Pages publication and real URL availability are a separate release gate, not covered by these source-level tests.

### Release state
**Frontend preview candidate. Not a live commercial marketplace and must not accept real orders or money.**
