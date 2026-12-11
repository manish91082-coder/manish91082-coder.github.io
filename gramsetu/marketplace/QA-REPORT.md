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


---

## P2-003 public-site Chromium acceptance — 11 December 2026

**Public preview:** https://manish91082-coder.github.io/gramsetu/marketplace/  
**Tested source commit:** `fd5a050267876799e50604aaceb270dde90f7f35`  
**GitHub Actions run:** [48813077713](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48813077713)  
**Result:** **14/14 passed, 0 failed**  
**Browser projects:** Desktop Chromium (1365 × 900) and mobile Chromium emulation (390 × 844).

### Browser-verified

- Public app shell rendered in both browser projects.
- HTTP 200 verified for `index.html`, `styles.css`, `app.js`, `catalogue-v0.5.json`, `manifest.webmanifest`, `icon.svg` and `sw.js`.
- Catalogue integrity in the browser: 1,197 records, 1,197 unique IDs, 16 categories and 55 district entries.
- PWA manifest parsed, and service worker registered under the `/gramsetu/marketplace/` scope.
- The 58-route acceptance matrix passed on desktop and mobile: all three product divisions plus all 55 district detail routes.
- All six role workspaces rendered: customer, producer, seller, local partner, franchise and operations.
- Producer, partner and franchise forms displayed local demo confirmation and explicitly reported that no information was sent to a server.
- Desktop `/` search shortcut passed.
- Mobile layout horizontal overflow check passed (maximum allowed delta: 1 CSS pixel).
- AI assistance, help, verification, about, policies, workspaces, producer network, franchise and district index pages rendered.
- Automated Axe scans executed on Home, producer application and customer workspace screens; scan evidence was attached to the Playwright report.

### Evidence

The Actions artifact is named `gramsetu-marketplace-browser-qa` (artifact ID `16536609120`). It contains the Playwright HTML report and is retained by GitHub until 25 December 2026.

### Remaining release gates

- Review the Axe findings and complete manual screen-reader, keyboard-focus, colour-contrast, reduced-motion, Devanagari and touch-target checks.
- Verify on physical Android/iOS devices and a WebKit/Safari browser; the current mobile result is Chromium device emulation, not a physical-device certification.
- Run security/privacy, API/RBAC/RLS, load, backup/restore and end-to-end business transaction tests after backend implementation.
- Keep real login, server-side applications, seller verification, inventory, cart, checkout, payments, courier and AI integrations disabled until their independent gates pass.

**Conclusion:** Public static frontend preview and Chromium desktop/mobile acceptance are verified. This is not production readiness and must not accept live orders or money.


---

## Experience v2 populated product simulation — 11 December 2026

**Branch:** `gramsetu-marketplace-experience-v2`  
**Verified source commit:** `fb8a8f02c1f7ceb10abf18b24eabc781845a17fc`  
**GitHub Actions:** [Run 48817888788](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48817888788)  
**Result:** **22/22 passed, 0 failed** across Desktop Chromium and Mobile Chromium emulation.  
**Artifact:** [Playwright report (16540417985)](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/48817888788/artifacts/16540417985)

### Experience additions

- New `experience.css` and `experience.js` add a richer responsive product-simulation layer while retaining the approved v1.0 tokens and 55-district themes.
- All six role workspaces have populated subpages: Customer, Producer, Seller, Local Partner, Franchise and Operations.
- Operations includes Image QA / Preview Only and Design / Settings tabs.
- Every workspace tab renders a role-specific experience with checklists, tables, forms, workflow timelines, quick actions and explicit demo states.
- Ujjain is the safe default district and dropdowns have an immediately usable selected option.
- Dashboard, utility and mobile navigation retain access to the workspace routes.
- Demo form actions return local-only preview confirmations; they do not send data to a backend or create a real application/order.

### Image evidence and restrictions

- 28 SKU-matched WebP candidates were loaded in the Operations image-review gallery and all 28 files were browser-verified as loaded.
- Their source manifest still says `rights_status=PENDING_REVIEW`; human-approved = 0 and production-eligible = 0.
- They remain preview-only in Operations. No asset was promoted to public consumer product photography, advertising or a live listing.
- Each preview exposes SKU, batch, dimensions, SHA-256 and the rights warning.

### Browser coverage

- 22/22 tests passed, including the 58-route matrix, all six workspaces, every role tab, default dropdown values, local-only forms, 28 image assets, regional utility navigation, desktop keyboard access, mobile overflow and Axe scan execution on three screens.
- The 58-route matrix covers the three divisions and all 55 district detail routes.
- The test workflow serves the checked-out branch with a local Pages mirror. It does not claim the branch is already deployed to the public URL.

### Release state

**Experience v2 branch acceptance PASS. PR review and merge to main are the next gate.** The UI remains a frontend simulation. Authentication, actual server submissions, verified seller activation, live prices/stock, orders, cart/checkout, payments, courier, real AI and franchise financials remain disabled. Manual accessibility review, physical-device/WebKit testing and production security/business validation remain open.
