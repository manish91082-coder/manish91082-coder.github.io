// Explicit future commercial config only. No public/synthetic-pilot fallback,
// no payment mutations, no customer proof/credentials or local storage.
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SHA=/^[0-9a-f]{64}$/;
const reasons={CHANGE_OF_MIND:"मन बदल गया",WRONG_ITEM:"गलत सामान मिला",DAMAGED:"सामान खराब मिला"};
const conditions={INTACT:"पैक ठीक है",DAMAGED:"पैक या सामान खराब",WRONG_ITEM:"बताए सामान से मेल नहीं",SAFETY_HOLD:"सुरक्षा की अलग जाँच"};
const returnStates={REQUESTED:"वापसी का अनुरोध दर्ज है",UNDER_REVIEW:"जाँच चल रही है",APPROVED:"वापसी स्वीकार, सामान लेना बाकी",REJECTED:"वापसी अस्वीकार; दोबारा जाँच के लिए सहायता लें",PICKUP_PENDING:"सामान लेना बाकी",RECEIVED:"सामान अलग रखा गया; बिक्री के लिए नहीं",REFUND_PENDING:"धनवापसी की पुष्टि बाकी",CLOSED:"वापसी का मामला बंद"};
const refundStates={SEPARATE_FINANCE_REVIEW_REQUIRED:"धनवापसी की अलग जाँच होगी",FINANCE_CONFIRMATION_PENDING:"धनवापसी की सर्वर पुष्टि बाकी",RETURN_CLOSED_CHECK_FINANCE_STATEMENT:"धनवापसी की रसीद अपने हिसाब में देखें",REFUNDED_VERIFIED:"सर्वर पर धनवापसी सत्यापित",REFUND_REVIEW_REQUIRED:"धनवापसी की अलग जाँच बाकी"};
const text=(tag,value)=>{const el=document.createElement(tag);el.textContent=String(value);return el;};
const validText=v=>typeof v==="string"&&v.trim().length>0&&v.length<=300;
const count=(n,min=1,max=100)=>Number.isInteger(n)&&n>=min&&n<=max;
// The return queue projects timestamptz values. Reject date rollover and
// local-time ambiguity before displaying either server eligibility deadline.
function date(value){
 if(typeof value!=="string")return false;
 const parts=/^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/.exec(value);
 if(!parts||parts[1].startsWith("0000")||!Number.isFinite(Date.parse(value)))return false;
 return new Date(parts[1]+"T00:00:00Z").toISOString().slice(0,10)===parts[1];
}
const actor=s=>{const id=s?.user?.id??s?.user_id;return typeof id==="string"&&UUID.test(id)?id.toLowerCase():null;};
const fmt=new Intl.DateTimeFormat("hi-IN",{timeZone:"Asia/Kolkata",dateStyle:"short",timeStyle:"short"});
function operation(role,tab){
 if(["customer","buyer"].includes(role)&&["orders","support"].includes(tab))return "BUYER";
 if(role==="seller"&&tab==="orders")return "REVIEW";
 if((role==="franchise"&&tab==="operations")||(role==="partner"&&tab==="deliveries"))return "RECEIVE";
 return null;
}
export function cityCommercialAftercareEnabled(role,tab,config){
 return config?.enabled===true&&["test","live"].includes(config.mode)&&typeof config.getSession==="function"&&
 typeof config.callRpc==="function"&&operation(role,tab)!==null;
}
const validId=value=>typeof value==="string"&&UUID.test(value);
const known=(labels,value)=>typeof value==="string"&&Object.hasOwn(labels,value);
function validCase(r,max){
 return !!r&&validId(r.return_id)&&known(returnStates,r.status)&&known(reasons,r.reason_code)&&count(r.requested_quantity,1,max)&&
 (r.approved_quantity===null||r.approved_quantity===r.requested_quantity)&&
 (r.received_quantity===null||r.received_quantity===r.approved_quantity)&&known(refundStates,r.refund_state)&&
 (!["REQUESTED","UNDER_REVIEW","REJECTED"].includes(r.status)||r.approved_quantity===null)&&
 (!["APPROVED","PICKUP_PENDING"].includes(r.status)||r.approved_quantity!==null&&r.received_quantity===null)&&
 (!["RECEIVED","REFUND_PENDING"].includes(r.status)||r.received_quantity!==null)&&
 (r.refund_state!=="REFUNDED_VERIFIED"||(r.status==="CLOSED"&&r.received_quantity===r.requested_quantity&&r.received_quantity===r.approved_quantity))&&
 (!Object.hasOwn(r,"approved_return_centre")||r.approved_return_centre===null||validText(r.approved_return_centre));
}
function validReturnBalance(row){
 // 0209 reserves requested packs except rejected cases. A scoped view may
 // omit cases, so never infer extra eligibility from a smaller visible sum.
 let available=row.delivered_quantity;
 for(const item of row.returns){
  if(item.status!=="REJECTED")available-=item.requested_quantity;
  if(["REQUESTED","UNDER_REVIEW","APPROVED","PICKUP_PENDING"].includes(item.status)&&
     (row.can_request_general||row.can_request_wrong_damaged))return false;
 }
 return row.remaining_quantity<=available;
}
function uniqueQueue(rows,op){
 const keys=rows.map(row=>(op==="BUYER"?row.order_id:row.return_id).toLowerCase());
 if(new Set(keys).size!==keys.length)return false;
 if(op!=="BUYER")return true;
 const cases=rows.flatMap(row=>row.returns.map(item=>item.return_id.toLowerCase()));
 return new Set(cases).size===cases.length;
}
function validRow(r,op){
 if(!r||!validId(r.order_id)||!validText(r.order_number)||!validText(r.product_name_snapshot)||!validText(r.location_name))return false;
 if(op==="BUYER")return count(r.delivered_quantity)&&count(r.remaining_quantity,0,r.delivered_quantity)&&date(r.delivered_at)&&
  date(r.general_until)&&date(r.wrong_damaged_until)&&Date.parse(r.delivered_at)<Date.parse(r.general_until)&&
  Date.parse(r.delivered_at)<Date.parse(r.wrong_damaged_until)&&typeof r.can_request_general==="boolean"&&
  typeof r.can_request_wrong_damaged==="boolean"&&(r.remaining_quantity>0||!r.can_request_general&&!r.can_request_wrong_damaged)&&
  Array.isArray(r.returns)&&r.returns.length<=100&&r.returns.every(x=>validCase(x,r.delivered_quantity))&&
  validReturnBalance(r);
 return validId(r.return_id)&&r.status===(op==="REVIEW"?"REQUESTED":"APPROVED")&&count(r.requested_quantity)&&known(reasons,r.reason_code);
}
function staffTerms(row){
 return JSON.stringify([row.order_id,row.return_id,row.order_number,row.product_name_snapshot,
  row.location_name,row.requested_quantity,row.reason_code,row.status]);
}
function buyerTerms(row){
 const cases=row.returns.map(item=>[item.return_id,item.status,item.reason_code,item.requested_quantity,
  item.approved_quantity,item.received_quantity,item.refund_state,item.approved_return_centre]);
 return JSON.stringify([row.order_id,row.order_number,row.product_name_snapshot,row.location_name,
  row.delivered_quantity,row.remaining_quantity,row.delivered_at,row.general_until,row.wrong_damaged_until,
  row.can_request_general,row.can_request_wrong_damaged,cases]);
}
function eligibleReturn(row,fields){
 if(!row||!count(fields.quantity,1,row.remaining_quantity))return false;
 // A device clock can veto an expired window. Only the server authorizes a return.
 const general=fields.reason==="CHANGE_OF_MIND";
 return (general?row.can_request_general:row.can_request_wrong_damaged)&&
  Date.now()<=Date.parse(general?row.general_until:row.wrong_damaged_until);
}
function field(label,input){const wrapper=text("label",label);wrapper.append(input);return wrapper;}
function input(name,type="text"){
 const e=document.createElement("input");e.name=name;e.type=type;e.required=true;e.autocomplete="off";return e;
}
function select(name,options){
 const e=document.createElement("select");e.name=name;e.required=true;
 for(const [value,label] of Object.entries(options)){const o=text("option",label);o.value=value;e.append(o);}
 return e;
}
function details(card,rows){const dl=document.createElement("dl");for(const [label,value] of rows)dl.append(text("dt",label),text("dd",value));card.append(dl);}
export function mountCityCommercialAftercare(panel,role,tab,config){
 panel.replaceChildren();
 if(!cityCommercialAftercareEnabled(role,tab,config))return {dispose(){panel.replaceChildren();}};
 const op=operation(role,tab);let busy=false,generation=0,disposed=false,ownerActor=null;const pendingBuyer=new Map(),acknowledgedReceipts=new Set();
 let foreground=0;
 const leave=()=>{foreground++;};
 const visibility=()=>{if(document.hidden)leave();};
 const pendingStaff=new Map(),approved=new Set();
 const receiptKey=(who,row)=>who+":"+row.return_id.toLowerCase();
 const receiptAcknowledged=(who,row)=>op==="RECEIVE"&&acknowledgedReceipts.has(receiptKey(who,row));
 panel.append(text("h3",op==="BUYER"?"सामान वापसी और मदद":op==="REVIEW"?"वापसी की समीक्षा":"वापस आया माल अलग रखें"));
 panel.append(text("p",config.mode==="test"?"व्यावसायिक वापसी की सुरक्षित परीक्षण प्रक्रिया। वास्तविक धनवापसी या बिक्री योग्य स्टॉक जारी नहीं किया जाता।":
  "वापसी की मंज़ूरी और सामान मिलना अलग चरण हैं। धनवापसी की पुष्टि अपने हिसाब में सर्वर से ही मिलेगी।"));
 if(op==="BUYER")panel.append(text("p",config.richAftercareReadOnly===true?"यह केवल पुराने अनुरोध की स्थिति है। नया वापसी अनुरोध अभी उपलब्ध नहीं।":"फोटो न होने पर भी वापसी का अनुरोध कर सकते हैं। यदि समय या कारण पर अलग जाँच चाहिए तो मदद लें।"));
 const refresh=text("button","वापसी के रिकॉर्ड फिर देखें");refresh.type="button";refresh.className="gs-action";refresh.dataset.aftercareRefresh="";
 const status=text("p","");status.role="status";status.setAttribute("aria-live","polite");
 const rows=document.createElement("div");rows.className="gs-grid";
 panel.append(refresh,status,rows);
 function setBusy(value){
  busy=value;
  if(disposed)return;
  if(value)refresh.setAttribute("aria-disabled","true");
  else refresh.removeAttribute("aria-disabled");
 }
 const active=g=>!disposed&&panel.isConnected&&generation===g;
 const clear=()=>rows.replaceChildren();
 async function verify(expected){const who=actor(await config.getSession(true));if(op==="BUYER"&&who!==ownerActor){pendingBuyer.clear();ownerActor=who;}if(!who||expected&&who!==expected)throw Error("scope changed");return who;}
 function fail(){clear();status.textContent="वापसी का रिकॉर्ड नहीं खुला। अनुमति या कनेक्शन जाँचें। मदद लेने का विकल्प खुला रखें।";}
 function validateQueue(data,who){
   if(data?.operation!==op||data.mode!==config.mode||typeof data.actor_id!=="string"||data.actor_id.toLowerCase()!==who||
    !Array.isArray(data.rows)||data.rows.length>20||!data.rows.every(r=>validRow(r,op))||
    !uniqueQueue(data.rows,op))throw Error("queue invalid");
 }
 async function load(){
  if(busy||disposed)return;setBusy(true);const g=++generation;clear();status.textContent="सर्वर से वापसी के रिकॉर्ड खुल रहे हैं…";
  try{
   const who=await verify();if(!active(g))return;
   const data=await config.callRpc("list_my_city_commercial_return_work",{p_operation:op,p_limit:20});
   await verify(who);if(!active(g))return;
   validateQueue(data,who);
   if(op==="BUYER")for(const row of data.rows){const pending=pendingBuyer.get(row.order_id.toLowerCase());if(!pending)continue;const found=row.returns.find(x=>x.return_id.toLowerCase()===pending.p_return_id.toLowerCase());if(found){if(found.requested_quantity!==pending.p_quantity||found.reason_code!==pending.p_reason_code)throw Error("return readback mismatch");pendingBuyer.delete(row.order_id.toLowerCase());}}
   if(!data.rows.length)rows.append(text("p",op==="BUYER"?"अभी कोई अधिकृत वापसी रिकॉर्ड नहीं मिला। पुराना ऑर्डर या समस्या होने पर मदद लें।":"अभी आपके लिए कोई अधिकृत वापसी का काम नहीं।"));
   for(const row of data.rows)render(row,who,g);
   if(op!=="BUYER"&&[...pendingStaff.keys()].some(key=>key.startsWith(who+":")&&!data.rows.some(row=>receiptKey(who,row)===key))){
    rows.append(text("p","पिछले काम की पुष्टि बाकी है। सूची में न दिखना सफलता की पुष्टि नहीं है। सहायता लें।"));
   }
   if(op==="BUYER"&&pendingBuyer.size&&!data.rows.some(r=>pendingBuyer.has(r.order_id.toLowerCase())))rows.append(text("p","पिछले वापसी अनुरोध का प्रमाण इस सीमित सूची में नहीं मिला। स्थिति फिर जाँचें; नया अनुरोध अनुमान से न भेजें।"));
   status.textContent=data.rows.some(row=>receiptAcknowledged(who,row))
    ?"प्राप्ति सर्वर पर दर्ज हुई। कार्यसूची का मिलान बाकी है। फिर देखें।"
    :"सर्वर के वर्तमान वापसी रिकॉर्ड दिख रहे हैं।";
  }catch{if(active(g))fail();}finally{setBusy(false);}
 }
 function render(source,who,g){
  const row={...source};
  const terms=op==="BUYER"?buyerTerms(row):staffTerms(row);
  const staffKey=op==="BUYER"?null:receiptKey(who,row);
  let frozenStaff=pendingStaff.get(staffKey);
  const general=op==="BUYER"&&eligibleReturn(row,{reason:"CHANGE_OF_MIND",quantity:1});
  const damaged=op==="BUYER"&&eligibleReturn(row,{reason:"WRONG_ITEM",quantity:1});
  const orderKey=row.order_id.toLowerCase();let frozenBuyer=op==="BUYER"?pendingBuyer.get(orderKey):null;
  const card=document.createElement("article");card.className="gs-card";card.dataset.aftercareOrder=row.order_id;if(row.return_id)card.dataset.aftercareReturn=row.return_id;
  card.append(text("h4",row.product_name_snapshot));
  if(approved.has(staffKey)||frozenStaff&&frozenStaff.terms!==terms){
   card.append(text("p",approved.has(staffKey)?"वापसी मंज़ूर हो चुकी है। दोबारा मंज़ूरी न दें। कार्यसूची फिर देखें।":
    "पहले अनुरोध की पुष्टि बाकी है और विवरण बदल गया है। नया अनुरोध न भेजें। सहायता लें।"));
   rows.append(card);return;
  }
  if(receiptAcknowledged(who,row)){
   details(card,[["ऑर्डर",row.order_number],["वापसी केंद्र",row.location_name]]);
   card.append(text("p","प्राप्ति फिर दर्ज न करें। सामान अलग रखें। धनवापसी की अलग जाँच होगी।"));
   rows.append(card);
   return;
  }
  details(card,[["ऑर्डर",row.order_number],[op==="BUYER"?"मूल पिकअप केंद्र":"वापसी केंद्र",row.location_name],...(op==="BUYER"?[["मिले पैक",row.delivered_quantity],["बाकी लौटाने योग्य पैक",row.remaining_quantity],
   ["सामान्य अनुरोध तक",fmt.format(new Date(row.general_until))],["गलत/खराब सामान अनुरोध तक",fmt.format(new Date(row.wrong_damaged_until))]]:
   [["अनुरोधित पैक",row.requested_quantity],["कारण",reasons[row.reason_code]],["स्थिति",returnStates[row.status]]])]);
  if(op==="BUYER"){
   for(const item of row.returns){
    const record=document.createElement("section");record.dataset.aftercareCase=item.return_id;
    record.append(text("h5",returnStates[item.status]));
    details(record,[["कारण",reasons[item.reason_code]],["अनुरोधित पैक",item.requested_quantity],["स्वीकृत पैक",item.approved_quantity??"जाँच बाकी"],
     ["वापस मिले पैक",item.received_quantity??"मिलना बाकी"],["धनवापसी",refundStates[item.refund_state]]]);
    if(item.received_quantity===null&&["REQUESTED","UNDER_REVIEW","APPROVED","PICKUP_PENDING"].includes(item.status)){
     record.append(text("p","सामान मिलने और मात्रा की जाँच के बाद धनवापसी की समीक्षा होगी।"));
    }
    if(["APPROVED","PICKUP_PENDING"].includes(item.status)){
     if(item.approved_return_centre)details(record,[["स्वीकृत वापसी केंद्र",item.approved_return_centre],["केंद्र पर वापसी शुल्क","₹0"]]);
     else record.append(text("p","वापसी केंद्र की पुष्टि बाकी है। पुष्टि मिलने तक सामान लेकर न जाएँ।"));
    }
    card.append(record);
   }
   if(general||damaged){
    card.append(text("p","पात्र वापसी के लिए स्वीकृत केंद्र पर कोई शुल्क नहीं है। धनवापसी की राशि की पुष्टि अलग से होगी।"));
   }
   if(!frozenBuyer&&!general&&!damaged){card.append(text("p","नया अनुरोध अभी सर्वर से उपलब्ध नहीं। समस्या हो तो मदद लें।"));rows.append(card);return;}
  }
  const serverStaffEvidence=config.mode==="test"&&config.richAftercareUi===true&&config.reviewedTestStaffEvidence===true&&op!=="BUYER";
  if(config.richAftercareReadOnly===true||(config.richAftercareUi===true&&op!=="BUYER"&&!serverStaffEvidence)){card.append(text("p","यह केवल अधिकृत वापसी की स्थिति है। नया भौतिक प्रमाण या वित्त मंज़ूरी यहाँ उपलब्ध नहीं।"));rows.append(card);return;}
  const form=document.createElement("form");form.className="gs-review-form";const fs=document.createElement("fieldset");form.append(fs);
  fs.append(text("legend",op==="BUYER"?"वापसी का अनुरोध":op==="REVIEW"?"वापसी स्वीकार करने से पहले जाँच":"वास्तविक वापस मिला सामान"));
  const qty=input("quantity","number");qty.min="1";qty.max=String(op==="BUYER"?(frozenBuyer?frozenBuyer.p_quantity:row.remaining_quantity):100);qty.step="1";qty.inputMode="numeric";
  if(op==="REVIEW"){qty.value=String(row.requested_quantity);qty.readOnly=true;}
  fs.append(field(op==="RECEIVE"?"वास्तव में गिने पैक":"पैक की संख्या",qty));
  let reason=null,note=null,evidence=null,condition=null,retry=null,buyerConsent=null,staffConsent=null;
  if(op==="BUYER"){
   const options={};if(general)options.CHANGE_OF_MIND=reasons.CHANGE_OF_MIND;
   if(damaged){options.WRONG_ITEM=reasons.WRONG_ITEM;options.DAMAGED=reasons.DAMAGED;}if(frozenBuyer)options[frozenBuyer.p_reason_code]=reasons[frozenBuyer.p_reason_code];
   reason=select("reason",options);fs.append(field("वापसी का कारण",reason));
   note=document.createElement("textarea");note.name="note";note.maxLength=240;note.rows=2;fs.append(field("अतिरिक्त जानकारी (चाहें तो)",note),text("p","फोटो या निजी नंबर देना आवश्यक नहीं है।"));
  }else{
   if(serverStaffEvidence){fs.append(text("p","जाँच प्रमाण स्वतंत्र अधिकृत सर्वर समीक्षा से मिलेगा।"));}else{evidence=input("evidence");evidence.maxLength=64;evidence.minLength=64;evidence.pattern="[0-9a-f]{64}";evidence.spellcheck=false;evidence.autocapitalize="none";fs.append(field("जाँच प्रमाण का 64-अक्षर SHA-256",evidence));}
   if(op==="RECEIVE"){
    condition=select("condition",conditions);fs.append(field("वापस मिले सामान की हालत",condition),text("p","गिनती अलग हो तो सामान बिक्री में न रखें। अलग जाँच के लिए सहायता लें। इस काम से स्टॉक बिक्री योग्य या पैसा वापस नहीं होता।"));
   }
  }
  const check=input("confirmed","checkbox"),label=document.createElement("label");
  label.append(check,document.createTextNode(op==="BUYER"?" मैंने कारण और पैक की संख्या जाँची है।":op==="REVIEW"?" मैंने लौटाने की अनुमति और मात्रा जाँची है।":" मैंने सामने मौजूद सामान गिना, उसकी हालत और प्रमाण जाँचा और इसे अलग रखा है।"));
  const button=text("button",op==="BUYER"?"वापसी का अनुरोध भेजें":op==="REVIEW"?"वापसी मंज़ूर करें":"वापस मिला सामान अलग दर्ज करें");button.type="submit";button.className="gs-action";
  const local=text("p","");local.role="status";fs.append(label,button,local);
  const lockBuyer=()=>{if(!frozenBuyer)return;qty.value=String(frozenBuyer.p_quantity);reason.value=frozenBuyer.p_reason_code;note.value=frozenBuyer.p_note??"";qty.disabled=true;reason.disabled=true;note.disabled=true;if(config.richAftercareUi===true)button.textContent="इसी वापसी अनुरोध को फिर भेजें";};
  const pendingNotice="पिछले वापसी अनुरोध की पुष्टि बाकी। केवल वही विवरण दोबारा पुष्टि करें या वर्तमान रिकॉर्ड फिर जाँचें।";
  const consentNotice="पैक संख्या, कारण या अतिरिक्त जानकारी बदली है। फिर पुष्टि करें।";
  const buyerFields=()=>({quantity:qty.valueAsNumber,reason:reason.value,note:note.value.trim()||null});
  const captureBuyerConsent=()=>{if(op!=="BUYER")return;buyerConsent=null;if(!check.checked)return;const fields=buyerFields();if(count(fields.quantity,1,frozenBuyer?frozenBuyer.p_quantity:row.remaining_quantity)&&Object.hasOwn(reasons,fields.reason)&&(fields.note===null||fields.note.length<=240))buyerConsent=Object.freeze(fields);};
  const staffFields=()=>({quantity:qty.valueAsNumber,condition:condition?.value,evidence:evidence?.value.trim()});
  const staffConsentCurrent=()=>{
   const fields=staffFields();
   return check.checked&&staffConsent&&Object.keys(fields).every(key=>fields[key]===staffConsent[key]);
  };
  function askForStaffConsent(){
   check.checked=false;staffConsent=null;
   local.textContent="गिनती, हालत या प्रमाण बदला है। सामान अलग रखें और फिर पुष्टि करें।";
  }
  for(const event of ["input","change"])check.addEventListener(event,op==="BUYER"?captureBuyerConsent:()=>{
   staffConsent=check.checked?staffFields():null;
  });
  function lockStaff(){
   qty.value=String(frozenStaff.args.p_quantity);qty.readOnly=true;
   if(condition){condition.value=frozenStaff.args.p_condition;condition.disabled=true;}
   if(evidence){evidence.value=frozenStaff.args.p_evidence_sha256;evidence.readOnly=true;}
   retry=frozenStaff.args.p_request_id;
  }
  if(frozenStaff){lockStaff();local.textContent=pendingNotice;}
  if(frozenBuyer){lockBuyer();local.textContent=pendingNotice;}
  const edit=e=>{if(e.target===check)return;check.checked=false;buyerConsent=null;staffConsent=null;if(frozenStaff){lockStaff();local.textContent=pendingNotice;}else if(frozenBuyer){lockBuyer();local.textContent=pendingNotice;}else{retry=null;local.textContent="";}};
  for(const event of ["input","change"])form.addEventListener(event,edit);
  form.addEventListener("submit",async e=>{
   e.preventDefault();if(busy||!active(g)||!check.checked||document.hidden||!navigator.onLine)return;
   const gesture=foreground,consent=op==="BUYER"?buyerConsent:staffConsent;
   const n=qty.valueAsNumber;
   if(op!=="BUYER"&&!staffConsentCurrent()){askForStaffConsent();return;}
   if(op==="BUYER"){const fields=buyerFields();if(!buyerConsent||fields.quantity!==buyerConsent.quantity||fields.reason!==buyerConsent.reason||fields.note!==buyerConsent.note){check.checked=false;buyerConsent=null;lockBuyer();local.textContent=consentNotice;return;}}
   if(frozenBuyer&&(n!==frozenBuyer.p_quantity||reason.value!==frozenBuyer.p_reason_code||(note.value.trim()||null)!==frozenBuyer.p_note)){check.checked=false;buyerConsent=null;lockBuyer();local.textContent=pendingNotice;return;}
   if(!frozenBuyer&&!count(n,1,op==="BUYER"?row.remaining_quantity:100)){local.textContent="सही पैक संख्या दें।";return;}
   if(op!=="BUYER"&&n!==row.requested_quantity){check.checked=false;local.textContent="गिनती स्वीकृत मात्रा से अलग है। माल अलग रखें और सहायता से जाँच कराएँ।";return;}
   if(evidence&&!SHA.test(evidence.value.trim())){local.textContent="सही 64-अक्षर जाँच प्रमाण दें।";return;}
   if(!retry)retry=crypto.randomUUID();
   let method,args,expected;
   if(op==="BUYER"){method="request_my_city_commercial_return";args=frozenBuyer??{p_order_id:row.order_id,p_return_id:retry,p_quantity:n,p_reason_code:reason.value,p_note:note.value.trim()||null,p_confirmed:true};expected=args.p_return_id;}
   else if(op==="REVIEW"){method="approve_city_commercial_return";expected=row.return_id;args={p_order_id:row.order_id,p_return_id:row.return_id,p_request_id:retry,p_quantity:n,...(serverStaffEvidence?{}:{p_evidence_sha256:evidence.value.trim()}),p_confirmed:true};}
   else {method="receive_city_commercial_return";expected=row.return_id;args={p_order_id:row.order_id,p_return_id:row.return_id,p_request_id:retry,p_quantity:n,p_condition:condition.value,...(serverStaffEvidence?{}:{p_evidence_sha256:evidence.value.trim()}),p_confirmed:true};}
   const moveFocus=form.contains(document.activeElement);
   setBusy(true);fs.disabled=true;
   if(moveFocus)refresh.focus();
   try{
    const present=()=>active(g)&&!document.hidden&&navigator.onLine&&gesture===foreground;
    if(!frozenBuyer&&!frozenStaff){
     let current;
     try{
      await verify(who);
      if(present()){
       const data=await config.callRpc("list_my_city_commercial_return_work",{p_operation:op,p_limit:20});
       if(present()){
        await verify(who);
        validateQueue(data,who);
        current=data.rows.find(item=>item.order_id===row.order_id&&(op==="BUYER"||item.return_id===row.return_id));
       }
      }
     }catch{ /* Never mark a failed preflight as an uncertain submission. */ }
     if(!active(g))return;
     const matches=current&&(op==="BUYER"?eligibleReturn(current,consent)&&buyerTerms(current)===terms:staffTerms(current)===terms);
     if(!present()||!matches){
      generation++;clear();
      status.textContent=op!=="BUYER"?"काम की पुष्टि नहीं मिली। अनुरोध नहीं भेजा गया। रिकॉर्ड फिर देखें।":"वापसी की ताज़ा पात्रता की पुष्टि नहीं मिली। अनुरोध नहीं भेजा गया। रिकॉर्ड फिर देखें।";
      if(!document.hidden)refresh.focus();
      return;
     }
    }else{
     await verify(who);if(!active(g))return;
     if(!present()){
      check.checked=false;staffConsent=null;buyerConsent=null;
      local.textContent="यह अनुरोध नहीं भेजा गया। विवरण देखकर फिर पुष्टि करें।";
      return;
     }
    }
    if(op!=="BUYER"&&(consent!==staffConsent||!staffConsentCurrent())){askForStaffConsent();return;}
    if(op==="BUYER"){
     const fields=buyerFields();
     if(!check.checked||consent!==buyerConsent||fields.quantity!==consent.quantity||
        fields.reason!==consent.reason||fields.note!==consent.note){
      check.checked=false;buyerConsent=null;lockBuyer();local.textContent=consentNotice;return;
     }
    }
    if(op==="BUYER"&&!frozenBuyer){frozenBuyer=Object.freeze({...args});pendingBuyer.set(orderKey,frozenBuyer);lockBuyer();}
    if(op!=="BUYER"){
     if(frozenStaff&&JSON.stringify(args)!==JSON.stringify(frozenStaff.args)){
      lockStaff();askForStaffConsent();return;
     }
     if(!frozenStaff){
      frozenStaff={terms,args:Object.freeze({...args})};
      pendingStaff.set(staffKey,frozenStaff);lockStaff();
     }
     args=frozenStaff.args;
    }
    const saved=await config.callRpc(method,args);await verify(who);if(!active(g))return;
    if(typeof saved!=="string"||saved.toLowerCase()!==expected.toLowerCase())throw Error("result invalid");
    if(op!=="BUYER")pendingStaff.delete(staffKey);
    if(op==="REVIEW")approved.add(staffKey);
    if(op==="RECEIVE")acknowledgedReceipts.add(receiptKey(who,row));
    setBusy(false);await load();
    if(active(g+1)&&status.textContent==="सर्वर के वर्तमान वापसी रिकॉर्ड दिख रहे हैं।")status.textContent=op==="BUYER"&&pendingBuyer.has(orderKey)?pendingNotice:"काम सर्वर पर दर्ज हुआ। नया वापसी रिकॉर्ड ऊपर है।";
   }catch{
    if(active(g)){try{await verify(who);}catch{fail();return;}check.checked=false;buyerConsent=null;staffConsent=null;if(frozenBuyer){lockBuyer();local.textContent="सर्वर की पुष्टि नहीं मिली। "+pendingNotice;}else local.textContent="सर्वर की पुष्टि नहीं मिली। वही विवरण फिर जाँचें और दोबारा पुष्टि करें, या नया रिकॉर्ड खोलें।";}
   }finally{setBusy(false);fs.disabled=false;}
  });
  card.append(form);rows.append(card);
 }
 function sessionChanged(){
  generation++;pendingBuyer.clear();pendingStaff.clear();approved.clear();acknowledgedReceipts.clear();ownerActor=null;clear();
  status.textContent="खाता या सत्र बदल गया। अपने खाते के वापसी रिकॉर्ड फिर देखें।";
 }
 window.addEventListener("offline",leave);
 window.addEventListener("pagehide",leave);
 document.addEventListener("visibilitychange",visibility);
 window.addEventListener("gramsetu:staging-session-changed",sessionChanged);
 refresh.addEventListener("click",load);void load();
 return {dispose(){disposed=true;generation++;pendingBuyer.clear();pendingStaff.clear();approved.clear();acknowledgedReceipts.clear();ownerActor=null;clear();window.removeEventListener("offline",leave);window.removeEventListener("pagehide",leave);document.removeEventListener("visibilitychange",visibility);window.removeEventListener("gramsetu:staging-session-changed",sessionChanged);panel.replaceChildren();}};
}
