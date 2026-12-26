import {currentBatchStatus,renderCurrentBatchStatus} from './rich-batch-current-status-test.mjs';
const U=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,H=/^[0-9a-f]{64}$/,paths={'/workspace/customer/cart':'BUYER','/workspace/customer/orders':'BUYER','/workspace/seller/orders':'SELLER','/workspace/franchise/pickup-proof':'COUNTER'},exact=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y)),deny=()=>{throw Error('BATCH_SCOPE_CLOSED')},b64=x=>Uint8Array.from(atob(x),c=>c.charCodeAt(0)),money=n=>new Intl.NumberFormat('hi-IN',{style:'currency',currency:'INR'}).format(n/100);
// Native V4 reviewed profile is deliberately fixed: both sibling totals are
// 3000 minor units; exact scope A pickup fee 500, exact scope B pickup fee 0
// (canonical 0246 fixture). This is NOT a product or commercial price rule.
// Refuse any other allocation until independently reviewed native scope and
// signed capability are upgraded.
const FIXTURE_TOTAL=3000,FIXTURE_FEE=500,FIXTURE_FEE_B=0;
const minor=n=>Number.isSafeInteger(n)&&n>=0&&n<=999999999999;
const fixtureAmount=n=>{if(!minor(n)||n!==FIXTURE_TOTAL)deny();return n;};
export function reviewFixedBatchReceipt(v,p){
  if(v?.batch_request_id!==p.batchRequest||v.mode!=='test'||v.currency!=='INR'||v.payment_model!=='SEPARATE_CANONICAL_ORDER_PAYMENTS'||v.order_count!==2||!Array.isArray(v.orders)||v.orders.length!==2)deny();
  const byScope=new Map(v.orders.map(x=>[x.offer_scope_id,x]));const x=byScope.get(p.scopeA),y=byScope.get(p.scopeB);
  if(byScope.size!==2||!x||!y||x.pickup_slot_id!==p.slotA||y.pickup_slot_id!==p.slotB||!U.test(x.order_id)||!U.test(y.order_id)||x.order_id===y.order_id||!U.test(x.seller_id)||!U.test(y.seller_id)||x.seller_id===y.seller_id||x.separate_payment_obligation!==true||y.separate_payment_obligation!==true||x.pickup_fee_minor!==FIXTURE_FEE||y.pickup_fee_minor!==FIXTURE_FEE_B||v.total_pickup_fee_minor!==x.pickup_fee_minor+y.pickup_fee_minor||v.total_minor!==fixtureAmount(x.total_minor)+fixtureAmount(y.total_minor))deny();
  return {a:x,b:y};
}
export function reviewFixedBatchQuotes(quotes,p){
 if(!Array.isArray(quotes)||quotes.length!==2||!quotes.every((q,i)=>q&&q.currency==='INR'&&q.offer_scope_id===[p.scopeA,p.scopeB][i]&&q.pickup_slot_id===[p.slotA,p.slotB][i]&&q.quantity===1&&q.total_minor===FIXTURE_TOTAL&&q.pickup_fee_minor===[FIXTURE_FEE,FIXTURE_FEE_B][i]&&[q.unit_price_minor,q.subtotal_minor,q.tax_minor,q.pickup_fee_minor,q.total_minor].every(minor)&&q.subtotal_minor===q.unit_price_minor*q.quantity&&q.total_minor===q.subtotal_minor+q.tax_minor+q.pickup_fee_minor&&U.test(q.seller_of_record_id)&&typeof q.seller_name==='string'&&typeof q.product_name==='string')||quotes[0].seller_of_record_id===quotes[1].seller_of_record_id)deny();
 return quotes;
}
const node=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n};
export async function mountSignedBatchTest({panel,path,actor,build,approval,getSession,isCurrent,origin=location.origin,fetchImpl=fetch,clock=Date.now}){
 const role=paths[path],a=approval;if(!role||!exact(a,['version','mode','sourceSha','routeManifestSha256','origin','reviewSha256','publicKey'])||a.version!=='GS_RICH_BATCH_TEST_V1'||a.mode!=='test'||build?.mode!=='test'||a.sourceSha!==build.sourceSha||a.routeManifestSha256!==build.routeManifestSha256||a.origin!==origin||!/^https:\/\/[a-z0-9-]+\.invalid$/.test(origin)||!H.test(a.reviewSha256)||!U.test(actor)||b64(a.publicKey).length!==32||JSON.parse(build.routeManifestJson).audience!=='full_synthetic'||JSON.parse(build.routeManifestJson).reviewSha256!==a.reviewSha256)deny();
 let disposed=false,pending=false;const privateProofs=new Map();const fresh=async()=>{if(disposed||!isCurrent()||(await getSession(true))?.user?.id!==actor||!isCurrent())deny()};
 const req=async(op,body)=>{await fresh();const url=origin+'/api/gramsetu/local-test/batch/'+op;const r=await fetchImpl(url,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});if(!r.ok||r.redirected||r.url!==url||!/^application\/json(?:;|$)/i.test(r.headers.get('content-type')||'')||!r.body)deny();const reader=r.body.getReader(),parts=[];let n=0;try{for(;;){const x=await reader.read();if(x.done)break;n+=x.value.length;if(n>65536){await reader.cancel();deny()}parts.push(x.value)}}finally{reader.releaseLock()}const raw=new Uint8Array(n);let off=0;for(const x of parts){raw.set(x,off);off+=x.length}const v=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));await fresh();return v;};
 const cap=await req('AUTHORIZE',{path});if(!exact(cap,['payload','signature'])||typeof cap.payload!=='string'||cap.payload.length>2048||typeof cap.signature!=='string')deny();const key=await crypto.subtle.importKey('raw',b64(a.publicKey),{name:'Ed25519'},false,['verify']);if(!await crypto.subtle.verify('Ed25519',key,b64(cap.signature),new TextEncoder().encode(cap.payload)))deny();const p=JSON.parse(cap.payload);
 if(!exact(p,['version','mode','actor','session','profile','role','path','sourceSha','routeManifestSha256','origin','batchRequest','scopeA','slotA','scopeB','slotB','order','operation','expiresAtMs'])||p.version!=='GS_PICKUP_BATCH_CAP_V1'||p.mode!=='test'||p.actor!==actor||p.role!==role||p.path!==path||p.sourceSha!==a.sourceSha||p.routeManifestSha256!==a.routeManifestSha256||p.origin!==origin||!H.test(p.session)||!['profile','batchRequest','scopeA','slotA','scopeB','slotB'].every(k=>U.test(p[k]))||p.scopeA===p.scopeB||p.slotA===p.slotB||!(path.endsWith('/cart')?p.operation==='SUBMIT':role==='BUYER'?['STATUS','PAY_CONFIRM','RECEIPT','RECOVER'].includes(p.operation):role==='SELLER'?['ACCEPT','DECLINE_READ','PACK'].includes(p.operation):p.operation==='HANDOVER')||((role!=='BUYER'||['PAY_CONFIRM','RECEIPT','RECOVER'].includes(p.operation))&&!U.test(p.order))||!Number.isSafeInteger(p.expiresAtMs)||p.expiresAtMs<=clock()||p.expiresAtMs>clock()+120000)deny();
 const allowed={SUBMIT:['QUOTE','SUBMIT'],STATUS:['READ'],ACCEPT:['READ','ACCEPT'],DECLINE_READ:['READ','DECLINE'],PAY_CONFIRM:['READ','CONFIRM_PAYMENT'],RECEIPT:['RECEIPT'],RECOVER:['READ','AUTHORIZE_REISSUE','REISSUE'],PACK:['READ','PACK'],HANDOVER:['READ','HANDOVER']};
 const call=async(op,args)=>{if(!allowed[p.operation]?.includes(op)||p.expiresAtMs<=clock())deny();const v=await req(op,{cap,args});if(p.expiresAtMs<=clock())deny();return v;};
 const status=node('p','');status.setAttribute('role','status');const body=node('div');panel.replaceChildren(node('h3','दो स्वतंत्र विक्रेता · नियंत्रित टेस्ट थैला'),node('p','केवल जाँचा काल्पनिक दो-विक्रेता निश्चित-मूल्य परीक्षण। असली भुगतान सक्रिय नहीं; हर स्वीकृत ऑर्डर का भुगतान अलग है।'),body,status);
 const checkedReceipt=v=>reviewFixedBatchReceipt(v,p);
 const checkedStatus=v=>{
  const sibling=checkedReceipt(v?.receipt);
  if(!Array.isArray(v.orders)||v.orders.length!==2)deny();
  const s=currentBatchStatus(v.receipt,v.orders);
  if(s.lines.length!==2)deny();return {s,sibling};
 };
 const read=async()=>{const v=await call('READ',{});if(role==='BUYER'){const {s}=checkedStatus(v);renderCurrentBatchStatus(body,s);for(const line of s.lines){const x=node('p',line.state==='SELLER_ACCEPTED'?'विक्रेता स्वीकृत · '+money(line.originalMinor):line.state==='SELLER_REJECTED'?'विक्रेता ने मना किया · देय नहीं':'मंज़ूरी बाकी');x.dataset.batchLine=line.orderId;body.append(x);}return;}if(!exact(v,['order','status','amount_minor','quantity','mode'])||v.order!==p.order||v.mode!=='test'||v.quantity!==1||!minor(v.amount_minor)||v.amount_minor!==FIXTURE_TOTAL)deny();body.replaceChildren(node('p',v.status+' · '+money(v.amount_minor)));return v;};
 if(p.operation==='RECOVER'){
  const v=await call('READ',{});if(v?.order_id!==p.order||v.order_status!=='PACKED'||v.payment_status!=='CAPTURED'||v.proof_reissue_possible!==true||v.amount_minor!==FIXTURE_TOTAL||v.mode!=='test')deny();
  body.append(node('p','पुराना प्रमाण इस सत्र में नहीं है। केवल इस जाँचे टेस्ट ऑर्डर के लिए सुरक्षित नया प्रमाण माँगें।'));
  const f=node('form'),email=node('input'),pw=node('input'),e=node('label','खाते का टेस्ट ईमेल'),w=node('label','टेस्ट पासवर्ड फिर भरें'),c=node('input'),l=node('label',' पुराने प्रमाण को अमान्य करने की पुष्टि करता हूँ।'),b=node('button','सुरक्षित नया टेस्ट प्रमाण माँगें');
  email.type='email';email.required=true;email.autocomplete='username';email.maxLength=254;pw.type='password';pw.required=true;pw.autocomplete='current-password';pw.maxLength=128;c.type='checkbox';c.required=true;e.append(email);w.append(pw);l.prepend(c);b.type='submit';f.append(e,w,l,b);panel.append(f);
  f.onsubmit=async ev=>{ev.preventDefault();if(!c.checked||pending||disposed)return;pending=true;b.disabled=true;const request=crypto.randomUUID(),credentials={order:p.order,request,email:email.value,password:pw.value,confirmed:true};pw.value='';let a;try{a=await call('AUTHORIZE_REISSUE',credentials);}catch{f.remove();status.textContent='पुनः पहचान की स्थिति अनिश्चित; कोई नया प्रमाण नहीं दिखाया गया।';return;}finally{credentials.password='';credentials.email='';}
   if(a?.approved===false){pending=false;b.disabled=false;c.checked=false;status.textContent='टेस्ट पहचान फिर जाँचें।';return;}
   try{if(a?.approved!==true||a.order!==p.order||a.request!==request)deny();const bytes=crypto.getRandomValues(new Uint8Array(32)),raw=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');bytes.fill(0);const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),x=>x.toString(16).padStart(2,'0')).join('');const result=await call('REISSUE',{request,hash,confirmed:true});if(result!==p.order)deny();privateProofs.set(p.order,raw);f.remove();status.textContent='नया टेस्ट प्रमाण दर्ज है। पुराना प्रमाण अमान्य है।';const show=node('button','मेरा एकबारगी नया टेस्ट प्रमाण दिखाएँ');show.onclick=async()=>{try{await fresh();if(!privateProofs.has(p.order))deny();if(!body.querySelector('output')){const out=node('output',privateProofs.get(p.order));out.setAttribute('aria-label','नया एकबारगी टेस्ट प्रमाण');body.append(out);}}catch{body.replaceChildren();privateProofs.clear();}};panel.append(show);
   }catch{f.remove();privateProofs.clear();status.textContent='नए प्रमाण की स्थिति अनिश्चित। कोई प्रमाण नहीं दिखाया गया।';}};
  return {dispose(){disposed=true;pw.value='';privateProofs.clear();panel.replaceChildren()}};
 }
 if(['PACK','HANDOVER'].includes(p.operation)){
  const v=await call('READ',{});if(!exact(v,['order','status','amount_minor','quantity','mode'])||v.order!==p.order||v.mode!=='test'||v.amount_minor!==FIXTURE_TOTAL||v.quantity!==1||v.status!==(p.operation==='PACK'?'PAYMENT_PENDING':'PACKED'))deny();
  const amount=fixtureAmount(v.amount_minor);body.append(node('p','केवल वर्तमान स्वीकृत '+money(amount)+' का निश्चित-मूल्य टेस्ट ऑर्डर।'));const f=node('form'),x=node('input'),l=node('label',p.operation==='PACK'?'टेस्ट पैकिंग प्रमाण SHA-256':'ग्राहक से मिला नया 64-अक्षर प्रमाण'),c=node('input'),cl=node('label',p.operation==='PACK'?' मैंने टेस्ट पैक और मात्रा जाँची।':' मैंने टेस्ट ग्राहक, प्रमाण और पैक मिलाकर सौंपने की पुष्टि की।'),b=node('button',p.operation==='PACK'?'टेस्ट पैकिंग दर्ज करें':'टेस्ट सामान सौंपना दर्ज करें');x.required=true;x.pattern='[0-9a-f]{64}';x.maxLength=64;x.autocomplete='off';if(p.operation==='HANDOVER')x.type='password';l.append(x);c.type='checkbox';c.required=true;cl.prepend(c);b.type='submit';f.append(l,cl,b);panel.append(f);
  f.onsubmit=async ev=>{ev.preventDefault();if(!c.checked||pending||disposed||!H.test(x.value))return;pending=true;b.disabled=true;const args={request:crypto.randomUUID(),confirmed:true,[p.operation==='PACK'?'evidence':'rawProof']:x.value};x.value='';try{const a=await call(p.operation,args);if(a?.order_id!==p.order||a[p.operation==='PACK'?'pack_recorded':'handover_recorded']!==true)deny();status.textContent=p.operation==='PACK'?'टेस्ट पैकिंग सर्वर पर दर्ज हुई।':'टेस्ट सामान सौंपना सर्वर पर दर्ज हुआ।';}catch{status.textContent='स्थिति अनिश्चित। सुरक्षित स्वतंत्र जाँच आवश्यक; दोबारा कार्रवाई बंद।';}finally{delete args.rawProof;f.remove();}};
  return {dispose(){disposed=true;x.value='';panel.replaceChildren()}};
 }
 if(p.operation==='RECEIPT'){
  const v=await call('RECEIPT',{});
  if(v?.orderId!==p.order||v.mode!=='test'||v.testOnly!==true||v.taxInvoice!==false||v.method!=='ONLINE'||v.captureMinor!==FIXTURE_TOTAL||v.currency!=='INR'||!U.test(v.id)||v.documentNumber!=='QA-RECEIPT-'+v.id||v.quantity!==1||![v.unitMinor,v.subtotalMinor,v.taxMinor,v.fulfilmentMinor,v.captureMinor].every(minor)||v.fulfilmentMinor!==FIXTURE_FEE||v.subtotalMinor!==v.unitMinor*v.quantity||v.captureMinor!==v.subtotalMinor+v.taxMinor+v.fulfilmentMinor)deny();
  body.replaceChildren(node('h4','मूल टेस्ट भुगतान पावती'),node('p',v.documentNumber),node('p',money(v.captureMinor)+' · स्थानीय नकली प्रदाता टेस्ट · असली भुगतान या डिलीवरी प्रमाण नहीं।'));
  return {dispose(){disposed=true;panel.replaceChildren()}};
 }
 if(p.operation==='PAY_CONFIRM'){
  const v=await call('READ',{}),{s,sibling}=checkedStatus(v);
  const accepted=s.lines.find(x=>x.orderId===p.order),declined=s.lines.find(x=>x.orderId===sibling.b.order_id);
  if(p.order!==sibling.a.order_id||!accepted||!declined||accepted===declined||accepted.state!=='SELLER_ACCEPTED'||declined.state!=='SELLER_REJECTED')deny();
  const amount=fixtureAmount(accepted.originalMinor),declinedAmount=fixtureAmount(declined.originalMinor);
  if(s.originalMinor!==amount+declinedAmount||s.remainingMinor!==amount||s.approvedMinor!==amount||s.pendingMinor!==0||s.declinedMinor!==declinedAmount||s.remainingFeeMinor!==sibling.a.pickup_fee_minor)deny();
  renderCurrentBatchStatus(body,s);
  const form=node('form'),c=node('input');c.type='checkbox';c.required=true;const label=node('label',' मैं केवल स्वीकृत अलग ऑर्डर '+money(amount)+' के निश्चित-मूल्य स्थानीय नकली प्रदाता टेस्ट की पुष्टि करता हूँ।');label.prepend(c);const btn=node('button','केवल स्वीकृत '+money(amount)+' टेस्ट पुष्टि');btn.type='submit';form.append(label,btn);panel.append(form);
  form.onsubmit=async e=>{e.preventDefault();if(!c.checked||pending||disposed)return;pending=true;btn.disabled=true;try{const x=await call('CONFIRM_PAYMENT',{confirmed:true,order:p.order,amountMinor:amount});if(x?.order!==p.order||x.amountMinor!==amount||x.status!=='CONFIRMED_TEST_ONLY')deny();status.textContent='स्वीकृत टेस्ट पुष्टि दर्ज है; अभी भुगतान प्रमाण नहीं।';}catch{status.textContent='स्थिति अनिश्चित। दोबारा पुष्टि बंद; अधिकृत पावती अलग से जाँचें।';}finally{form.remove()}};
  return {dispose(){disposed=true;panel.replaceChildren()}};
 }
 if(p.operation==='STATUS'){await read();const refresh=node('button','वर्तमान स्थिति फिर जाँचें');refresh.onclick=()=>void read().catch(()=>{body.replaceChildren();status.textContent='रिकॉर्ड सत्यापित नहीं हुआ।'});panel.append(refresh);return {dispose(){disposed=true;privateProofs.clear();panel.replaceChildren()}};}
 let quotes=null,label;
 if(p.operation==='SUBMIT'){
  quotes=reviewFixedBatchQuotes(await call('QUOTE',{}),p);
  for(const q of quotes)body.append(node('p',q.product_name+' · '+q.seller_name+' · केंद्र शुल्क '+money(q.pickup_fee_minor)+' · कुल '+money(q.total_minor)));
  body.append(node('p','दोनों का मूल कुल '+money(quotes.reduce((n,q)=>n+q.total_minor,0))));label='दोनों अलग टेस्ट ऑर्डर दर्ज करें';
 }else {const v=await read();if(v.status!=='ORDER_CREATED')deny();label=p.operation==='ACCEPT'?'अपना टेस्ट ऑर्डर स्वीकार करें':'अपना टेस्ट ऑर्डर अस्वीकार करें';}
 const form=node('form'),c=node('input');c.type='checkbox';c.required=true;const l=node('label','मैंने यह जाँचा विवरण और अलग ऑर्डर की पुष्टि की है।');l.prepend(c);const btn=node('button',label);btn.type='submit';form.append(l,btn);panel.append(form);
 form.onsubmit=async e=>{e.preventDefault();if(!c.checked||pending||disposed)return;pending=true;btn.disabled=true;try{
  if(p.operation==='SUBMIT'){
   const entries=[];for(const q of quotes){const raw=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw)),entry=crypto.randomUUID();privateProofs.set(entry,raw);entries.push({request_id:entry,offer_scope_id:q.offer_scope_id,pickup_slot_id:q.pickup_slot_id,quantity:1,reviewed_quote:q,proof_sha256:Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')});}
   const r=await call('SUBMIT',{batchRequest:p.batchRequest,entries,confirmed:true});checkedReceipt(r);status.textContent='दो अलग टेस्ट ऑर्डर सर्वर पर दर्ज हुए।';
  }else{const v=await call(p.operation==='ACCEPT'?'ACCEPT':'DECLINE',{request:crypto.randomUUID(),confirmed:true});if(p.operation==='ACCEPT'?v!==p.order:v?.orderId!==p.order||v.status!=='SELLER_REJECTED')deny();status.textContent='विक्रेता का टेस्ट निर्णय दर्ज हुआ।';}
  form.remove();
 }catch{form.remove();status.textContent='स्थिति अनिश्चित। स्वतंत्र अधिकृत पुनः जाँच आवश्यक; दोबारा कार्रवाई बंद।';}};
 return {dispose(){disposed=true;privateProofs.clear();panel.replaceChildren()}};
}
