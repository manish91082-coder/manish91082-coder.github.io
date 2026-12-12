const esc = value => String(value == null ? "" : value).replace(/[&<>"']/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[ch]));

const DIVISIONS = [
  ["VILLAGE_ORIGIN","गाँव में उगा / बना उत्पाद"],
  ["LOCAL_SPECIAL_FOOD","मध्य प्रदेश का स्थानीय स्वाद"],
  ["ARTS_CRAFTS_HANDLOOM","कला, हस्तशिल्प और हैंडलूम"]
];

const APPLICANT_TYPES = [
  ["INDIVIDUAL","व्यक्तिगत उद्यमी / उत्पादक"],
  ["FARMER","किसान / पशुपालक"],
  ["SHG","महिला SHG / स्वयं सहायता समूह"],
  ["FPO","FPO / FPC / सहकारी समूह"],
  ["PROPRIETORSHIP","एकल स्वामित्व व्यवसाय"],
  ["PARTNERSHIP","साझेदारी फर्म"],
  ["LLP","LLP"],
  ["PRIVATE_LIMITED","प्राइवेट लिमिटेड कंपनी"],
  ["SOCIETY_TRUST","सोसायटी / ट्रस्ट / संस्था"],
  ["OTHER","अन्य"]
];

const PRODUCER_TYPES = [
  ["FARMER","किसान / खेती / पशुपालन"],
  ["SHG","महिला SHG"],
  ["FPO","FPO / FPC"],
  ["ARTISAN","कारीगर / कलाकार"],
  ["WEAVER","बुनकर"],
  ["FOOD_MAKER","खाद्य निर्माता"],
  ["VILLAGE_MANUFACTURER","गाँव आधारित निर्माता"],
  ["HOME_ENTERPRISE","घरेलू उद्यम"],
  ["OTHER","अन्य"]
];

const ACTIVITIES = [
  ["GROWN","उगाना"],
  ["HARVESTED","कटाई / संग्रह"],
  ["MADE","बनाना"],
  ["PROCESSED","प्रोसेस करना"],
  ["PACKED","पैक करना"],
  ["ASSEMBLED","जोड़ना / असेंबल करना"]
];

const PARTNER_TYPES = [
  ["COLLECTION","कलेक्शन पॉइंट"],
  ["LOCAL_STORE","स्थानीय स्टोर"],
  ["FULFILMENT","पैकिंग / Fulfilment केंद्र"],
  ["DELIVERY","डिलीवरी पार्टनर"],
  ["DISTRICT_OPERATIONS","जिला संचालन सहयोगी"],
  ["REGIONAL_OPERATIONS","क्षेत्रीय संचालन सहयोगी"]
];

const TERRITORY_TYPES = [
  ["STATE","राज्य"],
  ["REGION","क्षेत्र / डिवीजन"],
  ["DISTRICT","जिला"],
  ["BLOCK","तहसील / ब्लॉक"],
  ["VILLAGE","गाँव"],
  ["WARD","वार्ड"],
  ["PINCODE","पिनकोड क्षेत्र"]
];

const DOCS = {
  producer: [
    ["ENTITY_REGISTRATION","संस्था / समूह पंजीकरण प्रमाण (जहाँ लागू हो)"],
    ["AUTHORITY_LETTER","अधिकृत प्रतिनिधि पत्र (जहाँ लागू हो)"],
    ["SITE_ADDRESS_PROOF","उत्पादन स्थल / पते का प्रमाण"],
    ["ACTIVITY_EVIDENCE","उत्पादन / खेती / कारीगरी का प्रमाण"],
    ["PRODUCT_PHOTO","उत्पाद की वास्तविक तस्वीर"],
    ["FSSAI_LICENSE","FSSAI लाइसेंस (खाद्य व्यवसाय पर लागू होने पर)"],
    ["GST_REGISTRATION","GST पंजीकरण (लागू होने पर)"],
    ["OTHER_LICENSE","अन्य श्रेणी-विशिष्ट लाइसेंस (लागू होने पर)"]
  ],
  seller: [
    ["ENTITY_REGISTRATION","व्यवसाय / संस्था पंजीकरण (जहाँ लागू हो)"],
    ["AUTHORITY_LETTER","अधिकृत प्रतिनिधि पत्र"],
    ["PICKUP_ADDRESS_PROOF","दुकान / Pickup स्थान का प्रमाण"],
    ["GST_REGISTRATION","GST पंजीकरण या छूट / applicability स्थिति"],
    ["FSSAI_LICENSE","FSSAI लाइसेंस (खाद्य व्यवसाय पर लागू होने पर)"],
    ["PRODUCT_CATALOGUE","उत्पाद सूची / Catalogue"],
    ["BRAND_AUTHORIZATION","ब्रांड / वितरण अनुमति (जहाँ लागू हो)"]
  ],
  partner: [
    ["ENTITY_REGISTRATION","व्यवसाय / संस्था पंजीकरण (जहाँ लागू हो)"],
    ["AUTHORITY_LETTER","अधिकृत प्रतिनिधि पत्र"],
    ["FACILITY_ADDRESS_PROOF","स्टोर / गोदाम / केंद्र का पता प्रमाण"],
    ["VEHICLE_RC","वाहन पंजीकरण (डिलीवरी मॉडल पर लागू होने पर)"],
    ["VEHICLE_INSURANCE","वाहन बीमा (लागू होने पर)"],
    ["DRIVING_LICENCE","वैध ड्राइविंग अनुमति (वाहन चलाने पर लागू होने पर)"],
    ["FACILITY_PHOTO","सुविधा / उपकरण का प्रमाण"],
    ["SAFETY_EQUIPMENT","सुरक्षा उपकरण / handling क्षमता का प्रमाण"]
  ],
  franchise: [
    ["ENTITY_REGISTRATION","व्यवसाय / संस्था पंजीकरण (जहाँ लागू हो)"],
    ["AUTHORITY_LETTER","अधिकृत प्रतिनिधि पत्र"],
    ["PREMISES_ADDRESS_PROOF","प्रस्तावित परिसर / कार्यालय का पता प्रमाण"],
    ["CAPABILITY_EVIDENCE","टीम, सुविधा और संचालन क्षमता का प्रमाण"],
    ["FINANCIAL_CAPABILITY","वित्तीय क्षमता का प्रमाण (सुरक्षित समीक्षा में, अभी अपलोड नहीं)"],
    ["LOCAL_EXPERIENCE","क्षेत्रीय संचालन अनुभव / संदर्भ"],
    ["OTHER_LICENSE","स्थानीय व्यवसाय / संचालन अनुमति (जहाँ लागू हो)"]
  ]
};

const CONFIG = {
  producer: {
    code:"PRODUCER",
    title:"उत्पादक / निर्माता पंजीकरण",
    subtitle:"किसान, पशुपालक, SHG, FPO, कारीगर, बुनकर, खाद्य निर्माता या ग्रामीण उद्यम के लिए",
    orgTypes:[["PRODUCER","उत्पादक"],["SHG","SHG"],["FPO","FPO / सहकारी संस्था"],["MANUFACTURER","निर्माता"]],
    steps:["आवेदक","संस्था और संपर्क","उत्पादन स्थल","उत्पाद और क्षमता","प्रमाण और सहमति"],
    documents:DOCS.producer
  },
  seller: {
    code:"SELLER",
    title:"विक्रेता / व्यवसाय पंजीकरण",
    subtitle:"दुकान, वितरक, निर्माता या अपने उत्पाद बेचने वाले व्यवसाय के लिए",
    orgTypes:[["SELLER","विक्रेता"],["MANUFACTURER","निर्माता"],["FPO","FPO / सहकारी संस्था"],["SHG","SHG"]],
    steps:["आवेदक","व्यवसाय और संपर्क","दुकान / Pickup पता","उत्पाद और Fulfilment","प्रमाण और सहमति"],
    documents:DOCS.seller
  },
  partner: {
    code:"LOCAL_PARTNER",
    title:"कलेक्शन / Fulfilment / डिलीवरी पार्टनर पंजीकरण",
    subtitle:"स्थानीय कलेक्शन, स्टोर, पैकिंग, fulfilment, delivery और क्षेत्रीय सेवाओं के लिए",
    orgTypes:[["LOCAL_PARTNER","स्थानीय सेवा पार्टनर"]],
    steps:["आवेदक","व्यवसाय और संपर्क","सेवा क्षेत्र","वाहन / सुविधा और क्षमता","प्रमाण और सहमति"],
    documents:DOCS.partner
  },
  franchise: {
    code:"FRANCHISE",
    title:"Franchise / क्षेत्रीय संचालन आवेदन",
    subtitle:"राज्य, क्षेत्र, जिला, ब्लॉक, गाँव / वार्ड और स्थानीय संचालन मॉडल के लिए",
    orgTypes:[["FRANCHISE_OPERATOR","फ्रेंचाइज़ ऑपरेटर"]],
    steps:["आवेदक","उद्यम और संपर्क","प्रस्तावित क्षेत्र","सेवा मॉडल और क्षमता","प्रमाण और सहमति"],
    documents:DOCS.franchise
  }
};

function selectOptions(options, firstLabel) {
  return '<option value="">' + esc(firstLabel || "चुनें") + '</option>' +
    options.map(function (item) {
      var value = Array.isArray(item) ? item[0] : item;
      var label = Array.isArray(item) ? item[1] : item;
      return '<option value="' + esc(value) + '">' + esc(label) + '</option>';
    }).join("");
}

function field(label, name, type, options, placeholder, required, extra) {
  var req = required ? " required" : "";
  var attrs = extra || "";
  var html = '<div class="gs-reg-field"><label for="gs-reg-' + esc(name) + '">' + esc(label) + (required ? ' <span aria-hidden="true">*</span>' : '') + '</label>';
  if (type === "select") {
    html += '<select id="gs-reg-' + esc(name) + '" name="' + esc(name) + '"' + req + '>' + selectOptions(options || [], "विकल्प चुनें") + '</select>';
  } else if (type === "textarea") {
    html += '<textarea id="gs-reg-' + esc(name) + '" name="' + esc(name) + '" rows="3" placeholder="' + esc(placeholder || "") + '"' + req + ' ' + attrs + '></textarea>';
  } else {
    html += '<input id="gs-reg-' + esc(name) + '" name="' + esc(name) + '" type="' + esc(type || "text") + '" placeholder="' + esc(placeholder || "") + '"' + req + ' ' + attrs + '>';
  }
  html += '<small class="gs-reg-error" data-gs-reg-error-for="' + esc(name) + '" aria-live="polite"></small></div>';
  return html;
}

function choiceGroup(title, name, options, required, note) {
  return '<fieldset class="gs-reg-choice-group" data-gs-reg-choice-group="' + esc(name) + '"' + (required ? ' data-required="true"' : '') + '><legend>' + esc(title) + (required ? ' *' : '') + '</legend>' +
    '<div class="gs-reg-choice-grid">' + options.map(function (item) {
      var value = item[0], label = item[1];
      return '<label class="gs-reg-choice"><input type="checkbox" name="' + esc(name) + '[]" value="' + esc(value) + '"><span>' + esc(label) + '</span></label>';
    }).join("") + '</div>' + (note ? '<small class="gs-reg-help">' + esc(note) + '</small>' : '') +
    '<small class="gs-reg-error" data-gs-reg-error-for="' + esc(name) + '" aria-live="polite"></small></fieldset>';
}

function stepPanel(index, title, hint, body) {
  return '<section class="gs-reg-step-panel" data-gs-reg-step-panel="' + index + '"' + (index === 1 ? '' : ' hidden') + '>' +
    '<div class="gs-reg-step-heading"><div><p class="gs-kicker">चरण ' + index + '</p><h3>' + esc(title) + '</h3><p>' + esc(hint) + '</p></div><span class="gs-reg-required-note">* जरूरी जानकारी</span></div>' +
    '<div class="gs-reg-form-grid">' + body + '</div></section>';
}

function applicantStep(config) {
  return field("आप किस रूप में आवेदन कर रहे हैं?", "applicant_type", "select", APPLICANT_TYPES, "", true) +
    field("पंजीकरण का प्रकार", "organisation_type", "select", config.orgTypes, "", true) +
    field("आवेदक / अधिकृत व्यक्ति का पूरा नाम", "representative_name", "text", null, "अपना नाम लिखें", true, 'autocomplete="name" maxlength="120"') +
    field("प्रतिनिधि की भूमिका", "representative_role", "select", [
      ["SELF","स्वयं / Owner"],["OWNER","मालिक"],["AUTHORISED_REPRESENTATIVE","अधिकृत प्रतिनिधि"],["GROUP_COORDINATOR","समूह समन्वयक"],["DIRECTOR","Director / Partner"],["OPERATIONS_CONTACT","Operations संपर्क"]
    ], "", true) +
    '<div class="gs-reg-full gs-reg-note"><b>अभी केवल Demo Form है।</b> इसमें वास्तविक निजी फोन, ईमेल, Aadhaar, PAN, बैंक विवरण या दस्तावेज़ न भरें। इस पृष्ठ पर कुछ server/database में जमा नहीं होता।</div>';
}

function organisationStep(kind, config) {
  return field("व्यवसाय / संस्था का सार्वजनिक नाम", "public_name", "text", null, "ग्राहक को जो नाम दिखेगा", true, 'maxlength="160"') +
    field("कानूनी नाम (यदि अलग हो)", "legal_name", "text", null, "दस्तावेज़ में दर्ज कानूनी नाम", false, 'maxlength="180"') +
    field("ईमेल संपर्क (Demo placeholder)", "contact_email", "email", null, "demo@example.com", true, 'autocomplete="email"') +
    field("मोबाइल संपर्क (Demo placeholder)", "contact_phone", "tel", null, "9876543210 (केवल उदाहरण)", true, 'inputmode="numeric" pattern="[6-9][0-9]{9}" maxlength="10" autocomplete="tel"') +
    field("व्यवसाय / संस्था की प्रकृति", "business_stage", "select", [
      ["NEW","नया व्यवसाय / शुरुआत"],["OPERATING","पहले से चल रहा है"],["PILOT","सीमित Pilot"],["EXPANDING","विस्तार करना चाहते हैं"]
    ], "", true) +
    field("वेबसाइट / सार्वजनिक संदर्भ (वैकल्पिक)", "public_reference_url", "url", null, "https://example.com", false);
}

function locationStep(kind, districts) {
  var siteLabel = kind === "producer" ? "उत्पादन स्थल का नाम" : kind === "seller" ? "दुकान / Pickup स्थल का नाम" : kind === "franchise" ? "प्रस्तावित कार्यालय / केंद्र का नाम" : "सेवा केंद्र / गोदाम का नाम";
  var villageLabel = kind === "producer" ? "गाँव / उत्पादन locality" : "गाँव / कस्बा / locality";
  var siteRequired = kind === "seller" || kind === "partner";
  return field(siteLabel, "site_name", "text", null, "स्थल / इकाई का नाम", siteRequired) +
    field(villageLabel, "village", "text", null, "गाँव, वार्ड या कस्बा", true, 'maxlength="120"') +
    field("ग्राम पंचायत / वार्ड", "gram_panchayat", "text", null, "जहाँ लागू हो", false) +
    field("ब्लॉक / तहसील", "block_or_tehsil", "text", null, "ब्लॉक / तहसील", false) +
    field("जिला", "district", "select", (districts || []).map(function (d) { return [d,d]; }), "", true) +
    field("राज्य", "state", "select", [["Madhya Pradesh","मध्य प्रदेश"]], "", true) +
    field("पिनकोड", "pincode", "text", null, "6 अंकों का पिनकोड", siteRequired, 'inputmode="numeric" pattern="[0-9]{6}" maxlength="6" data-gs-reg-conditional-pincode') +
    field("पूरा स्थल / Pickup पता (Demo placeholder)", "site_address_summary", "textarea", null, "मकान/सड़क/लैंडमार्क का काल्पनिक उदाहरण; असली निजी पता न लिखें", siteRequired, 'maxlength="500"') +
    '<div class="gs-reg-full gs-reg-note">जिला और locality चुने जाने से सेवा उपलब्धता, territory allocation या उत्पाद की origin verification अपने आप प्रमाणित नहीं होती।</div>';
}

function operatingStep(kind) {
  if (kind === "producer") {
    return field("उत्पादक का प्रकार", "producer_type", "select", PRODUCER_TYPES, "", true) +
      field("उत्पाद विभाग", "division", "select", DIVISIONS, "", true) +
      choiceGroup("आप कौन-से काम वास्तव में करते हैं?", "activity_types", ACTIVITIES, true, "एक से अधिक चुन सकते हैं; जो काम खुद नहीं करते, उसे न चुनें।") +
      field("उत्पाद / फसल / कारीगरी के उदाहरण", "product_examples", "textarea", null, "एक या अधिक उत्पाद के नाम और प्रकार", true, 'maxlength="1400"') +
      field("उत्पादन प्रक्रिया का सार", "production_summary", "textarea", null, "कैसे उगाते / बनाते / प्रोसेस / पैक करते हैं?", true, 'maxlength="1800"') +
      field("मासिक / मौसमी क्षमता का विवरण", "capacity_summary", "textarea", null, "मात्रा और इकाई के साथ अनुमान; अभी केवल Demo", false, 'maxlength="900"') +
      field("मौसमी उपलब्धता", "seasonality", "select", [["YEAR_ROUND","पूरे वर्ष"],["SEASONAL","मौसमी"],["MADE_TO_ORDER","Order मिलने पर बनाते हैं"],["IRREGULAR","अभी नियमित नहीं"]], "", true) +
      field("भंडारण / पैकिंग सुविधा", "storage_facilities", "textarea", null, "कमरा, गोदाम, शीत भंडारण, पैकिंग आदि; जो लागू हो", false, 'maxlength="700"');
  }
  if (kind === "seller") {
    return field("आप किसके उत्पाद बेचेंगे?", "seller_relationship", "select", [
      ["OWN_MANUFACTURE","अपने बनाए उत्पाद"],["PRODUCER_GROUP","किसान / SHG / FPO से"],["DISTRIBUTOR","अधिकृत वितरक"],["LOCAL_RETAIL","स्थानीय दुकान / Retail"],["MIXED","एक से अधिक स्रोत"]
    ], "", true) +
      field("उत्पाद विभाग", "division", "select", DIVISIONS, "", true) +
      field("कौन-सी उत्पाद श्रेणियाँ बेचेंगे?", "selling_categories", "textarea", null, "उदाहरण: खाद्य, मसाले, हस्तशिल्प, हैंडलूम", true, 'maxlength="1200"') +
      field("Pickup / Dispatch का तरीका", "fulfilment_mode", "select", [
        ["SELLER_DISPATCH","अपने स्थान से Dispatch"],["STORE_DISPATCH","स्थानीय दुकान / स्टोर से"],["PARTNER_HANDOVER","GramSetu स्वीकृत पार्टनर को सौंपना"],["CUSTOMER_PICKUP","ग्राहक Pickup"],["MADE_TO_ORDER","Order के बाद बनाना"]
      ], "", true) +
      field("GST स्थिति", "gst_status", "select", [
        ["REGISTERED","GST पंजीकृत"],["NOT_REGISTERED","GST पंजीकरण नहीं"],["EXEMPT_OR_NOT_APPLICABLE","छूट / लागू नहीं (कारण बाद में जाँचा जाएगा)"],["UNSURE","समझने / जाँचने में सहायता चाहिए"]
      ], "", true) +
      field("Food business / FSSAI स्थिति", "fssai_status", "select", [
        ["LICENSED","लाइसेंस उपलब्ध"],["APPLIED","आवेदन किया है"],["NOT_APPLICABLE","लागू नहीं"],["UNSURE","लागू होता है या नहीं, जाँच बाकी"]
      ], "", true) +
      field("दुकान / Pickup का सामान्य समय", "pickup_hours", "text", null, "जैसे: सोमवार-शनिवार, 10 से 6", false) +
      field("वर्तमान पैकिंग / स्टॉक व्यवस्था", "seller_capacity_summary", "textarea", null, "भंडारण, पैकिंग, कितने SKU सँभाल सकते हैं", false, 'maxlength="1000"');
  }
  if (kind === "partner") {
    return field("पार्टनर की सेवा श्रेणी", "partner_type", "select", PARTNER_TYPES, "", true) +
      choiceGroup("आप कौन-सी सेवाएँ दे सकते हैं?", "service_capabilities", [
        ["PICKUP","कलेक्शन / Pickup"],["LOCAL_STORE","स्थानीय स्टोर"],["PACKING","पैकिंग"],["FULFILMENT","Fulfilment"],["LAST_MILE_DELIVERY","Last-mile delivery"],["CUSTOMER_HANDOVER","ग्राहक को सुपुर्दगी"],["CUSTOMER_SUPPORT","स्थानीय ग्राहक सहायता"]
      ], true, "सिर्फ वही सेवाएँ चुनें जिनकी वास्तविक व्यवस्था है।") +
      field("वाहन का प्रकार (लागू होने पर)", "vehicle_types", "select", [
        ["NONE","वाहन आधारित सेवा नहीं"],["TWO_WHEELER","दो पहिया"],["THREE_WHEELER","तीन पहिया"],["FOUR_WHEELER","चार पहिया"],["LIGHT_COMMERCIAL","हल्का मालवाहक"],["MULTIPLE","एक से अधिक प्रकार"]
      ], "", true) +
      field("वाहन / टीम / उपकरण की क्षमता", "capacity_notes", "textarea", null, "उदाहरण: वाहन की संख्या, स्टाफ, पैकिंग क्षेत्र, handling उपकरण", true, 'maxlength="1400"') +
      field("टीम में काम करने वाले लोगों की संख्या", "team_size", "number", null, "जैसे 2", false, 'min="0" max="10000" step="1"') +
      field("काम के दिन और समय", "service_hours", "text", null, "जैसे: सप्ताह में 6 दिन, सुबह 9 से शाम 7", false) +
      field("विशेष handling क्षमता", "handling_capabilities", "select", [
        ["AMBIENT","सामान्य / Ambient सामान"],["FRAGILE","नाज़ुक सामान"],["PERISHABLE","नाशवान वस्तु (नियम/उपकरण जाँच के बाद)"],["COLD_CHAIN","Cold-chain (प्रमाण और उपकरण जरूरी)"],["MIXED","एक से अधिक"]
      ], "", true);
  }
  return field("प्रस्तावित क्षेत्र का प्रकार", "territory_type", "select", TERRITORY_TYPES, "", true) +
    field("प्रस्तावित क्षेत्र / जिला / locality का नाम", "requested_territory_name", "text", null, "क्षेत्र का नाम; यह अभी allocation नहीं है", true, 'maxlength="180"') +
    field("प्रस्तावित सेवा मॉडल", "service_model", "select", [
      ["STATE_OPERATIONS","राज्य संचालन समन्वय"],["REGIONAL_COORDINATION","क्षेत्र / डिवीजन संचालन"],["DISTRICT_OPERATIONS","जिला संचालन"],["BLOCK_FULFILMENT","ब्लॉक / तहसील Fulfilment"],["VILLAGE_STORE","गाँव / वार्ड / स्थानीय स्टोर"],["COLLECTION_NETWORK","कलेक्शन नेटवर्क"],["DELIVERY_NETWORK","डिलीवरी नेटवर्क"],["MIXED_SERVICES","एक से अधिक सेवाएँ"]
    ], "", true) +
    choiceGroup("आप कौन-सी जिम्मेदारियाँ सँभाल सकते हैं?", "franchise_services", [
      ["PRODUCER_COORDINATION","उत्पादक / विक्रेता समन्वय"],["COLLECTION","कलेक्शन"],["STORAGE","भंडारण"],["PACKING","पैकिंग"],["FULFILMENT","Fulfilment"],["LOCAL_DELIVERY","स्थानीय डिलीवरी"],["CUSTOMER_SUPPORT","ग्राहक सहायता"],["LOCAL_TRAINING","स्थानीय प्रशिक्षण"]
    ], true) +
    field("स्थानीय टीम, परिसर और अनुभव", "capacity_notes", "textarea", null, "सुविधा, टीम आकार, स्थानीय नेटवर्क, पूर्व अनुभव और संचालन योजना", true, 'maxlength="1800"') +
    field("प्रस्तावित शुरुआत की समय-सीमा", "proposed_start_window", "select", [
      ["IMMEDIATE_AFTER_APPROVAL","जाँच और स्वीकृति के बाद"],["WITHIN_30_DAYS","30 दिन के भीतर"],["WITHIN_90_DAYS","90 दिन के भीतर"],["EXPLORATORY","अभी केवल जानकारी / रुचि"]
    ], "", true) +
    '<div class="gs-reg-full gs-reg-note">कोई Franchise fee, deposit, royalty, guaranteed income, ROI या territory exclusivity यहाँ घोषित नहीं की गई है। ये शर्तें unit economics, owner approval और कानूनी agreement के बाद ही तय होंगी।</div>';
}

function documentStep(config) {
  return '<div class="gs-reg-full gs-reg-note"><b>अभी कोई file upload नहीं होगा।</b> यह सूची केवल बताती है कि आगे सुरक्षित verification में कौन-सा प्रमाण माँगा जा सकता है। Aadhaar, PAN नंबर, बैंक नंबर या दस्तावेज़ यहाँ न लिखें।</div>' +
    choiceGroup("कौन-से प्रमाण आगे उपलब्ध करा सकेंगे?", "documents_available", config.documents, false, "लागू न होने वाले दस्तावेज़ न चुनें। कोई file इस demo में जमा नहीं होती।") +
    field("जो प्रमाण अभी उपलब्ध नहीं हैं, उनकी स्थिति", "documents_pending_notes", "textarea", null, "वैकल्पिक: कौन-सा प्रमाण बाद में जुटाना होगा", false, 'maxlength="900"') +
    field("क्या किसी लाइसेंस / अनुमति की लागू होने की स्थिति स्पष्ट करनी है?", "compliance_questions", "textarea", null, "लागू हो तो प्रश्न लिखें; actual license number न लिखें", false, 'maxlength="900"');
}

function reviewStep() {
  return '<div class="gs-reg-full gs-reg-note"><b>आवेदन जमा करने से पहले जाँचें।</b> अगला बटन local preview बनाएगा; अभी कोई वास्तविक registration request, account, territory assignment या seller approval नहीं बनेगा।</div>' +
    '<div class="gs-reg-review" data-gs-reg-review aria-live="polite"><strong>Preview अभी तैयार नहीं है</strong><p>पिछले चरणों की जानकारी भरकर आगे आएँ।</p></div>' +
    '<label class="gs-reg-consent"><input type="checkbox" name="consent_application_processing" value="GRANTED" required><span>मैं पुष्टि करता/करती हूँ कि दिए गए Demo विवरण सत्य हैं और भविष्य में वास्तविक आवेदन के लिए अलग privacy notice पढ़कर सहमति आवश्यक होगी। *</span></label>' +
    '<label class="gs-reg-consent"><input type="checkbox" name="consent_contact_followup" value="GRANTED" required><span>मैं आवेदन के संबंध में संपर्क किए जाने की सहमति देता/देती हूँ। यह केवल Demo consent है; कोई message नहीं भेजा जाएगा। *</span></label>' +
    '<label class="gs-reg-consent optional"><input type="checkbox" name="consent_public_profile" value="GRANTED"><span>भविष्य में स्वीकृत सार्वजनिक प्रोफ़ाइल के बारे में मुझे अलग से विकल्प दिखाया जाए। अभी कोई public profile प्रकाशित नहीं होगी।</span></label>' +
    '<input type="hidden" name="notice_version" value="GRAMSETU-REGISTRATION-DEMO-1.0">';
}

function buildStepFields(kind, districts) {
  var districtField = '<div class="gs-reg-field"><label for="gs-reg-district">जिला <span aria-hidden="true">*</span></label><select id="gs-reg-district" name="district" required><option value="">जिला चुनें</option>' +
    (districts || []).map(function (d) { return '<option value="' + esc(d) + '">' + esc(d) + '</option>'; }).join("") + '</select><small class="gs-reg-error" data-gs-reg-error-for="district"></small></div>';
  var location = locationStep(kind, districts).replace(
    field("जिला", "district", "select", (districts || []).map(function (d) { return [d,d]; }), "", true),
    districtField
  );
  return [
    stepPanel(1, "आवेदक का प्रकार", "किसकी ओर से और किस भूमिका में आवेदन है, यह स्पष्ट करें।", applicantStep(CONFIG[kind])),
    stepPanel(2, "व्यवसाय / संस्था और संपर्क", "सार्वजनिक नाम, कानूनी नाम और authorised representative की जानकारी।", organisationStep(kind, CONFIG[kind])),
    stepPanel(3, "काम का वास्तविक स्थान", "वह locality बताएँ जहाँ उत्पादन, दुकान, कार्यालय या सेवा केंद्र वास्तव में स्थित है।", location),
    stepPanel(4, "काम, उत्पाद, सेवाएँ और क्षमता", "सिर्फ अपने वास्तविक काम और उपलब्ध क्षमता चुनें।", operatingStep(kind)),
    stepPanel(5, "प्रमाण की तैयारी और सहमति", "किस दस्तावेज़ की जरूरत पड़ सकती है, यह दर्ज करें; अभी कोई upload नहीं।", documentStep(CONFIG[kind]) + reviewStep())
  ];
}

export function renderRegistrationWizard(kind, districts, mode) {
  var config = CONFIG[kind] || CONFIG.producer;
  var id = "gs-registration-" + kind;
  return '<div class="gs-reg-wizard-wrap" data-gs-registration-wrap="' + esc(kind) + '">' +
    '<div class="gs-reg-topline"><div><p class="gs-kicker">REGISTRATION / ' + esc(config.code) + '</p><h2>' + esc(config.title) + '</h2><p>' + esc(config.subtitle) + '</p></div><span class="gs-reg-demo-tag">केवल सुरक्षित UI preview</span></div>' +
    '<div class="gs-reg-steps" aria-label="Registration progress">' + config.steps.map(function (label, i) { return '<div class="gs-reg-step-indicator' + (i === 0 ? ' active' : '') + '" data-gs-reg-step-indicator="' + (i + 1) + '"><span>' + (i + 1) + '</span><small>' + esc(label) + '</small></div>'; }).join("") + '</div>' +
    '<div class="gs-reg-progress"><span data-gs-reg-progress style="width:20%"></span></div>' +
    '<form class="gs-reg-form" id="' + id + '" data-gs-registration="' + esc(kind) + '" data-current-step="1" data-mode="' + esc(mode || "public") + '" novalidate>' +
    buildStepFields(kind, districts).join("") +
    '<div class="gs-reg-actions"><button type="button" class="gs-action" data-gs-reg-prev disabled>← पिछला</button><span class="gs-reg-step-count" data-gs-reg-step-count>चरण 1 / 5</span><button type="button" class="gs-action primary" data-gs-reg-next>आगे बढ़ें →</button><button type="submit" class="gs-action primary" data-gs-reg-submit hidden>Demo आवेदन preview तैयार करें</button></div>' +
    '<div class="gs-reg-result" data-gs-reg-result hidden aria-live="polite"></div>' +
    '</form>' +
    '<div class="gs-reg-footnote">यह पंजीकरण इंटरफ़ेस अभी frontend demo है। कोई जानकारी server, GitHub, Neon या किसी अन्य database में नहीं भेजी जाती। वास्तविक registration चालू होने से पहले login, private storage, purpose-specific consent, server validation और access-control policies लागू होंगी।</div>' +
    '</div>';
}

function readForm(form) {
  var data = {};
  new FormData(form).forEach(function (value, key) {
    var cleanKey = key.replace(/\[\]$/, "");
    if (Object.prototype.hasOwnProperty.call(data, cleanKey)) {
      if (!Array.isArray(data[cleanKey])) data[cleanKey] = [data[cleanKey]];
      data[cleanKey].push(value);
    } else {
      data[cleanKey] = value;
    }
  });
  return data;
}

function updateConditionalRequirements(form) {
  var territory = form.querySelector('[name="territory_type"]');
  var pincode = form.querySelector('[name="pincode"]');
  if (!territory || !pincode) return;
  var required = territory.value === "PINCODE";
  pincode.required = required;
  var label = form.querySelector('label[for="gs-reg-pincode"]');
  if (label) label.innerHTML = "पिनकोड" + (required ? ' <span aria-hidden="true">*</span>' : '');
}

function validateStep(form, step) {
  updateConditionalRequirements(form);
  var panel = form.querySelector('[data-gs-reg-step-panel="' + step + '"]');
  if (!panel) return true;
  panel.querySelectorAll("[data-gs-reg-choice-group][data-required]").forEach(function (group) {
    var name = group.getAttribute("data-gs-reg-choice-group");
    var checked = group.querySelectorAll('input[type="checkbox"]:checked').length;
    var error = group.querySelector('[data-gs-reg-error-for="' + name + '"]');
    if (!checked) {
      if (error) error.textContent = "कम-से-कम एक विकल्प चुनें।";
      group.classList.add("invalid");
    } else {
      if (error) error.textContent = "";
      group.classList.remove("invalid");
    }
  });
  var invalid = panel.querySelector("input:invalid, select:invalid, textarea:invalid");
  if (invalid) {
    invalid.reportValidity();
    invalid.focus();
    return false;
  }
  return !panel.querySelector(".gs-reg-choice-group.invalid");
}

function showStep(form, step) {
  var max = form.querySelectorAll("[data-gs-reg-step-panel]").length;
  var current = Math.max(1, Math.min(max, step));
  form.setAttribute("data-current-step", String(current));
  form.querySelectorAll("[data-gs-reg-step-panel]").forEach(function (panel) {
    panel.hidden = Number(panel.getAttribute("data-gs-reg-step-panel")) !== current;
  });
  var prev = form.querySelector("[data-gs-reg-prev]");
  var next = form.querySelector("[data-gs-reg-next]");
  var submit = form.querySelector("[data-gs-reg-submit]");
  if (prev) prev.disabled = current === 1;
  if (next) next.hidden = current === max;
  if (submit) submit.hidden = current !== max;
  var count = form.querySelector("[data-gs-reg-step-count]");
  if (count) count.textContent = "चरण " + current + " / " + max;
  var progress = form.querySelector("[data-gs-reg-progress]");
  if (progress) progress.style.width = (current / max * 100) + "%";
  form.querySelectorAll("[data-gs-reg-step-indicator]").forEach(function (item) {
    var idx = Number(item.getAttribute("data-gs-reg-step-indicator"));
    item.classList.toggle("active", idx === current);
    item.classList.toggle("done", idx < current);
    if (idx === current) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  });
  var heading = form.querySelector('[data-gs-reg-step-panel="' + current + '"] h3');
  if (heading) heading.setAttribute("tabindex", "-1"), heading.focus({ preventScroll: true });
  form.scrollIntoView({ behavior:"smooth", block:"start" });
}

function makeReview(data, kind, form) {
  var html = '<div class="gs-reg-review-heading"><b>पूरा Demo आवेदन सार</b><span>' + Object.keys(data).length + ' field groups</span></div>';
  var panels = form ? Array.from(form.querySelectorAll("[data-gs-reg-step-panel]")) : [];
  panels.forEach(function (panel, index) {
    var title = panel.querySelector(".gs-reg-step-heading h3");
    var rows = [];
    var handledGroups = new Set();
    panel.querySelectorAll("input[name], select[name], textarea[name]").forEach(function (element) {
      var rawName = element.name || "";
      if (!rawName) return;
      var key = rawName.replace(/\[\]$/, "");
      var label = "";
      var value = "";
      if (element.type === "checkbox" && rawName.endsWith("[]")) {
        if (handledGroups.has(key)) return;
        handledGroups.add(key);
        var group = element.closest("[data-gs-reg-choice-group]");
        var legend = group ? group.querySelector("legend") : null;
        label = legend ? legend.textContent.replace(/\s*\*\s*$/, "").trim() : key;
        var checked = group ? Array.from(group.querySelectorAll('input[type="checkbox"]:checked')).map(function (node) {
          var choice = node.closest(".gs-reg-choice");
          return choice ? choice.querySelector("span").textContent.trim() : node.value;
        }) : [];
        value = checked.length ? checked.join(" · ") : "कुछ नहीं चुना";
      } else if (element.type === "checkbox") {
        var consentLabel = element.closest(".gs-reg-consent");
        label = consentLabel ? consentLabel.textContent.trim() : key;
        value = element.checked ? "सहमति: हाँ" : "सहमति: नहीं";
      } else {
        var labelNode = element.id ? form.querySelector('label[for="' + element.id + '"]') : null;
        label = labelNode ? labelNode.textContent.replace(/\s*\*\s*$/, "").trim() : key;
        if (element.tagName.toLowerCase() === "select") {
          var selected = Array.from(element.selectedOptions || []).filter(function (option) { return option.value; });
          value = selected.length ? selected.map(function (option) { return option.textContent.trim(); }).join(" · ") : "नहीं चुना";
        } else if (element.type === "hidden") {
          if (key !== "notice_version") return;
          label = "Form schema version";
          value = element.value;
        } else {
          value = String(element.value || "").trim() || "नहीं दिया";
        }
        if (key === "contact_email" && value !== "नहीं दिया") {
          value = String(data.contact_email || "").replace(/^(.).+(@.*)$/, "$1•••$2");
        }
        if (key === "contact_phone" && value !== "नहीं दिया") {
          value = "••••••" + String(data.contact_phone || "").slice(-4);
        }
      }
      rows.push([label, value]);
    });
    html += '<section class="gs-reg-review-section"><h4>' + esc("चरण " + (index + 1) + " · " + (title ? title.textContent.trim() : "")) + '</h4><dl class="gs-reg-review-list">' +
      rows.map(function (item) { return '<div><dt>' + esc(item[0]) + '</dt><dd>' + esc(item[1]) + '</dd></div>'; }).join("") +
      '</dl></section>';
  });
  html += '<div class="gs-reg-note"><b>आगे का workflow:</b> Secure login → application intake → evidence review → site / product verification → human decision → approved role / territory setup. इस preview से इनमें से कोई चरण शुरू नहीं हुआ। ईमेल और मोबाइल preview में mask किए गए हैं।</div>';
  return html;
}

function refreshReview(form) {
  if (!form || Number(form.getAttribute("data-current-step") || 1) !== 5) return;
  var review = form.querySelector("[data-gs-reg-review]");
  if (review) review.innerHTML = makeReview(readForm(form), form.getAttribute("data-gs-registration"), form);
}
export function initRegistrationInteractions() {
  if (window.__gsRegistrationEventsBound) return;
  window.__gsRegistrationEventsBound = true;

  document.addEventListener("click", function (event) {
    var next = event.target.closest("[data-gs-reg-next]");
    var prev = event.target.closest("[data-gs-reg-prev]");
    if (!next && !prev) return;
    var form = event.target.closest("form[data-gs-registration]");
    if (!form) return;
    event.preventDefault();
    var current = Number(form.getAttribute("data-current-step") || 1);
    if (next) {
      if (validateStep(form, current)) {
        var max = form.querySelectorAll("[data-gs-reg-step-panel]").length;
        showStep(form, Math.min(max, current + 1));
        if (current + 1 === max) {
          var review = form.querySelector("[data-gs-reg-review]");
          if (review) review.innerHTML = makeReview(readForm(form), form.getAttribute("data-gs-registration"), form);
        }
      }
    } else if (prev) {
      showStep(form, current - 1);
    }
  });

  document.addEventListener("change", function (event) {
    var form = event.target.closest("form[data-gs-registration]");
    if (!form) return;
    if (event.target.name === "territory_type") updateConditionalRequirements(form);
    refreshReview(form);
  });
  document.addEventListener("input", function (event) {
    var form = event.target.closest("form[data-gs-registration]");
    if (form) refreshReview(form);
  });

  document.addEventListener("submit", function (event) {
    var form = event.target.closest("form[data-gs-registration]");
    if (!form) return;
    event.preventDefault();
    var max = form.querySelectorAll("[data-gs-reg-step-panel]").length;
    for (var i = 1; i <= max; i++) {
      if (!validateStep(form, i)) {
        showStep(form, i);
        return;
      }
    }
    var data = readForm(form);
    var result = form.querySelector("[data-gs-reg-result]");
    if (result) {
      result.hidden = false;
      result.textContent = "✓ Demo preview पूरा हुआ। " + Object.keys(data).length + " field groups जाँचे गए। कोई जानकारी database में जमा नहीं हुई। वास्तविक आवेदन के लिए secure login/API अभी जुड़ना बाकी है।";
    }
    var button = form.querySelector("[data-gs-reg-submit]");
    if (button) { button.disabled = true; button.textContent = "✓ Preview तैयार"; }
    form.classList.add("gs-reg-complete");
    if (result) result.scrollIntoView({behavior:"smooth",block:"center"});
  });
}
