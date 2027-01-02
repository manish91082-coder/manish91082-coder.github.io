import {appendCityFoodLabelNotice,hasQuoteFoodLabel,hasReviewedFoodLabelRoute,readReviewedFoodLabel,reviewedFoodLabelFromQuote,sameReviewedFoodLabel,mountCityCommercialPublicOfferDisclosure} from './city-commercial-public-disclosure.js';
// Commercial City UI is explicitly injected by its approved build, never query/localStorage enabled.
// Proof raw bytes are held only in the current buyer's memory; never logged, serialized or persisted.
let configuration=null;
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const sha=/^[0-9a-f]{64}$/;
const BUY_AGAIN_OP='read_my_city_test_buy_again_offer';
const allow=new Set([BUY_AGAIN_OP,'list_city_commercial_pickup_offers','list_city_commercial_pickup_collection_offers','list_city_commercial_offer_media','list_my_city_commercial_pickup_slots','read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup','list_my_city_commercial_orders','reissue_my_city_commercial_pickup_proof','request_my_city_commercial_cancel','read_my_city_commercial_cancel','read_my_verified_pickup_rating_panel','record_my_verified_pickup_rating']);
const collections={'/browse/village-origin':new Set(['VILLAGE_NONFOOD','VILLAGE_FOOD','VILLAGE_COW_BASED','MP_ART_HANDLOOM']),'/browse/local-food':new Set(['MP_FOOD_SPECIALTY']),'/browse/arts-crafts':new Set(['MP_ART_HANDLOOM'])};
const collectionKeys={'/browse/village-origin':'VILLAGE_ORIGIN','/browse/local-food':'MP_LOCAL_FOOD','/browse/arts-crafts':'MP_ART_HANDLOOM'};
const collectionTitles={'/browse/village-origin':'गाँव के उत्पाद','/browse/local-food':'मध्य प्रदेश के खास स्वाद','/browse/arts-crafts':'कला और हैंडलूम'};
const activities={GROWN:'उगाया',HARVESTED:'कटाई की',MADE:'निर्मित',PROCESSED:'प्रसंस्कृत',PACKED:'पैक किया',ASSEMBLED:'संयोजित'};
const orderStates=new Set(['ORDER_CREATED','SELLER_ACCEPTED','PAYMENT_PENDING','PACKED','DELIVERED','CANCELLED','SELLER_REJECTED','RETURN_REQUESTED','RETURNED','REFUND_PENDING','REFUNDED','DISPUTED','PAYMENT_FAILED','CANCEL_REQUESTED']);
const labels={ORDER_CREATED:'विक्रेता की मंज़ूरी बाकी',SELLER_ACCEPTED:'विक्रेता ने स्वीकार किया',PAYMENT_PENDING:'भुगतान / तैयारी जारी',PACKED:'पैक तैयार',DELIVERED:'सामान सौंपा गया',CANCELLED:'रद्द',SELLER_REJECTED:'विक्रेता ने मना किया',RETURN_REQUESTED:'वापसी अनुरोध',RETURNED:'वापस लिया',REFUND_PENDING:'रिफंड बाकी',REFUNDED:'रिफंड हुआ',DISPUTED:'जाँच जारी',PAYMENT_FAILED:'भुगतान विफल',CANCEL_REQUESTED:'रद्द करने का अनुरोध'};
const money=n=>Number.isSafeInteger(n)&&n>=0?new Intl.NumberFormat('hi-IN',{style:'currency',currency:'INR'}).format(n/100):'जाँच आवश्यक';
// Pickup quotes can carry UTC without an offset; validate the calendar before parsing.
const pickupTimestamp=/^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(Z|[+-]\d{2}:[0-5]\d)?$/;
function orderTime(value){
 const parts=typeof value==='string'?pickupTimestamp.exec(value):null;
 if(!parts||parts[1]==='0000')return new Date(NaN);
 const [,year,month,day,offset]=parts;
 if(Number(day)>new Date(Date.UTC(Number(year),Number(month),0)).getUTCDate())return new Date(NaN);
 return new Date(offset?value:value+'Z');
}
const pickupTime=value=>orderTime(value).valueOf();
const time=v=>{const d=orderTime(v);return Number.isFinite(d.valueOf())?new Intl.DateTimeFormat('hi-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(d):'समय उपलब्ध नहीं';};
const node=(tag,txt,attrs={})=>{const e=document.createElement(tag);if(txt!==null)e.textContent=String(txt);for(const [k,v] of Object.entries(attrs)){if(k==='class')e.className=v;else e.setAttribute(k,v);}return e;};
const button=(txt,fn)=>{const b=node('button',txt,{type:'button',class:'gs-action'});b.addEventListener('click',fn);return b;};
const isAmount=n=>Number.isSafeInteger(n)&&n>=0&&n<=999999999999;
const orderListLimit=20;
const offerListLimit=12;
function validOrderList(rows){
 return Array.isArray(rows)&&rows.length<=orderListLimit&&rows.every(row=>typeof row?.order_id==='string'&&uuid.test(row.order_id)&&
  (row.mode==='test'||row.mode==='live')&&orderStates.has(row.order_status)&&isAmount(row.amount_minor)&&row.currency==='INR')&&
  new Set(rows.map(row=>row.order_id)).size===rows.length;
}
// Hindi-entry convenience; keep serviceability checks on exact canonical PIN in backend.
const canonicalPin=v=>v.trim().replace(/[०-९]/g,d=>String(d.charCodeAt(0)-0x0966));
const validPin=v=>/^[1-9][0-9]{5}$/.test(v);
function validConfig(c){return c?.enabled===true&&['test','live'].includes(c.mode)&&typeof c.getSession==='function'&&typeof c.callRpc==='function';}
export function configureCityCommercialBuyer(config){configuration=validConfig(config)?Object.freeze({...config}):null;}
export function cityCommercialBuyerEnabled(path){
 if(!configuration||(configuration.firstReadOnly&&path==='/workspace/customer/cart'))return false;
 return ['/','/commercial-city','/workspace/customer/cart','/workspace/customer/orders','/workspace/customer','/workspace/customer/overview'].includes(path)||
  Object.hasOwn(collections,path);
}
// The canonical SKU quantity is numeric(12,3). Unknown but declared units are
// displayed literally; only comparison code may interpret reviewed unit names.
const validOfferLabel=(v,max)=>typeof v==='string'&&v.trim().length>0&&Array.from(v).length<=max&&!/[\u0000-\u001f\u007f<>]/.test(v)&&v===v.toWellFormed();
const validPackQuantity=v=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=999999999.999&&/^\d+(?:\.\d{1,3})?$/.test(String(v));
export function validOffer(o){return Boolean(o&&typeof o.id==='string'&&uuid.test(o.id)&&['INDEPENDENT_SELLER_ONLINE','FRANCHISE_RETAIL_OWNED'].includes(o.sale_model)&&validOfferLabel(o.product_name,300)&&validOfferLabel(o.public_name,300)&&validPackQuantity(o.net_quantity)&&validOfferLabel(o.quantity_unit,200)&&isAmount(o.unit_price_minor)&&o.unit_price_minor>0&&isAmount(o.tax_per_unit_minor)&&isAmount(o.pickup_fee_minor)&&Number.isInteger(o.max_quantity)&&o.max_quantity>=1&&o.max_quantity<=100);}
// Comparison bases match the City catalogue convention: 100 g, 100 ml or one piece.
const grams = [100000n, "100 ग्राम"];
const kilograms = [100n, "100 ग्राम"];
const millilitres = [100000n, "100 मिलीलीटर"];
const litres = [100n, "100 मिलीलीटर"];
const pieces = [1000n, "पीस"];
const comparisonUnits = new Map([
 ["g", grams], ["ग्राम", grams],
 ["kg", kilograms], ["किग्रा", kilograms], ["किलोग्राम", kilograms],
 ["ml", millilitres], ["मिलीलीटर", millilitres],
 ["l", litres], ["लीटर", litres],
 ["piece", pieces], ["पीस", pieces],
]);
export function comparablePackPrice(offer, packPriceMinor) {
 const unit = comparisonUnits.get(offer.quantity_unit.trim().toLowerCase());
 if(!unit||(unit===pieces&&!Number.isSafeInteger(offer.net_quantity)))return "";
 // Offer quantities have at most three decimal places. Keep paise rounding exact.
 const packSize = BigInt(Math.round(offer.net_quantity*1000));
 const [basis,label] = unit;
 if(packSize===basis)return "";
 const amount = (BigInt(packPriceMinor)*basis+packSize/2n)/packSize;
 if(!isAmount(Number(amount)))return "";
 return `प्रति ${label} ${amount===0n&&packPriceMinor>0?`${money(1)} से कम`:money(Number(amount))}`;
}
function appendComparisonPrice(target,offer,price,example=false){
 const comparison=comparablePackPrice(offer,price);
 if(!comparison)return "";
 const disclosure=`${comparison} (कर और केंद्र शुल्क अलग)`;
 target.append(node('p',`${example?'उदाहरण तुलना का भाव':'तुलना का भाव'}: ${disclosure}`));
 return disclosure;
}
function appendPriceReadout(target,label,priceParts,productName=""){
 const status=node('p','',{role:'status'});
 const unavailable='इस डिवाइस पर स्थानीय हिंदी आवाज़ उपलब्ध नहीं है। दाम ऊपर लिखे हैं।';
 const failed='हिंदी में दाम सुनाए नहीं जा सके। दाम ऊपर लिखे हैं।';
 const listen=button(label,async()=>{
  status.textContent='';
  try{
   const {readWithLocalHindiVoice}=await import('./local-hindi-speech.js');
   if(!listen.isConnected)return;
   const speech=priceParts.filter(Boolean).join('। ').replace(/₹([\d,.]+)/g,'$1 रुपये');
   const started=readWithLocalHindiVoice(speech,event=>{
    if(listen.isConnected&&event?.type==='error'&&!['canceled','interrupted'].includes(event.error))status.textContent=failed;
   });
   if(!started)status.textContent=unavailable;
  }catch{if(listen.isConnected)status.textContent=failed;}
 });
 if(productName)listen.setAttribute('aria-label',label+' — '+productName);
 target.append(listen,status);
}
function validQuote(q,scope,slot,qty){return q&&q.offer_scope_id===scope&&q.pickup_slot_id===slot&&q.quantity===qty&&typeof q.terms_sha256==='string'&&sha.test(q.terms_sha256)&&q.currency==='INR'&&isAmount(q.unit_price_minor)&&isAmount(q.subtotal_minor)&&isAmount(q.tax_minor)&&isAmount(q.pickup_fee_minor)&&isAmount(q.total_minor)&&q.total_minor>=100&&q.subtotal_minor===q.quantity*q.unit_price_minor&&q.total_minor===q.subtotal_minor+q.tax_minor+q.pickup_fee_minor&&['INDEPENDENT_SELLER_ONLINE','FRANCHISE_RETAIL_OWNED'].includes(q.sale_model)&&uuid.test(q.seller_of_record_id||'')&&q.seller_of_record_id===q.stock_owner_id&&q.seller_of_record_id===q.invoice_issuer_id&&q.seller_of_record_id===q.refund_owner_id;}
const pickupQuoteRecovery={
 REVIEW_AGAIN:'पुराने दाम या समय की पुष्टि नहीं हुई। आपका सामान और मात्रा सुरक्षित हैं। कुल दाम और शर्तें फिर देखें।',
 REVIEW_LABEL_AGAIN:'पैक की एलर्जी चेतावनी बदल गई है या उसकी पुष्टि नहीं हो सकी। पैक की चेतावनी, कुल दाम और खरीद की शर्तें फिर जाँचें।',
 REVIEW_PICKUP_AGAIN:'लेने के केंद्र की जानकारी बदली है। सामान और मात्रा सुरक्षित हैं। केंद्र का समय फिर जाँचें और चुनें।'
};
function pickupPriceBreakdown(q){
 const breakdown=node('dl',null);
 for(const [label,value] of [['प्रति पैक दाम',money(q.unit_price_minor)],['पैकों की संख्या',String(q.quantity)],['सामान का दाम',money(q.subtotal_minor)],['कर',money(q.tax_minor)],['केंद्र शुल्क',money(q.pickup_fee_minor)],['कुल देने हैं',money(q.total_minor)]]){
  breakdown.append(node('dt',label),node('dd',value));
 }
 return breakdown;
}
async function sha256Text(text){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');}
async function makeProof(){const bytes=crypto.getRandomValues(new Uint8Array(32)),raw=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join(''),digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));return{raw,hash:Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')};}
const unavailablePicture=()=>node('p','इस उत्पाद की सत्यापित तस्वीर अभी उपलब्ध नहीं है।');
function offerPicture(item,media){
 const matches=media.filter(row=>row?.scope_id===item.id);
 if(matches.length!==1)return unavailablePicture();
 const picture=matches[0];
 if(!uuid.test(picture.asset_id||'')||!sha.test(picture.sha256||'')||
    picture.width!==800||picture.height!==600||
    !['image/webp','image/png','image/jpeg'].includes(picture.mime_type))return unavailablePicture();
 const image=node('img',null,{alt:item.product_name,width:'800',height:'600',loading:'lazy',
  decoding:'async',class:'gs-commercial-product-image'});
 image.addEventListener('error',()=>image.replaceWith(unavailablePicture()),{once:true});
 image.src='/api/gramsetu/media/'+picture.asset_id;
 return image;
}
export function mountCityCommercialBuyer(path,target,{initialPin=""}={}){
 if(!cityCommercialBuyerEnabled(path)||!target)return{dispose(){}};
 const cfg=configuration;const section=node('section',null,{class:'gs-card','data-city-commercial-buyer':'true'});target.replaceChildren(section);
 const orderTitle=(cfg.mode==='test'||cfg.firstReadOnly)?'मेरे परीक्षण ऑर्डर':'मेरे वास्तविक ऑर्डर';
 const title=node('h2',path.includes('/orders')?orderTitle:'शहर के केंद्र से सामान लें');const status=node('p','',{role:'status','aria-live':'polite'});const content=node('div',null);section.append(title,status,content);
 const bagsRequiringFoodLabel=new WeakSet();
 let disposed=false,epoch=0,user=null,busy=false,bag=null,pending=null,proofs=new Map(),cancelRequests=new Map(),paymentAttempts=new Map(),lastPin=typeof initialPin==='string'&&validPin(initialPin)?initialPin:'';let transferredPin=Boolean(lastPin),invalidateQuote=null,networkLocked=false,offlineDraft=null,offlineCollection='',snapshotDraft=null,recoveryAction=null,quoteAction=null;const reconnect=node('div');section.insertBefore(reconnect,content);
 const counterOps=cfg.mode==='test'?cfg.counterAssistanceOps:null,counterAssistance=Boolean(counterOps),counterProofs=new Map();
 const counterMethods=counterOps?[counterOps.start,counterOps.read,counterOps.submit]:[];
 const offline=()=>typeof navigator!=="undefined"&&navigator.onLine===false;
 const valid=e=>!disposed&&section.isConnected&&cfg===configuration&&epoch===e;
 const notice=t=>{if(!disposed)status.textContent=t;};
 // Recovery is an independent read, but must not present an actionable button
 // while another guarded owner/session render remains in flight. A suppressed
 // click would otherwise look like a completed request to the user.
 const dropRecoveryAction=()=>{if(recoveryAction){recoveryAction.action.disabled=true;recoveryAction=null;}};
 const syncRecoveryAction=()=>{const r=recoveryAction;if(!r)return;if(!r.action.isConnected){recoveryAction=null;return;}const blocked=busy||disposed||networkLocked||offline()||r.actor!==user||cfg!==configuration;r.action.disabled=blocked;r.action.setAttribute('aria-busy',busy?'true':'false');r.wait.hidden=!blocked;r.wait.textContent=busy?'एक सर्वर जाँच चल रही है। पूरी होने पर अलग पुष्टि जाँच सकते हैं।':'पहले अपना वर्तमान खाता और नेटवर्क फिर जाँचें।';};
 // Quote controls must wait for the exact current slot-list response and
 // active guarded operation. A visible enabled button otherwise drops clicks
 // while the bag's asynchronous slot load is still in flight.
 const dropQuoteAction=()=>{if(quoteAction){quoteAction.action.disabled=true;quoteAction.retry.disabled=true;quoteAction=null;}};
 const syncQuoteAction=()=>{
  const q=quoteAction;
  if(!q)return;
  if(!q.action.isConnected){quoteAction=null;return;}
  const unavailable=disposed||networkLocked||offline()||q.actor!==user||q.item!==bag||cfg!==configuration||pending?.submitted===true;
  const blocked=busy||unavailable;
  const available=q.ready(),ready=available&&uuid.test(q.slot.value);
  q.action.disabled=blocked||!ready;
  q.action.setAttribute('aria-busy',String(busy));
  // guarded already rejects a repeated activation while the same read is pending.
  q.retry.disabled=unavailable;
  q.retry.setAttribute('aria-disabled',String(blocked));
  q.retry.hidden=pending?.submitted===true;
  q.wait.hidden=!busy&&ready;
  q.wait.textContent=busy?'केंद्र का समय या दाम जाँच रहे हैं। पूरी जाँच के बाद ही आगे बढ़ें।':ready?'':available?'पहले उपलब्ध केंद्र का समय चुनें।':'पहले केंद्र के उपलब्ध समय की नई जाँच करें।';
 };
 const discardUnsubmitted=()=>{if(pending&&pending.submitted!==true)pending=null;};
 const clearTransferredPin=()=>{if(!transferredPin)return;transferredPin=false;lastPin='';const input=section.querySelector('input[name=pin]');if(input)input.value='';};
 let ratingsMount=null,ratingsGeneration=0;
 const dropRatings=()=>{ratingsGeneration++;ratingsMount?.dispose();ratingsMount=null;};
 const clear=()=>{dropRecoveryAction();dropQuoteAction();dropRatings();transferredPin=false;lastPin='';bag=null;pending=null;offlineDraft=null;snapshotDraft=null;invalidateQuote=null;proofs.clear();counterProofs.clear();cancelRequests.clear();paymentAttempts.clear();concealProofs();};
 const rpc=(name,args={})=>{if(!allow.has(name)&&!counterMethods.includes(name)||offline())throw Error('RPC_DENIED');return cfg.callRpc(name,args);};
 async function session(e){const next=(await cfg.getSession())?.user?.id??null;if(!valid(e))return null;const id=uuid.test(next||'')?next:null;if(id!==user){const old=user,carry=old===null&&id!==null&&transferredPin?lastPin:'';clear();if(carry){lastPin=carry;transferredPin=true;}user=id;if(old!==null){content.replaceChildren(login());notice('खाता बदला है। पुराने खाते की जानकारी हटा दी गई।');}}return id;}
 const login=()=>node('p','ऑर्डर के लिए पहले अपने अधिकृत खाते में साइन इन करें।');
 async function guarded(fn,onError){if(busy||disposed||networkLocked)return;if(offline()){notice('नेटवर्क नहीं है। थैला इसी टैब में है; फिर जुड़ने पर खुद जाँचें।');return;}busy=true;ordersRefresh.setAttribute('aria-disabled','true');syncRecoveryAction();syncQuoteAction();const e=++epoch;try{await fn(e);}catch(_){if(valid(e)){if(onError)onError();else notice('काम की स्थिति अभी स्पष्ट नहीं है। फिर जाँचें; दोहरा ऑर्डर या भुगतान न करें।');}}finally{if(valid(e)){busy=false;ordersRefresh.removeAttribute('aria-disabled');syncRecoveryAction();syncQuoteAction();}}}
 const refresh=()=>guarded(renderOrders);
 const ordersRefresh=button('स्थिति फिर जाँचें',refresh);
 function renderGuest({restoredCollection=''}={}){const reviewOnly=cfg.reviewOnly||cfg.firstReadOnly;invalidateQuote=null;snapshotDraft=null;content.replaceChildren();notice('');if(cfg.mode==='live'&&path==='/browse/local-food'){
 content.append(node('p','पहले लाइव चरण में खाद्य उत्पादों की खरीद अभी उपलब्ध नहीं है।',{'role':'note'}),node('a','सभी उपलब्ध उत्पाद देखें',{href:'#/commercial-city',class:'gs-action'}));return;}
 const hint=node('p',reviewOnly?'काल्पनिक उत्पाद केवल देखने के लिए हैं। ऑर्डर नहीं किया जा सकता।':cfg.mode==='test'?'नियंत्रित परीक्षण। असली पैसा या सामान नहीं।':'अपना 6 अंकों का पिन कोड डालें। शहर के केंद्र से मिलने वाला सत्यापित सामान ही दिखेगा।',{id:'gs-browse-pin-help'});const form=node('form',null,{novalidate:''});const label=node('label','अपना पिन कोड');const pin=node('input',null,{inputmode:'numeric',maxlength:'32',pattern:'[1-9][0-9]{5}',required:'',name:'pin',placeholder:'6 अंक','aria-describedby':'gs-browse-pin-help'});pin.value=lastPin;
 const b=node('button','सामान खोजें',{type:'submit',class:'gs-action'});
 const pinError=node('div','',{id:'gs-browse-pin-error',role:'status'});
 const cards=node('div',null,{'data-commercial-offers':'true'});
 let selectionRevision=0;
 const clearResults=()=>{
  selectionRevision++;
  cards.replaceChildren();
  notice(b.getAttribute('aria-disabled')==='true'?'पहली खोज पूरी होने पर फिर खोजें।':'');
 };
 const clearPinError=()=>{
  pinError.textContent='';
  pin.removeAttribute('aria-invalid');
  pin.setAttribute('aria-describedby','gs-browse-pin-help');
 };
 pin.addEventListener('input',()=>{
  transferredPin=false;
  pin.value=canonicalPin(pin.value);
  lastPin=pin.value;
  clearPinError();
  clearResults();
 });
 label.append(pin);form.append(label,pinError);
 let collection=null;
 if(cfg.firstReadOnly&&path==='/commercial-city'){
  const scopeLabel=node('label','संग्रह चुनें');
  collection=node('select',null,{name:'collection'});
  collection.append(node('option','सभी संग्रह',{value:''}));
  for(const [scope,name] of Object.entries(collectionTitles))collection.append(node('option',name,{value:scope}));
  collection.value=Object.hasOwn(collectionTitles,restoredCollection)?restoredCollection:'';
  collection.addEventListener('change',clearResults);
  scopeLabel.append(collection);
  form.append(scopeLabel);
 }
 form.append(b);content.append(hint,form,cards);
 form.addEventListener('submit',ev=>{
 ev.preventDefault();
 if(busy)return;
 const requestedPin=canonicalPin(pin.value);
 pin.value=requestedPin;
 lastPin=requestedPin;
 if(!validPin(requestedPin)){
  clearResults();
  pin.setAttribute('aria-invalid','true');
  pin.setAttribute('aria-describedby','gs-browse-pin-help gs-browse-pin-error');
  pinError.textContent='कृपया सही 6 अंकों का पिन कोड डालें।';
  pin.focus();
  return;
 }
 clearPinError();
 const scope=collection?.value||path,revision=selectionRevision;
 const sameSearch=()=>pin.value===requestedPin&&revision===selectionRevision;
 b.setAttribute('aria-disabled','true');
 void guarded(async e=>{if(!reviewOnly)await session(e);
 const current=()=>valid(e)&&sameSearch();
 if(!current())return;cards.replaceChildren();notice('उपलब्धता जाँच रहे हैं…');lastPin=requestedPin;const key=collectionKeys[scope];let result,limited=false;
 if(key){const answer=await rpc('list_city_commercial_pickup_collection_offers',{p_pin:requestedPin,p_collection:key,p_mode:cfg.mode,p_limit:offerListLimit});if(!current())return;if(typeof answer?.limited!=='boolean'||!Array.isArray(answer.offers)||answer.offers.some(x=>x.mode!==cfg.mode||!collections[scope]?.has(x.category_class)))throw Error('BAD_COLLECTION');result=answer.offers;limited=answer.limited;}
 else{result=await rpc('list_city_commercial_pickup_offers',{p_pin:requestedPin,p_limit:offerListLimit});if(!current())return;limited=Array.isArray(result)&&result.length===offerListLimit;}
 if(!Array.isArray(result)||result.length>offerListLimit||
  result.some(x=>!validOffer(x)||!['test','live'].includes(x.mode))||
  new Set(result.map(x=>x.id)).size!==result.length){
  notice('सामान की उपलब्धता की पुष्टि नहीं मिली। फिर खोजें।');
  return;
 }
 const available=result.filter(x=>x.mode===cfg.mode);
 if(!available.length){notice(reviewOnly?'इस पिन कोड में समीक्षा के लिए कोई काल्पनिक उत्पाद नहीं दिखा।':key?(limited?'सीमित जाँच में इस संग्रह का सत्यापित सामान नहीं दिखा।':'अभी इस पिन कोड में इस संग्रह का खरीदने योग्य सामान नहीं है।'):'अभी इस पिन कोड में खरीदने योग्य सामान नहीं दिखा।');return;}
 notice(reviewOnly?'काल्पनिक उत्पादों की जानकारी देखें। खरीद अभी बंद है।':limited?'सीमित सत्यापित परिणाम दिख रहे हैं। अपना संग्रह चुनकर अलग जाँच सकते हैं।':'सामान चुनें।');let media=[];if(cfg.publicMediaEnabled===true){try{const found=await rpc('list_city_commercial_offer_media',{p_scope_ids:available.map(i=>i.id),p_mode:cfg.mode});if(Array.isArray(found))media=found;}catch{}if(!current())return;}for(const item of available){if(!current())return;const card=node('article',null,{class:'gs-card','data-offer':item.id});if(!reviewOnly||cfg.publicMediaEnabled===true)card.append(offerPicture(item,media));card.append(node('h3',item.product_name),node('p',item.public_name+' · '+item.district+' · '+item.village+(Object.hasOwn(activities,item.activity_claim)?' · गतिविधि: '+activities[item.activity_claim]:'')),node('p',`${reviewOnly?'उदाहरण दाम: ':''}${item.net_quantity} ${item.quantity_unit} · ${money(item.unit_price_minor)} प्रति पैक`),node('p',`${reviewOnly?'उदाहरण शुल्क: ':''}कर ${money(item.tax_per_unit_minor)} प्रति पैक; केंद्र शुल्क ${money(item.pickup_fee_minor)}`),node('p',reviewOnly?'काल्पनिक विक्रेता और केंद्र का उदाहरण।':item.sale_model==='FRANCHISE_RETAIL_OWNED'?'फ़्रेंचाइज़ स्वयं विक्रेता और बिल देने वाला है।':'स्वतंत्र विक्रेता बिल देगा; केंद्र सामान सौंपेगा।'),node('p',(reviewOnly?'उदाहरण केंद्र: ':'लेने का केंद्र: ')+item.location_name));const comparison=appendComparisonPrice(card,item,item.unit_price_minor,reviewOnly);
 card.append(node('p',reviewOnly?`उदाहरण सीमा: ${item.max_quantity} पैक।`:
  `इस जाँच में अधिकतम ${item.max_quantity} पैक। ऑर्डर से पहले केंद्र का समय और स्टॉक फिर जाँचे जाएँगे।`));
 appendPriceReadout(card,'पैक का भाव सुनें',[item.product_name,
  `${reviewOnly?'उदाहरण दाम। ':''}${item.net_quantity} ${item.quantity_unit}, ${money(item.unit_price_minor)} प्रति पैक`,
  comparison,`कर ${money(item.tax_per_unit_minor)} प्रति पैक। केंद्र शुल्क ${money(item.pickup_fee_minor)}`],item.product_name);
 appendCityFoodLabelNotice(card,item.category_class,null,hasReviewedFoodLabelRoute(cfg,item.category_class)?()=>readReviewedFoodLabel(cfg.readFoodLabel,item.id,item.revision):null);
 cards.append(card);if(reviewOnly){card.append(node('p','केवल देखने के लिए · खरीद उपलब्ध नहीं',{'role':'note'}));continue;}if(cfg.pickupCheckoutEnabled===false){const needsSignIn=cfg.pickupCheckoutSignInRequired===true;card.append(node('p',needsSignIn?'खरीद के लिए अधिकृत खाते में साइन इन करें। उपलब्धता केवल देखें।':'खरीद की पूरी जाँची क्षमता अभी उपलब्ध नहीं। उपलब्धता केवल देखें।',{'role':'note'}));if(needsSignIn)card.append(node('a','साइन इन करें',{href:'#/account',class:'gs-action'}));continue;}if(cfg.mode==='live'){const disclosure=node('div',null);card.append(disclosure);const disclosed=await mountCityCommercialPublicOfferDisclosure(item,disclosure);if(!current())return;if(!disclosed)continue;}const addToBag=button('थैले में जोड़ें',()=>guarded(async x=>{
  const currentOffer=()=>valid(x)&&card.isConnected&&pin.value===requestedPin;
  const id=await session(x);if(!currentOffer())return;
  if(cfg.mode==='live'){const previous=card.querySelector('[data-city-public-offer]');previous?.parentElement?.remove();const current=node('div',null);card.append(current);const disclosed=await mountCityCommercialPublicOfferDisclosure(item,current);
   if(!currentOffer())return;
   if(!disclosed){addToBag.remove();notice('वर्तमान विक्रेता जानकारी उपलब्ध नहीं।');return;}}if(!id){notice('पहले साइन इन करें।');cards.prepend(login());return;}if(cfg.batchBagEnabled===true){
  const {addCityCommercialOfferToBag}=await import("./city-commercial-bag.js");
  if(!currentOffer())return;
  const added=await addCityCommercialOfferToBag(item,1,currentOffer);
  if(!currentOffer())return;
  if(!added){notice('यह पैक थैले में नहीं जुड़ा। थैले की मात्रा या अपने खाते की स्थिति जाँचें।');return;}
  location.hash='/workspace/customer/cart';return;
 }if(pending?.submitted){notice('पिछले ऑर्डर का परिणाम पहले सत्यापित करें।');await renderOrders(x);return;}bag=item;pending=null;await showBag(x);}));card.append(addToBag);}},()=>{
  if(sameSearch())notice('सामान की उपलब्धता की पुष्टि नहीं मिली। फिर खोजें।');
 }).finally(()=>{
  b.removeAttribute('aria-disabled');
  if(form.isConnected&&!sameSearch())notice('चुने हुए पिन और संग्रह के लिए फिर खोजें।');
 });
 });}
 async function showBag(e,resume=null){if(!user||!bag){renderGuest();return;}if(pending?.submitted){await renderOrders(e);return;}dropQuoteAction();content.replaceChildren();const item=bag;const name=node('h3',item.product_name);const label=node('label','पैक की संख्या');const qty=node('input',null,{type:'number',min:'1',max:String(item.max_quantity),value:'1',required:'',inputmode:'numeric'});label.append(qty);const slotLabel=node('label','केंद्र पर लेने का समय');const select=node('select',null,{required:'',disabled:''});slotLabel.append(select);const confirmed=node('div',null);let editRevision=0,slotsReady=false,requireNewSlot=false;const windows=new Map();
 snapshotDraft=()=>{if(!qty.isConnected||!select.isConnected||bag!==item)return null;const n=Number(qty.value);return {scope:item.id,qty:Number.isInteger(n)&&n>0&&n<=item.max_quantity?n:1,slot:uuid.test(select.value)?select.value:''};};
 const changed=()=>{if(pending?.submitted)return;editRevision++;pending=null;confirmed.replaceChildren();notice('मात्रा या समय बदला है। कुल दाम और शर्तें फिर देखें।');syncQuoteAction();};invalidateQuote=changed;
 const quoteButton=button('कुल दाम और शर्तें देखें',()=>guarded(async x=>{
 if(!slotsReady||!uuid.test(select.value)){notice('पहले केंद्र के उपलब्ध समय की नई जाँच करें।');return;}
 if(pending?.submitted){await renderOrders(x);return;}pending=null;confirmed.replaceChildren();const n=Number(qty.value),slot=select.value,revision=editRevision;
 const currentControls=()=>{if(!valid(x)||bag!==item||!qty.isConnected||!select.isConnected)return false;if(editRevision!==revision||Number(qty.value)!==n||select.value!==slot){notice('मात्रा या समय बदला है। कुल दाम और शर्तें फिर देखें।');return false;}return true;};
 const id=await session(x);if(!id||id!==user||!currentControls())return;if(!Number.isInteger(n)||n<1||n>item.max_quantity||!uuid.test(slot)){notice('सही पैक और समय चुनें।');return;}let q;try{q=await rpc('read_my_city_commercial_pickup_quote',{p_scope:item.id,p_slot:slot,p_quantity:n});}catch(err){if(currentControls())throw err;return;}if(!currentControls())return;if(q?.mode!==cfg.mode||q?.sale_model!==item.sale_model||!validQuote(q,item.id,slot,n))throw Error('QUOTE_INVALID');
 const selected=windows.get(slot);
 if(!selected||pickupTime(q.opens_at)!==selected.opens||pickupTime(q.closes_at)!==selected.closes){
  requireNewSlot=true;slotsReady=false;select.disabled=true;syncQuoteAction();
  notice('केंद्र का समय बदल गया है या उसकी पुष्टि नहीं हुई। समय फिर जाँचें और चुनें।');return;
 }
 if(!validOfferLabel(q.pickup_site_name,300)){notice('लेने के केंद्र की पुष्टि नहीं हुई। कुल दाम और शर्तें फिर देखें।');return;}
 if(typeof cfg.loadApprovedOfferTerms!=='function'){notice('सत्यापित खरीद शर्तें अभी उपलब्ध नहीं हैं।');return;}let terms;try{terms=await cfg.loadApprovedOfferTerms({scopeId:item.id,revision:q.revision,sha256:q.terms_sha256});}catch(err){if(currentControls())throw err;return;}if(!currentControls())return;if(typeof terms!=='string'||!terms.trim()||terms.length>256000||await sha256Text(terms)!==q.terms_sha256){notice('खरीद शर्तों का सत्यापन नहीं हुआ। ऑर्डर बंद है।');return;}const boundLabel=hasQuoteFoodLabel(q);if(boundLabel)bagsRequiringFoodLabel.add(item);const canReadReviewedLabel=hasReviewedFoodLabelRoute(cfg,item.category_class);const labelRequired=bagsRequiringFoodLabel.has(item)||canReadReviewedLabel;const foodLabel=boundLabel?reviewedFoodLabelFromQuote(q):canReadReviewedLabel?await readReviewedFoodLabel(cfg.readFoodLabel,item.id,q.revision):null;if(await session(x)!==id||!currentControls())return;const proof=await makeProof();if(!currentControls())return;const draft={request:crypto.randomUUID(),scope:item.id,slot,qty:n,quote:q,proof,labelRequired,foodLabel};pending=draft;
 const breakdown=pickupPriceBreakdown(q);
 confirmed.replaceChildren(node('h3','आपका पूरा हिसाब'),node('p',item.product_name+' · '+n+' पैक · '+item.net_quantity+' '+item.quantity_unit+' प्रति पैक'),node('p','लेने का केंद्र: '+q.pickup_site_name),breakdown,node('p',`समय: ${time(q.opens_at)} से ${time(q.closes_at)}`),node('p','विक्रेता की मंज़ूरी के बाद ही भुगतान शुरू होगा।'),node('h4','खरीद और वापसी की मंज़ूर शर्तें'),node('p',terms));const comparison=appendComparisonPrice(confirmed,item,q.unit_price_minor);
 appendPriceReadout(confirmed,'कुल हिसाब सुनें',[item.product_name,`${n} पैक। ${money(q.unit_price_minor)} प्रति पैक`,comparison,
  `सामान का दाम ${money(q.subtotal_minor)}। कर ${money(q.tax_minor)}। केंद्र शुल्क ${money(q.pickup_fee_minor)}। कुल देने हैं ${money(q.total_minor)}`]);
 appendCityFoodLabelNotice(confirmed,item.category_class,foodLabel);
 if(labelRequired&&!foodLabel){pending=null;notice('पैक की जाँची एलर्जी जानकारी नहीं मिली। फिर जाँचें।');return;}
 const check=node('input',null,{type:'checkbox'});const lab=node('label',labelRequired?'मैंने पैक की एलर्जी चेतावनी, मात्रा, कुल दाम, केंद्र, समय और खरीद-वापसी की शर्तें देखकर पुष्टि की।':'मैंने उत्पाद, पैक की संख्या, कुल दाम, केंद्र, लेने का समय और खरीद-वापसी की शर्तें देखकर पुष्टि की।');lab.prepend(check);const send=button('ऑर्डर भेजें',()=>guarded(async y=>{if(!check.checked){notice('पहले अपनी पुष्टि करें।');return;}if(pending!==draft||editRevision!==revision||Number(qty.value)!==n||select.value!==slot||bag!==item){if(!pending?.submitted){pending=null;confirmed.replaceChildren();notice('मात्रा या समय बदला है। कुल दाम और शर्तें फिर देखें।');}return;}const focusedSend=document.activeElement===send;
 qty.disabled=true;select.disabled=true;check.disabled=true;send.disabled=true;try{
  const result=await submit(y,draft);
  if(Object.hasOwn(pickupQuoteRecovery,result)){
   const restoreFocus=focusedSend&&(document.activeElement===document.body||document.activeElement===send);
   if(result==='REVIEW_PICKUP_AGAIN'){requireNewSlot=true;slotsReady=false;}
   changed();
   notice(pickupQuoteRecovery[result]);
   if(restoreFocus){status.tabIndex=-1;status.focus();}
  }
 }finally{
  if(!draft.submitted&&valid(y)&&bag===item){qty.disabled=false;select.disabled=!slotsReady;check.disabled=false;send.disabled=false;}
 }}));confirmed.append(lab,send);
 if(counterAssistance){
  let assistConsentRevision=0;
  check.addEventListener('change',()=>{assistConsentRevision++;});
  const aid=button('काउंटर सहायता का मसौदा बनाएँ',()=>guarded(async y=>{
   const confirmedRevision=assistConsentRevision;
   if(!check.checked){notice('पहले दाम और शर्तों की पुष्टि करें।');return;}
   if(pending!==draft||bag!==item||editRevision!==revision||Number(qty.value)!==n||select.value!==slot)return;
   if(await session(y)!==id||!valid(y)||pending!==draft||editRevision!==revision||!confirmed.isConnected)return;
   if(!check.checked||confirmedRevision!==assistConsentRevision){
    check.checked=false;
    notice('मसौदे की पुष्टि बदल गई है। दाम और शर्तें देखकर फिर पुष्टि करें।');
    return;
   }
   qty.disabled=true;select.disabled=true;check.disabled=true;send.disabled=true;aid.disabled=true;dropQuoteAction();
   try{
    const ref=await rpc(counterOps.start,{p_request:draft.request,p_scope:draft.scope,p_slot:draft.slot,
     p_quantity:draft.qty,p_reviewed_quote:draft.quote,p_confirmed:true});
    if(!valid(y)||await session(y)!==id||!confirmed.isConnected)return;
    if(!uuid.test(ref||''))throw Error('COUNTER_DRAFT_INVALID');
    pending=null;dropQuoteAction();renderCounterLookup(confirmed,id,ref);notice('मसौदे की पहचान काउंटर कर्मचारी को दें। ऑर्डर अभी नहीं भेजा गया।');
   }catch{if(valid(y))notice('मसौदे की पुष्टि नहीं मिली। इसी मसौदे की पुष्टि फिर माँगें। ऑर्डर न भेजें।');}
   finally{if(valid(y)&&aid.isConnected){check.disabled=false;aid.disabled=false;}}
  }));
  confirmed.append(aid);
 }
 notice('दाम और समय जाँचें और पुष्टि करें।');}));const wait=node('p','',{role:'status','aria-live':'polite'}),retry=button('केंद्र के समय फिर जाँचें',()=>guarded(async x=>{if(await session(x)===user&&user&&valid(x)&&bag===item)await loadSlots(x);}));quoteButton.disabled=true;retry.disabled=true;content.append(name,label,slotLabel,quoteButton,wait,retry,confirmed,button('दूसरा सामान देखें',()=>{if(!busy&&!pending?.submitted){dropQuoteAction();bag=null;pending=null;renderGuest();}}));quoteAction={action:quoteButton,retry,wait,slot:select,actor:user,item,ready:()=>slotsReady};syncQuoteAction();
 for(const control of [qty,select]){control.addEventListener('input',changed);control.addEventListener('change',changed);}
 async function loadSlots(x){
  const old=requireNewSlot?'':select.value,previousWindow=windows.get(old);
  slotsReady=false;select.disabled=true;changed();syncQuoteAction();notice('केंद्र के उपलब्ध समय जाँच रहे हैं…');
  let slots;
  try{slots=await rpc('list_my_city_commercial_pickup_slots',{p_scope:item.id});}
  catch{slots=null;}
  if(!valid(x)||bag!==item||!select.isConnected)return;
  if(!Array.isArray(slots)||slots.some(s=>typeof s?.slot_id!=='string'||!uuid.test(s.slot_id)||!(pickupTime(s.opens_at)<pickupTime(s.closes_at)))||
   new Set(slots.map(s=>s.slot_id)).size!==slots.length){
   notice('केंद्र के समय की पुष्टि नहीं हुई। कोई ऑर्डर नहीं भेजा गया। फिर जाँचें।');
   return;
  }
  windows.clear();select.replaceChildren();
  for(const s of slots){
   windows.set(s.slot_id,{opens:pickupTime(s.opens_at),closes:pickupTime(s.closes_at)});
   select.append(node('option',`${time(s.opens_at)} से ${time(s.closes_at)}`,{value:s.slot_id}));
  }
  const currentWindow=windows.get(old);
  const windowChanged=previousWindow&&currentWindow&&
   (previousWindow.opens!==currentWindow.opens||previousWindow.closes!==currentWindow.closes);
  if(currentWindow&&!windowChanged)select.value=old;
  else if((old||item.requirePickupSelection||requireNewSlot)&&slots.length){
   const prompt=windowChanged?'पुराना समय बदल गया · नया समय चुनें':old?'पुराना समय उपलब्ध नहीं · नया समय चुनें':'केंद्र का समय चुनें';
   select.prepend(node('option',prompt,{value:'',disabled:''}));
   select.value='';
  }
  slotsReady=slots.length>0;select.disabled=!slotsReady;if(slotsReady)requireNewSlot=false;changed();syncQuoteAction();
  notice(slots.length?'अपनी मात्रा और समय चुनें।':'अभी इस केंद्र पर समय उपलब्ध नहीं है।');
 }
 if(resume?.scope===item.id){qty.value=String(resume.qty);if(resume.slot)select.append(node('option','पहले चुना समय · पात्रता फिर जाँचें',{value:resume.slot}));syncQuoteAction();notice('पुराना चुनाव वापस मिला। दाम और समय की पात्रता फिर जाँचें।');return;}await loadSlots(e);}
 async function submit(e,confirmedDraft=null){const draft=pending;if(!draft||offline()||draft.submitted===true||confirmedDraft!==draft)return;const id=await session(e);if(!valid(e)||!id||draft!==pending||offline())return;
  let current;
  try{
   current=await rpc('read_my_city_commercial_pickup_quote',{p_scope:draft.scope,p_slot:draft.slot,p_quantity:draft.qty});
  }catch{}
  if(!valid(e)||await session(e)!==id||draft!==pending||offline())return;
  const reviewed=draft.quote;
  if(current&&(current.pickup_location_id!==reviewed.pickup_location_id||
   current.pickup_site_name!==reviewed.pickup_site_name))return 'REVIEW_PICKUP_AGAIN';
  if(hasQuoteFoodLabel(reviewed)&&(!current||!sameReviewedFoodLabel(reviewedFoodLabelFromQuote(current),draft.foodLabel)))return 'REVIEW_LABEL_AGAIN';
  if(!current||Object.keys(current).length!==Object.keys(reviewed).length||
   !Object.entries(reviewed).every(([key,value])=>Object.hasOwn(current,key)&&current[key]===value))return 'REVIEW_AGAIN';
  if(draft.labelRequired&&!hasQuoteFoodLabel(reviewed)){
   const label=await readReviewedFoodLabel(cfg.readFoodLabel,draft.scope,reviewed.revision);
   if(!valid(e)||await session(e)!==id||draft!==pending||offline())return;
   if(!sameReviewedFoodLabel(label,draft.foodLabel))return 'REVIEW_LABEL_AGAIN';
  }
  draft.submitted=true;try{const order=await rpc('submit_my_city_commercial_pickup',{p_request_id:draft.request,p_scope:draft.scope,p_slot:draft.slot,p_quantity:draft.qty,p_reviewed_quote:draft.quote,p_proof_sha256:draft.proof.hash,p_confirmed:true});if(!valid(e)||await session(e)!==id)return;if(!uuid.test(order))throw Error('ORDER_INVALID');proofs.set(order,draft.proof.raw);pending=null;bag=null;notice('ऑर्डर सर्वर पर दर्ज है। विक्रेता की मंज़ूरी बाकी।');await renderOrders(e);}catch(_){if(!valid(e))return;notice('ऑर्डर की स्थिति अभी स्पष्ट नहीं है। वही अनुरोध दोबारा न भेजें; पहले उसकी अलग सर्वर पुष्टि जाँचें।');content.append(node('p','अनुरोध पहचान · '+draft.request,{'data-pickup-unknown-request':'true'}),button('मेरे ऑर्डर जाँचें',refresh));}}
 function renderCounterLookup(target,id,initialRef=''){
  const panel=node('section',null,{class:'gs-card','data-city-counter-assist-buyer':'true'});
  const label=node('label','काउंटर मसौदे की पहचान'),input=node('input',null,{type:'text',maxlength:'36',autocomplete:'off',spellcheck:'false'});
  input.value=initialRef;label.append(input);
  const details=node('div',null),state=node('p',initialRef?'यह पहचान केवल आवंटित काउंटर के साथ साझा करें।':'',{role:'status'});
  let draftRevision=0;
  const read=button('काउंटर मसौदा जाँचें',()=>guarded(async e=>{
   details.replaceChildren();const ref=input.value.trim(),revision=draftRevision;
   const currentDraft=()=>panel.isConnected&&revision===draftRevision&&input.value.trim()===ref;
   if(!uuid.test(ref)){state.textContent='सही मसौदा पहचान भरें।';return;}
   if(await session(e)!==id||!valid(e)||!currentDraft())return;
   const result=await rpc(counterOps.read,{p_draft:ref,p_role:'BUYER'});
   if(!valid(e)||await session(e)!==id||!currentDraft())return;
   const q=result?.reviewed_quote;
   if(result?.draft_id!==ref||!q||q.mode!=='test'||!uuid.test(q.offer_scope_id||'')||!uuid.test(q.pickup_slot_id||'')||
    !Number.isInteger(result.quantity)||result.quantity<1||result.quantity>100||
    !validQuote(q,q.offer_scope_id,q.pickup_slot_id,result.quantity)||result.total_minor!==q.total_minor||
    !validOfferLabel(result.product_name,300)||!validOfferLabel(q.pickup_site_name,300))throw Error('COUNTER_DRAFT_INVALID');
   const labels={AWAITING_COUNTER_REVIEW:'काउंटर की समीक्षा बाकी है।',COUNTER_REVIEWED:'काउंटर की समीक्षा दर्ज है। अंतिम पुष्टि आप करेंगे।',
    EXPIRED:'मसौदे की समयसीमा खत्म हुई। नए दाम और समय जाँचें।',ORDER_PLACED:'ऑर्डर सर्वर पर दर्ज है। इसे मेरे ऑर्डर में देखें।'};
   if(!Object.hasOwn(labels,result.status))throw Error('COUNTER_STATE_INVALID');
   state.textContent=labels[result.status];
   details.append(node('p',result.product_name+' · केंद्र '+q.pickup_site_name),pickupPriceBreakdown(q),
    node('p',time(q.opens_at)+' से '+time(q.closes_at)));
   const previous=counterProofs.get(ref);
   if(result.status==='ORDER_PLACED'&&!previous||!['COUNTER_REVIEWED','ORDER_PLACED'].includes(result.status))return;
   if(typeof cfg.loadApprovedOfferTerms!=='function')return;
   const terms=await cfg.loadApprovedOfferTerms({scopeId:q.offer_scope_id,revision:q.revision,sha256:q.terms_sha256});
   if(!valid(e)||await session(e)!==id||!currentDraft())return;
   if(typeof terms!=='string'||!terms.trim()||terms.length>256000||await sha256Text(terms)!==q.terms_sha256)throw Error('COUNTER_TERMS_INVALID');
   if(!valid(e)||!currentDraft())return;
   const food=hasQuoteFoodLabel(q)?reviewedFoodLabelFromQuote(q):null;
   if(hasQuoteFoodLabel(q)&&!food)throw Error('COUNTER_LABEL_INVALID');
   details.append(node('h4','खरीद और वापसी की मंज़ूर शर्तें'),node('p',terms));
   if(food)appendCityFoodLabelNotice(details,'VILLAGE_FOOD',food);
   const consent=node('label',food?'मैंने एलर्जी चेतावनी, दाम, केंद्र, समय और शर्तें देखकर पुष्टि की।':'मैंने दाम, केंद्र, समय और शर्तें देखकर पुष्टि की।');
   const checked=node('input',null,{type:'checkbox'});consent.prepend(checked);
   let consentRevision=0;
   checked.addEventListener('change',()=>{consentRevision++;});
   const send=button(previous?'उसी ऑर्डर की पुष्टि फिर जाँचें':'अपने खाते से ऑर्डर भेजें',()=>guarded(async x=>{
    const confirmedRevision=consentRevision;
    if(!checked.checked||!currentDraft()||await session(x)!==id||!valid(x)||!currentDraft()||!details.contains(checked))return;
    if(!checked.checked||consentRevision!==confirmedRevision){
     checked.checked=false;
     state.textContent='ऑर्डर की पुष्टि बदल गई है। शर्तें देखकर फिर पुष्टि करें।';
     return;
    }
    checked.checked=false;checked.disabled=true;send.disabled=true;input.disabled=true;read.disabled=true;
    try{
     let proof=counterProofs.get(ref);
     if(!proof){proof=await makeProof();if(!valid(x))return;counterProofs.set(ref,proof);}
     const order=await rpc(counterOps.submit,{p_draft:ref,p_reviewed_quote:q,p_proof_sha256:proof.hash,p_confirmed:true});
     if(!valid(x)||await session(x)!==id)return;
     const saved=await rpc(counterOps.read,{p_draft:ref,p_role:'BUYER'});
     if(!valid(x)||await session(x)!==id)return;
     if(!uuid.test(order||'')||saved?.draft_id!==ref||saved.order_id!==order||saved.status!=='ORDER_PLACED')throw Error('COUNTER_RESULT_INVALID');
     proofs.set(order,proof.raw);counterProofs.delete(ref);bag=null;pending=null;
     await renderOrders(x);
     if(valid(x))notice('ऑर्डर सर्वर पर दर्ज है। विक्रेता की मंज़ूरी बाकी है।');
    }catch{if(valid(x))state.textContent='ऑर्डर की पुष्टि अभी नहीं मिली। यही मसौदा और पुष्टि फिर जाँचें। नया ऑर्डर न बनाएँ।';}
    finally{if(valid(x)){checked.disabled=false;input.disabled=false;read.disabled=false;send.disabled=false;}}
   }));
   details.append(consent,send);
  }));
  input.addEventListener('input',()=>{draftRevision++;details.replaceChildren();state.textContent='';});
  panel.append(node('h3','काउंटर की मदद से ऑर्डर'),node('p','मसौदे की पहचान के लिए निजी मोबाइल नंबर की ज़रूरत नहीं है। अंतिम ऑर्डर अपने खाते से भेजें।'),label,read,state,details);target.replaceChildren(panel);
 }
 async function renderPickupRecovery(e,id){
  const draft=pending?.submitted===true?pending:null;let recovery=null;
  if(cfg.mode==='test'&&cfg.pickupRequestRecovery){try{const m=await import('./rich-pickup-request-recovery.mjs');if(m.isPickupRequestRecoveryClient(cfg.pickupRequestRecovery)&&cfg.pickupRequestRecovery.actor===id)recovery=cfg.pickupRequestRecovery;}catch{}}
  if(!valid(e)||!id)return;
  if(!draft&&!recovery)return;
  const box=node('section',null,{'data-pickup-request-recovery':'true','aria-label':'पहले भेजे ऑर्डर की पुष्टि'}),state=node('p',draft?'अनुरोध भेजा गया था, परिणाम की अलग पुष्टि आवश्यक है। नया या वही ऑर्डर फिर न भेजें।':'पुराने अनुरोध की पहचान से केवल सर्वर स्थिति जाँचें।',{'role':'status','aria-live':'polite'});
  box.append(node('h3','पहले भेजे ऑर्डर की पुष्टि'),state);
  if(draft)box.append(node('p','अनुरोध पहचान · '+draft.request,{'data-pickup-unknown-request':'true'}));
  if(!recovery){box.append(node('p','अलग सर्वर पुष्टि अभी स्वीकृत नहीं है। ऑर्डर दोबारा न भेजें; मदद लें।'),node('a','मदद लें',{href:'#/help',class:'gs-action'}));content.append(box);return;}
  let input=null;if(!draft){const lab=node('label','पहले भेजे अनुरोध की पहचान');input=node('input',null,{type:'text',maxlength:'36',autocomplete:'off',spellcheck:'false',required:''});lab.append(input);box.append(lab);}
  const action=button('सिर्फ अनुरोध की सर्वर पुष्टि जाँचें',()=>guarded(async x=>{
   const request=draft?.request??input.value.trim();if(!uuid.test(request)){state.textContent='सही 36-अक्षर अनुरोध पहचान भरें।';return;}
   if(draft&&pending!==draft||await session(x)!==id||!valid(x)||!box.isConnected)return;
   action.disabled=true;state.textContent='अलग सर्वर पुष्टि जाँची जा रही है…';
   try{const answer=await recovery.read(request);if(!valid(x)||await session(x)!==id||!box.isConnected||draft&&pending!==draft)return;
    if(answer.requestId!==request||answer.retryAllowed!==false)throw Error('RECOVERY_INVALID');
    if(answer.status==='NO_MATCH'){state.textContent='इस अनुरोध की पक्की पुष्टि नहीं मिली। यह दोबारा भेजने की अनुमति नहीं है; मदद लें।';return;}
    if(answer.status!=='FOUND'||answer.mode!==cfg.mode||!uuid.test(answer.orderId)||draft&&answer.amountMinor!==draft.quote.total_minor)throw Error('RECOVERY_INVALID');
    if(draft){if(['ORDER_CREATED','SELLER_ACCEPTED','PAYMENT_PENDING','PACKED'].includes(answer.orderStatus)&&sha.test(draft.proof?.raw||''))proofs.set(answer.orderId,draft.proof.raw);pending=null;bag=null;}
    state.textContent='अनुरोध की सर्वर पुष्टि मिली · '+(labels[answer.orderStatus]||'सर्वर स्थिति उपलब्ध')+' · '+money(answer.amountMinor)+'। कोई नया ऑर्डर नहीं भेजा गया।';
    box.append(node('p','ऑर्डर पहचान · '+answer.orderId,{'data-pickup-recovered-order':'true'}));action.remove();input?.remove();box.append(button('मेरे ऑर्डर फिर खोलें',refresh));
   }catch{if(valid(x)&&box.isConnected)state.textContent='अलग पुष्टि अभी उपलब्ध नहीं है। अनुरोध फिर न भेजें; अधिकृत मदद लें।';}
   finally{if(valid(x)&&box.isConnected&&action.isConnected)syncRecoveryAction();}
  }));const wait=node('p','',{role:'status','aria-live':'polite','data-pickup-recovery-wait':'true'});box.append(action,wait);content.append(box);recoveryAction={actor:id,action,wait};syncRecoveryAction();
 }
 const paymentStates={PENDING:'पुष्टि बाकी',AUTHORIZED:'अधिकृत, संग्रह बाकी',CAPTURED:'सर्वर ने प्राप्त बताया',PARTIALLY_REFUNDED:'आंशिक धनवापसी सर्वर पर दर्ज',REFUNDED:'धनवापसी सर्वर पर दर्ज',FAILED:'भुगतान विफल',CANCELLED:'भुगतान रद्द',REVIEW:'स्वतंत्र समीक्षा बाकी'};
 const settledPaymentStages={CAPTURED:1,PARTIALLY_REFUNDED:2,REFUNDED:3};
 const exactKeys=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).sort().join('|')===[...keys].sort().join('|');
 const paymentStatusOK=(v,o)=>exactKeys(v,['orderId','status','amountMinor','currency'])&&v.orderId===o.order_id&&typeof v.status==='string'&&Object.hasOwn(paymentStates,v.status)&&isAmount(v.amountMinor)&&v.amountMinor>=100&&v.amountMinor===o.amount_minor&&v.currency==='INR';
 const paymentPreparedOK=(v,o)=>exactKeys(v,['orderId','checkout'])&&v.orderId===o.order_id&&exactKeys(v.checkout,['keyId','providerOrderId','amountMinor','currency','mode'])&&v.checkout.mode===cfg.mode&&v.checkout.currency==='INR'&&v.checkout.amountMinor===o.amount_minor&&v.checkout.amountMinor>=100&&
  typeof v.checkout.keyId==='string'&&typeof v.checkout.providerOrderId==='string'&&/^rzp_test_[A-Za-z0-9]{1,100}$/.test(v.checkout.keyId||'')&&/^order_LOCAL[A-Za-z0-9]{1,100}$/.test(v.checkout.providerOrderId||'');
 function mountPayment(card,o,id,slotPaymentAllowed){
  const attempted=paymentAttempts.get(o.order_id);
  const initial=o.order_status==='SELLER_ACCEPTED'&&o.payment_status==='NOT_STARTED'&&!attempted;
  const needsRead=Boolean(attempted)||o.order_status==='PAYMENT_PENDING'||['CREATED','PENDING','AUTHORIZED','FAILED','REVIEW'].includes(o.payment_status);
  if(!initial&&!needsRead)return;
  const reviewedRead=cfg.mode==='test'&&typeof cfg.readPaymentStatus==='function',reviewed=reviewedRead&&typeof cfg.startPayment==='function'&&typeof cfg.openPaymentCheckout==='function'&&typeof cfg.confirmPaymentCheckout==='function';
  const box=node('section',null,{'data-city-payment-state':'true'}),state=node('p','',{'role':'status','aria-live':'polite'});box.append(state);card.append(box);
  const showState=()=>{const v=paymentAttempts.get(o.order_id);state.textContent=v?.amountMinor===o.amount_minor&&Object.hasOwn(paymentStates,v.status)?'भुगतान की सर्वर पुष्टि: '+paymentStates[v.status]+'। दोबारा भुगतान न करें।':'भुगतान की अलग सर्वर पुष्टि जरूरी है। नया भुगतान न खोलें।';};
  async function showVerifiedPayment(v,x){
   if(!paymentStatusOK(v,o))throw Error('PAYMENT_STATUS_INVALID');
   const previous=paymentAttempts.get(o.order_id);
   const previousStage=settledPaymentStages[previous?.status]??0;
   const nextStage=settledPaymentStages[v.status]??0;
   if(previous?.amountMinor===o.amount_minor&&nextStage<previousStage){
    state.textContent='पहले की सर्वर पुष्टि: '+paymentStates[previous.status]+'। नई स्थिति पहले सत्यापित भुगतान से नहीं मिलती। दोबारा भुगतान न करें।';
    return;
   }
   paymentAttempts.set(o.order_id,{amountMinor:o.amount_minor,status:v.status});
   showState();
   if(!['CAPTURED','PARTIALLY_REFUNDED','REFUNDED'].includes(v.status))return;
   if(box.contains(document.activeElement)){status.tabIndex=-1;status.focus();}
   try{
    await renderOrders(x);
    if(valid(x))notice('भुगतान की सर्वर पुष्टि: '+paymentStates[v.status]+'। दोबारा भुगतान न करें।');
   }catch{
    if(valid(x))notice('सर्वर पुष्टि मिली; ऑर्डर सूची फिर खोलें। दोबारा भुगतान न करें।');
   }
  }
  const read=button('सिर्फ भुगतान की सर्वर स्थिति जाँचें',()=>guarded(async x=>{
   if(await session(x)!==id||!valid(x)||!box.isConnected||offline())return;
   read.setAttribute('aria-disabled','true');state.textContent='अलग भुगतान रिकॉर्ड जाँचा जा रहा है…';
   try{const v=await cfg.readPaymentStatus({orderId:o.order_id});if(!valid(x)||await session(x)!==id||!box.isConnected||offline())return;await showVerifiedPayment(v,x);}
   catch{if(valid(x)&&box.isConnected)state.textContent='भुगतान की पक्की पुष्टि नहीं मिली। दोबारा भुगतान न करें; अधिकृत मदद लें।';}
   finally{if(read.isConnected)read.removeAttribute('aria-disabled');}
  }));
  if(needsRead){if(reviewedRead){showState();box.append(read);}else state.textContent='भुगतान की अलग सर्वर पुष्टि अभी स्वीकृत नहीं है। दोबारा भुगतान न करें।';return;}
  if(!reviewed){state.textContent='भुगतान सेवा अभी सक्रिय नहीं है।';return;}
  if(!payablePickup(o)){state.textContent='ऑर्डर या केंद्र की पुष्टि नहीं हुई। भुगतान बंद है। स्थिति फिर जाँचें।';return;}
  if(!slotPaymentAllowed||cancelRequests.has(o.order_id)){state.textContent='नई खरीद शर्तों या रद्द करने की जाँच बाकी है। भुगतान बंद है।';return;}
  state.textContent='केवल एक बार नियंत्रित टेस्ट भुगतान खोलें।';
  const pay=button('सुरक्षित भुगतान खोलें',()=>guarded(async x=>{
   if(document.hidden)return;
   const version=foregroundVersion;
   const foreground=()=>!document.hidden&&version===foregroundVersion;
   const stopped=()=>{
    if(foreground())return false;
    pay.removeAttribute('aria-disabled');
    state.textContent='भुगतान शुरू नहीं किया। ऑर्डर जाँचकर फिर से भुगतान बटन दबाएँ।';
    return true;
   };
   if(await session(x)!==id||!valid(x)||offline()||!box.isConnected||paymentAttempts.has(o.order_id)||cancelRequests.has(o.order_id))return;
   if(stopped())return;
   // A seller decision, centre closure or another tab may have changed this order.
   pay.setAttribute('aria-disabled','true');
   state.textContent='भुगतान से पहले ऑर्डर और केंद्र की जाँच हो रही है…';
   let current,owner;
   try{
    const rows=await rpc('list_my_city_commercial_orders',{p_limit:orderListLimit});
    if(!valid(x)||stopped())return;
    owner=await session(x);
    if(validOrderList(rows))current=rows.find(row=>row.order_id===o.order_id);
   }catch{ /* No payment request was sent. Require a fresh order list. */ }
   if(!valid(x)||offline()||!box.isConnected)return;
   if(stopped())return;
   if(owner!==id||!payablePickup(current)||!samePickupTerms(current,o)||paymentAttempts.has(o.order_id)||cancelRequests.has(o.order_id)){
    if(document.activeElement===pay)ordersRefresh.focus();
    pay.remove();
    state.textContent='ऑर्डर या केंद्र की ताज़ा पुष्टि नहीं मिली। भुगतान शुरू नहीं किया। स्थिति फिर जाँचें।';
    return;
   }
   // From here any transport uncertainty, dismissal or malformed response is
   // readback only. No callback/provider reference is stored in the UI map.
   paymentAttempts.set(o.order_id,{amountMinor:o.amount_minor,status:'UNKNOWN'});pay.disabled=true;pay.remove();showState();box.append(read);
   try{
    const prepared=await cfg.startPayment({orderId:o.order_id});if(!valid(x)||await session(x)!==id||!box.isConnected||offline())return;
    if(!foreground())return;
    if(!paymentPreparedOK(prepared,o))throw Error('PAYMENT_BINDING_INVALID');
    const result=await cfg.openPaymentCheckout(prepared.checkout);if(!valid(x)||await session(x)!==id||!box.isConnected||offline())return;
    if(result===null){state.textContent='भुगतान विंडो बंद हुई। पहले सर्वर की अलग पुष्टि जाँचें; दोबारा भुगतान न खोलें।';return;}
    if(!exactKeys(result,['providerPaymentId','providerOrderId','signature'])||
     typeof result.providerPaymentId!=='string'||typeof result.signature!=='string'||!/^pay_[A-Za-z0-9]{1,100}$/.test(result.providerPaymentId||'')||result.providerOrderId!==prepared.checkout.providerOrderId||!sha.test(result.signature||''))throw Error('PAYMENT_CALLBACK_INVALID');
    const v=await cfg.confirmPaymentCheckout({orderId:o.order_id,providerPaymentId:result.providerPaymentId,providerOrderId:result.providerOrderId,signature:result.signature});
    if(!valid(x)||await session(x)!==id||!box.isConnected||offline())return;
    await showVerifiedPayment(v,x);
   }catch{if(valid(x)&&box.isConnected)state.textContent='भुगतान की स्थिति अभी स्पष्ट नहीं है। सिर्फ सर्वर स्थिति जाँचें; दोबारा भुगतान न खोलें।';}
  }));box.append(pay);
  if(cfg.slotReplacementEnabled===true)pay.setAttribute('data-city-slot-payment','true');
 }
 // A proof may be shown only in the foreground and only after the owner's
 // latest explicit action. Hiding never cancels or repeats a checkout.
 let proofVersion=0;
 function concealProofs(){
  proofVersion++;
  for(const output of section.querySelectorAll('[data-commercial-proof]'))output.remove();
  for(const control of section.querySelectorAll('[data-proof-label]')){
   control.textContent=control.dataset.proofLabel;
   control.removeAttribute('data-proof-label');
   control.setAttribute('aria-expanded','false');
  }
 }
 let foregroundVersion=0;
 const leaveForeground=()=>{foregroundVersion++;concealProofs();};
 const visibilityChanged=()=>{if(document.hidden)leaveForeground();};
 function proofButton(card,order,actor,raw){
  const label=raw?'केंद्र पर देने का एकबारगी प्रमाण दिखाएँ':'थैले का एकबारगी प्रमाण दिखाएँ';
  const show=button(label,()=>{
   const visible=show.hasAttribute('data-proof-label');
   concealProofs();
   if(visible||document.hidden)return;
   const version=proofVersion;
   const current=()=>version===proofVersion&&card.isConnected&&!document.hidden&&!offline();
   void guarded(async x=>{
    if(await session(x)!==actor||!valid(x)||!current()||!await pickupSiteStillActive(order,actor,x)||!current())return;
    const code=raw||(await (await import("./city-commercial-bag.js")).readCityCommercialBagPickupProof(order.order_id));
    if(!valid(x)||await session(x)!==actor||!current()||!valid(x))return;
    if(!code||(raw&&proofs.get(order.order_id)!==raw)){
     notice('प्रमाण की पुष्टि नहीं हुई। ऑर्डर और केंद्र की स्थिति फिर जाँचें।');
     return;
    }
    card.append(node('output',code,{'aria-label':'आपका एकबारगी पिकअप प्रमाण','data-commercial-proof':'true'}));
    show.dataset.proofLabel=label;
    show.textContent='प्रमाण छिपाएँ';
    show.setAttribute('aria-expanded','true');
   });
  });
  show.setAttribute('aria-expanded','false');
  return show;
 }
 function validPickupTerms(row){
  // Legacy reissue eligibility alone does not attest centre availability.
  return row?.pickup_site_active===true&&row.mode===cfg.mode&&
   row.currency==='INR'&&
   Number.isSafeInteger(row.amount_minor)&&row.amount_minor>0&&Number.isSafeInteger(row.quantity)&&row.quantity>0&&
   typeof row.seller_of_record_id==='string'&&uuid.test(row.seller_of_record_id)&&validOfferLabel(row.pickup_site_name,300)&&
   ['INDEPENDENT_SELLER_ONLINE','FRANCHISE_RETAIL_OWNED'].includes(row.sale_model)&&
   pickupTime(row.opens_at)<pickupTime(row.closes_at);
 }
 function validPickupProofOrder(row){
  return validPickupTerms(row)&&row.order_status==='PACKED'&&row.payment_status==='CAPTURED';
 }
 function payablePickup(row){
  return validPickupTerms(row)&&row.amount_minor>=100&&row.order_status==='SELLER_ACCEPTED'&&row.payment_status==='NOT_STARTED';
 }
 function samePickupInstant(a,b){
  const fraction=value=>(/\.(\d+)/.exec(value)?.[1]??'').padEnd(6,'0');
  return pickupTime(a)===pickupTime(b)&&fraction(a)===fraction(b);
 }
 function samePickupTerms(current,order){
  return current.sale_model===order.sale_model&&
   samePickupInstant(current.opens_at,order.opens_at)&&samePickupInstant(current.closes_at,order.closes_at)&&
   current.currency===order.currency&&current.amount_minor===order.amount_minor&&current.quantity===order.quantity&&
   current.seller_of_record_id===order.seller_of_record_id&&current.pickup_site_name===order.pickup_site_name;
 }
 async function pickupSiteStillActive(order,actor,epoch,reissue=false){
  if(!validPickupProofOrder(order)){
   notice('केंद्र की पुष्टि नहीं हुई। प्रमाण दिखाने से पहले स्थिति फिर जाँचें।');
   return false;
  }
  const rows=await rpc('list_my_city_commercial_orders',{p_limit:orderListLimit});
  if(!valid(epoch)||await session(epoch)!==actor)return false;
  const current=validOrderList(rows)?rows.find(row=>row.order_id===order.order_id&&row.mode===cfg.mode):null;
  if(validPickupProofOrder(current)&&(!reissue||current.proof_reissue_possible===true)&&samePickupTerms(current,order))return true;
  await renderOrders(epoch);
  return false;
 }
 function renderBuyAgain(card, order, actor) {
  const box = node('section', null, {'data-city-buy-again':'true'});
  const status = node('p', '', {role:'status',tabindex:'-1'});
  const offerDetails = node('div', null);
  let reviewed = null;
  const match = ['id','revision','sale_model','category_class','product_name','sku_code','public_name',
   'net_quantity','quantity_unit','location_name','unit_price_minor','tax_per_unit_minor','pickup_fee_minor','max_quantity'];
  async function currentOffer(e) {
   if (!box.isConnected || pending?.submitted || await session(e)!==actor || !valid(e)) return;
   const result = await rpc(BUY_AGAIN_OP, {p_order:order.order_id});
   if (!box.isConnected || !valid(e) || await session(e)!==actor || !valid(e)) return;
   if (result?.actor_id!==actor || result.order_id!==order.order_id || result.mode!=='test') throw Error('INVALID_BUY_AGAIN');
   if (result.status==='UNAVAILABLE' && result.offer===null) return null;
   const offer = result.offer;
   if (result.status!=='AVAILABLE' || !validOffer(offer) || offer.mode!=='test' ||
    !Number.isSafeInteger(offer.revision) || offer.revision<1 || !validOfferLabel(offer.location_name,300)) throw Error('INVALID_BUY_AGAIN');
   return offer;
  }
  function show(offer) {
   reviewed = offer;
   offerDetails.replaceChildren();
   if (offer === null) {
    status.textContent='इसी सामान का सत्यापित ऑफ़र इस पिकअप केंद्र पर अभी उपलब्ध नहीं है।';
    return;
   }
   offerDetails.append(node('p',offer.product_name+' · '+offer.net_quantity+' '+offer.quantity_unit+' प्रति पैक'),
    node('p','आज का पैक भाव '+money(offer.unit_price_minor)+' · कर '+money(offer.tax_per_unit_minor)+' · केंद्र शुल्क '+money(offer.pickup_fee_minor)),
    node('p','लेने का केंद्र: '+offer.location_name),
    node('p',`इस जाँच में अधिकतम ${offer.max_quantity} पैक।`),
    node('p','थैले में नया समय और पूरी खरीद की शर्तें जाँचें।'),
    button(bag?'इस पैक से थैला बदलें':'एक पैक थैले में जोड़ें',()=>guarded(async e=>{
     if (reviewed!==offer || !offerDetails.isConnected) return;
     try {
      const fresh = await currentOffer(e);
      if (fresh===undefined) return;
      if (!fresh || match.some(key=>fresh[key]!==offer[key])) {
       const moveFocus = offerDetails.contains(document.activeElement);
       show(fresh);
       if (fresh) status.textContent='ऑफ़र बदल गया है। नया पैक, भाव और केंद्र देखकर फिर पुष्टि करें।';
       if (moveFocus) status.focus();
       return;
      }
      bag = {...fresh,requirePickupSelection:true};
      pending = null;
      snapshotDraft = null;
      location.hash='/workspace/customer/cart';
     } catch {
      if (!valid(e) || !box.isConnected) return;
      const moveFocus = offerDetails.contains(document.activeElement);
      reviewed = null;
      offerDetails.replaceChildren();
      status.textContent='नया ऑफ़र नहीं खुला। फिर खरीदें दबाकर दोबारा देखें।';
      if (moveFocus) status.focus();
     }
    })));
  }
  box.append(button('फिर खरीदें',()=>guarded(async e=>{
   reviewed = null;
   offerDetails.replaceChildren();
   status.textContent='वर्तमान ऑफ़र जाँच रहे हैं…';
   try {
    const offer = await currentOffer(e);
    if (offer===undefined) {
     if (box.isConnected && valid(e)) status.textContent='पहले पिछले अनुरोध की स्थिति देखें।';
     return;
    }
    status.textContent='';
    show(offer);
   } catch {
    if (box.isConnected && valid(e)) status.textContent='नया ऑफ़र नहीं खुला। फिर खरीदें दबाकर दोबारा देखें।';
   }
  })),status,offerDetails);
  card.append(box);
 }
 // This review component has no transport fallback or write capability.
 function mountTestBatchReceipt(card,order,actor){
  const panel=node('section',null,{'data-test-batch-receipt':'true'});
  const details=node('div',null,{'aria-live':'polite'});
  let reading=false;
  const action=button('मूल खरीदारी विवरण देखें',async()=>{
   if(reading||busy||networkLocked||offline()||!panel.isConnected)return;
   const e=epoch;
   const current=()=>valid(e)&&panel.isConnected&&!networkLocked&&!offline()&&actor===user;
   reading=true;
   action.setAttribute('aria-disabled','true');
   details.textContent='मूल खरीदारी का विवरण जाँच रहे हैं…';
   try{
    if(await session(e)!==actor||!current())return;
    const receipt=await cfg.readTestBatchReceipt(order.order_id);
    if(!current()||await session(e)!==actor||!current())return;
    if(receipt===null){details.textContent='इस ऑर्डर का संयुक्त खरीदारी विवरण नहीं मिला।';return;}
    if(!validTestBatchReceipt(receipt,order))throw Error('BATCH_RECEIPT_INVALID');
    details.replaceChildren(
     node('p',receipt.order_count+' अलग ऑर्डर · दर्ज करते समय कुल '+money(receipt.total_minor)),
     node('p','मूल केंद्र शुल्क '+money(receipt.total_pickup_fee_minor)+' इस राशि में शामिल है।'),
     node('p','यह मूल खरीदारी का विवरण है। मौजूदा भुगतान स्थिति हर ऑर्डर पर अलग देखें।')
    );
   }catch{if(current())details.textContent='मूल खरीदारी का विवरण सत्यापित नहीं हुआ। फिर जाँचें।';}
   finally{reading=false;action.removeAttribute('aria-disabled');}
  });
  panel.append(action,details);
  card.append(panel);
 }
 function validTestBatchReceipt(receipt,order){
  if(!exactKeys(receipt,['batch_id','order_count','total_minor','total_pickup_fee_minor','currency','mode','payment_model','orders'])||
   typeof receipt.batch_id!=='string'||!uuid.test(receipt.batch_id)||receipt.mode!=='test'||receipt.currency!=='INR'||
   receipt.payment_model!=='SEPARATE_CANONICAL_ORDER_PAYMENTS'||!Array.isArray(receipt.orders)||
   receipt.orders.length<1||receipt.orders.length>12||receipt.orders.length!==receipt.order_count)return false;
  const seen=new Set();
  let total=0,fee=0,requested=false;
  for(const item of receipt.orders){
   if(!exactKeys(item,['order_id','total_minor','pickup_fee_minor','separate_payment_obligation'])||
    typeof item.order_id!=='string'||!uuid.test(item.order_id)||seen.has(item.order_id)||!isAmount(item.total_minor)||item.total_minor<100||
    !isAmount(item.pickup_fee_minor)||item.pickup_fee_minor>item.total_minor||item.separate_payment_obligation!==true)return false;
   seen.add(item.order_id);
   total+=item.total_minor;
   fee+=item.pickup_fee_minor;
   if(item.order_id===order.order_id&&item.total_minor===order.amount_minor)requested=true;
  }
  return requested&&receipt.total_minor===total&&receipt.total_pickup_fee_minor===fee;
 }
 async function renderOrders(e){
  invalidateQuote=null;snapshotDraft=null;discardUnsubmitted();dropRecoveryAction();dropRatings();
  for(const child of [...content.children])if(child!==ordersRefresh)child.remove();
  notice('सर्वर से ऑर्डर की ताज़ा स्थिति जाँच रहे हैं…');
  const id=await session(e);if(!valid(e))return;
  if(!id){content.replaceChildren(login());notice('निजी ऑर्डर बिना साइन इन नहीं दिखेंगे।');return;}
  if(ordersRefresh.parentElement!==content)content.append(ordersRefresh);
  if(cfg.firstReadOnly){
   content.append(node('p','यहाँ केवल परीक्षण ऑर्डर की दर्ज स्थिति देख सकते हैं।'));
  }else{
   if(counterAssistance){const assist=node('div',null);content.append(assist);renderCounterLookup(assist,id);}
   await renderPickupRecovery(e,id);if(!valid(e))return;
  }
  let rows;
  try{
   rows=await rpc('list_my_city_commercial_orders',{p_limit:orderListLimit});
   if(!valid(e)||await session(e)!==id)return;
   if(!validOrderList(rows))throw Error('ORDERS_INVALID');
  }catch{
   if(valid(e))notice('ऑर्डर की ताज़ा स्थिति नहीं मिली। स्थिति फिर जाँचें।');
   return;
  }
  const currentRows=rows.filter(row=>row.mode===cfg.mode);
  notice(currentRows.length?'आपके सर्वर से जुड़े ऑर्डर।':'अभी कोई ऑर्डर नहीं मिला।');
 for(const o of currentRows){
 if(cancelRequests.get(o.order_id)?.acknowledged&&!['CANCELLED','CANCEL_REQUESTED'].includes(o.order_status)){
  const card=node('article',null,{class:'gs-card','data-commercial-order':o.order_id});
  card.append(node('h3',o.product_name),node('p',o.order_number),
   node('p','रद्द करने के अनुरोध की पुष्टि मिली। ऑर्डर की नई स्थिति मिलने तक भुगतान न करें और केंद्र न जाएँ।'));
  content.append(card);
  continue;
 }
 const declined=o.order_status==='SELLER_REJECTED';const declinedUnpaid=declined&&o.payment_status==='NOT_STARTED';const card=node('article',null,{class:'gs-card','data-commercial-order':o.order_id});card.append(node('h3',o.product_name),node('p',`${o.seller_name} · ${o.quantity} पैक · ${declinedUnpaid?'मूल राशि ':''}${money(o.amount_minor)}`),node('p',`${labels[o.order_status]} · ${o.order_number}`),node('p',(declined?'बुकिंग में दर्ज केंद्र: ':'लेने का केंद्र: ')+o.pickup_site_name),node('p','भुगतान: '+(typeof o.payment_status==='string'&&{__proto__:null,NOT_STARTED:'अभी शुरू नहीं',CREATED:'तैयार',PENDING:'पुष्टि बाकी',AUTHORIZED:'अधिकृत, संग्रह बाकी',CAPTURED:'प्राप्त',FAILED:'विफल',CANCELLED:'रद्द',REFUNDED:'वापस हुआ',PARTIALLY_REFUNDED:'आंशिक वापस'}[o.payment_status]||'जाँच आवश्यक')));
 if(declinedUnpaid)card.append(node('p','इस ऑर्डर के लिए कोई भुगतान देय नहीं है।'));
 if(cfg.firstReadOnly){content.append(card);continue;}
 if(o.order_status==='PACKED'&&cancelRequests.delete(o.order_id)){
  notice('ऑर्डर का पैक तैयार हो चुका है। रद्द करने का अनुरोध दर्ज नहीं हुआ।');
 }
 const closed=o.pickup_site_active===false&&['ORDER_CREATED','SELLER_ACCEPTED','PAYMENT_PENDING','PACKED'].includes(o.order_status);
 if(declined){
  card.append(node('p','विक्रेता ने यह ऑर्डर स्वीकार नहीं किया। इस ऑर्डर के लिए केंद्र न जाएँ।',{'data-commercial-pickup-next':'true'}));
 }else if(closed){
  card.append(node('p','इस ऑर्डर का केंद्र अभी उपलब्ध नहीं है। अभी केंद्र न जाएँ। यहीं स्थिति फिर जाँचें या मदद लें।',{'data-commercial-pickup-next':'true'}));
 }else if(o.order_status==='PACKED'&&o.payment_status==='CAPTURED'){
  const pickup=node('div',null,{'data-commercial-pickup-next':'true'});
  const opens=orderTime(o.opens_at),closes=orderTime(o.closes_at);
  if(validPickupProofOrder(o)){
   const window=node('p','बुकिंग में दर्ज समय: ');
   window.append(node('time',time(o.opens_at),{datetime:opens.toISOString()}),' से ',node('time',time(o.closes_at),{datetime:closes.toISOString()}));
   const now=Date.now();
   let guidance='दर्ज समय चल रहा है। केंद्र जाने से पहले अपना एकबारगी प्रमाण तैयार रखें।';
   if(now>=closes.valueOf())guidance='आपके डिवाइस के समय के अनुसार दर्ज समय बीत चुका है। केंद्र जाने से पहले स्थिति फिर जाँचें।';
   else if(now<opens.valueOf())guidance='दर्ज समय अभी शुरू नहीं हुआ है। उसी समय के बीच केंद्र जाएँ।';
   pickup.append(window,node('p',guidance));
  }else pickup.append(node('p','दर्ज समय की पुष्टि उपलब्ध नहीं है। केंद्र जाने से पहले स्थिति फिर जाँचें।'));
  card.append(pickup);
 }else if(o.order_status==='PAYMENT_PENDING'&&o.payment_status==='CAPTURED'){
  card.append(node('p','भुगतान मिला। केंद्र जाने से पहले पैक तैयार होने की पुष्टि देखें।',{'data-commercial-pickup-next':'true'}));
 }else if(o.order_status==='DELIVERED'){
  card.append(node('p','सामान सौंपने का रिकॉर्ड दर्ज है। अब केंद्र जाने की ज़रूरत नहीं है।',{'data-commercial-pickup-next':'true'}));
  if(cfg.buyAgainEnabled===true&&cfg.mode==='test'&&cfg.pickupCheckoutEnabled===true)renderBuyAgain(card,o,id);
 }
 if(['ORDER_CREATED','SELLER_ACCEPTED','PAYMENT_PENDING'].includes(o.order_status)){
 const old=cancelRequests.get(o.order_id),box=node('section',null,{'data-commercial-cancel':'true'}),lab=node('label','रद्द करने का कारण'),reason=node('select',null,{required:''});
 for(const [v,t] of [['CHANGED_MIND','मन बदल गया'],['DUPLICATE_ORDER','दोहरा ऑर्डर'],['OTHER','अन्य कारण']])reason.append(node('option',t,{value:v}));lab.append(reason);if(old){reason.value=old.reason;reason.disabled=true;}
 const check=node('input',null,{type:'checkbox'}),consent=node('label','पैकिंग से पहले यह ऑर्डर रद्द करने का अनुरोध भेजें।');consent.prepend(check);
 let confirmationRevision=0;
 reason.addEventListener('change',()=>{confirmationRevision++;check.checked=false;});
 check.addEventListener('change',()=>{confirmationRevision++;});
 const action=button(old?'इसी रद्द अनुरोध की स्थिति जाँचें':'रद्द करने का अनुरोध भेजें',()=>guarded(async x=>{
  if(!check.checked){notice('पहले रद्द करने की पुष्टि करें।');return;}
  const revision=confirmationRevision, confirmedReason=reason.value;
  if(await session(x)!==id||!valid(x)||!box.isConnected)return;
  if(confirmationRevision!==revision||reason.value!==confirmedReason||!check.checked){
   check.checked=false;
   notice('रद्द करने का कारण या पुष्टि बदल गई है। फिर पुष्टि करें।');
   return;
  }
  const existing=cancelRequests.get(o.order_id);
  const draft=existing??{request:crypto.randomUUID(),reason:confirmedReason};
  if(!['CHANGED_MIND','DUPLICATE_ORDER','OTHER'].includes(draft.reason))return;
  cancelRequests.set(o.order_id,draft);
  const focusAction=document.activeElement===action;
  action.setAttribute('aria-disabled','true');
  notice('रद्द करने का अनुरोध सर्वर से जाँच रहे हैं…');
  try{
   const answer=await rpc('request_my_city_commercial_cancel',{p_order:o.order_id,p_request:draft.request,p_reason:draft.reason,p_confirmed:true});
   if(!valid(x)||await session(x)!==id)return;
   if(!['CANCELLED','CANCEL_REQUESTED'].includes(answer))throw Error('CANCEL_INVALID');
   proofs.delete(o.order_id);
   draft.acknowledged=true;
  }catch{
   if(!valid(x)||await session(x)!==id)return;
  }finally{
   action.removeAttribute('aria-disabled');
  }
  await renderOrders(x);
  if(!valid(x)||user!==id)return;
  const retry=content.querySelector(`[data-commercial-order="${o.order_id}"] [data-commercial-cancel]`);
  if(retry&&cancelRequests.get(o.order_id)===draft&&!draft.acknowledged){
   notice('रद्द करने की स्थिति अभी स्पष्ट नहीं है। पहले सर्वर की स्थिति जाँचें; दोबारा भुगतान न करें।');
  }
  if(focusAction&&document.activeElement===document.body){status.tabIndex=-1;status.focus();}
 }));box.append(lab,consent,action,node('p','यदि भुगतान या उसकी स्थिति अस्पष्ट है तो स्टॉक और पैसा अलग जाँच तक रुके रहेंगे।'));card.append(box);
 }
 if(['CANCEL_REQUESTED','CANCELLED'].includes(o.order_status)){
  proofs.delete(o.order_id);cancelRequests.delete(o.order_id);
  let detail=null;
  try{detail=await rpc('read_my_city_commercial_cancel',{p_order:o.order_id});}catch{/* The verified order can still be shown without refund details. */}
  if(!valid(e)||await session(e)!==id)return;
  const disposition=detail?.orderId===o.order_id&&detail.status===o.order_status?detail.paymentDisposition:null;
  let message='धनवापसी की पुष्टि अभी उपलब्ध नहीं है। स्थिति फिर जाँचें।';
  if(o.order_status==='CANCEL_REQUESTED'){
   message='रद्द करने का अनुरोध दर्ज है। पुष्टि बाकी है। अभी धनवापसी की पुष्टि नहीं हुई है।';
  }else if(disposition==='NO_PROVIDER_INTENT'){
   message='भुगतान शुरू नहीं हुआ था। रद्द करने की पुष्टि हो गई।';
  }else if(disposition==='FULL_REFUND_VERIFIED'){
   message='पूरी धनवापसी सर्वर पर सत्यापित है।';
  }
  card.append(node('p',message));
 }

 // Detached review-only Q90. The feature is deliberately unavailable by default
 // and cannot be enabled by query/storage. Current signed review governs payment.
 let slotPaymentAllowed=true;
 if(cfg.mode==='test'&&cfg.slotReplacementEnabled===true&&o.order_status==='SELLER_ACCEPTED'&&o.payment_status==='NOT_STARTED'&&!paymentAttempts.has(o.order_id)){
  slotPaymentAllowed=false;
  const box=node('section',null,{'data-city-slot-replacement':'true'});card.append(box);
  const showWindow=row=>`अभी का समय: ${time(row.opens_at)} से ${time(row.closes_at)}`;
  const savedWindow=node('p','');
  const hold=node('p','समय और भुगतान की सुरक्षित जाँच जारी है।',{role:'status'});
  box.append(node('h4','केंद्र पर सामान लेने का समय'),savedWindow,hold);
  let a=null;
  try{if(typeof cfg.readSlotReplacement==='function')a=await cfg.readSlotReplacement({orderId:o.order_id});}catch{}
  if(!valid(e)||await session(e)!==id||offline())return;
  if(a?.orderId===o.order_id&&a.status==='PROFILE_REVIEW_REQUIRED'&&a.paymentAllowed===false&&uuid.test(a.slotId||'')){
   // The first order list can predate the replacement status. Read the order again
   // before presenting its times as the current booking.
   let updatedOrder=null;
   try{
    const currentOrders=await rpc('list_my_city_commercial_orders',{p_limit:orderListLimit});
    updatedOrder=validOrderList(currentOrders)?currentOrders.find(row=>row.order_id===o.order_id&&row.mode===cfg.mode):null;
   }catch{}
   if(!valid(e)||await session(e)!==id||offline())return;
   if(updatedOrder?.order_status==='SELLER_ACCEPTED'&&updatedOrder.payment_status==='NOT_STARTED'&&orderTime(updatedOrder.opens_at)<orderTime(updatedOrder.closes_at)){
    savedWindow.textContent=showWindow(updatedOrder);
    hold.textContent='नया समय सर्वर पर दर्ज है। नए समय की अलग सुरक्षित मंज़ूरी तक भुगतान और सामान सौंपना बंद है।';
   }else hold.textContent='दर्ज समय की पुष्टि अभी नहीं मिली। स्थिति फिर जाँचें। भुगतान और सामान सौंपना बंद है।';
  }else if(a?.orderId===o.order_id&&a.status==='AVAILABLE'&&a.paymentAllowed===true&&uuid.test(a.packetId||'')&&uuid.test(a.requestId||'')&&validQuote(a.quote,a.quote?.offer_scope_id,a.quote?.pickup_slot_id,o.quantity)&&uuid.test(a.quote.offer_scope_id||'')&&uuid.test(a.quote.pickup_slot_id||'')&&pickupTime(a.quote.opens_at)<pickupTime(a.quote.closes_at)&&a.quote.total_minor===o.amount_minor&&a.quote.pickup_site_name===o.pickup_site_name&&typeof a.terms==='string'&&a.terms.length<=4096&&await sha256Text(a.terms)===a.quote.terms_sha256&&typeof cfg.applySlotReplacement==='function'){
   if(!valid(e)||await session(e)!==id||offline())return;
   slotPaymentAllowed=true;savedWindow.textContent=showWindow(o);hold.textContent='पुराना समय सुरक्षित है। नया समय चुनना वैकल्पिक है।';
   const picked=node('div',null);let choosing=false;
   const choose=button('दूसरा समय देखें',()=>guarded(async x=>{
    if(await session(x)!==id||!valid(x)||offline())return;
    const focusReview=document.activeElement===choose;
    choosing=true;card.querySelector('[data-city-slot-payment]')?.remove();choose.disabled=true;
    const q=a.quote;
    const newWindow=node('h5',`नया समय: ${time(q.opens_at)} से ${time(q.closes_at)}`,{tabindex:'-1'});
    picked.replaceChildren(newWindow,node('p','वही केंद्र: '+q.pickup_site_name),node('p',`सामान ${money(q.subtotal_minor)} + कर ${money(q.tax_minor)} + केंद्र ${money(q.pickup_fee_minor)} = ${money(q.total_minor)}`),node('p','पहले का माल, दाम और समय तब तक सुरक्षित हैं जब तक सर्वर नया समय स्वीकार नहीं करता।'),node('h4','मंज़ूर शर्तें'),node('p',a.terms));
    const check=node('input',null,{type:'checkbox'}),label=node('label','मैंने नया समय, वही केंद्र, कुल दाम और शर्तें पढ़कर पुष्टि की।');label.prepend(check);
    const change=button('नए समय की पुष्टि करें',()=>guarded(async y=>{
     if(!choosing||!check.checked){notice('पहले नए समय की पुष्टि करें।');return;}
     if(await session(y)!==id||!valid(y)||offline())return;
     check.disabled=true;change.setAttribute('aria-disabled','true');
     try{
      const result=await cfg.applySlotReplacement({orderId:o.order_id,packetId:a.packetId,requestId:a.requestId,quote:q,confirmed:true});
      if(!valid(y)||await session(y)!==id||offline())return;
      if(result?.status!=='PROFILE_REVIEW_REQUIRED'||result.orderId!==o.order_id||result.slotId!==q.pickup_slot_id||result.paymentAllowed!==false)throw Error('SLOT_REPLACE_UNCERTAIN');
      await renderOrders(y);if(valid(y))notice('नया समय दर्ज है। अलग सुरक्षित मंज़ूरी तक भुगतान न करें।');
     }catch{if(valid(y)){
      const focusRetry=picked.contains(document.activeElement);
      const retry=button('समय की स्थिति फिर जाँचें',refresh);
      notice('समय बदलने की स्थिति अभी स्पष्ट नहीं है। नया अनुरोध या भुगतान न करें; सर्वर की स्थिति फिर जाँचें।');
      picked.replaceChildren(retry);
      if(focusRetry)retry.focus();
     }}
    }));
    picked.append(label,change,button('पुराना समय जाँचें',refresh));
    if(focusReview)newWindow.focus();
   }));
   box.append(choose,picked);
  }else if(a?.orderId===o.order_id&&['UNAVAILABLE','NOT_APPLICABLE'].includes(a.status)&&a.paymentAllowed===true){
   slotPaymentAllowed=true;savedWindow.textContent=showWindow(o);hold.textContent='नया समय उपलब्ध नहीं। पुराना समय सुरक्षित है।';
  }else hold.textContent='नए समय की सुरक्षित स्थिति उपलब्ध नहीं। भुगतान करने से पहले स्थिति फिर जाँचें।';
 }
 if(cfg.mode==='test'&&typeof cfg.readTestBatchReceipt==='function')mountTestBatchReceipt(card,o,id);
 mountPayment(card,o,id,slotPaymentAllowed);
 if(!closed&&validPickupProofOrder(o)){
  const raw=proofs.get(o.order_id);
  if(raw||cfg.batchBagEnabled===true)card.append(proofButton(card,o,id,raw));
  if(!raw){if(o.proof_reissue_possible===true&&typeof cfg.authorizeProofReissue==='function'){
 const f=node('form',null),eLabel=node('label','अपने खाते का ईमेल'),email=node('input',null,{type:'email',required:'',autocomplete:'username',maxlength:'254'}),pLabel=node('label','पासवर्ड दोबारा भरें'),pw=node('input',null,{type:'password',required:'',autocomplete:'current-password',maxlength:'128'});eLabel.append(email);pLabel.append(pw);f.append(node('p','नया प्रमाण माँगने के लिए खाते की सुरक्षित पुष्टि आवश्यक है। पुराना प्रमाण अमान्य हो जाएगा।'),eLabel,pLabel,node('button','सुरक्षित नया प्रमाण माँगें',{type:'submit',class:'gs-action'}));card.append(f);
 f.addEventListener('submit',ev=>{ev.preventDefault();guarded(async x=>{const now=await session(x);if(!valid(x)||now!==id||offline()||!await pickupSiteStillActive(o,id,x,true)){pw.value='';return;}const requestId=crypto.randomUUID(),fresh=await makeProof(),credentials={orderId:o.order_id,requestId,email:email.value,password:pw.value};pw.value='';let yes;try{yes=await cfg.authorizeProofReissue(credentials);}finally{credentials.password='';}if(!valid(x)||yes?.approved!==true||yes.orderId!==o.order_id||yes.requestId!==requestId||await session(x)!==id)return;const order=await rpc('reissue_my_city_commercial_pickup_proof',{p_order_id:o.order_id,p_request_id:requestId,p_new_sha256:fresh.hash,p_confirmed:true});if(!valid(x)||await session(x)!==id||order!==o.order_id)throw Error('PROOF_REISSUE_INVALID');proofs.set(order,fresh.raw);await renderOrders(x);});});
 }else card.append(node('p','प्रमाण इस सत्र में उपलब्ध नहीं। सुरक्षित खाता पुनः-जाँच आवश्यक है।'));}}
 if(cfg.mode==='test'&&cfg.pickupRatingsEnabled===true&&typeof cfg.loadPickupRatings==='function'&&['DELIVERED','RETURN_REQUESTED','RETURNED','REFUND_PENDING','REFUNDED','DISPUTED'].includes(o.order_status)){
  const target=node('section',null,{'data-city-pickup-ratings':'true'});
  const open=button('इस पिकअप पर निजी राय दें',async()=>{
   if(busy||offline()||networkLocked||user!==id||!target.isConnected)return;
   dropRatings();
   const entryEpoch=epoch,version=ratingsGeneration;
   const isCurrent=()=>version===ratingsGeneration&&valid(entryEpoch)&&user===id&&!networkLocked&&!offline()&&target.isConnected;
   const ratingRpc=async(name,args)=>{
    if(!isCurrent()||await session(entryEpoch)!==id||!isCurrent())throw Error('RATING_ACCOUNT_CHANGED');
    const result=await rpc(name,args);
    if(!isCurrent()||await session(entryEpoch)!==id||!isCurrent())throw Error('RATING_ACCOUNT_CHANGED');
    return result;
   };
   try{
    const {mountPickupRatings}=await cfg.loadPickupRatings();
    if(isCurrent())ratingsMount=mountPickupRatings(target,{orderId:o.order_id,rpc:ratingRpc,isCurrent});
   }catch{if(isCurrent())notice('निजी राय अभी नहीं खोली जा सकी। फिर जाँचें।');}
  });
  card.append(open,target);
 }
 content.append(card);}content.append(button('सामान खोजें',()=>{if(!busy){bag=null;renderGuest();}}));}
 const onSessionChanged=()=>{epoch++;busy=false;invalidateQuote=null;clear();user=null;content.replaceChildren();if(networkLocked){showReconnect();return;}if(path.includes('/orders')||path.endsWith('/overview')||path==='/workspace/customer')guarded(renderOrders);else renderGuest();};
 const guestReconnect=()=>cfg.firstReadOnly&&(path==='/'||path==='/commercial-city'||Object.hasOwn(collections,path));
 function showReconnect(){
  content.hidden=true;
  if(guestReconnect()){
   reconnect.replaceChildren(node('p','उपलब्धता की पिछली जानकारी हटा दी गई है।'));
   if(!offline())reconnect.append(button('सामान की खोज फिर खोलें',()=>{
    if(disposed||offline()||!networkLocked||!guestReconnect())return;
    networkLocked=false;
    content.hidden=false;
    reconnect.replaceChildren();
    renderGuest({restoredCollection:offlineCollection});
    offlineCollection='';
    content.querySelector('input[name="pin"]')?.focus();
   }));
   return;
  }
  reconnect.replaceChildren(node('p','थैले और निजी रिकॉर्ड की जानकारी छिपी है।'));
  if(!offline())reconnect.append(button('सुरक्षित थैला फिर खोलें',()=>void reopen()));
 }
 async function reopen(){if(disposed||offline()||busy||!networkLocked)return;busy=true;const e=++epoch;try{const id=await session(e);if(!valid(e)||offline())return;if(!id){clear();content.replaceChildren(login());notice('खाते की अनुमति नहीं मिली। पुराना थैला हटा दिया गया।');}else{const draft=offlineDraft;offlineDraft=null;const orders=path.includes('/orders')||path.endsWith('/overview')||path==='/workspace/customer'||pending?.submitted===true;networkLocked=false;content.hidden=false;reconnect.replaceChildren();if(orders){content.replaceChildren(node('p','निजी रिकॉर्ड फिर खोलने से पहले सर्वर की नई स्थिति जाँचें।'),button('मेरे ऑर्डर जाँचें',refresh));}else if(draft?.scope===bag?.id){await showBag(e,draft);}else renderGuest();notice('खाता फिर जाँचा गया। अब दाम या पिछली स्थिति खुद जाँचें।');}networkLocked=false;content.hidden=false;reconnect.replaceChildren();}catch{if(valid(e)){clear();user=null;content.replaceChildren(login());notice('खाते की पुष्टि नहीं मिली। पुराना थैला हटा दिया गया।');networkLocked=false;content.hidden=false;reconnect.replaceChildren();}}finally{if(valid(e)){busy=false;syncQuoteAction();}}}
 const networkLost=()=>{if(disposed)return;if(!networkLocked&&guestReconnect())offlineCollection=content.querySelector('select[name="collection"]')?.value??'';dropRecoveryAction();dropQuoteAction();dropRatings();if(!networkLocked&&pending?.submitted!==true)offlineDraft=snapshotDraft?.()??null;networkLocked=true;epoch++;busy=false;proofs.clear();counterProofs.clear();if(pending?.submitted===true){offlineDraft=null;}else discardUnsubmitted();snapshotDraft=null;invalidateQuote=null;content.replaceChildren();showReconnect();notice(guestReconnect()?'नेटवर्क नहीं है। खोज के लिए फिर जुड़ें।':'नेटवर्क नहीं है। थैला इसी टैब में है; कोई ऑर्डर अपने-आप नहीं जाएगा।');};
 const networkBack=()=>{if(!disposed&&networkLocked){showReconnect();notice(guestReconnect()?'नेटवर्क लौटा। उपलब्धता के लिए खोज फिर खोलें।':'नेटवर्क लौटा। पहले अपना खाता फिर जाँचें। कोई कार्रवाई अपने-आप नहीं होगी।');}};
 window.addEventListener('pagehide',leaveForeground);document.addEventListener('visibilitychange',visibilityChanged);
 window.addEventListener('offline',networkLost);window.addEventListener('online',networkBack);
 window.addEventListener('gramsetu:staging-session-changed',onSessionChanged);
 function navigate(next,{initialPin=""}={}){if(!cityCommercialBuyerEnabled(next))return;dropRecoveryAction();dropQuoteAction();dropRatings();discardUnsubmitted();if(next!==path){clearTransferredPin();offlineCollection='';}path=next;epoch++;busy=false;if(networkLocked){content.replaceChildren();showReconnect();return;}if(typeof initialPin==='string'&&validPin(initialPin)){lastPin=initialPin;transferredPin=true;}concealProofs();title.textContent=path.includes('/orders')?orderTitle:collectionTitles[path]||'शहर के केंद्र से सामान लें';if(path.includes('/orders')||path.endsWith('/overview')||path==='/workspace/customer')guarded(renderOrders);else if(path.endsWith('/cart')&&bag)guarded(async e=>{const id=await session(e);if(valid(e)&&id&&bag)await showBag(e);else renderGuest();});else renderGuest();}
 navigate(path);if(offline())networkLost();
 return{navigate,hide(){dropRecoveryAction();dropQuoteAction();dropRatings();epoch++;busy=false;discardUnsubmitted();clearTransferredPin();concealProofs();for(const n of section.querySelectorAll('[data-test-batch-receipt]'))n.remove();},dispose(){disposed=true;epoch++;clear();window.removeEventListener('gramsetu:staging-session-changed',onSessionChanged);window.removeEventListener('pagehide',leaveForeground);document.removeEventListener('visibilitychange',visibilityChanged);window.removeEventListener('offline',networkLost);window.removeEventListener('online',networkBack);section.remove();}};
}
