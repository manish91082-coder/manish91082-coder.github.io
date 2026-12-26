# गाँव → शहर MVP की फ़ील्ड जाँच

**फ़ील्ड स्वीकृति PENDING है।** QA से मंज़ूर protected TEST लिंक मिलने पर शुरू करें। QA एक बार deployment ID, hostname, पूरा Git SHA, ऐप की build पहचान, CI और hosted TEST प्रमाण मिलाए। दिए हुए synthetic खाते और ऑर्डर इस्तेमाल करें। पहचान, अनुमति या फ़ोन उपलब्ध न हो तो संबंधित जाँच में **BLOCKED** और कारण दर्ज करें।

## फ़ोन पर यह क्रम चलाएँ

| कौन | काम | पास कब है |
| --- | --- | --- |
| पहली बार इस्तेमाल करने वाला हिन्दी प्रतिभागी | सामान्य होम खोलें। केवल कहें, “तस्वीर वाला सामान ढूँढिए, जितने पैक चाहिए चुनिए, और बताइए कुल कितने पैसे लगेंगे और सामान कहाँ और कब मिलेगा।” फिर उनसे थैला और मदद ढूँढने को कहें। | चार बड़े रास्ते और चार स्थायी shortcuts अलग पहचान में आएँ। प्रतिभागी अपने शब्दों में पैक, कुल, चेतावनी, लेने की जगह और समय समझाए। पहला अटकाव लिखें। आसान मोड अगर प्रतिभागी खुद ढूँढता है तो दर्ज करें। संकेत देने के बाद की कोशिश अलग लिखें। |
| Android Chrome + TalkBack | सामान्य होम से उत्पाद, मात्रा, थैला और checkout समीक्षा खोलें। बड़े text size पर कटी जानकारी और एक गलत PIN का हिन्दी संदेश जाँचें। भरे synthetic थैले में आसान मोड खोलें। | नियंत्रणों के बोले गए नाम, फ़ोकस का क्रम, गलती का संदेश और कुल राशि समझ में आएँ। बड़े text में कोई ज़रूरी जानकारी न कटे। आसान मोड में वही SKU, मात्रा, कुल, चेतावनी और सहमति स्थिति दिखे। |
| iPhone Safari + VoiceOver | वही फ़ोन वाला क्रम और वही synthetic थैला इस्तेमाल करें। | iPhone का नतीजा अलग दर्ज करें। सुने गए नाम, फ़ोकस, हिन्दी गलती, बड़ा text और आसान मोड के लिए वही अपेक्षाएँ जाँचें। |
| Synthetic खरीदार और अलग assigned city counter | एक मंज़ूर TEST ऑर्डर पर केंद्र, समय और मात्रा मिलाएँ। स्वीकृत गलत-भूमिका जाँच के बाद assigned counter से एक बार सामान सौंपें। खरीदार नए ऐप सत्र में वही रसीद खोले और ऑर्डर से मदद तक पहुँचे। | गलत भूमिका से handover और दूसरे खरीदार से रसीद खोलना अस्वीकृत हो। सही counter को सही अगला कदम मिले। नए सत्र में खरीदार को उसी ऑर्डर की रसीद और ताज़ा स्थिति दिखे। दोनों फ़ोन इस्तेमाल करने पर भी उसी handover को दोबारा न भेजें। |
| अधिकृत operator और स्वतंत्र observer | कोई मंज़ूर pickup exception हो तो उसके लिए आवंटित भूमिका से एक बार अभ्यास करें। अलग synthetic fixture चाहिए तो वही इस्तेमाल करें जिसकी QA ने पुष्टि की हो। | Counter और खरीदार के अगले कदम स्पष्ट हों। ग्राहक की स्थिति और रसीद फिर खुलें। उपयुक्त scenario उपलब्ध न हो तो कारण सहित **BLOCKED** लिखें। |

## हर नतीजे के साथ दर्ज करें

- एक बार पूरे सत्र के लिए TEST build पहचान और masked scenario reference लिखें।
- प्रत्येक पंक्ति में समय, device model, OS/browser, इस्तेमाल किए गए screen reader और उसका version, भाषा और text size, app route, मदद मिली या नहीं, **PASS / FAIL / BLOCKED**, पहला अटकाव और redacted evidence reference लिखें।
- प्रतिभागी का नाम, फ़ोन नंबर, पता, OTP, भुगतान जानकारी, credentials या पूरा order reference साझा नोट में न रखें।

यह कार्ड Q01, Q05, Q55, Q67, Q107 और E01/E07/E10/E14 के फ़ील्ड हिस्सों से जुड़ा है। E10 में यहाँ ऑर्डर से मदद तक पहुँच की जाँच है। Support/private-photo की बाधित समीक्षा **BLOCKED_PENDING_OPENAI_REVIEW** है। Hosted भुगतान, stock, ledger, privacy और recovery के प्रमाण उसी build के acceptance record में दर्ज होंगे। Merchant, media rights और owner release approvals commissioning checklist में दर्ज होंगे। [Same-build acceptance](SAME-BUILD-ACCEPTANCE.md) · [Commissioning checklist](../CITY-COMMERCIAL-COMMISSIONING-CHECKLIST.md)

## संलग्न स्थानीय QA प्रमाण

- हिन्दी PIN और खोज में field error, पिकअप की अपुष्ट स्थिति और असफल जाँच के अलग संदेश। [QA #49](https://github.com/manish91082-coder/manish91082-coder.github.io/issues/49#issuecomment-8098789446)
- खरीदार को दर्ज pickup समय, पैकिंग बाकी होने या handover पूरा होने की स्थिति, और रसीद की account isolation। [QA #49](https://github.com/manish91082-coder/manish91082-coder.github.io/issues/49#issuecomment-8099157066)
- आवंटित stock कार्रवाई से पहले ताज़ा सूची और बदली हुई मात्रा पर नई पुष्टि। [QA #49](https://github.com/manish91082-coder/manish91082-coder.github.io/issues/49#issuecomment-8099497562)

इन checkpoints के Chromium परिणाम स्थानीय synthetic प्रमाण हैं। ऊपर के फ़ोन और प्रतिभागी परिणाम अभी **PENDING** हैं।
