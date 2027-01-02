import { isBackendStagingEnabled, isHostedMarketplaceEnabled, areHostedGaonServicesEnabled, isHostedGaonEnabled, isCityPilotEnrolmentManaged, getStagingSession, signUpStaging, signInStaging, verifyEmailOtpStaging, signOutStaging, submitRegistrationStaging } from "./backend.js";
import { createLocalHindiRecognition, localHindiRecognitionAPI } from "./local-hindi-speech.js";
const esc = value => String(value == null ? "" : value).replace(/[&<>"']/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[ch]));

function isLocalDraftTestHarness() {
  try {
    var url = new URL(window.location.href);
    var loopback = url.hostname === "127.0.0.1" || url.hostname === "localhost";
    return loopback &&
      url.pathname.startsWith("/gramsetu/marketplace/") &&
      url.searchParams.get("gs_backend") === "staging" &&
      !!window.__gsRegistrationDraftTestScope;
  } catch (error) {
    return false;
  }
}
export function isRegistrationDraftMode() {
  return !isHostedMarketplaceEnabled() && (isBackendStagingEnabled() || isLocalDraftTestHarness());
}

let MP_ADMIN_MASTER = null;
let stagingSessionText = "Neon staging session जाँची जा रही है…";
let sessionRefreshVersion = 0;

export function setMpAdministrativeMaster(master) {
  MP_ADMIN_MASTER = master && master.schema_version === "gramsetu-mp-administrative-master/1.0" ? master : null;
}
function mpDistrictItems(fallback) {
  if (MP_ADMIN_MASTER && Array.isArray(MP_ADMIN_MASTER.districts)) {
    return MP_ADMIN_MASTER.districts.map(item => [item.ui_name, item.ui_name]).sort((a,b) => a[1].localeCompare(b[1], "en"));
  }
  return (fallback || []).map(item => [item, item]);
}
function mpDistrictRecord(name) {
  if (!MP_ADMIN_MASTER) return null;
  return MP_ADMIN_MASTER.districts.find(item => item.ui_name === name || item.name === name) || null;
}
function mpChildItems(level, districtName) {
  var district = mpDistrictRecord(districtName || "Ujjain");
  if (!district || !MP_ADMIN_MASTER) return [];
  return (MP_ADMIN_MASTER[level] || []).filter(item => item.district_code === district.code)
    .map(item => [item.name, item.name]).sort((a,b) => a[1].localeCompare(b[1], "en"));
}
function mpDistrictField(label, name, fallback, required, extra) {
  return field(label, name, "select", mpDistrictItems(fallback), "", required,
    'data-gs-mp-district="true" ' + (extra || ""));
}
function mpChildField(label, name, level, parentName, required) {
  return field(label, name, "select", mpChildItems(level, "Ujjain"), "", required,
    'data-gs-mp-child="' + esc(level) + '" data-gs-mp-parent="' + esc(parentName) + '"');
}
function updateMpDependentSelections(form, parentName) {
  if (!MP_ADMIN_MASTER || !form) return;
  var parent = form.querySelector('[name="' + parentName + '"]');
  if (!parent) return;
  var districtName = parent.value || "Ujjain";
  form.querySelectorAll('[data-gs-mp-parent="' + parentName + '"]').forEach(function (select) {
    var oldValue = select.value;
    var level = select.getAttribute("data-gs-mp-child");
    var label = level === "blocks" ? "विकासखंड / ब्लॉक चुनें" : "तहसील / उप-जिला चुनें";
    var items = mpChildItems(level, districtName);
    select.innerHTML = selectOptions(items, label);
    if (items.some(function (item) { return item[0] === oldValue; })) select.value = oldValue;
  });
}
export function initializeRegistrationDefaults(root) {
  if (!root || !MP_ADMIN_MASTER) return;
  root.querySelectorAll("form[data-gs-registration]").forEach(function (form) {
    form.querySelectorAll("select[data-gs-mp-district]").forEach(function (select) {
      if (!select.value || !mpDistrictRecord(select.value)) select.value = "Ujjain";
      updateMpDependentSelections(form, select.name);
    });
    var state = form.querySelector('select[name="state"]');
    if (state && !state.value) state.value = "Madhya Pradesh";
  });
}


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
  delivery: [
    ["VEHICLE_RC","वाहन RC (मोटर वाहन पर लागू होने पर)"],
    ["VEHICLE_INSURANCE","वाहन बीमा (मोटर वाहन पर लागू होने पर)"],
    ["DRIVING_LICENCE","ड्राइविंग लाइसेंस (मोटर वाहन चलाने पर)"],
    ["VEHICLE_FITNESS","वाहन fitness प्रमाण (जहाँ लागू हो)"],
    ["ADDRESS_PROOF","सेवा केंद्र / पते का प्रमाण"],
    ["SAFETY_EQUIPMENT","सुरक्षा / handling उपकरण का प्रमाण"]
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
  delivery: {
    code:"DELIVERY",
    title:"डिलीवरी पार्टनर पंजीकरण",
    subtitle:"स्वतंत्र delivery rider, bicycle / EV / वाहन fleet और स्थानीय last-mile delivery टीमों के लिए",
    orgTypes:[["DELIVERY_PARTNER","डिलीवरी पार्टनर"],["LOCAL_PARTNER","स्थानीय सेवा संस्था"],["PROPRIETORSHIP","व्यक्तिगत / एकल व्यवसाय"],["PARTNERSHIP","साझेदारी / fleet"]],
    steps:["आवेदक","संपर्क और संस्था","आधार क्षेत्र","वाहन और delivery क्षमता","प्रमाण और सहमति"],
    documents:DOCS.delivery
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
    html += '<select id="gs-reg-' + esc(name) + '" name="' + esc(name) + '"' + req + ' ' + attrs + '>' + selectOptions(options || [], "विकल्प चुनें") + '</select>';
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

function districtChoiceGroup(title, name, districts, required, note) {
  var options = (districts || []).map(function (district) {
    return [district, district];
  });
  return '<fieldset class="gs-reg-choice-group gs-reg-district-group" data-gs-reg-choice-group="' + esc(name) + '"' + (required ? ' data-required="true"' : '') + '>' +
    '<legend>' + esc(title) + (required ? ' *' : '') + '</legend>' +
    '<input type="search" class="gs-reg-district-search" data-gs-reg-district-search placeholder="जिला खोजें…" aria-label="जिला सूची खोजें">' +
    '<div class="gs-reg-choice-grid gs-reg-district-options">' + options.map(function (item) {
      return '<label class="gs-reg-choice" data-gs-reg-district-option data-search="' + esc(item[0].toLowerCase()) + '"><input type="checkbox" name="' + esc(name) + '[]" value="' + esc(item[0]) + '"><span>' + esc(item[1]) + '</span></label>';
    }).join("") + '</div>' +
    (note ? '<small class="gs-reg-help">' + esc(note) + '</small>' : '') +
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

const CONTACT_CONSENT_NOTE = "संपर्क का माध्यम चुनें। अगर आप संपर्क चाहते हैं, तो संपर्क की अनुमति अलग से दें।";
const WHATSAPP_NUMBER_NOTE = "WhatsApp नंबर नहीं दिया गया है। मोबाइल नंबर अपने आप WhatsApp के लिए नहीं चुना जाएगा।";

function organisationStep(kind, config) {
  return field("व्यवसाय / संस्था का सार्वजनिक नाम", "public_name", "text", null, "ग्राहक को जो नाम दिखेगा", true, 'maxlength="160" autocomplete="organization"') +
    field("कानूनी / पंजीकृत नाम", "legal_name", "text", null, "दस्तावेज़ में दर्ज नाम; लागू न हो तो खाली छोड़ें", false, 'maxlength="180"') +
    field("ईमेल संपर्क (सिर्फ Demo उदाहरण)", "contact_email", "email", null, "demo@example.com", true, 'autocomplete="email"') +
    field("मोबाइल संपर्क (सिर्फ Demo उदाहरण)", "contact_phone", "tel", null, "9876543210 (काल्पनिक उदाहरण)", true, 'inputmode="numeric" pattern="[6-9][0-9]{9}" maxlength="10" autocomplete="tel"') +
    field("WhatsApp संपर्क (वैकल्पिक Demo)", "whatsapp_phone", "tel", null, "काल्पनिक 10 अंकों का उदाहरण", false, 'inputmode="numeric" pattern="[6-9][0-9]{9}" maxlength="10" autocomplete="tel"') +
    field("संपर्क का पसंदीदा माध्यम", "preferred_contact", "select", [["PHONE","फोन"],["WHATSAPP","WhatsApp"],["EMAIL","ईमेल"]], "", true, 'aria-describedby="gs-reg-contact-channel-note"') +
    '<p id="gs-reg-contact-channel-note" class="gs-reg-full gs-reg-note" aria-live="polite">' + CONTACT_CONSENT_NOTE + '</p>' +
    field("व्यवसाय / संस्था की प्रकृति", "business_stage", "select", [
      ["NEW","नया व्यवसाय / शुरुआत"],["OPERATING","पहले से चल रहा है"],["PILOT","सीमित Pilot"],["EXPANDING","विस्तार करना चाहते हैं"]
    ], "", true) +
    field("वेबसाइट / सार्वजनिक संदर्भ (वैकल्पिक)", "public_reference_url", "url", null, "https://example.com", false);
}

function locationStep(kind, districts) {
  var siteLabel = kind === "producer" ? "उत्पादन स्थल का नाम" : kind === "seller" ? "दुकान / Pickup स्थल का नाम" : kind === "franchise" ? "प्रस्तावित कार्यालय / केंद्र का नाम" : kind === "delivery" ? "Home base / Dispatch point" : "सेवा केंद्र / गोदाम का नाम";
  var villageLabel = kind === "producer" ? "गाँव / उत्पादन locality" : "गाँव / शहर / कस्बा / locality";
  var siteRequired = ["seller","partner","delivery"].includes(kind);
  var addressRequired = ["seller","partner","delivery"].includes(kind);
  return field(siteLabel, "site_name", "text", null, "स्थल / इकाई का नाम", siteRequired, 'maxlength="160"') +
    field(villageLabel, "village", "text", null, "गाँव, वार्ड या कस्बा", true, 'maxlength="120"') +
    field("ग्राम पंचायत / वार्ड", "gram_panchayat", "text", null, "जहाँ लागू हो", false, 'maxlength="120"') +
    mpDistrictField("जिला", "district", districts, true) +
    mpChildField("विकासखंड / ब्लॉक (LGD)", "block_or_tehsil", "blocks", "district", true) +
    mpChildField("तहसील / उप-जिला (LGD)", "subdistrict", "subdistricts", "district", false) +
    field("राज्य", "state", "select", [["Madhya Pradesh","मध्य प्रदेश"]], "", true) +
    field("पिनकोड", "pincode", "text", null, "6 अंकों का Demo पिनकोड", addressRequired, 'inputmode="numeric" pattern="[1-9][0-9]{5}" maxlength="6" data-gs-reg-conditional-pincode') +
    field("पूरा स्थल / Pickup पता (Demo placeholder)", "site_address_summary", "textarea", null, "केवल काल्पनिक पता; वास्तविक निजी पता न लिखें", addressRequired, 'maxlength="500"') +
    '<div class="gs-reg-full gs-reg-note">जिला और locality चयन से serviceability, territory allocation या उत्पाद की origin verification अपने आप प्रमाणित नहीं होती। इस UI preview में वास्तविक निजी पता न भरें।</div>';
}

let activeRegistrationAssist = null;

function renderRegistrationAssist(fieldName, fieldLabel, applyLabel, maxLength) {
  if (!isRegistrationDraftMode()) return "";
  return '<div class="gs-reg-field" data-gs-reg-voice="' + fieldName + '">' +
    '<small>केवल काल्पनिक ' + fieldLabel + ' दें। आवाज़ की पहचान इसी डिवाइस पर होगी।</small>' +
    '<button type="button" class="gs-action" data-gs-voice-start>हिंदी में बोलें</button>' +
    '<label>काल्पनिक ' + fieldLabel + ' वाली फोटो (JPG या PNG, 5 MB तक)' +
    '<input type="file" accept="image/jpeg,image/png" data-gs-photo></label>' +
    '<button type="button" class="gs-action" data-gs-photo-start>इस डिवाइस पर फोटो पढ़ें</button>' +
    '<small role="status" data-gs-voice-status></small>' +
    '<div class="gs-reg-field" data-gs-voice-review hidden>' +
    '<label>टेक्स्ट जाँचें या सुधारें' +
    '<textarea rows="2" maxlength="' + maxLength + '"></textarea></label>' +
    (fieldName === "service_pincodes" ? '<small>हर PIN 6 अंकों में लिखें। एक से अधिक PIN हों तो कॉमा या नई लाइन से अलग करें।</small>' : "") +
    '<button type="button" class="gs-action" data-gs-voice-apply>' + applyLabel + '</button>' +
    '</div><button type="button" class="gs-action" data-gs-voice-cancel hidden>रद्द करें</button></div>';
}

export function renderProductSpecificationsAssist() {
  return stagingDraftUserId()
    ? renderRegistrationAssist("gs-producer-draft-specifications", "उत्पाद का विवरण", "विवरण में जोड़ें", 500)
    : "";
}

function parseRegistrationServicePincodes(text) {
  if (!text.trim()) return [];
  const pins = text.trim().split(/\r?\n|,/).map(pin => pin.trim()
    .replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - 0x0966)));
  return pins.every(pin => /^[1-9][0-9]{5}$/.test(pin)) ? pins : null;
}

function clearRegistrationAssist() {
  document.querySelectorAll("[data-gs-photo]").forEach(picker => { picker.value = ""; });
  const attempt = activeRegistrationAssist;
  if (!attempt) return;
  activeRegistrationAssist = null;
  attempt.panel.querySelector("textarea").value = "";
  attempt.panel.querySelector("[data-gs-voice-review]").hidden = true;
  attempt.panel.querySelector("[data-gs-voice-start]").disabled = false;
  attempt.panel.querySelector("[data-gs-photo-start]").disabled = false;
  attempt.panel.querySelector("[data-gs-photo]").value = "";
  attempt.panel.querySelector("[data-gs-photo]").disabled = false;
  attempt.panel.querySelector("[data-gs-voice-cancel]").hidden = true;
  attempt.panel.querySelector("[data-gs-voice-status]").textContent = "";
  if (attempt.recognizer) attempt.recognizer.abort();
  attempt.controller?.abort();
}

function registrationAssistIsCurrent(attempt) {
  const step = attempt.panel.closest("[data-gs-reg-step-panel]");
  return activeRegistrationAssist === attempt && attempt.panel.isConnected &&
    attempt.owner === stagingDraftUserId() && (step ? !step.hidden
      : !!attempt.panel.closest('[data-testid="producer-shared-draft-editor"]'));
}

async function startRegistrationVoice(panel) {
  clearRegistrationAssist();
  const status = panel.querySelector("[data-gs-voice-status]");
  const owner = stagingDraftUserId();
  if (!owner) {
    status.textContent = "पहले staging test खाते में साइन इन करें।";
    return;
  }
  const Speech = localHindiRecognitionAPI();
  if (!Speech) {
    status.textContent = "इस ब्राउज़र में स्थानीय हिंदी पहचान उपलब्ध नहीं है। फ़ील्ड में खुद टाइप करें।";
    return;
  }

  const attempt = {panel, owner, recognizer: null};
  activeRegistrationAssist = attempt;
  const start = panel.querySelector("[data-gs-voice-start]");
  const cancel = panel.querySelector("[data-gs-voice-cancel]");
  start.disabled = true;
  panel.querySelector("[data-gs-photo-start]").disabled = true;
  panel.querySelector("[data-gs-photo]").disabled = true;
  cancel.hidden = false;
  status.textContent = "डिवाइस पर हिंदी पहचान जाँच रहे हैं…";
  try {
    const recognizer = await createLocalHindiRecognition(Speech);
    if (!registrationAssistIsCurrent(attempt)) return;
    if (!recognizer) {
      clearRegistrationAssist();
      status.textContent = "हिंदी भाषा पैक इस डिवाइस पर तैयार नहीं है। फ़ील्ड में खुद टाइप करें।";
      return;
    }
    attempt.recognizer = recognizer;
    recognizer.onresult = event => {
      if (!registrationAssistIsCurrent(attempt)) return;
      const transcript = event.results[event.resultIndex][0].transcript.trim();
      if (!transcript) return;
      const review = panel.querySelector("textarea");
      review.value = panel.dataset.gsRegVoice === "service_pincodes" ? transcript : transcript.slice(0, review.maxLength);
      panel.querySelector("[data-gs-voice-review]").hidden = false;
      status.textContent = "जोड़ने से पहले टेक्स्ट जाँचें।";
    };
    recognizer.onerror = () => {
      if (!registrationAssistIsCurrent(attempt)) return;
      attempt.recognizer = null;
      clearRegistrationAssist();
      status.textContent = "आवाज़ पहचानी नहीं गई। फिर कोशिश करें या फ़ील्ड में खुद टाइप करें।";
    };
    recognizer.onend = () => {
      if (!registrationAssistIsCurrent(attempt)) return;
      attempt.recognizer = null;
      start.disabled = false;
      panel.querySelector("[data-gs-photo-start]").disabled = false;
      panel.querySelector("[data-gs-photo]").disabled = false;
      if (panel.querySelector("[data-gs-voice-review]").hidden) {
        status.textContent = "कोई टेक्स्ट नहीं मिला। फिर कोशिश करें या फ़ील्ड में खुद टाइप करें।";
        cancel.hidden = true;
        activeRegistrationAssist = null;
      }
    };
    status.textContent = "अब बोलें।";
    recognizer.start();
  } catch (error) {
    if (!registrationAssistIsCurrent(attempt)) return;
    clearRegistrationAssist();
    status.textContent = "आवाज़ की सुविधा चालू नहीं हुई। फ़ील्ड में खुद टाइप करें।";
  }
}

async function startRegistrationPhoto(panel) {
  const picker = panel.querySelector("[data-gs-photo]");
  const file = picker.files[0];
  const status = panel.querySelector("[data-gs-voice-status]");
  clearRegistrationAssist();
  const owner = stagingDraftUserId();
  if (!owner) {
    picker.value = "";
    status.textContent = "पहले staging test खाते में साइन इन करें।";
    return;
  }
  if (!file) {
    status.textContent = "पहले JPG या PNG फोटो चुनें।";
    return;
  }
  if (!["image/jpeg", "image/png"].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) {
    picker.value = "";
    status.textContent = "JPG या PNG फोटो चुनें जिसका आकार 5 MB तक हो।";
    return;
  }

  const controller = new AbortController();
  const attempt = {panel, owner, controller};
  activeRegistrationAssist = attempt;
  picker.value = "";
  picker.disabled = true;
  panel.querySelector("[data-gs-photo-start]").disabled = true;
  panel.querySelector("[data-gs-voice-start]").disabled = true;
  panel.querySelector("[data-gs-voice-cancel]").hidden = false;
  status.textContent = "फोटो का टेक्स्ट डिवाइस पर पढ़ रहे हैं…";
  const timeout = window.setTimeout(() => controller.abort(), 45000);
  try {
    const {readProducerPhoto} = await import("./registration-ocr.js");
    controller.signal.throwIfAborted();
    const text = await readProducerPhoto(file, controller.signal);
    if (!registrationAssistIsCurrent(attempt)) return;
    if (!text) {
      clearRegistrationAssist();
      status.textContent = "कोई टेक्स्ट नहीं मिला। साफ फोटो लें या फ़ील्ड में खुद टाइप करें।";
      return;
    }
    const review = panel.querySelector("textarea");
    review.value = panel.dataset.gsRegVoice === "service_pincodes" ? text : text.slice(0, review.maxLength);
    panel.querySelector("[data-gs-voice-review]").hidden = false;
    status.textContent = "जोड़ने से पहले फोटो से मिला टेक्स्ट जाँचें।";
  } catch (error) {
    if (!registrationAssistIsCurrent(attempt)) return;
    clearRegistrationAssist();
    status.textContent = "फोटो पढ़ी नहीं जा सकी। दूसरी फोटो लें या फ़ील्ड में खुद टाइप करें।";
  } finally {
    window.clearTimeout(timeout);
    if (registrationAssistIsCurrent(attempt)) {
      panel.querySelector("[data-gs-voice-start]").disabled = false;
    }
  }
}

function operatingStep(kind, districts) {
  if (kind === "producer") {
    return field("उत्पादक का प्रकार", "producer_type", "select", PRODUCER_TYPES, "", true) +
      choiceGroup("आप किन product divisions में काम करते हैं?", "operating_divisions", DIVISIONS, true, "एक से अधिक लागू हों तो चुनें।") +
      field("मुख्य उत्पाद विभाग", "division", "select", DIVISIONS, "", true) +
      choiceGroup("मुख्य उत्पाद श्रेणियाँ", "product_categories", [
        ["grains","अनाज / मिलेट्स"],["pulses","दालें / प्रोटीन"],["spices","मसाले / तेल"],["produce","फल / सब्ज़ियाँ"],["dairy","डेयरी"],["local-food","स्थानीय खाद्य"],["gobar","गोबर आधारित"],["homecare","घरेलू उपयोग"],["crafts","हस्तशिल्प"],["textiles","हैंडलूम"],["rural-enterprise","अन्य ग्रामीण उद्यम"]
      ], true, "अपने वास्तविक उत्पाद वर्ग चुनें।") +
      choiceGroup("आप कौन-से काम वास्तव में करते हैं?", "activity_types", ACTIVITIES, true, "जो काम खुद नहीं करते, उसे न चुनें।") +
      field("उत्पाद / फसल / कारीगरी के उदाहरण", "product_examples", "textarea", null, "एक या अधिक उत्पाद के नाम और प्रकार", true, 'maxlength="1400"') +
      renderRegistrationAssist("product_examples", "उत्पाद उदाहरण", "उदाहरण में जोड़ें", 1400) +
      field("मुख्य उत्पादों का विस्तृत विवरण", "primary_products", "textarea", null, "किस्म, सामग्री, पैक size और मुख्य विशेषता; कोई अप्रमाणित दावा नहीं", true, 'maxlength="1800"') +
      field("उत्पादन प्रक्रिया का सार", "production_summary", "textarea", null, "कैसे उगाते / बनाते / प्रोसेस / पैक करते हैं?", true, 'maxlength="1800"') +
      field("उत्पाद तस्वीर / content अधिकार स्थिति", "photo_rights", "select", [["OWNED","मेरी / हमारी बनाई तस्वीर"],["LICENSED","लिखित अनुमति / licence है"],["NEED_PERMISSION","अनुमति लेना बाकी है"],["NOT_READY","तस्वीर अभी तैयार नहीं"]], "", true) +
      field("सामान्य उत्पादन क्षमता (संख्या)", "production_capacity", "number", null, "जैसे 250", true, 'min="0.01" max="100000000" step="0.01"') +
      field("क्षमता की इकाई", "capacity_unit", "select", [["KG_PER_MONTH","किलो / माह"],["QUINTAL_PER_MONTH","क्विंटल / माह"],["TON_PER_MONTH","टन / माह"],["UNITS_PER_MONTH","पीस / माह"],["LITRE_PER_DAY","लीटर / दिन"],["SEASONAL","मौसमी / फसल आधारित"]], "", true) +
      field("उत्पादन / कार्यस्थलों की संख्या", "sites_count", "number", null, "जैसे 1", true, 'min="1" max="10000" step="1"') +
      field("मौसमी उपलब्धता", "seasonality", "select", [["YEAR_ROUND","पूरे वर्ष"],["SEASONAL","मौसमी"],["MADE_TO_ORDER","Order मिलने पर"],["HARVEST_WINDOW","फसल / कटाई के समय"]], "", true) +
      field("क्या खाद्य / पेय उत्पाद संभालते हैं?", "food_handling", "select", [["YES","हाँ"],["NO","नहीं"],["NOT_APPLICABLE","लागू नहीं"]], "", true) +
      field("FSSAI स्थिति (जहाँ लागू हो)", "fssai_status", "select", [["LICENSED","लाइसेंस / पंजीकरण उपलब्ध"],["APPLIED","आवेदन किया है"],["NOT_YET","अभी नहीं है"],["NOT_APPLICABLE","लागू नहीं"]], "", true) +
      field("GST स्थिति", "gst_status", "select", [["REGISTERED","पंजीकृत"],["NOT_REGISTERED","पंजीकृत नहीं"],["APPLIED","आवेदन किया है"],["REVIEW_REQUIRED","लागू होने की जाँच बाकी"]], "", true) +
      field("Udyam / MSME स्थिति", "udyam_status", "select", [["REGISTERED","पंजीकृत"],["NOT_REGISTERED","पंजीकृत नहीं"],["APPLIED","आवेदन किया है"],["NOT_APPLICABLE","लागू नहीं"],["UNSURE","जानकारी नहीं"]], "", true) +
      field("भंडारण / पैकिंग सुविधा", "storage_facilities", "textarea", null, "कमरा, गोदाम, शीत भंडारण, पैकिंग आदि; जो लागू हो", false, 'maxlength="700"');
  }
  if (kind === "seller") {
    return field("आप किसके उत्पाद बेचेंगे?", "seller_relationship", "select", [
      ["OWN_MANUFACTURE","अपने बनाए उत्पाद"],["PRODUCER_GROUP","किसान / SHG / FPO से"],["DISTRIBUTOR","अधिकृत वितरक"],["LOCAL_RETAIL","स्थानीय दुकान / Retail"],["MIXED","एक से अधिक स्रोत"]
    ], "", true) +
      field("विक्रेता मॉडल", "seller_model", "select", [["OWN_BRAND","अपना ब्रांड"],["RESELLER","Reseller / Retail"],["DISTRIBUTOR","अधिकृत वितरक"],["PRODUCER_GROUP","उत्पादक समूह"],["MIXED","मिश्रित मॉडल"]], "", true) +
      choiceGroup("आप किन divisions में बेचेंगे?", "operating_divisions", DIVISIONS, true) +
      field("मुख्य उत्पाद विभाग", "division", "select", DIVISIONS, "", true) +
      choiceGroup("कौन-सी उत्पाद श्रेणियाँ बेचेंगे?", "product_categories", [
        ["grains","अनाज / मिलेट्स"],["pulses","दालें"],["spices","मसाले"],["produce","फल / सब्ज़ियाँ"],["dairy","डेयरी"],["local-food","स्थानीय खाद्य"],["homecare","होम केयर"],["crafts","हस्तशिल्प"],["textiles","हैंडलूम"],["rural-enterprise","अन्य"]
      ], true) +
      field("उत्पाद / ब्रांड portfolio का विवरण", "primary_products", "textarea", null, "उत्पाद नाम, किस्म, pack size, source और range", true, 'maxlength="1800"') +
      field("ब्रांड / trademark स्थिति", "brand_status", "select", [["OWN_BRAND","अपना ब्रांड"],["AUTHORISED_BRAND","अधिकृत brand"],["UNBRANDED","बिना brand"],["MIXED","मिश्रित"],["NOT_SURE","जाँच आवश्यक"]], "", true) +
      field("जहाँ जरूरी हो, बेचने / वितरण की अनुमति", "brand_authorisation", "select", [["AVAILABLE","अनुमति उपलब्ध"],["PENDING","अनुमति लेना बाकी"],["NOT_APPLICABLE","लागू नहीं"],["NOT_SURE","जाँच आवश्यक"]], "", true) +
      field("उत्पाद फोटो / content अधिकार", "photo_rights", "select", [["OWNED","अपनी / स्वयं बनाई तस्वीर"],["LICENSED","लिखित अनुमति है"],["NEED_PERMISSION","अनुमति बाकी"],["NOT_READY","तस्वीर तैयार नहीं"]], "", true) +
      field("लगभग कितने अलग SKU / उत्पाद?", "sku_count", "number", null, "जैसे 25", true, 'min="1" max="1000000" step="1"') +
      field("प्रतिदिन कितने पैक / ऑर्डर तैयार कर सकते हैं?", "daily_dispatch_capacity", "number", null, "जैसे 40", true, 'min="1" max="1000000" step="1"') +
      field("Pickup / Dispatch का तरीका", "fulfilment_mode", "select", [["SELLER_DISPATCH","अपने स्थान से Dispatch"],["STORE_DISPATCH","स्थानीय दुकान / स्टोर से"],["PARTNER_HANDOVER","स्वीकृत पार्टनर को सौंपना"],["CUSTOMER_PICKUP","ग्राहक Pickup"],["MADE_TO_ORDER","Order के बाद बनाना"]], "", true) +
      field("Stock का रिकॉर्ड कैसे रखते हैं?", "inventory_control", "select", [["DIGITAL","Software / Excel"],["REGISTER","Register / लिखित रिकॉर्ड"],["MANUAL","मौखिक / मैनुअल"],["MIXED","मिश्रित"],["NOT_READY","अभी व्यवस्था नहीं"]], "", true) +
      field("Returns / शिकायत संभालने की व्यवस्था", "returns_handling", "select", [["READY","प्रक्रिया उपलब्ध"],["NEEDS_SETUP","व्यवस्था बनानी है"],["NOT_APPLICABLE","अभी लागू नहीं"]], "", true) +
      field("GST स्थिति", "gst_status", "select", [["REGISTERED","GST पंजीकृत"],["NOT_REGISTERED","GST पंजीकरण नहीं"],["EXEMPT_OR_NOT_APPLICABLE","छूट / लागू नहीं; जाँच बाकी"],["UNSURE","समझने में सहायता चाहिए"]], "", true) +
      field("Food business / FSSAI स्थिति", "fssai_status", "select", [["LICENSED","लाइसेंस उपलब्ध"],["APPLIED","आवेदन किया है"],["NOT_APPLICABLE","लागू नहीं"],["UNSURE","लागू होने की जाँच बाकी"]], "", true) +
      field("दुकान / Pickup का सामान्य समय", "pickup_hours", "text", null, "जैसे: सोमवार-शनिवार, 10 से 6", false) +
      field("वर्तमान पैकिंग / स्टॉक व्यवस्था", "seller_capacity_summary", "textarea", null, "भंडारण, पैकिंग, कितने SKU सँभाल सकते हैं", false, 'maxlength="1000"') +
      renderRegistrationAssist("seller_capacity_summary", "पैकिंग और स्टॉक का विवरण", "विवरण में जोड़ें", 1000);
  }
  if (kind === "partner") {
    return field("पार्टनर की सेवा श्रेणी", "partner_type", "select", PARTNER_TYPES, "", true) +
      choiceGroup("आप कौन-सी सेवाएँ दे सकते हैं?", "service_capabilities", [
        ["PICKUP","कलेक्शन / Pickup"],["LOCAL_STORE","स्थानीय स्टोर"],["PACKING","पैकिंग"],["FULFILMENT","Fulfilment"],["LAST_MILE_DELIVERY","Last-mile delivery"],["CUSTOMER_HANDOVER","ग्राहक को सुपुर्दगी"],["CUSTOMER_SUPPORT","स्थानीय ग्राहक सहायता"]
      ], true, "सिर्फ वही सेवाएँ चुनें जिनकी वास्तविक व्यवस्था है।") +
      districtChoiceGroup("कौन-कौन से जिले सेवा दे सकते हैं?", "service_districts", districts, true, "एक या अधिक जिले चुनें; चयन से सेवा सक्रिय नहीं होती।") +
      field("सेवा PIN Code (वैकल्पिक)", "service_pincodes", "textarea", null, "एक या अधिक 6-digit PIN; comma या नई line से अलग करें", false, 'maxlength="1200"') +
      field("सुविधा / केंद्र का प्रकार", "facility_type", "select", [["COLLECTION_POINT","कलेक्शन पॉइंट"],["LOCAL_STORE","स्थानीय स्टोर"],["FULFILMENT_CENTRE","Fulfilment केंद्र"],["WAREHOUSE","गोदाम"],["MOBILE_TEAM","चलती सेवा टीम"],["NONE","स्थायी सुविधा नहीं"]], "", true) +
      field("परिसर की स्थिति", "premises_status", "select", [["OWNED","स्वयं का"],["RENTED","किराए पर"],["LEASED","लीज़ पर"],["SHARED","साझा"],["NOT_READY","अभी तय नहीं"]], "", true) +
      field("परिसर का क्षेत्रफल (वर्ग फुट)", "premises_area_sqft", "number", null, "जैसे 500", false, 'min="0" max="10000000" step="1"') +
      choiceGroup("कौन-से वाहन / परिवहन विकल्प उपलब्ध हैं?", "vehicle_types", [["NONE","वाहन की आवश्यकता नहीं"],["BICYCLE","साइकिल"],["TWO_WHEELER","दो पहिया"],["E_RICKSHAW","ई-रिक्शा"],["THREE_WHEELER","लोडिंग ऑटो"],["CAR","कार"],["VAN","वैन"],["LIGHT_COMMERCIAL","हल्का मालवाहक"],["TRUCK","ट्रक"]], true, "एक से अधिक वाहन प्रकार चुनें। बिना वाहन सेवा के लिए केवल पहला विकल्प चुनें।") +
      field("वाहन / टीम / उपकरण की क्षमता", "capacity_notes", "textarea", null, "उदाहरण: वाहन की संख्या, स्टाफ, पैकिंग क्षेत्र, handling उपकरण", true, 'maxlength="1400"') +
      renderRegistrationAssist("capacity_notes", "वाहन, टीम और उपकरण का विवरण", "विवरण में जोड़ें", 1400) +
      field("टीम में काम करने वाले लोगों की संख्या", "team_size", "number", null, "जैसे 2", false, 'min="0" max="10000" step="1"') +
      field("प्रतिदिन सेवा क्षमता", "daily_capacity", "number", null, "जैसे 30 parcel / collection", false, 'min="0" max="1000000" step="1"') +
      field("Cold-chain / तापमान नियंत्रण", "cold_chain", "select", [["YES","हाँ, प्रमाण / उपकरण उपलब्ध"],["NO","नहीं"],["PLANNED","योजना में"],["NOT_APPLICABLE","लागू नहीं"]], "", true) +
      field("काम के दिन और समय", "operating_hours", "text", null, "जैसे: सोमवार-शनिवार, सुबह 9 से शाम 7", false) +
      field("विशेष handling क्षमता", "handling_capabilities", "select", [["AMBIENT","सामान्य / Ambient सामान"],["FRAGILE","नाज़ुक सामान"],["PERISHABLE","नाशवान वस्तु"],["COLD_CHAIN","Cold-chain"],["MIXED","एक से अधिक"]], "", true);
  }
  if (kind === "delivery") {
    return choiceGroup("कौन-से वाहन उपलब्ध हैं?", "vehicle_types", [["BICYCLE","साइकिल / गैर-मोटर"],["TWO_WHEELER","मोटरसाइकिल / स्कूटर"],["E_RICKSHAW","ई-रिक्शा"],["THREE_WHEELER","लोडिंग ऑटो"],["CAR","कार"],["VAN","वैन"],["LIGHT_COMMERCIAL","छोटा मालवाहक"],["TRUCK","ट्रक"]], true, "यदि motor vehicle चुनते हैं तो लागू licence/RC/insurance readiness बताएँ।") +
      field("वाहन किसके स्वामित्व / व्यवस्था में हैं?", "vehicle_ownership", "select", [["SELF_OWNED","स्वयं के"],["FAMILY_OWNED","परिवार के"],["LEASED","लीज़ / किराए पर"],["EMPLOYER_FLEET","कंपनी / fleet के"],["MIXED","मिश्रित"],["NOT_READY","अभी तय नहीं"]], "", true) +
      field("उपलब्ध वाहनों की संख्या", "vehicle_count", "number", null, "जैसे 1", true, 'min="1" max="10000" step="1"') +
      districtChoiceGroup("कौन-कौन से जिले cover करेंगे?", "service_districts", districts, true, "एक या अधिक जिले चुनें।") +
      field("Service PIN Code (वैकल्पिक)", "service_pincodes", "textarea", null, "एक या अधिक PIN code", false, 'maxlength="1200"') +
      renderRegistrationAssist("service_pincodes", "सेवा PIN", "PIN ड्राफ़्ट में जोड़ें", 1200) +
      field("एक तरफ अधिकतम सेवा दूरी (किमी)", "max_route_km", "number", null, "जैसे 15", true, 'min="1" max="1000" step="1"') +
      field("प्रतिदिन सम्भाली जा सकने वाली डिलीवरी", "daily_deliveries", "number", null, "जैसे 25", true, 'min="1" max="100000" step="1"') +
      field("प्रतिदिन उपलब्ध काम के घंटे", "shift_hours", "number", null, "जैसे 8", true, 'min="1" max="24" step="1"') +
      choiceGroup("कौन-से दिन उपलब्ध हैं?", "operating_days", [["MON","सोमवार"],["TUE","मंगलवार"],["WED","बुधवार"],["THU","गुरुवार"],["FRI","शुक्रवार"],["SAT","शनिवार"],["SUN","रविवार"]], true) +
      field("Cold-chain / तापमान नियंत्रित डिलीवरी", "cold_chain", "select", [["YES","हाँ, सुविधा / प्रमाण उपलब्ध"],["NO","नहीं"],["PLANNED","योजना में"],["NOT_APPLICABLE","लागू नहीं"]], "", true) +
      field("वैध driving licence readiness", "driving_licence_status", "select", [["AVAILABLE","उपलब्ध"],["PENDING","प्रक्रिया में"],["NOT_APPLICABLE","Non-motor vehicle / लागू नहीं"],["NOT_READY","अभी उपलब्ध नहीं"]], "", false) +
      field("वाहन RC readiness", "vehicle_rc_status", "select", [["AVAILABLE","उपलब्ध"],["PENDING","प्रक्रिया में"],["NOT_APPLICABLE","Non-motor vehicle / लागू नहीं"],["NOT_READY","अभी उपलब्ध नहीं"]], "", false) +
      field("वाहन बीमा readiness", "vehicle_insurance_status", "select", [["AVAILABLE","उपलब्ध"],["PENDING","प्रक्रिया में"],["NOT_APPLICABLE","Non-motor vehicle / लागू नहीं"],["NOT_READY","अभी उपलब्ध नहीं"]], "", false) +
      field("GPS / ऐप चलाने के लिए smartphone", "smartphone_access", "select", [["YES","हाँ"],["SHARED","साझा"],["NO","नहीं"],["PLANNED","व्यवस्था करेंगे"]], "", true) +
      field("काम का समय / shift", "operating_hours", "text", null, "जैसे: सुबह 9 से शाम 6", false);
  }
  return field("प्रस्तावित क्षेत्र का प्रकार", "territory_type", "select", TERRITORY_TYPES, "", true) +
    field("प्रस्तावित क्षेत्र / जिला / locality का नाम", "requested_territory_name", "text", null, "क्षेत्र का नाम; यह अभी allocation नहीं है", true, 'maxlength="180"') +
    mpDistrictField("प्रस्तावित जिला", "requested_district", districts, true) +
    mpChildField("प्रस्तावित विकासखंड / ब्लॉक", "requested_block", "blocks", "requested_district", false) +
    mpChildField("प्रस्तावित तहसील / उप-जिला", "requested_subdistrict", "subdistricts", "requested_district", false) +
    field("प्रस्तावित PIN Code क्षेत्र", "requested_pincodes", "textarea", null, "एक या अधिक PIN code; optional", false, 'maxlength="1000"') +
    field("प्रस्तावित सेवा मॉडल", "service_model", "select", [["STATE_OPERATIONS","राज्य संचालन समन्वय"],["REGIONAL_COORDINATION","क्षेत्र / डिवीजन संचालन"],["DISTRICT_OPERATIONS","जिला संचालन"],["BLOCK_FULFILMENT","ब्लॉक / तहसील Fulfilment"],["VILLAGE_STORE","गाँव / वार्ड / स्थानीय स्टोर"],["COLLECTION_NETWORK","कलेक्शन नेटवर्क"],["DELIVERY_NETWORK","डिलीवरी नेटवर्क"],["MIXED_SERVICES","एक से अधिक सेवाएँ"]], "", true) +
    choiceGroup("आप कौन-सी जिम्मेदारियाँ सँभाल सकते हैं?", "franchise_services", [["PRODUCER_COORDINATION","उत्पादक / विक्रेता समन्वय"],["COLLECTION","कलेक्शन"],["STORAGE","भंडारण"],["PACKING","पैकिंग"],["FULFILMENT","Fulfilment"],["LOCAL_DELIVERY","स्थानीय डिलीवरी"],["CUSTOMER_SUPPORT","ग्राहक सहायता"],["LOCAL_TRAINING","स्थानीय प्रशिक्षण"]], true) +
    field("परिसर की स्थिति", "premises_status", "select", [["OWNED","स्वयं का"],["RENTED","किराए पर"],["LEASED","लीज़ पर"],["SHARED","साझा"],["TO_BE_IDENTIFIED","अभी तय करना है"]], "", true) +
    field("परिसर का क्षेत्रफल (वर्ग फुट)", "premises_area_sqft", "number", null, "जैसे 800", false, 'min="0" max="10000000" step="1"') +
    field("भंडारण / गोदाम क्षमता", "storage_capacity", "textarea", null, "जगह, storage प्रकार, तापमान नियंत्रण; यदि लागू हो", false, 'maxlength="1000"') +
    field("उपलब्ध टीम सदस्य", "team_size", "number", null, "जैसे 5", true, 'min="1" max="100000" step="1"') +
    field("प्रतिदिन सम्भाली जा सकने वाली सेवा / ऑर्डर क्षमता", "daily_capacity", "number", null, "जैसे 50", true, 'min="1" max="1000000" step="1"') +
    field("समान कारोबार / संचालन का अनुभव (वर्ष)", "experience_years", "number", null, "जैसे 2; नया हो तो 0", true, 'min="0" max="80" step="1"') +
    field("स्थापना हेतु संसाधन का अनुमान (वैकल्पिक)", "available_capital_band", "select", [["NOT_DISCLOSED","अभी साझा नहीं करना"],["LOW","सीमित संसाधन"],["MEDIUM","मध्यम संसाधन"],["HIGH","विस्तृत संसाधन"],["TO_BE_ASSESSED","बाद में जाँचेंगे"]], "", false) +
    choiceGroup("उपलब्ध वाहन (वैकल्पिक)", "vehicle_types", [["BICYCLE","साइकिल"],["TWO_WHEELER","दो पहिया"],["E_RICKSHAW","ई-रिक्शा"],["THREE_WHEELER","लोडिंग ऑटो"],["FOUR_WHEELER","कार"],["VAN","वैन"],["LIGHT_COMMERCIAL","हल्का मालवाहक"]], false) +
    field("काम के सामान्य समय", "operating_hours", "text", null, "जैसे सोमवार-शनिवार, 9 से 6", false) +
    field("प्रस्तावित शुरुआत की समय-सीमा", "proposed_start_window", "select", [["IMMEDIATE_AFTER_APPROVAL","जाँच और स्वीकृति के बाद"],["WITHIN_30_DAYS","30 दिन के भीतर"],["WITHIN_90_DAYS","90 दिन के भीतर"],["EXPLORATORY","अभी केवल जानकारी / रुचि"]], "", true) +
    field("स्थानीय टीम, परिसर और अनुभव का सार", "capacity_notes", "textarea", null, "स्थानीय नेटवर्क, सुविधा, टीम और संचालन योजना", true, 'maxlength="1800"') +
    renderRegistrationAssist("capacity_notes", "स्थानीय टीम, परिसर और अनुभव का विवरण", "विवरण में जोड़ें", 1800) +
    '<div class="gs-reg-full gs-reg-note">कोई Franchise fee, deposit, royalty, guaranteed income, ROI या territory exclusivity यहाँ घोषित नहीं की गई है। ये शर्तें unit economics, owner approval और कानूनी agreement के बाद ही तय होंगी। प्रस्तावित क्षेत्र अभी केवल preference है, territory allocation नहीं।</div>';
}

function documentStep(config) {
  var stagingMode = isBackendStagingEnabled();
  var note = stagingMode
    ? '<div class="gs-reg-full gs-reg-note"><b>Staging में कोई file upload नहीं होगी।</b> केवल काल्पनिक test data दें। Aadhaar, PAN, बैंक नंबर, असली निजी पता या दस्तावेज़ यहाँ न लिखें।</div>'
    : '<div class="gs-reg-full gs-reg-note"><b>अभी कोई file upload नहीं होगा।</b> यह सूची केवल बताती है कि आगे सुरक्षित verification में कौन-सा प्रमाण माँगा जा सकता है। Aadhaar, PAN नंबर, बैंक नंबर या दस्तावेज़ यहाँ न लिखें।</div>';
  return note +
    choiceGroup("कौन-से प्रमाण आगे उपलब्ध करा सकेंगे?", "documents_available", config.documents, false, stagingMode ? "केवल test विकल्प; कोई file upload नहीं।" : "लागू न होने वाले दस्तावेज़ न चुनें। कोई file इस demo में जमा नहीं होती।") +
    field("जो प्रमाण अभी उपलब्ध नहीं हैं, उनकी स्थिति", "documents_pending_notes", "textarea", null, "वैकल्पिक: कौन-सा प्रमाण बाद में जुटाना होगा", false, 'maxlength="900"') +
    field("क्या किसी लाइसेंस / अनुमति की लागू होने की स्थिति स्पष्ट करनी है?", "compliance_questions", "textarea", null, "लागू हो तो प्रश्न लिखें; actual license number न लिखें", false, 'maxlength="900"');
}

function reviewStep() {
  var stagingMode = isBackendStagingEnabled();
  var intro = stagingMode
    ? '<div class="gs-reg-full gs-reg-note"><b>Neon development branch में test intake जमा होगा।</b> ऊपर staging account में sign in होना जरूरी है। केवल काल्पनिक जानकारी भेजें। इससे कोई verified organisation, seller listing, territory, public profile या order नहीं बनेगा।</div>'
    : '<div class="gs-reg-full gs-reg-note"><b>आवेदन जमा करने से पहले जाँचें।</b> यह केवल local preview है; कोई वास्तविक registration request, account, territory assignment या seller approval नहीं बनेगा।</div>';
  var notice = stagingMode ? "GRAMSETU-REGISTRATION-PRIVACY-1.0" : "GRAMSETU-REGISTRATION-DEMO-1.1";
  var processingText = stagingMode
    ? "मैं सहमति देता/देती हूँ कि यह काल्पनिक test application और चुने गए form fields isolated GramSetu Neon development database में test के लिए store हों। कोई file upload नहीं होगी। *"
    : "मैं समझता/समझती हूँ कि भविष्य में वास्तविक आवेदन के लिए अलग privacy notice पढ़कर, उद्देश्य और retention समझकर सहमति देनी होगी। यह demo consent वास्तविक data processing शुरू नहीं करता। *";
  var accuracyText = stagingMode
    ? "मैं पुष्टि करता/करती हूँ कि मैंने केवल काल्पनिक test जानकारी दी है और कोई वास्तविक पहचान या वित्तीय दस्तावेज़ नहीं जोड़ा। *"
    : "मैं पुष्टि करता/करती हूँ कि demo preview में दर्ज जानकारी काल्पनिक है और भविष्य के वास्तविक आवेदन में सही जानकारी देने की जिम्मेदारी मेरी होगी। *";
  return intro +
    '<div class="gs-reg-review" data-gs-reg-review aria-live="polite"><strong>Preview अभी तैयार नहीं है</strong><p>पिछले चरणों की जानकारी भरकर आगे आएँ।</p></div>' +
    '<label class="gs-reg-consent"><input type="checkbox" name="consent_application_processing" value="GRANTED" required><span>' + processingText + '</span></label>' +
    '<label class="gs-reg-consent"><input type="checkbox" name="consent_accuracy_declaration" value="GRANTED" required><span>' + accuracyText + '</span></label>' +
    '<label class="gs-reg-consent"><input type="checkbox" name="consent_approval_boundary" value="ACKNOWLEDGED" required><span>मैं समझता/समझती हूँ कि आवेदन करने से seller verification, origin approval, franchise territory, partner approval या delivery assignment अपने आप स्वीकृत नहीं होता। *</span></label>' +
    '<label class="gs-reg-consent optional"><input type="checkbox" name="consent_contact_followup" value="GRANTED"><span>आवेदन चालू होने पर मैं स्थिति संबंधी संपर्क / सूचना प्राप्त करना चाहूँगा/चाहूँगी। यह वैकल्पिक है।</span></label>' +
    '<label class="gs-reg-consent optional"><input type="checkbox" name="consent_public_profile" value="GRANTED"><span>भविष्य में स्वीकृत सार्वजनिक प्रोफ़ाइल दिखाने का विकल्प अलग से प्राप्त करना चाहूँगा/चाहूँगी। अभी कोई public profile प्रकाशित नहीं होगी।</span></label>' +
    '<input type="hidden" name="notice_version" value="' + notice + '">';
}

function buildStepFields(kind, districts) {
  var location = locationStep(kind, districts);
  return [
    stepPanel(1, "आवेदक का प्रकार", "किसकी ओर से और किस भूमिका में आवेदन है, यह स्पष्ट करें।", applicantStep(CONFIG[kind])),
    stepPanel(2, "व्यवसाय / संस्था और संपर्क", "सार्वजनिक नाम, कानूनी नाम और authorised representative की जानकारी।", organisationStep(kind, CONFIG[kind])),
    stepPanel(3, "काम का वास्तविक स्थान", "वह locality बताएँ जहाँ उत्पादन, दुकान, कार्यालय या सेवा केंद्र वास्तव में स्थित है।", location),
    stepPanel(4, "काम, उत्पाद, सेवाएँ और क्षमता", "सिर्फ अपने वास्तविक काम और उपलब्ध क्षमता चुनें।", operatingStep(kind, districts)),
    stepPanel(5, "प्रमाण की तैयारी और सहमति", "किस दस्तावेज़ की जरूरत पड़ सकती है, यह दर्ज करें; अभी कोई upload नहीं।", documentStep(CONFIG[kind]) + reviewStep())
  ];
}

function renderStagingAccountPanel(hostedTest) {
  const managedEnrolment = isCityPilotEnrolmentManaged();
  const notice = managedEnrolment
    ? '<b>सेतु मार्केट परीक्षण खाता</b><p>सामान देखने के लिए साइन इन की ज़रूरत नहीं। ऑर्डर जाँचने के लिए पहले से जारी परीक्षण खाते से साइन इन करें। असली पहचान, दस्तावेज़ या भुगतान जानकारी दर्ज न करें।</p>'
    : hostedTest
    ? '<b>सेतु मार्केट परीक्षण खाता</b><p>इस Preview में काल्पनिक नाम और ईमेल से खाता बनाएँ। असली पहचान, निजी दस्तावेज़ या भुगतान जानकारी दर्ज न करें।</p>'
    : '<b>NEON DEV BACKEND · STAGING ONLY</b><p>केवल काल्पनिक test data इस्तेमाल करें। वास्तविक फोन, पता, Aadhaar, PAN, बैंक विवरण या कोई दस्तावेज़ जमा न करें। यह production या public registration नहीं है।</p>';
  const otp = hostedTest ? '' : '<form data-gs-staging-verify><b>Email OTP सत्यापन</b><label>ईमेल<input name="email" type="email" required></label><label>OTP<input name="token" inputmode="numeric" autocomplete="one-time-code" required maxlength="12"></label><button type="submit" class="gs-action">OTP verify करें</button></form>';
  const signup = managedEnrolment ? '' : '<form data-gs-staging-signup><b>नया test account</b><label>नाम<input name="name" required maxlength="120"></label><label>ईमेल<input name="email" type="email" required></label><label>पासवर्ड<input name="password" type="password" required minlength="10"></label><button type="submit" class="gs-action primary">Test account बनाएँ</button></form>';
  let journeyLinks = '';
  if (isHostedGaonEnabled()) {
    journeyLinks = '<nav aria-label="परीक्षण के रास्ते">' +
      '<a class="gs-action" href="#/workspace/customer/support">मेरा सामान अनुरोध</a> ' +
      '<a class="gs-action" href="#/workspace/customer/orders">मेरे ऑर्डर</a> ' +
      '<a class="gs-action" href="#/workspace/partner/tasks">केंद्र के अनुरोध</a> ' +
      '<a class="gs-action" href="#/workspace/seller/orders">विक्रेता के ऑर्डर</a> ' +
      '<a class="gs-action" href="#/workspace/partner/deliveries">केंद्र पर पिकअप</a>' +
      (areHostedGaonServicesEnabled() ? ' <a class="gs-action" href="#/workspace/ops/orders">सेवा सहायता</a>' : '') +
      '</nav>';
  } else if (hostedTest) {
    journeyLinks = '<nav aria-label="परीक्षण के रास्ते">' +
      '<a class="gs-action" href="#/workspace/customer/cart">मेरा थैला</a> ' +
      '<a class="gs-action" href="#/apply/seller">विक्रेता आवेदन</a> ' +
      '<a class="gs-action" href="#/apply/franchise">शहर फ़्रेंचाइज़ आवेदन</a> ' +
      '<a class="gs-action" href="#/apply/distributor">वितरक आवेदन</a></nav>';
  }
  return '<section class="gs-staging-backend-panel" data-gs-staging-panel><div class="gs-staging-heading"><div>' + notice + '</div><span>DEVELOPMENT BRANCH</span></div>' +
    '<div class="gs-staging-auth-grid">' + signup +
    '<form data-gs-staging-login><b>Test account login</b><label>ईमेल<input name="email" type="email" required></label><label>पासवर्ड<input name="password" type="password" required></label><button type="submit" class="gs-action primary">Login</button></form>' + otp + '</div>' +
    '<div class="gs-staging-session-row"><span data-gs-staging-session role="status" aria-live="polite">' + esc(stagingSessionText) + '</span><button type="button" class="gs-action" data-gs-staging-signout>Sign out</button></div><div class="gs-staging-message" data-gs-staging-message role="status" aria-live="polite"></div>' + journeyLinks + '</section>';
}

export function renderRegistrationWizard(kind, districts, mode, productContext) {
  const hostedTest = isHostedMarketplaceEnabled();
  if (hostedTest && kind === "producer" && mode === "public") return renderStagingAccountPanel(true);
  if (hostedTest && ["producer","seller","franchise","distributor"].includes(kind)) return "";
  var config = CONFIG[kind] || CONFIG.producer;
  var id = "gs-registration-" + kind;
  var stagingMode = !hostedTest && isBackendStagingEnabled();
  var productContextMarkup = productContext && productContext.id
    ? '<section class="gs-reg-product-context" data-gs-product-context><div><p class="gs-kicker">SELECTED CATALOGUE REFERENCE</p><h3>' + esc(productContext.name) + '</h3><p><b>' + esc(productContext.id) + '</b> · ' + esc(productContext.division || "विभाग दर्ज नहीं") + ' · ' + esc(productContext.locality || "स्थान दर्ज नहीं") + '</p></div><div><span class="gs-reg-demo-tag">REFERENCE ONLY</span><p class="gs-reg-note">यह केवल चुना हुआ catalogue संदर्भ है। इससे आपका ownership, production, seller authority, origin, verification या listing सिद्ध नहीं होता। आवेदन में केवल वही जानकारी दें जो आपकी वास्तविक भूमिका और प्रमाणों से मेल खाती हो।</p><a class="gs-action" href="#/product/' + encodeURIComponent(productContext.id) + '">उत्पाद संदर्भ फिर देखें ↗</a></div></section>'
    : "";
  var stagingPanel = stagingMode ? renderStagingAccountPanel(false) : "";
  var stagingDraftTools = (stagingMode || isLocalDraftTestHarness())
    ? '<section class="gs-staging-test-tools" data-gs-staging-test-tools><div class="gs-staging-test-tools-copy"><b>' + (stagingMode ? 'TEST DATA TOOLKIT · केवल STAGING' : 'LOCAL DRAFT TEST HARNESS') + '</b><small>' + (stagingMode ? 'काल्पनिक जानकारी भरें। यह कोई आवेदन जमा नहीं करता; consent आपको स्वयं देना होगा।' : 'Playwright local draft QA only. Neon Auth, RPC और server writes disabled हैं।') + '</small></div><div class="gs-staging-test-tools-actions"><button type="button" class="gs-action" data-gs-demo-fill-step>इस चरण में Demo भरें</button><button type="button" class="gs-action primary" data-gs-demo-fill-all>सभी 5 चरण Auto-fill</button><button type="button" class="gs-action" data-gs-draft-clear>Draft साफ़ करें</button></div><small class="gs-staging-draft-status" data-gs-draft-status role="status" aria-live="polite">इस browser में draft changes अपने-आप save होंगे। Password, OTP, email, phone, address और consent save नहीं होंगे।</small></section>'
    : "";
  var stagingFootnote = stagingMode
    ? "यह isolated development backend है। केवल काल्पनिक जानकारी भेजें। Private document upload, KYC, public profile, organisation approval, listing, orders और payments बंद हैं।"
    : (isLocalDraftTestHarness()
      ? "यह Playwright local browser-only draft test है। Neon Auth, RPC, database और server submission पूरी तरह disabled हैं।"
      : "यह पंजीकरण इंटरफ़ेस अभी frontend demo है। कोई जानकारी server, GitHub, Neon या किसी अन्य database में नहीं भेजी जाती। वास्तविक registration चालू होने से पहले login, private storage, purpose-specific consent, server validation और access-control policies लागू होंगी।");
  return '<div class="gs-reg-wizard-wrap" data-gs-registration-wrap="' + esc(kind) + '">' +
    '<div class="gs-reg-topline"><div><p class="gs-kicker">REGISTRATION / ' + esc(config.code) + '</p><h2>' + esc(config.title) + '</h2><p>' + esc(config.subtitle) + '</p></div><span class="gs-reg-demo-tag">' + (stagingMode ? "NEON DEV STAGING" : (isLocalDraftTestHarness() ? "LOCAL DRAFT QA ONLY" : "केवल सुरक्षित UI preview")) + '</span></div>' +
    stagingPanel +
    stagingDraftTools +
    productContextMarkup +
    '<div class="gs-reg-steps" aria-label="Registration progress">' + config.steps.map(function (label, i) { return '<div class="gs-reg-step-indicator' + (i === 0 ? ' active' : '') + '" data-gs-reg-step-indicator="' + (i + 1) + '"><span>' + (i + 1) + '</span><small>' + esc(label) + '</small></div>'; }).join("") + '</div>' +
    '<div class="gs-reg-progress"><span data-gs-reg-progress style="width:20%"></span></div>' +
    '<form class="gs-reg-form" id="' + id + '" data-gs-registration="' + esc(kind) + '" data-current-step="1" data-mode="' + esc(mode || "public") + '" data-reference-product-id="' + esc(productContext && productContext.id || "") + '" novalidate>' +
    buildStepFields(kind, districts).join("") +
    '<div class="gs-reg-actions"><button type="button" class="gs-action" data-gs-reg-prev disabled>← पिछला</button><span class="gs-reg-step-count" data-gs-reg-step-count>चरण 1 / 5</span><button type="button" class="gs-action primary" data-gs-reg-next>आगे बढ़ें →</button><button type="submit" class="gs-action primary" data-gs-reg-submit hidden>Demo आवेदन preview तैयार करें</button></div>' +
    '<div class="gs-reg-result" data-gs-reg-result hidden aria-live="polite"></div>' +
    '</form>' +
    '<div class="gs-reg-footnote">' + esc(stagingFootnote) + '</div>' +
    '</div>';
}

function readForm(form) {
  var data = {};
  new FormData(form).forEach(function (value, key) {
    var isArrayField = key.slice(-2) === "[]";
    var cleanKey = isArrayField ? key.slice(0, -2) : key;
    var hasExistingValue = Object.prototype.hasOwnProperty.call(data, cleanKey);
    if (isArrayField || hasExistingValue) {
      if (!Array.isArray(data[cleanKey])) {
        data[cleanKey] = hasExistingValue ? [data[cleanKey]] : [];
      }
      data[cleanKey].push(value);
    } else {
      data[cleanKey] = value;
    }
  });
  return data;
}

function updateContactChannelNotice(form) {
  const note = form.querySelector("#gs-reg-contact-channel-note");
  if (!note) return;
  const preferred = form.elements.namedItem("preferred_contact").value;
  const whatsapp = form.elements.namedItem("whatsapp_phone").value.trim();
  const text = preferred === "WHATSAPP" && !whatsapp ? WHATSAPP_NUMBER_NOTE + " " + CONTACT_CONSENT_NOTE : CONTACT_CONSENT_NOTE;
  if (note.textContent !== text) note.textContent = text;
}

function updateConditionalRequirements(form) {
  updateContactChannelNotice(form);
  var territory = form.querySelector('[name="territory_type"]');
  var requestedPincodes = form.querySelector('[name="requested_pincodes"]');
  if (territory && requestedPincodes) {
    var pinRequired = territory.value === "PINCODE";
    requestedPincodes.required = pinRequired;
    var requestedPincodesLabel = form.querySelector('label[for="gs-reg-requested_pincodes"]');
    if (requestedPincodesLabel) requestedPincodesLabel.innerHTML = "प्रस्तावित PIN Code क्षेत्र" + (pinRequired ? ' <span aria-hidden="true">*</span>' : '');
  }
  var vehicleGroup = form.querySelector('[data-gs-reg-choice-group="vehicle_types"]');
  if (form.getAttribute("data-gs-registration") === "delivery" && vehicleGroup) {
    var motorised = Array.prototype.slice.call(vehicleGroup.querySelectorAll('input[type="checkbox"]:checked'))
      .some(function (input) { return input.value !== "BICYCLE"; });
    ["driving_licence_status","vehicle_rc_status","vehicle_insurance_status"].forEach(function (name) {
      var control = form.querySelector('[name="' + name + '"]');
      if (control) control.required = motorised;
      var label = form.querySelector('label[for="gs-reg-' + name + '"]');
      if (label) label.innerHTML = label.textContent.replace(/\s*\*\s*$/, "") + (motorised ? ' <span aria-hidden="true">*</span>' : '');
    });
  }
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

function showStep(form, step, options) {
  options = options || {};
  var max = form.querySelectorAll("[data-gs-reg-step-panel]").length;
  var current = Math.max(1, Math.min(max, step));
  if (form.getAttribute("data-current-step") !== String(current)) clearRegistrationAssist();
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
  if (!options.restore) {
    var heading = form.querySelector('[data-gs-reg-step-panel="' + current + '"] h3');
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      heading.focus({ preventScroll: true });
    }
    var mobile = window.matchMedia && window.matchMedia("(max-width: 600px)").matches;
    var stickyHeader = document.querySelector(".site-header");
    var stickyHeight = stickyHeader ? stickyHeader.getBoundingClientRect().height : 0;
    var activeAction = current === max ? submit : next;
    if (activeAction) {
      activeAction.scrollIntoView({ behavior: mobile ? "auto" : "smooth", block: "center", inline: "nearest" });
      var actionRect = activeAction.getBoundingClientRect();
      var safeTop = stickyHeight + 14;
      if (actionRect.top < safeTop) {
        window.scrollBy({ top: actionRect.top - safeTop, behavior: "auto" });
      }
    } else {
      var scrollTarget = form.closest(".gs-reg-wizard-wrap") || form;
      scrollTarget.scrollIntoView({ behavior: mobile ? "auto" : "smooth", block: "center" });
    }
  }
}

function maskEmail(value) {
  var text = String(value || "");
  var at = text.indexOf("@");
  if (at < 1) return text ? "••••" : "नहीं दिया";
  var local = text.slice(0, at);
  return local.slice(0,1) + "•••@" + text.slice(at + 1);
}
function maskPhone(value) {
  var digits = String(value || "").replace(/\D/g, "");
  return digits ? "••••••" + digits.slice(-4) : "नहीं दिया";
}
function buildPreviewPayload(data, kind) {
  var applicationTypes = {producer:"PRODUCER",seller:"SELLER",partner:"PARTNER",delivery:"DELIVERY",franchise:"FRANCHISE"};
  var sharedApplicant = ["applicant_type","representative_name","representative_role","contact_email","contact_phone","whatsapp_phone","preferred_contact"];
  var sharedOrganisation = ["organisation_type","public_name","legal_name","business_stage","public_reference_url"];
  var sharedSite = ["site_name","village","gram_panchayat","block_or_tehsil","subdistrict","district","state","pincode","site_address_summary"];
  var excluded = new Set(sharedApplicant.concat(sharedOrganisation,sharedSite,["documents_available","documents_pending_notes","compliance_questions","consent_application_processing","consent_accuracy_declaration","consent_approval_boundary","consent_contact_followup","consent_public_profile","notice_version"]));
  var numericKeys = new Set(["production_capacity","sites_count","sku_count","daily_dispatch_capacity","team_size","daily_capacity","vehicle_count","max_route_km","daily_deliveries","shift_hours","premises_area_sqft","experience_years"]);
  var profile = {};
  Object.keys(data).forEach(function (key) {
    if (excluded.has(key)) return;
    var value = data[key];
    if (numericKeys.has(key)) {
      var parsed = value === "" || value == null ? null : Number(value);
      profile[key] = parsed == null || Number.isNaN(parsed) ? null : parsed;
    } else {
      profile[key] = value;
    }
  });
  var docs = data.documents_available || [];
  if (!Array.isArray(docs)) docs = [docs];
  return {
    schema_version:"gramsetu-registration/1.1",
    application_type:applicationTypes[kind] || "PRODUCER",
    client_state:"DRAFT_PREVIEW_ONLY",
    organisation:{
      organisation_type:data.organisation_type || null,
      public_name:data.public_name || null,
      legal_name:data.legal_name || null,
      business_stage:data.business_stage || null,
      public_reference_url:data.public_reference_url || null
    },
    applicant:{
      applicant_type:data.applicant_type || null,
      representative_name:data.representative_name || null,
      representative_role:data.representative_role || null,
      contact_email_masked:maskEmail(data.contact_email),
      contact_phone_masked:maskPhone(data.contact_phone),
      whatsapp_phone_masked:maskPhone(data.whatsapp_phone),
      preferred_contact:data.preferred_contact || null
    },
    operating_site:{
      site_name:data.site_name || null,
      address_summary:data.site_address_summary || null,
      village:data.village || null,
      gram_panchayat:data.gram_panchayat || null,
      block_or_tehsil:data.block_or_tehsil || null,
      subdistrict:data.subdistrict || null,
      district:data.district || null,
      state:data.state || null,
      pincode:data.pincode || null
    },
    profile:profile,
    evidence:{
      available_document_types:docs,
      pending_notes:data.documents_pending_notes || null,
      compliance_questions:data.compliance_questions || null,
      upload_status:"NOT_ENABLED_SECURE_PORTAL_REQUIRED"
    },
    consent:{
      notice_version:data.notice_version || "GRAMSETU-REGISTRATION-DEMO-1.1",
      application_processing:data.consent_application_processing === "GRANTED",
      accuracy_declaration:data.consent_accuracy_declaration === "GRANTED",
      approval_boundary_acknowledged:data.consent_approval_boundary === "ACKNOWLEDGED",
      contact_followup_optional:data.consent_contact_followup === "GRANTED",
      public_profile_optional:data.consent_public_profile === "GRANTED"
    },
    database_mapping:{
      initial_intake:"marketplace.registration_intakes",
      state:"PROPOSED_NOT_CREATED_OR_APPLIED",
      role_tables:"Populate only after authenticated intake, operations review and role-specific approval"
    },
    submission_note:"No network request was sent. No application was stored. This is a masked, in-memory frontend preview only."
  };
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
        if (key === "contact_email" && value !== "नहीं दिया") value = maskEmail(data.contact_email);
        if (key === "contact_phone" && value !== "नहीं दिया") value = maskPhone(data.contact_phone);
        if (key === "whatsapp_phone" && value !== "नहीं दिया") value = maskPhone(data.whatsapp_phone);
      }
      rows.push([label, value]);
    });
    html += '<section class="gs-reg-review-section"><h4>' + esc("चरण " + (index + 1) + " · " + (title ? title.textContent.trim() : "")) + '</h4><dl class="gs-reg-review-list">' +
      rows.map(function (item) { return '<div><dt>' + esc(item[0]) + '</dt><dd>' + esc(item[1]) + '</dd></div>'; }).join("") +
      '</dl></section>';
  });
  html += '<div class="gs-reg-note"><b>आगे का workflow:</b> Secure login → application intake → evidence review → site / product verification → human decision → approved role / territory setup. इस preview से इनमें से कोई चरण शुरू नहीं हुआ। संपर्क विवरण mask किए गए हैं।</div>';
  if (data.preferred_contact === "WHATSAPP" && !String(data.whatsapp_phone || "").trim()) {
    html += '<p class="gs-reg-note">' + WHATSAPP_NUMBER_NOTE + '</p>';
  }
  var safePayload = buildPreviewPayload(data, kind);
  html += '<details class="gs-reg-payload-preview"><summary>पूरा masked data payload / database mapping देखें</summary><pre>' + esc(JSON.stringify(safePayload, null, 2)) + '</pre></details>';
  return html;
}

