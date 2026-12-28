import {MAKE_TO_ORDER_OPS,SHORTAGE_OPS,COUNTER_ASSIST_OPS} from './ops-route-arg-shapes-0227.mjs';
// Explicit commercial runtime injection only: no query-string, storage, public
// pilot, synthetic sandbox API, or hidden fallback can activate these controls.
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SHA=/^[0-9a-f]{64}$/;
const PARCEL=/^[A-Z0-9][A-Z0-9-]{0,39}$/;
const parcelMismatch={
 COUNT_MISMATCH:"माल की गिनती नहीं मिली।",
 PARCEL_MISMATCH:"पार्सल की पहचान नहीं मिली।",
 SEAL_MISMATCH:"सील सही नहीं है।",
};
function parcelFields(parent){
 const ids=document.createElement("input");ids.name="parcel_ids";ids.maxLength=4096;
 ids.autocomplete="off";ids.spellcheck=false;ids.autocapitalize="characters";
 const count=document.createElement("input");count.name="counted_units";count.type="number";
 count.min="0";count.max="100";count.step="1";count.required=true;
 const seal=document.createElement("select");seal.name="seal_status";seal.required=true;
 for(const [value,label] of [["","हालत चुनें"],["INTACT","सही"],["BROKEN","टूटी"],["MISSING","सील नहीं है"]]){
  const option=text("option",label);option.value=value;seal.append(option);
 }
 for(const [label,input] of [["पार्सल नंबर (कई हों तो कॉमा लगाएँ)",ids],["गिने गए सामान की कुल इकाइयाँ",count],["सील की हालत",seal]]){
  const field=text("label",label);field.append(input);parent.append(field);
 }
 parent.append(text("p","जितना माल सामने है, उतना ही गिनकर भरें। कोई पार्सल न मिले तो नंबर खाली छोड़ें और ० दर्ज करें।"));
 return {ids,count,seal};
}
function observedParcel(fields){
 const ids=fields.ids.value.trim()?fields.ids.value.split(",").map(value=>value.trim().toUpperCase()).sort():[];
 const count=fields.count.valueAsNumber;
 if(ids.length>100||ids.some(id=>!PARCEL.test(id))||new Set(ids).size!==ids.length||
  !Number.isInteger(count)||count<0||count>100||!["INTACT","BROKEN","MISSING"].includes(fields.seal.value))return null;
 return {p_parcel_ids:ids,p_counted_units:count,p_seal_status:fields.seal.value};
}
const allowed={
 ACCEPT:{order:"ORDER_CREATED",ready:"CHECKOUT_VERIFIED",blocked:"CHECKOUT_REVIEW_REQUIRED",title:"नए ऑर्डर की मंज़ूरी",action:"ऑर्डर स्वीकार करें",rpc:"accept_city_commercial_pickup_order"},
 PACK:{order:"PAYMENT_PENDING",ready:"PAYMENT_AND_SCOPE_VERIFIED",blocked:"PAYMENT_OR_SCOPE_REVIEW_REQUIRED",title:"पैकिंग के लिए ऑर्डर",action:"पैकिंग दर्ज करें",rpc:"pack_city_commercial_pickup"},
 HANDOVER:{order:"PACKED",ready:"PAYMENT_AND_SCOPE_VERIFIED",blocked:"PAYMENT_OR_SCOPE_REVIEW_REQUIRED",title:"केंद्र से सामान सौंपें",action:"सामान सौंपना दर्ज करें",rpc:"handover_city_commercial_pickup"},
};
const acknowledgement={
 ACCEPT:{queue:"सर्वर ने ऑर्डर की मंज़ूरी की पुष्टि की। कार्यसूची का मिलान बाकी है। काम फिर देखें।",row:"इस ऑर्डर की मंज़ूरी की पुष्टि मिल चुकी है। इसे फिर दर्ज न करें।"},
 DECLINE:{queue:"सर्वर ने अस्वीकृति की पुष्टि की। कार्यसूची का मिलान बाकी है। काम फिर देखें।",row:"इस ऑर्डर की अस्वीकृति की पुष्टि मिल चुकी है। इसे फिर दर्ज न करें।"},
 PACK:{queue:"सर्वर ने पैकिंग की पुष्टि की। कार्यसूची का मिलान बाकी है। काम फिर देखें।",row:"इस ऑर्डर की पैकिंग की पुष्टि मिल चुकी है। इसे फिर दर्ज न करें।"},
 HANDOVER:{queue:"सर्वर ने सामान सौंपने की पुष्टि की। कार्यसूची का मिलान बाकी है। काम फिर देखें।",row:"इस ऑर्डर का सामान सौंपने की पुष्टि मिल चुकी है। ग्राहक का प्रमाण फिर न माँगें।"},
};
const labels={
 CHECKOUT_VERIFIED:"ऑर्डर और रखे गए माल की सर्वर जाँच पास",
 CHECKOUT_REVIEW_REQUIRED:"ऑर्डर/माल की जाँच बाकी",
 PAYMENT_AND_SCOPE_VERIFIED:"भुगतान और मौजूदा माल की सर्वर जाँच पास",
 PAYMENT_OR_SCOPE_REVIEW_REQUIRED:"भुगतान या माल की पुष्टि बाकी — काम न करें",
};
const opsFor=(role,tab,config)=>config?.mode==="test"&&Array.isArray(config.reviewedTestOperations)?(role==="seller"&&tab==="orders"?["ACCEPT","PACK"].filter(x=>config.reviewedTestOperations.includes(x)):[]):config?.serverCheckoutOnly===true?(role==="seller"&&tab==="orders"?["ACCEPT"]:[]):
 role==="seller"&&tab==="orders"?["ACCEPT","PACK"]:(role==="franchise"&&tab==="operations")||(role==="partner"&&tab==="deliveries")?["HANDOVER"]:[];
