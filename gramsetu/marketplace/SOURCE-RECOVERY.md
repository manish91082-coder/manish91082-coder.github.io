# GramSetu Consumer App: Source Recovery Report

**Recovery date:** 11 December 2026  
**Project:** GramSetu  
**Scope:** Madhya Pradesh rural-origin B2C marketplace

## Recovered artifacts

### 1. Original v0.4 browser prototype
- Library item: index(3).html
- File ID: file_000000007d6c8211ba0f1d804e062f00
- Size: 497,074 bytes
- Page title: GramSetu | मध्य प्रदेश का ग्रामीण ई-कॉमर्स बाज़ार
- Contains a consumer-first homepage, embedded seed records and local demo UI.
- References external companion files mp-marketplace.css, mp-marketplace-extension.js, mp-marketplace-data-v04.js and mp-marketplace-v04.js. The matching companion files were not recovered in the same source package during this search. This HTML alone is therefore not a reproducible complete build.

### 2. Later self-contained v1.70 safe baseline
- Library item: GRAMSETU-v1.70-SAFE-BASELINE-Standalone.html
- File ID: file_0000000097ec821193ece4f62bf53b2f
- Size: 16,221,846 bytes
- Built as a self-contained HTML reference with embedded application modules, data and generated visual assets.
- Contains 10 style blocks and 40 inline script blocks at recovery time; embedded modules include marketplace versions v0.3 to v0.8, district/producer discovery modules, and later product-image logic.
- Includes approximately 42 embedded WebP assets in the main local asset map and additional product-specific generated data visuals.
- It is an effective UX and feature reference, but its application code explicitly describes browser-local demo behavior. It is not a production backend or a live store.

### 3. Catalogue seed
- Later v0.5 data is embedded in the v1.70 baseline as MP_DATA.mp_products and MP_DATA.summary.
- Summary generated date: 2 December 2026.
- Total catalogue records: 1,197.
- Category count: 16.
- MP district directory: 55.
- Local speciality references: 95; 94 have an external source link.
- Record classes:
  - 624 Legacy Kuber Raj product master.
  - 214 MP product / value-add catalogue.
  - 106 rural product / value-add opportunities.
  - 95 local speciality directory.
  - 91 MP handicraft / craft catalogue.
  - 67 Freedom / user supplied product profile.
- All 1,197 rows have seller_verified=false.
- Price status is quote-pending / not a live quote for the seed records.
- Listing status remains onboarding, supplier confirmation, production, product-specification, shelf-life, maker or QC pending.
- The embedded summary notes 64 local generated visuals. The product image audit states exact seller/SKU photographs verified: 0. Generated concept visuals and category illustrations are not evidence of an actual product, producer or origin.

### 4. Earlier v0.4 CSV
- Library item: mp-marketplace-catalog-v0.4.csv
- File ID: file_00000000ace88211a83c7bf92097b75e
- Size: 750,387 bytes.
- Contains 1,109 catalogue rows with product ID, name, category, district, kind, record type, description, evidence, source URL, image family, delivery class, price status and listing status.
- All rows are marked seller-unverified and price-pending.

## Source interpretation

The v1.70 baseline is the best recovered interface/feature reference; v0.5 is the newest recovered consumer-catalogue dataset. The v0.4 CSV remains a separate historical dataset. The latest image-workstream master of 1,203 IDs is a different SKU scope and must not be silently substituted for the 1,197 consumer seed records.

The catalogue is a **discovery and onboarding seed**, not an orderable product feed. The following claims are unsupported until evidence is collected:
- that a named seller currently makes or stocks the product;
- that the product is made, processed or packed in a particular village;
- that the shown image depicts that seller's exact SKU;
- that a listed pack size, ingredient, certification, quality grade or shelf-life is verified;
- that the price, delivery coverage or availability is current.

## Prototype demo limitations

The recovered prototype uses browser-local state and demo workflows. It must not be used for real orders or money collection. The recovered app does not establish production identity verification, secure multi-user authorization, server-side data writes, live inventory reservation, payment/refund reconciliation, tax invoices, courier integration, dispatch, notifications or actual seller verification.

## Rebuild decision

Create a clean, modular application in this marketplace directory using the recovered prototype as a requirements and visual reference. Import seed records with explicit evidence classes and disabled listing states. Do not publish seed records as active products. Do not copy the 16 MB monolithic baseline into the production bundle or overwrite the image-operations dashboard.
