// Default closed. Read-only local mixed review, separate signed scope. No
// checkout/order/charge or generic RPC; no localStorage, private address, retry.
const U=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,H=/^[0-9a-f]{64}$/;
const exact=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const deny=()=>{throw Error('MIXED_BAG_REVIEW_CLOSED')};
const minor=n=>Number.isSafeInteger(n)&&n>=0&&n<=1999999999998;
const date=s=>typeof s==='string'&&/Z$|[+-]\d\d:\d\d$/.test(s)&&Number.isFinite(Date.parse(s));
const text=s=>typeof s==='string'&&s.trim().length>0&&s.length<=300;
const lineKeys=['journey','scopeId','slotId','revision','termsSha256','product','seller','destination','quantity','unitMinor','subtotalMinor','taxMinor','feeMinor','totalMinor','opensAt','closesAt'];
const quoteKeys=['version','mode','currency','status','reserved','orderCreated','paymentInitiated','checkoutAvailable','separateConfirmationRequired','reviewUntil','subtotalMinor','taxMinor','feeMinor','totalMinor','lines'];
export function validateMixedBagQuote(q,expected,now=Date.now()){
 if(!exact(q,quoteKeys)||q.version!=='GS_MIXED_BAG_QUOTE_REVIEW_V1'||q.mode!=='test'||q.currency!=='INR'||q.status!=='REVIEW_ONLY_NOT_BOOKABLE'||q.reserved!==false||q.orderCreated!==false||q.paymentInitiated!==false||q.checkoutAvailable!==false||q.separateConfirmationRequired!==true||!date(q.reviewUntil)||Date.parse(q.reviewUntil)<=now||Date.parse(q.reviewUntil)>now+300000||!Array.isArray(q.lines)||q.lines.length!==2)deny();
 const lines=q.lines;
 for(const [i,x]of lines.entries()){
  const e=i===0?expected.pickup:expected.home;
  if(!exact(x,lineKeys)||x.journey!==(i===0?'PICKUP':'HOME')||x.scopeId!==e.scope||x.slotId!==e.slot||x.quantity!==e.quantity||!U.test(x.scopeId)||!U.test(x.slotId)||!Number.isInteger(x.revision)||x.revision<=0||!H.test(x.termsSha256)||![x.product,x.seller,x.destination].every(text)||i===1&&!/^[1-9][0-9]{5}$/.test(x.destination)||!Number.isInteger(x.quantity)||x.quantity<1||x.quantity>100||![x.unitMinor,x.subtotalMinor,x.taxMinor,x.feeMinor,x.totalMinor].every(minor)||x.unitMinor<=0||x.totalMinor<100||x.totalMinor>999999999999||x.subtotalMinor!==x.quantity*x.unitMinor||x.totalMinor!==x.subtotalMinor+x.taxMinor+x.feeMinor||!date(x.opensAt)||!date(x.closesAt)||Date.parse(x.opensAt)>=Date.parse(x.closesAt)||Date.parse(x.closesAt)<Date.parse(q.reviewUntil))deny();
 }
 for(const k of ['subtotalMinor','taxMinor','feeMinor','totalMinor'])if(!minor(q[k])||q[k]!==lines.reduce((n,x)=>n+x[k],0))deny();
 if(q.totalMinor!==q.subtotalMinor+q.taxMinor+q.feeMinor)deny();
 return q;
}
const b64=x=>typeof x==='string'&&/^[A-Za-z0-9+/_-]+={0,2}$/.test(x)?Uint8Array.from(atob(x.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)):deny();
const money=n=>new Intl.NumberFormat('hi-IN',{style:'currency',currency:'INR'}).format(n/100);
const fmt=s=>new Intl.DateTimeFormat('hi-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(s));
const node=(tag,t,attrs={})=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
const path='/workspace/customer/cart';
export async function mountSignedMixedBagReview({panel,route,build,approval,actor,getSession,isCurrent,origin=location.origin,fetchImpl=fetch,clock=Date.now}){
 if(!panel||route!==path||!approval||!build||!exact(approval,['version','mode','sourceSha','routeManifestSha256','origin','reviewSha256','publicKey'])||approval.version!=='GS_RICH_MIXED_BAG_REVIEW_TEST_V1'||approval.mode!=='test'||build.mode!=='test'||approval.origin!==origin||build.origin!==origin||!/^https:\/\/[a-z0-9-]+\.invalid$/.test(origin)||!U.test(actor||'')||!H.test(approval.reviewSha256)||!H.test(approval.routeManifestSha256)||!/^[a-f0-9]{40}$/.test(approval.sourceSha)||approval.sourceSha!==build.sourceSha||approval.routeManifestSha256!==build.routeManifestSha256||typeof getSession!=='function'||typeof isCurrent!=='function')return null;
 const routeManifest=JSON.parse(build.routeManifestJson);if(routeManifest.mode!=='test'||routeManifest.origin!==origin||routeManifest.sourceSha!==build.sourceSha||routeManifest.audience!=='full_synthetic')deny();
 const rawHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(build.routeManifestJson))),v=>v.toString(16).padStart(2,'0')).join('');if(rawHash!==approval.routeManifestSha256)deny();
 const pk=b64(approval.publicKey);if(pk.length!==32)deny();
 let disposed=false,busy=false,cap=null,expiryTimer=null,qExpiry=0;
 const fresh=async()=>{if(disposed||!panel.isConnected||!isCurrent()||(await getSession(true))?.user?.id!==actor||!isCurrent()||disposed)deny();};
 const req=async(op,body)=>{await fresh();if(!['AUTHORIZE','QUOTE'].includes(op))deny();const url=origin+'/api/gramsetu/local-test/mixed-bag-review/'+op;const r=await fetchImpl(url,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});if(!r.ok||r.redirected||r.url!==url||!/^application\/json(?:;|$)/i.test(r.headers.get('content-type')||''))deny();const t=await r.text();if(t.length>32000)deny();const v=JSON.parse(t);await fresh();return v;};
 const capEnvelope=await req('AUTHORIZE',{path});if(!exact(capEnvelope,['payload','signature'])||typeof capEnvelope.payload!=='string'||capEnvelope.payload.length>2200||typeof capEnvelope.signature!=='string')deny();
 const key=await crypto.subtle.importKey('raw',pk,{name:'Ed25519'},false,['verify']);if(!await crypto.subtle.verify('Ed25519',key,b64(capEnvelope.signature),new TextEncoder().encode(capEnvelope.payload)))deny();
 const p=JSON.parse(capEnvelope.payload);
 if(!exact(p,['version','mode','actor','session','role','path','origin','sourceSha','routeManifestSha256','reviewSha256','pickup','home','expiresAtMs'])||p.version!=='GS_MIXED_BAG_REVIEW_CAP_V1'||p.mode!=='test'||p.actor!==actor||p.role!=='BUYER'||p.path!==path||p.origin!==origin||p.sourceSha!==approval.sourceSha||p.routeManifestSha256!==approval.routeManifestSha256||p.reviewSha256!==approval.reviewSha256||!H.test(p.session)||!Number.isSafeInteger(p.expiresAtMs)||p.expiresAtMs<=clock()||p.expiresAtMs>clock()+300000)deny();
 for(const a of [p.pickup,p.home])if(!exact(a,['scope','slot','quantity'])||!U.test(a.scope)||!U.test(a.slot)||!Number.isInteger(a.quantity)||a.quantity<1||a.quantity>100)deny();
 cap=capEnvelope;await fresh();if(p.expiresAtMs<=clock())deny();
 const status=node('p','',{role:'status','aria-live':'polite'}),content=node('div'),refresh=node('button','दोनों अलग दाम और समय जाँचें',{type:'button'});
 panel.replaceChildren(node('h3','एक थैला · केंद्र और घर का अलग हिसाब'),node('p','काल्पनिक नियंत्रित समीक्षा। कोई स्टॉक आरक्षित, ऑर्डर या भुगतान नहीं होगा। एक साथ खरीद और भुगतान अभी उपलब्ध नहीं।'),status,refresh,content);
 function closeView(message){content.replaceChildren();qExpiry=0;status.textContent=message;clearTimeout(expiryTimer);}
 const invalidate=()=>{disposed=true;cap=null;clearTimeout(expiryTimer);panel.replaceChildren();};
 const changed=()=>invalidate();window.addEventListener('gramsetu:staging-session-changed',changed);window.addEventListener('offline',changed);
 const live=()=>!disposed&&panel.isConnected&&isCurrent()&&clock()<p.expiresAtMs&&navigator.onLine!==false;
 async function load(){
  if(busy||!live())return;busy=true;refresh.disabled=true;closeView('सर्वर से दोनों अलग भाव जाँच रहे हैं…');
  try{
   const q=validateMixedBagQuote(await req('QUOTE',{cap}),p,clock());if(!live())deny();
   qExpiry=Math.min(Date.parse(q.reviewUntil),p.expiresAtMs);
   if(qExpiry<=clock())deny();
   const checks=[];
   for(const x of q.lines){
    const card=node('article',null,{class:'gs-card','data-mixed-bag-line':x.journey});
    card.append(node('h4',x.journey==='PICKUP'?'केंद्र पर लें':'घर तक डिलीवरी'),node('p',x.product+' · '+x.seller+' · '+x.quantity+' पैक'),node('p',(x.journey==='PICKUP'?'केंद्र: ':'जाँचे पते का पिन: ')+x.destination),node('p','समय: '+fmt(x.opensAt)+' से '+fmt(x.closesAt)),node('p','सामान '+money(x.subtotalMinor)+' + कर '+money(x.taxMinor)+' + '+(x.journey==='PICKUP'?'केंद्र शुल्क ':'डिलीवरी शुल्क ')+money(x.feeMinor)+' = '+money(x.totalMinor)),node('p','खरीद शर्तों की समीक्षा संस्करण '+x.revision+'; वास्तविक खरीद से पहले पूरी शर्तें फिर जाँचनी होंगी।'));
    const c=node('input',null,{type:'checkbox'}),label=node('label','मैंने इस अलग हिस्से का दाम, शुल्क और समय पढ़ लिया है।');label.prepend(c);card.append(label);content.append(card);checks.push(c);
   }
   content.append(node('h4','दोनों का समीक्षा कुल '+money(q.totalMinor)),node('p','सामान '+money(q.subtotalMinor)+' + कर '+money(q.taxMinor)+' + कुल अलग सेवा शुल्क '+money(q.feeMinor)),node('p','अभी कोई देय राशि या बुकिंग नहीं है।'));
   const confirm=node('button','केवल समीक्षा समझ ली',{type:'button',disabled:''});checks.forEach(c=>c.onchange=()=>confirm.disabled=!checks.every(v=>v.checked)||!live()||clock()>=qExpiry);
   confirm.onclick=async()=>{if(!live()||clock()>=qExpiry||!checks.every(v=>v.checked))return;confirm.disabled=true;try{await fresh();if(!live()||clock()>=qExpiry)deny();status.textContent='दोनों समीक्षा हिस्से समझे गए। कोई ऑर्डर, बुकिंग या भुगतान नहीं भेजा।';checks.forEach(c=>c.disabled=true);}catch{invalidate();}};
   content.append(confirm);status.textContent='दोनों अलग दाम और समय जाँचे गए।';
   expiryTimer=setTimeout(()=>{if(!disposed){closeView('समीक्षा समय समाप्त। नया भाव खुद जाँचें।');refresh.disabled=!live();}},Math.max(0,qExpiry-clock()));
  }catch{if(!disposed)closeView('दोनों अलग भाव सत्यापित नहीं हुए। कोई ऑर्डर या भुगतान नहीं।');}
  finally{busy=false;if(!disposed)refresh.disabled=!live();}
 }
 refresh.onclick=()=>void load();
 return {dispose(){window.removeEventListener('gramsetu:staging-session-changed',changed);window.removeEventListener('offline',changed);invalidate();}};
}
