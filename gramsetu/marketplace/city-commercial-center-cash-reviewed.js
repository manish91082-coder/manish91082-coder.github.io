// Explicit protected controlled-test center cash only; no raw evidence fields,
// no cash/provider SDK, device identity, home COD, refunds or real payment.
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const N=(tag,t,attrs={})=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
const actorOf=s=>{const a=s?.user?.id??s?.user_id;return typeof a==='string'&&UUID.test(a)?a.toLowerCase():null;};
const roleOf=(role,tab)=>role==='customer'&&tab==='orders'?'BUYER':(role==='franchise'||role==='partner')&&tab==='cash-collection'?'COLLECTED':(role==='franchise'||role==='partner')&&tab==='cash-count'?'COUNTED':role==='finance'&&tab==='cash-review'?'FINANCE':null;
const currency=n=>new Intl.NumberFormat('hi-IN',{style:'currency',currency:'INR'}).format(n/100);
const states={CHOOSE:'केंद्र पर टेस्ट नकद विकल्प',PENDING_REVIEW:'स्वतंत्र मिलान बाकी',DISCREPANCY_REVIEW:'राशि में अंतर — माल जारी न करें',MATCHED_TEST:'टेस्ट नकद मिलान पूरा',APPLY_PACKET:'स्वतंत्र जाँचा प्रमाण उपलब्ध'};
const resultStage=(role,stage)=>role==='FINANCE'?['FINANCE_MATCHED','FINANCE_DISCREPANCY'].includes(stage):stage===role;
const actions={COLLECTED:'जाँचा प्राप्ति रिकॉर्ड स्वीकार करें',COUNTED:'जाँचा स्वतंत्र गिनती रिकॉर्ड स्वीकार करें',FINANCE:'जाँचा स्वतंत्र Finance मिलान दर्ज करें'};
const safeString=v=>typeof v==='string'&&v.length>0&&v.length<=300;
const int=v=>Number.isSafeInteger(v)&&v>=0;
export function cityCommercialCenterCashEnabled(role,tab,config){return config?.enabled===true&&config?.centerCashTestEnabled===true&&config.mode==='test'&&typeof config.getSession==='function'&&typeof config.callRpc==='function'&&!!roleOf(role,tab);}
function validRow(r,role){return UUID.test(r?.order_id)&&safeString(r.product_name)&&safeString(r.site_name)&&int(r.total_minor)&&r.total_minor>0&&Object.hasOwn(states,r.state)&&safeString(r.order_status)&&(r.state!=='CHOOSE'||role==='BUYER'&&UUID.test(r.authorization_id))&&(r.state!=='APPLY_PACKET'||role!=='BUYER'&&r.stage===role&&UUID.test(r.packet_id)&&int(r.observed_minor));}
export function mountCityCommercialCenterCash(panel,role,tab,config){
 panel.replaceChildren();if(!cityCommercialCenterCashEnabled(role,tab,config))return {dispose(){panel.replaceChildren();}};
 const r=roleOf(role,tab),refresh=N('button','टेस्ट नकद रिकॉर्ड फिर देखें',{type:'button'}),status=N('p','',{role:'status','aria-live':'polite'}),rows=N('div');panel.append(N('h3','केंद्र पर नकद · नियंत्रित परीक्षण'),N('p','यह वास्तविक नकद या भुगतान सेवा नहीं है। केवल पहले से स्वतंत्र जाँचे गए टेस्ट रिकॉर्ड। राशि बदलने या नया प्रमाण बनाने की सुविधा नहीं।'),refresh,status,rows);
 let disposed=false,busy=false,refreshPending=false,generation=0;
 // An exact server acknowledgement stays authoritative when a cached queue
 // still advertises the same authorization or reviewed packet.
 const acknowledged=new Set();
 const acknowledgementKey=(actor,resource)=>actor+':'+resource.toLowerCase();
 const pendingKey=a=>'gs-e08-pending:'+a;
 const pending=a=>{const x=sessionStorage.getItem(pendingKey(a));if(!x)return null;const p=JSON.parse(x);if(!UUID.test(p.request)||!UUID.test(p.resource)||!/^[a-f0-9]{64}$/.test(p.binding))throw Error('UNKNOWN_STORAGE');return p;};
 function remember(a,p){sessionStorage.setItem(pendingKey(a),JSON.stringify({...p,binding:config.centerCashBinding}));if(pending(a)?.request!==p.request)throw Error('UNKNOWN_STORAGE');}
 const active=g=>!disposed&&panel.isConnected&&g===generation;
 const retry=new Map();
 async function verify(expected){const a=actorOf(await config.getSession(true));if(!a||expected&&a!==expected){retry.clear();throw Error('SCOPE');}return a;}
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
  try{await readQueue();}finally{finish();}
 }
 function showUnknown(a,g){
  rows.replaceChildren();status.textContent='पुष्टि अज्ञात है। फिर भुगतान या रिकॉर्ड न करें। केवल सर्वर का रिकॉर्ड जाँचें।';
  const b=N('button','सिर्फ सर्वर पुष्टि जाँचें',{type:'button'});
  rows.append(b);
  b.onclick=async()=>{
   if(busy||!active(g))return;
   busy=true;refresh.disabled=true;b.disabled=true;
   try{
    await verify(a);if(!active(g))return;
    const p=pending(a);
    if(!p||p.binding!==config.centerCashBinding)throw Error('UNKNOWN_STORAGE');
    const v=await config.callRpc('readback_my_city_commercial_center_cash',{resource:p.resource,request:p.request});
    await verify(a);if(!active(g))return;
    if(v?.status==='COMMITTED'&&v.request_id===p.request){
     acknowledged.add(acknowledgementKey(a,p.resource));
     sessionStorage.removeItem(pendingKey(a));
     await readQueue('सर्वर पुष्टि मिल गई। रिकॉर्ड दोबारा नहीं बनाया गया।');
    }else status.textContent='पुष्टि अभी अज्ञात है। फिर कार्रवाई न करें; अधिकृत टीम जाँच करे।';
   }catch{
    if(active(g))status.textContent='पुष्टि अभी अज्ञात है। उसी खाते से अधिकृत जाँच करें; दोबारा कार्रवाई न करें।';
   }finally{b.disabled=false;finish();}
  };
 }
 async function readQueue(success='वर्तमान टेस्ट रिकॉर्ड सत्यापित हैं।'){
  const g=++generation;
  rows.replaceChildren();status.textContent='सर्वर से टेस्ट रिकॉर्ड खुल रहे हैं…';
  try{
   const a=await verify();
   if(!active(g))return;
   if(pending(a)){showUnknown(a,g);return;}
   const v=await config.callRpc('list_my_city_commercial_center_cash_work',{p_role:r,p_limit:20});
   await verify(a);if(!active(g))return;
   if(v?.test_only!==true||v.role!==r||v.actor_id?.toLowerCase()!==a||!Array.isArray(v.rows)||v.rows.length>20||!v.rows.every(x=>validRow(x,r)))throw Error('QUEUE');
   for(const row of v.rows)render(row,a,g);
   if(!v.rows.length)rows.append(N('p','कोई अधिकृत टेस्ट नकद रिकॉर्ड नहीं।'));
   status.textContent=success;
  }catch{
   if(active(g)){rows.replaceChildren();status.textContent='रिकॉर्ड नहीं खुला। अनुमति या कनेक्शन जाँचें।';}
  }
 }
 function render(row,actor,g){
  const actionable=['CHOOSE','APPLY_PACKET'].includes(row.state);
  const resource=actionable?(row.state==='CHOOSE'?row.authorization_id:row.packet_id):null;
  const ackKey=resource?acknowledgementKey(actor,resource):null;
  const alreadyRecorded=ackKey!==null&&acknowledged.has(ackKey);
  const card=N('article',null,{class:'gs-card'});
  card.append(N('h4',row.product_name+' · '+row.site_name));
  const details=N('dl');
  const label=alreadyRecorded?'कार्रवाई दर्ज · ताज़ा स्थिति बाकी':states[row.state];
  for(const [key,value] of [['ऑर्डर',row.order_id],['देय टेस्ट राशि',currency(row.total_minor)],['स्थिति',label]]){
   details.append(N('dt',key),N('dd',value));
  }
  if(row.state==='APPLY_PACKET'){
   details.append(N('dt','स्वतंत्र जाँची गई राशि'),N('dd',currency(row.observed_minor)));
   if(row.observed_minor!==row.total_minor)card.append(N('p',alreadyRecorded
    ?'दिखाई गई राशि में अंतर है। ताज़ा पुष्टि मिलने तक माल जारी न करें।'
    :'राशि में अंतर है। प्रमाण रिकॉर्ड करने पर भी माल जारी नहीं होगा।',{role:'alert'}));
  }
  card.append(details);
  rows.append(card);
  if(r==='FINANCE'&&row.state==='MATCHED_TEST'){
   card.append(N('p','टेस्ट नकद का मिलान दर्ज है। विक्रेता भुगतान की पुष्टि अलग रिकॉर्ड में होगी।',{role:'note'}));
  }
  if(r==='BUYER'&&row.state==='MATCHED_TEST'){
   const output=N('p','',{role:'status'}),b=N('button','टेस्ट नकद पावती देखें',{type:'button',class:'gs-action'});card.append(b,output);
   b.onclick=async()=>{b.disabled=true;output.textContent='पावती जाँच रहे हैं…';try{await verify(actor);if(!active(g))return;const x=await config.callRpc('read_my_city_commercial_center_cash_liability_receipt',{p_order:row.order_id});await verify(actor);if(!active(g))return;if(x===null){output.textContent='पावती की स्वतंत्र समीक्षा बाकी है।';return;}if(x.order_id!==row.order_id||x.test_only!==true||x.tax_invoice!==false||x.real_cash!==false||x.payout_created!==false||x.currency!=='INR'||x.amount_minor!==row.total_minor||typeof x.receipt_number!=='string'||!/^QA-CENTER-CASH-[0-9a-f-]{36}$/.test(x.receipt_number))throw Error('INVALID_RECEIPT');output.textContent='टेस्ट पावती '+x.receipt_number+' · '+currency(x.amount_minor)+' · टेस्ट रिकॉर्ड, टैक्स इनवॉइस नहीं। इस पावती से विक्रेता भुगतान जारी नहीं हुआ।';}catch{if(active(g))output.textContent='पावती उपलब्ध नहीं। अपने खाते में फिर जाँचें।';}finally{b.disabled=false;}};
  }
  if(!actionable)return;
  if(alreadyRecorded){
   card.append(N('p','यह कार्रवाई सर्वर पर दर्ज है। दोबारा रिकॉर्ड करने की ज़रूरत नहीं है।',{role:'note'}));
   return;
  }
  const form=N('form'),w=N('label'),check=N('input',null,{type:'checkbox',required:''});w.append(check,document.createTextNode(row.state==='CHOOSE'?' मैं इस ऑर्डर के लिए नियंत्रित टेस्ट केंद्र नकद विकल्प चुनता/चुनती हूँ।':' मैंने ऊपर दिखा स्वतंत्र जाँचा प्रमाण पढ़ लिया है; वास्तविक नकद भुगतान नहीं कर रहा/रही हूँ।'));const b=N('button',row.state==='CHOOSE'?'टेस्ट नकद विकल्प चुनें':actions[r],{type:'submit'});form.append(w,b);card.append(form);
  form.onsubmit=async e=>{e.preventDefault();if(busy||!active(g)||!check.checked||acknowledged.has(ackKey))return;busy=true;refresh.disabled=true;b.disabled=true;check.disabled=true;status.textContent='कार्रवाई सर्वर पर जाँची जा रही है…';const key=actor+':'+row.order_id+':'+row.state+':'+resource;if(!retry.has(key))retry.set(key,crypto.randomUUID());const id=retry.get(key);try{await verify(actor);if(!active(g))return;remember(actor,{request:id,resource});const result=await config.callRpc(row.state==='CHOOSE'?'choose_my_city_commercial_center_cash':'apply_my_city_commercial_center_cash_packet',row.state==='CHOOSE'?{p_order:row.order_id,p_authorization:row.authorization_id,p_request:id,p_confirmed:true}:{p_packet:row.packet_id,p_request:id,p_confirmed:true});await verify(actor);if(!active(g))return;if(row.state==='CHOOSE'?!UUID.test(result??''):result?.test_only!==true||result.order_id!==row.order_id||result.packet_id!==row.packet_id||!resultStage(r,result.stage))throw Error('RESULT');acknowledged.add(ackKey);sessionStorage.removeItem(pendingKey(actor));retry.delete(key);await readQueue('टेस्ट रिकॉर्ड सर्वर पर दर्ज हुआ।');}catch{if(active(g)){try{await verify(actor);if(!active(g))return;if(pending(actor)){showUnknown(actor,g);}else{check.checked=false;status.textContent='कार्रवाई नहीं चली। अनुमति या कनेक्शन जाँचें।';}}catch{if(active(g))rows.replaceChildren();}}}finally{b.disabled=false;check.disabled=false;finish();}};
 }
 refresh.onclick=()=>void load();
 const changed=()=>{
  retry.clear();generation++;rows.replaceChildren();
  status.textContent='खाता या सत्र बदल गया। अपने खाते के टेस्ट रिकॉर्ड फिर देखें।';
  if(busy)refreshPending=true;
  else void load();
 };window.addEventListener('gramsetu:staging-session-changed',changed);void load();return {dispose(){disposed=true;generation++;retry.clear();acknowledged.clear();window.removeEventListener('gramsetu:staging-session-changed',changed);panel.replaceChildren();}};
}
