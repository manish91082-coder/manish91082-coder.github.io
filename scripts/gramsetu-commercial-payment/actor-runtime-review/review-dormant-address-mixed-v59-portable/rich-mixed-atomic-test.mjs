// Controlled private derivative mount; default closed, no payment route.
import {validateMixedBagQuote} from './rich-mixed-bag-review.mjs';
const U=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,H=/^[a-f0-9]{64}$/,exact=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y)),deny=()=>{throw Error('MIXED_ATOMIC_TEST_CLOSED')};
const b64=x=>Uint8Array.from(atob(x.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)),n=(tag,t,attrs={})=>{const e=document.createElement(tag);if(t!=null)e.textContent=t;for(const[k,v]of Object.entries(attrs))e.setAttribute(k,v);return e},money=x=>new Intl.NumberFormat('hi-IN',{style:'currency',currency:'INR'}).format(x/100),dt=x=>new Intl.DateTimeFormat('hi-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(x));
const path='/workspace/customer/cart',readPath='/workspace/customer/orders';
export async function mountMixedAtomicTest({panel,route,actor,build,approval,getSession,isCurrent,origin=location.origin,fetchImpl=fetch,clock=Date.now}){
 if(!panel||![path,readPath].includes(route)||!approval||!exact(approval,['version','mode','sourceSha','routeManifestSha256','origin','reviewSha256','overlaySha','publicKey'])||approval.version!=='GS_RICH_MIXED_ATOMIC_TEST_V1'||approval.mode!=='test'||build?.mode!=='test'||build.sourceSha!==approval.sourceSha||build.routeManifestSha256!==approval.routeManifestSha256||approval.origin!==origin||build.origin!==origin||origin!=='https://gs-mixed-atomic.invalid'||!U.test(actor||'')||!H.test(approval.overlaySha)||!H.test(approval.reviewSha256))return null;
 let dead=false,busy=false,attempted=false,quote=null,cap=null,timer;
 const fresh=async()=>{if(dead||!panel.isConnected||!isCurrent()||(await getSession(true))?.user?.id!==actor||dead||!isCurrent())deny();};
 const req=async(op,body)=>{await fresh();const url=origin+'/api/gramsetu/local-test/mixed-atomic/'+op;if(!['AUTHORIZE','QUOTE','SUBMIT','READ'].includes(op))deny();const r=await fetchImpl(url,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});if(!r.ok||r.redirected||r.url!==url||!/^application\/json(?:;|$)/i.test(r.headers.get('content-type')||''))deny();const t=await r.text();if(t.length>32000)deny();const v=JSON.parse(t);await fresh();return v;};
 cap=await req('AUTHORIZE',{path:route});if(!exact(cap,['payload','signature'])||typeof cap.payload!=='string'||cap.payload.length>2500||typeof cap.signature!=='string')deny();
 const bytes=b64(approval.publicKey);if(bytes.length!==32)deny();const key=await crypto.subtle.importKey('raw',bytes,{name:'Ed25519'},false,['verify']);if(!await crypto.subtle.verify('Ed25519',key,b64(cap.signature),new TextEncoder().encode(cap.payload)))deny();
 const p=JSON.parse(cap.payload),fields=['version','mode','actor','session','role','path','origin','sourceSha','routeManifestSha256','reviewSha256','overlaySha','operation','expiresAtMs'];
 if(p.operation==='SUBMIT')fields.push('groupRequest','pickup','home');
 if(!exact(p,fields)||p.version!=='GS_MIXED_ATOMIC_UI_CAP_V1'||p.mode!=='test'||p.actor!==actor||p.role!=='BUYER'||p.path!==route||p.origin!==origin||p.sourceSha!==approval.sourceSha||p.routeManifestSha256!==approval.routeManifestSha256||p.reviewSha256!==approval.reviewSha256||p.overlaySha!==approval.overlaySha||!H.test(p.session)||!Number.isSafeInteger(p.expiresAtMs)||p.expiresAtMs<=clock()||p.expiresAtMs>clock()+300000||p.operation!==(route===path?'SUBMIT':'READ'))deny();
 if(p.operation==='SUBMIT'&&(!U.test(p.groupRequest)||![p.pickup,p.home].every(x=>exact(x,['scope','slot','quantity'])&&U.test(x.scope)&&U.test(x.slot)&&x.quantity===1)))deny();
 const status=n('p','',{role:'status','aria-live':'polite'}),body=n('div');
 panel.replaceChildren(n('h3','एक टेस्ट थैला · केंद्र और घर'),n('p','दो अलग काल्पनिक ऑर्डर। कोई भुगतान या असली डिलीवरी नहीं।'),status,body);
 function dispose(){dead=true;cap=null;quote=null;clearTimeout(timer);panel.replaceChildren();window.removeEventListener('gramsetu:staging-session-changed',dispose);window.removeEventListener('offline',dispose)}
 window.addEventListener('gramsetu:staging-session-changed',dispose);window.addEventListener('offline',dispose);
 const live=()=>!dead&&panel.isConnected&&isCurrent()&&clock()<p.expiresAtMs&&navigator.onLine!==false;
 function receipt(v,id){if(!exact(v,['groupRequest','mode','currency','status','paymentInitiated','separatePaymentsRequired','pickupOrderId','homeOrderId','pickupMinor','homeMinor','pickupFeeMinor','homeFeeMinor','totalMinor'])||v.groupRequest!==id||v.mode!=='test'||v.currency!=='INR'||v.status!=='TWO_CANONICAL_ORDERS_RECORDED'||v.paymentInitiated!==false||v.separatePaymentsRequired!==true||!U.test(v.pickupOrderId)||!U.test(v.homeOrderId)||v.pickupOrderId===v.homeOrderId||![v.pickupMinor,v.homeMinor,v.pickupFeeMinor,v.homeFeeMinor,v.totalMinor].every(x=>Number.isSafeInteger(x)&&x>=0)||v.pickupMinor+v.homeMinor!==v.totalMinor||v.pickupFeeMinor>v.pickupMinor||v.homeFeeMinor>v.homeMinor)deny();
  body.replaceChildren(n('p','दो अलग टेस्ट ऑर्डर दर्ज हैं · '+money(v.totalMinor),{'data-mixed-atomic-receipt':'true'}),n('p','केंद्र · '+v.pickupOrderId+' · '+money(v.pickupMinor)+' · केंद्र शुल्क '+money(v.pickupFeeMinor)),n('p','घर · '+v.homeOrderId+' · '+money(v.homeMinor)+' · डिलीवरी शुल्क '+money(v.homeFeeMinor)),n('p','यह केवल ऑर्डर दर्ज होने का रिकॉर्ड है। कोई भुगतान शुरू नहीं किया गया।'));status.textContent='सर्वर से पुष्टि मिली।';
 }
 if(p.operation==='READ'){
  const input=n('input',null,{maxlength:'36',autocomplete:'off',spellcheck:'false'}),label=n('label','पहले भेजे मिश्रित थैले की पहचान');label.append(input);const read=n('button','सिर्फ सर्वर पर मिश्रित थैला जाँचें',{type:'button'});
  body.append(label,read);read.onclick=async()=>{if(busy||!live()||!U.test(input.value))return;busy=true;read.disabled=true;const id=input.value;try{const v=await req('READ',{cap,groupRequest:id});if(!live())deny();if(v?.status==='NO_MATCH'){if(!exact(v,['groupRequest','status','retryAllowed'])||v.groupRequest!==id||v.retryAllowed!==false)deny();status.textContent='यह रिकॉर्ड नहीं मिला। ऑर्डर फिर न भेजें; मदद लें।';}else receipt(v,id);}catch{status.textContent='रिकॉर्ड की पुष्टि नहीं हुई। ऑर्डर फिर न भेजें।';}finally{busy=false;if(!dead)read.disabled=!live();}};
  timer=setTimeout(()=>{if(!dead){read.disabled=true;status.textContent='समीक्षा अनुमति समाप्त। नया सुरक्षित सत्र चाहिए।';}},Math.max(0,p.expiresAtMs-clock()));return{dispose};
 }
 const open=n('button','केंद्र और घर का अलग दाम जाँचें',{type:'button'});body.append(open);
 open.onclick=async()=>{
  if(busy||attempted||!live())return;busy=true;open.disabled=true;status.textContent='दोनों अलग भाव जाँच रहे हैं…';try{
   const v=await req('QUOTE',{cap});if(!exact(v,['quote','reviewDigest'])||!H.test(v.reviewDigest))deny();quote=validateMixedBagQuote(v.quote,p,clock());if(!live())deny();body.replaceChildren();const checks=[];
   for(const x of quote.lines){
    const card=n('article',null,{'data-mixed-atomic-line':x.journey});card.append(n('h4',x.journey==='PICKUP'?'केंद्र से लें':'घर तक डिलीवरी'),n('p',x.product+' · '+x.seller+' · '+x.quantity+' पैक'),n('p',(x.journey==='PICKUP'?'केंद्र: ':'जाँचे पते का पिन: ')+x.destination),n('p','समय: '+dt(x.opensAt)+' से '+dt(x.closesAt)),n('p','सामान '+money(x.subtotalMinor)+' + कर '+money(x.taxMinor)+' + '+(x.journey==='PICKUP'?'केंद्र शुल्क ':'डिलीवरी शुल्क ')+money(x.feeMinor)+' = '+money(x.totalMinor)),n('p','काल्पनिक टेस्ट शर्तों का संस्करण '+x.revision));
    const c=n('input',null,{type:'checkbox'}),label=n('label','मैंने इस हिस्से की मात्रा, दाम, अलग शुल्क और समय जाँचा है।');label.prepend(c);card.append(label);body.append(card);checks.push(c);
   }
   body.append(n('h4','दोनों का कुल टेस्ट भाव '+money(quote.totalMinor)),n('p','कुल अलग शुल्क '+money(quote.feeMinor)+' शामिल है। कोई भुगतान नहीं होगा।'));
   const submit=n('button','दोनों अलग टेस्ट ऑर्डर एक साथ दर्ज करें',{type:'button',disabled:''});body.append(submit);
   const ready=()=>live()&&!attempted&&!busy&&clock()<Date.parse(quote.reviewUntil)&&checks.every(x=>x.checked);
   checks.forEach(c=>c.onchange=()=>submit.disabled=!ready());
   submit.onclick=async()=>{if(!ready())return;attempted=true;busy=true;submit.disabled=true;checks.forEach(c=>c.disabled=true);const proof=async()=>{const a=crypto.getRandomValues(new Uint8Array(32));const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',a)),v=>v.toString(16).padStart(2,'0')).join('');a.fill(0);return h};
    try{
     const args={cap,groupRequest:p.groupRequest,reviewDigest:v.reviewDigest,pickup:{requestId:crypto.randomUUID(),proofSha256:await proof(),confirmed:true},home:{requestId:crypto.randomUUID(),proofSha256:await proof(),confirmed:true},confirmed:true};
     if(!live()||clock()>=Date.parse(quote.reviewUntil))deny();
     const r=await req('SUBMIT',args);if(!live())deny();if(r.totalMinor!==quote.totalMinor||r.pickupMinor!==quote.lines[0].totalMinor||r.homeMinor!==quote.lines[1].totalMinor||r.pickupFeeMinor!==quote.lines[0].feeMinor||r.homeFeeMinor!==quote.lines[1].feeMinor)deny();receipt(r,p.groupRequest);
    }catch{if(!dead){body.replaceChildren(n('p','पहले भेजे मिश्रित थैले की पहचान · '+p.groupRequest,{'data-mixed-atomic-unknown-id':p.groupRequest}),n('a','मेरे ऑर्डर: सिर्फ सर्वर स्थिति जाँचें',{href:'#/workspace/customer/orders'}));status.textContent='स्थिति अनिश्चित। वही अनुरोध फिर न भेजें; अलग सुरक्षित खाते से सर्वर स्थिति जाँचें।';}}
    finally{busy=false;quote=null;}
   };
   status.textContent='दोनों अलग भाव मिले। प्रत्येक की पुष्टि करें।';timer=setTimeout(()=>{if(!dead&&!attempted){submit.disabled=true;checks.forEach(x=>x.disabled=true);status.textContent='समय समाप्त। नया स्पष्ट भाव जरूरी है; कोई ऑर्डर नहीं भेजा।';}},Math.max(0,Math.min(Date.parse(quote.reviewUntil),p.expiresAtMs)-clock()));
  }catch{if(!dead){status.textContent='दोनों भाव सत्यापित नहीं हुए। कोई ऑर्डर नहीं भेजा।';open.disabled=true;}}
  finally{busy=false;}
 };
 return{dispose};
}
