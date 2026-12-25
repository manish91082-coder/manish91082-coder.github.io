// Private derivative only; per-line review and simulated claim/status, never
// aggregate charge, provider UI, production mount or generic RPC.
const U=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,H=/^[a-f0-9]{64}$/;
const exact=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const fail=()=>{throw Error('MIXED_PAYABLE_TEST_CLOSED')},amt=x=>Number.isSafeInteger(x)&&x>=0&&x<=1999999999998;
const states=new Set(['PENDING_SELLER','SELLER_DECLINED','CANCELLED','AWAITING_SEPARATE_CONFIRMATION','STATUS_ONLY_REVIEW','STATUS_ONLY_PENDING','STATUS_ONLY_UNKNOWN','CAPTURED_TEST']);
const label={PENDING_SELLER:'विक्रेता की मंज़ूरी बाकी',SELLER_DECLINED:'विक्रेता ने मना किया · देय नहीं',CANCELLED:'रद्द · देय नहीं',AWAITING_SEPARATE_CONFIRMATION:'अलग टेस्ट भुगतान की पुष्टि बाकी',STATUS_ONLY_REVIEW:'समीक्षा लंबित · फिर न भेजें',STATUS_ONLY_PENDING:'स्थिति लंबित · सिर्फ जाँच',STATUS_ONLY_UNKNOWN:'स्थिति अनिश्चित · सिर्फ जाँच, दोबारा नहीं',CAPTURED_TEST:'स्थानीय नकली प्रदाता टेस्ट दर्ज'};
const node=(tag,t,attrs={})=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;for(const[k,v]of Object.entries(attrs))n.setAttribute(k,v);return n},money=n=>new Intl.NumberFormat('hi-IN',{style:'currency',currency:'INR'}).format(n/100);
const b64=x=>Uint8Array.from(atob(x.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const path='/workspace/customer/orders',originFixed='https://gs-mixed-payable.invalid';
export function validateMixedPayableStatus(v,group){
 if(v?.status==='NO_MATCH'){if(!exact(v,['groupRequest','status','retryAllowed'])||v.groupRequest!==group||v.retryAllowed!==false)fail();return v;}
 const keys=['groupRequest','mode','currency','status','originalMinor','originalFeeMinor','pendingSellerMinor','declinedMinor','cancelledMinor','unresolvedMinor','payableMinor','capturedMinor','aggregateChargeAllowed','lines'];
 if(!exact(v,keys)||v.groupRequest!==group||v.mode!=='test'||v.currency!=='INR'||v.status!=='SEPARATE_LINE_STATUS'||v.aggregateChargeAllowed!==false||!Array.isArray(v.lines)||v.lines.length!==2)fail();
 const buckets={pendingSellerMinor:0,declinedMinor:0,cancelledMinor:0,unresolvedMinor:0,payableMinor:0,capturedMinor:0};
 for(const [i,x] of v.lines.entries()){
  if(!exact(x,['orderId','journey','state','originalMinor','originalFeeMinor','payableMinor','capturedMinor','newPaymentAllowed'])||!U.test(x.orderId)||x.journey!==(i===0?'PICKUP':'HOME')||!states.has(x.state)||![x.originalMinor,x.originalFeeMinor,x.payableMinor,x.capturedMinor].every(amt)||x.originalMinor<100||x.originalFeeMinor>x.originalMinor||x.newPaymentAllowed!==(x.state==='AWAITING_SEPARATE_CONFIRMATION')||x.payableMinor!==(x.newPaymentAllowed?x.originalMinor:0)||x.capturedMinor!==(x.state==='CAPTURED_TEST'?x.originalMinor:0))fail();
  const k=x.state==='PENDING_SELLER'?'pendingSellerMinor':x.state==='SELLER_DECLINED'?'declinedMinor':x.state==='CANCELLED'?'cancelledMinor':x.state==='AWAITING_SEPARATE_CONFIRMATION'?'payableMinor':x.state==='CAPTURED_TEST'?'capturedMinor':'unresolvedMinor';buckets[k]+=x.originalMinor;
 }
 if(v.lines[0].orderId===v.lines[1].orderId||v.originalMinor!==v.lines.reduce((n,x)=>n+x.originalMinor,0)||v.originalFeeMinor!==v.lines.reduce((n,x)=>n+x.originalFeeMinor,0)||Object.keys(buckets).some(k=>v[k]!==buckets[k]))fail();return v;
}
export async function mountMixedPayableTest({panel,route,actor,build,approval,getSession,isCurrent,origin=location.origin,fetchImpl=fetch,clock=Date.now}){
 if(!panel||route!==path||!exact(approval,['version','mode','sourceSha','routeManifestSha256','origin','reviewSha256','overlaySha','publicKey'])||approval.version!=='GS_RICH_MIXED_PAYABLE_TEST_V1'||approval.mode!=='test'||build?.mode!=='test'||build.origin!==origin||origin!==originFixed||approval.origin!==origin||approval.sourceSha!==build.sourceSha||approval.routeManifestSha256!==build.routeManifestSha256||!H.test(approval.overlaySha)||!H.test(approval.reviewSha256)||!U.test(actor||''))return null;
 let dead=false,busy=false,cap=null,view=null,attempted=new Set(),timer;const fresh=async()=>{if(dead||!panel.isConnected||!isCurrent()||(await getSession(true))?.user?.id!==actor||dead||!isCurrent())fail()};
 const req=async(op,body)=>{await fresh();const url=origin+'/api/gramsetu/local-test/mixed-payable/'+op;if(!['AUTHORIZE','STATUS','CLAIM'].includes(op))fail();const r=await fetchImpl(url,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});if(!r.ok||r.redirected||r.url!==url||!/^application\/json(?:;|$)/i.test(r.headers.get('content-type')||''))fail();const t=await r.text();if(t.length>32000)fail();const v=JSON.parse(t);await fresh();return v;};
 cap=await req('AUTHORIZE',{path});if(!exact(cap,['payload','signature'])||typeof cap.payload!=='string'||cap.payload.length>2500||typeof cap.signature!=='string')fail();const k=b64(approval.publicKey);if(k.length!==32)fail();
 const key=await crypto.subtle.importKey('raw',k,{name:'Ed25519'},false,['verify']);if(!await crypto.subtle.verify('Ed25519',key,b64(cap.signature),new TextEncoder().encode(cap.payload)))fail();
 const p=JSON.parse(cap.payload);if(!exact(p,['version','mode','actor','session','role','path','origin','sourceSha','routeManifestSha256','reviewSha256','overlaySha','operation','expiresAtMs'])||p.version!=='GS_MIXED_PAYABLE_UI_CAP_V1'||p.mode!=='test'||p.actor!==actor||p.role!=='BUYER'||p.path!==path||p.origin!==origin||p.sourceSha!==approval.sourceSha||p.routeManifestSha256!==approval.routeManifestSha256||p.reviewSha256!==approval.reviewSha256||p.overlaySha!==approval.overlaySha||!H.test(p.session)||!['CLAIM','READ'].includes(p.operation)||!Number.isSafeInteger(p.expiresAtMs)||p.expiresAtMs<=clock()||p.expiresAtMs>clock()+300000)fail();
 const intro=node('p','केवल अलग काल्पनिक टेस्ट भुगतान की स्थिति। किसी वास्तविक भुगतान, बैंक या एकमुश्त शुल्क का विकल्प नहीं।');
 const status=node('p','',{role:'status','aria-live':'polite'}),body=node('div'),labelGroup=node('label','मिश्रित थैले की पहचान'),input=node('input',null,{maxlength:'36',autocomplete:'off',spellcheck:'false'}),read=node('button','दोनों अलग ऑर्डर की भुगतान स्थिति जाँचें',{type:'button'});labelGroup.append(input);panel.replaceChildren(node('h3','एक थैला · अलग भुगतान जाँच'),intro,labelGroup,read,status,body);
 function clear(){view=null;body.replaceChildren();}function dispose(){dead=true;cap=null;clear();clearTimeout(timer);panel.replaceChildren();window.removeEventListener('gramsetu:staging-session-changed',dispose);window.removeEventListener('offline',dispose)}
 window.addEventListener('gramsetu:staging-session-changed',dispose);window.addEventListener('offline',dispose);
 const live=()=>!dead&&panel.isConnected&&isCurrent()&&clock()<p.expiresAtMs&&navigator.onLine!==false;
 input.oninput=()=>{clear();status.textContent='नई पहचान की स्थिति खुद जाँचें।';};
 function draw(v,stamp,group){
  body.replaceChildren();if(v.status==='NO_MATCH'){status.textContent='इस खाते में यह मिश्रित रिकॉर्ड नहीं मिला। कोई भुगतान नहीं भेजें।';return;}
  body.append(node('p','मूल अलग ऑर्डर कुल '+money(v.originalMinor)+' · मूल शुल्क '+money(v.originalFeeMinor)),node('p','विक्रेता मंज़ूरी बाकी '+money(v.pendingSellerMinor)),node('p','मना किए गए '+money(v.declinedMinor)+' · देय नहीं'),node('p','स्थिति अनिश्चित/समीक्षा '+money(v.unresolvedMinor),{'data-mixed-unknown-total':'true'}),node('p','अलग पुष्टि योग्य '+money(v.payableMinor),{'data-mixed-payable-total':'true'}),node('p','स्थानीय टेस्ट दर्ज '+money(v.capturedMinor),{'data-mixed-captured-total':'true'}));
  for(const x of v.lines){
   const card=node('article',null,{'data-mixed-payment-line':x.journey,'data-mixed-state':x.state,'data-mixed-order':x.orderId});card.append(node('h4',x.journey==='PICKUP'?'केंद्र से लें':'घर तक डिलीवरी'),node('p',label[x.state]),node('p','मूल इस ऑर्डर का कुल '+money(x.originalMinor)+' · अलग सेवा शुल्क '+money(x.originalFeeMinor)),node('p','अभी अलग पुष्टि योग्य '+money(x.payableMinor)));
   if(p.operation==='CLAIM'&&x.newPaymentAllowed&&!attempted.has(x.orderId)){
    const check=node('input',null,{type:'checkbox'}),l=node('label','सिर्फ यह अलग स्थानीय टेस्ट राशि और सेवा शुल्क जाँचकर पुष्टि करता हूँ।');l.prepend(check);
    const button=node('button','केवल यह अलग टेस्ट राशि पुष्टि करें',{type:'button',disabled:''});check.onchange=()=>button.disabled=!check.checked||!live()||busy||attempted.has(x.orderId);
    button.onclick=async()=>{if(busy||!live()||!check.checked||attempted.has(x.orderId)||input.value!==group||view!==stamp)return;attempted.add(x.orderId);busy=true;button.disabled=true;check.disabled=true;read.disabled=true;
     try{const r=await req('CLAIM',{cap,groupRequest:group,orderId:x.orderId,amountMinor:x.payableMinor,statusDigest:stamp.digest,requestId:crypto.randomUUID(),confirmed:true});if(!live())fail();if(!exact(r,['orderId','status','amountMinor','mode'])||r.orderId!==x.orderId||r.amountMinor!==x.payableMinor||r.mode!=='test'||r.status!=='TEST_STATUS_CHECK_REQUIRED')fail();status.textContent='अलग टेस्ट अनुरोध दर्ज हुआ। सिर्फ नई स्थिति जाँचें।';}
     catch{if(!dead)status.textContent='इस अलग भुगतान की स्थिति अनिश्चित। दोबारा न भेजें; सर्वर स्थिति जाँचें।';}
     finally{busy=false;if(!dead){clear();read.disabled=!live();}}
    };card.append(l,button);
   } else if(x.state.startsWith('STATUS_ONLY'))card.append(node('p','इस ऑर्डर के लिए केवल स्थिति पढ़ सकते हैं। नया भुगतान नहीं।'));
   body.append(card);
  }
  status.textContent='दोनों अलग ऑर्डर की वर्तमान स्थिति जाँची गई।';
 }
 read.onclick=async()=>{if(busy||!live()||!U.test(input.value))return;const group=input.value;busy=true;read.disabled=true;clear();try{const v=await req('STATUS',{cap,groupRequest:group});if(!exact(v,['projection','statusDigest'])||!H.test(v.statusDigest)||input.value!==group||!live())fail();const projection=validateMixedPayableStatus(v.projection,group);view={digest:v.statusDigest};draw(projection,view,group);}catch{if(!dead)status.textContent='सर्वर स्थिति सत्यापित नहीं हुई। भुगतान न भेजें।';}finally{busy=false;if(!dead)read.disabled=!live();}};
 timer=setTimeout(()=>{if(!dead){clear();read.disabled=true;status.textContent='अनुमति समय समाप्त। नया सुरक्षित सत्र चाहिए।';}},Math.max(0,p.expiresAtMs-clock()));
 return{dispose};
}
