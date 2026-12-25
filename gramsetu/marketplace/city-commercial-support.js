// Protected commercial case intake, status and independent assigned support.
// No outbound contact, automatic refund, stored audio or PII persistence.
import {localHindiRecognitionAPI,createLocalHindiRecognition} from "./local-hindi-speech.js";
// Optional photo is only enabled by independently reviewed TEST transport.
const ID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const statuses={OPEN:"खुला",ASSIGNED:"अधिकारी को सौंपा",IN_PROGRESS:"जाँच जारी",WAITING_CUSTOMER:"आपके उत्तर की प्रतीक्षा",RESOLVED:"समाधान दर्ज",CLOSED:"बंद"};
const categories={PRODUCT:"सामान / गुणवत्ता",DELIVERY:"सामान सौंपना",PAYMENT:"भुगतान",RETURN:"वापसी / रिफंड",ACCOUNT:"खाता",OTHER:"अन्य"};
const actions={OPEN:"शिकायत दर्ज",ASSIGN:"अधिकारी तय",START:"जाँच शुरू",WAIT_CUSTOMER:"जानकारी माँगी",RESOLVE:"समाधान दर्ज",CUSTOMER_REPLY:"ग्राहक का उत्तर",REOPEN:"दोबारा खोला",ESCALATE:"स्वतंत्र दोबारा जाँच",CLOSE:"ग्राहक ने बंद किया"};
const allowed=new Set(["list_my_city_commercial_orders","open_my_city_commercial_support","list_my_city_commercial_support","read_my_city_commercial_support_case","list_city_commercial_support_assignees","act_my_city_commercial_support"]);
const paths=new Set(["/help","/workspace/customer/support","/workspace/support","/workspace/support/tickets","/workspace/operations/support"]);
let cfg;
export function configureCityCommercialSupport(options={}){
 cfg=options.enabled===true&&["test","live"].includes(options.mode)&&(options.richAftercareRole!=="OPS_ASSIGN"||options.mode==="test")&&typeof options.getSession==="function"&&typeof options.callRpc==="function"?Object.freeze({...options}):undefined;
}
export const cityCommercialSupportEnabled=path=>Boolean(cfg)&&paths.has(path);
function el(tag,text,attrs={}){const x=document.createElement(tag);if(text!==null)x.textContent=String(text);for(const [k,v] of Object.entries(attrs))x.setAttribute(k,v);return x;}
function btn(text,fn){const b=el("button",text,{type:"button",class:"gs-action"});b.addEventListener("click",fn);return b;}
function date(v){const t=new Date(v);return Number.isFinite(t.valueOf())?new Intl.DateTimeFormat("hi-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(t):"समय उपलब्ध नहीं";}
// Explicit on-device Hindi dictation; never submits, stores or streams audio.
// The caller owns the current route/actor check and the lifecycle stop hook.
export function createComplaintDictation({input,button,status,isCurrent,verifyCurrent,onTranscript}){
 const normal="हिंदी में बोलकर लिखें",fallback="इस डिवाइस पर निजी हिंदी आवाज़ पहचान उपलब्ध नहीं है। लिखकर बताएँ या अपने कीबोर्ड का विकल्प इस्तेमाल करें।";
 let attempt=null,disposed=false;
 const current=a=>!disposed&&attempt===a&&isCurrent();
 const display=(text,pressed=false)=>{button.textContent=pressed?"आवाज़ रोकें":normal;button.setAttribute("aria-pressed",String(pressed));status.textContent=text;};
 function stop(text="",abort=true){const a=attempt;attempt=null;if(a?.recognizer&&abort)try{a.recognizer.abort();}catch{}display(text);}
 async function toggle(){
  if(disposed||!isCurrent())return;if(attempt){stop("आवाज़ पहचान रोक दी गई।");return;}
  const a={recognizer:null,initial:input.value,finishing:false};attempt=a;display("डिवाइस की निजी हिंदी आवाज़ पहचान जाँची जा रही है…",true);
  try{
   if(!await verifyCurrent()||!current(a)){if(current(a))stop();return;}
   const Speech=localHindiRecognitionAPI();if(!Speech){stop(fallback);return;}
   const r=await createLocalHindiRecognition(Speech);
   if(!current(a))return;if(!r){stop(fallback);return;}
   if(!await verifyCurrent()||!current(a)){if(current(a))stop();return;}
   a.recognizer=r;r.continuous=false;r.interimResults=false;
   r.onresult=async event=>{
    if(!current(a)||a.finishing)return;
    const result=Array.from(event.results||[]).slice(event.resultIndex||0).filter(x=>x.isFinal===true).map(x=>typeof x[0]?.transcript==="string"?x[0].transcript:"").join(" ").trim();
    if(!result)return;a.finishing=true;
    try{if(!await verifyCurrent()||!current(a)){if(current(a))stop();return;}
     if(input.value!==a.initial){stop("आपने लिखे हुए विवरण में बदलाव किया है। फिर बोलें या लिखें।");return;}
     const combined=[a.initial.trim(),result].filter(Boolean).join(" ");
     if(combined.length>2000){stop("विवरण 2,000 अक्षरों से बड़ा है। छोटा करके फिर बोलें या लिखें।");return;}
     input.value=combined;onTranscript();stop("बोला हुआ विवरण लिख दिया गया है। पढ़कर या सुनकर जाँचें, फिर भेजने की पुष्टि करें।");
    }catch{if(current(a))stop(fallback);}
   };
   r.onerror=()=>{if(current(a))stop("आवाज़ पहचान नहीं हुई। लिखकर बताएँ या फिर बोलें।",false);};
   r.onend=()=>{if(current(a)&&!a.finishing)stop("आवाज़ पहचान समाप्त हुई। लिखा हुआ विवरण जाँचें।",false);};
   display("सुन रहा है… केवल अपनी शिकायत बोलें।",true);r.start();
  }catch{if(current(a))stop(fallback);}
 }
 button.addEventListener("click",toggle);display("");
 return{stop,dispose(){disposed=true;stop();button.removeEventListener("click",toggle);}};
}
export function mountCityCommercialSupport(path,target){
 if(!cityCommercialSupportEnabled(path)||!target)return{dispose(){}};
 const c=cfg,section=el("section",null,{class:"gs-card","data-city-commercial-support":"true"}),status=el("p","",{role:"status","aria-live":"polite"}),body=el("div",null);
 section.append(el("h2","शिकायत और सहायता"),el("p",c.richAftercareRole&&c.richAftercareWrite!==true?"यह आपके अधिकृत शिकायत रिकॉर्ड की पढ़ने की समीक्षा है। नए अनुरोध या निर्णय अभी बंद हैं।":c.richAftercareRole==="ASSIGNED"?"केवल सर्वर से आवंटित स्वतंत्र शिकायत जाँच। यहाँ भुगतान, रिफंड या संदेश अपने आप नहीं भेजे जाते।":"शिकायत किसी भी समय दर्ज करें। टीम निर्धारित कार्य समय में जाँच करेगी। यहाँ भुगतान, रिफंड या संदेश अपने आप नहीं भेजे जाते।"),status,body);target.replaceChildren(section);
 let disposed=false,epoch=0,user=null,busy=false,pending=null,photoUrl=null,dictation=null;
 const photoAttempts=new Map(),photoLocks=new Map();
 const active=v=>!disposed&&section.isConnected&&v===epoch&&cfg===c;
 function clearVoice(){dictation?.dispose();dictation=null;}
 function clearPhoto(){if(photoUrl){URL.revokeObjectURL(photoUrl);photoUrl=null;}}
 function notice(s){if(!disposed)status.textContent=s;}
 const rpc=(name,args={})=>{if(!allowed.has(name))throw Error("SUPPORT_RPC_DENIED");return c.callRpc(name,args);};
 // Explicit consent covers the exact normalized complaint/decision payload,
 // never a checkbox carried over from an earlier message/order/assignee.
 function bindPayloadConsent(form,check,args){
  let captured=null;
  function clear(){captured=null;check.checked=false;}
  function capture(){captured=check.checked?JSON.stringify(args()):null;}
  check.addEventListener("change",capture);
  form.addEventListener("input",e=>{if(e.target!==check)clear();});
  form.addEventListener("change",e=>{if(e.target!==check)clear();});
  return function confirmed(expected){
   if(!form.isConnected||!check.checked||captured===null||captured!==expected||JSON.stringify(args())!==expected){
    clear();notice("शिकायत या निर्णय का विवरण बदला है। भेजने से पहले फिर पुष्टि करें।");return false;
   }
   return true;
  };
 }

 async function session(){const id=(await c.getSession())?.user?.id;return ID.test(id||"")?id:null;}
 async function same(v,owner){return active(v)&&await session()===owner&&active(v);}
 async function refresh(){
  const v=++epoch;clearVoice();clearPhoto();body.replaceChildren();notice("स्थिति जाँची जा रही है…");
  try{
   const id=await session();if(!active(v))return;if(id!==user){pending=null;photoAttempts.clear();photoLocks.clear();user=id;}
   if(!id){notice("अपने अधिकृत खाते में साइन इन करें।");return;}
   const rows=await rpc("list_my_city_commercial_support",{p_limit:c.richAftercareRole?20:30});
   if(!await same(v,id))return;if(!Array.isArray(rows)||rows.some(r=>!ID.test(r.ticket_id||"")||!Object.hasOwn(statuses,r.ticket_status)||!Object.hasOwn(categories,r.category)||!Number.isInteger(r.revision)))throw Error("SUPPORT_READ_INVALID");
   const current=rows.filter(r=>r.mode===c.mode&&(!c.richAftercareRole||c.richAftercareRole==="OWNER"&&r.is_owner===true||c.richAftercareRole==="ASSIGNED"&&r.is_assigned_support===true||c.richAftercareRole==="OPS_ASSIGN"&&r.can_assign===true));
   const richBlockedPending=Boolean(pending?.submitted&&c.richAftercareRole);if(richBlockedPending)body.append(el("p","पिछले अनुरोध का परिणाम स्पष्ट नहीं। नया अनुरोध स्वतः नहीं भेजा जाएगा। नीचे केवल वर्तमान रिकॉर्ड हैं।"));
   if(pending?.submitted&&!c.richAftercareRole){body.append(el("p","पिछले अनुरोध का परिणाम पहले स्पष्ट करें। दोहरा अनुरोध न भेजें।"),btn("वही अनुरोध फिर भेजें",()=>void send(v,pending.name,pending.args,pending.signature)));notice("सर्वर की मौजूदा सूची पढ़ ली गई है।");
    // Even if request outcome is uncertain, the same exact idempotent request
    // may be explicitly retried after this fresh owner/assigned read.
    return;
   }
   if((path==="/help"||path==="/workspace/customer/support")&&(!c.richAftercareRole||!richBlockedPending&&c.richAftercareWrite===true&&c.richAftercareRole==="OWNER")){
    const orders=await rpc("list_my_city_commercial_orders",{p_limit:50});if(!await same(v,id))return;
    if(!Array.isArray(orders)||orders.some(o=>!ID.test(o.order_id||"")))throw Error("SUPPORT_ORDERS_INVALID");
    const form=el("form",null,{"data-support-intake":"true"});
    form.innerHTML='<h3>नई शिकायत दर्ज करें</h3><label>किस ऑर्डर के बारे में?<select name="order"><option value="">खाता / सामान्य सहायता</option></select></label><label>समस्या का प्रकार<select name="category" required></select></label><label>समस्या अपने शब्दों में लिखें<textarea name="message" required maxlength="2000"></textarea></label><div data-complaint-voice></div><p>केवल डिवाइस की निजी हिंदी आवाज़ पहचान, जहाँ उपलब्ध हो। ऐप आवाज़ को रिकॉर्ड, संग्रहीत या सर्वर पर नहीं भेजता। कीबोर्ड से भी लिख सकते हैं। कार्ड नंबर, OTP, पासवर्ड या बैंक पहचान यहाँ न दें।</p><label>फोटो केवल अपने डिवाइस पर देखें (अभी भेजना उपलब्ध नहीं)<input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label><div data-photo-preview></div><label><input name="confirm" type="checkbox" required>मैं यह शिकायत और लिखा हुआ विवरण भेजने की पुष्टि करता/करती हूँ।</label><button class="gs-action" type="submit">शिकायत भेजें</button>';
    for(const o of orders.filter(o=>o.mode===c.mode))form.elements.order.append(el("option",(o.order_number||(c.richAftercareRole?"अधिकृत ऑर्डर":o.order_id))+" · "+(o.product_name||""),{value:o.order_id}));
    const voiceButton=el("button",null,{type:"button",class:"gs-action","data-complaint-voice-button":"true","aria-pressed":"false"}),voiceStatus=el("p","",{role:"status","aria-live":"polite"});form.querySelector("[data-complaint-voice]").append(voiceButton,voiceStatus);
    const voiceCurrent=()=>active(v)&&form.isConnected&&document.visibilityState!=="hidden"&&!busy;
    dictation=createComplaintDictation({input:form.elements.message,button:voiceButton,status:voiceStatus,isCurrent:voiceCurrent,verifyCurrent:async()=>voiceCurrent()&&await same(v,id)&&voiceCurrent(),onTranscript:()=>{form.elements.confirm.checked=false;}});
    const cat=form.elements.category;
    function options(){cat.replaceChildren();for(const [k,label] of Object.entries(categories))if(form.elements.order.value||["ACCOUNT","OTHER"].includes(k))cat.append(el("option",label,{value:k}));}
    options();form.elements.order.addEventListener("change",options);
    form.elements.photo.addEventListener("change",()=>{clearPhoto();const box=form.querySelector("[data-photo-preview]");box.replaceChildren();const file=form.elements.photo.files?.[0];if(!file)return;
     if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5*1024*1024){box.append(el("p","यह फोटो स्थानीय पूर्वावलोकन के लिए उपलब्ध नहीं है।"));return;}
     photoUrl=URL.createObjectURL(file);const img=el("img",null,{src:photoUrl,alt:"स्थानीय फोटो, अपलोड नहीं हुई",style:"max-width:180px;max-height:180px"});box.append(img,el("p","फोटो सर्वर को नहीं भेजी जाएगी।"));
    });
    const intakeArgs=()=>({p_order_id:form.elements.order.value||null,p_category:cat.value,p_message:form.elements.message.value.trim(),p_confirmed:true});
    const intakeConsent=bindPayloadConsent(form,form.elements.confirm,intakeArgs);
    form.addEventListener("submit",ev=>{ev.preventDefault();dictation?.stop();if(!form.checkValidity()||busy)return;
     if(form.elements.order.value&&!orders.some(o=>o.order_id===form.elements.order.value&&o.mode===c.mode))return;
     const args=intakeArgs(),signature=JSON.stringify(args);if(!intakeConsent(signature))return;
     void send(v,"open_my_city_commercial_support",args,signature,()=>intakeConsent(signature));
    });body.append(form);
   }
   for(const row of current){
    const card=el("article",null,{class:"gs-card","data-commercial-support-ticket":row.ticket_id});
    card.append(el("h3",categories[row.category]+" · "+statuses[row.ticket_status]),el("p",(c.richAftercareRole?"जाँचा शिकायत रिकॉर्ड":"टिकट "+row.ticket_id)+" · "+date(row.created_at)));
    if(c.richAftercareRole!=="OPS_ASSIGN"&&(row.is_owner===true||row.is_assigned_support===true)){
     const detail=await rpc("read_my_city_commercial_support_case",{p_ticket_id:row.ticket_id});
     if(!await same(v,id))return;
     if(!detail||detail.ticket_id!==row.ticket_id||detail.revision!==row.revision||!Array.isArray(detail.history)||detail.history.some(e=>!Object.hasOwn(actions,e.action)||!Object.hasOwn(statuses,e.status)||typeof e.actor_role!=="string"||!Number.isInteger(e.revision)))throw Error("CASE_SCOPE_INVALID");
     const list=el("ol",null);for(const e of detail.history){const item=el("li",null);item.append(el("strong",actions[e.action]+" · "+date(e.created_at)),el("p",e.message||""));list.append(item);}card.append(list);
     // A separate ticket-scoped TEST transport remains default closed. It
     // never changes the existing complaint text or action requirements.
     if(c.mode==="test"&&c.complaintPhoto?.enabled===true&&c.complaintPhoto.recoveryOnly===true&&typeof c.complaintPhoto.request==="function"&&c.richAftercareRole==="OWNER"&&row.is_owner===true){
      const area=el("section",null,{"data-private-complaint-photo-recovery":"true"}),msg=el("p","पिछले निजी फोटो अनुरोध की केवल सर्वर स्थिति देख सकते हैं। कोई फोटो फिर नहीं भेजी जाएगी।",{role:"status"}),details=el("div",null);area.append(el("h4","निजी फोटो अनुरोध की स्थिति (TEST)"),msg,details);card.append(area);let reading=false;
      const exact=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===k.length&&k.every(n=>Object.hasOwn(x,n));
      const check=btn("पिछले फोटो अनुरोध की स्थिति जाँचें",async()=>{if(reading||!await same(v,id))return;reading=true;check.disabled=true;details.replaceChildren();try{const x=await c.complaintPhoto.request(row.ticket_id,"recovery",{});if(!await same(v,id))return;
       if(!exact(x,["ticketId","attempts","absenceIsNotProof","retryAllowed"])||x.ticketId!==row.ticket_id||x.absenceIsNotProof!==true||x.retryAllowed!==false||!Array.isArray(x.attempts)||x.attempts.length>3||x.attempts.some(a=>!exact(a,["intentId","status","expiresAt","receiptId"])||!ID.test(a.intentId||"")||!["PENDING_REVIEW","AWAITING_PRIVATE_UPLOAD","EXPIRED"].includes(a.status)||typeof a.expiresAt!=="string"||!Number.isFinite(Date.parse(a.expiresAt))||(a.status==="PENDING_REVIEW"?!ID.test(a.receiptId||""):a.receiptId!==null))||new Set(x.attempts.map(a=>a.intentId)).size!==x.attempts.length||new Set(x.attempts.filter(a=>a.receiptId).map(a=>a.receiptId)).size!==x.attempts.filter(a=>a.receiptId).length)throw Error("PHOTO_RECOVERY_DENIED");
       if(!x.attempts.length)msg.textContent="अभी कोई अनुरोध नहीं मिला। इससे यह साबित नहीं होता कि पिछला अनुरोध विफल हुआ। दोबारा न भेजें।";
       else{msg.textContent="केवल जाँची हुई सर्वर स्थिति। कोई नया फोटो अनुरोध नहीं भेजा गया।";for(const a of x.attempts)details.append(el("p",({PENDING_REVIEW:"फोटो प्राप्त हुई, समीक्षा बाकी",AWAITING_PRIVATE_UPLOAD:"पिछला अनुरोध अधूरा है। दोबारा न भेजें।",EXPIRED:"पिछला अनुरोध समाप्त है। नई सहमति या भेजने की अनुमति यहाँ नहीं है।"})[a.status]));}
      }catch{if(active(v))msg.textContent="फोटो अनुरोध की स्थिति उपलब्ध नहीं। दोबारा न भेजें।";}finally{reading=false;if(active(v))check.disabled=false;}});area.append(check);
     }else if(c.mode==="test"&&c.complaintPhoto?.enabled===true&&c.complaintPhoto.recoveryOnly!==true&&typeof c.complaintPhoto.request==="function"&&
        (c.richAftercareRole==="OWNER"&&row.is_owner===true||c.richAftercareRole==="ASSIGNED"&&row.is_assigned_support===true)){
      const area=el("section",null,{"data-private-complaint-photo":"true"}),msg=el("p","फोटो पूरी तरह वैकल्पिक है।",{role:"status"}),attachments=el("div",null);area.append(el("h4","शिकायत का निजी फोटो (TEST)"),el("p","साझा फोन या कंप्यूटर पर फोटो डाउनलोड न करें। अनुमति हटने के बाद भी डाउनलोड की गई फाइल आपके डिवाइस पर रह सकती है।"),msg,attachments);card.append(area);
      const request=(op,args,bytes)=>c.complaintPhoto.request(row.ticket_id,op,args,bytes);
      let photoBusy=false;
      const attemptFor=()=>photoAttempts.get(row.ticket_id);
      const unresolved=()=>{msg.textContent="पिछली फोटो का परिणाम स्पष्ट नहीं। वही फोटो चुनकर पुष्टि करें; नया फोटो अनुरोध अभी रोक दिया गया है।";};
      if(attemptFor())unresolved();
      async function listPhotos(){if(!await same(v,id))return;attachments.replaceChildren();try{const result=await request("list",{});if(!await same(v,id))return;if(!Array.isArray(result)||result.length>3||result.some(x=>!ID.test(x.receiptId||"")||x.status!=="PENDING_REVIEW"))throw Error();
       for(const r of result){attachments.append(btn("निजी फोटो डाउनलोड",async()=>{if(photoBusy||!await same(v,id))return;photoBusy=true;try{const b=await request("read",{receiptId:r.receiptId});if(!await same(v,id)||!(b instanceof Blob)||b.size<1||b.size>2*1024*1024)return;const url=URL.createObjectURL(b);try{const a=el("a",null,{href:url,download:"complaint-photo"});a.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}msg.textContent="निजी डाउनलोड तैयार";}catch{if(active(v))msg.textContent="फोटो उपलब्ध नहीं";}finally{photoBusy=false;}}));}if(attemptFor())unresolved();else msg.textContent="निजी फोटो: "+result.length;
      }catch{if(active(v))msg.textContent="निजी फोटो सेवा उपलब्ध नहीं";}}
      area.append(btn("निजी फोटो की स्थिति जाँचें",()=>{if(!photoBusy)void listPhotos();}));
      if(row.is_owner&&row.ticket_status!=="CLOSED"&&c.richAftercareWrite===true){const form=el("form",null),f=el("input",null,{type:"file",accept:"image/jpeg,image/png,image/webp"}),check=el("input",null,{type:"checkbox"}),label=el("label","यह निजी फोटो केवल शिकायत जाँच के लिए भेजने की सहमति"),fileLabel=el("label","फोटो चुनें");fileLabel.append(f);label.prepend(check);form.append(fileLabel,label,el("button","निजी फोटो भेजें",{type:"submit",class:"gs-action"}));area.append(form);
       f.addEventListener("change",()=>{if(!photoBusy){if(attemptFor())unresolved();else msg.textContent="फोटो अभी नहीं भेजी गई";}});
       form.addEventListener("submit",async ev=>{ev.preventDefault();if(photoBusy||photoLocks.has(row.ticket_id))return;const lock={};photoLocks.set(row.ticket_id,lock);photoBusy=true;try{if(!await same(v,id))return;const file=f.files?.[0];if(!file||!check.checked||!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size<1||file.size>2*1024*1024){msg.textContent="मान्य फोटो और सहमति चाहिए";return;}const bytes=await file.arrayBuffer();if(!await same(v,id))return;const sha256=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");if(!await same(v,id))return;
        const key=file.type+":"+file.size+":"+sha256;let attempt=attemptFor();if(attempt&&attempt.key!==key){unresolved();return;}
        if(!attempt){attempt={key,requestId:crypto.randomUUID(),intentId:null};photoAttempts.set(row.ticket_id,attempt);}
        const intent=await request("intent",{requestId:attempt.requestId,mime:file.type,byteCount:file.size,sha256,confirmed:true});if(!await same(v,id)||!ID.test(intent?.intentId||"")||attempt.intentId&&attempt.intentId!==intent.intentId||!['AWAITING_PRIVATE_UPLOAD','PENDING_REVIEW','EXPIRED'].includes(intent.status))throw Error();attempt.intentId=intent.intentId;
        if(intent.status==='EXPIRED'){photoAttempts.delete(row.ticket_id);f.value="";check.checked=false;msg.textContent="पिछला फोटो अनुरोध समाप्त हो गया है। फिर भेजने के लिए फोटो चुनें और पुष्टि करें।";return;}
        if(intent.status==='AWAITING_PRIVATE_UPLOAD'){const receipt=await request("upload",{intentId:intent.intentId},bytes);if(!await same(v,id)||receipt?.intentId!==intent.intentId||!ID.test(receipt.receiptId||"")||receipt.status!=="PENDING_REVIEW")throw Error();}
        // PENDING_REVIEW from exact idempotent intent means it already committed;
        // do not make another upload call or infer success from a ticket count.
        photoAttempts.delete(row.ticket_id);f.value="";check.checked=false;await listPhotos();
       }catch{if(active(v))unresolved();}finally{photoBusy=false;if(photoLocks.get(row.ticket_id)===lock)photoLocks.delete(row.ticket_id);}});
      }
     }
     const transitions=row.is_owner?(
      row.ticket_status==="RESOLVED"?["CLOSE","REOPEN","ESCALATE"]:row.ticket_status==="CLOSED"?["REOPEN"]:
      row.ticket_status==="OPEN"?["CUSTOMER_REPLY"]:["CUSTOMER_REPLY","ESCALATE"]):
      row.ticket_status==="ASSIGNED"?["START"]:row.ticket_status==="IN_PROGRESS"?["WAIT_CUSTOMER","RESOLVE"]:row.ticket_status==="WAITING_CUSTOMER"?["RESOLVE"]:[];
     for(const act of (c.richAftercareRole&&(c.richAftercareWrite!==true||richBlockedPending)?[]:transitions)){
      const f=el("form",null);let note;
      if(["WAIT_CUSTOMER","RESOLVE","CUSTOMER_REPLY","REOPEN","ESCALATE"].includes(act)){const l=el("label",actions[act]+" का विवरण");note=el("textarea",null,{required:"",maxlength:"2000"});l.append(note);f.append(l);}
      const check=el("input",null,{type:"checkbox",required:""}),label=el("label","इस बदलाव की पुष्टि");label.prepend(check);f.append(label,el("button",actions[act],{type:"submit",class:"gs-action"}));
      const actionArgs=()=>({p_ticket_id:row.ticket_id,p_expected_revision:row.revision,p_action:act,p_message:note?.value.trim()||null,p_assignee_id:null,p_confirmed:true});
      const actionConsent=bindPayloadConsent(f,check,actionArgs);
      f.addEventListener("submit",ev=>{ev.preventDefault();if(!f.checkValidity()||busy)return;const args=actionArgs(),signature=JSON.stringify(args);if(!actionConsent(signature))return;void send(v,"act_my_city_commercial_support",args,signature,()=>actionConsent(signature));});card.append(f);
     }
    }
    if((!c.richAftercareRole||c.richAftercareRole==="OPS_ASSIGN"&&c.richAftercareWrite===true&&!richBlockedPending)&&row.can_assign===true&&row.ticket_status==="OPEN"){
     const personnel=await rpc("list_city_commercial_support_assignees",{p_ticket_id:row.ticket_id});
     if(!await same(v,id))return;if(!Array.isArray(personnel)||personnel.some(p=>!ID.test(p.assignee_id||"")))throw Error("ASSIGNEE_INVALID");
     if(personnel.length){
      const form=el("form",null),label=el("label","स्वतंत्र सहायता अधिकारी चुनें"),select=el("select",null,{required:""});label.append(select);select.append(el("option","चुनें",{value:""}));
      for(const p of personnel)select.append(el("option","अधिकृत अधिकारी · "+p.assignee_id.slice(-8),{value:p.assignee_id}));
      const check=el("input",null,{type:"checkbox",required:""}),confirm=el("label","अधिकारी की पुष्टि");confirm.prepend(check);form.append(label,confirm,el("button","अधिकारी तय करें",{type:"submit",class:"gs-action"}));card.append(form);
      const assignmentArgs=()=>({p_ticket_id:row.ticket_id,p_expected_revision:row.revision,p_action:"ASSIGN",p_message:null,p_assignee_id:select.value,p_confirmed:true});
      const assignmentConsent=bindPayloadConsent(form,check,assignmentArgs);
      form.addEventListener("submit",ev=>{ev.preventDefault();if(!form.checkValidity()||busy||!personnel.some(p=>p.assignee_id===select.value))return;const args=assignmentArgs(),signature=JSON.stringify(args);if(!assignmentConsent(signature))return;void send(v,"act_my_city_commercial_support",args,signature,()=>assignmentConsent(signature));});
     }else card.append(el("p","कोई योग्य स्वतंत्र अधिकारी अभी उपलब्ध नहीं।"));
    }
    body.append(card);
   }
   notice("सर्वर से वर्तमान शिकायतें जाँची गईं।");body.append(btn("स्थिति फिर जाँचें",()=>{if(!busy)void refresh();}));
  }catch{if(active(v)){clearVoice();body.replaceChildren();notice("अधिकृत शिकायत सेवा अभी उपलब्ध नहीं।");body.append(btn("स्थिति फिर जाँचें",()=>{if(!busy)void refresh();}));}}
 }
 async function send(v,name,args,signature,consentCurrent=null){
  if(busy||!active(v)||!user||c.richAftercareRole&&c.richAftercareWrite!==true)return;busy=true;
  try{
   const owner=user;if(!await same(v,owner))return;
   if(consentCurrent&&!consentCurrent())return;
   if(pending&&pending.signature!==signature){notice("पिछला अनुरोध पहले सत्यापित करें।");return;}
   pending??={name,args,signature,id:crypto.randomUUID(),submitted:false};
   pending.submitted=true;
   const result=await rpc(name,{...args,p_request_id:pending.id});
   if(!await same(v,owner))return;
   if(name==="open_my_city_commercial_support"? !ID.test(result||""):!result||result.ticket_id!==args.p_ticket_id||result.revision!==args.p_expected_revision+1||!Object.hasOwn(statuses,result.status))throw Error("SUPPORT_WRITE_UNKNOWN");
   pending=null;await refresh();notice("सर्वर पर स्थिति दर्ज और दोबारा जाँची गई।");
  }catch{if(active(v)){body.replaceChildren();notice("अनुरोध की स्थिति अभी स्पष्ट नहीं है। पहले सर्वर से जाँचें।");body.append(btn("स्थिति फिर जाँचें",()=>{if(!busy)void refresh();}));}}
  finally{busy=false;}
 }
 const sessionChanged=()=>{clearVoice();pending=null;photoAttempts.clear();photoLocks.clear();user=null;epoch++;clearPhoto();body.replaceChildren();void refresh();};
 window.addEventListener("gramsetu:staging-session-changed",sessionChanged);
 const hidden=()=>{if(document.visibilityState==="hidden")dictation?.stop();};document.addEventListener("visibilitychange",hidden);
 void refresh();
 return{dispose(){disposed=true;epoch++;clearVoice();pending=null;photoAttempts.clear();photoLocks.clear();clearPhoto();window.removeEventListener("gramsetu:staging-session-changed",sessionChanged);document.removeEventListener("visibilitychange",hidden);section.remove();}};
}
