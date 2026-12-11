# GramSetu Marketplace Workspace

This directory is the dedicated consumer marketplace application workspace. It must remain separate from the existing image-operations dashboard at **gramsetu/index.html**.

## Product boundary

GramSetu is a Madhya Pradesh-first, three-division commerce ecosystem: (1) Village-Origin Products, (2) MP Local Special Foods from villages, towns and cities, and (3) MP Arts, Crafts & Handloom from across the state. These divisions share one catalogue/SKU, seller, stock, orders, fulfilment and AI/operations foundation.

**Primary consumer action:** discover an eligible MP village-origin product, inspect verified maker/origin and product details, check serviceability and place a real order.

## Current workspace state

- Status: foundation / source recovery.
- No production checkout.
- No real seller accounts, live inventory, customer addresses, payment collection or delivery.
- Catalogue seeds are discovery records only.
- The source prototype is browser-local and must not be exposed as an operational store.
- **gramsetu/index.html** remains the image-operations dashboard and must not be replaced.

## Canonical project files

- **../PROJECT-MASTER-CONTINUITY.md**: project constitution, phases and release gates.
- **../PROJECT-MASTER-STATUS.json**: project-wide machine-readable status.
- **../NEXT-EXECUTION-1000-IMAGE-PLAN.md**: separate image-preview workstream.
- **SOURCE-RECOVERY.md**: recovered prototype and catalogue lineage.
- **PRODUCT-DATA-MODEL.md**: entity, state, transaction, access and AI design.

## Design system baseline — proposed v1.0 tokens

Use Hindi-first language with familiar English technical terms and a lightweight, mobile-first responsive PWA. The visual direction is trustworthy Madhya Pradesh origin, contemporary Indian commerce and rural enterprise.

| Token | HEX | Use |
|---|---|---|
| Constitution Blue | #173F6B | Trust, navigation, headings |
| Forest Green | #176B45 | Primary actions, producer/origin |
| Leaf Green | #55A66B | Positive/supporting accents |
| Saffron / Warm Gold | #E99A32 | Restrained discovery highlight |
| Ivory | #FFFDF7 | Main canvas |
| Soft Neutral | #F3F6F4 | Cards and page surfaces |
| Charcoal | #1C2B31 | Body text |
| Muted Grey | #65747B | Secondary text |
| Food Accent | #B85B35 | Small food-section accents |
| Arts/Craft Accent | #7656A5 | Small craft-section accents |

Use mostly ivory/neutral surfaces, forest green and constitution blue as brand anchors, and restrained saffron. Category accents are navigation identifiers, not verification badges. Validate contrast/accessibility before release. The current generated homepage concept is a visual reference, not approved final copy.

## Three product divisions

1. **Village-Origin Products:** agricultural and non-agricultural items actually grown/made/processed/packed in MP villages by eligible individuals or organisations.
2. **MP Local Special Foods:** locality-specific food specialities from villages, towns and cities; local authenticity is evidenced separately and rural origin is not mandatory.
3. **MP Arts, Crafts & Handloom:** art forms, crafts, handicrafts and handloom from anywhere in Madhya Pradesh; village origin is not mandatory.

One canonical SKU/listing may surface in multiple approved discovery channels, but it must never duplicate stock or order accounting. See the project-level Product Architecture v1.0 document for the complete category, source, Day-Zero, revenue, franchise, AI, legal and execution contract.

## Development guardrails

1. No product can enter live checkout until seller, village origin, product details, compliance, price, stock, fulfilment coverage and image rights are verified.
2. Do not display invented prices, discounts, stock, ratings, reviews, seller names, testimonials, delivery promises, franchise fees or earnings.
3. Keep seed records visibly distinct from approved live listings.
4. Keep real customer and seller personal data server-side. Never store it in browser localStorage.
5. AI outputs remain suggestions until verified; consequential approvals require a human reviewer.
6. Every order, payment, refund and settlement must be auditable and idempotent.
7. Every branch and deployment must be tested; a static success page is not a transaction-ready marketplace.


## Frontend experience v1.0

- Hindi-first responsive public website with keyboard and browser-native voice search.
- Home, three division landing/browse pages, category filters, search, 55 district pages and source-record product details.
- Customer, producer, seller, local partner, franchise and operations workspaces with nested pages.
- Visible AI assistance centre, keyboard shortcut help and speech read-out where the browser supports it.
- District-specific regional visual skins across workspaces; selected district is saved only as a non-sensitive interface preference.
- PWA manifest and conservative service-worker cache for static UI files and the catalogue after it is first fetched.
- Product reference cards deliberately use category illustrations rather than unverified exact-SKU seller photographs.

### Routes
- \`/#/\` Home
- \`/#/browse/village-origin\`, \`/#/browse/local-food\`, \`/#/browse/arts-crafts\`
- \`/#/districts\`, \`/#/district?name=...\`, \`/#/product/...\`, \`/#/search?q=...\`
- \`/#/producers\`, \`/#/verification\`, \`/#/franchise\`, \`/#/apply/producer\`, \`/#/apply/partner\`, \`/#/apply/franchise\`
- \`/#/workspace/customer/...\`, \`/#/workspace/producer/...\`, \`/#/workspace/seller/...\`, \`/#/workspace/partner/...\`, \`/#/workspace/franchise/...\`, \`/#/workspace/ops/...\`
- \`/#/ai\`, \`/#/help\`, \`/#/about\`, \`/#/policies\`, \`/#/workspaces\`

### Technology choices
- Lightweight static HTML/CSS/JavaScript; no frontend framework or build step required.
- Responsive CSS with accessible semantic links/forms/buttons.
- Browser Web Speech API when available; keyboard search and standard navigation remain available as fallbacks.
- Web App Manifest + Service Worker. The service worker caches the static application shell and caches the catalogue after it is fetched.
- Source JSON remains a reference dataset, not a live product or offer API.

### Demo and safety boundary
- Login/authentication, data submission, seller verification, live prices, stock, cart/checkout, payments, COD, order, delivery, notifications, franchise contracting and AI model APIs are not connected.
- Application forms are local visual demonstrations and do not submit or store entered personal information. Do not enter real identity, bank, phone or confidential documents.
- No verified seller/product photo is implied by an illustration or a source record.
- The old \`gramsetu/index.html\` image-operations dashboard remains a separate application and must not be overwritten.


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
