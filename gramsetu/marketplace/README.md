# GramSetu Marketplace Workspace

This directory is the dedicated consumer marketplace application workspace. It must remain separate from the existing image-operations dashboard at **gramsetu/index.html**.

## Product boundary

GramSetu is a Madhya Pradesh village-origin B2C marketplace. It connects consumers to verified village producers, farmers, women SHGs, artisans, weavers, home enterprises and small manufacturers. The franchise and local partner network supports real local selling, collection, fulfilment and service responsibilities.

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

## Design system baseline

Use Hindi-first language with familiar English technical terms, responsive mobile-first composition, forest green / leaf green, deep navy, restrained saffron or warm gold, and ivory / neutral product surfaces. The latest generated GramSetu homepage concept is a visual direction reference, not approved final copy.

## Development guardrails

1. No product can enter live checkout until seller, village origin, product details, compliance, price, stock, fulfilment coverage and image rights are verified.
2. Do not display invented prices, discounts, stock, ratings, reviews, seller names, testimonials, delivery promises, franchise fees or earnings.
3. Keep seed records visibly distinct from approved live listings.
4. Keep real customer and seller personal data server-side. Never store it in browser localStorage.
5. AI outputs remain suggestions until verified; consequential approvals require a human reviewer.
6. Every order, payment, refund and settlement must be auditable and idempotent.
7. Every branch and deployment must be tested; a static success page is not a transaction-ready marketplace.