export function cityCommercialOperationsEnabled(role,tab,config){
 return config?.enabled===true&&["test","live"].includes(config.mode)&&typeof config.getSession==="function"&&
 typeof config.callRpc==="function"&&opsFor(role,tab,config).length>0;
}
const text=(tag,content)=>{const el=document.createElement(tag);el.textContent=String(content);return el;};
const actorOf=s=>{const id=s?.user?.id??s?.user_id;return typeof id==="string"&&UUID.test(id)?id.toLowerCase():null;};
const safeString=v=>typeof v==="string"&&v.trim().length>0&&v.length<=300;
// SQL emits UTC without a suffix or an explicit offset. Reject rollover dates
// before parsing and retain the last three PostgreSQL fractional digits.
function workTime(value){
 if(typeof value!=="string")return null;
 const parts=/^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.(\d{1,6}))?(Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))?$/.exec(value);
 if(!parts||parts[1].startsWith("0000"))return null;
 const day=new Date(parts[1]+"T00:00:00Z");
 if(!Number.isFinite(day.valueOf())||day.toISOString().slice(0,10)!==parts[1])return null;
 const ms=Date.parse(parts[3]?value:value+"Z");
 return Number.isFinite(ms)?{ms,sub:Number((parts[2]||"").padEnd(6,"0").slice(3))}:null;
}
function validWorkWindow(row){
 const start=workTime(row.opens_at),end=workTime(row.closes_at);
 return start&&end&&(start.ms<end.ms||start.ms===end.ms&&start.sub<end.sub);
}
function validRow(row,op){
 const item=allowed[op];
 return row&&typeof row.order_id==="string"&&UUID.test(row.order_id)&&safeString(row.order_number)&&safeString(row.product_name_snapshot)&&
  Number.isInteger(row.quantity)&&row.quantity>0&&row.quantity<=100&&safeString(row.location_name)&&
  row.order_status===item.order&&[item.ready,item.blocked].includes(row.verification_status)&&
  (row.parcel_check_required===undefined||typeof row.parcel_check_required==="boolean"&&op!=="ACCEPT")&&
  (row.training_status===undefined||op==="HANDOVER"&&["NOT_REQUIRED","VERIFIED","REVIEW_REQUIRED"].includes(row.training_status))&&
  validWorkWindow(row);
}
const timeFmt=new Intl.DateTimeFormat("hi-IN",{timeZone:"Asia/Kolkata",dateStyle:"short",timeStyle:"short"});
function makeDetail(card,row){
 const detail=document.createElement("dl");
 for(const [name,value] of [["ऑर्डर",row.order_number],["पैक",row.quantity],["केंद्र",row.location_name],
  ["समय",timeFmt.format(workTime(row.opens_at).ms)+" से "+timeFmt.format(workTime(row.closes_at).ms)],
  ["सर्वर जाँच",labels[row.verification_status]]])detail.append(text("dt",name),text("dd",value));
 card.append(detail);
}
function handoverDetails(row){
 return JSON.stringify([row.quantity,row.location_name,row.product_name_snapshot,row.order_number,
  workTime(row.opens_at),workTime(row.closes_at),row.parcel_check_required===true]);
}
export function mountCityCommercialOperations(panel,role,tab,config){
 panel.replaceChildren();
 if(!cityCommercialOperationsEnabled(role,tab,config))return {dispose(){panel.replaceChildren();}};
 const operations=opsFor(role,tab,config);let generation=0,busy=false,disposed=false,currentActor=null;
 // Keep only unresolved operation identity in this mounted view; no private disk.
 const pending=new Map(),acknowledgedWork=new Set();
 const workKey=(actor,row,op)=>actor+'|'+row.order_id.toLowerCase()+'|'+op;
 const declineEnabled=config.mode==="test"&&config.serverCheckoutOnly!==true&&typeof config.declineTestOrder==="function";
 function acknowledgedOperation(actor,row,op){
  if(op==="ACCEPT"){
   if(acknowledgedWork.has(workKey(actor,row,"DECLINE")))return "DECLINE";
   if(acknowledgedWork.has(workKey(actor,row,"PACK")))return "PACK";
  }
  return acknowledgedWork.has(workKey(actor,row,op))?op:null;
 }
 const heading=text("h3","आज का काम");const note=text("p",config.serverCheckoutOnly===true?
  "इस सीमित परीक्षण में सिर्फ़ बिना भुगतान के ऑर्डर की मंज़ूरी है। पैकिंग और सामान सौंपने का काम अभी बंद है।":config.mode==="test"?
  "व्यावसायिक प्रक्रिया का सुरक्षित परीक्षण। इस स्क्रीन से वास्तविक भुगतान, रिफंड या कमाई जारी नहीं होती।":
  "सिर्फ़ अपने मंज़ूर काम देखें। माल देने से पहले ग्राहक का एक बार उपयोग वाला प्रमाण और वास्तविक पैक जाँचें।");
 const refresh=text("button","काम फिर देखें");refresh.type="button";refresh.className="gs-action";refresh.dataset.commercialRefresh="";
 const status=text("p","");status.setAttribute("role","status");status.setAttribute("aria-live","polite");
 const regions=document.createElement("div");regions.className="gs-grid";
 panel.append(heading,note,refresh,status,regions);
 const active=g=>!disposed&&panel.isConnected&&generation===g;
 const clear=()=>{for(const input of regions.querySelectorAll('input')){if(input.type==='checkbox')input.checked=false;else input.value='';}regions.replaceChildren();};
 const reachable=()=>navigator.onLine&&!document.hidden;
 const refreshState=()=>{
  refresh.disabled=!reachable();
  // Keep the current keyboard target while load() ignores repeat activation.
  if(busy)refresh.setAttribute("aria-disabled","true");
  else refresh.removeAttribute("aria-disabled");
 };
 const offlineStatus="इंटरनेट बंद है। निजी काम हटाए गए; काम फिर देखने तक कोई अनुरोध नहीं भेजें।";
 const unknownStatus="सर्वर की पुष्टि नहीं मिली। काम फिर देखें; सूची की अनुपस्थिति से अंतिम नतीजा साबित नहीं होता।";
 function invalidate(message,forget=false){generation++;busy=false;clear();if(forget){currentActor=null;pending.clear();acknowledgedWork.clear();}status.textContent=message;refreshState();}
 function offline(){invalidate(pending.size?unknownStatus:offlineStatus);}
 function online(){if(!disposed){status.textContent='फिर ऑनलाइन हैं। काम फिर देखें; अपने-आप कोई काम नहीं भेजा गया।';refreshState();}}
 function leavePage(){invalidate('निजी काम हटाए गए। लौटकर काम फिर देखें।');}
 function visibility(){if(document.hidden)leavePage();else if(!disposed){status.textContent='काम फिर देखें।';refreshState();}}
 function session(){invalidate('खाता या सत्र बदल गया। निजी काम हटाए गए।',true);}
 window.addEventListener('offline',offline);window.addEventListener('online',online);window.addEventListener('pagehide',leavePage);document.addEventListener('visibilitychange',visibility);window.addEventListener('gramsetu:staging-session-changed',session);
 const verifyActor=async expected=>{const actor=actorOf(await config.getSession(true));if(!actor||expected&&actor!==expected)throw Error("Scope changed");return actor;};
 const fail=()=>{clear();status.textContent="काम का रिकॉर्ड नहीं खुला। अनुमति या कनेक्शन जाँचें, फिर खोलें।";};
 function validateQueue(data,op,actor){
  return data?.mode===config.mode&&data.operation===op&&typeof data.actor_id==="string"&&data.actor_id.toLowerCase()===actor&&
   Array.isArray(data.rows)&&data.rows.length<=20&&data.rows.every(row=>validRow(row,op))&&
   new Set(data.rows.map(row=>row.order_id.toLowerCase())).size===data.rows.length;
 }
 // Reconcile the seller's displayed choice before the first write. A prior
 // uncertain request still uses its existing idempotent recovery path.
 async function freshSellerDecision(row,actor,g){
  try{
   const queue=await config.callRpc("list_my_city_commercial_operations_work",{p_operation:"ACCEPT",p_limit:20});
   if(!active(g)||!reachable())return false;
   await verifyActor(actor);
   if(!active(g)||!reachable())return false;
   const fresh=validateQueue(queue,"ACCEPT",actor)&&queue.rows.find(item=>item.order_id===row.order_id);
   if(fresh&&fresh.verification_status===allowed.ACCEPT.ready&&
      ["order_number","product_name_snapshot","quantity","location_name","opens_at","closes_at"].every(k=>fresh[k]===row[k]))return true;
  }catch{ /* A failed queue read is not an uncertain write. */ }
  if(active(g)){
   invalidate("ऑर्डर की ताज़ा पुष्टि नहीं मिली। निर्णय नहीं भेजा गया। काम फिर देखें और विवरण मिलाएँ।");
   if(reachable())refresh.focus();
  }
  return false;
 }
 async function load(){
  if(busy||disposed)return;
  if(!reachable()){invalidate(offlineStatus);return;}
  busy=true;refreshState();const g=++generation;clear();status.textContent="सर्वर से नया रिकॉर्ड खुल रहा है…";
  try{
   const actor=await verifyActor();if(!active(g)||!reachable())return;
   if(currentActor&&currentActor!==actor){pending.clear();acknowledgedWork.clear();}currentActor=actor;
   const data=[];
   for(const op of operations){
    const response=await config.callRpc("list_my_city_commercial_operations_work",{p_operation:op,p_limit:20});
    if(!active(g)||!reachable())return;if(!validateQueue(response,op,actor))throw Error("Queue invalid");data.push([op,response]);
   }
   await verifyActor(actor);if(!active(g)||!reachable())return;
   for(const [op,response] of data){
    const section=document.createElement("section");section.dataset.commercialOperation=op;section.append(text("h4",allowed[op].title));
    if(!response.rows.length)section.append(text("p","इस काम के लिए अभी कोई अधिकृत ऑर्डर नहीं।"));
    for(const row of response.rows)render(section,row,op,actor,g);
    if(op==="ACCEPT"&&declineEnabled&&typeof config.readTestDecline==="function"){
     const listed=new Set(response.rows.map(row=>workKey(actor,row,op)));
     for(const [key,request] of pending){
      if(request.decision==="DECLINE"&&!listed.has(key))renderMissingDecline(section,key,request,actor,g);
     }
    }
    regions.append(section);
   }
   const stillListed=data.flatMap(([op,response])=>response.rows.map(row=>acknowledgedOperation(actor,row,op))).find(Boolean);
   status.textContent=stillListed?acknowledgement[stillListed].queue:
    pending.size?"सर्वर के वर्तमान रिकॉर्ड दिख रहे हैं। पहले अनुरोध की अंतिम पुष्टि अलग से बाकी हो सकती है।":"सर्वर के वर्तमान रिकॉर्ड दिख रहे हैं।";
  }catch{if(active(g))fail();}
  finally{if(active(g)){busy=false;refreshState();}}
 }
 function render(section,sourceRow,op,actor,g){
  const row={...sourceRow}; // Retain exactly what the seller reviewed.
  const item=allowed[op],card=document.createElement("article");card.className="gs-card";card.dataset.commercialOrder=row.order_id;
  card.append(text("h5",row.product_name_snapshot));makeDetail(card,row);
  const key=workKey(actor,row,op);
  const acknowledged=acknowledgedOperation(actor,row,op);
  if(acknowledged){
   card.append(text("p",acknowledgement[acknowledged].row));section.append(card);return;
  }
  if(row.training_status==="REVIEW_REQUIRED"){
   card.append(text("p","इस केंद्र पर सामान सौंपने से पहले प्रशिक्षण की अलग मंज़ूरी चाहिए।"));section.append(card);return;
  }
  if(row.verification_status!==item.ready){card.append(text("p","सर्वर की पुष्टि के बाद ही आगे बढ़ें।"));section.append(card);return;}
  if(config.richAftercareReadOnly===true){card.append(text("p","यह केवल आवंटित स्थिति है। एकबारगी प्रमाण लेने या काम दर्ज करने की अलग मंज़ूरी अभी बाकी है।"));section.append(card);return;}
  const canDecline=op==="ACCEPT"&&declineEnabled;
  const pendingDecision=pending.get(key);
  if(canDecline&&pendingDecision?.decision==="DECLINE"){
   if(pendingDecision.quantity===row.quantity)renderDecline(card,row,actor,g,key);
   else card.append(text("p","ऑर्डर की मात्रा पिछले अनुरोध से अलग है। नया फैसला भेजने से पहले सर्वर की जाँच करें।"));
   section.append(card);return;
  }
  const unresolved=pending.get(key);
  if(op==="HANDOVER"&&unresolved&&unresolved.handoverDetails!==handoverDetails(row)){
   card.append(text("p","ऑर्डर का विवरण बदल गया है। पहले भेजे गए अनुरोध की स्थिति जाँचें। ग्राहक से प्रमाण फिर न माँगें।"));
   section.append(card);return;
  }
  const needsParcel=row.parcel_check_required===true;
  if(needsParcel&&(config.mode!=="test"||config.parcelChecksEnabled!==true)){
   card.append(text("p","इस ऑर्डर की पार्सल जाँच अभी उपलब्ध नहीं है। सामान न सौंपें।"));section.append(card);return;
  }
  const form=document.createElement("form");form.className="gs-review-form";
  const fieldset=document.createElement("fieldset");fieldset.append(text("legend",item.title));form.append(fieldset);
  if((op==="PACK"||op==="HANDOVER")&&unresolved&&!unresolved.inFlight)unresolved.awaitingQueue=false;
  const parcel=needsParcel?parcelFields(fieldset):null;
  let input=null;const serverPackEvidence=!parcel&&op==="PACK"&&config.mode==="test"&&config.reviewedTestOperations?.includes("PACK");
  if(serverPackEvidence)fieldset.append(text("p","पैकिंग का प्रमाण अलग अधिकृत सर्वर समीक्षा से मिलेगा।"));
  if(op!=="ACCEPT"&&!serverPackEvidence){
   const label=text("label",op==="PACK"?"भौतिक पैकिंग प्रमाण का 64 अक्षर वाला SHA-256":"ग्राहक का एक बार उपयोग वाला 64-अक्षर प्रमाण");
   input=document.createElement("input");input.name=op==="PACK"?"evidence":"proof";input.type=op==="PACK"?"text":"password";
   input.autocomplete="off";input.autocapitalize="none";input.spellcheck=false;input.required=true;input.maxLength=64;input.minLength=64;
   input.pattern="[0-9a-f]{64}";if(op==="HANDOVER"){input.setAttribute("data-lpignore","true");}
   label.append(input);fieldset.append(label,text("p",op==="PACK"?"दर्ज प्रमाण पहले वास्तविक पैकिंग से मिलाएँ।":"ग्राहक से मिला मूल प्रमाण ही दर्ज करें, उसकी कॉपी या स्क्रीन पर न दिखाएँ।"));
  }
  const confirmLabel=document.createElement("label"),confirmed=document.createElement("input");confirmed.type="checkbox";confirmed.name="confirmed";confirmed.required=true;
  confirmLabel.append(confirmed,document.createTextNode(op==="ACCEPT"?" मैंने उपलब्ध माल, मात्रा और केंद्र का समय जाँचा है।":op==="PACK"?" मैंने सही माल और पैकिंग का प्रमाण जाँचा है।":" मैंने सही ग्राहक और पैक वास्तव में मिलाकर सामान सौंपा है।"));
  const button=text("button",item.action);button.type="submit";button.className="gs-action";
  const local=text("p","");local.setAttribute("role","status");fieldset.append(confirmLabel,button,local);
  for(const field of [input,parcel?.ids,parcel?.count,parcel?.seal].filter(Boolean)){
   field.addEventListener("input",()=>{confirmed.checked=false;local.textContent="";});
  }
  form.addEventListener("submit",async e=>{
   e.preventDefault();if(busy||!active(g)||!confirmed.checked)return;if(!reachable()){invalidate(offlineStatus);return;}
   const value=input?.value.trim();if(input&&!SHA.test(value??"")){local.textContent="सही 64-अक्षर प्रमाण दर्ज करें।";return;}
   const prior=pending.get(key);
   if(prior?.inFlight||prior?.awaitingQueue){confirmed.checked=false;local.textContent="पहले अनुरोध का नतीजा अभी बाकी है। काम फिर देखें।";return;}
   if(!prior&&pending.size>=100){confirmed.checked=false;local.textContent="पहले अनुरोधों की पुष्टि बाकी है। नया काम रोक दिया गया है।";return;}
   if(prior&&op==="PACK"&&!serverPackEvidence&&prior.evidence!==value){confirmed.checked=false;local.textContent="पहले अनुरोध का वही पैकिंग प्रमाण दें; नया अनुरोध नहीं भेजा गया।";return;}
   const observation=parcel?observedParcel(parcel):null;
   if(parcel&&!observation){confirmed.checked=false;local.textContent="पार्सल नंबर, गिनती और सील की हालत जाँचें।";return;}
   const observed=observation?JSON.stringify(observation):null;
   if(prior&&prior.observed!==observed){
    confirmed.checked=false;local.textContent="पहले अनुरोध की वही पार्सल जाँच दें। नया अनुरोध नहीं भेजा गया।";return;
   }
   const retry=prior??{id:crypto.randomUUID(),observed,
    ...(op==="HANDOVER"?{handoverDetails:handoverDetails(row)}:{}),
    ...(op==="PACK"&&!serverPackEvidence?{evidence:value}:{})};
   const args={p_order_id:row.order_id,p_confirmed:true};
   if(parcel){
    Object.assign(args,observation,{p_request_id:retry.id,p_operation:op,
     p_pack_evidence_sha256:op==="PACK"?value:null,p_pickup_proof:op==="HANDOVER"?value:null});
    if(op==="HANDOVER")input.value="";
   }else if(op==="HANDOVER"){args.p_handover_id=retry.id;args.p_raw_proof=value;input.value="";}
   else {args.p_request_id=retry.id;if(op==="PACK"&&!serverPackEvidence)args.p_evidence_sha256=value;}
   const moveFocus=op!=="ACCEPT"&&form.contains(document.activeElement);
   busy=true;refreshState();fieldset.disabled=true;
   if(op==="PACK")local.textContent="पैकिंग का रिकॉर्ड सर्वर से जाँच रहे हैं…";
   if(op==="HANDOVER")local.textContent="सामान सौंपने का रिकॉर्ड सर्वर से जाँच रहे हैं…";
   if(moveFocus)refresh.focus();
   try{
    await verifyActor(actor);if(!active(g)||!reachable())return;
    if(op==="ACCEPT"&&!prior&&(!await freshSellerDecision(row,actor,g)||!active(g)||!reachable()))return;
    if(row.training_status==="VERIFIED"){
     const current=await config.callRpc("list_my_city_commercial_operations_work",{p_operation:op,p_limit:20});
     await verifyActor(actor);if(!active(g)||!reachable())return;
     if(!validateQueue(current,op,actor))throw Error("Refreshed queue invalid");
     const exact=current.rows.find(candidate=>candidate.order_id===row.order_id);
     const detailsChanged=exact&&handoverDetails(exact)!==handoverDetails(row);
     if(exact?.training_status!=="VERIFIED"||exact.verification_status!==item.ready||
        detailsChanged){
      busy=false;refreshState();await load();
      if(detailsChanged&&active(g+1)&&reachable()&&currentActor===actor&&
         status.textContent==="सर्वर के वर्तमान रिकॉर्ड दिख रहे हैं।"){
       status.textContent="ऑर्डर का विवरण बदल गया है। सामान सौंपना दर्ज नहीं हुआ। नया विवरण फिर मिलाएँ।";
      }
      return;
     }
    }
    retry.inFlight=true;
    if(op==="PACK"||op==="HANDOVER")retry.awaitingQueue=true;
    pending.set(key,retry); // exact identity before dispatch, reused after unknown response/readback
    const saved=await config.callRpc(parcel?"confirm_city_test_pickup_parcels":item.rpc,args);
    // Only exact server response IDs are acknowledged. Never show a local success.
    await verifyActor(actor);if(!active(g)||!reachable())return;
    const equal=v=>typeof v==="string"&&v.toLowerCase()===row.order_id.toLowerCase();
    if(parcel&&equal(saved?.order_id)&&saved.operation===op&&saved.status==="REVIEW_REQUIRED"&&Object.hasOwn(parcelMismatch,saved.reason)){
     pending.delete(key);retry.awaitingQueue=false;confirmed.checked=false;
     local.textContent=parcelMismatch[saved.reason]+" जाँच दर्ज हुई। इस ऑर्डर का काम रुका है।";
     return;
    }
    if(op==="ACCEPT"?!equal(saved):!equal(saved?.order_id)||
     (op==="PACK"?(saved.pack_recorded!==true||saved.request_id!==retry.id):(saved.handover_recorded!==true||saved.handover_id!==retry.id)))throw Error("Result invalid");
    if(Object.hasOwn(acknowledgement,op))acknowledgedWork.add(key);
    pending.delete(key);busy=false;refreshState();await load();
    if(!disposed&&generation===g+1&&currentActor===actor&&reachable()&&status.textContent==="सर्वर के वर्तमान रिकॉर्ड दिख रहे हैं।"){
      status.textContent="काम सर्वर पर दर्ज हुआ। नया रिकॉर्ड ऊपर है।";
    }
   }catch{
    if(active(g)){try{await verifyActor(actor);}catch{if(active(g))invalidate('काम का रिकॉर्ड नहीं खुला। अनुमति या कनेक्शन जाँचें, फिर खोलें।',true);return;}
     if(!active(g))return;
     confirmed.checked=false;
     if(retry.awaitingQueue){
      local.textContent=op==="PACK"
       ?"सर्वर की पुष्टि नहीं मिली। पैकिंग फिर दर्ज करने से पहले काम की नई सूची देखें।"
       :"सर्वर की पुष्टि नहीं मिली। सामान सौंपने का रिकॉर्ड फिर दर्ज करने से पहले काम की नई सूची देखें।";
     }else local.textContent="सर्वर की पुष्टि नहीं मिली। काम फिर देखें; केवल उसी अनुरोध को स्पष्ट पुष्टि से दोबारा भेज सकते हैं।";}
   }finally{
    // Never retain a raw customer proof in the DOM after a request.
    retry.inFlight=false;
    if(op==="HANDOVER"){if(input)input.value="";delete args.p_raw_proof;delete args.p_pickup_proof;}
    if(active(g)){busy=false;refreshState();fieldset.disabled=retry.awaitingQueue===true;}
   }
  });
  card.append(form);
  if(canDecline&&!pending.has(key))renderDecline(card,row,actor,g,key,fieldset);
  section.append(card);
 }
 function renderDecline(card,row,actor,g,key,acceptFields){
  const form=document.createElement("form");
  const fieldset=document.createElement("fieldset");
  const confirmLabel=text("label","मैं इस टेस्ट ऑर्डर को अस्वीकार करने की पुष्टि करता/करती हूँ।");
  const confirmed=document.createElement("input");confirmed.type="checkbox";confirmed.required=true;
  confirmLabel.prepend(confirmed);
  const button=text("button","ऑर्डर अस्वीकार करें");button.type="submit";button.className="gs-action";
  const local=text("p","");local.setAttribute("role","status");
  fieldset.append(text("legend","मंज़ूरी से पहले अस्वीकार करें"),confirmLabel,button,local);
  form.append(fieldset);
  card.append(form);
  form.addEventListener("submit",async event=>{
   event.preventDefault();
   if(busy||!active(g)||!confirmed.checked)return;
   if(!reachable()){invalidate(offlineStatus);return;}
   const prior=pending.get(key);
   if(prior&&prior.decision!=="DECLINE")return;
   if(!prior&&pending.size>=100){local.textContent="पहले अनुरोधों की पुष्टि बाकी है। नया काम रोक दिया गया है।";return;}
   const request=prior??{id:crypto.randomUUID(),decision:"DECLINE",quantity:row.quantity,order_id:row.order_id,orderNumber:row.order_number};
   busy=true;refreshState();
   if(fieldset.contains(document.activeElement)||acceptFields?.contains(document.activeElement))refresh.focus();
   fieldset.disabled=true;
   if(acceptFields)acceptFields.disabled=true;
   try{
    await verifyActor(actor);
    if(!active(g)||!reachable())return;
    if(!prior&&(!await freshSellerDecision(row,actor,g)||!active(g)||!reachable()))return;
    pending.set(key,request);
    const saved=await config.declineTestOrder({orderId:row.order_id,requestId:request.id,reason:"SELLER_DECLINED",confirmed:true});
    await verifyActor(actor);
    if(!active(g)||!reachable())return;
    if(saved?.orderId!==row.order_id||saved.status!=="SELLER_REJECTED"||saved.releasedQuantity!==row.quantity)throw Error("Invalid decline response");
    pending.delete(key);
    acknowledgedWork.add(workKey(actor,row,"DECLINE"));
    busy=false;refreshState();refresh.focus();await load();
    if(!disposed&&generation===g+1&&currentActor===actor&&reachable()&&status.textContent==="सर्वर के वर्तमान रिकॉर्ड दिख रहे हैं।"){
     status.textContent="सर्वर ने अस्वीकृति की पुष्टि की। नई कार्यसूची ऊपर है।";
    }
   }catch{
    if(!active(g))return;
    try{await verifyActor(actor);}catch{if(active(g))invalidate("काम का रिकॉर्ड नहीं खुला। अनुमति या कनेक्शन जाँचें, फिर खोलें।",true);return;}
    if(!active(g)||!reachable())return;
    confirmed.checked=false;
    local.textContent="सर्वर की पुष्टि नहीं मिली। अस्वीकार करने का अनुरोध फिर भेजने से पहले काम की नई सूची देखें।";
    refresh.focus();
   }finally{
    if(active(g)){busy=false;refreshState();}
   }
  });
 }
 function renderMissingDecline(section,key,request,actor,g){
  const group=document.createElement("section");
  const button=text("button","अस्वीकृति की स्थिति जाँचें");button.type="button";button.className="gs-action";
  const result=text("p","");result.setAttribute("role","status");
  group.append(text("p","ऑर्डर "+request.orderNumber+" की पुष्टि अभी बाकी है।"),button,result);
  section.append(group);
  button.addEventListener("click",async()=>{
   const current=()=>active(g)&&reachable()&&group.isConnected&&pending.get(key)===request;
   if(busy||!current())return;
   busy=true;refreshState();button.setAttribute("aria-disabled","true");
   result.textContent="पहले भेजे गए अनुरोध की स्थिति जाँची जा रही है…";
   try{
    await verifyActor(actor);
    if(!current())return;
    const saved=await config.readTestDecline({orderId:request.order_id,requestId:request.id});
    await verifyActor(actor);
    if(!current())return;
    if(saved?.orderId!==request.order_id||saved.requestId!==request.id||
       saved.status!=="SELLER_REJECTED"||saved.releasedQuantity!==request.quantity){
     result.textContent="अस्वीकृति की पुष्टि अभी उपलब्ध नहीं है। काम फिर देखें।";
     return;
    }
    acknowledgedWork.add(workKey(actor,request,"DECLINE"));
    pending.delete(key);
    refresh.focus();
    group.replaceChildren(text("p","ऑर्डर "+request.orderNumber+" · अस्वीकृत"));
    status.textContent="सर्वर ने अस्वीकृति की पुष्टि की।";
   }catch{
    if(!current())return;
    try{await verifyActor(actor);}catch{if(active(g))invalidate("काम का रिकॉर्ड नहीं खुला। अनुमति या कनेक्शन जाँचें, फिर खोलें।",true);return;}
    if(current())result.textContent="अस्वीकृति की पुष्टि अभी उपलब्ध नहीं है। काम फिर देखें।";
   }finally{
    if(active(g)){busy=false;refreshState();button.removeAttribute("aria-disabled");}
   }
  });
 }
 refresh.addEventListener("click",load);void load();
 return {dispose(){disposed=true;generation++;pending.clear();acknowledgedWork.clear();currentActor=null;window.removeEventListener('offline',offline);window.removeEventListener('online',online);window.removeEventListener('pagehide',leavePage);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('gramsetu:staging-session-changed',session);clear();panel.replaceChildren();}};
}

