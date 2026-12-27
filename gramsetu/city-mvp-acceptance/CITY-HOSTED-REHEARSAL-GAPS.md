# City protected TEST runner और बाकी प्रमाण

मौजूदा candidate और hosted E01–E15 की execution checklist [City protected acceptance run](CITY-PROTECTED-ACCEPTANCE-RUN.md) में है। नीचे पुराने और स्थानीय rehearsal के प्रमाण सुरक्षित हैं।

स्थानीय E11 परीक्षण **f7d74737172d14b0e561a7d59912c49bb9f6f366** पर दर्ज है। Draft PR #48 का remote HEAD **b0c666776ae1c6bd5ae48ca1f807bf5108b6a093** है। Remote SHA पर Vercel ने 26 दिसंबर 2026 को 09:22:51 UTC पर 24 घंटे बाद फिर कोशिश करने का संदेश दर्ज किया। Provider की स्थिति फिर देखकर ही नया build attempt तय करें। Protected City Preview access और receipt replay इसी remote SHA पर **SKIPPED** हैं।

## Exact candidate और स्थानीय preflight

| प्रमाण | वर्तमान सीमा |
| --- | --- |
| PR #48 का remote Git और CI | उसी remote SHA की जाँच। बाद के स्थानीय commits की CI अलग चलेगी। |
| Exact स्थानीय closed review archive | SHA और asset hashes की स्थानीय पुष्टि। `deployable=false` और `server_runtime_included=false` हैं। |
| पुराना protected host और receipt runner | अपने पिछले SHA और isolated fixture से बँधे हैं। नए candidate के लिए नया reviewed binding और स्वतंत्र observation चाहिए। |
| Protected runtime और TEST payment | पहले exact deployment और managed actor scope सत्यापित करें। भुगतान बंद रखने वाले preflight के बाद वास्तविक merchant TEST के लिए अलग reviewed packet और canonical ledger readback चाहिए। |

स्थानीय preflight, Vercel observation और hosted acceptance के निष्कर्ष अलग दर्ज करें। Existing E11 suite में पुराना producer-copy timeout FAIL था। संशोधित assertion और अधिकृत V11 regression ने स्थानीय `f7d74737` पर desktop और mobile-width Chromium में PASS दिया। दोनों skipped hosted jobs की स्थिति खुली है। `Support/private-photo` की स्थिति `BLOCKED_PENDING_OPENAI_REVIEW` है।

## A-QA-02 के अलग प्रमाण

