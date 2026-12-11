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