const enquiryStates={
 ENQUIRED:"विक्रेता का अनुमान अभी बाकी है।",
 ESTIMATE_READY:"विक्रेता का लिखित अनुमान मिला।",
 EXPIRED:"इस अनुमान की वैधता खत्म हो गई है।",
 UNAVAILABLE:"पूछताछ का यह विकल्प अभी उपलब्ध नहीं है।",
};
const rupees=new Intl.NumberFormat("hi-IN",{style:"currency",currency:"INR"});
const whole=(value,max)=>Number.isSafeInteger(value)&&value>0&&value<=max;
const finiteTime=value=>typeof value==="string"&&Number.isFinite(Date.parse(value));
const productCard=row=>row&&safeString(row.product_name)&&safeString(row.sku_code)&&safeString(row.seller_name);
const validEstimate=value=>value&&whole(value.total_minor,99999999999)&&whole(value.lead_days,180)&&
 value.currency==="INR"&&finiteTime(value.valid_until);
const validEnquiry=row=>productCard(row)&&UUID.test(row.enquiry_id||"")&&whole(row.quantity,100)&&
 Object.hasOwn(enquiryStates,row.status)&&(row.estimate===null?row.status!=="ESTIMATE_READY":validEstimate(row.estimate));
function makeOrderInput(fieldset,label,attributes){
 const wrapper=text("label",label),input=document.createElement("input");
 for(const [key,value] of Object.entries(attributes))input.setAttribute(key,value);
 wrapper.append(input);fieldset.append(wrapper);
 return input;
}
function renderEstimate(card,estimate,current){
 if(!current)card.append(text("p","पुराना अनुमान · अभी लागू नहीं"));
 const details=document.createElement("dl");
 const validityLabel=current?"अनुमान की वैधता":"पहले दर्ज वैधता";
 for(const [label,value] of [["कुल अनुमान",rupees.format(estimate.total_minor/100)],["बनाने का अनुमानित समय",estimate.lead_days+" दिन"],[validityLabel,timeFmt.format(new Date(estimate.valid_until))]]){
  details.append(text("dt",label),text("dd",value));
 }
 card.append(details);
}

