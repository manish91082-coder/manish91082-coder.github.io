// Default-off assigned commercial staff workqueue. No uploaded documents,
// raw private proof/hash or platform role grant in the browser.
const ID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const routes=new Set(["/workspace/verifier/enrollment","/workspace/operations/enrollment"]);
const names={SELLER:"विक्रेता",PRODUCER:"उत्पादक",FRANCHISE:"फ़्रेंचाइज़",DISTRIBUTOR:"वितरक",DELIVERY:"डिलीवरी पार्टनर"};
const intakeLabels = new Map([
  ["SUBMITTED", "आवेदन दर्ज"],
  ["UNDER_REVIEW", "जाँच चल रही है"],
  ["NEEDS_INFORMATION", "अधिक जानकारी चाहिए"],
  ["APPROVED_IN_PRINCIPLE", "प्रारंभिक मंज़ूरी"],
  ["REJECTED", "आवेदन अस्वीकृत"],
  ["WITHDRAWN", "आवेदन वापस लिया गया"]
]);
let adapter;
export function configureCityCommercialEnrollmentReview({enabled=false,getSession,callRpc,deliveryReview=false,deliveryApprove=false,onlyDelivery=false,typedOperational=false}={}){adapter=enabled===true&&typeof getSession==="function"&&typeof callRpc==="function"?{getSession,callRpc,deliveryReview,deliveryApprove,onlyDelivery,typedOperational}:null;}
export const cityCommercialEnrollmentReviewEnabled=path=>Boolean(adapter&&routes.has(path));
const n=(tag,text)=>{let e=document.createElement(tag);e.textContent=String(text??"");return e;};
export const CITY_ENROLLMENT_REVIEW_LIMIT=30;
const deliveryProjection=r=>r?.role==="DELIVERY"&&["admission_recorded","admission_current","transport_ready","can_approve_delivery"].every(k=>typeof r[k]==="boolean")&&r.can_activate===false&&r.home_delivery_active===false&&r.activation_recorded===r.admission_recorded&&r.capability_current===r.admission_current&&(!r.admission_current||r.admission_recorded&&r.transport_ready)&&(!r.can_approve_delivery||r.is_operations===true&&r.is_reviewer!==true&&r.admission_recorded===false&&r.attested===true&&r.pending_bound===true&&r.identity_ready===true&&r.site_ready===true&&r.transport_ready===true);
const activationReady=r=>r?.can_activate===true&&r.identity_ready===true&&r.site_ready===true;
export function canOpenCityPartnerReview(row,{staff,deliveryReview,deliveryApprove}){
 if(!ID.test(row.assignment_id||"")||!ID.test(row.enrollment_id||"")||row.is_operations!==true)return false;
 if(row.role==="DELIVERY")return deliveryReview&&(row.can_bind===true||deliveryApprove&&row.can_approve_delivery===true&&deliveryProjection(row));
 return staff&&(row.role==="FRANCHISE"||row.role==="DISTRIBUTOR")&&(row.can_bind===true||activationReady(row));
}
export async function mountCityCommercialEnrollmentReview(path,target){
 if(!cityCommercialEnrollmentReviewEnabled(path)||!target||target.querySelector("[data-city-enrollment-review]"))return;
 const a=adapter,section=n("section","");section.dataset.cityEnrollmentReview="true";section.className="gs-card";
 const title=n("h2",path.includes("/verifier/")?"आवंटित स्वतंत्र पंजीकरण जाँच":"आवंटित संचालन पंजीकरण");const status=n("p","");status.setAttribute("role","status");status.tabIndex=-1;const refresh=n("button","स्थिति फिर जाँचें");refresh.type="button";const body=n("div","");section.append(title,n("p","सिर्फ़ अलग अधिकृत निजी समीक्षा में पहले जाँचे गए प्रमाण। यह स्क्रीन पहचान/दस्तावेज़ खुद सत्यापित नहीं करती। क्षमता की मंज़ूरी बिक्री, स्टॉक या भुगतान की मंज़ूरी नहीं है।"),status,refresh,body);target.append(section);
 let epoch=0,user=null,disposed=false,busy=false,refreshing=false,pending=new Map();
 const updateRefresh=()=>{if(busy||refreshing)refresh.setAttribute("aria-disabled","true");else refresh.removeAttribute("aria-disabled");};
 const live=v=>!disposed&&section.isConnected&&adapter===a&&epoch===v;
 const identity=async()=>{const id=(await a.getSession())?.user?.id;return ID.test(id||"")?id:null;};
 const listLimit=a.typedOperational===true?CITY_ENROLLMENT_REVIEW_LIMIT:50;
 const list=()=>a.callRpc("list_my_city_commercial_enrollment_review_work",{p_limit:listLimit});
 const valid=rows=>Array.isArray(rows)&&rows.length<=listLimit&&rows.every(r=>ID.test(r?.assignment_id||"")&&ID.test(r.enrollment_id||"")&&Object.hasOwn(names,r.role));
 async function load(focusedSubmit){
  const v=++epoch;refreshing=true;updateRefresh();
  status.textContent="आवंटित स्थिति जाँच रहे हैं…";
  // Keep keyboard context when this update removes the focused submit button.
  if(focusedSubmit&&document.activeElement===focusedSubmit)status.focus();
  body.replaceChildren();
  try{const next=await identity();if(!live(v))return;if(next!==user){pending.clear();user=next;}if(!user){status.textContent="अपना अधिकृत कर्मचारी खाता खोलें।";return;}
   const rows=await list();if(!live(v)||await identity()!==user||!live(v))return;if(!valid(rows))throw Error("scope");
   const reviewerRoute=path.includes("/verifier/");
   for(const r of rows.filter(r=>(r.role==="DELIVERY"?a.deliveryReview:!a.onlyDelivery)&&(reviewerRoute?r.is_reviewer===true:r.is_operations===true))){
    const card=n("article","");card.className="gs-card";card.append(n("h3",names[r.role]+" · "+r.organisation_display_name),n("p",String(r.district||"")+" · "+String(r.pincode||"")),n("p","आवेदन: "+(intakeLabels.get(r.application_status)??"स्थिति की पुष्टि बाकी")),n("p",r.role==="DELIVERY"?(a.deliveryApprove&&deliveryProjection(r)?r.admission_current?"डिलीवरी की स्वतंत्र भूमिका वर्तमान में जाँची गई। होम सेवा बंद।":r.admission_recorded?"पहले दर्ज डिलीवरी भूमिका अब वर्तमान नहीं। नई अधिकृत समीक्षा जरूरी।":r.can_approve_delivery?"स्वतंत्र पहचान, स्थल और परिवहन की जाँच उपलब्ध। अलग मंज़ूरी बाकी।":r.pending_bound?"परिवहन या अन्य स्वतंत्र जाँच की पुष्टि बाकी।":r.attested?"स्वतंत्र पुष्टि दर्ज, अलग संचालन मंज़ूरी बाकी।":"अलग निजी समीक्षा का प्रमाण आवंटित।":r.pending_bound?"प्रारंभिक संस्था लंबित; डिलीवरी की स्वतंत्र अंतिम मंज़ूरी इस स्क्रीन पर अभी बंद है।":r.attested?"स्वतंत्र पुष्टि दर्ज, अलग संचालन मंज़ूरी बाकी।":"अलग निजी समीक्षा का प्रमाण आवंटित।"):r.capability_current?"वर्तमान क्षमता सत्यापित — बिक्री नहीं।":r.activation_recorded?"पहले की क्षमता अभी चालू नहीं।":r.pending_bound?"प्रारंभिक संस्था लंबित; स्थल/पहचान की अलग जाँच।":r.attested?"स्वतंत्र पुष्टि दर्ज, अलग संचालन मंज़ूरी बाकी।":"अलग निजी समीक्षा का प्रमाण आवंटित।"));
    if(r.pending_bound&&!r.activation_recorded)card.append(n("p","पहचान: "+(r.identity_ready?"जाँची":"लंबित")+" · स्थल: "+(r.site_ready?"जाँचा":"लंबित")));
    if(!reviewerRoute&&r.role!=="DELIVERY"&&r.pending_bound&&!r.activation_recorded&&r.identity_ready===true&&r.site_ready===false){
     card.append(n("p","आवेदन की जगह की पुष्टि बाकी है। अधिकृत समीक्षक से जगह और पिनकोड मिलवाएँ, फिर ‘स्थिति फिर जाँचें’ दबाएँ।"));
    }
    body.append(card);
    const actions=[["ATTEST","can_attest","मैंने अलग अधिकृत निजी समीक्षा के वास्तविक प्रमाण को जाँचा है।","स्वतंत्र पुष्टि दर्ज करें","attested"],["BIND_PENDING","can_bind","स्वतंत्र पुष्टि जाँचकर प्रारंभिक संस्था बनाने की मंज़ूरी।","लंबित संस्था दर्ज करें","pending_bound"],["ACTIVATE","can_activate","चालू पहचान और स्थल प्रमाण जाँचे; केवल वास्तविक भूमिका क्षमता की मंज़ूरी।","भूमिका क्षमता सत्यापित करें","capability_current"]];
    if(r.role==="DELIVERY"&&a.deliveryApprove&&deliveryProjection(r))actions.push(["APPROVE_DELIVERY","can_approve_delivery","चालू स्वतंत्र पहचान, स्थल और परिवहन समीक्षा की पुष्टि है। यह वास्तविक मार्ग, होम डिलीवरी, बिक्री या भुगतान की मंज़ूरी नहीं।","डिलीवरी भूमिका की अलग पुष्टि", "admission_recorded"]);
    for(const [action,flag,confirmation,label,readback] of actions){
     if(r[flag]!==true||reviewerRoute!==(action==="ATTEST")||r.role==="DELIVERY"&&action==="ACTIVATE")continue;
     if(action==="ACTIVATE"&&!activationReady(r))continue;
     const form=n("form",""),l=n("label",confirmation),check=document.createElement("input");check.type="checkbox";check.required=true;l.prepend(check);const b=n("button",label);b.type="submit";form.append(l,b);card.append(form);
     form.onsubmit=async ev=>{ev.preventDefault();if(!check.checked||busy||!live(v))return;if(!navigator.onLine){status.textContent="ऑफ़लाइन: काम जमा नहीं हुआ।";return;}
      busy=true;updateRefresh();b.setAttribute("aria-disabled","true");status.textContent="काम की पुष्टि जाँच रहे हैं…";const key=r.assignment_id+":"+action;
      try{if(await identity()!==user||!live(v))return;const prior=await list();if(!valid(prior)||await identity()!==user||!live(v))return;const current=prior.find(x=>x.assignment_id===r.assignment_id&&x.enrollment_id===r.enrollment_id&&x.role===r.role&&(reviewerRoute?x.is_reviewer===true:x.is_operations===true));
       if(action==="APPROVE_DELIVERY"&&!deliveryProjection(current))throw Error("scope");if(current?.[readback]===true){pending.delete(key);await load(b);return;}if(action==="ACTIVATE"&&current&&!activationReady(current)){await load(b);return;}if(current?.[flag]!==true)throw Error("scope");
       const request=pending.get(key)||crypto.randomUUID();pending.set(key,request);
       const dedicated=action==="APPROVE_DELIVERY",result=await a.callRpc(dedicated?"approve_my_city_commercial_delivery_assignment":"act_my_city_commercial_enrollment_review",{p_assignment:r.assignment_id,p_request_id:request,p_confirmed:true,...(dedicated?{}:{p_action:action})});
       if(!live(v)||await identity()!==user||!live(v))return;
       if(dedicated){if(!result||Object.keys(result).length!==4||!["admission_id","partner_profile_id","inventory_location_id"].every(k=>ID.test(result[k]||""))||result.home_delivery_active!==false)throw Error("result");}
       else if(result?.assignment_id!==r.assignment_id||result.enrollment_id!==r.enrollment_id||result.action!==action||result.sale_ready!==false)throw Error("result");
       const after=await list();if(!valid(after)||await identity()!==user||!live(v)||!after.some(x=>x.assignment_id===r.assignment_id&&x.enrollment_id===r.enrollment_id&&x.role===r.role&&(reviewerRoute?x.is_reviewer===true:x.is_operations===true)&&x[readback]===true&&(!dedicated||deliveryProjection(x)&&x.can_approve_delivery===false)))throw Error("readback");
       pending.delete(key);await load(b);
      }catch{if(live(v))status.textContent="काम की पुष्टि नहीं मिली। स्थिति जाँचें; उसी काम की फिर पुष्टि करें। स्वतः दोबारा नहीं भेजा जाएगा।";}
      finally{busy=false;updateRefresh();b.removeAttribute("aria-disabled");}
     };
    }
   }
   if(live(v)){status.textContent=body.children.length?"केवल आवंटित अधिकृत रिकॉर्ड।":"इस कर्मचारी को कोई वर्तमान अधिकृत आवेदन आवंटित नहीं है।";if(a.typedOperational&&rows.length===listLimit)body.append(n("p","सर्वर ने अधिकतम 30 आवंटित रिकॉर्ड लौटाए हैं। इसे पूरी सूची की पुष्टि न मानें।"));}
  }catch{if(live(v))status.textContent="आवंटित समीक्षा उपलब्ध नहीं।";}
  finally{if(live(v)){refreshing=false;updateRefresh();}}
 }
 refresh.onclick=()=>{if(!busy&&!refreshing)void load();};const changed=()=>{pending.clear();body.replaceChildren();user=null;void load();};window.addEventListener("gramsetu:staging-session-changed",changed);await load();
 return{dispose(){disposed=true;epoch++;pending.clear();window.removeEventListener("gramsetu:staging-session-changed",changed);section.remove();}};
}
