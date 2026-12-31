import {cityMvpTransportEnabled as fixtureEnabled,callCityMvpRpc as callFixtureRpc} from "./city-mvp-transport.js";
import { fixtureEnabled as localFixtureEnabled } from "./fixture-api.js";
const flag="gs_city_variant_evidence",ns="__city_variant_evidence_fixture__";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ref=/^QA-[A-Za-z0-9_-]{3,75}$/;
const keys={origin_ref:"गाँव/निर्माता स्रोत संदर्भ",specification_ref:"समीक्षित विवरण संदर्भ",compliance_ref:"श्रेणी अनुपालन संदर्भ",media_ref:"उसी उत्पाद के चित्र का संदर्भ",rights_ref:"चित्र उपयोग अधिकार संदर्भ",handling_ref:"स्टॉक एवं संभाल संदर्भ"};
const names={DRAFT:"प्रारूप",SUBMITTED:"साक्ष्य समीक्षा बाकी",APPROVED:"अलग संचालन मंज़ूरी बाकी",PUBLISHED:"केवल परीक्षण लिस्टिंग स्वीकृत",SUSPENDED:"निलंबित",PAUSED:"रुकी",WITHDRAWN:"वापस",MODERATION:"समीक्षा",SOLD_OUT:"स्टॉक समाप्त"};
const validId=x=>typeof x==="string"&&uuid.test(x);
const flags=["can_submit","can_review","can_publish","can_revoke"];
const validRow=r=>validId(r?.listing_id)&&validId(r.sku_id)&&typeof r.variant_name==="string"&&r.variant_name.length<=80&&typeof r.specification_ref==="string"&&Object.hasOwn(names,r.status)&&flags.every(k=>typeof r[k]==="boolean")&&(r.submission_id===null||validId(r.submission_id))&&(r.evidence===null||(Object.keys(keys).every(k=>typeof r.evidence[k]==="string"&&ref.test(r.evidence[k]))&&Object.keys(r.evidence).length===6))&&(r.unit_price===null||Number.isFinite(Number(r.unit_price)));
export function cityVariantEvidenceFixtureEnabled(role,tab){
 if(role==="ops" && tab==="media-review") return localFixtureEnabled(flag);
 return fixtureEnabled(flag)&&((role==="seller"&&tab==="products")||(role==="ops"&&tab==="verification"));}
