# Rich Village→City route and capability coverage (source-only)
Base source 7b8e179e8fdbce47b08e1633dc6b1db4e3424154. Existing index and legacy app routes retained. New rich-city-index.html only for separately bound candidate; no host changes.

## Legacy navigation and public routes
- Four actions on home: discovery shop, producer application, buyer orders, help; four persistent shortcuts home/cart/orders/help unchanged.
- Public catalogue/search: /browse/village-origin, /browse/local-food, /browse/arts-crafts, /search, /districts, /district?name=..., /product/:id, category filters incl cows, all labelled research references. Existing culture/image/layout/food label and accessibility features reused.
- Current verified offer entry /commercial-city uses canonical current availability; reference SKU is not automatically materialized as stock. Reference cart and demo journey controls suppressed in rich bound entry.
- /account, /join, /franchise, /workspaces, /apply/*, /workspace/*, /gaon-saathi* are reserved by new shell, never legacy fixture fallback. Current test supports only existing hosted-proof scope; public review read-only; unverified audience closes all canonical commerce.

## 47 original dashboard options (exact route list from Source Pack)
| Route | Label | Scope |
|---|---|---|
| /workspace/customer/overview | मेरी झलक | Protected controlled TEST only: buyer canonical orders/availability |
| /workspace/customer/orders | मेरे ऑर्डर | Protected controlled TEST only: buyer canonical orders/availability |
| /workspace/customer/cart | कार्ट preview | Protected controlled TEST only: buyer canonical orders/availability |
| /workspace/customer/wishlist | पसंद की चीज़ें | Not active; explicit closed until verified server route/role/fixture |
| /workspace/customer/addresses | डिलीवरी पता | Not active; explicit closed until verified server route/role/fixture |
| /workspace/customer/support | मदद और शिकायत | Not active; explicit closed until verified server route/role/fixture |
| /workspace/producer/overview | मेरी झलक | Not active; explicit closed until verified server route/role/fixture |
| /workspace/producer/profile | मेरा परिचय | Not active; explicit closed until verified server route/role/fixture |
| /workspace/producer/application | आवेदन | Not active; explicit closed until verified server route/role/fixture |
| /workspace/producer/products | मेरे उत्पाद | Not active; explicit closed until verified server route/role/fixture |
| /workspace/producer/orders | ऑर्डर | Not active; explicit closed until verified server route/role/fixture |
| /workspace/producer/settlements | हिसाब | Not active; explicit closed until verified server route/role/fixture |
| /workspace/producer/verification | जाँच की स्थिति | Not active; explicit closed until verified server route/role/fixture |
| /workspace/seller/overview | मेरी झलक | Not active; explicit closed until verified server route/role/fixture |
| /workspace/seller/application | व्यवसाय पंजीकरण | Not active; explicit closed until verified server route/role/fixture |
| /workspace/seller/products | उत्पाद सूची | Not active; explicit closed until verified server route/role/fixture |
| /workspace/seller/add-product | नया उत्पाद | Not active; explicit closed until verified server route/role/fixture |
| /workspace/seller/inventory | स्टॉक | Not active; explicit closed until verified server route/role/fixture |
| /workspace/seller/orders | ऑर्डर | Protected controlled TEST only: seller assigned ACCEPT |
| /workspace/seller/service-area | डिलीवरी क्षेत्र | Not active; explicit closed until verified server route/role/fixture |
| /workspace/seller/billing | बिल और हिसाब | Not active; explicit closed until verified server route/role/fixture |
| /workspace/partner/overview | मेरी झलक | Not active; explicit closed until verified server route/role/fixture |
| /workspace/partner/application | पार्टनर पंजीकरण | Not active; explicit closed until verified server route/role/fixture |
| /workspace/partner/delivery-application | डिलीवरी पंजीकरण | Not active; explicit closed until verified server route/role/fixture |
| /workspace/partner/tasks | मेरे काम | Not active; explicit closed until verified server route/role/fixture |
| /workspace/partner/coverage | सेवा क्षेत्र | Not active; explicit closed until verified server route/role/fixture |
| /workspace/partner/deliveries | डिलीवरी | Not active; explicit closed until verified server route/role/fixture |
| /workspace/partner/settlement | सेवा का हिसाब | Not active; explicit closed until verified server route/role/fixture |
| /workspace/partner/training | काम सीखें | Not active; explicit closed until verified server route/role/fixture |
| /workspace/franchise/overview | मेरी झलक | Not active; explicit closed until verified server route/role/fixture |
| /workspace/franchise/territories | क्षेत्र देखें | Not active; explicit closed until verified server route/role/fixture |
| /workspace/franchise/application | आवेदन | Not active; explicit closed until verified server route/role/fixture |
| /workspace/franchise/operations | संचालन | Not active; explicit closed until verified server route/role/fixture |
| /workspace/franchise/billing | फीस और हिसाब | Not active; explicit closed until verified server route/role/fixture |
| /workspace/franchise/training | प्रशिक्षण | Not active; explicit closed until verified server route/role/fixture |
| /workspace/ops/overview | नियंत्रण कक्ष | Not active; explicit closed until verified server route/role/fixture |
| /workspace/ops/verification | विक्रेता जाँच | Not active; explicit closed until verified server route/role/fixture |
| /workspace/ops/catalogue | कैटलॉग | Not active; explicit closed until verified server route/role/fixture |
| /workspace/ops/legacy-images | पुरानी 584 image library | Not active; explicit closed until verified server route/role/fixture |
| /workspace/ops/orders | ऑर्डर | Not active; explicit closed until verified server route/role/fixture |
| /workspace/ops/logistics | परिवहन | Not active; explicit closed until verified server route/role/fixture |
| /workspace/ops/finance | बिलिंग और भुगतान | Not active; explicit closed until verified server route/role/fixture |
| /workspace/ops/partners | पार्टनर नेटवर्क | Not active; explicit closed until verified server route/role/fixture |
| /workspace/ops/ai | AI सहायता | Not active; explicit closed until verified server route/role/fixture |
| /workspace/ops/audit | ऑडिट रिकॉर्ड | Not active; explicit closed until verified server route/role/fixture |
| /workspace/ops/media-review | चित्र QA समीक्षा | Not active; explicit closed until verified server route/role/fixture |
| /workspace/ops/system | MP Master / सेटिंग | Not active; explicit closed until verified server route/role/fixture |

Additional explicitly visible role links: distributor, delivery, verifier and finance (all inactive under current first canary); original six role groups retained.
This inventory is routing/UX coverage, not production capability evidence. No real enrollment, payment, acceptance beyond server test lane, or fulfilment claim. Each future enabled route requires exact manifest and backend/role/E2E proof.

## Exact rich packaging and capability contract (latest detached source)
- Original index remains untouched. A future reviewed package copies rich-city-index.html to the single canonical marketplace index.html, includes existing rich app.js/experience.js/styles and approved catalogue/assets, and uses rich-city-entry.js. No separate home or double router.
- Rich entry removes URL query flags and checks legacy test/staging/direct hosted modes are OFF before importing experience.js. New rich-city-build.js exports null in source. Only external reviewed exact TEST manifest binding may replace it.
- Exact new config: enabled:true, rpcMode:same_origin_village_city_v1, mode:test, exact origin/sourceSha/authUrl, routeManifestJson and routeManifestSha256. Route manifest is GS_VILLAGE_CITY_ROUTE_MANIFEST_V1, contains exact mode/origin/sourceSha/review digest, audience, explicit guest/private/auth/payment route lists and offer artifact digests. Unknown/invalid manifest stays unavailable; no direct legacy or browser token fallback.
- Source modules: village-city-browser-bridge.mjs, rich-shell-binding.mjs, route-inventory.mjs, route-arg-shapes.mjs. Existing reviewed city-commercial-buyer.js and city-commercial-operations.js are mounted only with binding-provided two-argument config; private view uses captured actor/epoch on every RPC. No external AI/API, payment, document byte, real checkout or staff intake feature auto-enabled here.
- Exact known seller orders path only; arbitrary suffix rejected. Role links never grant access by themselves. Current bound review only prior controlled test scope. Separate actual server registry, approval, role QA and hosted E2E required before more routes. Guest omit credentials: OLD Basic-only canary host compatibility is not assumed.
- Immediate identity invalidation clears old private DOM on same-tab auth, generic cross-tab broadcast/storage nonce, focus, visibility and restored page. No actor ID, credentials, old order or token stored. This is UX defence in depth; fresh server actor and authorization remain mandatory.
- Public research shell may show category-native labelled illustrations and verified research text. Staging-only photo/concept assets and sensitive manifest distribution require separate host packaging exclusion; UI does not grant publication rights. The actual public commerce host must separately prove allowed exact media only.
- Canonical CI regression paths: e2e/village-city-browser-bridge.test.mjs, e2e/rich-shell-binding.test.mjs (Node --test); e2e/rich-city-shell-bound-restore.cjs, e2e/rich-city-shell-two-tab-restore.cjs, e2e/rich-city-shell-legacy-restore.cjs (existing Chromium runner). Local tests 2 Node, 8 bound variants, 2 two-tab and 2 legacy pass, no hosted calls.