export function mountCityMadeToOrder(panel,{role,actor,getSession,isCurrent,callRpc}){
 const buyer=role==="BUYER";
 const {options,history,enquiry,estimate}=MAKE_TO_ORDER_OPS;
 const live=()=>!disposed&&panel.isConnected&&isCurrent()&&!document.hidden;
 let disposed=false,busy=false;
 // Retain only the exact requests awaiting confirmation in this account view.
 const pending=new Map();
 const status=text("p","");status.setAttribute("role","status");
 const refresh=text("button","पूछताछ की स्थिति फिर देखें");refresh.type="button";refresh.className="gs-action";
 const records=document.createElement("div");
 panel.append(text("h2",buyer?"बनवाने की पूछताछ":"बनवाने की आवंटित पूछताछ"),
  text("p","कीमत और समय सिर्फ़ लिखित अनुमान हैं। इससे माल नहीं रुकता, बुकिंग या भुगतान शुरू नहीं होता।"),refresh,status,records);

 async function sameActor(){
  if(!live())return false;
  const session=await getSession();
  if(live()&&actorOf(session)===actor)return true;
  dispose();
  return false;
 }
 async function run(task){
  if(busy||!live())return;
  busy=true;refresh.setAttribute("aria-disabled","true");
  for(const field of records.querySelectorAll("fieldset"))field.disabled=true;
  try{
   if(await sameActor())await task();
  }catch{
   if(live())status.textContent=pending.size
    ?"सर्वर की पुष्टि अभी नहीं मिली। वही पूछताछ या अनुमान फिर भेजें, नया अनुरोध न बनाएँ।"
    :"पूछताछ अभी नहीं खुली। स्थिति फिर देखें।";
  }finally{
   busy=false;
   if(live()){refresh.removeAttribute("aria-disabled");for(const field of records.querySelectorAll("fieldset"))field.disabled=false;}
  }
 }
 function formFor(card,legend,label,makeFields,write){
  const form=document.createElement("form"),fieldset=document.createElement("fieldset");
  fieldset.append(text("legend",legend));form.append(fieldset);
  const fields=makeFields(fieldset);
  const checked=makeOrderInput(fieldset,"मैंने विवरण पढ़ लिया और इसकी पुष्टि करता हूँ।",{type:"checkbox",required:""});
  fieldset.addEventListener("input",event=>{if(event.target!==checked)checked.checked=false;});
  const send=text("button",label);send.className="gs-action";send.type="submit";fieldset.append(send);
  form.addEventListener("submit",event=>{
   event.preventDefault();
   if(checked.checked)void run(async()=>{checked.checked=false;await write(fields());});
  });
  card.append(form);
 }
 function submitEnquiry(card,option){
  formFor(card,"पूछताछ की मात्रा","सिर्फ़ पूछताछ भेजें",fieldset=>{
   const input=makeOrderInput(fieldset,"मात्रा",{type:"number",min:"1",max:String(option.max_quantity),step:"1",required:"",value:"1"});
   return ()=>({p_option:option.option_id,p_quantity:input.valueAsNumber,p_confirmed:true});
  },args=>submit(enquiry,option.option_id,args));
 }
 function submitEstimate(card,row){
  formFor(card,"लिखित अनुमान","अनुमान दर्ज करें",fieldset=>{
   const total=makeOrderInput(fieldset,"कुल रकम (रुपये)",{inputmode:"decimal",pattern:"[0-9०-९]{1,9}([.][0-9०-९]{1,2})?",required:""});
   const days=makeOrderInput(fieldset,"बनाने का अनुमानित समय (दिन)",{inputmode:"numeric",pattern:"[0-9०-९]{1,3}",title:"1 से 180 दिन",required:""});
   const minutes=makeOrderInput(fieldset,"अनुमान कितने मिनट तक मान्य है?",{inputmode:"numeric",pattern:"[0-9०-९]{1,4}",title:"1 से 1440 मिनट",required:""});
   const asciiDigits=value=>value.replace(/[०-९]/g,digit=>String(digit.charCodeAt(0)-0x0966));
   return ()=>{
    const [units,decimals=""]=asciiDigits(total.value).split(".");
    return {p_enquiry:row.enquiry_id,p_total_minor:Number(units)*100+Number(decimals.padEnd(2,"0")),
     p_lead_days:Number(asciiDigits(days.value)),validityMinutes:Number(asciiDigits(minutes.value)),p_confirmed:true};
   };
  },args=>submit(estimate,row.enquiry_id,args));
 }
 async function submit(method,key,args){
  if(buyer?!whole(args.p_quantity,100):!whole(args.p_total_minor,99999999999)||!whole(args.p_lead_days,180)||!whole(args.validityMinutes,1440)){
   status.textContent=buyer?"मात्रा, रकम या समय ठीक करके फिर पुष्टि करें।":
    "रकम जाँचें। बनाने का समय 1 से 180 दिन और अनुमान की वैधता 1 से 1440 मिनट रखें। फिर पुष्टि करें।";
   return;
  }
  const signature=JSON.stringify(args);
  let attempt=pending.get(key);
  if(attempt&&attempt.signature!==signature){
   status.textContent="पहले भेजे गए विवरण का नतीजा बाकी है। वही मात्रा, रकम और समय दोबारा दें।";return;
  }
  if(!attempt){
   const {validityMinutes,...payload}=args;
   if(!buyer)payload.p_valid_until=new Date(Date.now()+validityMinutes*60000).toISOString();
   attempt={signature,payload:{...payload,p_request:crypto.randomUUID()}};
   pending.set(key,attempt);
  }
  const result=await callRpc(method,attempt.payload);
  if(!await sameActor())return;
  if(typeof result!=="string"||!UUID.test(result)||!buyer&&result!==key)throw Error("Make-to-order response invalid");
  const {rows,offers}=await read();
  if(!await sameActor())return;
  const saved=rows.find(row=>row.enquiry_id===result);
  if(!saved||saved.status==="UNAVAILABLE"||buyer&&saved.quantity!==args.p_quantity||
   !buyer&&(!saved.estimate||saved.estimate.total_minor!==args.p_total_minor||saved.estimate.lead_days!==args.p_lead_days||
    Date.parse(saved.estimate.valid_until)!==Date.parse(attempt.payload.p_valid_until)))throw Error("Make-to-order readback missing");
  pending.delete(key);
  render(rows,offers);
  status.textContent=buyer?"आपकी पूछताछ सर्वर में दर्ज हुई।":"लिखित अनुमान सर्वर में दर्ज हुआ।";
 }
 async function read(){
  const rows=await callRpc(history,{p_role:role,p_limit:20});
  if(!Array.isArray(rows)||rows.length>20||!rows.every(validEnquiry)||new Set(rows.map(row=>row.enquiry_id)).size!==rows.length)
   throw Error("Make-to-order read invalid");
  const offers=buyer?await callRpc(options,{p_limit:20}):[];
  if(!Array.isArray(offers)||offers.length>20||!offers.every(option=>productCard(option)&&UUID.test(option.option_id||"")&&whole(option.max_quantity,100))||
   new Set(offers.map(option=>option.option_id)).size!==offers.length)throw Error("Make-to-order options invalid");
  return {rows,offers};
 }
 function render(rows,offers){
  records.replaceChildren();
  if(buyer){
   records.append(text("h3","पूछताछ के विकल्प"));
   if(!offers.length)records.append(text("p","अभी कोई विकल्प उपलब्ध नहीं है।"));
   for(const option of offers){
    const card=text("article","");card.className="gs-card";card.dataset.makeOption=option.option_id;
    card.append(text("h4",option.product_name),text("p",option.seller_name+" · "+option.sku_code));
    submitEnquiry(card,option);records.append(card);
   }
  }
  records.append(text("h3",buyer?"मेरी पूछताछ":"मिली हुई पूछताछ"));
  if(!rows.length)records.append(text("p","अभी कोई पूछताछ दर्ज नहीं है।"));
  for(const row of rows){
   const card=text("article","");card.className="gs-card";card.dataset.makeEnquiry=row.enquiry_id;
   card.append(text("h4",row.product_name),text("p",row.seller_name+" · "+row.sku_code+" · मात्रा "+row.quantity),text("p",enquiryStates[row.status]));
   if(row.estimate)renderEstimate(card,row.estimate,row.status==="ESTIMATE_READY");
   if(!buyer&&row.status==="ENQUIRED")submitEstimate(card,row);
   records.append(card);
  }
 }
 function refreshView(){
  return run(async()=>{
   records.replaceChildren();
   status.textContent="पूछताछ की स्थिति खुल रही है…";
   const {rows,offers}=await read();
   if(!await sameActor())return;
   render(rows,offers);
   status.textContent=pending.size?"मौजूदा रिकॉर्ड दिख रहे हैं। पहले भेजे गए अनुरोध की अंतिम पुष्टि बाकी हो सकती है।":"मौजूदा पूछताछ की स्थिति दिख रही है।";
  });
 }
 function dispose(){disposed=true;pending.clear();panel.replaceChildren();}
 refresh.addEventListener("click",refreshView);void refreshView();
 return {dispose};
}

