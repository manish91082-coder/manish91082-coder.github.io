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
