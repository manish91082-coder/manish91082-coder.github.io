# गाँव → शहर MVP की फ़ील्ड जाँच

स्थिति **PENDING**। उसी मंज़ूर protected TEST build पर करें जिसकी CI और hosted TEST जाँच पास हो चुकी हो। पहले deployment ID, exact hostname, Git SHA, test scenario और app में दिख रही build पहचान मिलाएँ। पहचान न मिले तो **BLOCKED** दर्ज करें।

| कौन और किस डिवाइस पर | क्या करना है | क्या दर्ज करें |
| --- | --- | --- |
| पहली बार इस्तेमाल करने वाला कम पढ़ने वाला हिन्दी प्रतिभागी, वास्तविक फ़ोन | सामान्य होम खोलें। केवल कहें, “तस्वीर वाला सामान ढूँढिए। जितने पैक चाहिए चुनिए। कुल पैसे और सामान लेने की जगह और समय बताइए।” थैला और मदद ढूँढने दें। | चार बड़े रास्ते और चार स्थायी shortcuts अलग मिलते हैं या नहीं। प्रतिभागी अपने शब्दों में पैक, कुल राशि, चेतावनी और pickup समझा पाया या नहीं। सामान्य होम से पूरा, आसान मोड खुद ढूँढकर पूरा, या पहला अटकाव। मदद देकर की गई दूसरी कोशिश अलग लिखें। |
| Android Chrome + TalkBack और iPhone Safari + VoiceOver | हिन्दी होम से उत्पाद, पैक, मात्रा बदलने का नियंत्रण, थैला और checkout की समीक्षा खोलें। फ़ोन का text size बढ़ाकर एक बार दोहराएँ। पहले से भरे synthetic थैले के साथ आसान मोड बदलें। | दोनों उपकरणों के लिए अलग पंक्ति। बोला गया नाम, focus का क्रम, कुल या error की घोषणा, पढ़ने में कटी जानकारी और पहला blocker। मोड बदलने पर वही SKU, मात्रा, कुल, चेतावनी और सहमति की स्थिति मिलनी चाहिए। |
| Synthetic buyer और अलग assigned city counter | सामान्य रास्ते से मंज़ूर TEST order इस्तेमाल करें। पहले pickup विवरण मिलाएँ, फिर गलत भूमिका से handover का अस्वीकार और assigned भूमिका से सही handover देखें। Buyer नई session में वही receipt खोले और order से मदद ढूँढे। | अलग भूमिकाएँ, booking/receipt के redacted references, मात्रा, कुल, केंद्र, handover और निजी complaint copy। दूसरा buyer receipt नहीं खोल पाता। OTP, payment जानकारी और credentials दर्ज न करें। |
| अधिकृत operator और independent observer | उसी scenario में मंज़ूर pickup exception या support rehearsal चलाएँ। उपलब्ध न होने पर उसका कारण दर्ज करें। | जिस counter या role को कार्रवाई मिली, उसके दिखे अगले कदम, ग्राहक को दिखी स्थिति और receipt उपलब्ध रहने का प्रमाण। |

हर observation में समय, device model, OS/browser और assistive technology का version, language/text setting, app route, unassisted या assisted, PASS/FAIL/BLOCKED और redacted evidence reference लिखें। Screen reader उपलब्ध न हो तो उसका परिणाम BLOCKED रहेगा। फ़ील्ड notes में नाम, फ़ोन, असली पता या पूरा order reference न रखें।

यह कार्ड Q01, Q67, Q107 और E01/E07/E10/E14 की field observations दर्ज करता है। Hosted भुगतान, stock, ledger, privacy और recovery के अपने evidence बने रहेंगे। दो ब्राउज़र widths और automated accessibility परिणाम अलग दर्ज करें। Release checklist में वास्तविक फ़ील्ड स्वीकृति, merchant, rights और owner approvals अलग हैं। [Same-build acceptance](SAME-BUILD-ACCEPTANCE.md) · [Commissioning checklist](../CITY-COMMERCIAL-COMMISSIONING-CHECKLIST.md)