function refreshReview(form) {
  if (!form || Number(form.getAttribute("data-current-step") || 1) !== 5) return;
  var review = form.querySelector("[data-gs-reg-review]");
  if (review) review.innerHTML = makeReview(readForm(form), form.getAttribute("data-gs-registration"), form);
}
function stagingRegistrationPayload(data, kind, form, sessionEmail) {
  var enteredEmail=String(data.contact_email||"").trim().toLowerCase();
  var authEmail=String(sessionEmail||"").trim().toLowerCase();
  if(!enteredEmail||!authEmail||enteredEmail!==authEmail) {
    throw new Error("Contact email को signed-in Neon Auth test account के email से मिलाएँ। Email application payload में store नहीं होगा।");
  }
  var types={producer:"PRODUCER",seller:"SELLER",partner:"PARTNER",delivery:"DELIVERY",franchise:"FRANCHISE"};
  var allowed=["producer_type","operating_divisions","division","activity_types","product_categories","product_examples","primary_products","production_summary","photo_rights","production_capacity","capacity_unit","sites_count","seasonality","food_handling","fssai_status","gst_status","udyam_status","storage_facilities","seller_relationship","seller_model","brand_status","brand_authorisation","sku_count","daily_dispatch_capacity","fulfilment_mode","inventory_control","returns_handling","pickup_hours","seller_capacity_summary","partner_type","service_capabilities","service_districts","service_pincodes","facility_type","premises_status","premises_area_sqft","vehicle_types","vehicle_ownership","vehicle_count","capacity_notes","team_size","daily_capacity","cold_chain","operating_hours","handling_capabilities","territory_type","requested_territory_name","requested_district","requested_block","requested_subdistrict","requested_pincodes","service_model","max_route_km","daily_deliveries","shift_hours","experience_years","storage_capacity","franchise_services","available_capital_band","proposed_start_window"];
  var numeric=new Set(["production_capacity","sites_count","premises_area_sqft","sku_count","daily_dispatch_capacity","vehicle_count","team_size","daily_capacity","max_route_km","daily_deliveries","shift_hours","experience_years"]);
  var profile={}; allowed.forEach(function(key){if(!Object.prototype.hasOwnProperty.call(data,key))return;var value=data[key];if(numeric.has(key)){var n=value===""||value==null?null:Number(value);profile[key]=n==null||!Number.isFinite(n)?null:n;}else profile[key]=value;});
  var docs=data.documents_available||[]; if(!Array.isArray(docs))docs=[docs];
  var consent={notice_version:"GRAMSETU-REGISTRATION-PRIVACY-1.0",application_processing:data.consent_application_processing==="GRANTED",accuracy_declaration:data.consent_accuracy_declaration==="GRANTED",approval_boundary_acknowledged:data.consent_approval_boundary==="ACKNOWLEDGED",contact_followup_optional:data.consent_contact_followup==="GRANTED",public_profile_optional:data.consent_public_profile==="GRANTED"};
  if(!consent.application_processing||!consent.accuracy_declaration||!consent.approval_boundary_acknowledged)throw new Error("Required staging privacy consent is missing.");
  var payload={schema_version:"gramsetu-registration/1.2",application_type:types[kind]||"PRODUCER",client_state:"SUBMITTED",
    organisation:{organisation_type:data.organisation_type||null,public_name:data.public_name||null,legal_name:data.legal_name||null,business_stage:data.business_stage||null,public_reference_url:data.public_reference_url||null},
    applicant:{applicant_type:data.applicant_type||null,representative_name:data.representative_name||null,representative_role:data.representative_role||null,contact_phone:null,whatsapp_phone:null,preferred_contact:data.preferred_contact||null},
    operating_site:{site_name:data.site_name||null,village:data.village||null,gram_panchayat:data.gram_panchayat||null,block_or_tehsil:data.block_or_tehsil||null,subdistrict:data.subdistrict||null,district:data.district||null,state:data.state||null,pincode:data.pincode||null},
    profile:profile,evidence:{available_document_types:docs,pending_notes:data.documents_pending_notes||null,compliance_questions:data.compliance_questions||null,upload_status:"NOT_ENABLED_PRIVATE_EVIDENCE_REQUIRED"},consent:consent};
  var productId=form&&form.getAttribute("data-reference-product-id"); if(productId)payload.reference_product_id=productId;
  return {payload:payload,consentSnapshot:{privacy_notice_version:"GRAMSETU-REGISTRATION-PRIVACY-1.0",application_processing:"true",accuracy_declaration:"true",approval_boundary_acknowledged:"true"}};
}
const GS_STAGING_DRAFT_PREFIX = "gramsetu.staging.registration-draft.v1";
const GS_STAGING_DRAFT_TTL_MS = 14 * 24 * 60 * 60 * 1000;
export function stagingDraftUserId() {
  return String(window.__gsStagingUserId || window.__gsRegistrationDraftTestScope || "");
}
function stagingDraftEmail() {
  return String(window.__gsStagingUserEmail || window.__gsRegistrationDraftTestEmail || "");
}
function stagingDraftKey(form) {
  var userId = stagingDraftUserId();
  if (!userId || !form || !isRegistrationDraftMode()) return "";
  var kind = form.getAttribute("data-gs-registration") || "producer";
  var productId = form.getAttribute("data-reference-product-id") || "";
  return GS_STAGING_DRAFT_PREFIX + ":" + encodeURIComponent(window.location.origin) + ":" +
    encodeURIComponent(userId) + ":" + encodeURIComponent(kind) + ":" + encodeURIComponent(productId);
}
function stagingDraftReceiptKey(form) {
  var key = stagingDraftKey(form);
  return key ? key + ":receipt" : "";
}
function excludedFromStagingDraft(element) {
  var name = String(element && element.name || "").replace(/\[\]$/, "");
  var type = String(element && element.type || "").toLowerCase();
  if (!name || ["password","file","hidden-button","submit","button","reset"].includes(type)) return true;
  if (element.closest && element.closest(".gs-reg-consent")) return true;
  return /(email|phone|mobile|whatsapp|address|aadhaar|aadhar|pan|bank|account|password|otp|token|consent|document|identity)/i.test(name);
}
function stagingDraftStatus(form, message, isError) {
  var wrap = form && form.closest(".gs-reg-wizard-wrap");
  var node = wrap && wrap.querySelector("[data-gs-draft-status]");
  if (!node) return;
  node.textContent = message;
  node.setAttribute("data-tone", isError ? "error" : "success");
}
function collectStagingDraft(form) {
  var values = {};
  Array.from(form.elements || []).forEach(function(element) {
    var name = element.name || "";
    if (excludedFromStagingDraft(element)) return;
    if (element.type === "checkbox") {
      if (name.slice(-2) !== "[]") return;
      if (!Array.isArray(values[name])) values[name] = [];
      if (element.checked) values[name].push(element.value);
      return;
    }
    if (element.type === "radio") {
      if (element.checked) values[name] = element.value;
      return;
    }
    values[name] = String(element.value == null ? "" : element.value);
  });
  return values;
}
function saveStagingDraft(form) {
  if (!form || !isRegistrationDraftMode() || form._gsRestoringDraft || form.dataset.gsSubmissionComplete === "true") return false;
  var key = stagingDraftKey(form);
  if (!key) {
    stagingDraftStatus(form, "Sign-in verify होने के बाद browser-local draft autosave शुरू होगा।", false);
    return false;
  }
  try {
    var record = {
      version: 1,
      savedAt: Date.now(),
      currentStep: Number(form.getAttribute("data-current-step") || 1),
      idempotencyKey: form.dataset.gsIdempotencyKey || "",
      values: collectStagingDraft(form)
    };
    localStorage.setItem(key, JSON.stringify(record));
    form.dataset.gsDraftKey = key;
    stagingDraftStatus(form, "✓ Draft इस browser में अपने-आप save हुआ। Sensitive fields और consent save नहीं किए गए।", false);
    return true;
  } catch (error) {
    stagingDraftStatus(form, "Browser draft save नहीं हो पाया। Browser storage उपलब्ध है या नहीं जाँचें।", true);
    return false;
  }
}
function queueStagingDraftSave(form) {
  var key = stagingDraftKey(form);
  if (!key || form._gsRestoringDraft) return;
  if (form._gsDraftSaveTimer != null) window.clearTimeout(form._gsDraftSaveTimer);
  form._gsQueuedDraftKey = key;
  form._gsDraftSaveTimer = window.setTimeout(function() {
    flushQueuedRegistrationDraft(form);
  }, 180);
}
function flushQueuedRegistrationDraft(form) {
  if (form._gsDraftSaveTimer == null) return;
  window.clearTimeout(form._gsDraftSaveTimer);
  form._gsDraftSaveTimer = null;
  var queuedKey = form._gsQueuedDraftKey;
  form._gsQueuedDraftKey = "";
  if (form.isConnected && queuedKey === stagingDraftKey(form)) saveStagingDraft(form);
}
export function flushQueuedRegistrationDrafts(root = document) {
  root.querySelectorAll("form[data-gs-registration]").forEach(flushQueuedRegistrationDraft);
}
function setFormSessionDefaults(form) {
  var email = stagingDraftEmail();
  var emailField = form.querySelector('[name="contact_email"]');
  if (emailField && email) emailField.value = email;
  var addressField = form.querySelector('[name="site_address_summary"]');
  if (addressField) {
    addressField.value = "STAGING TEST: precise street address is not collected.";
    addressField.readOnly = true;
    addressField.setAttribute("aria-label","Staging mode: private street address is not collected");
  }
}
function clearVisibleStagingForm(form) {
  if (!form) return;
  clearRegistrationAssist();
  form._gsRestoringDraft = true;
  window.clearTimeout(form._gsDraftSaveTimer);
  form._gsDraftSaveTimer = null;
  form.reset();
  delete form.dataset.gsDraftRestoredKey;
  delete form.dataset.gsIdempotencyKey;
  delete form.dataset.gsSubmissionComplete;
  form.classList.remove("gs-reg-complete");
  var result = form.querySelector("[data-gs-reg-result]");
  if (result) { result.hidden = true; result.textContent = ""; result.innerHTML = ""; }
  var submit = form.querySelector("[data-gs-reg-submit]");
  if (submit) { submit.disabled = false; submit.textContent = "Staging आवेदन जमा करें"; }
  setFormSessionDefaults(form);
  updateConditionalRequirements(form);
  showStep(form, 1, {restore:true});
  form._gsRestoringDraft = false;
}
function renderStagingReceipt(form, receipt) {
  if (!form || !receipt) return false;
  var result = form.querySelector("[data-gs-reg-result]");
  var button = form.querySelector("[data-gs-reg-submit]");
  if (result) {
    result.hidden = false;
    result.textContent = "✓ इस browser से staging आवेदन पहले ही जमा हुआ था। Staging reference: " +
      String(receipt.intakeId || "reference recorded") +
      ". Duplicate submission रोकने के लिए form बंद है। नया अलग test आवेदन शुरू करने के लिए नीचे Draft साफ़ करें दबाएँ।";
  }
  if (button) { button.disabled = true; button.textContent = "✓ Staging saved"; }
  form.dataset.gsSubmissionComplete = "true";
  form.classList.add("gs-reg-complete");
  showStep(form, 5, {restore:true});
  stagingDraftStatus(form, "✓ पिछले staging submission की local receipt मिली।", false);
  return true;
}
function restoreStagingDraft(form) {
  if (!form || !isRegistrationDraftMode()) return;
  var key = stagingDraftKey(form);
  if (!key) return;
  if (form.dataset.gsDraftRestoredKey === key) return;
  form._gsRestoringDraft = true;
  form.dataset.gsDraftRestoredKey = key;
  try {
    var receiptRaw = localStorage.getItem(key + ":receipt");
    if (receiptRaw) {
      var receipt = JSON.parse(receiptRaw);
      if (receipt && receipt.version === 1 && Date.now() - receipt.submittedAt < 90 * 24 * 60 * 60 * 1000) {
        renderStagingReceipt(form, receipt);
        form._gsRestoringDraft = false;
        return;
      }
      localStorage.removeItem(key + ":receipt");
    }
    var raw = localStorage.getItem(key);
    if (!raw) {
      setFormSessionDefaults(form);
      stagingDraftStatus(form, "नया draft। इस browser में हर बदलाव अपने-आप save होगा।", false);
      form._gsRestoringDraft = false;
      return;
    }
    var record = JSON.parse(raw);
    if (!record || record.version !== 1 || !record.values || Date.now() - Number(record.savedAt || 0) > GS_STAGING_DRAFT_TTL_MS) {
      localStorage.removeItem(key);
      setFormSessionDefaults(form);
      stagingDraftStatus(form, "पुराना draft हटाया गया। नया draft शुरू करें।", false);
      form._gsRestoringDraft = false;
      return;
    }
    var values = record.values;
    var district = form.querySelector('[name="district"]');
    if (district && values.district && Array.from(district.options).some(function(option){return option.value === values.district;})) {
      district.value = values.district;
      district.dispatchEvent(new Event("change",{bubbles:true}));
    }
    Array.from(form.elements || []).forEach(function(element) {
      var name = element.name || "";
      if (!name || excludedFromStagingDraft(element) || !Object.prototype.hasOwnProperty.call(values,name)) return;
      var value = values[name];
      if (element.type === "checkbox" && name.slice(-2) === "[]") {
        element.checked = Array.isArray(value) && value.indexOf(element.value) >= 0;
      } else if (element.type === "radio") {
        element.checked = String(value) === element.value;
      } else if (element.tagName === "SELECT") {
        if (Array.from(element.options).some(function(option){return option.value === String(value);})) element.value = String(value);
      } else {
        element.value = String(value == null ? "" : value);
      }
    });
    setFormSessionDefaults(form);
    updateConditionalRequirements(form);
    if (record.idempotencyKey) form.dataset.gsIdempotencyKey = String(record.idempotencyKey);
    var max = form.querySelectorAll("[data-gs-reg-step-panel]").length || 5;
    var savedStep = record.currentStep;
    var current = Number.isInteger(savedStep) && savedStep >= 1 && savedStep <= max ? savedStep : 1;
    showStep(form,current,{restore:true});
    if (current === 5) refreshReview(form);
    stagingDraftStatus(form, "✓ पिछला draft और चरण " + current + " / " + max + " इस browser से restore हुआ। आगे लिखते ही फिर autosave होगा।", false);
  } catch (error) {
    stagingDraftStatus(form, "Draft restore नहीं हो पाया। Browser storage में पुराना data corrupt हो सकता है।", true);
  }
  form._gsRestoringDraft = false;
}
function restoreAllStagingDrafts(root) {
  if (!isRegistrationDraftMode()) return;
  var scope = root && root.querySelectorAll ? root : document;
  if (scope.matches && scope.matches("form[data-gs-registration]")) restoreStagingDraft(scope);
  scope.querySelectorAll("form[data-gs-registration]").forEach(restoreStagingDraft);
}
function observeStagingRegistrationForms() {
  if (window.__gsStagingDraftObserverBound || !document.documentElement) return;
  window.__gsStagingDraftObserverBound = true;
  var observer = new MutationObserver(function(records) {
    if (activeRegistrationAssist && !registrationAssistIsCurrent(activeRegistrationAssist)) clearRegistrationAssist();
    records.forEach(function(record) {
      record.addedNodes.forEach(function(node) {
        if (!node || node.nodeType !== 1) return;
        restoreAllStagingDrafts(node);
      });
    });
  });
  observer.observe(document.documentElement,{childList:true,subtree:true});
  restoreAllStagingDrafts(document);
}
function fillDemoDataPanel(form, panel) {
  if (!form || !panel) return;
  var kind = form.getAttribute("data-gs-registration") || "producer";
  var selectDefaults = {
    applicant_type:"INDIVIDUAL",
    organisation_type:({producer:"PRODUCER",seller:"SELLER",partner:"LOCAL_PARTNER",delivery:"DELIVERY_PARTNER",franchise:"FRANCHISE_OPERATOR"})[kind],
    representative_role:"SELF",
    preferred_contact:"EMAIL",
    business_stage:"NEW",
    district:"Ujjain",
    state:"Madhya Pradesh",
    producer_type:"OTHER",
    division:"VILLAGE_ORIGIN",
    photo_rights:"NOT_READY",
    capacity_unit:"KG_PER_MONTH",
    seasonality:"SEASONAL",
    food_handling:"NOT_APPLICABLE",
    fssai_status:"NOT_YET",
    gst_status:"NOT_REGISTERED",
    udyam_status:"NOT_REGISTERED",
    territory_type:"DISTRICT",
    requested_district:"Ujjain",
    vehicle_ownership:"NOT_APPLICABLE",
    driving_licence_status:"NOT_READY",
    vehicle_rc_status:"NOT_APPLICABLE",
    vehicle_insurance_status:"NOT_APPLICABLE",
    cold_chain:"NOT_APPLICABLE",
    smartphone_access:"YES"
  };
  var textDefaults = {
    representative_name:"DEMO Applicant - Not a real person",
    public_name:"GramSetu Demo Unit - TEST ONLY",
    legal_name:"DEMO TEST ENTITY - NOT A LEGAL NAME",
    site_name:"DEMO Production / Service Site",
    village:"DEMO Village - Not a real locality",
    gram_panchayat:"DEMO Panchayat - TEST ONLY",
    requested_territory_name:"Ujjain - DEMO ONLY",
    requested_district:"Ujjain - DEMO ONLY",
    product_examples:"DEMO TEST PRODUCT - NOT FOR SALE",
    primary_products:"DEMO TEST ONLY - no real product or seller claim",
    production_summary:"DEMO TEST ONLY - sample workflow data",
    storage_facilities:"DEMO TEST ONLY - no storage capacity claim",
    pickup_hours:"DEMO TEST ONLY - 10:00 to 17:00",
    seller_capacity_summary:"DEMO TEST ONLY - no stock or dispatch claim",
    capacity_notes:"DEMO TEST ONLY - sample team and facility data",
    operating_hours:"DEMO TEST ONLY - 10:00 to 17:00",
    handling_capabilities:"DEMO TEST ONLY - sample handling data",
    service_pincodes:"456001",
    requested_pincodes:"456001",
    documents_pending_notes:"DEMO TEST ONLY - no real document details",
    compliance_questions:"DEMO TEST ONLY - no license or ID number"
  };
  var numericDefaults = {
    production_capacity:"100",sites_count:"1",sku_count:"2",daily_dispatch_capacity:"10",
    premises_area_sqft:"100",vehicle_count:"1",team_size:"2",daily_capacity:"10",
    max_route_km:"5",daily_deliveries:"5",shift_hours:"8",experience_years:"1"
  };
  var district = form.querySelector('[name="district"]');
  if (district && panel.contains(district)) {
    if (Array.from(district.options).some(function(option){return option.value === "Ujjain";})) district.value = "Ujjain";
    district.dispatchEvent(new Event("change",{bubbles:true}));
  }
  panel.querySelectorAll("input,select,textarea").forEach(function(element) {
    var name = element.name || "";
    var cleanName = name.replace(/\[\]$/,"");
    if (!name || element.disabled || element.readOnly || element.closest(".gs-reg-consent") || element.type === "hidden" || element.type === "password" || element.type === "file") return;
    if (element.type === "checkbox") {
      if (name.slice(-2) === "[]") {
        var group = element.closest("[data-gs-reg-choice-group]");
        if (group && group.hasAttribute("data-required") && element === group.querySelector('input[type="checkbox"]')) {
          var choices = Array.from(group.querySelectorAll('input[type="checkbox"]'));
          choices.forEach(function(input){input.checked=false;});
          var preferred = cleanName === "vehicle_types" ? group.querySelector('input[value="BICYCLE"]') : null;
          (preferred || choices[0] || null) && ((preferred || choices[0]).checked=true);
        }
      }
      return;
    }
    if (element.tagName === "SELECT") {
      var preferredValue = selectDefaults[cleanName];
      var preferredOption = preferredValue && Array.from(element.options).find(function(option){return option.value === preferredValue;});
      var firstOption = Array.from(element.options).find(function(option){return option.value && !option.disabled;});
      if (preferredOption) element.value = preferredOption.value;
      else if (!element.value && firstOption) element.value = firstOption.value;
      return;
    }
    if (element.type === "email") {
      element.value = cleanName === "contact_email" ? (stagingDraftEmail() || "demo-test@gramsetu.invalid") : "demo-test@gramsetu.invalid";
    } else if (element.type === "tel") {
      element.value = "9000000000";
    } else if (element.type === "url") {
      element.value = "https://example.invalid/gramsetu-demo";
    } else if (element.type === "number") {
      element.value = numericDefaults[cleanName] || "1";
    } else if (cleanName === "pincode") {
      element.value = "456001";
    } else if (Object.prototype.hasOwnProperty.call(textDefaults,cleanName)) {
      element.value = textDefaults[cleanName];
    } else if (element.tagName === "TEXTAREA") {
      element.value = "DEMO TEST ONLY - काल्पनिक test data";
    } else if (element.type === "text" && !element.value) {
      element.value = "DEMO TEST ONLY";
    }
  });
  updateConditionalRequirements(form);
}
function fillDemoData(form, currentOnly) {
  if (!form || !isRegistrationDraftMode()) return;
  if (!stagingDraftUserId()) {
    stagingDraftStatus(form,"पहले Neon staging account में login करें; फिर demo data भरें।",true);
    return;
  }
  form._gsRestoringDraft = true;
  if (currentOnly) {
    var current = Number(form.getAttribute("data-current-step") || 1);
    fillDemoDataPanel(form,form.querySelector('[data-gs-reg-step-panel="' + current + '"]'));
  } else {
    form.querySelectorAll("[data-gs-reg-step-panel]").forEach(function(panel){fillDemoDataPanel(form,panel);});
  }
  setFormSessionDefaults(form);
  form._gsRestoringDraft = false;
  saveStagingDraft(form);
  if (!currentOnly) {
    var review = form.querySelector("[data-gs-reg-review]");
    if (review && Number(form.getAttribute("data-current-step") || 1) === 5) refreshReview(form);
  }
  stagingDraftStatus(form,currentOnly ? "✓ इस चरण में fictional demo data भरा और save हुआ।" : "✓ सभी 5 चरणों में fictional demo data भरा और save हुआ। Consent जानबूझकर खाली रखा गया है।",false);
}
function clearStagingDraft(form) {
  if (!form) return;
  var key = stagingDraftKey(form);
  try {
    if (key) {
      localStorage.removeItem(key);
      localStorage.removeItem(key + ":receipt");
    }
  } catch (error) {
    stagingDraftStatus(form,"Browser draft साफ़ नहीं हो पाया।",true);
    return;
  }
  clearVisibleStagingForm(form);
  setFormSessionDefaults(form);
  stagingDraftStatus(form,"Draft साफ़ हुआ। कोई server/database record delete नहीं हुआ।",false);
}