export function mountCityVariantEvidenceFixture(panel){
 const mediaOnly=panel.dataset.gsCityVariantEvidenceFixture==="media";
 if(mediaOnly ? !localFixtureEnabled(flag) : !fixtureEnabled(flag))return;
 panel.innerHTML=mediaOnly ? `<h3>समीक्षा के लिए चित्र और उपयोग अधिकार</h3>
 <p>यहाँ केवल परीक्षण संदर्भ हैं। चित्र या लाइसेंस की पुष्टि अलग से करनी होगी।</p>
 <p role="status" aria-live="polite"></p><button type="button" class="gs-action" data-evidence-refresh>संदर्भ फिर देखें</button>
 <div data-evidence-rows></div>` : `<h3>उत्पाद साक्ष्य, मूल्य और अलग मंज़ूरी</h3><p>केवल काल्पनिक गैर-खाद्य परीक्षण। QA संदर्भ वास्तविक लाइसेंस, फोटो या व्यावसायिक मंज़ूरी नहीं हैं।</p><p role="status" aria-live="polite"></p>
 <button type="button" class="gs-action" data-evidence-refresh>परीक्षण साक्ष्य कतार देखें</button><div data-evidence-rows></div>`;
 const status=panel.querySelector("[role=status]"),host=panel.querySelector("[data-evidence-rows]");
 const rpc=(name,args={})=>callFixtureRpc(flag,ns,name,args);
 const control=new AbortController();let generation=0,actor=null,busy=false;
 const requests=new Map();
 function reset(message){generation++;actor=null;busy=false;panel.inert=false;host.replaceChildren();requests.clear();status.textContent=message||"परीक्षण खाता जाँच रहे हैं…";}
 function current(g,id){return panel.isConnected&&generation===g&&actor===id;}
 function operation(form,row,action,label,buttonLabel){
  const cn=document.createElement("input");cn.type="checkbox";cn.required=true;
  const txt=document.createElement("label");txt.append(cn," "+label);
  const button=document.createElement("button");button.className="gs-action";button.textContent=buttonLabel;button.type="submit";
  form.append(txt,button);
  form.addEventListener("input",()=>{if(!busy)requests.delete(row.listing_id+":"+action);});
  form.addEventListener("submit",e=>{
   e.preventDefault();if(busy||!actor||!form.reportValidity())return;
   let args={p_listing_id:row.listing_id,p_confirmed:true};
   const fn={SUBMIT:"submit_city_p0_test_variant_evidence",REVIEW:"review_city_p0_test_variant_evidence",PUBLISH:"publish_city_p0_test_variant",REVOKE:"revoke_city_p0_test_variant_evidence"};
   if(action==="SUBMIT"){
    const evidence={};for(const k of Object.keys(keys))evidence[k]=form.elements[k].value.trim();
    const price=Number(form.elements.price.value);
    if(Object.values(evidence).some(x=>!ref.test(x))||new Set(Object.values(evidence)).size!==6||evidence.specification_ref!==row.specification_ref||!Number.isFinite(price)||price<=0||price>9999999.99||Math.abs(price*100-Math.round(price*100))>0.000001){status.textContent="छह अलग QA संदर्भ, समीक्षित विवरण और सही पैक मूल्य भरें।";return;}
    args={...args,p_evidence:evidence,p_unit_price:price};
   }else if(action!=="REVOKE"){
    if(!validId(row.submission_id))return;
    args={...args,p_submission_id:row.submission_id};
   }
   const fingerprint=JSON.stringify(args),key=row.listing_id+":"+action;
   let request=requests.get(key);if(!request||request.fingerprint!==fingerprint){request={fingerprint,id:crypto.randomUUID()};requests.set(key,request);}
   const g=generation,id=actor;busy=true;panel.inert=true;
   void (async()=>{
    try{
      if((await rpc("session"))?.user_id!==id){reset("खाता बदल गया। फिर जाँचें।");return;}
      if(!current(g,id))return;
      const receipt=await rpc(fn[action],{...args,p_request_id:request.id});
      if(!current(g,id))return;
      if(receipt?.synthetic_only!==true)throw Error("invalid receipt");
      if((await rpc("session"))?.user_id!==id){reset("खाता बदल गया। फिर जाँचें।");return;}
      if(current(g,id))await load();
    }catch{if(current(g,id))status.textContent="सर्वर पुष्टि बाकी है। वही कार्रवाई फिर मिलाएँ।";}
    finally{if(current(g,id)){busy=false;panel.inert=false;}}
   })();
  });
 }
 function renderMedia(rows){
  const pending=rows.filter(row=>row.can_review && row.status==="SUBMITTED" && validId(row.submission_id) && row.evidence);
  host.replaceChildren();
  for(const row of pending){
   const card=document.createElement("section");
   const title=document.createElement("h4");title.textContent=row.variant_name;card.append(title);
   const fields=document.createElement("dl");
   for(const key of ["media_ref","rights_ref"]){
    const label=document.createElement("dt"),value=document.createElement("dd");
    label.textContent=keys[key];value.textContent=row.evidence[key];fields.append(label,value);
   }
   card.append(fields);host.append(card);
  }
  status.textContent=pending.length?"चित्र और अधिकार के संदर्भ जाँच के लिए लंबित हैं।":"इस खाते के लिए कोई लंबित चित्र समीक्षा नहीं मिली।";
 }
 function render(rows){
  host.replaceChildren();
  for(const row of rows){
   const card=document.createElement("section");card.className="gs-card";
   const h=document.createElement("h4");h.textContent=row.variant_name+" · "+names[row.status];card.append(h);
   const id=document.createElement("p");id.textContent="लिस्टिंग कोड: "+row.listing_id;card.append(id);
   if(row.evidence){
    const list=document.createElement("dl");
    for(const k of Object.keys(keys)){const dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=keys[k];dd.textContent=row.evidence[k];list.append(dt,dd);}
    card.append(list);
    const p=document.createElement("p");p.textContent="पैक का परीक्षण मूल्य ₹"+Number(row.unit_price).toFixed(2);card.append(p);
   }
   if(row.can_submit){
    const form=document.createElement("form");
    for(const k of Object.keys(keys)){
     const label=document.createElement("label"),input=document.createElement("input");
     label.textContent=keys[k]+" (QA-...)";input.name=k;input.required=true;input.maxLength=78;
     if(k==="specification_ref"){input.value=row.specification_ref;input.readOnly=true;}
     label.append(input);form.append(label);
    }
    const label=document.createElement("label"),price=document.createElement("input");
    label.textContent="पैक का कुल परीक्षण मूल्य ₹";price.name="price";price.type="number";price.min="0.01";price.max="9999999.99";price.step="0.01";price.required=true;label.append(price);form.append(label);
    operation(form,row,"SUBMIT","मैंने छह काल्पनिक QA साक्ष्य और पैक का मूल्य जाँचा।","परीक्षण साक्ष्य जमा करें");card.append(form);
   }
   if(row.can_review){const form=document.createElement("form");operation(form,row,"REVIEW","मैं अलग Reviewer हूँ; सभी QA साक्ष्य और मूल्य मिलाए हैं।","परीक्षण साक्ष्य मंज़ूर करें");card.append(form);}
   if(row.can_publish){const form=document.createElement("form");operation(form,row,"PUBLISH","अलग Reviewer की जाँच और विक्रेता का मूल्य मिलाया; यह वास्तविक बिक्री नहीं।","परीक्षण लिस्टिंग मंज़ूर करें");card.append(form);}
   if(row.can_revoke){const form=document.createElement("form");operation(form,row,"REVOKE","इन परीक्षण साक्ष्यों की मंज़ूरी वापस लें।","परीक्षण लिस्टिंग रोकें");card.append(form);}
   host.append(card);
  }
 }
 async function load(){
  reset();const g=generation;
  try{
   const session=await rpc("session");if(!panel.isConnected||g!==generation)return;
   if(!validId(session?.user_id))throw Error("denied");
   actor=session.user_id;
   const rows=await rpc("list_city_p0_test_variant_evidence_queue",{p_limit:20});
   if(!current(g,session.user_id))return;
   if((await rpc("session"))?.user_id!==session.user_id){if(current(g,session.user_id))reset("खाता बदल गया। फिर जाँचें।");return;}
   if(!current(g,session.user_id))return;
   if(!Array.isArray(rows)||rows.length>20||!rows.every(validRow))throw Error("invalid queue");
   if(mediaOnly){renderMedia(rows);return;}
   render(rows);status.textContent=rows.length?"भूमिका के अनुसार परीक्षण कतार खुली।":"इस खाते की कोई पात्र परीक्षण लिस्टिंग नहीं।";
  }catch{if(g===generation)reset("अधिकृत परीक्षण कतार नहीं खुली।");}
 }
 panel.querySelector("[data-evidence-refresh]").addEventListener("click",()=>{if(!busy)void load();});
 window.addEventListener("gramsetu:staging-session-changed",()=>{reset("खाता बदल गया।");void load();},{signal:control.signal});
 const timer=setInterval(()=>{if(!panel.isConnected){control.abort();clearInterval(timer);}},500);
 void load();
}
