# GramSetu City MVP — लॉन्च के लिए एक बार में आवश्यक जानकारी

यह वास्तविक व्यवसाय की commissioning का खाली प्रारूप है। इसे software QA और private hosted verification के बाद owner के साथ इस्तेमाल करें। यह किसी व्यवसाय, विक्रेता, वित्तीय खाते, GST registration, licence, उत्पाद या photo rights की मंज़ूरी नहीं है। जहाँ जानकारी नहीं है वहाँ **Pending / लागू नहीं (योग्य समीक्षा के बाद)** लिखें; सिस्टम अपने आप कोई वास्तविक तथ्य नहीं बनाएगा।

**पहली सीमित release:** मध्य प्रदेश का एक सत्यापित पिनकोड/शहर का केंद्र, गाँव में बने non-food उत्पाद या MP कला/handloom, verified online pickup और स्वतंत्र seller अथवा stock खरीद चुका verified retailer। पूरी village-to-city roadmap में food, COD/home, POS, अन्य क्षेत्र, और शहर→गाँव काम अलग gated milestones हैं; पहली सीमित release उन सुविधाओं को हटाती नहीं है।

## सॉफ्टवेयर की पूर्णता और वास्तविक rollout अलग हैं

**पूरा गाँव → शहर MVP** मूल Phase 1–5 और E01–E15 acceptance contract के अनुसार ही तैयार और जाँचा जाएगा। पहले सीमित non-food pickup का वास्तविक rollout पूरा MVP नहीं है। पंजीकरण, दस्तावेज़/कार्ड, तीन marketplace collections, seller/distributor/franchise/producer/courier/verification/operations/finance/support dashboards, घर तथा केंद्र delivery, offline POS, applicable COD, approved offers/boxes, payment, returns और reconciliation का तकनीकी scope नहीं घटेगा। जो capability अलग वास्तविक evidence की माँग करती है, उसका software TEST और production admission अलग दर्ज होगा। पुराने Gaon Saathi flows और पूरे project Goal को बनाए रखें।

## 0. केवल hosted TEST के लिए एक consolidated secure handoff

इन्हें सिर्फ तब owner से लें जब बाकी स्वतंत्र software work और local acceptance पर्याप्त आगे बढ़ चुके हों। एक बार में एक authorized secure handoff; वास्तविक business activation की जानकारी इसी चरण में आवश्यक नहीं है।

| TEST prerequisite | सुरक्षित तरीके से पूर्ण करने का प्रमाण |
|---|---|
| Actual managed login on exact isolated QA host | उसी project की अधिकृत TEST identity/session, supported signup/sign-in, recovery और revocation; buyer A/B, producer, seller, distributor/franchise/counter, courier और अलग reviewer/Ops/Finance/Support actors. Reserved dummy business data only. |
| Hosted deployment access | Exact test deployment and authorized runner identity; no sharing real customer records, disabling protection across aliases, or unreviewed authentication exceptions. |
| Genuine India payment-provider TEST | संबंधित business के अधिकृत test-mode account तथा उसी environment में provider-issued test credentials/webhook configuration; actual provider sandbox order, signed callback, duplicate/invalid denial, refund and reconciliation proof. No live keys or real money. |
| Email or OTP if required | Use the supported controlled path for the dedicated test identity. No third-party mail service activation or reuse unless owner separately approves; never collect OTP, password, key or account secret in chat. |
| Cost and isolation | Confirm account/free limits and provider test capability; exact isolated database and host. No new paid subscription, live merchant activation or existing production record mutation. |

Account login/credential provisioning, अगर जरूरी हो, provider के secure sign-in/secret setup में होगा। इस दस्तावेज़ में कोई credential, personal identifying data, payment detail, OTP या secret न लिखें। पहले से मंज़ूर synthetic-only test evidence commercial authorization नहीं बनता। पुराने TEST proof को नए source/host का PASS न मानें।

### एक exact protected TEST host की secure commissioning (25 Dec QA)

अब स्थानीय signed UI/DB purchase, complaint, physical return और simulated refund की पूरी journey independently passed है, लेकिन उससे hosted identity, वास्तविक merchant या public release प्रमाणित नहीं होते। न्यूनतम सुरक्षित handoff में एक बार में निम्न scope रखें:

1. Existing isolated QA project का exact project/team/deployment/generated hostname और source SHA स्वतंत्र रूप से match करें। Vercel project-level **All Deployments** authentication, कोई deployment protection exception/shared alias/password bypass/Trusted Source allowance नहीं, fresh anonymous protection evidence, और platform protection के वास्तविक BEFORE/AFTER observations चाहिए। केवल `VERCEL_OIDC_TOKEN` workload identity है; वह viewer की login मंज़ूरी नहीं है। Dashboard पर जिन settings का read-only प्रमाण नहीं मिल सकता, उनकी अधिकृत owner एवं स्वतंत्र Tech/Ops समीक्षा करें। किसी bypass key या share token को पढ़ना/बनाना इस checklist का हिस्सा नहीं है।
2. उसी isolated Neon TEST branch और exact approved route/actor profiles के लिए dedicated direct verify-full TLS + SCRAM channel-binding role connections, managed issuer/session/revocation, और private test credentials केवल अधिकृत secret manager के माध्यम से। Generic database-owner credentials, separate reviewer private signing keys, production data या tokens chat/repository में नहीं। Owner का Google login merchant या DB role authorization नहीं है।
3. वास्तविक payment-provider TEST merchant identity, verified exact TEST keys/webhook credentials secret manager में, अलग provider-side order/capture and refund proof; स्थानीय `simulated` payment को provider sandbox PASS न मानें। कोई live money, live merchant activation या शुल्क/paid tier नहीं।
4. Same-build synthetic users and roles, native access denials, actual signup/login/reload/recovery where supported, actual protected output, receipt/refund, backup/rollback and monitoring, measured real-device tests. इसके बाद ही अलग actual-business facts और commercial launch scope की पुष्टि।

Provider observer facts: official [project read API](https://vercel.com/docs/rest-api/projects/find-a-project-by-id-or-name), [Vercel Authentication](https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/vercel-authentication), and [deployment protection bypass](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection), [workload OIDC](https://vercel.com/docs/oidc). Use exact sanitized field verification, not raw provider responses that might expose bypass material. Historical old QA deployment is not new source proof. The protected ingress review is offline/synthetic only; unclear post-dispatch result requires readback, never blind retry. No authenticated fetch or CLI action that creates/reuses bypass access.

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
