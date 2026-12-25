# GramSetu City MVP — लॉन्च के लिए एक बार में आवश्यक जानकारी

यह वास्तविक व्यवसाय की commissioning का खाली प्रारूप है। इसे software QA और private hosted verification के बाद owner के साथ इस्तेमाल करें। यह किसी व्यवसाय, विक्रेता, वित्तीय खाते, GST registration, licence, उत्पाद या photo rights की मंज़ूरी नहीं है। जहाँ जानकारी नहीं है वहाँ **Pending / लागू नहीं (योग्य समीक्षा के बाद)** लिखें; सिस्टम अपने आप कोई वास्तविक तथ्य नहीं बनाएगा।

**पहली सीमित release:** मध्य प्रदेश का एक सत्यापित पिनकोड/शहर का केंद्र, गाँव में बने non-food उत्पाद या MP कला/handloom, verified online pickup और स्वतंत्र seller अथवा stock खरीद चुका verified retailer। पूरी village-to-city roadmap में food, COD/home, POS, अन्य क्षेत्र, और शहर→गाँव काम अलग gated milestones हैं; पहली सीमित release उन सुविधाओं को हटाती नहीं है।

## सॉफ्टवेयर की पूर्णता और वास्तविक rollout अलग हैं

**पूरा गाँव → शहर MVP** मूल Phase 1–5 और E01–E15 acceptance contract के अनुसार ही तैयार और जाँचा जाएगा। पहले सीमित non-food pickup का वास्तविक rollout पूरा MVP नहीं है। पंजीकरण, दस्तावेज़/कार्ड, तीन marketplace collections, seller/distributor/franchise/producer/courier/verification/operations/finance/support dashboards, घर तथा केंद्र delivery, offline POS, applicable COD, approved offers/boxes, payment, returns और reconciliation का तकनीकी scope नहीं घटेगा। जो capability अलग वास्तविक evidence की माँग करती है, उसका software TEST और production admission अलग दर्ज होगा। पुराने Gaon Saathi flows और पूरे project Goal को बनाए रखें।

## 0. केवल protected hosted TEST — एक बार में owner commissioning handoff

बाकी स्वतंत्र software/local QA आगे बढ़ने के बाद यह एक consolidated handoff करें। इस चरण में केवल काल्पनिक TEST records हैं; वास्तविक कंपनी, supplier, GST, stock, बैंक और field/business launch की जानकारी आगे sections 1–7 में अलग रहेगी। कोई public release या नया खर्च मंज़ूर नहीं माना जाएगा।

| क्रम | अनिवार्य TEST prerequisite | कौन और कहाँ पूरा करेगा |
|---|---|---|
| 1 | अधिकृत मौजूदा isolated TEST project/deployment: exact generated HTTPS preview, immutable deployment/project/team/source identity, workload issuer और verified JWKS; All Deployments authentication, कोई bypass/shared alias/exception नहीं; वास्तविक route और anonymous protection जाँच। | Owner केवल आवश्यक account access/approval अपने secure Vercel dashboard में देगा। Tech current source/build/host और protection BEFORE/AFTER को स्वतंत्र रूप से verify करेगा। Workload OIDC viewer login नहीं है। |
| 2 | Independent Tech और Operations admission: दो अलग approved reviewers, public signing keys और exact source/archive/host/role/profile binding; वास्तविक current-state observer, durable first-party authorization broker, स्वतंत्र rollback-resistant highwater तथा replay/rate/revocation ledger। Signers को private payload key नहीं मिलेगी; primary और highwater एक साथ restore नहीं होंगे। | Owner/service administrators अधिकृत infrastructure तथा अलग जिम्मेदार reviewers की व्यवस्था confirm करेंगे। Tech/Ops अलग secure signing/secret-manager channels में commissioning और rollback/revocation tests करेंगे। Local fixture keys, fabricated approval और दो local files से वास्तविक highwater सिद्ध नहीं होता। |
| 3 | Dedicated isolated nondefault Neon TEST DB: approved exact restricted role/route profile, direct TLS verify-full + SCRAM channel binding, current effective ACL और raw-data/owner access denial, independently reviewed branch isolation। कोई production data, owner DSN या सामान्य RPC नहीं। | अधिकृत Neon DB admin secure project/secret manager में roles/credentials provision करेगा। Tech अलग native PostgreSQL host/ACL/concurrency tests और exact binding करेगा; Ops scope approve करेगा। |
| 4 | Actual managed synthetic identities: buyer A/B, producer, seller, distributor/franchise/counter, delivery, Verification, Operations, Finance और Support के अलग accounts/role scopes; verified controlled dummy email, safe login/session/recovery/revocation, public signup बंद जब तक अलग मंज़ूरी नहीं। | Owner के secure Auth/email verification में केवल आवश्यक platform steps; बाकी synthetic fixtures और supported UI/API tests Tech करेगा। OTP, passwords या secrets chat में न दें; Google viewer login DB/merchant मंज़ूरी नहीं है। |
| 5 | Exact current rich marketplace private deployment: current reviewed source/archive, server-only dependency inventory, independently signed release/route bindings, protected host पर same-build actual role journeys और failure/readback; कोई unrelated static source, SQL, private logs, secret, production data या public alias नहीं। | Tech पहले local exact package/review और closed deployment candidate बनाएगा; platform access मिलने पर protected host की वास्तविक identity व route जाँची जाएगी। Independent Tech/Ops approval के बिना active broker packet नहीं। Source/host बदलने पर फिर exact review; पुराने c27, 662fa या 3dd6c3e का PASS नए build का PASS नहीं। |
| 6 (अलग) | Genuine payment-provider TEST merchant: provider-issued test-mode account और key/webhook binding, अलग exact merchant/order/amount, वास्तविक provider-side sandbox capture/status, signed callback, invalid/replay denial, refund/reconciliation। | Owner/Finance अधिकृत provider dashboard में secure TEST credential setup तथा आवश्यक account verification करेगा। Tech secret-manager binding और actual sandbox tests करेगा। कोई live merchant/key, real पैसा या paid upgrade नहीं। Provider तैयार न हो तो unpaid protected TEST पहले जाँचा जा सकता है; simulated capture को genuine provider PASS नहीं कहें। |

