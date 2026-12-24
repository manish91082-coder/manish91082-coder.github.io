// Default-off assigned commercial staff workqueue. No uploaded documents,
// raw private proof/hash or platform role grant in the browser.
const ID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const routes=new Set(["/workspace/verifier/enrollment","/workspace/operations/enrollment"]);
const names={SELLER:"विक्रेता",PRODUCER:"उत्पादक",FRANCHISE:"फ़्रेंचाइज़",DISTRIBUTOR:"वितरक",DELIVERY:"डिलीवरी पार्टनर"};
let adapter;
export function configureCityCommercialEnrollmentReview({enabled=false,getSession,callRpc,deliveryReview=false,onlyDelivery=false}={}){adapter=enabled===true&&typeof getSession==="function"&&typeof callRpc==="function"?{getSession,callRpc,deliveryReview,onlyDelivery}:null;}
export const cityCommercialEnrollmentReviewEnabled=path=>Boolean(adapter&&routes.has(path));
const n=(tag,text)=>{let e=document.createElement(tag);e.textContent=String(text??"");return e;};
export async function mountCityCommercialEnrollmentReview(path,target){
 if(!cityCommercialEnrollmentReviewEnabled(path)||!target||target.querySelector("[data-city-enrollment-review]"))return;
 const a=adapter,section=n("section","");section.dataset.cityEnrollmentReview="true";section.className="gs-card";
 const title=n("h2",path.includes("/verifier/")?"आवंटित स्वतंत्र पंजीकरण जाँच":"आवंटित संचालन पंजीकरण");const status=n("p","");status.setAttribute("role","status");const refresh=n("button","स्थिति फिर जाँचें");refresh.type="button";const body=n("div","");section.append(title,n("p","सिर्फ़ अलग अधिकृत निजी समीक्षा में पहले जाँचे गए प्रमाण। यह स्क्रीन पहचान/दस्तावेज़ खुद सत्यापित नहीं करती। क्षमता की मंज़ूरी बिक्री, स्टॉक या भुगतान की मंज़ूरी नहीं है।"),status,refresh,body);target.append(section);
 let epoch=0,user=null,disposed=false,busy=false,pending=new Map();
 const live=v=>!disposed&&section.isConnected&&adapter===a&&epoch===v;
 const identity=async()=>{const id=(await a.getSession())?.user?.id;return ID.test(id||"")?id:null;};
 const list=()=>a.callRpc("list_my_city_commercial_enrollment_review_work",{p_limit:50});
 const valid=rows=>Array.isArray(rows)&&rows.every(r=>ID.test(r?.assignment_id||"")&&ID.test(r.enrollment_id||"")&&Object.hasOwn(names,r.role));
 async function load(){
  const v=++epoch;body.replaceChildren();status.textContent="आवंटित स्थिति जाँच रहे हैं…";
  try{const next=await identity();if(!live(v))return;if(next!==user){pending.clear();user=next;}if(!user){status.textContent="अपना अधिकृत कर्मचारी खाता खोलें।";return;}
   const rows=await list();if(!live(v)||await identity()!==user||!live(v))return;if(!valid(rows))throw Error("scope");
   const reviewerRoute=path.includes("/verifier/");
   for(const r of rows.filter(r=>(r.role==="DELIVERY"?a.deliveryReview:!a.onlyDelivery)&&(reviewerRoute?r.is_reviewer===true:r.is_operations===true))){
    const card=n("article","");card.className="gs-card";card.append(n("h3",names[r.role]+" · "+r.organisation_display_name),n("p",String(r.district||"")+" · "+String(r.pincode||"")),n("p","आवेदन: "+r.application_status),n("p",r.role==="DELIVERY"?(r.pending_bound?"प्रारंभिक संस्था लंबित; डिलीवरी की स्वतंत्र अंतिम मंज़ूरी इस स्क्रीन पर अभी बंद है।":r.attested?"स्वतंत्र पुष्टि दर्ज, अलग संचालन मंज़ूरी बाकी।":"अलग निजी समीक्षा का प्रमाण आवंटित।"):r.capability_current?"वर्तमान क्षमता सत्यापित — बिक्री नहीं।":r.activation_recorded?"पहले की क्षमता अभी चालू नहीं।":r.pending_bound?"प्रारंभिक संस्था लंबित; स्थल/पहचान की अलग जाँच।":r.attested?"स्वतंत्र पुष्टि दर्ज, अलग संचालन मंज़ूरी बाकी।":"अलग निजी समीक्षा का प्रमाण आवंटित।"));
    if(r.pending_bound&&!r.activation_recorded)card.append(n("p","पहचान: "+(r.identity_ready?"जाँची":"लंबित")+" · स्थल: "+(r.site_ready?"जाँचा":"लंबित")));
    body.append(card);
    const actions=[["ATTEST","can_attest","मैंने अलग अधिकृत निजी समीक्षा के वास्तविक प्रमाण को जाँचा है।","स्वतंत्र पुष्टि दर्ज करें","attested"],["BIND_PENDING","can_bind","स्वतंत्र पुष्टि जाँचकर प्रारंभिक संस्था बनाने की मंज़ूरी।","लंबित संस्था दर्ज करें","pending_bound"],["ACTIVATE","can_activate","चालू पहचान और स्थल प्रमाण जाँचे; केवल वास्तविक भूमिका क्षमता की मंज़ूरी।","भूमिका क्षमता सत्यापित करें","capability_current"]];
    for(const [action,flag,confirmation,label,readback] of actions){
     if(r[flag]!==true||reviewerRoute!==(action==="ATTEST")||r.role==="DELIVERY"&&action==="ACTIVATE")continue;
     const form=n("form",""),l=n("label",confirmation),check=document.createElement("input");check.type="checkbox";check.required=true;l.prepend(check);const b=n("button",label);b.type="submit";form.append(l,b);card.append(form);
     form.onsubmit=async ev=>{ev.preventDefault();if(!check.checked||busy||!live(v))return;if(!navigator.onLine){status.textContent="ऑफ़लाइन: काम जमा नहीं हुआ।";return;}
      busy=true;b.disabled=true;const key=r.assignment_id+":"+action;
      try{if(await identity()!==user||!live(v))return;const prior=await list();if(!valid(prior)||await identity()!==user||!live(v))return;const current=prior.find(x=>x.assignment_id===r.assignment_id&&x.enrollment_id===r.enrollment_id&&x.role===r.role&&(reviewerRoute?x.is_reviewer===true:x.is_operations===true));
       if(current?.[readback]===true){pending.delete(key);await load();return;}if(current?.[flag]!==true)throw Error("scope");
       const request=pending.get(key)||crypto.randomUUID();pending.set(key,request);
       const result=await a.callRpc("act_my_city_commercial_enrollment_review",{p_assignment:r.assignment_id,p_request_id:request,p_action:action,p_confirmed:true});
       if(!live(v)||await identity()!==user||!live(v)||result?.assignment_id!==r.assignment_id||result.enrollment_id!==r.enrollment_id||result.action!==action||result.sale_ready!==false)throw Error("result");
       const after=await list();if(!valid(after)||await identity()!==user||!live(v)||!after.some(x=>x.assignment_id===r.assignment_id&&x[readback]===true))throw Error("readback");
       pending.delete(key);await load();
      }catch{if(live(v))status.textContent="काम की पुष्टि नहीं मिली। स्थिति जाँचें; उसी काम की फिर पुष्टि करें। स्वतः दोबारा नहीं भेजा जाएगा।";}
      finally{busy=false;b.disabled=false;}
     };
    }
   }
   if(live(v))status.textContent=body.children.length?"केवल आवंटित अधिकृत रिकॉर्ड।":"इस कर्मचारी को कोई वर्तमान अधिकृत आवेदन आवंटित नहीं है।";
  }catch{if(live(v))status.textContent="आवंटित समीक्षा उपलब्ध नहीं।";}
 }
 refresh.onclick=()=>{if(!busy)void load();};const changed=()=>{pending.clear();body.replaceChildren();user=null;void load();};window.addEventListener("gramsetu:staging-session-changed",changed);await load();
 return{dispose(){disposed=true;epoch++;pending.clear();window.removeEventListener("gramsetu:staging-session-changed",changed);section.remove();}};
}
