# City भुगतान और recovery की संचालन जाँच

यह card synthetic rehearsal और बाद में स्वीकृत City संचालन के लिए है। Actual staffed monitoring और provider access की पुष्टि commissioning में अलग लिखें।

| स्क्रीन का संकेत | अधिकृत टीम क्या जाँचे | आगे बढ़ने का प्रमाण |
| --- | --- | --- |
| भुगतान शुरू हुआ, पुष्टि देर से · भुगतान लंबित | Ops तय scope और समय मिलाए। Finance मौजूदा intent और उसी order का authoritative provider status पढ़े। | Exact provider order और ledger के मिलान से पहले नया checkout या फिर से charge शुरू करने की वजह नहीं है। अस्पष्ट होने पर incident खुला रखें। |
| अनिश्चित भुगतान की स्वतंत्र जाँच · भुगतान प्रमाण की समीक्षा | Ops घटना को प्राथमिकता दे। Finance पहले से दर्ज evidence, रकम, mode और capture ledger की स्वतंत्र पुष्टि करे। | Captured, unresolved या discrepancy का अलग निष्कर्ष लिखें। पावती, stock और settlement में बदलाव केवल अधिकृत workflow से। |
| रिफंड की अलग समीक्षा · रिफंड प्रमाण दर्ज, वापसी केस खुला | Finance और Ops अपने अलग review steps में return और original payment references मिलाएँ। | Verified reversal evidence, canonical refund posting और अलग case closure दर्ज हों। |
| ग्राहक मदद में देरी | सिर्फ़ assigned Support case में ग्राहक के order और समय की जाँच करे। | निजी complaint copy, action history और अगली समीक्षा दर्ज हों। |

स्क्रीन ताज़ा करना केवल संकेत पढ़ता है। Status उपलब्ध न हो, review access हट गया हो या response पुराना हो तो घटना को **जाँच बाकी** रखें। शून्य संकेत का मतलब केवल तय scope में उस समय कोई संकेत नहीं मिला। यह launch, release या whole-system health की मंज़ूरी नहीं है।

न्यूनतम rehearsal record में exact SHA, protected deployment ID, समय, भूमिका, signal code/priority, redacted case reference, स्वतंत्र ledger observation और अगली जिम्मेदारी लिखें। Provider references, ग्राहक का नाम, बैंक विवरण, प्रमाण की raw सामग्री और login secrets साझा log में न लिखें। Current alert delivery, on-call और thresholds का वास्तविक प्रमाण मिलने तक hosted monitoring लंबित रखें। [Ops health contract](../../scripts/gramsetu-commercial-payment/OPS-HEALTH.md) · [Same-build acceptance](SAME-BUILD-ACCEPTANCE.md)

## पुष्टि मिलने के बाद

1. Finance उसी open intent का verified provider evidence और canonical capture posting मिलाए। उसी evidence का replay एक ही capture लौटाए।
2. Ops नई server snapshot पढ़े। देर से लंबित उस भुगतान का संकेत हटना चाहिए। दूसरे लंबित भुगतान और अलग suspense या review संकेत अपनी जगह रहें।
3. अपेक्षित संकेत न बदले, या snapshot पुरानी हो, तो अलग order-level evidence मिलाएँ और मामला खुला रखें। Aggregate count से किसी एक order का भुगतान, customer receipt या case closure तय न करें।

## किसी City offer की बिक्री रोकने का rehearsal

- मान्य तारीख/समय, कारण और exact City scope दर्ज करें। एक पुराना reviewed quote और एक ताज़ा quote जाँचें। दोनों से नया checkout रुकना चाहिए, भले ही stock और slot बचे हों।
- पहले से पूरी हुई synthetic खरीद की मूल रसीद और शिकायत उसी खरीदार के fresh session में खोलें। अलग खरीदार को दोनों रिकॉर्ड से वंचित होना चाहिए। पुरानी राशि और status सुरक्षित रखें। लौटे हुए अलग stock को बिक्री में जारी न करें।
- Ops read की नई snapshot और अलग ledger counts रखें। कोई अतिरिक्त capture, receipt, complaint, refund या outbound event केवल पढ़ने से नहीं बनना चाहिए। रोक हटाने से पहले exact scope और संबंधित स्वीकृति फिर जाँचें।

## माल की प्राप्ति का जवाब न मिले

1. अधिकृत कर्मचारी **स्टॉक फिर देखें** या **स्थिति फिर जाँचें** दबाए। वर्तमान सूची और दर्ज आवाजाही में वही आवंटन, स्थान, मात्रा और हालत मिलाएँ।
2. सर्वर रिकॉर्ड में प्राप्ति दर्ज हो तो दोबारा दर्ज न करें। कम या खराब माल अलग रखें। प्राप्ति से बिक्री की मंज़ूरी नहीं मिलती।
3. पुराना अनुरोध अनिश्चित हो और फ़ॉर्म फिर खुले तो उसी मूल मात्रा, हालत और प्रमाण की पुष्टि करें। मात्रा, मार्ग या दर्ज इतिहास अलग दिखे तो मामला खुला रखें और निरीक्षक से स्वतंत्र मिलान कराएँ। नया प्रमाण या नई प्राप्ति अनुमान से न भेजें।

पहुँची पूरी मात्रा, कम मात्रा और खराब माल के उदाहरण अलग synthetic fixtures में जाँचे गए। उसी शाखा के स्थानीय PostgreSQL और Chromium प्रमाण में प्रत्येक आवंटन का एक ही custody परिणाम था। Hosted और वास्तविक स्थल की पुष्टि अलग दर्ज करें। [E04 स्थानीय प्रमाण](https://github.com/manish91082-coder/manish91082-coder.github.io/issues/49#issuecomment-8127740387) · [आवंटित काम का readback](https://github.com/manish91082-coder/manish91082-coder.github.io/issues/49#issuecomment-8127850608)