function stagingMessage(message,isError){var node=document.querySelector("[data-gs-staging-message]");if(node){node.textContent=message;node.setAttribute("data-tone",isError?"error":"success");}}
function setStagingSessionText(message) {
  stagingSessionText = message;
  document.querySelectorAll("[data-gs-staging-session]").forEach(function(node) {
    node.textContent = message;
  });
}
async function refreshStagingSession(initial = false){
  const hostedTest = isHostedMarketplaceEnabled();
  if(!hostedTest && !isBackendStagingEnabled())return null;
  const version = ++sessionRefreshVersion;
  try{
    var session=await getStagingSession();
    if(hostedTest && version !== sessionRefreshVersion)return null;
    var testScope=hostedTest?"":String(window.__gsRegistrationDraftTestScope||"");
    var nextUserId=session&&session.user&&session.user.id?String(session.user.id):testScope;
    var nextEmail=session&&session.user&&session.user.email?String(session.user.email):(hostedTest?"":String(window.__gsRegistrationDraftTestEmail||""));
    var previousUserId=window.__gsStagingUserId||"";
    window.__gsStagingUserId=nextUserId||"";
    window.__gsStagingUserEmail=nextEmail||"";
    if(previousUserId&&previousUserId!==nextUserId){
      document.querySelectorAll("form[data-gs-registration]").forEach(clearVisibleStagingForm);
    }
    setStagingSessionText(session&&session.user?"साइन-इन: "+(session.user.email||"verified staging account"):"अभी sign in नहीं है");
    if(!hostedTest)restoreAllStagingDrafts(document);
    // Hosted pickup panels read the current session when they mount. An initial
    // restore must not tear them down while the operator is looking up an order.
    if (!hostedTest || (!initial && previousUserId !== nextUserId)) {
      window.dispatchEvent(new Event("gramsetu:staging-session-changed"));
    }
    return session;
  }
  catch(error){
    if(!hostedTest || version === sessionRefreshVersion)setStagingSessionText("Neon staging backend उपलब्ध नहीं: "+String(error.message||error));
    // A temporary auth/network read failure must not erase a locally saved draft or user scope.
    return null;
  }
}