**हम अपने आप क्या करेंगे:** exact source/build/manifest/release inventory, local/native/browser QA, synthetic data, safe scoped code and fixture preparation, read-only provider/host verification जहाँ अनुमति है, independent review packets, role/negative/unknown-result और receipt/aftercare/reconciliation tests। Actual host/credentials/issuer, unknown account state, independent reviewers/signing authority और new paid resources को हम बना हुआ नहीं मानेंगे। Missing/expired approval या unknown result पर संबंधित काम बंद; कोई blind retry, broad access, पुराने keys reuse या bypass नहीं।

**एक बार के secure handoff में owner को केवल आवश्यक access/approval और responsible service contact देने हैं।** Provider secure sign-in/secret manager में actual access step पूरा होगा; इस document/chat/public repo में raw passwords, OTP, private signing keys, DB DSN, payment key, personal identifiers या confidential provider responses कभी नहीं। Actual free limits/commercial eligibility अलग verify करें। इस checklist में वास्तविक company identity बनाना या real seller/stock/customer data देना जरूरी नहीं।

### वर्तमान सत्यापित local evidence और सीमा

- V5.9 closed review: 150 source files / 151 archive entries, 39 flags null; no backend runtime, provider or private images; manifest nondeployable/nonproduction. Exact local source `af6be8bd924750116981a4ce0b93f91675b2b22e` पर reviewed inventory के 1,947 regular files PASS। Frozen c27 package manifest भी PASS।
- उसी actual historical protected entry + hardened broker/signer constructors पर छह focused local denials PASS: missing config; current source पुराने config में डालना; पुराना config/current workload; historic source लेकिन immutable OIDC नहीं (चारों HTTP 503); nonlocal broker और signer दोनों denied before file access। Zero outbound requests, कोई private response body नहीं। ये synthetic negative tests हैं, hosted sign-in/merchant PASS नहीं।
- वर्तमान V5.9 closed artifact में पुरानी c27 bootstrap manifest/role binding बदलकर deployment नहीं किया जा सकता। पुराने runtime के आठ exact source-bound sibling packages को current reviewed source/deployment के लिए fresh dependency closure और independent sign-off चाहिए। Actual nonlocal durable broker/highwater/issuer अभी commissioned नहीं; native Neon numeric deployment को पुरानी Vercel/CF identity मानना भी सही नहीं। इसलिए private hosted TEST अभी admission pending है; पूरा original rich marketplace scope बना रहेगा, कोई narrow replacement demo नहीं।
- Official reference links: [project read API](https://vercel.com/docs/rest-api/projects/find-a-project-by-id-or-name), [Vercel Authentication](https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/vercel-authentication), [deployment protection bypass](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection), [workload OIDC](https://vercel.com/docs/oidc). जाँच में केवल आवश्यक sanitized facts; raw bypass material न पढ़ें/बनाएँ।

## 1. कंपनी, जिम्मेदारी और संपर्क (owner + legal/finance review)

| जरूरी तथ्य | भरना है |
|---|---|
| वास्तविक GramSetu legal entity name और type | |
| Registered business address, operating branch, public domain | |
| Public customer support email, phone and published hours | |
| नामित grievance officer का अधिकृत सार्वजनिक नाम/पद/contact; 48h acknowledgement और 1 माह समाधान staffing/backup | |
| वास्तविक GST/TCS/other registration applicability (CA/legal द्वारा तय); authorised invoice issuer and seller-of-record models | |
| अलग Tech, Operations, Finance, Verification reviewers और owner final approval | |
| Applicable e-commerce/food/legal-metrology/data protection compliance reviews | |

व्यक्तिगत पहचान, बैंक, कर credentials, merchant API secrets, OTP, password और निजी keys chat या public repository में नहीं। वे संबंधित secure provider/verified private review workflow के माध्यम से ही दें। Public fields केवल प्रकाशित करने की वास्तविक अनुमति पर।

## 2. पहले service area और वास्तविक partners (Ops + supplier)

- राज्य MP; शहर/तहसील/जिला और पहले approved PIN: ___
- वास्तविक center/franchise का नाम, पता, समय, storage/collection capacity, accessibility, responsibility and escalation: ___
- पहले consenting producer/seller/retailer, seller-of-record/title model, agreements, registered public business facts, inventory inspection, return/custody staff: ___
- Delivery/pickup slots, maximum daily orders/quantities, transport/return/cancellation policy and assisted access: ___
- Actual physical test date, person responsible, and first-user low-literacy/Android/TalkBack/iPhone/VoiceOver acceptance arrangements: ___

## 3. पहले बिक्री योग्य SKU (एक item पर एक reviewed packet)

- SKU/product name, source maker, village/city, origin claim and source evidence; category and exact supply chain: ___
- Pack/units/weight/size, actual selling price, applicable tax and delivery fees, applicable MRP/label, composition/condition: ___
- Actual inspected stock and lot, shelf life/expiry/allergens if applicable, actual site/lot location: ___
- Primary exact product photo, permission/license, image match, verified public derivative; labels/packaging as separate evidence: ___
- Applicable licence/certificate, return/refund/complaint route, seller contact (public approved fields only): ___

Discovery references are not inventory or approval. Non-food scope is first; food, cow products, regulated claims/licences and perishable logistics require additional category-specific real evidence before enablement.

## 4. Online provider, money, invoice and reconciliation (payment provider + verified owner/Finance)

- Merchant legal entity, approved provider account and exact seller/payment/settlement legal structure: ___
- Provider sandbox accounts and secret manager provisioning, signed webhook, authentic bank/settlement reconciliation and actual refund procedure: ___
- Independently reviewed fiscal policy for each seller-of-record, invoice issuer registration applicability and actual verified public tax details; approved legal numbering/template tax breakdown and actual e-invoice/IRN applicability if relevant: ___
- Cash/COD/POS operational evidence, custody/receipt/collection/recovery controls only when the applicable later capability is reviewed: ___
- Delivery organisation settlement agreement, individual courier entitlement/assignment and approved verified failed-attempt compensation policy (Q45), immutable route/category amount/currency and payer (no automatic extra customer charge), service/attempt/custody evidence, independent Ops approval, dispute/refund hold and duplicate-prevention rules, eligible recipient, Finance reconciliation and verified payout receipt. Organisation payable, buyer order total and individual courier earnings are different figures; do not display or pay an individual amount until its exact entitlement exists: ___

GramSetu non-fiscal payment receipt is not a tax invoice. No real charge, payout, tax invoice, settlement or refund without applicable actual verified setup and approval. Unknown or late payment evidence is a review case, never a fake success or blind retry.

## 5. Hosting, private tools, support and recovery (Tech + owner)

- Commercially eligible host/domain and actual resource/cost policy; no paid commitment without explicit approval. Exact deployment ID/source SHA/domain and separate approved Neon branch, Auth/OTP email delivery, private role DSNs and storage: ___
- Approved public asset storage, private evidence retention/access/scanning and deletion/correction/recovery policy: ___
- Independent Tech/Ops signed review of precise seller, center, merchant, offer, PIN, limits, receipt template and each enabled capability: ___
- Actual authorised monitoring, recovery/rollback/backup restoration, late-evidence triage, customer receipt and grievance access on sales stop, and named responsible contact: ___

## 6. Handoff rule

Owner can provide these facts together. Tech/Ops must independently verify source evidence and record the checklist in the exact release packet; a blank, incorrect or expired field stays pending. Software, actual hosted provider sandbox, real business legitimacy, real-device/physical field and commercial activation are separate evidence layers. No new live action merely because a form was submitted. Use the approved source-specific commissioning checklist beside this form.

## 7. Hosting cost and pilot limits (24 Dec 2026 source verification)

- [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/): initial Free limit 100,000 requests/day and 10 ms CPU/invocation. Signed authentication and private review checks must be tested on the actual platform; no assumption of performance from Node mocks. Use a limited pilot; account cap/capacity and commercial entitlement must be verified.
- [Cloudflare R2 standard pricing](https://developers.cloudflare.com/r2/pricing/) requires an R2 subscription, free included usage is not a hard spend cap. [Cloudflare announced 2027 R2 pricing change](https://developers.cloudflare.com/changelog/post/2026-12-08-r2-pricing-update/) for usage beyond included free tier. [Cloudflare spend controls](https://developers.cloudflare.com/billing/manage/spend-management/) do not cap R2 with the Workers spending limit; alerts are not spending blocks. Do not enable a billable subscription without owner approval and reviewed cost-control process.
- [Neon Free plan](https://neon.com/docs/introduction/plans): currently 100 CU-hours/project/month, 1 GB/project, 5 GB transfer/project/month, subject to account/project actual plan and quota. Verify actual capacity and recovery before one isolated pilot. No SLA/real-world capacity claim. Merchant/provider processing charges and actual delivery costs are separate from platform free tiers.