const shortageStates={
 CHOICE_PENDING:"अपनी पसंद दर्ज करें।",
 WAIT_FOR_FULL_ORDER:"आपने पूरा सामान मिलने तक इंतज़ार चुना है।",
 REFUND_REVIEW:"मामला धनवापसी की समीक्षा में है। धनवापसी जारी होने की पुष्टि बाकी है।",
 HANDOVER_COMPLETE:"पूरा सामान सौंपने की पुष्टि दर्ज है।",
 ORDER_CHANGED:"ऑर्डर की स्थिति बदल गई है।",
};
const shortageChoices={
 WAIT_FOR_FULL_ORDER:"पूरा सामान मिलने तक इंतज़ार करें",
 REFUND_REVIEW:"धनवापसी की समीक्षा माँगें",
};
function shortageDeadline(value){
 if(typeof value!=="string"||!/^[1-9]\d{3}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/.test(value))return false;
 const day=value.slice(0,10),date=new Date(day+"T00:00:00Z");
 return Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===day&&finiteTime(value);
}
const sameShortage=(a,b)=>Boolean(a&&b)&&["order_id","order_number","product_name","expected_units","counted_units","choice_until"].every(k=>a[k]===b[k]);
function validShortage(row,role){
 return row&&typeof row.order_id==="string"&&UUID.test(row.order_id)&&safeString(row.order_number)&&safeString(row.product_name)&&
  whole(row.expected_units,100)&&Number.isInteger(row.counted_units)&&row.counted_units>=0&&row.counted_units<row.expected_units&&
  shortageDeadline(row.choice_until)&&typeof row.status==="string"&&Object.hasOwn(shortageStates,row.status)&&
  (row.buyer_choice===null||typeof row.buyer_choice==="string"&&Object.hasOwn(shortageChoices,row.buyer_choice))&&
  (row.status!=="CHOICE_PENDING"||row.buyer_choice===null)&&
  (row.status!=="WAIT_FOR_FULL_ORDER"||row.buyer_choice==="WAIT_FOR_FULL_ORDER")&&
  (row.status!=="REFUND_REVIEW"||row.buyer_choice!=="WAIT_FOR_FULL_ORDER")&&
  (role!=="FINANCE"||row.status==="REFUND_REVIEW");
}

