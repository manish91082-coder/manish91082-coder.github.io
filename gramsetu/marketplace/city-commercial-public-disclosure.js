// Plain accessible approved public business disclosure; no private KYC fields.
const ID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const entityFields={legal_name:"कानूनी नाम",headquarters:"मुख्य व्यावसायिक पता",branches:"शाखाएँ",website:"वेबसाइट",customer_care_email:"ग्राहक सहायता ईमेल",customer_care_landline:"सहायता लैंडलाइन",customer_care_mobile:"सहायता मोबाइल",grievance_name:"शिकायत अधिकारी",grievance_designation:"पद",grievance_email:"शिकायत ईमेल",grievance_landline:"शिकायत लैंडलाइन",grievance_mobile:"शिकायत मोबाइल",ranking_explanation:"उत्पाद क्रम की जानकारी"};
const offerFields={seller_legal_name:"वास्तविक विक्रेता का कानूनी नाम",seller_geographic_address:"व्यावसायिक पता",seller_branches:"शाखाएँ",seller_website:"वेबसाइट",seller_email:"विक्रेता ईमेल",seller_customer_care:"ग्राहक सहायता",seller_grievance_name:"विक्रेता शिकायत अधिकारी",seller_grievance_designation:"पद",seller_grievance_contact:"शिकायत संपर्क",public_business_registration_review:"व्यवसाय पंजीकरण जानकारी",country_of_origin:"मूल देश",return_refund_exchange:"वापसी / रिफंड / बदलाव",warranty_guarantee:"वारंटी / गारंटी",delivery_shipment:"डिलीवरी / उठाव",return_shipping_cost:"वापसी पहुँचाने का खर्च",payment_methods_security_fees:"भुगतान, सुरक्षा और शुल्क",cancellation_chargeback:"रद्दीकरण / चार्जबैक",payment_provider_contact:"भुगतान सेवा संपर्क",best_before_or_use_before:"उपयोग की समय सीमा",other_mandatory_notices:"अन्य आवश्यक सूचना"};
let adapter;
export function configureCityCommercialPublicDisclosure({enabled=false,getSession,callRpc}={}){
 adapter=enabled===true&&typeof getSession==="function"&&typeof callRpc==="function"?{getSession,callRpc}:null;
}
const n=(tag,s)=>{const el=document.createElement(tag);el.textContent=String(s??"");return el;};
function fields(data,map){if(!data||Object.keys(map).some(k=>typeof data[k]!=="string"||!data[k].trim()))throw Error("DISCLOSURE_UNAVAILABLE");const dl=document.createElement("dl");for(const [k,label] of Object.entries(map))dl.append(n("dt",label),n("dd",data[k]));return dl;}
export async function mountCityCommercialPublicEntity(target){
 if(!adapter||!target||target.querySelector("[data-city-public-entity]"))return false;
 const a=adapter,section=n("section","");section.dataset.cityPublicEntity="true";section.className="gs-card";section.append(n("h2","व्यवसाय और शिकायत संपर्क"));const status=n("p","जानकारी जाँच रहे हैं…");status.setAttribute("role","status");section.append(status);target.append(section);
 try{const d=await a.callRpc("read_city_commercial_public_entity",{});if(!section.isConnected||a!==adapter)return false;section.append(fields(d,entityFields));status.remove();return true;}catch{status.textContent="स्वीकृत सार्वजनिक व्यावसायिक जानकारी उपलब्ध नहीं।";return false;}
}
// Buyer integration: only allow real new sale after this resolves true AND
// existing exact authoritative quote/offer checks pass. No synthetic fallback.
export async function mountCityCommercialPublicOfferDisclosure(offer,target){
 if(!adapter||!target||!ID.test(offer?.offer_scope_id||offer?.id||""))return false;
 const a=adapter,id=offer.offer_scope_id||offer.id,section=n("section","");section.dataset.cityPublicOffer="true";section.className="gs-card";section.append(n("h3","खरीद से पहले विक्रेता और शर्तें"));const status=n("p","जानकारी जाँच रहे हैं…");status.setAttribute("role","status");section.append(status);target.append(section);
 try{
  const d=await a.callRpc("read_city_commercial_public_offer_disclosure",{p_scope:id});
  if(!section.isConnected||a!==adapter||d?.offer_scope_id!==id||Number(d.revision)!==Number(offer.revision)||d.currency!=="INR"||!["INDEPENDENT_SELLER_ONLINE","FRANCHISE_RETAIL_OWNED"].includes(d.sale_model)||typeof d.seller_registered!=="boolean"||![d.unit_price_minor,d.tax_per_unit_minor,d.pickup_fee_minor].every(x=>Number.isSafeInteger(Number(x))&&Number(x)>=0)||Number(d.unit_price_minor)!==Number(offer.unit_price_minor)||Number(d.tax_per_unit_minor)!==Number(offer.tax_per_unit_minor)||Number(d.pickup_fee_minor)!==Number(offer.pickup_fee_minor))throw Error("MISMATCH");
  const rupees=x=>"₹"+(Number(x)/100).toFixed(2);
  section.append(n("p",d.product_name+" · "+d.pack_quantity+" "+d.pack_unit),n("p","पैक "+rupees(d.unit_price_minor)+" · प्रति पैक कर "+rupees(d.tax_per_unit_minor)+" · उठाव "+rupees(d.pickup_fee_minor)+" · एक पैक कुल "+rupees(Number(d.unit_price_minor)+Number(d.tax_per_unit_minor)+Number(d.pickup_fee_minor))),n("p",d.seller_registered?"पंजीकृत व्यवसाय":"अपंजीकृत व्यवसाय"),fields(d,offerFields));
  for(const [key,label] of [["gstin","व्यवसाय GSTIN"],["msme_registration","MSME पंजीकरण"]])if(typeof d[key]==="string"&&d[key])section.append(n("p",label+": "+d[key]));
  status.remove();return true;
 }catch{status.textContent="स्वीकृत वर्तमान विक्रेता/शर्त जानकारी नहीं मिली। अभी खरीद उपलब्ध नहीं।";return false;}
}
export async function mountCityCommercialComplaintCopy(path,target){
 if(!adapter||!target||!["/help","/workspace/customer/help","/workspace/customer/support","/workspace/operations/support","/workspace/support","/workspace/support/cases","/workspace/support/tickets"].includes(path)||target.querySelector("[data-city-complaint-copy]"))return;
 const a=adapter,section=n("section","");section.dataset.cityComplaintCopy="true";section.className="gs-card";section.append(n("h2","शिकायत की दर्ज प्रति और अधिकारी की पुष्टि"));const status=n("p","स्थिति जाँच रहे हैं…");status.setAttribute("role","status");const refresh=n("button","स्थिति फिर जाँचें"),body=n("div","");refresh.type="button";section.append(status,refresh,body);target.append(section);
 let epoch=0,user;
 const identity=async()=>{let id=(await a.getSession())?.user?.id;return ID.test(id||"")?id:null;};
 const live=v=>section.isConnected&&epoch===v&&a===adapter;
 async function load(){
  const v=++epoch;body.replaceChildren();status.textContent="स्थिति जाँच रहे हैं…";
  try{user=await identity();if(!live(v))return;if(!user){status.textContent="अपना खाता खोलें।";return;}const rows=await a.callRpc("list_my_city_commercial_support",{p_limit:50});if(!Array.isArray(rows)||await identity()!==user||!live(v))return;
   for(const row of rows){if(!ID.test(row?.ticket_id||""))continue;
    if(row.is_owner===true){
     const card=n("article","");card.append(n("h3","शिकायत "+row.ticket_id));body.append(card);
     const d=await a.callRpc("read_my_city_commercial_complaint_copy",{p_ticket_id:row.ticket_id});if(!live(v)||await identity()!==user||!live(v))return;
     if(d?.ticket_id!==row.ticket_id||d.receipt_kind!=="SYSTEM_RECORDED_COMPLAINT"||typeof d.complaint!=="string")continue;
     const date=x=>Number.isFinite(Date.parse(x))?new Date(x).toLocaleString("hi-IN",{timeZone:"Asia/Kolkata"}):"उपलब्ध नहीं";
     card.append(n("p","सिस्टम में दर्ज: "+date(d.recorded_at)),n("p","दर्ज शिकायत: "+d.complaint),n("p","स्थिति: "+d.status),n("p","अधिकारी पुष्टि की समय सीमा: "+date(d.acknowledge_due_at)),n("p","समाधान की समय सीमा: "+date(d.resolution_due_at)),n("p",d.officer_acknowledged_at?"अधिकारी की पुष्टि: "+date(d.officer_acknowledged_at):"अधिकारी की पुष्टि अभी दर्ज नहीं है।"));
     const copy=n("button","दर्ज शिकायत की निजी प्रति डाउनलोड करें");copy.type="button";card.append(copy);
     copy.onclick=async()=>{if(!live(v)||await identity()!==user||!live(v))return;try{const fresh=await a.callRpc("read_my_city_commercial_complaint_copy",{p_ticket_id:row.ticket_id});if(!live(v)||await identity()!==user||!live(v)||fresh?.ticket_id!==row.ticket_id||fresh.receipt_kind!=="SYSTEM_RECORDED_COMPLAINT")return;const output=[ "GramSetu — निजी दर्ज शिकायत",fresh.ticket_id,"दर्ज: "+date(fresh.recorded_at),fresh.complaint,"स्थिति: "+fresh.status,"अधिकारी पुष्टि: "+(fresh.officer_acknowledged_at?date(fresh.officer_acknowledged_at):"लंबित"),"पुष्टि समय सीमा: "+date(fresh.acknowledge_due_at),"समाधान समय सीमा: "+date(fresh.resolution_due_at)].join("\n");const url=URL.createObjectURL(new Blob([output],{type:"text/plain;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download="gramsetu-complaint.txt";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{status.textContent="निजी प्रति उपलब्ध नहीं।";}};
    }else if(row.is_assigned_support===true){
     const card=n("article","");card.append(n("h3","आवंटित शिकायत "+row.ticket_id));const label=n("label","मैं अधिकृत नियुक्त शिकायत अधिकारी हूँ और प्राप्ति की पुष्टि दर्ज करता/करती हूँ।"),check=document.createElement("input");check.type="checkbox";label.prepend(check);const btn=n("button","अधिकारी पुष्टि दर्ज करें");btn.type="button";const requestId=crypto.randomUUID();card.append(label,btn);body.append(card);
     btn.onclick=async()=>{if(!check.checked||!live(v)||await identity()!==user||!live(v))return;btn.disabled=true;try{const r=await a.callRpc("acknowledge_city_commercial_grievance",{p_ticket_id:row.ticket_id,p_request_id:requestId,p_confirmed:true});if(r!==row.ticket_id||await identity()!==user||!live(v))throw Error("unverified");btn.remove();label.remove();card.append(n("p","अधिकारी पुष्टि दर्ज।"));}catch{if(live(v))status.textContent="अधिकारी प्राधिकरण या पुष्टि उपलब्ध नहीं; स्वतः पुनः प्रयास नहीं।";}finally{btn.disabled=false;}};
    }
   }if(live(v))status.textContent="सिर्फ़ अपने अधिकृत रिकॉर्ड।";
  }catch{if(live(v))status.textContent="शिकायत रिकॉर्ड उपलब्ध नहीं।";}
 }
 refresh.onclick=load;const sessionChanged=()=>{if(!section.isConnected)return;body.replaceChildren();user=null;void load();};window.addEventListener("gramsetu:staging-session-changed",sessionChanged);await load();return {dispose(){++epoch;body.replaceChildren();window.removeEventListener("gramsetu:staging-session-changed",sessionChanged);section.remove();}};
}

const unknownFoodLabel="इस पैक की सामग्री और एलर्जी की जानकारी यहाँ सत्यापित नहीं है। खरीदने से पहले इसी पैक का जाँचा हुआ लेबल देखें।";
export function hasReviewedFoodLabelRoute(config,category){
 return config?.mode==="test"&&typeof config.readFoodLabel==="function"&&
  (category==="VILLAGE_FOOD"||category==="MP_FOOD_SPECIALTY");
}
function reviewedFoodNotice(present,mayContact){
 const validText=text=>text===null||typeof text==="string"&&text.trim().length>0&&text.length<=500&&!/[\u0000-\u001f\u007f]/.test(text);
 return validText(present)&&validText(mayContact)&&(present||mayContact)?{present,mayContact}:null;
}
export function hasQuoteFoodLabel(quote){
 return Object.hasOwn(quote,"food_label_present_hi")||Object.hasOwn(quote,"food_label_may_contact_hi");
}
export function reviewedFoodLabelFromQuote(quote){
 return reviewedFoodNotice(quote.food_label_present_hi,quote.food_label_may_contact_hi);
}
export async function readReviewedFoodLabel(read,scope,revision){
 if(typeof read!=="function"||!ID.test(scope)||!Number.isSafeInteger(revision)||revision<1)return null;
 try{
  const value=await read(scope,revision);
  if(value?.status!=="REVIEWED_NOTICE"||Object.keys(value).length!==3)return null;
  return reviewedFoodNotice(value.present_hi,value.may_contact_hi);
 }catch{return null;}
}
export function sameReviewedFoodLabel(a,b){
 return !!a&&!!b&&a.present===b.present&&a.mayContact===b.mayContact;
}
export function appendCityFoodLabelNotice(target,category,label=null,readLabel=null){
 if(!label&&category!=="VILLAGE_FOOD"&&category!=="MP_FOOD_SPECIALTY")return;
 const notice=n("div","");
 const text=n("p","");
 const update=value=>{
  const parts=[];
  if(value?.present)parts.push("मौजूद है: "+value.present);
  if(value?.mayContact)parts.push("संपर्क में आ सकता है: "+value.mayContact);
  notice.dataset.cityFoodLabelStatus=parts.length?"reviewed":"unknown";
  text.textContent=parts.length?parts.join("। ")+"।":unknownFoodLabel;
 };
 update(label);
 notice.append(text);
 if(typeof readLabel==="function"){
  text.setAttribute("aria-live","polite");
  const load=n("button","पैक की जाँची जानकारी देखें");
  load.type="button";
  load.className="gs-action";
  load.addEventListener("click",async()=>{
   load.disabled=true;
   const value=await readLabel();
   if(!load.isConnected)return;
   update(value);
   load.disabled=false;
  });
  notice.append(load);
 }
 const listen=n("button","एलर्जी की जानकारी सुनें");
 listen.type="button";
 listen.className="gs-action";
 const status=n("p","");
 status.setAttribute("role","status");
 listen.addEventListener("click",async()=>{
  status.textContent="";
  const failed="एलर्जी की जानकारी सुनाई नहीं जा सकी। संदेश ऊपर लिखा है।";
  try{
   const {readWithLocalHindiVoice}=await import("./local-hindi-speech.js");
   if(!listen.isConnected)return;
   const started=readWithLocalHindiVoice(text.textContent,event=>{
    if(listen.isConnected&&event?.type==="error"&&!["canceled","interrupted"].includes(event.error))status.textContent=failed;
   });
   if(!started)status.textContent="इस डिवाइस पर स्थानीय हिंदी आवाज़ उपलब्ध नहीं है। संदेश ऊपर लिखा है।";
  }catch{
   if(listen.isConnected)status.textContent=failed;
  }
 });
 notice.append(listen,status);
 target.append(notice);
}
