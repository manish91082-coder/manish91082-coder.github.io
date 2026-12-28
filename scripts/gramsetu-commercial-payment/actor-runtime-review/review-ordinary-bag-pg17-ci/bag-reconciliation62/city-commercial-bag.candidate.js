// Commercial multi-item bag, enabled only by the trusted deployment adapter.
// All private data/proofs live in current account's memory; no browser persistence.
import {appendCityFoodLabelNotice,hasQuoteFoodLabel,hasReviewedFoodLabelRoute,readReviewedFoodLabel,reviewedFoodLabelFromQuote,sameReviewedFoodLabel} from "./city-commercial-public-disclosure.js";
const ID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,SHA=/^[0-9a-f]{64}$/;
const MODELS=new Set(["INDEPENDENT_SELLER_ONLINE","FRANCHISE_RETAIL_OWNED"]);
const allow=new Set(["list_my_city_commercial_pickup_slots","read_my_city_commercial_pickup_quote","submit_my_city_commercial_pickup_batch","read_my_city_commercial_pickup_batch","list_my_city_commercial_orders"]);
let config=null,user=null,epoch=0,busy=false,entries=new Map(),pending=null,lastReceipt=null,proofs=new Map();
const listeners=new Set();
const offline=()=>typeof navigator!=="undefined"&&navigator.onLine===false;
const amount=n=>Number.isSafeInteger(n)&&n>=0&&n<=999999999999;
const money=n=>new Intl.NumberFormat("hi-IN",{style:"currency",currency:"INR"}).format(n/100);
// The slot list includes a timezone. The canonical quote emits offset-less UTC.
const pickupTimestamp=/^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(Z|[+-]\d{2}:[0-5]\d)?$/i;
function slotTime(value){
 const parts=typeof value==="string"?pickupTimestamp.exec(value):null;
 if(!parts||parts[1]==="0000")return NaN;
 const [,year,month,day,offset]=parts;
 if(Number(day)>new Date(Date.UTC(Number(year),Number(month),0)).getUTCDate())return NaN;
 return Date.parse(offset?value:value+"Z");
}
// Preserve PostgreSQL precision when two instants share a millisecond.
// NaN remains unordered so an invalid instant cannot match a selected slot.
function compareSlotTime(a,b){
 const delta=slotTime(a)-slotTime(b);
 if(delta!==0)return delta;
 const micros=value=>(/\.(\d+)/.exec(value)?.[1]??"").padEnd(6,"0");
 return Number(micros(a))-Number(micros(b));
}
function samePickupWindow(a,b){
 return compareSlotTime(a.opens_at,b.opens_at)===0&&compareSlotTime(a.closes_at,b.closes_at)===0;
}
const date=v=>{const stamp=slotTime(v);return Number.isFinite(stamp)?new Intl.DateTimeFormat("hi-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(stamp):"समय उपलब्ध नहीं";};
function notify(){for(const fn of listeners)fn();if(typeof window!=="undefined")window.dispatchEvent(new Event("gramsetu:commercial-bag-changed"));}
function clear(){epoch++;user=null;entries.clear();pending=null;lastReceipt=null;proofs.clear();notify();}
export function configureCityCommercialBag(options={}){
 const valid=options.enabled===true&&["test","live"].includes(options.mode)&&typeof options.getSession==="function"&&typeof options.callRpc==="function";
 if(!valid){config=null;clear();return;}
 config=Object.freeze({...options});clear();
}
export const cityCommercialBagEnabled=path=>Boolean(config)&&path==="/workspace/customer/cart";
export const cityCommercialBagCount=()=>config&&user?[...entries.values()].reduce((n,e)=>n+e.quantity,0):0;
async function account(){
 const c=config;if(!c)return null;const generation=epoch;
 const id=(await c.getSession())?.user?.id;
 if(c!==config||generation!==epoch)return null;
 const next=ID.test(id||"")?id:null;
 if(next!==user){clear();user=next;}
 return next;
}
function rpc(name,args={}){
 if(!config||!allow.has(name)||offline())throw Error("BAG_RPC_DENIED");return config.callRpc(name,args);
}
function validOffer(o){return o&&ID.test(o.id||"")&&o.mode===config?.mode&&MODELS.has(o.sale_model)&&typeof o.product_name==="string"&&o.product_name.length<=300&&typeof o.public_name==="string"&&o.public_name.length<=300&&Number.isInteger(o.max_quantity)&&o.max_quantity>=1&&o.max_quantity<=100&&amount(o.unit_price_minor)&&o.unit_price_minor>0&&amount(o.tax_per_unit_minor)&&amount(o.pickup_fee_minor);}
export async function addCityCommercialOfferToBag(offer,quantity=1,isCurrent=()=>true){
 const c=config;if(!c||offline()||!validOffer(offer)||!Number.isInteger(quantity)||quantity<1||quantity>offer.max_quantity)return false;
 const id=await account();if(!id||offline()||c!==config||busy||pending?.submitted||!isCurrent())return false;
 const old=entries.get(offer.id),next=(old?.quantity??0)+quantity;
 if(next>offer.max_quantity||(!old&&entries.size>=12))return false;
 const retainPickup=old&&old.offer.revision===offer.revision&&old.offer.location_name===offer.location_name;
 entries.set(offer.id,{offer:Object.freeze({...offer}),quantity:next,slot:retainPickup?old.slot:"",slots:retainPickup?old.slots:[]});pending=null;lastReceipt=null;notify();return cityCommercialBagCount();
}
async function digest(text){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,"0")).join("");}
async function proof(){const raw=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");return {raw,hash:await digest(raw)};}
function validQuote(q,e){
 return q&&q.offer_scope_id===e.offer.id&&q.pickup_slot_id===e.slot&&q.quantity===e.quantity&&q.mode===config?.mode&&q.sale_model===e.offer.sale_model
 &&ID.test(q.seller_id||"")&&q.seller_id===q.seller_of_record_id&&q.seller_id===q.stock_owner_id&&q.seller_id===q.invoice_issuer_id&&q.seller_id===q.refund_owner_id
 &&ID.test(q.sku_id||"")&&ID.test(q.pickup_location_id||"")&&SHA.test(q.terms_sha256||"")&&Number.isInteger(q.revision)&&q.revision>0&&q.currency==="INR"
 &&["unit_price_minor","subtotal_minor","tax_minor","pickup_fee_minor","total_minor"].every(k=>amount(q[k]))
 &&q.total_minor>=100&&q.subtotal_minor===q.quantity*q.unit_price_minor&&q.total_minor===q.subtotal_minor+q.tax_minor+q.pickup_fee_minor;
}
function quoteMatchesPickup(q,entry){
 const selected=entry.slots.find(slot=>slot.slot_id===entry.slot);
 const centre=q.pickup_site_name;
 const listedCentre=entry.offer.location_name;
 return Boolean(selected&&samePickupWindow(selected,q)&&
  typeof centre==="string"&&centre.trim()&&centre.length<=300&&!/[\u0000-\u001f\u007f]/.test(centre)&&
  (typeof listedCentre!=="string"||!listedCentre.trim()||centre.trim()===listedCentre.trim()));
}
function sameQuote(a,b){
 return a&&Object.keys(a).length===Object.keys(b).length&&
  Object.entries(b).every(([key,value])=>Object.hasOwn(a,key)&&a[key]===value);
}
function receiptValid(r,d){
 if(!r||typeof r.batch_id!=="string"||!ID.test(r.batch_id)||r.batch_request_id!==d.id||r.order_count!==d.items.length||r.currency!=="INR"||r.mode!==config?.mode||r.payment_model!=="SEPARATE_CANONICAL_ORDER_PAYMENTS"||r.total_minor!==d.total||r.total_pickup_fee_minor!==d.fee||!Array.isArray(r.orders)||r.orders.length!==d.items.length)return false;
 if(new Set(r.orders.map(x=>x?.order_id)).size!==d.items.length)return false;
 return d.items.every(i=>{const x=r.orders.find(x=>x?.entry_request_id===i.request);return x&&typeof x.order_id==="string"&&ID.test(x.order_id)&&x.offer_scope_id===i.quote.offer_scope_id&&x.seller_id===i.quote.seller_id&&x.pickup_slot_id===i.quote.pickup_slot_id&&x.total_minor===i.quote.total_minor&&x.pickup_fee_minor===i.quote.pickup_fee_minor&&x.separate_payment_obligation===true;});
}
function indexUniqueBuyerOrders(rows){
 if(!Array.isArray(rows)||rows.length>50||rows.some(row=>typeof row?.order_id!=="string"||!ID.test(row.order_id)))return null;
 const byOrder=new Map(rows.map(row=>[row.order_id,row]));
 return byOrder.size===rows.length?byOrder:null;
}
// Informational TEST totals only, drawn from the same immutable receipt and
// the buyer's current canonical order list. Keep paid fulfilment out of unpaid totals.
function currentBatchAmounts(receipt,rows){
 const byOrder=indexUniqueBuyerOrders(rows);
 if(!byOrder)return null;
 const totals={ORDER_CREATED:0,SELLER_ACCEPTED:0,SELLER_REJECTED:0};
 let paidFulfilment=0;
 for(const order of receipt.orders){
  const row=byOrder.get(order.order_id);
  if(row?.mode!=="test"||row.currency!==receipt.currency||row.seller_of_record_id!==order.seller_id||
   row.amount_minor!==order.total_minor)return null;
  if(row.payment_status==="CAPTURED"&&["PACKED","DELIVERED"].includes(row.order_status)){
   paidFulfilment++;
   continue;
  }
  if(row.payment_status!=="NOT_STARTED"||!Object.hasOwn(totals,row.order_status))return null;
  totals[row.order_status]+=row.amount_minor;
 }
 return {totals,paidFulfilment};
}
function finish(r,d){
 if(!receiptValid(r,d))throw Error("BATCH_RECEIPT_INVALID");
 // Keep only the confirmed handover fields with each in-memory proof. A later
 // bag can replace lastReceipt while this buyer still has a pickup pending.
 for(const i of d.items){
  const x=r.orders.find(x=>x.entry_request_id===i.request);
  const {quantity,sale_model,pickup_site_name,opens_at,closes_at}=i.quote;
  proofs.set(x.order_id,Object.freeze({raw:i.proof.raw,seller:x.seller_id,total:x.total_minor,
   quantity,sale_model,pickup_site_name,opens_at,closes_at}));
 }
 lastReceipt={...r,orders:r.orders.map(x=>({...x}))};entries.clear();pending=null;notify();
}
export async function readCityCommercialBagPickupProof(orderId){
 if(offline()||typeof orderId!=="string"||!ID.test(orderId))return null;
 try{
  const c=config,id=await account(),generation=epoch,proof=proofs.get(orderId);
  if(!id||!proof||c!==config||offline())return null;
  const rows=await rpc("list_my_city_commercial_orders",{p_limit:50});
  if(await account()!==id||config!==c||epoch!==generation||offline()||proofs.get(orderId)!==proof)return null;
  const order=indexUniqueBuyerOrders(rows)?.get(orderId);
  if(!order||order.mode!==c.mode||order.order_status!=="PACKED"||order.payment_status!=="CAPTURED"||
   order.pickup_site_active!==true||order.seller_of_record_id!==proof.seller||
   order.currency!=="INR"||order.amount_minor!==proof.total||order.quantity!==proof.quantity||
   order.sale_model!==proof.sale_model||order.pickup_site_name!==proof.pickup_site_name||
   !samePickupWindow(order,proof))return null;
  return proof.raw;
 }catch{return null;}
}
function el(tag,text,attrs={}){const n=document.createElement(tag);if(text!==null)n.textContent=String(text);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;}
function btn(text,fn){const n=el("button",text,{type:"button",class:"gs-action"});n.addEventListener("click",fn);return n;}
export function mountCityCommercialBag(path,target){
 if(!cityCommercialBagEnabled(path)||!target)return{dispose(){}};
 const section=el("section",null,{class:"gs-card","data-city-commercial-bag":"true"}),status=el("p","",{role:"status","aria-live":"polite",tabindex:"-1"}),body=el("div",null);
 section.append(el("h2","मेरा खरीदारी थैला"),status,body);target.replaceChildren(section);
 let disposed=false,localVersion=0,viewGeneration=0,networkLocked=offline();
 const live=()=>!disposed&&section.isConnected;
 const currentView=g=>live()&&!document.hidden&&g===viewGeneration;
 const notice=text=>{if(live())status.textContent=text;};
 const quoteRecovery="फिर जाँचें। पैक उपलब्ध न हो तो उसे थैले से हटाकर बाकी सामान की खरीद जारी रखें।";
 function receipt(id,restoreFocus=false){
  const r=lastReceipt,c=config,g=epoch;
  const card=el("section",null,{class:"gs-card","data-commercial-batch-receipt":"true"});
  const heading=el("h3","सर्वर पर दर्ज खरीदारी",{tabindex:"-1"});
  card.append(heading,el("p",r.order_count+" अलग ऑर्डर · दर्ज करते समय कुल "+money(r.total_minor)),el("p","कुल केंद्र शुल्क "+money(r.total_pickup_fee_minor)+" इसमें शामिल है। हर ऑर्डर का भुगतान अलग होगा; विक्रेता की मंज़ूरी के बाद।"));
  for(const x of r.orders)card.append(el("p","ऑर्डर "+x.order_id+" · "+money(x.total_minor)+" (केंद्र "+money(x.pickup_fee_minor)+")"));
  if(c.mode==="test"){
   const details=el("div",null,{"aria-live":"polite"});
   const current=()=>live()&&card.isConnected&&!networkLocked&&epoch===g&&config===c&&lastReceipt===r&&!offline();
   let reading=false;
   const refresh=btn("विक्रेताओं की स्थिति फिर देखें",async()=>{
    if(reading||!current())return;
    reading=true;
    refresh.setAttribute("aria-disabled","true");
    details.textContent="विक्रेताओं की वर्तमान स्थिति जाँची जा रही है…";
    try{
     if(!await stable(id,g,c)||!current())return;
     const rows=await rpc("list_my_city_commercial_orders",{p_limit:50});
     if(!await stable(id,g,c)||!current())return;
     const readback=currentBatchAmounts(r,rows);
     if(!readback)throw Error("BATCH_STATUS_UNAVAILABLE");
     const {totals,paidFulfilment}=readback;
     details.replaceChildren(
      el("p","विक्रेता से स्वीकृत ऑर्डर की राशि: "+money(totals.SELLER_ACCEPTED)+" · भुगतान शुरू नहीं हुआ"),
      el("p","मंज़ूरी बाकी: "+money(totals.ORDER_CREATED)),
      el("p","मना किए गए ऑर्डर की मूल राशि: "+money(totals.SELLER_REJECTED)+" · देय नहीं"));
     if(paidFulfilment)details.append(el("p",`${paidFulfilment} ऑर्डर का भुगतान दर्ज है। उसकी अलग स्थिति और रसीद मेरे ऑर्डर में देखें।`));
    }catch{
     if(current())details.textContent="विक्रेताओं की वर्तमान स्थिति सत्यापित नहीं हुई। मेरे ऑर्डर में दोबारा जाँचें।";
    }finally{
     reading=false;
     refresh.removeAttribute("aria-disabled");
    }
   });
   card.append(refresh,details);
  }
  card.append(el("a","मेरे ऑर्डर और अलग रसीदें खोलें",{href:"#/workspace/customer/orders"}));
  body.append(card);
  if(restoreFocus)heading.focus();
 }
 async function run(operation,failureMessage="काम की स्थिति अभी स्पष्ट नहीं। पहले स्थिति फिर जाँचें; दोहरा ऑर्डर या भुगतान न करें।",focusOrigin=null){
  const view=viewGeneration;
  if(busy||!currentView(view)||networkLocked)return;if(offline()){notice("नेटवर्क नहीं है। थैला इसी टैब में है; फिर जुड़ने पर खुद जाँचें।");return;}busy=true;const c=config;
  focusOrigin?.setAttribute("aria-disabled","true");
  for(const control of body.querySelectorAll("input, select"))control.disabled=true;
  let missingSlotScope;
  try{const epochBeforeAccount=epoch,id=await account(),g=epoch;if(!currentView(view)||epochBeforeAccount!==g||c!==config)return;if(!id){notice("पहले अपना अधिकृत खाता खोलें।");return;}missingSlotScope=await operation(id,g,c,view);}
  catch{if(currentView(view))notice(failureMessage);}
  finally{
   busy=false;
   focusOrigin?.removeAttribute("aria-disabled");
   if(live())void render(false,focusOrigin,missingSlotScope);
  }
 }
 const stable=async(id,g,c)=>!offline()&&await account()===id&&!offline()&&epoch===g&&config===c;
 async function checkPending(id,g,c,view){
  const d=pending;if(!d?.submitted||!currentView(view))return;
  d.checkedAbsent=false;
  notice("सर्वर से खरीदारी की स्थिति जाँची जा रही है…");
  const r=await rpc("read_my_city_commercial_pickup_batch",{p_batch_request_id:d.id});
  if(!await stable(id,g,c)||pending!==d||!currentView(view))return;
  // Detached proposal. The future reviewed server must serialize absence
  // against outstanding writes and echo the same request and payload digest.
  const record=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  const hasTag=record(r)&&Object.hasOwn(r,"status");
  const exactKeys=(value,...keys)=>record(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
  if(hasTag&&exactKeys(r,"status","batch_request_id","payload_sha256","serialized")&&
    r.status==="ABSENT_AFTER_SERIALIZED_CHECK"&&r.batch_request_id===d.id&&r.payload_sha256===d.payloadHash&&r.serialized===true){
   d.checkedAbsent=true;
   notice("सर्वर ने पुष्टि की कि यह अनुरोध दर्ज नहीं हुआ। चाहें तो वही अनुरोध फिर भेजें।");return;
  }
  if(hasTag&&exactKeys(r,"status","batch_request_id")&&r.status==="IN_FLIGHT"&&r.batch_request_id===d.id){
   notice("सर्वर पर अनुरोध की जाँच जारी है। स्थिति फिर जाँचें।");return;
  }
  const projection=hasTag
    ?exactKeys(r,"status","batch_request_id","projection")&&r.status==="PRESENT"&&r.batch_request_id===d.id?r.projection:null
    :r;
  if(!exactKeys(projection,"batch_id","batch_request_id","order_count","total_minor","total_pickup_fee_minor","currency","mode","payment_model","orders")||!receiptValid(projection,d)){
   notice("खरीदारी की स्थिति अभी स्पष्ट नहीं है। स्थिति फिर जाँचें।");return;
  }
  finish(projection,d);notice("सर्वर से सभी अलग ऑर्डर सत्यापित हुए।");
 }
 async function submit(id,g,c,view){
  const d=pending;if(!d||d.submitted&&!d.checkedAbsent||offline()||epoch!==g||config!==c||!currentView(view))return;
  if(!d.submitted){
   // Reconfirm the reviewed terms before the first write. Uncertain writes retain their original retry contract.
   let affectedQuote;
   try{
    for(const {quote,labelRequired,foodLabel} of d.items){
     affectedQuote=quote;
     const current=await rpc("read_my_city_commercial_pickup_quote",{p_scope:quote.offer_scope_id,p_slot:quote.pickup_slot_id,p_quantity:quote.quantity});
     if(!await stable(id,g,c)||!currentView(view)||pending!==d)return;
     const entry=entries.get(quote.offer_scope_id);
     if(entry&&validQuote(current,entry)&&(
      current.pickup_location_id!==quote.pickup_location_id||!quoteMatchesPickup(current,entry)
     ))throw Error("PICKUP_CHANGED");
     if(hasQuoteFoodLabel(quote)&&(!current||!sameReviewedFoodLabel(reviewedFoodLabelFromQuote(current),foodLabel)))throw Error("LABEL_CHANGED");
     if(!sameQuote(current,quote))throw Error("QUOTE_CHANGED");
     if(labelRequired&&!hasQuoteFoodLabel(quote)){
      const label=await readReviewedFoodLabel(c.readFoodLabel,quote.offer_scope_id,quote.revision);
      if(!await stable(id,g,c)||!currentView(view)||pending!==d)return;
      if(!sameReviewedFoodLabel(label,foodLabel))throw Error("LABEL_CHANGED");
     }
    }
   }catch(error){
    if(await stable(id,g,c)&&pending===d&&currentView(view)){
     pending=null;
     const item=affectedQuote.product_name+" · "+affectedQuote.seller_name;
     const pickupChanged=error?.message==="PICKUP_CHANGED";
     if(pickupChanged){
      const entry=entries.get(affectedQuote.offer_scope_id);
      entry.slot="";
      entry.slots=[];
     }
     const reason=pickupChanged?"केंद्र या समय बदल गया है। सामान और मात्रा थैले में हैं। उपलब्ध समय फिर जाँचकर चुनें।":
      error?.message==="LABEL_CHANGED"?"एलर्जी की जानकारी बदली है या पुष्टि नहीं मिली। सामान और मात्रा थैले में हैं। सभी दाम और शर्तें फिर जाँचें।":"पुराने दाम या समय की पुष्टि नहीं हुई। सामान और मात्रा थैले में हैं। "+quoteRecovery;
     notice(item+" — "+reason);
     if(body.contains(document.activeElement))status.focus();
    }
    return;
   }
  }
  if(!d.submitted){
   const payload=d.items.map(i=>({request_id:i.request,offer_scope_id:i.quote.offer_scope_id,pickup_slot_id:i.quote.pickup_slot_id,quantity:i.quote.quantity,reviewed_quote:i.quote,proof_sha256:i.proof.hash}));
   const envelope=JSON.stringify({p_batch_request_id:d.id,p_entries:payload,p_confirmed:true});
   const payloadHash=await digest(envelope);
   if(!await stable(id,g,c)||!currentView(view)||pending!==d)return;
   d.sentEnvelope=envelope;
   d.payloadHash=payloadHash;
  }
  d.submitted=true;d.checkedAbsent=false;
  try{
   const r=await rpc("submit_my_city_commercial_pickup_batch",JSON.parse(d.sentEnvelope));
   if(!await stable(id,g,c)||pending!==d||!currentView(view))return;finish(r,d);notice("सभी ऑर्डर दर्ज हैं। कोई भुगतान शुरू नहीं हुआ।");
  }catch{if(await stable(id,g,c)&&pending===d&&currentView(view)){notice("खरीदारी का परिणाम अभी स्पष्ट नहीं। सर्वर से पहले जाँचें।");}}
 }
 async function review(id,g,c){
  if(offline()||epoch!==g||config!==c)return;
  const snapshot=[...entries.values()].map(e=>({...e}));
  if(!snapshot.length){notice("दाम जाँचने के लिए थैले में सामान जोड़ें।");return;}
  const missingSlot=snapshot.find(e=>!ID.test(e.slot||""));
  if(missingSlot){
   notice(`${missingSlot.offer.product_name} के लिए पहले लेने का समय चुनें।`);
   return missingSlot.offer.id;
  }
  const invalidQuantity=snapshot.find(e=>!Number.isInteger(e.quantity)||e.quantity<1||e.quantity>e.offer.max_quantity);
  if(invalidQuantity){notice(`${invalidQuantity.offer.product_name} के पैक की संख्या फिर जाँचें।`);return;}
  if(typeof c.loadApprovedOfferTerms!=="function"){notice("खरीद शर्तें अभी उपलब्ध नहीं हैं। बाद में फिर जाँचें।");return;}
  const items=[];let total=0,fee=0;
  for(const entry of snapshot){
   const {product_name:productName}=entry.offer;
   let q;
   try{q=await rpc("read_my_city_commercial_pickup_quote",{p_scope:entry.offer.id,p_slot:entry.slot,p_quantity:entry.quantity});}catch{}
   if(!await stable(id,g,c)||!live())return;
   if(!validQuote(q,entry)){notice(`${productName} के ताज़ा दाम और समय की पुष्टि नहीं मिली। ${quoteRecovery}`);return;}
   if(!quoteMatchesPickup(q,entry)){notice(`${productName} के लिए चुने हुए केंद्र और समय की पुष्टि नहीं मिली। केंद्र का समय और दाम फिर जाँचें।`);return;}
   let terms;
   try{terms=await c.loadApprovedOfferTerms({scopeId:entry.offer.id,revision:q.revision,sha256:q.terms_sha256});}catch{}
   const verified=typeof terms==="string"&&terms.trim()&&terms.length<=256000&&await digest(terms)===q.terms_sha256;
   if(!await stable(id,g,c)||!live())return;
   if(!verified){notice(`${productName} की खरीद शर्तें सत्यापित नहीं हुईं। दाम और शर्तें फिर जाँचें।`);return;}
   const category=entry.offer.category_class,boundLabel=hasQuoteFoodLabel(q);
   const labelRequired=boundLabel||hasReviewedFoodLabelRoute(c,category);
   const foodLabel=boundLabel?reviewedFoodLabelFromQuote(q):labelRequired?await readReviewedFoodLabel(c.readFoodLabel,q.offer_scope_id,q.revision):null;
   if(labelRequired&&(!await stable(id,g,c)||!live()))return;
   if(labelRequired&&!foodLabel){notice(`${productName} की जाँची एलर्जी जानकारी नहीं मिली। फिर जाँचें।`);return;}
   items.push({quote:q,terms,category,labelRequired,foodLabel,request:crypto.randomUUID(),proof:await proof()});total+=q.total_minor;fee+=q.pickup_fee_minor;
  }
  if(!await stable(id,g,c)||!live())return;
  const keys=items.map(i=>[i.quote.seller_id,i.quote.sku_id,i.quote.pickup_location_id].join(":"));
  if(new Set(keys).size!==keys.length){notice("उसी विक्रेता और केंद्र का वही सामान दो बार चुना गया है। थैला फिर जाँचें।");return;}
  pending={id:crypto.randomUUID(),items,total,fee,submitted:false,checkedAbsent:false};notice("हर ऑर्डर की मात्रा, पूरा दाम, समय और शर्तें पढ़कर पुष्टि करें।");
 }
 async function render(localOnly=false,focusOrigin=null,missingSlotScope=null){
  const version=++localVersion;if(!live())return;
  if(networkLocked||offline()){body.replaceChildren(el("p","थैले की जानकारी सुरक्षित रूप से छिपी है। नेटवर्क लौटने पर अपना खाता फिर जाँचें।"));if(!offline())body.append(btn("सुरक्षित थैला फिर खोलें",()=>void reopen()));return;}
  let id;
  try{id=localOnly?user:await account();}
  catch{
   if(live()&&version===localVersion){
    body.replaceChildren();
    notice("खाते की पुष्टि नहीं हुई। खाते की स्थिति फिर जाँचें।");
   }
   return;
  }
  if(!live()||version!==localVersion)return;
  const restoreFocus=focusOrigin&&focusOrigin===document.activeElement;
  const previousCard=restoreFocus?focusOrigin.closest('[data-commercial-bag-entry]'):null;
  const restoreScope=previousCard?.dataset.commercialBagEntry;
  const removedEntry=restoreScope&&!entries.has(restoreScope);
  const nearbyScope=removedEntry?(previousCard.nextElementSibling?.dataset.commercialBagEntry||
   previousCard.previousElementSibling?.dataset.commercialBagEntry):null;
  const restoreReview=restoreFocus&&!restoreScope;
  const focusMissingSlot=restoreReview&&entries.has(missingSlotScope);
  body.replaceChildren();
  if(!id){body.append(el("p","खरीदारी के लिए अपने खाते में साइन इन करें।"));return;}
  if(lastReceipt&&!localOnly&&!offline())receipt(id,restoreReview&&!pending&&!entries.size);
  if(pending?.submitted){
   const checkStatus=btn("सर्वर से खरीदारी जाँचें",()=>void run(checkPending,undefined,checkStatus));
   body.append(el("p","पिछली खरीदारी की स्थिति पहले जाँचें। नया ऑर्डर अभी नहीं भेजें।"),checkStatus);
   if(pending.checkedAbsent){
    const retry=btn("वही अनुरोध फिर भेजें",()=>void run(submit,undefined,retry));
    retry.dataset.batchRetry="";
    body.append(retry);
   }
   if(restoreReview)checkStatus.focus();
   return;
  }
  if(!entries.size){
   const browse=el("a","सामान खोजें",{href:"#/commercial-city"});
   body.append(el("p","थैला खाली है।"),browse);
   if(removedEntry)browse.focus();
   return;
  }
  if(pending){const d=pending;const wrapper=el("section",null,{"data-commercial-batch-reviewed":"true"});
   const heading=el("h3",d.items.length+" अलग ऑर्डर · कुल "+money(d.total),{tabindex:"-1"});
   wrapper.append(heading,el("p","कुल केंद्र शुल्क "+money(d.fee)+" शामिल है। कोई भुगतान अभी नहीं होगा।"));
   for(const {quote:q,terms,category,foodLabel} of d.items){const card=el("article",null,{class:"gs-card"});
    card.append(el("h4",q.product_name+" · "+q.seller_name),el("p",q.quantity+" पैक · सामान "+money(q.subtotal_minor)+" + कर "+money(q.tax_minor)+" + केंद्र "+money(q.pickup_fee_minor)+" = "+money(q.total_minor)),el("p","केंद्र: "+q.pickup_site_name+" · "+date(q.opens_at)+" से "+date(q.closes_at)),el("p",q.sale_model==="FRANCHISE_RETAIL_OWNED"?"फ़्रेंचाइज़ स्वयं विक्रेता व बिल देने वाली है।":"स्वतंत्र विक्रेता बिल देगा; केंद्र सामान सौंपेगा।"),el("h5","खरीद/वापसी की स्वीकृत शर्तें"),el("p",terms));appendCityFoodLabelNotice(card,category,foodLabel);wrapper.append(card);}
   const check=el("input",null,{type:"checkbox"}),label=el("label",d.items.some(item=>item.labelRequired)?"मैंने पैक की एलर्जी चेतावनी, सभी अलग दाम, केंद्र के समय और शर्तें देखकर पुष्टि की।":"सभी अलग दाम, केंद्र के समय और शर्तें पढ़कर स्वीकार करता/करती हूँ।");label.prepend(check);
   const confirm=btn("सभी ऑर्डर एक साथ पुष्टि करें",()=>{
    if(!check.checked){notice("पहले सभी शर्तों की पुष्टि करें।");return;}
    void run(submit,undefined,confirm);
   });
   const editBag=btn("थैले में बदलाव करें",()=>{
    if(busy)return;
    pending=null;
    void render(false,editBag);
   });
   wrapper.append(label,confirm,editBag);body.append(wrapper);if(restoreReview)heading.focus();return;
  }
  body.append(el("p","थैले में जोड़े गए पैक। ऑर्डर की पुष्टि से पहले स्टॉक आरक्षित नहीं होता।"));
  for(const e of entries.values()){
   const card=el("article",null,{class:"gs-card","data-commercial-bag-entry":e.offer.id});
   const {product_name,public_name,net_quantity,quantity_unit,unit_price_minor}=e.offer;
   card.append(el("h3",product_name),el("p",public_name+" · जोड़ते समय प्रति पैक "+money(unit_price_minor)));
   if(Number.isFinite(net_quantity)&&net_quantity>0&&typeof quantity_unit==="string"&&quantity_unit.trim()){
    card.append(el("p",`पैक का माप: ${net_quantity} ${quantity_unit}`));
   }
   appendCityFoodLabelNotice(card,e.offer.category_class);
   const quantityLimit=e.offer.max_quantity===1?"इस सामान का सिर्फ़ 1 पैक चुन सकते हैं।":`इस सामान के 1 से ${e.offer.max_quantity} तक पैक चुनें।`;
   const quantityHelp=el("p",quantityLimit,{id:`commercial-bag-quantity-${e.offer.id}`});
   const q=el("input",null,{
    type:"number",min:"1",max:String(e.offer.max_quantity),value:String(e.quantity),inputmode:"numeric",
    "aria-label":"पैक की संख्या "+product_name,"aria-describedby":quantityHelp.id
   });
   const invalidQuantity=`${product_name}। ${quantityLimit} पिछली संख्या रखी गई है।`;
   q.addEventListener("change",()=>{
    const n=Number(q.value);
    if(busy){q.value=String(e.quantity);return;}
    if(!Number.isInteger(n)||n<1||n>e.offer.max_quantity){
     q.value=String(e.quantity);
     notice(invalidQuantity);
     return;
    }
    if(status.textContent===invalidQuantity)notice("");
    e.quantity=n;pending=null;notify();
   });
   const s=el("select",null,{"aria-label":"केंद्र का समय "+e.offer.product_name});s.append(el("option","समय चुनें",{value:""}));
   for(const slot of e.slots)s.append(el("option",date(slot.opens_at)+" से "+date(slot.closes_at),{value:slot.slot_id}));
   s.value=e.slot;s.addEventListener("change",()=>{if(!busy){e.slot=s.value;pending=null;}});
   const refreshSlots=btn("केंद्र के समय जाँचें",()=>void run(async(id,g,c)=>{
    let slots;
    try{slots=await rpc("list_my_city_commercial_pickup_slots",{p_scope:e.offer.id});}catch{}
    if(!await stable(id,g,c)||!live()||entries.get(e.offer.id)!==e)return;
    const selected=e.slots.find(slot=>slot.slot_id===e.slot);
    const valid=Array.isArray(slots)&&slots.every(slot=>ID.test(slot?.slot_id||"")&&
     compareSlotTime(slot.opens_at,slot.closes_at)<0)&&
     new Set(slots.map(slot=>slot.slot_id)).size===slots.length;
    if(!valid){
     e.slot="";e.slots=[];
     notice(`${product_name} के समय की पुष्टि नहीं मिली। केंद्र के समय फिर जाँचें।`);
     return;
    }
    e.slots=slots;
    const currentSlot=slots.find(slot=>slot.slot_id===e.slot);
    const kept=selected&&currentSlot&&samePickupWindow(selected,currentSlot);
    if(!kept)e.slot="";
    if(!slots.length)notice(`${product_name} के लिए अभी केंद्र का समय उपलब्ध नहीं है।`);
    else if(kept)notice(`${product_name} का चुना समय अभी उपलब्ध है।`);
    else if(selected)notice(`${product_name} का चुना समय बदल गया है। उपलब्ध समय फिर चुनें।`);
    else notice(`${product_name} के लिए केंद्र का समय चुनें।`);
   },`${product_name} के समय की पुष्टि नहीं मिली। केंद्र के समय फिर जाँचें।`,refreshSlots));
   const remove=btn("थैले से हटाएँ",()=>{
    if(busy)return;
    entries.delete(e.offer.id);pending=null;notify();
    void render(false,remove);
   });
   card.append(q,quantityHelp,s,refreshSlots,remove);
   body.append(card);
   if(restoreScope===e.offer.id)refreshSlots.focus({preventScroll:true});
   if(nearbyScope===e.offer.id)q.focus({preventScroll:true});
   if(focusMissingSlot&&missingSlotScope===e.offer.id){
    (e.slots.length?s:refreshSlots).focus();
   }
  }
  const reviewButton=btn("सभी दाम और शर्तें जाँचें",()=>void run(review,"दाम और शर्तें अभी नहीं जाँची जा सकीं। थैला फिर खोलकर कोशिश करें।",reviewButton));
  body.append(reviewButton,el("a","और सामान जोड़ें",{href:"#/commercial-city"}));
  if(restoreReview&&!focusMissingSlot)reviewButton.focus({preventScroll:true});
 }
 const changed=()=>{if(live()&&(!busy||!user)){if(!user){localVersion++;body.replaceChildren();}void render(offline());}};listeners.add(changed);
 async function reopen(){if(!live()||offline()||busy||!networkLocked)return;busy=true;const c=config;try{const id=await account();if(!live()||offline()||c!==config)return;if(!id){clear();notice("खाते की अनुमति नहीं मिली। पुराना थैला हटा दिया गया।");}else{networkLocked=false;notice("खाता फिर जाँचा गया। अब अपने दाम या पिछली स्थिति खुद जाँचें।");}}catch{clear();notice("खाते की पुष्टि नहीं मिली। पुराना थैला हटा दिया गया।");}finally{busy=false;if(live())void render(networkLocked);}}
 const networkLost=()=>{if(!live())return;networkLocked=true;epoch++;if(pending?.submitted!==true)pending=null;else pending.checkedAbsent=false;notice("नेटवर्क नहीं है। थैला इसी टैब में है; पुराने दाम की पुष्टि हट गई। कोई ऑर्डर अपने-आप नहीं जाएगा।");void render(true);};
 const networkBack=()=>{if(!live()||!networkLocked)return;notice("नेटवर्क लौटा। पुराने अनुरोध की स्थिति या नए दाम खुद जाँचें। कोई कार्रवाई अपने-आप नहीं होगी।");void render(true);};
 function interruptView(){
  viewGeneration++;
  if(pending?.submitted)pending.checkedAbsent=false;
  const retry=body.querySelector("[data-batch-retry]");
  if(retry&&retry===document.activeElement)retry.previousElementSibling?.focus({preventScroll:true});
  retry?.remove();
 }
 const visibility=()=>{if(document.hidden)interruptView();};
 window.addEventListener("offline",networkLost);window.addEventListener("online",networkBack);
 window.addEventListener("pagehide",interruptView);document.addEventListener("visibilitychange",visibility);
 void render();
 return{dispose(){
  if(disposed)return;
  disposed=true;interruptView();
  if(pending&&!pending.submitted)pending=null;
  localVersion++;listeners.delete(changed);
  window.removeEventListener("offline",networkLost);window.removeEventListener("online",networkBack);
  window.removeEventListener("pagehide",interruptView);document.removeEventListener("visibilitychange",visibility);
  section.remove();
 }};
}
if(typeof window!=="undefined"){window.addEventListener("gramsetu:staging-session-changed",()=>clear());window.addEventListener("offline",()=>{if(!listeners.size){epoch++;if(pending?.submitted===true)pending.checkedAbsent=false;else pending=null;}});}