export function initRegistrationInteractions() {
  if (window.__gsRegistrationEventsBound) return;
  window.__gsRegistrationEventsBound = true;
  const hostedTest = isHostedMarketplaceEnabled();

  if (isRegistrationDraftMode()) {
    observeStagingRegistrationForms();
    window.addEventListener("hashchange", clearRegistrationAssist);
    window.addEventListener("pagehide", () => flushQueuedRegistrationDrafts());
    window.addEventListener("pagehide", clearRegistrationAssist);
    window.addEventListener("gramsetu:staging-session-changed", clearRegistrationAssist);
    document.addEventListener("visibilitychange", function() {
      if (document.hidden) clearRegistrationAssist();
    });
    document.addEventListener("click", function(event) {
      const button = event.target.closest("[data-gs-voice-start], [data-gs-photo-start], [data-gs-voice-cancel], [data-gs-voice-apply]");
      const panel = button && button.closest("[data-gs-reg-voice]");
      if (!panel) return;
      if (button.hasAttribute("data-gs-voice-start")) {
        startRegistrationVoice(panel);
      } else if (button.hasAttribute("data-gs-photo-start")) {
        startRegistrationPhoto(panel);
      } else if (button.hasAttribute("data-gs-voice-cancel")) {
        clearRegistrationAssist();
        panel.querySelector("[data-gs-voice-start]").focus();
      } else if (activeRegistrationAssist?.panel === panel && registrationAssistIsCurrent(activeRegistrationAssist)) {
        const step = panel.closest("[data-gs-reg-step-panel]");
        const field = step
          ? step.querySelector('textarea[name="' + panel.dataset.gsRegVoice + '"]')
          : panel.closest('[data-testid="producer-shared-draft-editor"]')
            ?.querySelector("#gs-producer-draft-specifications");
        if (!field) return;
        const transcript = panel.querySelector("textarea").value.trim();
        if (!transcript) return;
        const status = panel.querySelector("[data-gs-voice-status]");
        let joined = [field.value.trimEnd(), transcript].filter(Boolean).join("\n");
        if (panel.dataset.gsRegVoice === "service_pincodes") {
          const existing = parseRegistrationServicePincodes(field.value);
          if (!existing) {
            status.textContent = "पहले फ़ॉर्म में मौजूद PIN सुधारें। हर PIN 6 अंकों का होना चाहिए।";
            field.focus();
            return;
          }
          const reviewed = transcript.length <= field.maxLength && parseRegistrationServicePincodes(transcript);
          if (!reviewed) {
            status.textContent = "जोड़ने से पहले केवल 6 अंकों वाले PIN रखें। PIN को कॉमा या नई लाइन से अलग करें।";
            return;
          }
          joined = [...new Set([...existing, ...reviewed])].join("\n");
        }
        if (joined.length > field.maxLength) {
          status.textContent = "जोड़ने से पहले टेक्स्ट छोटा करें।";
          return;
        }
        field.value = joined;
        clearRegistrationAssist();
        status.textContent = "टेक्स्ट फ़ील्ड में जोड़ दिया गया।";
        field.dispatchEvent(new Event("input", {bubbles: true}));
        field.focus();
      }
    });
  }

  if (hostedTest || isBackendStagingEnabled()) {
    let authPending = false;
    refreshStagingSession(true);
    document.querySelectorAll('form[data-gs-registration] textarea[name="site_address_summary"]').forEach(function(field){
      field.value="STAGING TEST: precise street address is not collected.";
      field.readOnly=true;
      field.setAttribute("aria-label","Staging mode: private street address is not collected");
    });
    document.addEventListener("submit", async function(event) {
      var signup=event.target.closest("form[data-gs-staging-signup]");
      var signin=event.target.closest("form[data-gs-staging-login]");
      var verify=event.target.closest("form[data-gs-staging-verify]");
      if(!signup&&!signin&&!verify)return;
      event.preventDefault();
      if(hostedTest && (verify || authPending))return;
      authPending=true;
      var data={};new FormData(event.target).forEach(function(value,key){data[key]=String(value);});
      var button=event.target.querySelector('button[type="submit"]');if(button)button.disabled=true;
      try {
        if(signup){await signUpStaging(data.email,data.password,data.name);stagingMessage(hostedTest?"परीक्षण खाता बन गया।":"Test account request पूरी हुई। Email OTP आने पर verify करें।");}
        else if(signin){await signInStaging(data.email,data.password);stagingMessage("Staging login सफल।");}
        else {await verifyEmailOtpStaging(data.email,data.token);stagingMessage("Email OTP verify हुआ। अब login करें।");}
        event.target.reset();
        await refreshStagingSession();
      } catch(error){stagingMessage("Auth error: "+String(error.message||error),true);}
      finally{if(button)button.disabled=false;authPending=false;}
    });
    document.addEventListener("click", async function(event){
      var button=event.target.closest("[data-gs-staging-signout]");if(!button)return;
      if(hostedTest && authPending)return;
      authPending=true;
      button.disabled=true;
      try{
        await signOutStaging();
        sessionRefreshVersion++;
        window.__gsStagingUserId="";
        window.__gsStagingUserEmail="";
        window.dispatchEvent(new Event("gramsetu:staging-session-changed"));
        document.querySelectorAll("form[data-gs-registration]").forEach(clearVisibleStagingForm);
        document.querySelectorAll("form[data-gs-staging-signup], form[data-gs-staging-login], form[data-gs-staging-verify]").forEach(function(form){form.reset();});
        await refreshStagingSession();
        stagingMessage(hostedTest?"परीक्षण खाते से साइन आउट हो गया।":"Staging session बंद हुई। आपका account-scoped draft इस browser में सुरक्षित है; sign-in करने पर वापस मिलेगा।");
      }
      catch(error){stagingMessage("Sign out error: "+String(error.message||error),true);}
      finally{button.disabled=false;authPending=false;}
    });
  }

  if (!hostedTest && isBackendStagingEnabled()) {
    document.addEventListener("submit", async function(event){
      var form=event.target.closest("form[data-gs-registration]");if(!form)return;
      event.preventDefault();event.stopImmediatePropagation();
      var max=form.querySelectorAll("[data-gs-reg-step-panel]").length;
      for(var step=1;step<=max;step++){if(!validateStep(form,step)){showStep(form,step);return;}}
      var button=form.querySelector("[data-gs-reg-submit]"), result=form.querySelector("[data-gs-reg-result]");
      var idempotency=form.dataset.gsIdempotencyKey;
      var applicantId=stagingDraftUserId();
      var draftKey=stagingDraftKey(form);
      if(button){button.disabled=true;button.textContent="Staging में भेज रहे हैं…";}
      try{
        var session=await getStagingSession();
        if(stagingDraftUserId()!==applicantId)return;
        if(!session||!session.user||String(session.user.id)!==applicantId)throw new Error("पहले ऊपर verified Neon staging account से login करें।");
        if(!idempotency){
          if(!window.crypto||typeof window.crypto.randomUUID!=="function")throw new Error("Secure idempotency key उपलब्ध नहीं है।");
          idempotency=window.crypto.randomUUID();form.dataset.gsIdempotencyKey=idempotency;
        }
        saveStagingDraft(form);
        var formData=readForm(form);
        var envelope=stagingRegistrationPayload(formData,form.getAttribute("data-gs-registration"),form,session.user.email);
        var intakeId=await submitRegistrationStaging(envelope.payload,envelope.consentSnapshot,idempotency);
        if(draftKey){
          try{
            localStorage.removeItem(draftKey);
            localStorage.setItem(draftKey+":receipt",JSON.stringify({version:1,submittedAt:Date.now(),intakeId:String(intakeId)}));
          }catch(storageError){}
        }
        if(stagingDraftUserId()!==applicantId)return;
        if(result){result.hidden=false;result.textContent="✓ आवेदन isolated Neon development database में जमा हुआ। Staging reference: "+String(intakeId)+". यह production approval या verified seller status नहीं है।";}
        stagingMessage("Staging intake saved. कोई public profile, listing, payment या order activate नहीं हुआ।");
        form.dataset.gsSubmissionComplete="true";
        if(button){button.disabled=true;button.textContent="✓ Staging saved";}
        form.classList.add("gs-reg-complete");
        stagingDraftStatus(form,"✓ सफल staging submission की reference local browser receipt में सुरक्षित हुई।",false);
        window.dispatchEvent(new Event("gramsetu:registration-submitted"));
      }catch(error){
        if(stagingDraftUserId()!==applicantId)return;
        if(result){result.hidden=false;result.textContent="Staging submission नहीं हुआ: "+String(error.message||error);}
        stagingMessage("Submission failed: "+String(error.message||error),true);
        if(button){button.disabled=false;button.textContent="Staging आवेदन जमा करें";}
      }
      if(result)result.scrollIntoView({behavior:"smooth",block:"center"});
    }, true);
  }

  document.addEventListener("click", function(event) {
    var demoStep=event.target.closest("[data-gs-demo-fill-step]");
    var demoAll=event.target.closest("[data-gs-demo-fill-all]");
    var clearDraft=event.target.closest("[data-gs-draft-clear]");
    if(!demoStep&&!demoAll&&!clearDraft)return;
    event.preventDefault();
    var wrap=event.target.closest(".gs-reg-wizard-wrap");
    var form=wrap&&wrap.querySelector("form[data-gs-registration]");
    if(!form)return;
    if(clearDraft){clearStagingDraft(form);return;}
    if(form.dataset.gsSubmissionComplete==="true"){
      stagingDraftStatus(form,"पिछला आवेदन submit हो चुका है। नया अलग test application शुरू करने के लिए पहले receipt clear करें।",true);
      return;
    }
    fillDemoData(form,!!demoStep);
  });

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
        saveStagingDraft(form);
        if (current + 1 === max) {
          var review = form.querySelector("[data-gs-reg-review]");
          if (review) review.innerHTML = makeReview(readForm(form), form.getAttribute("data-gs-registration"), form);
        }
      }
    } else if (prev) {
      showStep(form, current - 1);
      saveStagingDraft(form);
    }
  });

  document.addEventListener("change", function (event) {
    var form = event.target.closest("form[data-gs-registration]");
    if (!form) return;
    if (event.target.matches("[data-gs-mp-district]")) {
      updateMpDependentSelections(form, event.target.name);
    }
    if (event.target.name === "territory_type" ||
        (["delivery","partner"].includes(form.getAttribute("data-gs-registration")) && event.target.closest('[data-gs-reg-choice-group="vehicle_types"]'))) {
      if (form.getAttribute("data-gs-registration") === "partner") {
        var vehicleGroup = event.target.closest('[data-gs-reg-choice-group="vehicle_types"]');
        var selectedVehicle = event.target;
        var noneOption = vehicleGroup && vehicleGroup.querySelector('input[value="NONE"]');
        if (noneOption && selectedVehicle.name === "vehicle_types[]" && selectedVehicle.checked) {
          if (selectedVehicle.value === "NONE") {
            vehicleGroup.querySelectorAll('input[name="vehicle_types[]"]').forEach(function (input) { if (input !== selectedVehicle) input.checked = false; });
          } else {
            noneOption.checked = false;
          }
        }
      }
      updateConditionalRequirements(form);
    }
    if (event.target.name === "preferred_contact") updateContactChannelNotice(form);
    refreshReview(form);
    queueStagingDraftSave(form);
  });
  document.addEventListener("input", function (event) {
    var search = event.target.closest("[data-gs-reg-district-search]");
    if (search) {
      var group = search.closest("[data-gs-reg-choice-group]");
      var query = search.value.toLocaleLowerCase();
      group.querySelectorAll("[data-gs-reg-district-option]").forEach(function (option) {
        option.hidden = option.getAttribute("data-search").indexOf(query) < 0;
      });
    }
    var form = event.target.closest("form[data-gs-registration]");
    if (form) {
      if (event.target.name === "whatsapp_phone") updateContactChannelNotice(form);
      refreshReview(form);
      queueStagingDraftSave(form);
    }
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
