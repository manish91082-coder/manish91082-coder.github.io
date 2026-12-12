(() => {
  "use strict";

  const NOTICE_VERSION = "GRAMSETU-REGISTRATION-1.0";
  const fallbackDistricts = ["Agar Malwa","Alirajpur","Anuppur","Ashoknagar","Balaghat","Barwani","Betul","Bhind","Bhopal","Burhanpur","Chhatarpur","Chhindwara","Damoh","Datia","Dewas","Dhar","Dindori","Guna","Gwalior","Harda","Indore","Jabalpur","Jhabua","Katni","Khandwa","Khargone","Mandla","Mandsaur","Maihar","Mauganj","Morena","Narmadapuram","Narsinghpur","Neemuch","Niwari","Pandhurna","Panna","Raisen","Rajgarh","Ratlam","Rewa","Sagar","Satna","Sehore","Seoni","Shahdol","Shajapur","Sheopur","Shivpuri","Sidhi","Singrauli","Tikamgarh","Ujjain","Umaria","Vidisha"];
  let districts = fallbackDistricts.slice();

  const divisions = [
    ["village-origin","गाँव में उगा / बना"],
    ["local-food","मध्य प्रदेश के खास स्थानीय स्वाद"],
    ["arts-crafts","कला, हस्तशिल्प और हैंडलूम"]
  ];
  const categories = [
    ["local-food","स्थानीय खास स्वाद"],["grains","अनाज और मिलेट्स"],["pulses","दालें और प्रोटीन"],["flours","आटा और मिलिंग"],
    ["spices","मसाले और तेल"],["pantry","गुड़, शहद और pantry"],["produce","फल और सब्ज़ियाँ"],["dairy","डेयरी"],
    ["gobar","गोबर आधारित उत्पाद"],["gomutra","गोमूत्र आधारित कृषि उपयोग"],["panchagavya","पंचगव्य"],["biogas","बायोगैस"],
    ["homecare","होम केयर"],["crafts","कला और हस्तशिल्प"],["textiles","हैंडलूम और वस्त्र"],["rural-enterprise","अन्य ग्रामीण उद्यम"]
  ];
  const activities = [
    ["GROWN","उगाते हैं"],["HARVESTED","कटाई / संग्रह करते हैं"],["MADE","खुद बनाते हैं"],
    ["PROCESSED","प्रोसेस करते हैं"],["PACKED","पैक करते हैं"],["ASSEMBLED","जोड़ते / assemble करते हैं"]
  ];
  const docs = [
    ["PAN","PAN उपलब्ध"],["ADDRESS_PROOF","पता प्रमाण उपलब्ध"],["GST_CERTIFICATE","GST प्रमाण उपलब्ध"],
    ["UDYAM_CERTIFICATE","Udyam पंजीकरण उपलब्ध"],["FSSAI_LICENSE","FSSAI प्रमाण उपलब्ध"],
    ["TRADE_LICENSE","स्थानीय trade licence उपलब्ध"],["BANK_PROOF","बैंक दस्तावेज़ उपलब्ध"],
    ["DRIVING_LICENSE","वैध driving licence उपलब्ध"],["VEHICLE_RC","वाहन RC उपलब्ध"],
    ["VEHICLE_INSURANCE","वाहन बीमा उपलब्ध"],["VEHICLE_FITNESS","वाहन fitness प्रमाण उपलब्ध"]
  ];
  const vehicleTypes = [
    ["TWO_WHEELER","मोटरसाइकिल / स्कूटर"],["E_RICKSHAW","ई-रिक्शा"],["THREE_WHEELER","लोडिंग ऑटो"],["CAR","कार"],
    ["VAN","वैन"],["LIGHT_COMMERCIAL","छोटा commercial वाहन"],["TRUCK","ट्रक"],["BICYCLE","साइकिल / गैर-मोटर वाहन"]
  ];
  const commonIdentity = [
    {name:"applicant_type",label:"आप किस रूप में आवेदन कर रहे हैं?",type:"select",required:true,options:[] ,hint:"व्यक्ति या संस्था के हिसाब से सही विकल्प चुनें।"},
    {name:"legal_name",label:"कानूनी / पंजीकृत नाम",type:"text",required:true,autocomplete:"organization",placeholder:"व्यक्ति का पूरा नाम या संस्था का पंजीकृत नाम",hint:"व्यक्तिगत आवेदन में अपना पूरा नाम लिखें। Aadhaar number न लिखें।"},
    {name:"public_name",label:"दुकान / ब्रांड / समूह का नाम",type:"text",required:true,autocomplete:"organization",placeholder:"ग्राहक को दिखाई देने वाला नाम"},
    {name:"contact_name",label:"मुख्य संपर्क व्यक्ति का नाम",type:"text",required:true,autocomplete:"name"},
    {name:"contact_role",label:"संस्था में आपकी भूमिका",type:"select",required:true,options:[["OWNER","मालिक / स्वयं"],["AUTHORISED_REPRESENTATIVE","अधिकृत प्रतिनिधि"],["DIRECTOR","निदेशक / साझेदार"],["GROUP_COORDINATOR","समूह समन्वयक"],["OPERATIONS_MANAGER","संचालन प्रबंधक"],["OTHER","अन्य"]]},
    {name:"contact_email",label:"ईमेल",type:"email",required:true,autocomplete:"email",placeholder:"name@example.com"},
    {name:"contact_phone",label:"मोबाइल नंबर",type:"tel",required:true,autocomplete:"tel",inputmode:"numeric",pattern:"[6-9][0-9]{9}",maxlength:"10",placeholder:"10 अंकों का मोबाइल नंबर",hint:"भारत का सक्रिय मोबाइल नंबर। OTP / verification backend में होगा।"},
    {name:"whatsapp_phone",label:"WhatsApp नंबर (वैकल्पिक)",type:"tel",autocomplete:"tel",inputmode:"numeric",pattern:"[6-9][0-9]{9}",maxlength:"10",placeholder:"मोबाइल जैसा हो तो खाली छोड़ सकते हैं।"},
    {name:"preferred_contact",label:"आपसे किस माध्यम से संपर्क करें?",type:"select",required:true,options:[["PHONE","फोन"],["WHATSAPP","WhatsApp"],["EMAIL","ईमेल"]]},
    {name:"website_url",label:"वेबसाइट / सोशल पेज (वैकल्पिक)",type:"url",placeholder:"https://"}
  ];
  const commonLocation = [
    {name:"address_line1",label:"पूरा कारोबारी / कार्यस्थल पता",type:"text",required:true,autocomplete:"street-address",placeholder:"मकान / दुकान / कार्यशाला / खेत का पता"},
    {name:"landmark",label:"पास का पहचान-चिह्न (वैकल्पिक)",type:"text",placeholder:"स्कूल, सड़क या अन्य landmark"},
    {name:"village_or_town",label:"गाँव / शहर / कस्बा",type:"text",required:true},
    {name:"gram_panchayat",label:"ग्राम पंचायत (जहाँ लागू हो)",type:"text"},
    {name:"block_or_tehsil",label:"तहसील / ब्लॉक",type:"text",required:true},
    {name:"district",label:"जिला",type:"select",required:true,options:[]},
    {name:"pincode",label:"PIN Code",type:"text",required:true,inputmode:"numeric",pattern:"[1-9][0-9]{5}",maxlength:"6",placeholder:"6 अंक"},
    {name:"state",label:"राज्य",type:"text",required:true,value:"मध्य प्रदेश",readonly:true}
  ];
  const consentFields = [
    {name:"available_documents",label:"आपके पास कौन-से प्रमाण उपलब्ध हैं?",type:"checks",options:docs,hint:"केवल उपलब्धता बताएँ। इस सार्वजनिक frontend पर कोई document upload या document number न दें।"},
    {name:"secure_upload_readiness",label:"जरूरत पड़ने पर सुरक्षित login के बाद प्रमाण देना",type:"select",required:true,options:[["READY","हाँ, सुरक्षित portal पर दूँगा / दूँगी"],["NEED_HELP","दस्तावेज़ सूची समझने में सहायता चाहिए"]]},
    {name:"privacy_consent",label:"मैंने गोपनीयता सूचना पढ़ी है और आवेदन की समीक्षा के लिए आवश्यक जानकारी उपयोग करने की सहमति देता / देती हूँ।",type:"check",required:true},
    {name:"approval_boundary",label:"मैं समझता / समझती हूँ कि आवेदन भरने से seller verification, franchise territory, partner approval या delivery assignment अपने आप स्वीकृत नहीं होता। कोई आय / ROI / fee promise नहीं है।",type:"check",required:true},
    {name:"accuracy_declaration",label:"मैं पुष्टि करता / करती हूँ कि दी गई जानकारी मेरी जानकारी के अनुसार सही है और मैं संस्था की ओर से आवेदन करने के लिए अधिकृत हूँ।",type:"check",required:true},
    {name:"contact_consent",label:"आवेदन की स्थिति और जरूरी सूचना फोन / ईमेल पर भेजने की सहमति (वैकल्पिक)।",type:"check"}
  ];

  const configs = {
    producer: {
      title:"उत्पादक / निर्माता पंजीकरण", kicker:"PRODUCER ONBOARDING",
      subtitle:"किसान, पशुपालक, SHG, FPO, कारीगर, बुनकर, खाद्य निर्माता और ग्रामीण उद्यम के लिए।",
      applicantTypes:[["INDIVIDUAL","व्यक्तिगत उत्पादक"],["FARMER","किसान / पशुपालक"],["SHG","महिला / पुरुष स्वयं सहायता समूह"],["FPO","FPO / सहकारी संस्था"],["ARTISAN","कारीगर / कलाकार"],["WEAVER","बुनकर"],["FOOD_MAKER","खाद्य निर्माता"],["VILLAGE_MANUFACTURER","गाँव का छोटा निर्माता"],["HOME_ENTERPRISE","घर-आधारित उद्यम"],["OTHER","अन्य पात्र संस्था"]],
      capabilities:[
        {name:"producer_type",label:"उत्पादक का मुख्य प्रकार",type:"select",required:true,options:[["FARMER","किसान / पशुपालक"],["SHG","SHG"],["FPO","FPO / सहकारी"],["ARTISAN","कारीगर"],["WEAVER","बुनकर"],["FOOD_MAKER","खाद्य निर्माता"],["VILLAGE_MANUFACTURER","गाँव का निर्माता"],["HOME_ENTERPRISE","घर-आधारित उद्यम"],["OTHER","अन्य"]]},
        {name:"operating_divisions",label:"आप किन विभागों के उत्पाद देते हैं?",type:"checks",requiredGroup:true,options:divisions},
        {name:"activity_types",label:"आप वास्तव में कौन-सा काम करते हैं?",type:"checks",requiredGroup:true,options:activities},
        {name:"product_categories",label:"मुख्य उत्पाद श्रेणियाँ",type:"checks",requiredGroup:true,options:categories},
        {name:"site_name",label:"खेत / कार्यशाला / उत्पादन इकाई का नाम (वैकल्पिक)",type:"text",placeholder:"उदाहरण: अपना उत्पादन केंद्र"},
        {name:"primary_products",label:"आप क्या उगाते / बनाते / तैयार करते हैं?",type:"textarea",required:true,placeholder:"उत्पाद का नाम, प्रकार, सामग्री, पैकिंग और स्थानीय पहचान लिखें।",full:true},
        {name:"photo_rights",label:"उत्पाद फोटो / content का अधिकार",type:"select",required:true,options:[["OWNED","तस्वीर / सामग्री मेरी या हमारी है"],["LICENSED","लिखित अनुमति / licence है"],["NEED_PERMISSION","अनुमति लेनी बाकी है"],["NOT_READY","अभी तस्वीर तैयार नहीं"]]},
        {name:"production_capacity",label:"सामान्य उत्पादन क्षमता",type:"number",required:true,min:"0.01",step:"0.01",placeholder:"उदाहरण: 250"},
        {name:"capacity_unit",label:"क्षमता की इकाई",type:"select",required:true,options:[["KG_PER_MONTH","किलो / माह"],["QUINTAL_PER_MONTH","क्विंटल / माह"],["TON_PER_MONTH","टन / माह"],["UNITS_PER_MONTH","पीस / माह"],["LITRE_PER_DAY","लीटर / दिन"],["SEASONAL","मौसमी / फसल-आधारित"]]},
        {name:"sites_count",label:"उत्पादन / कार्यस्थल की संख्या",type:"number",required:true,min:"1",step:"1",value:"1"},
        {name:"seasonality",label:"उत्पादन कब उपलब्ध रहता है?",type:"select",required:true,options:[["YEAR_ROUND","पूरे साल"],["SEASONAL","मौसमी"],["ORDER_BASED","ऑर्डर मिलने पर"],["HARVEST_WINDOW","फसल / कटाई के समय"]]},
        {name:"food_handling",label:"क्या आप खाद्य / पेय उत्पाद संभालते हैं?",type:"select",required:true,options:[["YES","हाँ"],["NO","नहीं"],["NOT_APPLICABLE","लागू नहीं"]]},
        {name:"fssai_status",label:"FSSAI स्थिति (जहाँ खाद्य व्यवसाय पर लागू हो)",type:"select",required:true,options:[["ACTIVE","वैध licence / registration है"],["APPLIED","आवेदन किया है"],["NOT_YET","अभी नहीं है"],["NOT_APPLICABLE","लागू नहीं"]]},
        {name:"gst_status",label:"GST स्थिति",type:"select",required:true,options:[["REGISTERED","पंजीकृत"],["NOT_REGISTERED","पंजीकृत नहीं"],["APPLIED","आवेदन किया है"],["REVIEW_REQUIRED","लागू होने की जाँच बाकी"]]},
        {name:"udyam_status",label:"Udyam / MSME स्थिति",type:"select",required:true,options:[["REGISTERED","पंजीकृत"],["NOT_REGISTERED","पंजीकृत नहीं"],["APPLIED","आवेदन किया है"],["NOT_APPLICABLE","लागू नहीं"]]}
      ],
      dbMapping:"organisations + organisation_members + producer_profiles + producer_sites + origin_claims + origin_evidence"
    },
    seller: {
      title:"विक्रेता / रीसेलर पंजीकरण", kicker:"SELLER ONBOARDING",
      subtitle:"निर्माता, स्वयं उत्पादक, अधिकृत वितरक, रीसेलर और स्थानीय स्टोर के लिए।",
      applicantTypes:[["MANUFACTURER","निर्माता / ब्रांड मालिक"],["PRODUCER","खुद उत्पाद बनाने वाला"],["AUTHORISED_DISTRIBUTOR","अधिकृत वितरक"],["RESELLER","रीसेलर"],["RETAILER","दुकानदार / रिटेलर"],["FPO_SHG","FPO / SHG बिक्री समूह"],["OTHER","अन्य व्यवसाय"]],
      capabilities:[
        {name:"seller_model",label:"आप किस प्रकार बेचते हैं?",type:"select",required:true,options:[["MANUFACTURER","निर्माता"],["PRODUCER","उत्पादक"],["AUTHORISED_DISTRIBUTOR","अधिकृत वितरक"],["RESELLER","रीसेलर"],["RETAILER","रिटेलर / स्टोर"],["FPO_SHG","FPO / SHG"]]},
        {name:"operating_divisions",label:"आप किन विभागों में बेचेंगे?",type:"checks",requiredGroup:true,options:divisions},
        {name:"product_categories",label:"आपकी मुख्य उत्पाद श्रेणियाँ",type:"checks",requiredGroup:true,options:categories},
        {name:"primary_products",label:"उत्पादों / brand portfolio का विवरण",type:"textarea",required:true,placeholder:"मुख्य उत्पाद, variant, pack size और निर्माता का विवरण।",full:true},
        {name:"brand_status",label:"Brand / trademark स्थिति",type:"select",required:true,options:[["OWN_BRAND","अपना brand"],["AUTHORISED_BRAND","अधिकृत brand"],["UNBRANDED","बिना brand / स्थानीय उत्पाद"],["MULTI_BRAND","कई brand"]]},
        {name:"brand_authorisation",label:"जहाँ जरूरी है, brand बेचने का अधिकार उपलब्ध है?",type:"select",required:true,options:[["YES","हाँ, प्रमाण उपलब्ध है"],["PENDING","प्रमाण जुटाना बाकी"],["NOT_APPLICABLE","लागू नहीं"]]},
        {name:"photo_rights",label:"उत्पाद फोटो / content का अधिकार",type:"select",required:true,options:[["OWNED","तस्वीर / सामग्री मेरी या हमारी है"],["LICENSED","लिखित अनुमति / licence है"],["NEED_PERMISSION","अनुमति लेनी बाकी है"],["NOT_READY","अभी तस्वीर तैयार नहीं"]]},
        {name:"sku_count",label:"लगभग कितने अलग SKU / उत्पाद हैं?",type:"number",required:true,min:"1",step:"1",placeholder:"उदाहरण: 25"},
        {name:"daily_dispatch_capacity",label:"एक दिन में कितने पैक / ऑर्डर तैयार कर सकते हैं?",type:"number",required:true,min:"1",step:"1"},
        {name:"fulfilment_model",label:"ऑर्डर कौन तैयार और भेजेगा?",type:"select",required:true,options:[["SELF","अपना परिसर / टीम"],["GRAMSETU_PARTNER","GramSetu पार्टनर (स्वीकृति के बाद)"],["THIRD_PARTY","अलग fulfilment व्यवस्था"],["TO_BE_DECIDED","अभी तय नहीं"]]},
        {name:"inventory_control",label:"Stock का रिकॉर्ड कैसे रखते हैं?",type:"select",required:true,options:[["DIGITAL","Digital / software"],["REGISTER","रजिस्टर / कागज़"],["BOTH","दोनों"],["NOT_STARTED","अभी शुरू नहीं"]]},
        {name:"returns_handling",label:"Return / शिकायत संभालने की व्यवस्था है?",type:"select",required:true,options:[["YES","हाँ"],["NEEDS_SETUP","बनानी होगी"],["NOT_APPLICABLE","उत्पाद के लिए लागू नहीं"]]}
      ],
      dbMapping:"organisations + organisation_members + seller_profiles + seller_documents + seller_listings (केवल बाद की listing approval पर)"
    },
    franchise: {
      title:"फ्रेंचाइज़ / क्षेत्रीय संचालन आवेदन", kicker:"FRANCHISE & TERRITORY",
      subtitle:"राज्य, क्षेत्र, जिला, ब्लॉक, गाँव / वार्ड / स्टोर और last-mile सेवा के लिए।",
      applicantTypes:[["INDIVIDUAL","व्यक्तिगत उद्यमी"],["PROPRIETORSHIP","एकल स्वामित्व व्यवसाय"],["PARTNERSHIP","साझेदारी फर्म"],["COMPANY","कंपनी / LLP"],["FPO_SHG","FPO / SHG / सहकारी"],["EXISTING_NETWORK","पहले से स्थानीय नेटवर्क चलाने वाली संस्था"]],
      capabilities:[
        {name:"territory_type",label:"किस स्तर का क्षेत्र प्रस्तावित है?",type:"select",required:true,options:[["STATE","राज्य"],["REGION","क्षेत्र / डिवीजन"],["DISTRICT","जिला"],["BLOCK","तहसील / ब्लॉक"],["VILLAGE","गाँव"],["WARD","शहरी वार्ड"],["PINCODE","PIN Code क्षेत्र"]]},
        {name:"territory_name",label:"आप जिस क्षेत्र का प्रस्ताव दे रहे हैं",type:"text",required:true,placeholder:"उदाहरण: उज्जैन शहर / उज्जैन जिला"},
        {name:"requested_district",label:"प्रस्तावित जिला",type:"select",required:true,options:[]},
        {name:"requested_block",label:"प्रस्तावित तहसील / ब्लॉक",type:"text",required:true},
        {name:"requested_pincodes",label:"सेवा क्षेत्र के PIN Code (वैकल्पिक)",type:"text",placeholder:"एक से अधिक हो तो comma से अलग करें"},
        {name:"service_model",label:"आप कौन-सा संचालन सँभालना चाहते हैं?",type:"select",required:true,options:[["STATE_OPERATIONS","राज्य समन्वय"],["REGION_OPERATIONS","डिवीजन / क्षेत्र संचालन"],["DISTRICT_OPERATIONS","जिला संचालन"],["BLOCK_OPERATIONS","तहसील / ब्लॉक संचालन"],["VILLAGE_STORE","गाँव / वार्ड / स्थानीय स्टोर"],["COLLECTION_DELIVERY","कलेक्शन और डिलीवरी"],["MULTI_SERVICE","एक से अधिक सेवाएँ"]]},
        {name:"service_capabilities",label:"आप कौन-सी सेवाएँ दे सकते हैं?",type:"checks",requiredGroup:true,options:[["COLLECTION","उत्पाद कलेक्शन"],["LOCAL_STORE","स्थानीय स्टोर"],["FULFILMENT","छँटाई / पैकिंग / fulfilment"],["DELIVERY","डिलीवरी"],["SELLER_SUPPORT","विक्रेता सहायता"],["CUSTOMER_SUPPORT","ग्राहक सहायता"],["DISTRICT_OPERATIONS","जिला संचालन"]]},
        {name:"premises_status",label:"स्थान / परिसर की स्थिति",type:"select",required:true,options:[["OWNED","अपना परिसर"],["LEASED","किराये / lease पर"],["IDENTIFIED","स्थान तय है, व्यवस्था बाकी"],["PLANNED","अभी योजना में"]]},
        {name:"premises_area_sqft",label:"उपलब्ध जगह (वर्ग फुट, यदि मालूम हो)",type:"number",min:"0",step:"1"},
        {name:"storage_capacity",label:"भंडारण / गोदाम क्षमता का विवरण",type:"textarea",placeholder:"लगभग क्षेत्रफल, सूखा / ठंडा भंडारण और handling व्यवस्था।"},
        {name:"team_size",label:"उपलब्ध टीम के सदस्य",type:"number",required:true,min:"1",step:"1"},
        {name:"daily_capacity",label:"प्रतिदिन सम्भाली जा सकने वाली सेवा / ऑर्डर संख्या",type:"number",required:true,min:"1",step:"1"},
        {name:"experience_years",label:"ऐसे कारोबार / संचालन का अनुभव (वर्ष)",type:"number",required:true,min:"0",max:"80",step:"1"},
        {name:"available_capital_band",label:"स्थापना के लिए उपलब्ध संसाधन का अनुमान (वैकल्पिक)",type:"select",options:[["BELOW_1_LAKH","₹1 लाख से कम"],["1_TO_5_LAKH","₹1–5 लाख"],["5_TO_10_LAKH","₹5–10 लाख"],["10_TO_25_LAKH","₹10–25 लाख"],["ABOVE_25_LAKH","₹25 लाख से अधिक"],["NOT_DECIDED","अभी तय नहीं"]],hint:"यह केवल क्षमता की जानकारी है। कोई franchise fee, ROI या निवेश की बाध्यता घोषित नहीं है।"},
        {name:"vehicle_types",label:"उपलब्ध वाहन (वैकल्पिक)",type:"checks",options:vehicleTypes},
        {name:"operating_hours",label:"काम के सामान्य समय",type:"text",required:true,placeholder:"उदाहरण: सुबह 9 से शाम 7 बजे"}
      ],
      dbMapping:"organisations + organisation_members + territories (पहले से स्वीकृत क्षेत्र resolve होना जरूरी) + franchise_applications + franchise_agreements"
    },
    partner: {
      title:"स्थानीय पार्टनर पंजीकरण", kicker:"LOCAL SERVICE PARTNER",
      subtitle:"कलेक्शन, स्थानीय स्टोर, fulfilment, पैकिंग और जिला / क्षेत्रीय संचालन के लिए।",
      applicantTypes:[["INDIVIDUAL","व्यक्तिगत सेवा प्रदाता"],["PROPRIETORSHIP","स्थानीय व्यवसाय"],["PARTNERSHIP","साझेदारी"],["COMPANY","कंपनी / LLP"],["SHG_FPO","SHG / FPO / समूह"],["OTHER","अन्य"]],
      capabilities:[
        {name:"partner_type",label:"आप किस प्रकार के पार्टनर बनना चाहते हैं?",type:"select",required:true,options:[["COLLECTION","उत्पाद कलेक्शन"],["LOCAL_STORE","स्थानीय स्टोर"],["FULFILMENT","पैकिंग / fulfilment केन्द्र"],["DISTRICT_OPERATIONS","जिला संचालन"],["REGIONAL_OPERATIONS","क्षेत्रीय संचालन"]]},
        {name:"service_capabilities",label:"आप किन सेवाओं की क्षमता रखते हैं?",type:"checks",requiredGroup:true,options:[["COLLECTION","उत्पाद कलेक्शन"],["LOCAL_STORE","स्थानीय स्टोर"],["FULFILMENT","पैकिंग / fulfilment"],["QUALITY_HANDLING","गुणवत्ता जाँच / सही handling"],["CUSTOMER_SUPPORT","ग्राहक सहायता"],["DISTRICT_OPERATIONS","जिला समन्वय"]]},
        {name:"service_districts",label:"कौन-कौन से जिले कवर कर सकते हैं?",type:"checks",requiredGroup:true,options:[]},
        {name:"service_pincodes",label:"PIN Code कवरेज (यदि तय है)",type:"text",placeholder:"6 अंकों के PIN Code comma से अलग करें"},
        {name:"facility_type",label:"आपकी सुविधा / स्थान",type:"select",required:true,options:[["SHOP","दुकान"],["GODOWN","गोदाम"],["PACKING_UNIT","पैकिंग इकाई"],["OFFICE","ऑफिस / सेवा केंद्र"],["HOME_BASED","घर से संचालित"],["NONE","अभी स्थान तय नहीं"]]},
        {name:"premises_status",label:"परिसर की स्थिति",type:"select",required:true,options:[["OWNED","अपना"],["LEASED","किराये पर"],["IDENTIFIED","पहचाना हुआ, व्यवस्था बाकी"],["PLANNED","योजना में"]]},
        {name:"premises_area_sqft",label:"परिसर का क्षेत्रफल (वर्ग फुट)",type:"number",min:"0",step:"1"},
        {name:"team_size",label:"काम करने वाले लोग",type:"number",required:true,min:"1",step:"1"},
        {name:"daily_capacity",label:"प्रतिदिन सेवा क्षमता",type:"number",required:true,min:"1",step:"1"},
        {name:"vehicle_types",label:"उपलब्ध वाहन",type:"checks",options:vehicleTypes},
        {name:"cold_chain",label:"ठंडे तापमान / cold-chain की सुविधा",type:"select",required:true,options:[["YES","हाँ"],["NO","नहीं"],["PLANNED","योजना में"],["NOT_APPLICABLE","लागू नहीं"]]},
        {name:"operating_hours",label:"काम के सामान्य समय",type:"text",required:true,placeholder:"उदाहरण: सुबह 9 से शाम 7 बजे"}
      ],
      dbMapping:"organisations + organisation_members + partner_profiles + partner_territories + service_areas"
    },
    delivery: {
      title:"डिलीवरी पार्टनर पंजीकरण", kicker:"DELIVERY NETWORK",
      subtitle:"स्वतंत्र delivery partner, rider, स्थानीय fleet और परिवहन सेवा प्रदाता के लिए।",
      applicantTypes:[["INDIVIDUAL","व्यक्तिगत delivery rider"],["FLEET_OWNER","Fleet / वाहन मालिक"],["PROPRIETORSHIP","परिवहन व्यवसाय"],["PARTNERSHIP","साझेदारी"],["COMPANY","कंपनी / LLP"]],
      capabilities:[
        {name:"vehicle_types",label:"आपके पास कौन-से वाहन हैं?",type:"checks",requiredGroup:true,options:vehicleTypes},
        {name:"vehicle_ownership",label:"वाहन किसके स्वामित्व / व्यवस्था में हैं?",type:"select",required:true,options:[["OWNED","अपने वाहन"],["LEASED","Lease / किराये पर"],["ATTACHED","अन्य fleet से जुड़े"],["MIXED","मिश्रित व्यवस्था"]]},
        {name:"vehicle_count",label:"उपलब्ध वाहनों की संख्या",type:"number",required:true,min:"1",step:"1"},
        {name:"service_districts",label:"कौन-कौन से जिले कवर कर सकते हैं?",type:"checks",requiredGroup:true,options:[]},
        {name:"service_pincodes",label:"सेवा PIN Code (वैकल्पिक)",type:"text",placeholder:"उदाहरण: 456001, 456006"},
        {name:"max_route_km",label:"एक तरफ अधिकतम सेवा दूरी (किमी)",type:"number",required:true,min:"1",step:"1"},
        {name:"daily_deliveries",label:"एक दिन में सम्भाली जा सकने वाली डिलीवरी",type:"number",required:true,min:"1",step:"1"},
        {name:"shift_hours",label:"प्रतिदिन उपलब्ध काम के घंटे",type:"number",required:true,min:"1",max:"24",step:"1"},
        {name:"operating_days",label:"कौन-से दिन उपलब्ध हैं?",type:"select",required:true,options:[["ALL_DAYS","सप्ताह के सभी दिन"],["WEEKDAYS","सोमवार से शनिवार"],["WEEKENDS","केवल शनिवार / रविवार"],["CUSTOM","तय समय-सारणी"]]},
        {name:"cold_chain",label:"Temperature-controlled delivery",type:"select",required:true,options:[["YES","हाँ"],["NO","नहीं"],["PLANNED","व्यवस्था कर सकते हैं"],["NOT_APPLICABLE","लागू नहीं"]]},
        {name:"driving_license_status",label:"वैध driving licence उपलब्ध है?",type:"select",required:true,options:[["YES","हाँ"],["PENDING_RENEWAL","नवीनीकरण में"],["NOT_APPLICABLE","वाहन प्रकार पर लागू नहीं"]]},
        {name:"vehicle_rc_status",label:"वाहन RC उपलब्ध है?",type:"select",required:true,options:[["YES","हाँ"],["PENDING","प्रक्रिया में"],["NOT_APPLICABLE","लागू नहीं"]]},
        {name:"vehicle_insurance_status",label:"वाहन बीमा उपलब्ध है?",type:"select",required:true,options:[["YES","हाँ"],["PENDING","प्रक्रिया में"],["NOT_APPLICABLE","लागू नहीं"]]},
        {name:"smartphone_access",label:"GPS / ऐप चलाने के लिए smartphone उपलब्ध है?",type:"select",required:true,options:[["YES","हाँ"],["SHARED","साझा फोन"],["NO","अभी नहीं"]]}
      ],
      dbMapping:"organisations + organisation_members + partner_profiles(partner_type=DELIVERY) + partner_territories + service_areas + partner_assignments (स्वीकृति के बाद)"
    }
  };

  function esc(value){return String(value??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;"}[c]));}
  function fieldHTML(f){
    const id="gs-reg-"+f.name, label=esc(f.label), name=esc(f.name);
    const required=f.required?' required aria-required="true"':"";
    const hint=f.hint?'<small class="gs-reg-hint">'+esc(f.hint)+'</small>':"";
    const cls=f.full?"gs-reg-field full":"gs-reg-field";
    let control="";
    if(f.type==="select"){
      const opts=(f.options||[]).map(o=>'<option value="'+esc(o[0])+'">'+esc(o[1])+'</option>').join("");
      control='<select class="gs-reg-control" id="'+id+'" name="'+name+'"'+required+'><option value="">चुनें…</option>'+opts+'</select>';
    }else if(f.type==="textarea"){
      control='<textarea class="gs-reg-control" id="'+id+'" name="'+name+'" rows="3" placeholder="'+esc(f.placeholder||"")+'"'+required+'></textarea>';
    }else if(f.type==="checks"){
      const filter=f.name==="service_districts" ? '<input type="search" class="gs-reg-filter" data-reg-filter="service_districts" placeholder="जिला खोजें…" aria-label="सेवा जिले खोजें">' : "";
      control=filter+'<div class="gs-reg-check-grid" id="'+id+'" role="group" aria-labelledby="gs-reg-label-'+name+'" data-reg-group="'+name+'"'+(f.requiredGroup?' data-reg-required-group="true"':"")+'>'+(f.options||[]).map(o=>'<label class="gs-reg-check"><input type="checkbox" name="'+name+'" value="'+esc(o[0])+'"><span>'+esc(o[1])+'</span></label>').join("")+'</div>';
    }else if(f.type==="check"){
      control='<label class="gs-reg-consent"><input type="checkbox" id="'+id+'" name="'+name+'" value="true"'+required+'><span>'+label+'</span></label>';
      return '<div class="'+cls+'">'+control+hint+'</div>';
    }else{
      const attrs=["type=\""+esc(f.type||"text")+"\""];
      if(f.placeholder)attrs.push('placeholder="'+esc(f.placeholder)+'"');
      if(f.autocomplete)attrs.push('autocomplete="'+esc(f.autocomplete)+'"');
      if(f.inputmode)attrs.push('inputmode="'+esc(f.inputmode)+'"');
      if(f.pattern)attrs.push('pattern="'+esc(f.pattern)+'"');
      if(f.maxlength)attrs.push('maxlength="'+esc(f.maxlength)+'"');
      if(f.min!==undefined)attrs.push('min="'+esc(f.min)+'"');
      if(f.max!==undefined)attrs.push('max="'+esc(f.max)+'"');
      if(f.step)attrs.push('step="'+esc(f.step)+'"');
      if(f.value)attrs.push('value="'+esc(f.value)+'"');
      if(f.readonly)attrs.push("readonly");
      control='<input class="gs-reg-control" id="'+id+'" name="'+name+'" '+attrs.join(" ")+required+'>';
    }
    const labelMarkup=f.type==="checks" ? '<span class="gs-reg-field-label" id="gs-reg-label-'+name+'">'+label+(f.requiredGroup?' <i aria-hidden="true">*</i>':"")+'</span>' : '<label for="'+id+'">'+label+(f.required?' <i aria-hidden="true">*</i>':"")+'</label>';
    return '<div class="'+cls+'">'+labelMarkup+control+hint+'</div>';
  }
  function buildFieldset(fields){
    return '<div class="gs-reg-grid">'+fields.map(fieldHTML).join("")+'</div>';
  }
  function stepPanel(index,title,description,fields){
    return '<section class="gs-reg-step-panel" data-reg-panel="'+index+'" '+(index?"hidden":"")+'><div class="gs-reg-step-title"><span>चरण '+(index+1)+'</span><div><h3>'+title+'</h3><p>'+description+'</p></div></div>'+buildFieldset(fields)+'</section>';
  }
  function typeOptions(type){
    return configs[type].applicantTypes.map(o=>'<option value="'+esc(o[0])+'">'+esc(o[1])+'</option>').join("");
  }
  function getSteps(config){
    const identity=commonIdentity.map(f=>Object.assign({},f));
    identity[0].options=config.applicantTypes;
    const location=commonLocation.map(f=>Object.assign({},f));
    location[5].options=districts.map(d=>[d,d]);
    const work=config.capabilities.map(f=>Object.assign({},f));
    work.forEach(function(field){
      if(field.name==="service_districts"){
        field.type="checks";
        field.requiredGroup=true;
        field.options=districts.map(d=>[d,d]);
      }
    });
    const evidence=consentFields.map(f=>Object.assign({},f));
    return [
      {title:"आपका परिचय",desc:"संपर्क व्यक्ति, संस्था और आवेदन की भूमिका।",fields:identity},
      {title:"काम का स्थान",desc:"वह पता जहाँ से उत्पादन / दुकान / सेवा संचालित होगी।",fields:location},
      {title:"काम और क्षमता",desc:"आपकी वास्तविक सेवा, उत्पाद, क्षेत्र और संचालन क्षमता।",fields:work},
      {title:"प्रमाण और सहमति",desc:"कौन-से प्रमाण उपलब्ध हैं और कौन-सी अनुमति दे रहे हैं।",fields:evidence}
    ];
  }
  function render(type){
    const host=document.querySelector("[data-registration-mount]");
    const config=configs[type];
    if(!host||!config||host.dataset.registrationMounted==="true")return;
    const steps=getSteps(config);
    host.dataset.registrationMounted="true";
    host.innerHTML='<form class="gs-registration-form" id="gs-registration-form" data-registration-form="'+type+'" novalidate>'+
      '<div class="gs-reg-card">'+
      '<div class="gs-reg-card-head"><div><p class="gs-reg-kicker">'+esc(config.kicker)+'</p><h2>'+esc(config.title)+'</h2><p>'+esc(config.subtitle)+'</p></div><div class="gs-reg-counter"><b data-reg-counter>01 / 04</b><small>चार आसान चरण</small></div></div>'+
      '<div class="gs-reg-privacy"><b>गोपनीयता की जरूरी सूचना:</b> यह frontend preview अभी Neon database में जानकारी जमा नहीं करता। वास्तविक Aadhaar, PAN number, bank account number, password या निजी document यहाँ न भरें। सुरक्षित login / OTP और private document upload backend से जुड़ने के बाद ही असली आवेदन भेजा जा सकेगा।</div>'+
      '<div class="gs-reg-progress" role="progressbar" aria-label="आवेदन की प्रगति" aria-valuemin="1" aria-valuemax="4" aria-valuenow="1"><span data-reg-progress style="width:25%"></span></div>'+
      '<div class="gs-reg-step-tabs">'+steps.map((s,i)=>'<span data-reg-tab="'+i+'" class="'+(i===0?"active":"")+'"><b>'+(i+1)+'</b>'+s.title+'</span>').join("")+'</div>'+
      steps.map((s,i)=>stepPanel(i,s.title,s.desc,s.fields)).join("")+
      '<div class="gs-reg-controls"><button type="button" class="gs-reg-back" data-reg-back hidden>← पीछे</button><span class="gs-reg-step-status" data-reg-status aria-live="polite">चरण 1 में जरूरी जानकारी भरें।</span><button type="button" class="gs-reg-next" data-reg-next>आगे बढ़ें →</button><button type="submit" class="gs-reg-next" data-reg-review hidden>जानकारी जाँचें →</button></div>'+
      '<div class="gs-reg-preview" data-reg-preview hidden aria-live="polite"></div>'+
      '</div></form>';
    populateDistricts(host);
  }
  function populateDistricts(host){
    host.querySelectorAll('select[name="district"], select[name="requested_district"]').forEach(sel=>{
      const current=sel.value;
      sel.innerHTML='<option value="">जिला चुनें…</option>'+districts.map(d=>'<option value="'+esc(d)+'">'+esc(d)+'</option>').join("");
      if(current)sel.value=current;
    });
  }
  function showStep(form,index){
    const panels=[...form.querySelectorAll("[data-reg-panel]")];
    const next=Math.max(0,Math.min(index,panels.length-1));
    panels.forEach((p,i)=>p.hidden=i!==next);
    form.querySelectorAll("[data-reg-tab]").forEach((t,i)=>{t.classList.toggle("active",i===next);t.classList.toggle("complete",i<next);});
    const counter=form.querySelector("[data-reg-counter]");
    if(counter)counter.textContent=String(next+1).padStart(2,"0")+" / 04";
    const progress=form.querySelector(".gs-reg-progress");
    if(progress){progress.setAttribute("aria-valuenow",String(next+1));progress.querySelector("[data-reg-progress]").style.width=((next+1)/4*100)+"%";}
    form.querySelector("[data-reg-back]").hidden=next===0;
    form.querySelector("[data-reg-next]").hidden=next===panels.length-1;
    form.querySelector("[data-reg-review]").hidden=next!==panels.length-1;
    form.querySelector("[data-reg-status]").textContent=panels[next].querySelector(".gs-reg-step-title p").textContent;
    form.dataset.activeStep=String(next);
  }
  function validateGroups(panel){
    for(const group of panel.querySelectorAll("[data-reg-required-group]")){
      const checked=group.querySelectorAll('input[type="checkbox"]:checked').length;
      let msg=group.querySelector(".gs-reg-group-error");
      if(!msg){msg=document.createElement("small");msg.className="gs-reg-group-error";msg.setAttribute("role","alert");group.after(msg);}
      msg.textContent=checked?"":"कम-से-कम एक विकल्प चुनें।";
      if(!checked){group.scrollIntoView({behavior:"smooth",block:"center"});return false;}
    }
    return true;
  }
  function businessRuleError(form,name,message){
    const field=form.querySelector('[name="'+CSS.escape(name)+'"]');
    if(!field)return true;
    field.setAttribute("aria-invalid","true");
    field.setCustomValidity(message);
    field.reportValidity();
    field.focus();
    return false;
  }
  function validateBusinessRules(form,panel){
    const type=form.dataset.registrationForm;
    const value=name=>form.querySelector('[name="'+CSS.escape(name)+'"]')?.value||"";
    const selected=name=>[...form.querySelectorAll('[name="'+CSS.escape(name)+'"]:checked')].map(x=>x.value);
    if(type==="producer"&&value("food_handling")==="YES"&&value("fssai_status")==="NOT_APPLICABLE"){
      return businessRuleError(form,"fssai_status","खाद्य / पेय संभालने पर FSSAI लागू है या नहीं, इसकी उचित जाँच का विकल्प चुनें।");
    }
    if(type==="seller"&&value("brand_status")==="AUTHORISED_BRAND"&&value("brand_authorisation")!=="YES"){
      return businessRuleError(form,"brand_authorisation","अधिकृत brand के लिए प्रमाण उपलब्ध होने पर ही YES चुनें; अन्यथा अपना brand / pending status चुनें।");
    }
    const pinField=type==="franchise"?"requested_pincodes":"service_pincodes";
    if(["franchise","partner","delivery"].includes(type)&&value(pinField)){
      const pins=value(pinField).split(/[;,\s]+/).filter(Boolean);
      if(pins.some(pin=>! /^[1-9][0-9]{5}$/.test(pin))){
        return businessRuleError(form,pinField,"हर PIN Code छह अंकों का होना चाहिए। कई PIN Code comma से अलग करें।");
      }
    }
    if(type==="delivery"){
      const motorised=selected("vehicle_types").some(v=>v!=="BICYCLE");
      if(motorised&&value("driving_license_status")==="NOT_APPLICABLE"){
        return businessRuleError(form,"driving_license_status","मोटर वाहन के लिए driving licence लागू होगा।");
      }
    }
    return true;
  }
  function validatePanel(panel){
    const form=panel.closest("form");
    const inputs=[...panel.querySelectorAll("input,select,textarea")].filter(x=>!x.disabled);
    for(const field of inputs)field.setCustomValidity("");
    const invalid=inputs.find(x=>!x.checkValidity());
    if(invalid){invalid.reportValidity();invalid.focus();return false;}
    if(!validateGroups(panel))return false;
    return validateBusinessRules(form,panel);
  }
  function validateAll(form){
    const panels=[...form.querySelectorAll("[data-reg-panel]")];
    for(let i=0;i<panels.length;i++){
      showStep(form,i);
      if(!validatePanel(panels[i])){const invalid=panels[i].querySelector(":invalid");if(invalid){invalid.focus();invalid.reportValidity();}return false;}
    }
    return true;
  }
  function valuesFrom(form,type){
    const values={};
    const names=[...new Set([...form.querySelectorAll("[name]")].map(x=>x.name))];
    names.forEach(name=>{
      const els=[...form.querySelectorAll('[name="'+CSS.escape(name)+'"]')];
      if(els.length&&els[0].type==="checkbox"){
        const selected=els.filter(x=>x.checked).map(x=>x.value);
        values[name]=els.length===1?(selected.length>0):selected;
      }else{
        const control=els[0];
        values[name]=control?control.value.trim():"";
        if(values[name]==="")values[name]=null;
        else if(control && control.type==="number")values[name]=Number(values[name]);
      }
    });
    const config=configs[type];
    const appType=values.applicant_type;
    let organisationType="LOCAL_PARTNER";
    if(type==="producer")organisationType=appType==="FPO"?"FPO":appType==="SHG"?"SHG":appType==="VILLAGE_MANUFACTURER"?"MANUFACTURER":"PRODUCER";
    if(type==="seller")organisationType=["MANUFACTURER","PRODUCER","FPO_SHG"].includes(appType)?(appType==="MANUFACTURER"?"MANUFACTURER":appType==="FPO_SHG"?"FPO":"PRODUCER"):"SELLER";
    if(type==="franchise")organisationType="FRANCHISE_OPERATOR";
    if(type==="delivery")values.partner_type="DELIVERY";
    const payload={
      schema_version:"gramsetu-registration/1.0",
      application_type:type.toUpperCase(),
      client_state:"DRAFT_PREVIEW_ONLY",
      organisation:{organisation_type:organisationType,legal_name:values.legal_name,public_name:values.public_name},
      applicant:{applicant_type:appType,contact_name:values.contact_name,contact_role:values.contact_role,contact_email:values.contact_email,contact_phone:values.contact_phone,whatsapp_phone:values.whatsapp_phone,preferred_contact:values.preferred_contact,website_url:values.website_url},
      operating_site:{site_name:values.site_name,address_line1:values.address_line1,landmark:values.landmark,village:values.village_or_town,gram_panchayat:values.gram_panchayat,block_or_tehsil:values.block_or_tehsil,district:values.district,state:values.state,pincode:values.pincode},
      profile:values,
      evidence:{available_document_types:values.available_documents||[],upload_status:"NOT_ENABLED_SECURE_PORTAL_REQUIRED"},
      consent:{notice_version:NOTICE_VERSION,privacy_granted:values.privacy_consent===true,accuracy_confirmed:values.accuracy_declaration===true,approval_boundary_acknowledged:values.approval_boundary===true,application_contact_allowed:values.contact_consent===true},
      database_mapping:config.dbMapping,
      submission_note:"No network request was sent. This payload exists in page memory for preview only."
    };
    return payload;
  }
  function pretty(value){
    if(value===null||value===undefined||value==="")return "नहीं दिया";
    if(Array.isArray(value))return value.length?value.join(", "):"नहीं चुना";
    if(typeof value==="boolean")return value?"हाँ":"नहीं";
    return String(value);
  }
  function showPreview(form,type){
    const payload=valuesFrom(form,type),preview=form.querySelector("[data-reg-preview]");
    const names=[...form.querySelectorAll("[data-reg-panel]")].flatMap(panel=>[...panel.querySelectorAll(".gs-reg-field")]).map(box=>{
      const control=box.querySelector("[name]");
      if(!control)return null;
      const labelNode=box.querySelector(".gs-reg-field-label")||box.querySelector(".gs-reg-consent span")||box.querySelector(":scope > label")||box.querySelector("label");
      const label=labelNode?.textContent.replace("*","").trim()||control.name;
      const value=payload.profile[control.name];
      return value===null||value===false||Array.isArray(value)&&!value.length?null:"<div class=\"gs-reg-review-row\"><span>"+esc(label)+"</span><b>"+esc(pretty(value))+"</b></div>";
    }).filter(Boolean);
    preview.hidden=false;
    preview.innerHTML='<div class="gs-reg-review-head"><span>LOCAL PREVIEW · '+esc(type.toUpperCase())+'</span><h3>आपकी जानकारी की समीक्षा</h3><p>नीचे आपके भरे हुए fields का local preview है। अभी कोई आवेदन database में जमा नहीं हुआ है।</p></div><div class="gs-reg-review-list">'+names.join("")+'</div><div class="gs-reg-preview-warning">यह डेटा केवल इसी खुले पेज की memory में है। Backend, login verification और private document storage सक्रिय होने तक इसे वास्तविक आवेदन न समझें।</div><div class="gs-reg-controls gs-reg-preview-controls"><button type="button" class="gs-reg-back" data-reg-edit>जानकारी बदलें</button><button type="button" class="gs-reg-disabled-submit" disabled>सुरक्षित जमा करना · backend जुड़ना बाकी</button></div><details class="gs-reg-payload"><summary>तकनीकी data packet देखें</summary><pre>'+esc(JSON.stringify(payload,null,2))+'</pre></details>';
    preview.scrollIntoView({behavior:"smooth",block:"start"});
  }
  function bind(){
    document.addEventListener("input",event=>{
      const filter=event.target.closest("[data-reg-filter]");
      if(!filter)return;
      const group=filter.closest(".gs-reg-field")?.querySelector("[data-reg-group]");
      if(!group)return;
      const query=filter.value.trim().toLocaleLowerCase("en-IN");
      group.querySelectorAll(".gs-reg-check").forEach(label=>{
        label.hidden=query!==""&&!label.textContent.trim().toLocaleLowerCase("en-IN").includes(query);
      });
    });
    document.addEventListener("click",event=>{
      const next=event.target.closest("[data-reg-next]");
      const back=event.target.closest("[data-reg-back]");
      const edit=event.target.closest("[data-reg-edit]");
      if(next||back||edit){
        const form=event.target.closest(".gs-registration-form");
        if(!form)return;
        const current=Number(form.dataset.activeStep||0);
        if(next){const panel=form.querySelector('[data-reg-panel="'+current+'"]');if(validatePanel(panel))showStep(form,current+1);}
        else if(back)showStep(form,current-1);
        else if(edit){form.querySelector("[data-reg-preview]").hidden=true;showStep(form,0);}
      }
    });
    document.addEventListener("submit",event=>{
      const form=event.target.closest(".gs-registration-form");
      if(!form)return;
      event.preventDefault();
      const type=form.dataset.registrationForm;
      if(validateAll(form))showPreview(form,type);
    });
  }
  function mount(){
    const host=document.querySelector("[data-registration-mount]");
    if(!host||host.dataset.registrationMounted==="true")return;
    const type=host.getAttribute("data-registration-type");
    if(!configs[type])return;
    render(type);
  }
  async function loadDistricts(){
    try{
      const response=await fetch("./catalogue-v0.5.json",{cache:"force-cache"});
      if(!response.ok)throw new Error("district list unavailable");
      const data=await response.json();
      const names=(data.district_directory||[]).map(x=>x.district).filter(Boolean);
      if(names.length===55){districts=names;const host=document.querySelector("[data-registration-mount]");if(host)populateDistricts(host);}
    }catch(error){console.warn("GramSetu registration district data:",error);}
  }
  function start(){
    bind();
    const root=document.getElementById("app-root");
    if(root)new MutationObserver(mount).observe(root,{childList:true});
    mount();
    loadDistricts();
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();
