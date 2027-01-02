// Commercial inventory dashboard, explicit reviewed runtime only.
// Does not authorize/title/purchase/pay/restock; existing 0145 is the only writer.
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i,SHA=/^[0-9a-f]{64}$/;
const lotStates={AVAILABLE:"बैच उपलब्ध रिकॉर्ड",QUARANTINE:"जाँच के लिए अलग",RESERVED:"रखा हुआ बैच",RECALLED:"सुरक्षा रोक",EXPIRED:"समय सीमा समाप्त",CLOSED:"बैच बंद"};
const saleStates={CURRENT_OFFER_VERIFIED:"इस समय सूची और बैच की सर्वर जाँच पास; ऑर्डर पर फिर जाँच होगी",OFFER_REVIEW_REQUIRED:"बिक्री की पुष्टि बाकी — सिर्फ़ स्टॉक रिकॉर्ड",CUSTODY_ONLY_NO_SALE_AUTHORITY:"केवल माल रखने/सौंपने की जिम्मेदारी — बिक्री का अधिकार नहीं"};
const historyStates={IN_TRANSIT:"रास्ते में — प्राप्ति बाकी",SHORT_QUARANTINE:"मात्रा कम — अलग रखा माल",RECEIVED_AVAILABLE_RECORD:"प्राप्ति दर्ज — बिक्री की अलग जाँच",RECEIVED_QUARANTINE:"अलग रखा माल — बिक्री नहीं"};
const el=(tag,value)=>{const e=document.createElement(tag);e.textContent=String(value);return e;};
const validText=v=>typeof v==="string"&&v.trim()&&v.length<=300;
const qty=(n,min=0,max=100000000)=>typeof n==="number"&&Number.isFinite(n)&&n>=min&&n<=max&&Math.abs(n*1000-Math.round(n*1000))<0.00001;
const numberFmt=new Intl.NumberFormat("hi-IN",{maximumFractionDigits:3});
const fmt=n=>numberFmt.format(n);
const lotDateFmt=new Intl.DateTimeFormat("hi-IN",{dateStyle:"medium",timeZone:"UTC"});
// Retain ambiguous requests through refresh and remount of this app instance.
const dispatchAttempts=new WeakMap();
const receiptAttempts=new WeakMap();
const actor=s=>{const id=s?.user?.id??s?.user_id;return typeof id==="string"&&UUID.test(id)?id.toLowerCase():null;};
function roleTab(role,tab){return (role==="seller"&&tab==="inventory")||(role==="franchise"&&["operations","inventory"].includes(tab))||(role==="partner"&&["deliveries","tasks"].includes(tab))||(role==="distributor"&&["inventory","operations"].includes(tab));}
export function cityCommercialStockEnabled(role,tab,config){
 return config?.enabled===true&&["test","live"].includes(config.mode)&&typeof config.getSession==="function"&&typeof config.callRpc==="function"&&roleTab(role,tab);
}
function validLot(r){return r&&typeof r.lot_id==="string"&&UUID.test(r.lot_id)&&["OWNER","CUSTODY"].includes(r.view_scope)&&["FRANCHISE_TITLE_OWNED","ORIGINAL_OWNER"].includes(r.ownership_model)&&
 [r.lot_code,r.product_name,r.sku_code,r.owner_name,r.location_name].every(validText)&&Object.hasOwn(lotStates,r.lot_status)&&Object.hasOwn(saleStates,r.sale_scope_status)&&
 [r.quantity_received,r.recorded_available_quantity,r.reviewable_available_quantity,r.active_held_quantity,r.expired_unreleased_quantity,r.title_out_quantity].every(n=>qty(n))&&
 r.reviewable_available_quantity<=r.recorded_available_quantity&&(r.lot_status==="AVAILABLE"||r.reviewable_available_quantity===0)&&
 (r.sale_scope_status!=="CURRENT_OFFER_VERIFIED"||r.view_scope==="OWNER"&&r.reviewable_available_quantity>0)&&
 (r.view_scope!=="CUSTODY"||r.sale_scope_status==="CUSTODY_ONLY_NO_SALE_AUTHORITY")&&(r.expires_on===null||/^\d{4}-\d{2}-\d{2}$/.test(r.expires_on));}