export function mountCityPickupShortage(panel,{role,actor,getSession,isCurrent,callRpc}){
 const {list,choose}=SHORTAGE_OPS;
 const buyer=role==="BUYER";
 const scoped=()=>!disposed&&panel.isConnected&&isCurrent();
 const live=()=>scoped()&&!document.hidden&&document.visibilityState!=="hidden";
 let disposed=false,busy=false,deadlineTimer;
 const pending=new Map(),resolved=new Set();
 let generation=0;
 const interrupt=()=>{
  generation++;clearTimeout(deadlineTimer);cards.replaceChildren();
  status.textContent="कम सामान की ताज़ा जानकारी के लिए नई सूची खोलें।";
 };
 const visibility=()=>{if(document.hidden||document.visibilityState==="hidden")interrupt();};
 window.addEventListener("pagehide",interrupt);
 window.addEventListener("offline",interrupt);
 document.addEventListener("visibilitychange",visibility);
 const status=text("p","");status.setAttribute("role","status");
 const refresh=text("button","कम सामान की स्थिति फिर देखें");refresh.className="gs-action";refresh.type="button";
 const cards=document.createElement("div");
 panel.append(text("h2",buyer?"पिकअप में कम सामान":"कम सामान के मामले · वित्त समीक्षा"),
  text("p",buyer?"समय पर पसंद दर्ज करें। जवाब न मिलने पर मामला धनवापसी की समीक्षा में जाएगा।":"यह सूची समीक्षा के लिए है। यहाँ कोई धनवापसी जारी नहीं होती।"),
  refresh,status,cards);

 async function sameActor(){
  if(!live())return false;
  const owner=actorOf(await getSession());
  if(owner!==actor||!scoped()){dispose();return false;}
  // Hidden completion suppresses rendering without erasing the owner's retry or ACK.
  return live();
 }
 function setBusy(value){
  busy=value;
  if(value)refresh.setAttribute("aria-disabled","true");
  else refresh.removeAttribute("aria-disabled");
  for(const fieldset of cards.querySelectorAll("fieldset"))fieldset.disabled=value||Date.parse(fieldset.dataset.choiceUntil)<=Date.now();
 }
 async function run(task){
  if(busy||!live())return;
  const version=generation;
  setBusy(true);
  try{if(await sameActor()&&version===generation)await task(version);}
  catch{
   if(version!==generation)return;
   if(live()&&task===reload){
    const focusRemoved=cards.contains(document.activeElement);
    clearTimeout(deadlineTimer);cards.replaceChildren();
    status.textContent="कम सामान की मौजूदा स्थिति की पुष्टि नहीं मिली। नई सूची खोलने के लिए फिर देखें।";
    if(focusRemoved)refresh.focus();
   }else if(live()&&!cards.childElementCount)hold();
   else if(live())status.textContent=pending.size?
    "पसंद दर्ज होने की पुष्टि नहीं मिली। स्थिति फिर देखें या वही पसंद फिर भेजें।":
    "कम सामान की स्थिति अभी नहीं खुली। फिर देखें।";
  }
  finally{if(!disposed)setBusy(false);}
 }
 async function read(){
  const rows=await callRpc(list,{p_role:role,p_limit:20});
  if(!Array.isArray(rows)||rows.length>20||!rows.every(row=>validShortage(row,role))||
   new Set(rows.map(row=>row.order_id.toLowerCase())).size!==rows.length)throw Error("Shortage list invalid");
  // Capture only reviewed primitives before yielding to any later session read.
  return rows.map(({order_id,order_number,product_name,expected_units,counted_units,choice_until,status,buyer_choice})=>
   Object.freeze({order_id,order_number,product_name,expected_units,counted_units,choice_until,status,buyer_choice}));
 }
 function hold(){
  clearTimeout(deadlineTimer);cards.replaceChildren();
  status.textContent="कम सामान की ताज़ा जानकारी की पुष्टि नहीं हुई। नई सूची खोलें और फिर जाँचें।";
  refresh.focus();
 }
 async function save(row,value,version,select){
  if(!Object.hasOwn(shortageChoices,value))return;

  const prior=pending.get(row.order_id.toLowerCase());
  if(prior&&prior.request.p_choice!==value){
   status.textContent="पहले भेजी गई पसंद की पुष्टि बाकी है। वही पसंद चुनें।";return;
  }
  const current=()=>live()&&version===generation&&navigator.onLine!==false&&document.visibilityState!=="hidden"&&
   select.isConnected&&select.value===value&&Date.parse(row.choice_until)>Date.now();
  if(!current()||(prior&&!sameShortage(prior.row,row)))return hold();
  let fresh;
  try{
   fresh=(await read()).find(item=>item.order_id===row.order_id);
   if(!await sameActor())return;
  }catch{if(live())hold();return;}
  if(!current()||!sameShortage(fresh,row)||fresh.status!=="CHOICE_PENDING"||resolved.has(row.order_id.toLowerCase()))return hold();
  const request=prior?.request??Object.freeze({p_order:row.order_id,p_request:crypto.randomUUID(),p_choice:value,p_confirmed:true});
  pending.set(row.order_id.toLowerCase(),Object.freeze({request,row}));
  const order=await callRpc(choose,request);
  if(order!==row.order_id)throw Error("Shortage choice result invalid");
  // The exact acknowledgement ends dispatch, even if readback is interrupted.
  if(disposed)return;
  resolved.add(row.order_id.toLowerCase());
  if(version!==generation||!await sameActor()||version!==generation)return;
  cards.replaceChildren();clearTimeout(deadlineTimer);
  const rows=await read();
  if(version!==generation||!await sameActor()||version!==generation)return;
  const saved=rows.find(entry=>entry.order_id===row.order_id);
  if(!sameShortage(saved,row)||saved.buyer_choice!==value)throw Error("Shortage choice readback missing");
  pending.delete(row.order_id.toLowerCase());
  if(!render(rows))return;
  status.textContent="आपकी पसंद सर्वर पर दर्ज हुई।";
 }
 function choiceForm(card,row){
  const form=document.createElement("form"),field=document.createElement("fieldset");
  field.dataset.choiceUntil=row.choice_until;
  field.append(text("legend","अपनी पसंद चुनें"));
  const label=text("label","पसंद"),select=document.createElement("select");
  select.required=true;select.id="shortage-choice-"+row.order_id;label.htmlFor=select.id;
  for(const [value,title] of [["","चुनें"],...Object.entries(shortageChoices)]){
   const option=text("option",title);option.value=value;select.append(option);
  }
  field.append(label,select);
  const checked=makeOrderInput(field,"मैंने अपनी पसंद की पुष्टि की है।",{type:"checkbox",required:""});
  select.addEventListener("change",()=>{checked.checked=false;});
  const button=text("button","पसंद दर्ज करें");button.type="submit";button.className="gs-action";
  field.append(button);form.append(field);card.append(form);
  form.addEventListener("submit",event=>{
   event.preventDefault();
   if(!checked.checked||busy||!live()||navigator.onLine===false||document.visibilityState==="hidden")return;
   const version=generation,value=select.value;
   checked.checked=false;
   if(form.contains(document.activeElement))refresh.focus();
   void run(()=>save(row,value,version,select));
  });
 }
 function render(rows){
  clearTimeout(deadlineTimer);cards.replaceChildren();
  let nextDeadline=Infinity;
  if(!rows.length)cards.append(text("p","अभी कोई मामला नहीं मिला।"));
  for(const row of rows){
   const prior=pending.get(row.order_id.toLowerCase());
   if(prior&&!sameShortage(prior.row,row))return hold();
   if(row.status!=="CHOICE_PENDING")resolved.add(row.order_id.toLowerCase());
   else if(resolved.has(row.order_id.toLowerCase()))return hold();
   if(prior&&row.buyer_choice===prior.request.p_choice)pending.delete(row.order_id.toLowerCase());
   const card=text("article","");card.className="gs-card";card.dataset.shortageOrder=row.order_id;
   card.append(text("h3",row.product_name),text("p","ऑर्डर "+row.order_number),
    text("p","ऑर्डर में "+row.expected_units+" इकाइयाँ · पिकअप पर "+row.counted_units+" गिनी गईं"),text("p",shortageStates[row.status]));
   if(buyer&&row.status==="CHOICE_PENDING"){
    const time=text("time",timeFmt.format(new Date(row.choice_until)));time.dateTime=row.choice_until;
    const detail=text("p","पसंद भेजने की समयसीमा: ");detail.append(time);card.append(detail);
    const limit=Date.parse(row.choice_until);
    if(limit>Date.now()){choiceForm(card,row);nextDeadline=Math.min(nextDeadline,limit);}
    else card.append(text("p","पसंद भेजने से पहले सर्वर की स्थिति फिर देखें।"));
   }
   cards.append(card);
  }
  if(Number.isFinite(nextDeadline)){
   deadlineTimer=setTimeout(()=>{if(live()){setBusy(busy);void run(reload);}},Math.min(2147483647,Math.max(0,nextDeadline-Date.now())));
  }
  return true;
 }
 async function reload(version){
  status.textContent="सर्वर की स्थिति खुल रही है…";
  const rows=await read();
  if(version!==generation||!await sameActor()||version!==generation)return;
  if(!render(rows))return;
  status.textContent=pending.size?"मौजूदा मामले दिख रहे हैं। भेजी गई पसंद की पुष्टि बाकी हो सकती है।":"सर्वर की मौजूदा स्थिति दिख रही है।";
 }
 function dispose(){
  disposed=true;clearTimeout(deadlineTimer);pending.clear();resolved.clear();panel.replaceChildren();
  window.removeEventListener("pagehide",interrupt);
  window.removeEventListener("offline",interrupt);
  document.removeEventListener("visibilitychange",visibility);
 }
 refresh.addEventListener("click",()=>void run(reload));void run(reload);
 return {dispose};
}