- [Remote Preview access](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/51927677944/job/160549323088)
  और [remote receipt replay](https://github.com/manish91082-coder/manish91082-coder.github.io/actions/runs/51927677944/job/160549322831)
  `b0c6667` के hosted jobs हैं। दोनों `SKIPPED` हैं।
- [स्थानीय bag run](https://github.com/manish91082-coder/manish91082-coder.github.io/issues/49#issuecomment-8104564911)
  में `city-commercial-bag.spec.cjs` का “actual disposable SQL bridge multi-item legal seller cart and exact fee receipt”
  टेस्ट `desktop-chromium` और `mobile-chromium` में अलग-अलग `SKIPPED` था।
  इस run में SQL bridge fixture दिया नहीं गया था।
- Native recall और हिंदी थैले में सुधार का संयुक्त प्रमाण अभी खुला है।
  अगली स्थानीय जाँच में checkout review के बाद अलग synthetic lot पर recall
  दर्ज करें, पहले की पुष्टि हटती हुई देखें, और दूसरे seller की booking
  नई सहमति तक सुरक्षित रहते हुए जाँचें। दोनों प्रकार के skipped परिणाम
  [QA निर्देश](https://github.com/manish91082-coder/manish91082-coder.github.io/issues/49#issuecomment-8107715285)
  में अलग रखे हैं।

## कौन-सा runner कहाँ लागू है

- पुराने City runner में source **3dd6c3e74beb1d75baafa6bc36fa8c0524abae5d**, generated Vercel origin और एक isolated Neon child hard-pinned हैं। Receipt mode में checkout write बंद है। Fresh-checkout mode में app-shell और signed-in role के साथ JavaScript RPCs चलते हैं। दर्ज synthetic tender वास्तविक provider TEST capture का प्रमाण नहीं देता।
- मौजूदा commercial host adapter और reviewed binding की स्थानीय जाँच ने private config, exact origin/deployment, asset checksums, TEST approval, mock callback और expiry की रक्षा जाँची। Protected artifact और approved payment artifact अलग हैं। इस समीक्षा में कोई TEST approval issue नहीं हुआ।
- Vercel और GitHub canonical workflow बने रहेंगे। मंज़ूर zero-cost fallback पर स्थानीय synthetic QA, source snapshots और versioned evidence रखे जा सकते हैं। Provider की सीमा लौटने पर उसी reviewed version को canonical workflow में verify करें। [Owner clarification](https://github.com/manish91082-coder/manish91082-coder.github.io/issues/49#issuecomment-8094123909)

## E01–E15 hosted rehearsal

| Case | पुराने runner की सीमा | Current exact candidate पर दर्ज करना है |
| --- | --- | --- |
| E01 | संरक्षित shell में guest catalogue और exact SKU का मिलान | सामान्य catalogue, चार बड़े रास्ते, shortcuts, आसान मोड और unavailable PIN। Host login के बिना public entry की जाँच केवल अलग release approval के बाद। |
| E02 | Issued identities से login, reload और sign-out | Buyer consent/card read-back, cross-tab account switch, revoked session और offline draft। |
| E03 | Assigned seller/verifier/Ops के मौजूदा records | वास्तविक form और documents से managed applications, separate review, duplicate/rejected/suspended cases। |
| E04 | पहले से reviewed variant और accepted-inbound lineage पढ़ता है | Source, rights, inspected lot और counter custody का current DB/receipt मिलान, role और write audit सहित। |
| E05 | One fixture, exact same-request replay | अलग parallel last-unit और slot runs, failed replacement पर पुरानी booking और stock सुरक्षित। |
| E06 | Synthetic tender और direct test RPC flow | UI catalogue → bag → terms → seller approve → actual provider TEST → verified callback और ledger। |
| E07 | Delivered receipt reload, seller/counter readback, unrelated buyer deny | Assigned counter handover और independent TEST read-back, Buyer A के fresh login और Buyer B के deny के साथ। |
| E08 | Home/COD/centre-cash absent | अलग scoped rehearsal, shift discrepancy और reconciliation सहित। |
| E09 | Cancellation/return/refund absent | Separate eligible synthetic order, quarantine और original-method TEST reversal का accounting। |
| E10 | Support intake/read-back absent | Buyer complaint copy, assigned Support और route-appropriate status/receipt। |
| E11 | कुछ City routes और छह roles | All 47 original tabs plus अतिरिक्त roles का scoped route/action proof। |
| E12 | Recommendation, offer और finance promotion नहीं चलाता | Current authorized scope में offer validity, opt controls और finance evidence। |
| E13 | Historical exact origin/actor, narrow RPC allowlist | Current same-origin browser, revoked session, wrong-role DB deny और independent auth/rate evidence। |
| E14 | Historical receipt reload | Sales stop के दौरान receipt/support/refund read, backup/restore और candidate-only rollback। |
| E15 | Historical City-only build | उसी app में अलग integrated Gaon Saathi suite, City scope से अलग evidence। |

Hosted runner शुरू करने से पहले approved generated hostname, deployment ID, full SHA, reviewed asset/package digests, managed-isolated account bindings और private TEST merchant review मिलाएँ। पहले existing receipt read-only खोलें। Fresh order केवल पहले से मंज़ूर exact fixture पर चलाएँ। हर PASS को उसी source/deployment और evidence layer से जोड़ें। Field device notes अलग card में हैं। [Same-build acceptance](SAME-BUILD-ACCEPTANCE.md) · [Field test card](CITY-FIELD-TEST-CARD.md)

## E11 dashboard route rehearsal

[47 मूल dashboard विकल्प](DASHBOARD-47.csv) और rich shell के `sourceOptions` में
सभी नाम और routes मिलते हैं। [Route crosswalk](V7-DASHBOARD-47-CURRENT-CROSSWALK.md)
हर विकल्प की वर्तमान शर्त बताता है। स्थानीय Chromium में Producer की सिर्फ़
आपूर्ति सहमति, Seller और Franchise के अलग खुदरा और थोक विवरण, Delivery की
लंबित route मंज़ूरी, Counter का खुदरा आवंटन और Finance के सीमित हिसाब की जाँच
अलग भूमिकाओं से चली। Franchise का अगला पेज असफल होने पर दोबारा जाँच उसी पेज
पर गई। इस प्रमाण को local role-route QA में दर्ज करें।

Hosted rehearsal में हर मंज़ूर route के लिए exact Preview SHA, actor का
सत्यापित scope, dashboard से link, सीधे URL से प्रवेश, अपेक्षित रिकॉर्ड या
स्थिति और refresh का परिणाम दर्ज करें। अलग synthetic खाते से उसी URL का
परिणाम भी दर्ज करें। जिसका scope अभी मंज़ूर नहीं है, उसकी स्थिति कारण के
साथ लिखें। `Support/private-photo` review की स्थिति
`BLOCKED_PENDING_OPENAI_REVIEW` है। सभी 47 मूल विकल्पों के hosted परिणाम
अभी `UNVERIFIED` हैं।

## Commercial PROTECTED_TEST packet की read-only पहचान

स्थानीय helper [check_gramsetu_protected_preview.mjs](../../scripts/check_gramsetu_protected_preview.mjs) को मंज़ूर candidate record, independently observed Vercel deployment metadata, reviewed manifest bytes और authorized runner का read-only asset reader दें। Provider से READY state, Preview environment, generated deployment origin, Git SHA और deployment ID independently मिलाएँ। Manifest digest मंज़ूर review record से आए। Unsupported provider fields पर guess करने के बजाय evidence लंबित रखें।

Asset reader को उसी verified origin और marketplace asset path पर सीमित रखें। Redirect reject करें, status/size पढ़ें, access mechanism सिर्फ approved exact origin को भेजें, और probe logs में headers या response body न लिखें। Helper हर manifest asset का hash मिलाता है और build में managed enrollment, same-origin auth और payment disabled जाँचता है। आज की स्थानीय binder जाँच में 37 assets मिले। यह PROTECTED_TEST static packet की पहचान है। Rich City routes, Vercel protection, real role login और genuine provider TEST capture अपने अलग प्रमाण माँगते हैं। Historical protected runner के pins यथावत हैं।

साथ का [offline test](../../scripts/test_gramsetu_protected_preview.mjs) गलत SHA, deployment, alias, manifest, asset bytes और unsafe build state पर fail-closed व्यवहार जाँचता है। कोई production flag या deployment action इस helper में नहीं है।

## Protected Preview से वापसी की जाँच

1. बदलाव से पहले candidate और सुरक्षित पिछली Preview के deployment IDs, generated hostnames, full Git SHAs, reviewed manifest digests और हर branch/custom alias की mapping दर्ज करें। दोनों को अलग signed-out sessions में खोलकर अपेक्षित protection दर्ज करें।
2. मंज़ूर TEST candidate का pin या scope बदलने पर नया admission चलाएँ। गलत SHA, hostname, deployment ID, manifest या canceled state पर वहीं रुकें। किसी दूसरे deployment की approval को स्थानांतरित करने की जरूरत हो तो उसकी स्वतंत्र समीक्षा लें।
3. यदि वापसी जरूरी हो, केवल मंज़ूर candidate change या उसकी deployment-specific exception हटाएँ। Signed-out fresh sessions में candidate और सभी पहले से सुरक्षित addresses की protection दोबारा जाँचें। Authorized runner में सुरक्षित पिछली Preview की exact identity और response फिर मिलाएँ। Browser session, share token और personal credentials evidence में शामिल न करें।
4. स्थानीय अभ्यास में approval expiry पर candidate ने site और webhook दोनों रोके। अलग retained protected packet ने वही HTML और CSP लौटाए, जिसमें provider script खुली नहीं थी। किसी provider call या ledger write का प्रयास नहीं हुआ। वास्तविक Vercel protection, alias mapping और rollback को provider पर अलग प्रमाण चाहिए।

## Release evidence की श्रेणियाँ

| उपलब्ध प्रमाण | Release packet में स्थान | खुली जाँच |
| --- | --- | --- |
| Candidate की local Chromium जाँच | Browser automated और security regression | उसी SHA, hostname और deployment पर app के roles और वास्तविक synthetic requests |
| Socket-only PostgreSQL rehearsal और cold restore | Disposable database और stock/ledger recovery | Hosted recovery drill और staffed escalation |
| Local SDK fixture, mock capture या पुराना sandbox tender | Provider contract | अधिकृत merchant sandbox से उसी candidate पर वास्तविक TEST provider response, verified capture और ledger |
| Reviewed package का expiry तथा पुराने protected packet का local readback | Local rollback rehearsal | Vercel पर exact access, alias mapping और rollback |
| हिन्दी field card और automated accessibility | तैयार rehearsal और browser evidence | वास्तविक Android TalkBack, iPhone VoiceOver और unassisted field session |
| Ops संकेत और हिन्दी संचालन कार्ड | Local read-only Ops rehearsal | Hosted alert delivery और वास्तविक staffed handover |

Tech और Operations की अलग समीक्षा एक ही exact evidence packet पर दर्ज हो, फिर Owner का decision। उसी reviewer identity को अलग case में लिखकर दूसरी भूमिका पूरी नहीं होती। Readiness checker का complete परिणाम केवल manual release review की स्थिति है। [City field test card](CITY-FIELD-TEST-CARD.md) · [Ops recovery card](CITY-OPS-RECOVERY-CARD.md)

## Q90 में pickup slot बदलने की जाँच

स्थानीय जाँच में दो अलग खरीदारों ने एक ही उपलब्ध slot माँगा। पहला बदलाव commit होने पर प्रतीक्षा में रहे खरीदार की मूल booking, stock और payment सुरक्षित रहे। पहला बदलाव rollback होने पर उपलब्ध slot दूसरे को मिला। अलग signed TEST client जाँच में account बदलने के बाद पिछला quote और लंबित बदलाव की प्रतिक्रिया पुराने खाते से आगे नहीं गई। केवल वही response स्वीकार होता है जो पुष्टि किए गए नए slot से मेल खाए।

Database जाँच पुराने native sandbox slot RPC पर है। वर्तमान protected Preview पर अलग उपयुक्त synthetic booking से frontend confirmation, exact slot/quote, सफल बदलाव, failure पर मूल booking और replay अलग दर्ज करें। Delivered order या वास्तविक ग्राहक की booking उपयोग न करें।

## पुराने भुगतान रिकॉर्ड और पढ़ने की अनुमति

स्थानीय signed TEST में पहले से दर्ज ₹30 का भुगतान, ₹25 की धनवापसी और खरीदार की शिकायत केवल समीक्षा की अनुमति वाले session में लौटे। Database से जवाब आते समय अनुमति हटने पर रिकॉर्ड नहीं खुला। अगले refresh और उसी request को दोहराने पर सेवा ने Auth या Database तक request नहीं भेजी। विक्रेता का PDF लेने से पहले अनुमति हटने पर PDF पढ़ने वाली request भी नहीं गई। हर जवाब में `private, no-store` रहा।

मंज़ूर hosted rehearsal में अलग synthetic buyer के पहले से मौजूद order पर यही क्रम चलाएँ। खरीद, payment या refund दोबारा शुरू किए बिना मूल receipt और ledger मिलाएँ। पढ़ने की अनुमति हटाने के बाद मूल और fresh browser session दोनों में exact record की access जाँचें। यहां दर्ज स्थानीय TEST से hosted या merchant प्रमाण पूरे नहीं होते।

## Seller, Verifier और Ops के बाद offer खुलने की जाँच

अलग synthetic खातों ने एक ही draft पर seller submission, producer consent और Ops publication चलाए। Verifier की screen में सत्यापित media bytes गायब होने पर review रुका। अलग SQL fixture ने केवल उसी draft और manifest के लिए independent review जाँचा। इस publication से stock, sellable offer, order या payment नहीं बना।

अलग synthetic sale fixture में सही pickup counter पर उसी SKU का दूसरा lot उपलब्ध था। सही inspection और custody receipt को दूसरे lot से जोड़ने पर वह lot sale के लिए स्वीकार नहीं हुआ। सही lot की पुष्टि होने पर मूल offer दिखा। Source photo के अधिकार खत्म होने, lot quarantine होने या lot evidence हटने पर offer छिपा, नया quote अस्वीकार हुआ और पहले से खुले quote से checkout भी नहीं चला। Stock, slot और ledger की गिनती समान रही। Hosted rehearsal में इन्हीं परिणामों को exact approved build और synthetic evidence packet पर दोबारा सिद्ध करें।