function validWork(r,direction){return r&&UUID.test(r.route_id)&&[r.lot_code,r.product_name,r.owner_name,r.source_site,r.destination_site].every(validText)&&qty(r.quantity,0.001)&&
 (direction==="DISPATCH"?r.status==="DISPATCH_READY"&&UUID.test(r.source_lot_id)&&r.transfer_id===null:r.status==="RECEIPT_REQUIRED"&&UUID.test(r.transfer_id)&&r.source_lot_id===null);}
const sameQty=(a,b)=>Math.round(a*1000)===Math.round(b*1000);
const receiptHistoryStates={AVAILABLE:"RECEIVED_AVAILABLE_RECORD",QUARANTINE:"RECEIVED_QUARANTINE",SHORT_QUARANTINE:"SHORT_QUARANTINE"};
function matchesReceipt(row,receipt){
 return row.transfer_id===receipt.transfer_id&&row.status===receiptHistoryStates[receipt.status]&&
  sameQty(row.received_quantity,receipt.received_quantity)&&sameQty(row.missing_quantity,receipt.missing_quantity);
}
function sameReceiptWork(row,attempt){
 return row.route_id===attempt.routeId&&sameQty(row.quantity,attempt.dispatchedQuantity);
}
function matchesReceiptAttempt(row,attempt){
 const {args,dispatchedQuantity}=attempt;
 return sameQty(row.dispatched_quantity,dispatchedQuantity)&&
  sameQty(row.received_quantity,args.p_received_quantity)&&
  (row.status!=="RECEIVED_AVAILABLE_RECORD"||args.p_received_intact);
}
function validHistory(row){
 if(!row||!UUID.test(row.transfer_id)||![row.product_name,row.owner_name,row.source_site,row.destination_site].every(validText)||
  !Object.hasOwn(historyStates,row.status)||!qty(row.dispatched_quantity,0.001)||!qty(row.received_quantity)||!qty(row.missing_quantity))return false;
 if(row.status==="IN_TRANSIT")return row.received_quantity===0&&row.missing_quantity===0;
 if(!sameQty(row.received_quantity+row.missing_quantity,row.dispatched_quantity))return false;
 return row.status==="SHORT_QUARANTINE"?row.missing_quantity>0:row.missing_quantity===0;
}
function detail(card,items){const dl=document.createElement("dl");for(const [k,v] of items)dl.append(el("dt",k),el("dd",v));card.append(dl);}
function field(text,input){const label=el("label",text);label.append(input);return label;}
function input(name,type){const r=document.createElement("input");r.name=name;r.type=type;r.required=true;r.autocomplete="off";return r;}
export function mountCityCommercialStock(panel,role,tab,config){
 panel.replaceChildren();
 if(!cityCommercialStockEnabled(role,tab,config))return {dispose(){panel.replaceChildren();}};
 let busy=false,generation=0,disposed=false;
 const pendingDispatches=dispatchAttempts.get(config)??new Map();
 dispatchAttempts.set(config,pendingDispatches);
 const pendingReceipts=receiptAttempts.get(config)??new Map();
 receiptAttempts.set(config,pendingReceipts);
 panel.append(el("h3","माल का हिसाब और आवाजाही"),el("p",config.mode==="test"?"व्यावसायिक स्टॉक प्रक्रिया का सुरक्षित परीक्षण। वास्तविक खरीद, पैसा या स्वामित्व बदलना यहाँ उपलब्ध नहीं।":"माल की जगह बदलने से मालिक नहीं बदलता। नया स्टॉक, खरीद, भुगतान या स्वामित्व बदलना यहाँ उपलब्ध नहीं।"));
 panel.append(el("p","प्राप्त मात्रा पुराना दर्ज रिकॉर्ड है, सामने रखे माल की नई गिनती नहीं। बिक्री के लिए हर ऑर्डर की अलग जाँच होगी।"));
 const refresh=el("button","स्टॉक फिर देखें");refresh.type="button";refresh.className="gs-action";refresh.dataset.commercialStockRefresh="";
 const status=el("p","");status.role="status";status.setAttribute("aria-live","polite");
 const content=document.createElement("div");content.className="gs-grid";panel.append(refresh,status,content);
 const active=g=>!disposed&&panel.isConnected&&generation===g;
 const clear=()=>content.replaceChildren();
 function setBusy(value){
  busy=value;
  if(disposed)return;
  for(const name of ["aria-disabled","aria-busy"]){
   if(value)refresh.setAttribute(name,"true");
   else refresh.removeAttribute(name);
  }
 }
 async function verify(expected){const who=actor(await config.getSession(true));if(!who||expected&&who!==expected)throw Error("scope changed");return who;}
 function fail(){clear();status.textContent="स्टॉक की मौजूदा मात्रा की पुष्टि नहीं हुई। अनुमति या कनेक्शन जाँचकर स्टॉक फिर देखें।";}
 async function load(){
  if(busy||disposed)return;
  setBusy(true);
  const g=++generation;clear();status.textContent="सर्वर से स्टॉक रिकॉर्ड खुल रहे हैं…";
  try{
   const who=await verify(),data=await config.callRpc("list_my_city_commercial_stock_dashboard",{p_limit:20});
   await verify(who);if(!active(g))return;
   if(data?.mode!==config.mode||typeof data.actor_id!=="string"||data.actor_id.toLowerCase()!==who||
    !["lots","dispatch","receive","history"].every(k=>Array.isArray(data[k])&&data[k].length<=20)||
    !data.lots.every(validLot)||!data.dispatch.every(r=>validWork(r,"DISPATCH"))||!data.receive.every(r=>validWork(r,"RECEIVE"))||!data.history.every(validHistory)||
    new Set(data.lots.map(r=>r.lot_id.toLowerCase())).size!==data.lots.length||
    new Set(data.dispatch.map(r=>r.route_id+":"+r.source_lot_id)).size!==data.dispatch.length||
    new Set(data.receive.map(r=>r.transfer_id)).size!==data.receive.length||
    new Set(data.history.map(r=>r.transfer_id)).size!==data.history.length)throw Error("invalid stock scope");
   for(const [key,pending] of pendingDispatches){
    if(pending.who===who&&!pending.sending&&data.history.some(row=>
     row.transfer_id===pending.args.p_transfer_id&&sameQty(row.dispatched_quantity,pending.args.p_quantity))){
     pendingDispatches.delete(key);
    }
   }
   for(const [key,pending] of pendingReceipts){
    if(pending.who!==who||pending.settled||pending.sending)continue;
    const transferId=pending.args.p_transfer_id;
    const finalRecord=data.history.find(row=>row.transfer_id===transferId&&row.status!=="IN_TRANSIT");
    if(finalRecord){
     const matches=pending.receipt?matchesReceipt(finalRecord,pending.receipt):matchesReceiptAttempt(finalRecord,pending);
     if(matches)pendingReceipts.set(key,{who,settled:true});
     else pending.historyConflict=true;
    }else if(data.receive.some(row=>row.transfer_id===transferId&&sameReceiptWork(row,pending))){
     pending.awaitingQueue=false;
    }
   }
   const receive=data.receive.filter(work=>{
    const pending=pendingReceipts.get(who+":"+work.transfer_id);
    return pending?!pending.settled:!data.history.some(row=>row.transfer_id===work.transfer_id&&row.status!=="IN_TRANSIT");
   });
   const sections=[
    ["lots","मेरे अधिकृत स्टॉक रिकॉर्ड","इस खाते में कोई अधिकृत स्टॉक बैच नहीं मिला।"],
    ["dispatch","माल भेजना","भेजने के लिए कोई अधिकृत काम नहीं मिला।"],
    ["receive","माल प्राप्त करना","प्राप्ति दर्ज करने के लिए कोई अधिकृत काम नहीं मिला।"],
    ["history","आवाजाही का दर्ज रिकॉर्ड","इस खाते में आवाजाही का कोई अधिकृत रिकॉर्ड नहीं मिला।"]
   ];
   for(const [key,label,empty] of sections){
    const region=document.createElement("section");region.dataset.commercialStockSection=key;region.append(el("h4",label));
    const rows=key==="receive"?receive:data[key];
    if(!rows.length)region.append(el("p",empty));
    for(const row of rows){if(key==="lots")renderLot(region,row);else if(key==="history")renderHistory(region,row);else renderWork(region,row,key==="dispatch"?"DISPATCH":"RECEIVE",who,g);}
    content.append(region);
   }
   const pendingStatus=[];
   if([...pendingDispatches.values()].some(pending=>pending.who===who&&pending.acknowledged)){
    pendingStatus.push("माल भेजने की पुष्टि मिली। दर्ज मात्रा का मिलान अभी बाकी है। स्टॉक फिर देखें।");
   }
   const ownReceipts=[...pendingReceipts.values()].filter(pending=>pending.who===who&&!pending.settled);
   if(ownReceipts.some(pending=>pending.receipt&&!pending.historyConflict)){
    pendingStatus.push("प्राप्ति की पुष्टि मिली। दर्ज मात्रा का मिलान अभी बाकी है। स्टॉक फिर देखें।");
   }
   if(ownReceipts.some(pending=>!pending.receipt||pending.historyConflict)){
    pendingStatus.push("पुरानी प्राप्ति की पुष्टि या मिलान बाकी है। नया विवरण न भेजें। स्टॉक रिकॉर्ड फिर देखें।");
   }
   status.textContent=pendingStatus.join(" ")||"सर्वर के वर्तमान स्टॉक रिकॉर्ड दिख रहे हैं।";
   return data.history;
  }catch{if(active(g))fail();}finally{
   setBusy(false);
  }
 }
 function renderLot(region,row){
  const date=row.expires_on===null?null:new Date(row.expires_on+"T00:00:00Z");
  const validExpiry=date&&Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===row.expires_on;
  const invalidExpiry=row.expires_on!==null&&!validExpiry;
  const saleState=invalidExpiry&&row.sale_scope_status==="CURRENT_OFFER_VERIFIED"?"OFFER_REVIEW_REQUIRED":row.sale_scope_status;
  const card=document.createElement("article");card.className="gs-card";card.dataset.commercialStockLot=row.lot_id;
  card.append(el("h5",row.product_name+" · "+row.lot_code));
  detail(card,[["स्थान",row.location_name],["मालिक",row.owner_name],
   ["जिम्मेदारी",row.view_scope==="OWNER"?"अपने मालिकाना रिकॉर्ड":"अन्य मालिक का माल रखने की जिम्मेदारी"],
   ["मालिकाना स्रोत",row.ownership_model==="FRANCHISE_TITLE_OWNED"?"जाँची थोक खरीद का मालिकाना रिकॉर्ड":"मूल मालिक का रिकॉर्ड"],
   ["स्थिति",lotStates[row.lot_status]],["पहले दर्ज प्राप्त मात्रा",fmt(row.quantity_received)],
   ["रिकॉर्ड में शेष (बिक्री का वादा नहीं)",fmt(row.recorded_available_quantity)],
   ["उपलब्ध बैच की शेष मात्रा",invalidExpiry?"पुष्टि बाकी":fmt(row.reviewable_available_quantity)],["ऑर्डर के लिए अभी अलग मात्रा",fmt(row.active_held_quantity)],
   ["समय निकला लेकिन वापसी मिलान बाकी",fmt(row.expired_unreleased_quantity)],["मालिकाना हस्तांतरण में गई मात्रा",fmt(row.title_out_quantity)],
   ["बिक्री जाँच",saleStates[saleState]]]);
  const expiry=el("p","बैच की समाप्ति तारीख: ");
  if(validExpiry){
   const time=el("time",lotDateFmt.format(date));
   time.dateTime=row.expires_on;
   expiry.append(time);
  }else expiry.append(invalidExpiry?"तारीख की पुष्टि बाकी है।":"दर्ज नहीं है।");
  card.append(expiry);
  if(row.view_scope==="OWNER"&&!invalidExpiry&&row.reviewable_available_quantity===0){
   card.append(el("p","इस बैच में बिक्री की जाँच के लिए उपलब्ध मात्रा 0 है।"));
  }
  if(row.view_scope==="OWNER"&&row.recorded_available_quantity>0&&saleState==="OFFER_REVIEW_REQUIRED"){
   card.append(el("p","इस बैच में माल दर्ज है। बिक्री की पुष्टि होने तक इसे बिक्री के लिए उपलब्ध न मानें।"));
  }
  region.append(card);
 }
 function renderHistory(region,row){
  const card=document.createElement("article");card.className="gs-card";card.dataset.commercialStockHistory=row.transfer_id;
  card.append(el("h5",row.product_name));
  const items=[["मालिक",row.owner_name],["कहाँ से",row.source_site],["कहाँ तक",row.destination_site],
   ["भेजी मात्रा",fmt(row.dispatched_quantity)],["स्थिति",historyStates[row.status]]];
  if(row.status!=="IN_TRANSIT"){
   const accepted=row.status==="RECEIVED_AVAILABLE_RECORD"?row.received_quantity:0;
   items.push(["प्राप्त मात्रा",fmt(row.received_quantity)],["प्राप्ति पर स्वीकार",fmt(accepted)],
    ["प्राप्ति पर अलग रखी",fmt(row.received_quantity-accepted)],["कम मात्रा",fmt(row.missing_quantity)]);
  }
  detail(card,items);region.append(card);
 }
 function renderWork(region,row,direction,who,g){
  const dispatch=direction==="DISPATCH",card=document.createElement("article");card.className="gs-card";card.dataset.commercialStockWork=dispatch?row.source_lot_id:row.transfer_id;
  card.append(el("h5",row.product_name+" · "+row.lot_code));detail(card,[["मालिक",row.owner_name],["कहाँ से",row.source_site],["कहाँ तक",row.destination_site],[dispatch?"अधिकतम दर्ज मात्रा":"भेजी गई मात्रा",fmt(row.quantity)]]);
  if(config.ops0212===true){card.append(el("p","इस स्थान का काम केवल पहले से स्वतंत्र रूप से जाँचे हुए आवंटित रिकॉर्ड से भेजा जाएगा। प्रमाण या पहचान संख्या हाथ से नहीं भरें।"));region.append(card);return;}
  const form=document.createElement("form");form.className="gs-review-form";const fs=document.createElement("fieldset");form.append(fs);fs.append(el("legend",dispatch?"वास्तविक माल भेजने की पुष्टि":"वास्तविक प्राप्ति की पुष्टि"));
  const count=input("quantity","number");count.min=dispatch?"0.001":"0";count.step="0.001";count.max=String(dispatch?row.quantity:100000000);count.inputMode="decimal";
  const evidence=input("evidence","text");evidence.minLength=64;evidence.maxLength=64;evidence.pattern="[0-9a-f]{64}";evidence.autocapitalize="none";evidence.spellcheck=false;
  fs.append(field(dispatch?"भेजी हुई वास्तविक मात्रा":"सामने मिली वास्तविक मात्रा",count),field("जाँच प्रमाण का 64-अक्षर SHA-256",evidence));
  let condition=null;
  if(!dispatch){
   condition=document.createElement("select");condition.name="condition";condition.required=true;for(const [k,v] of [["","हालत चुनें"],["INTACT","ठीक और पूरी मात्रा"],["NOT_INTACT","कम, खराब या जाँच बाकी"]]){const o=el("option",v);o.value=k;condition.append(o);}
   fs.append(field("माल की हालत",condition),el("p","कम/खराब मात्रा अलग रखी जाएगी। अधिक मात्रा या पहचान में भ्रम हो तो अतिरिक्त माल बिक्री में न रखें, अलग समीक्षा लें।"));
  }
  const check=input("confirmed","checkbox"),label=document.createElement("label");label.append(check,document.createTextNode(dispatch?" मैंने सही मालिक, बैच, पैक और भेजी मात्रा जाँची है।":" मैंने सामने मिली मात्रा, हालत और प्रमाण जाँचे हैं।"));
  const button=el("button",dispatch?"माल भेजना दर्ज करें":"माल प्राप्त करना दर्ज करें");button.type="submit";button.className="gs-action";
  const local=el("p","");local.role="status";fs.append(label,button,local);
  const dispatchKey=who+":"+row.route_id+":"+row.source_lot_id;
  const pendingDispatch=()=>dispatch?pendingDispatches.get(dispatchKey):undefined;
  function showPendingDispatch({args,acknowledged}){
   count.value=String(args.p_quantity);
   evidence.value=args.p_evidence_sha256;
   count.readOnly=evidence.readOnly=true;
   if(acknowledged){
    check.checked=false;
    check.disabled=button.disabled=true;
    local.textContent="माल भेजने की पुष्टि मिली। दर्ज मात्रा का मिलान बाकी है। स्टॉक फिर देखें।";
   }else local.textContent="सर्वर की पुष्टि नहीं मिली। यही मात्रा और प्रमाण फिर पक्का करें, या स्टॉक रिकॉर्ड फिर देखें।";
  }
  const restored=pendingDispatch();
  if(restored)showPendingDispatch(restored);
  const receiptKey=who+":"+row.transfer_id;
  const pendingReceipt=()=>!dispatch&&pendingReceipts.get(receiptKey);
  const receiptBlocked=pending=>pending.settled||pending.receipt||pending.sending||pending.awaitingQueue||
   pending.historyConflict||!sameReceiptWork(row,pending);
  function showPendingReceipt(pending){
   if(pending.settled){
    check.checked=false;fs.disabled=true;
    local.textContent="इस प्राप्ति का सर्वर रिकॉर्ड मिल चुका है। इसे फिर दर्ज न करें।";
    return;
   }
   const {args}=pending;
   count.value=String(args.p_received_quantity);
   evidence.value=args.p_evidence_sha256;
   condition.value=args.p_received_intact?"INTACT":"NOT_INTACT";
   count.readOnly=evidence.readOnly=condition.disabled=true;
   check.checked=false;
   fs.disabled=Boolean(receiptBlocked(pending));
   local.textContent=pending.historyConflict?
    "दर्ज प्राप्ति का विवरण पिछले अनुरोध से मेल नहीं खाता। नया विवरण न भेजें।":
    !sameReceiptWork(row,pending)?
     "भेजी गई मात्रा या मार्ग बदल गया है। पुराने अनुरोध का मिलान करें।":
    pending.receipt?
     "प्राप्ति की पुष्टि मिली। दर्ज मात्रा का मिलान बाकी है। स्टॉक फिर देखें।":
    pending.sending?
     "प्राप्ति की पुष्टि अभी आ रही है। दोबारा न भेजें।":
    pending.awaitingQueue?
     "सर्वर की पुष्टि नहीं मिली। वही प्राप्ति दोबारा दर्ज करने से पहले स्टॉक फिर देखें।":
     "सर्वर की पुष्टि नहीं मिली। यही मात्रा, हालत और प्रमाण फिर पक्का करें।";
  }
  if(pendingReceipt())showPendingReceipt(pendingReceipt());
  form.addEventListener("input",e=>{
   if(e.target===check)return;
   check.checked=false;
   if(!pendingDispatch()&&!pendingReceipt())local.textContent="";
  });
  form.addEventListener("submit",async e=>{
   e.preventDefault();if(busy||!active(g)||!check.checked)return;
   const receipt=pendingReceipt();
   const n=count.valueAsNumber,sha=evidence.value.trim(),pending=pendingDispatch();
   if(receipt&&(receiptBlocked(receipt)||n!==receipt.args.p_received_quantity||
    sha!==receipt.args.p_evidence_sha256||condition.value!==(receipt.args.p_received_intact?"INTACT":"NOT_INTACT"))){
    showPendingReceipt(receipt);
    return;
   }
   if(pending&&(pending.acknowledged||pending.sending||n!==pending.args.p_quantity||sha!==pending.args.p_evidence_sha256)){
    check.checked=false;
    showPendingDispatch(pending);
    return;
   }
   if(!qty(n,dispatch?0.001:0)||!SHA.test(sha)){local.textContent="सही मात्रा और 64-अक्षर प्रमाण दें।";return;}
   if(!pending&&n>row.quantity){check.checked=false;local.textContent="मात्रा भेजे गए रिकॉर्ड से ज्यादा है। अलग जाँच कराएँ।";return;}
   if(!dispatch&&(condition.value===""||condition.value==="INTACT"&&n!==row.quantity)){check.checked=false;local.textContent="कम मात्रा को पूरी और ठीक न मानें; सही हालत चुनें।";return;}
   const method=dispatch?"dispatch_city_inventory_custody":"receive_city_inventory_custody";
   const args=dispatch?(pending?.args??{p_transfer_id:crypto.randomUUID(),p_route_id:row.route_id,p_source_lot_id:row.source_lot_id,p_quantity:n,p_evidence_sha256:sha,p_confirmed:true})
    :(receipt?.args??{p_transfer_id:row.transfer_id,p_received_quantity:n,p_received_intact:condition.value==="INTACT",p_evidence_sha256:sha,p_confirmed:true});
   let attempt;
   setBusy(true);
   if(fs.contains(document.activeElement))refresh.focus();
   fs.disabled=true;
   try{
    await verify(who);
    if(!active(g))return;
    if(dispatch){
     const latest=pendingDispatch();
     if(latest!==pending||latest?.sending){
      check.checked=false;
      if(latest)showPendingDispatch(latest);
      return;
     }
     attempt=pending??{who,args};
     attempt.sending=true;
     pendingDispatches.set(dispatchKey,attempt);
    }else{
     const latest=pendingReceipt();
     if(latest!==receipt||latest?.sending){
      check.checked=false;
      if(latest&&!latest.settled)showPendingReceipt(latest);
      return;
     }
     attempt=receipt??{who,args,routeId:row.route_id,dispatchedQuantity:row.quantity};
     attempt.sending=true;
     attempt.awaitingQueue=true;
     pendingReceipts.set(receiptKey,attempt);
    }
    const saved=await config.callRpc(method,args);await verify(who);if(!active(g))return;
    if(!saved||saved.transfer_id!==args.p_transfer_id||
     (dispatch?(saved.status!=="DISPATCHED"||saved.quantity!==n):
      (!["AVAILABLE","QUARANTINE","SHORT_QUARANTINE"].includes(saved.status)||saved.received_quantity!==n||!qty(saved.missing_quantity)||!sameQty(saved.missing_quantity,row.quantity-n)||
       (n<row.quantity&&saved.status!=="SHORT_QUARANTINE")||!args.p_received_intact&&saved.status==="AVAILABLE")))throw Error("unverified result");
    attempt.sending=false;
    if(dispatch)attempt.acknowledged=true;
    else attempt.receipt=saved;
    setBusy(false);const history=await load();
    if(!disposed&&status.textContent==="सर्वर के वर्तमान स्टॉक रिकॉर्ड दिख रहे हैं।"){
     const reflected=history?.some(entry=>entry.transfer_id===saved.transfer_id&&(dispatch?
      sameQty(entry.dispatched_quantity,saved.quantity):matchesReceipt(entry,saved)));
     status.textContent=reflected?"आवाजाही सर्वर पर दर्ज हुई। नया रिकॉर्ड ऊपर है।":
      (dispatch?"माल भेजने":"प्राप्ति")+" की पुष्टि मिली। दर्ज मात्रा का मिलान अभी बाकी है। स्टॉक फिर देखें।";
    }
   }catch{
    if(active(g)){
     try{await verify(who);}catch{fail();return;}
     if(!active(g))return;
     check.checked=false;
     if(attempt){
      attempt.sending=false;
      if(dispatch)showPendingDispatch(attempt);
      else showPendingReceipt(attempt);
     }else local.textContent="सर्वर की पुष्टि नहीं मिली। वही प्रमाण जाँचकर फिर पुष्टि करें या नया रिकॉर्ड खोलें।";
    }
   }finally{
    if(attempt)attempt.sending=false;
    setBusy(false);
    if(active(g))fs.disabled=!dispatch&&Boolean(pendingReceipt()&&receiptBlocked(pendingReceipt()));
   }
  });
  card.append(form);region.append(card);
 }
 refresh.addEventListener("click",load);void load();return {dispose(){disposed=true;generation++;clear();panel.replaceChildren();}};
}