const counterDraftStates={
 AWAITING_COUNTER_REVIEW:"मसौदे की समीक्षा बाकी है।",
 COUNTER_REVIEWED:"काउंटर की समीक्षा दर्ज है। खरीदार अपनी पुष्टि अपने खाते से करेंगे।",
 EXPIRED:"मसौदे की समयसीमा खत्म हो गई है।",
 ORDER_PLACED:"खरीदार ने ऑर्डर भेज दिया है।",
};
function utcCounterTime(value){
 if(typeof value!=="string")return null;
 const instant=new Date(/(Z|[+-]\d\d:\d\d)$/.test(value)?value:value+"Z");
 return Number.isFinite(instant.valueOf())?instant:null;
}
export function mountCityCounterDraftReview(panel,{actor,getSession,isCurrent,callRpc}){
 const {read,review}=COUNTER_ASSIST_OPS;
 const live=()=>!disposed&&panel.isConnected&&isCurrent()&&!document.hidden&&navigator.onLine;
 let disposed=false,busy=false,pending=null;
 const search=document.createElement("form"),detail=document.createElement("div");
 const input=makeOrderInput(search,"खरीदार से मिली मसौदे की पहचान",{type:"text",maxlength:"36",autocomplete:"off",spellcheck:"false",required:""});
 const lookup=text("button","मसौदा खोलें");lookup.type="submit";lookup.className="gs-action";
 const status=text("p","");status.setAttribute("role","status");search.append(lookup);
 panel.append(text("h2","काउंटर सहायता"),text("p","खरीदार से केवल मसौदे की पहचान लें। ऑर्डर की अंतिम पुष्टि खरीदार अपने खाते से करेंगे।"),
  search,status,detail);
 async function sameActor(){
  if(!live())return false;
  if(actorOf(await getSession())===actor&&live())return true;
  dispose();return false;
 }
 async function run(task){
  if(busy||!live())return;
  busy=true;lookup.setAttribute("aria-disabled","true");input.readOnly=true;
  try{if(await sameActor())await task();}
  catch{if(live())status.textContent=pending?
   "समीक्षा की पुष्टि नहीं मिली। वही मसौदा खोलकर स्थिति फिर जाँचें।":"यह मसौदा अभी नहीं खुला। पहचान और अपने आवंटन की जाँच करें।";}
  finally{busy=false;if(live()){lookup.removeAttribute("aria-disabled");input.readOnly=false;}}
 }
 async function load(ref,reviewButton){
  const draft=await callRpc(read,{p_draft:ref,p_role:"COUNTER"});
  if(!await sameActor()||input.value.trim()!==ref)return;
  const opens=utcCounterTime(draft?.opens_at),closes=utcCounterTime(draft?.closes_at);
  if(draft?.draft_id!==ref||!Object.hasOwn(counterDraftStates,draft.status)||!safeString(draft.product_name)||
   !safeString(draft.seller_name)||!safeString(draft.pickup_site_name)||!whole(draft.quantity,100)||
   !whole(draft.total_minor,999999999999)||draft.currency!=="INR"||!finiteTime(draft.expires_at)||!opens||!closes||opens>=closes)
   throw Error("Counter draft view invalid");
  const result=text("section","");
  result.append(text("h3",draft.product_name),text("p",draft.seller_name+" · "+draft.quantity+" पैक"),
   text("p","कुल "+rupees.format(draft.total_minor/100)+" · केंद्र "+draft.pickup_site_name),
   text("p",timeFmt.format(opens)+" से "+timeFmt.format(closes)));
  status.textContent=counterDraftStates[draft.status];
  if(reviewButton&&document.activeElement===reviewButton)lookup.focus();
  if(draft.status!=="AWAITING_COUNTER_REVIEW"){if(pending?.p_draft===ref)pending=null;detail.replaceChildren(result);return;}
  const form=document.createElement("form");
  const agree=makeOrderInput(form,"मैंने सामान, मात्रा, कुल दाम और पिकअप का समय खरीदार के साथ जाँचा है।",{type:"checkbox",required:""});
  const confirm=text("button","काउंटर समीक्षा दर्ज करें");confirm.type="submit";confirm.className="gs-action";
  form.addEventListener("submit",event=>{
   event.preventDefault();
   if(!agree.checked||!form.isConnected||busy)return;
   agree.checked=false;confirm.setAttribute("aria-disabled","true");
   void run(async()=>{
    try{
     if(pending&&pending.p_draft!==ref){status.textContent="पहले पिछले मसौदे की समीक्षा की स्थिति जाँचें।";return;}
     pending??={p_draft:ref,p_request:crypto.randomUUID(),p_confirmed:true};
     if(await callRpc(review,pending)!==ref)throw Error("Counter review receipt invalid");
     if(await sameActor())await load(ref,confirm);
    }finally{
     if(live()&&confirm.isConnected){
      confirm.removeAttribute("aria-disabled");
      if(document.activeElement===confirm)lookup.focus();
     }
    }
   });
  });
  form.append(confirm);result.append(form);detail.replaceChildren(result);
 }
 search.addEventListener("submit",event=>{
  event.preventDefault();
  if(busy||!live())return;
  const ref=input.value.trim();
  if(!UUID.test(ref)){status.textContent="सही मसौदा पहचान भरें।";return;}
  detail.replaceChildren();status.textContent="मसौदा सर्वर से खुल रहा है…";void run(()=>load(ref));
 });
 function dispose(){disposed=true;pending=null;panel.replaceChildren();window.removeEventListener("offline",dispose);}
 input.addEventListener("input",()=>{detail.replaceChildren();status.textContent="";});
 window.addEventListener("offline",dispose);
 return {dispose};
}
