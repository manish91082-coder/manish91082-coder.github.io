// Explicit default-off, test-only commercial home flow; no query/storage enabling.
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i,SHA=/^[0-9a-f]{64}$/;
const actorOf=s=>{const id=s?.user?.id??s?.user_id;return typeof id==='string'&&UUID.test(id)?id.toLowerCase():null;};
const N=(tag,t,attrs={})=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
const rupee=n=>new Intl.NumberFormat('hi-IN',{style:'currency',currency:'INR'}).format(n/100);
const time=s=>new Intl.DateTimeFormat('hi-IN',{timeZone:'Asia/Kolkata',dateStyle:'short',timeStyle:'short'}).format(new Date(s));
const testRole=(role,tab)=>role==='customer'&&['orders','home'].includes(tab)?'BUYER':role==='seller'&&['orders','home'].includes(tab)?'SELLER':role==='delivery'&&['deliveries','home'].includes(tab)?'COURIER':role==='partner'&&['deliveries','tasks'].includes(tab)?'COURIER':null;
const safeString=v=>typeof v==='string'&&v.length>0&&v.length<=300;
const int=v=>Number.isSafeInteger(v)&&v>=0;
const validPin=v=>typeof v==='string'&&/^[1-9][0-9]{5}$/.test(v);
const timestamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const uuid=v=>typeof v==='string'&&UUID.test(v);
const same=(a,b)=>uuid(a)&&uuid(b)&&a.toLowerCase()===b.toLowerCase();
const actions={BUYER:['NONE','CANCEL'],SELLER:['NONE','ACCEPT','PACK','OFFER'],COURIER:['NONE','RECEIVE','HANDOVER']};
const actionLabel={CANCEL:'बिना भुगतान का ऑर्डर रद्द करें',ACCEPT:'ऑर्डर स्वीकार करें',PACK:'सीलबंद पैक दर्ज करें',OFFER:'कूरियर को माल सौंपने की पेशकश',RECEIVE:'माल की प्राप्ति दर्ज करें',HANDOVER:'ग्राहक को माल सौंपना दर्ज करें'};
const statuses={ORDER_CREATED:'विक्रेता की मंज़ूरी बाकी',SELLER_ACCEPTED:'विक्रेता ने मंज़ूरी दी',PAYMENT_PENDING:'भुगतान की जाँच',PACKED:'पैक तैयार / डिलीवरी प्रक्रिया',DELIVERED:'सामान सौंपा गया',CANCELLED:'रद्द'};
const recoveryLabels={FAILED_HELD:'डिलीवरी की कोशिश सफल नहीं हुई — माल रोका गया है',RETURN_OFFERED_HELD:'सुरक्षित वापसी के लिए माल रोककर रखा गया है',RETURNED_TO_SOURCE_HELD:'माल स्रोत केंद्र तक पहुँचा, अलग समीक्षा बाकी'};
const paymentLabels={NO_PAYMENT:'भुगतान नहीं हुआ',PENDING:'भुगतान लंबित',AUTHORIZED:'भुगतान की जाँच',CAPTURED:'टेस्ट भुगतान server पर दर्ज',FAILED:'भुगतान विफल',CANCELLED:'भुगतान रद्द',PARTIALLY_REFUNDED:'आंशिक रिफंड',REFUNDED:'रिफंड'};
export function cityCommercialHomeEnabled(role,tab,config){return config?.enabled===true&&config?.homeTestEnabled===true&&config.mode==='test'&&typeof config.getSession==='function'&&typeof config.callRpc==='function'&&!!testRole(role,tab)&&(!(role==='partner'&&tab==='tasks')||config.richHomeReadOnly===true);}
function field(f,label,name,type='text',attrs={}){const w=N('label',label),i=N('input',null,{name,type,required:'',autocomplete:'off',...attrs});w.append(i);f.append(w);return i;}
function consent(f,label){const w=N('label'),c=N('input',null,{type:'checkbox',required:''});w.append(c,document.createTextNode(label));f.append(w);return c;}
function detail(el,entries){const d=N('dl');for(const [k,v] of entries)d.append(N('dt',k),N('dd',String(v)));el.append(d);}
function validEnvelope(v,role,actor,check){return v?.mode==='test'&&v.role===role&&same(v.actor_id,actor)&&Array.isArray(v.rows)&&v.rows.length<=20&&v.rows.every(check);}
function validWork(v,role){return uuid(v?.order_id)&&safeString(v.product_name)&&Number.isInteger(v.quantity)&&v.quantity>=1&&v.quantity<=100&&int(v.total_minor)&&v.total_minor>0&&Object.hasOwn(statuses,v.order_status)&&Object.hasOwn(paymentLabels,v.payment_status)&&actions[role].includes(v.action)&&timestamp(v.opens_at)&&timestamp(v.closes_at)&&Date.parse(v.opens_at)<Date.parse(v.closes_at)&&timestamp(v.eligible_until)&&(v.action!=='PACK'||uuid(v.authorization_id))&&(!Object.hasOwn(v,'recovery_status')||(Object.hasOwn(recoveryLabels,v.recovery_status)&&v.order_status==='PACKED'&&v.action==='NONE'));}
function validOption(v){return ['contract_id','scope_id','slot_id'].every(k=>uuid(v?.[k]))&&safeString(v.product_name)&&safeString(v.seller_name)&&validPin(v.pincode)&&Number.isInteger(v.max_quantity)&&v.max_quantity>=1&&v.max_quantity<=100&&['unit_price_minor','tax_per_unit_minor','delivery_fee_minor'].every(k=>int(v[k]))&&timestamp(v.opens_at)&&timestamp(v.closes_at)&&Date.parse(v.opens_at)<Date.parse(v.closes_at);}
function validAddress(v){return uuid(v?.review_id)&&safeString(v.district)&&validPin(v.pincode)&&typeof v.confirmed==='boolean'&&typeof v.review_current==='boolean';}
function validQuote(q,opt,address,quantity){return q&&same(q.home_quote_scope_id,opt.scope_id)&&same(q.slot_id,opt.slot_id)&&same(q.address_review_id,address.review_id)&&q.quantity===quantity&&q.currency==='INR'&&q.status==='REVIEW_ONLY_NOT_BOOKABLE'&&q.home_delivery_active===false&&q.reserved===false&&SHA.test(q.home_terms_sha256)&&q.product_name===opt.product_name&&q.seller_name===opt.seller_name&&q.delivery_pin===address.pincode&&['unit_price_minor','subtotal_minor','tax_minor','delivery_fee_minor','total_minor'].every(k=>int(q[k]))&&q.subtotal_minor===q.unit_price_minor*quantity&&q.total_minor===q.subtotal_minor+q.tax_minor+q.delivery_fee_minor&&q.total_minor>0&&timestamp(q.review_until)&&Date.parse(q.review_until)>Date.now()+60000&&timestamp(q.opens_at)&&timestamp(q.closes_at);}
const proofText=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
async function digest(v){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),x=>x.toString(16).padStart(2,'0')).join('');}
export function mountCityCommercialHome(panel,role,tab,config){
 panel.replaceChildren();if(!cityCommercialHomeEnabled(role,tab,config))return {dispose(){panel.replaceChildren();}};
 const r=testRole(role,tab),proofs=new Map(),retries=new Map();let generation=0,disposed=false,busy=false,refreshPending=false,owner=null;
 const heading=N('h3','घर तक डिलीवरी · नियंत्रित परीक्षण'),note=N('p',config.richHomeReadOnly?'यह केवल अधिकृत TEST रिकॉर्ड पढ़ना है। वास्तविक डिलीवरी, भुगतान या नया बदलाव नहीं।':'यह वास्तविक डिलीवरी या भुगतान सेवा नहीं है। केवल अधिकृत टेस्ट खाते और जाँचे गए रिकॉर्ड।'),refresh=N('button','रिकॉर्ड फिर देखें',{type:'button',class:'gs-action'}),status=N('p','',{role:'status','aria-live':'polite'}),content=N('div');panel.append(heading,note);if(r==='COURIER')panel.append(N('p','कूरियर की कमाई का अलग सत्यापित हिसाब अभी उपलब्ध नहीं है।'));panel.append(refresh,status,content);
 const active=g=>!disposed&&generation===g&&panel.isConnected;
 function clearSecrets(){proofs.clear();retries.clear();owner=null;}
 async function verify(expected){const a=actorOf(await config.getSession(true));if(!a||expected&&a!==expected){clearSecrets();throw Error('SESSION_CHANGED');}if(owner&&a!==owner)clearSecrets();owner=a;return a;}
 function fail(){content.replaceChildren();status.textContent='रिकॉर्ड सत्यापित नहीं हुआ। खाता और कनेक्शन फिर जाँचें।';}
 async function rpc(name,args,actor,g){await verify(actor);if(!active(g))throw Error('SCOPE_CHANGED');const value=await config.callRpc(name,args);await verify(actor);if(!active(g))throw Error('SCOPE_CHANGED');return value;}
 function finish(){
  busy=false;
  if(disposed)return;
  if(refreshPending){
   refreshPending=false;
   void load();
  }else refresh.disabled=false;
 }
 async function load(){
  if(disposed||busy)return;
  busy=true;refresh.disabled=true;
  try{await readWork();}finally{finish();}
 }
 async function readWork(successNotice='वर्तमान रिकॉर्ड सर्वर से सत्यापित हैं।'){
  const g=++generation;
  content.replaceChildren();status.textContent='सर्वर के रिकॉर्ड खुल रहे हैं…';
  try{
   const actor=await verify();
   const work=await rpc('list_my_city_commercial_home_work',{p_role:r,p_limit:20},actor,g);
   if(!active(g))return;
   if(!validEnvelope(work,r,actor,v=>validWork(v,r))||config.richHomeReadOnly&&work.rows.some(v=>v.action!=='NONE'))throw Error('INVALID_QUEUE');
   if(r==='BUYER'&&!config.richHomeReadOnly){
    const addresses=await rpc('list_my_city_commercial_home_address_reviews',{},actor,g);
    const opts=await rpc('list_my_city_commercial_home_checkout_options',{p_limit:20},actor,g);
    if(!active(g))return;
    if(!Array.isArray(addresses)||addresses.length>20||!addresses.every(validAddress)||!validEnvelope(opts,r,actor,validOption))throw Error('INVALID_OPTIONS');
    renderBuyer(addresses,opts.rows,actor,g);
   }
   const sec=N('section');
   sec.append(N('h4',r==='BUYER'?'मेरे घर डिलीवरी ऑर्डर':'आज का अधिकृत काम'));
   if(!work.rows.length)sec.append(N('p','इस काम के लिए अभी कोई रिकॉर्ड नहीं।'));
   for(const row of work.rows)renderWork(sec,row,actor,g);
   content.append(sec);status.textContent=successNotice;
  }catch{if(active(g))fail();}
 }
 function renderBuyer(addresses,options,actor,g){const sec=N('section');sec.append(N('h4','घर का जाँचा पता और भाव'));const valid=addresses.filter(a=>a.review_current);for(const a of valid){const card=N('article',null,{class:'gs-card'});detail(card,[['ज़िला',a.district],['पिन',a.pincode],['पता',a.confirmed?'आपने पुष्टि की':'आपकी पुष्टि बाकी']]);if(!a.confirmed){const form=N('form'),c=consent(form,'यह जाँचा हुआ मेरा पता है।'),b=N('button','पता स्वीकार करें',{type:'submit'});form.append(b);form.onsubmit=e=>{e.preventDefault();if(!c.checked)return;void mutate(form,actor,g,'address:'+a.review_id,'confirm_my_city_commercial_home_address',{p_review_id:a.review_id,p_confirmed:true},v=>same(v,a.review_id));};card.append(form);}sec.append(card);}const eligible=valid.filter(a=>a.confirmed);
 const matchingOptions=options.map(option=>({option,addresses:eligible.filter(a=>a.pincode===option.pincode)}))
  .filter(entry=>entry.addresses.length);
 if(!matchingOptions.length){
  const message=!eligible.length?'अभी कोई वर्तमान जाँचा हुआ पता पुष्ट नहीं है।':
   !options.length?'अभी घर डिलीवरी के जाँचे हुए विकल्प नहीं मिले।':
   'आपके पुष्ट पते के पिन कोड के लिए कोई जाँचा हुआ डिलीवरी विकल्प नहीं मिला।';
  sec.append(N('p',message,{role:'status'}));
 }
 for(const {option:opt,addresses:matches} of matchingOptions){const card=N('article',null,{class:'gs-card'});card.append(N('h5',opt.product_name));detail(card,[['विक्रेता',opt.seller_name],['पैक दाम',rupee(opt.unit_price_minor)],['प्रस्तावित डिलीवरी शुल्क',rupee(opt.delivery_fee_minor)],['समय',time(opt.opens_at)+' से '+time(opt.closes_at)]]);const form=N('form'),label=N('label','अपना जाँचा पता'),select=N('select',null,{required:''});for(const a of matches)select.append(N('option',a.district+' · '+a.pincode,{value:a.review_id}));label.append(select);form.append(label);const qty=field(form,'पैक की संख्या','quantity','number',{min:'1',max:String(opt.max_quantity),value:'1',step:'1'});const b=N('button','सही कुल भाव देखें',{type:'submit'}),quoteArea=N('div');form.append(b);card.append(form,quoteArea);
  let selectionVersion=0;
  const clearQuote=()=>{
   selectionVersion++;
   quoteArea.replaceChildren();
  };
  select.onchange=qty.oninput=clearQuote;
  form.onsubmit=async e=>{
   e.preventDefault();if(busy)return;
   const a=matches.find(x=>x.review_id===select.value),n=Number(qty.value);
   if(!a||!Number.isInteger(n)||n<1||n>opt.max_quantity)return;
   clearQuote();
   const version=selectionVersion;
   const currentSelection=()=>version===selectionVersion&&select.value===a.review_id&&Number(qty.value)===n;
   busy=true;refresh.disabled=true;b.disabled=true;
   try{
    const q=await rpc('read_my_city_commercial_home_quote',{p_scope_id:opt.scope_id,p_slot_id:opt.slot_id,p_address_review_id:a.review_id,p_quantity:n},actor,g);
    if(!active(g)||!currentSelection())return;
    if(!validQuote(q,opt,a,n))throw Error('QUOTE_INVALID');
    renderQuote(quoteArea,q,opt,a,actor,g,currentSelection,[select,qty]);
   }catch{
    if(active(g)&&currentSelection())quoteArea.append(N('p','भाव उपलब्ध नहीं। फिर जाँचें।'));
   }finally{b.disabled=false;finish();}
  };
  sec.append(card);
 }
 content.append(sec);
 }
 function renderQuote(area,q,opt,a,actor,g,currentSelection,selectionControls){detail(area,[['पता',a.district+' · '+a.pincode],['पैक',q.quantity],['सामान',rupee(q.subtotal_minor)],['कर',rupee(q.tax_minor)],['घर पहुँचाने का शुल्क',rupee(q.delivery_fee_minor)],['कुल टेस्ट भाव',rupee(q.total_minor)],['समय',time(q.opens_at)+' से '+time(q.closes_at)]]);area.append(N('p','यह अभी केवल जाँचा हुआ भाव है। अगली स्पष्ट मंज़ूरी से ही टेस्ट ऑर्डर और सीमित स्टॉक होल्ड होगा।'));const form=N('form'),c=consent(form,'मैं इस पते, समय, मात्रा और कुल भाव पर टेस्ट ऑर्डर की पुष्टि करता/करती हूँ।'),b=N('button','टेस्ट ऑर्डर दर्ज करें',{type:'submit'});form.append(b);area.append(form);let draft=null;form.onsubmit=async e=>{e.preventDefault();if(!c.checked||busy||!active(g)||!currentSelection()||Date.parse(q.review_until)<=Date.now()+60000)return;busy=true;refresh.disabled=true;b.disabled=true;selectionControls.forEach(control=>control.disabled=true);try{await verify(actor);if(!draft){const raw=proofText();draft={raw,hash:await digest(raw),id:crypto.randomUUID()};}const id=await rpc('submit_my_city_commercial_home_checkout',{p_request:draft.id,p_contract:opt.contract_id,p_address_review:a.review_id,p_quantity:q.quantity,p_quote:q,p_proof_sha256:draft.hash,p_confirmed:true},actor,g);if(!active(g))return;if(!uuid(id))throw Error('CHECKOUT_INVALID');proofs.set(id,draft.raw);if(typeof config.rememberHomeProof==='function')config.rememberHomeProof(actor,id,draft.raw);draft=null;await readWork('टेस्ट ऑर्डर सर्वर पर दर्ज हुआ। डिलीवरी प्रमाण अपने ऑर्डर में देखें।');}catch{if(active(g)){try{await verify(actor);if(!active(g))return;c.checked=false;status.textContent='सर्वर की पुष्टि नहीं मिली। वही भाव पुष्टि करके दोबारा प्रयास करें।';}catch{draft=null;if(active(g))fail();}}}finally{selectionControls.forEach(control=>control.disabled=false);b.disabled=false;finish();}};}
 async function mutate(form,actor,g,key,method,args,check){if(busy||!active(g))return;busy=true;refresh.disabled=true;status.textContent='कार्रवाई सर्वर पर जाँची जा रही है…';const controls=[...form.elements];controls.forEach(el=>el.disabled=true);let payload;try{await verify(actor);if(!active(g))throw Error('SCOPE_CHANGED');const signature=JSON.stringify({...args,...(args.p_raw_proof?{p_raw_proof:await digest(args.p_raw_proof)}:{})});let retry=retries.get(key);if(!retry||retry.signature!==signature){retry={id:crypto.randomUUID(),signature};retries.set(key,retry);}payload={...args,p_request:retry.id};if(method==='confirm_my_city_commercial_home_address'){delete payload.p_request;payload.p_request_id=retry.id;}const result=await rpc(method,payload,actor,g);if(!active(g))return;if(!check(result))throw Error('RESULT_INVALID');retries.delete(key);await readWork('कार्रवाई सर्वर पर दर्ज हुई।');}catch{if(active(g)){try{await verify(actor);if(!active(g))return;for(const c of controls.filter(x=>x.type==='checkbox'))c.checked=false;status.textContent='सर्वर की पुष्टि नहीं मिली। समान विवरण फिर पुष्टि करें।';}catch{if(active(g))fail();}}}finally{if(payload)delete payload.p_raw_proof;delete args.p_raw_proof;controls.forEach(el=>el.disabled=false);finish();}}
 function renderWork(sec,row,actor,g){const card=N('article',null,{class:'gs-card'});card.append(N('h5',row.product_name));detail(card,[['ऑर्डर',row.order_id],['मात्रा',row.quantity],[r==='COURIER'?'ऑर्डर की कुल राशि':'कुल',rupee(row.total_minor)],['स्थिति',statuses[row.order_status]],['भुगतान',paymentLabels[row.payment_status]],['समय',time(row.opens_at)+' से '+time(row.closes_at)]]);
 if(Object.hasOwn(row,'recovery_status')){proofs.delete(row.order_id);retries.delete(row.order_id+':HANDOVER');card.append(N('p',recoveryLabels[row.recovery_status],{role:'status'}),N('p','स्वतंत्र संचालन समीक्षा बाकी है। अभी डिलीवरी का प्रमाण न दें, नया शुल्क या भुगतान नहीं जोड़ा गया है।'));sec.append(card);return;}
 if(r==='BUYER'&&!config.richHomeReadOnly&&row.order_status!=='DELIVERED'&&row.order_status!=='CANCELLED'){const proof=proofs.get(row.order_id)??(typeof config.readHomeProof==='function'?config.readHomeProof(actor,row.order_id):null);if(SHA.test(proof??'')){const b=N('button','अपना एक बार उपयोग वाला प्रमाण देखें',{type:'button'}),out=N('p');b.onclick=async()=>{try{await verify(actor);if(active(g))out.textContent=out.textContent?'':proof;}catch{if(active(g))fail();}};card.append(b,out,N('p','यह प्रमाण सिर्फ़ सही सामान मिलने के समय कूरियर को दें। खोने पर स्वतः नया प्रमाण नहीं बनता।'));}else card.append(N('p','इस सत्र में डिलीवरी प्रमाण उपलब्ध नहीं। नया प्रमाण स्वयं नहीं बनाया जाएगा।'));}
 if(row.action==='NONE'){sec.append(card);return;}
 const form=N('form'),a=row.action;let ev,seal,qty,secret,dest=null;
 if(['PACK','RECEIVE'].includes(a)){qty=field(form,'भौतिक पैक संख्या','quantity','number',{min:'1',max:'100',step:'1'});seal=field(form,'सील का स्वतंत्र 64-अक्षर SHA-256','seal','text',{pattern:'[0-9a-f]{64}',minlength:'64',maxlength:'64',spellcheck:'false'});}
 if(['PACK','OFFER','RECEIVE','HANDOVER'].includes(a))ev=field(form,'साक्ष्य का 64-अक्षर SHA-256','evidence','text',{pattern:'[0-9a-f]{64}',minlength:'64',maxlength:'64',spellcheck:'false'});
 if(a==='HANDOVER'){const b=N('button','नियुक्त गंतव्य जाँचें',{type:'button'}),out=N('p','',{role:'status'});out.textContent='';b.onclick=async()=>{try{const x=await rpc('read_my_city_commercial_home_destination',{p_order:row.order_id},actor,g);if(!x||!same(x.order_id,row.order_id)||!uuid(x.assignment_id)||!uuid(x.address_review_id)||x.test_only!==true||x.private_address_access_required!==true||!safeString(x.district)||!/^[1-9][0-9]{5}$/.test(x.pincode))throw Error('DESTINATION_INVALID');dest=x.address_review_id;out.textContent=x.district+' · '+x.pincode+'। निजी पता अलग अधिकृत प्रक्रिया से ही मिलता है।';}catch{dest=null;out.textContent='गंतव्य की अनुमति नहीं मिली।';}};form.append(b,out);secret=field(form,'ग्राहक का मूल 64-अक्षर प्रमाण','proof','password',{pattern:'[0-9a-f]{64}',minlength:'64',maxlength:'64',spellcheck:'false','data-lpignore':'true'});}
 const c=consent(form,a==='HANDOVER'?'मैंने ठीक गंतव्य और ग्राहक का मूल प्रमाण जाँचकर सही सामान वास्तव में सौंपा है।':'मैंने सही रिकॉर्ड और वास्तविक पैक/समय की जाँच की है।');form.append(N('button',actionLabel[a],{type:'submit',class:'gs-action'}));form.addEventListener('input',()=>{if(document.activeElement!==c)c.checked=false;});form.onsubmit=e=>{e.preventDefault();if(!c.checked||busy)return;const args={p_order:row.order_id,p_confirmed:true};if(ev){if(!SHA.test(ev.value))return;args.p_evidence=ev.value;}if(qty){args.p_quantity=Number(qty.value);if(!Number.isInteger(args.p_quantity)||args.p_quantity!==row.quantity||!SHA.test(seal.value)){status.textContent='मात्रा/सील ठीक नहीं। सामान स्वीकार न करें।';return;}args.p_seal=seal.value;}if(a==='PACK')args.p_authorization=row.authorization_id;if(a==='HANDOVER'){if(!dest||!SHA.test(secret.value))return;args.p_destination_review=dest;args.p_raw_proof=secret.value;secret.value='';}
 const method={ACCEPT:'accept_city_commercial_home_order',PACK:'pack_city_commercial_home',OFFER:'offer_city_commercial_home_dispatch',RECEIVE:'accept_city_commercial_home_custody',HANDOVER:'handover_city_commercial_home',CANCEL:'cancel_my_city_commercial_home_unpaid'}[a];void mutate(form,actor,g,row.order_id+':'+a,method,args,v=>a==='RECEIVE'?uuid(v):same(v,row.order_id));};card.append(form);sec.append(card);}
 refresh.onclick=()=>void load();
 const changed=()=>{
  clearSecrets();generation++;content.replaceChildren();
  status.textContent='खाते की स्थिति जाँची जा रही है…';
  if(busy)refreshPending=true;
  else void load();
 };window.addEventListener('gramsetu:staging-session-changed',changed);void load();return {dispose(){disposed=true;generation++;clearSecrets();window.removeEventListener('gramsetu:staging-session-changed',changed);panel.replaceChildren();}};
}
