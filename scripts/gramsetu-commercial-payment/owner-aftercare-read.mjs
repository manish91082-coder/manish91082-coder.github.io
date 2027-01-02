/** Private separately reviewed read-only host; no sales/auth mutation or provider. */
import {createHash,createPublicKey,verify} from 'node:crypto';
import {createNeonCommercialAuth,boundedJson,authBaseUrl,publicOrigin,reviewedNeonJwtClaims} from './neon-auth.mjs';
import {canonicalCommercialJSON} from './reviewed-host-binding.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex'),hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const need=x=>{if(!x)throw Error('aftercare_read_configuration_invalid');};
const base='/gramsetu/aftercare/';
const validDeployment=x=>typeof x==='string'&&/^(?:dpl_[A-Za-z0-9]{1,120}|cfw_[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.test(x);
const bindKeys=['releaseId','releasePacketSha256','sourceSha','deploymentProvider','originalDeploymentId','hostname','backendBindingSha256','neonProjectId','neonBranchId','merchantAccountId'];
const scopeKeys=['mode','origin','deploymentId','binding','dataApiUrl','authBaseUrl','authIssuer','authAudience','authCookieName','createdAtMs','expiresAtMs','reviewEvidenceSha256','externalFiscalReadApproved'];
export const ownerAftercareApprovalMessage=(scope,a)=>Buffer.from(canonicalCommercialJSON({domain:'gramsetu.aftercare-read.approval.v1',scope,role:a.role,reviewerId:a.reviewerId,approvedAtMs:a.approvedAtMs}));
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const box=(body,status=200)=>new Response('<!doctype html><html lang="hi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GramSetu • पुराने ऑर्डर</title><main><h1>पुराने ऑर्डर और शिकायतें</h1>'+body+'</main></html>',{status,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Content-Security-Policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",'X-Robots-Tag':'noindex, nofollow'}});
const form=(id='')=>'<form method="post" action="'+base+'read">'+(id?'<input type="hidden" name="order" value="'+esc(id)+'">':'')+'<button type="submit">'+(id?'ऑर्डर का पूरा रिकॉर्ड देखें':'मेरे पुराने ऑर्डर देखें')+'</button></form>';
const sessionDenied=()=>box('<p>सुरक्षित सत्र समाप्त हो गया है। पहले से मान्य खाते का सक्रिय सत्र आवश्यक है।</p>',401);
const warning='<p>सिर्फ पुराने रिकॉर्ड पढ़ सकते हैं। नया ऑर्डर, भुगतान, वापसी अनुरोध या नई शिकायत यहाँ दर्ज नहीं होगी।</p>';
const denied=(status=503)=>box('<p>अभी सुरक्षित रिकॉर्ड उपलब्ध नहीं है।</p>',status);
const statusHi={DELIVERED:'सामान सौंपा गया',PAYMENT_PENDING:'भुगतान बाकी',PACKED:'पैक हो चुका है',CANCELLED:'रद्द',CAPTURED:'भुगतान दर्ज',PENDING:'लंबित',NOT_STARTED:'भुगतान शुरू नहीं हुआ',REFUNDED:'धनवापसी दर्ज',OPEN:'खुली',ASSIGNED:'आवंटित',IN_PROGRESS:'जाँच चल रही है',WAITING_CUSTOMER:'आपके जवाब की प्रतीक्षा',RESOLVED:'समाधान दर्ज',CLOSED:'बंद',RECEIVED:'वापसी प्राप्त',REQUESTED:'अनुरोध दर्ज',APPROVED:'मंज़ूर',REJECTED:'अस्वीकृत'};
const statusText=x=>statusHi[x]||'स्थिति अलग जाँचें';
const money=x=>Number.isSafeInteger(x)&&x>=0?'₹'+new Intl.NumberFormat('hi-IN',{minimumFractionDigits:2,maximumFractionDigits:2}).format(x/100):'उपलब्ध नहीं';
const day=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))?new Intl.DateTimeFormat('hi-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}).format(new Date(x)):'उपलब्ध नहीं';
const showQty=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0||typeof x==='string'&&/^\d+(?:\.\d{1,3})?$/.test(x)?String(x):'उपलब्ध नहीं';
const list=x=>Array.isArray(x)?x:[];
const payment=r=>r&&r.receipt_kind==='CANONICAL_PAYMENT_CAPTURE_RECORD'?'<p>मूल सत्यापित भुगतान: '+esc(money(r.captured_minor))+' · दर्ज धनवापसी: '+esc(money(r.refunded_minor))+'</p><p>भुगतान दर्ज: '+esc(day(r.recorded_at))+'</p>':'<p>मूल सत्यापित भुगतान रिकॉर्ड उपलब्ध नहीं है।</p>';
const returned=rows=>rows.length?'<ul>'+rows.map(r=>'<li>'+esc(statusText(r.status))+' · माँगी मात्रा: '+esc(showQty(r.requested_quantity))+' · मंज़ूर: '+esc(showQty(r.approved_quantity))+' · प्राप्त: '+esc(showQty(r.received_quantity))+'</li>').join('')+'</ul>':'<p>कोई वापसी रिकॉर्ड नहीं मिला।</p>';
const complaints=rows=>rows.length?rows.map(c=>'<section><h4>शिकायत '+esc(c.ticket_id)+'</h4><p>'+esc(statusText(c.status))+' · '+esc(day(c.created_at))+'</p>'+(c.receipt?'<p>आपकी दर्ज शिकायत: '+esc(c.receipt.complaint)+'</p><p>शिकायत अधिकारी की स्वीकृति: '+esc(c.receipt.officer_acknowledged_at?day(c.receipt.officer_acknowledged_at):'अभी दर्ज नहीं')+'</p>':'')+'<ul>'+list(c.history).map(h=>'<li>'+esc(day(h.created_at))+' · '+esc(statusText(h.status))+(h.message?' · '+esc(h.message):'')+'</li>').join('')+'</ul></section>').join(''):'<p>इस ऑर्डर के लिए कोई शिकायत रिकॉर्ड नहीं मिला।</p>';
const fiscalForm=id=>'<form method="post" action="'+base+'fiscal"><input type="hidden" name="order" value="'+esc(id)+'"><button type="submit">समीक्षित विक्रेता दस्तावेज़ डाउनलोड करें</button></form>';
const display=(rows,detail,fiscal)=>warning+form()+'<p>अधिकतम 50 हाल के ऑर्डर। भुगतान रिकॉर्ड टैक्स इनवॉइस अथवा बैंक सेटलमेंट नहीं है।</p>'+ (rows.length?'':'<p>कोई मिलान वाला रिकॉर्ड नहीं मिला।</p>')+rows.map(o=>'<article><h2>'+esc(o.order_number)+' · '+esc(o.product_name)+'</h2><p>'+esc(statusText(o.order_status))+' | '+esc(statusText(o.payment_status))+' | '+esc(money(o.amount_minor))+'</p><p>विक्रेता: '+esc(o.seller_name)+' · केंद्र: '+esc(o.pickup_site_name)+'</p>'+(o.payment_review_pending?'<p>भुगतान की स्वतंत्र जाँच बाकी है।</p>':'')+(!detail?form(o.order_id):'<h3>भुगतान रिकॉर्ड</h3>'+payment(o.payment_receipt)+'<h3>वापसी की स्थिति</h3>'+returned(list(o.returns))+'<h3>शिकायत रसीद और इतिहास</h3>'+complaints(list(o.complaints))+(fiscal?fiscalForm(o.order_id):'')+(o.complaints_truncated||list(o.complaints).some(c=>c.history_truncated)?'<p>कुछ पुराने रिकॉर्ड इस सीमित दृश्य में नहीं दिख रहे।</p>':''))+'</article>').join('');
async function parseOrder(req){
 if(!/^application\/x-www-form-urlencoded(?:\s*;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')||!req.body)return false;
 const reader=req.body.getReader(),chunks=[];let n=0;try{for(;;){const v=await reader.read();if(v.done)break;n+=v.value.length;if(n>256){await reader.cancel();return false;}chunks.push(Buffer.from(v.value));}}finally{reader.releaseLock();}
 const p=new URLSearchParams(Buffer.concat(chunks).toString('utf8'));if([...p.keys()].some(k=>k!=='order')||p.getAll('order').length>1)return false;const id=p.get('order');return id===null?null:uuid(id)?id:false;
}
export function createOwnerAftercareReadHost({config={},observedDeploymentId,authFetch,dataFetch,verifyReadStillApproved,clock=Date.now}={}){
 try{
  if(config.enabled!==true)return async()=>denied();
  const {scope:s,approvals,trustedReviewers}=config,b=s?.binding,now=clock();
  need(exact(config,['enabled','scope','approvals','trustedReviewers'])&&exact(s,scopeKeys)&&exact(b,bindKeys)&&s.mode==='AFTERCARE_READ_ONLY'&&typeof s.externalFiscalReadApproved==='boolean'&&s.deploymentId===observedDeploymentId&&validDeployment(observedDeploymentId)&&validDeployment(b.originalDeploymentId)&&((b.deploymentProvider==='VERCEL'&&b.originalDeploymentId.startsWith('dpl_'))||(b.deploymentProvider==='CLOUDFLARE_WORKERS'&&b.originalDeploymentId.startsWith('cfw_')))&&uuid(b.releaseId)&&hex(b.releasePacketSha256)&&hex(b.backendBindingSha256)&&hex(s.reviewEvidenceSha256)&&/^[a-f0-9]{40}$/.test(b.sourceSha||'')&&/^acc_[A-Za-z0-9]{1,100}$/.test(b.merchantAccountId||'')&&/^br-[a-z0-9_-]{3,128}$/.test(b.neonBranchId||'')&&/^[a-z0-9_-]{3,128}$/.test(b.neonProjectId||'')&&publicOrigin(s.origin)===s.origin&&new URL(s.origin).host===b.hostname&&Number.isSafeInteger(s.createdAtMs)&&Number.isSafeInteger(s.expiresAtMs)&&s.createdAtMs<=now&&s.expiresAtMs>now&&s.expiresAtMs-s.createdAtMs<=86400000&&[authFetch,dataFetch,verifyReadStillApproved].every(f=>typeof f==='function'));
  const authURL=new URL(authBaseUrl(s.authBaseUrl)),db=new URL(s.dataApiUrl);
  need(reviewedNeonJwtClaims(s.authBaseUrl,s.authIssuer,s.authAudience)&&db.protocol==='https:'&&db.hostname===authURL.hostname.replace('.neonauth.','.apirest.')&&db.pathname===authURL.pathname.replace(/\/auth$/,'/rest/v1')&&!db.username&&!db.password&&!db.port&&!db.search&&!db.hash&&db.href===s.dataApiUrl);
  const expected=sha(canonicalCommercialJSON({sourceSha:b.sourceSha,origin:s.origin,dataApiUrl:s.dataApiUrl,authBaseUrl:s.authBaseUrl,authIssuer:s.authIssuer,authAudience:s.authAudience,authCookieName:s.authCookieName,merchantAccountId:b.merchantAccountId}));need(expected===b.backendBindingSha256);
  const roles=['TECH','OPERATIONS','OWNER'];need(exact(trustedReviewers,roles)&&Array.isArray(approvals)&&approvals.length===3);const people=new Set(),keys=new Set(),times=new Map();
  for(const a of approvals){
   need(exact(a,['role','reviewerId','approvedAtMs','signature'])&&roles.includes(a.role)&&!times.has(a.role)&&Number.isSafeInteger(a.approvedAtMs)&&a.approvedAtMs>=s.createdAtMs&&a.approvedAtMs<=now&&/^[A-Za-z0-9_.-]{3,100}$/.test(a.reviewerId||'')&&!people.has(a.reviewerId.toLowerCase())&&/^[A-Za-z0-9_-]{86}$/.test(a.signature||''));
   const r=trustedReviewers[a.role];need(exact(r,['reviewerId','key'])&&r.reviewerId===a.reviewerId);
   const k=r.key?.type==='public'?r.key:createPublicKey(r.key),fp=sha(k.export({type:'spki',format:'der'}));
   need(k.asymmetricKeyType==='ed25519'&&!keys.has(fp)&&verify(null,ownerAftercareApprovalMessage(s,a),k,Buffer.from(a.signature,'base64url')));
   keys.add(fp);people.add(a.reviewerId.toLowerCase());times.set(a.role,a.approvedAtMs);
  }
  need(times.get('OWNER')>=times.get('TECH')&&times.get('OWNER')>=times.get('OPERATIONS'));
  // Snapshot signed data. Independent aftercare revocation is NOT the sales gate.
  const snapshot=JSON.parse(canonicalCommercialJSON(s)),fingerprint=sha(canonicalCommercialJSON(snapshot));const auth=createNeonCommercialAuth({baseUrl:snapshot.authBaseUrl,issuer:snapshot.authIssuer,audience:snapshot.authAudience,cookieName:snapshot.authCookieName,allowedOrigin:snapshot.origin,fetchImpl:authFetch,clock});
  async function still(){let timer;const ctl=new AbortController();try{return clock()<snapshot.expiresAtMs&&clock()>=snapshot.createdAtMs&&await Promise.race([verifyReadStillApproved({fingerprint,releaseId:snapshot.binding.releaseId,signal:ctl.signal}),new Promise(r=>timer=setTimeout(()=>{ctl.abort();r(false)},1500))])===true;}finally{clearTimeout(timer);}}
  return async req=>{try{
   const u=new URL(req.url);if(u.origin!==snapshot.origin||u.search||u.hash)return denied(403);
   if(!((req.method==='GET'&&u.pathname===base)||(req.method==='POST'&&(u.pathname===base+'read'||(snapshot.externalFiscalReadApproved===true&&u.pathname===base+'fiscal')))))return denied(404);
   if(!await still())return denied();if(req.method==='GET')return box(warning+form());
   if(req.headers.get('origin')!==snapshot.origin||req.headers.get('sec-fetch-site')==='cross-site')return denied(403);
   const order=await parseOrder(req);if(order===false||(u.pathname===base+'fiscal'&&!order))return denied(400);
   const live=await auth.currentSession(req);if(!live||live.expiresAtMs<=clock())return sessionDenied();
   // A long private DB read can outlive its initiating session. Revalidate
   // the very same actor AND session, not just a new token for that actor,
   // before releasing history or requesting/delivering an attachment.
   async function freshSession(){const x=await auth.currentSession(req);return x?.userId===live.userId&&x.sessionId===live.sessionId&&x.expiresAtMs>clock()?x:null;}
   const r=await dataFetch(snapshot.dataApiUrl+'/rpc/read_my_city_pickup_aftercare',{method:'POST',headers:{Authorization:'Bearer '+live.accessToken,'Content-Type':'application/json','Accept':'application/json','Accept-Profile':'marketplace','Content-Profile':'marketplace'},body:JSON.stringify({p_binding:snapshot.binding,p_order:order,p_limit:50}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});
   const v=await boundedJson(r,512000);
   need(exact(v,['read_only','orders'])&&v.read_only===true&&Array.isArray(v.orders)&&v.orders.length<=(order?1:50)&&v.orders.every(o=>uuid(o.order_id)&&(!order||o.order_id===order)&&o.currency==='INR'&&Number.isSafeInteger(o.amount_minor)&&o.amount_minor>0));
   const fresh=await freshSession();if(!fresh)return sessionDenied();
   if(!await still())return denied();
   if(u.pathname===base+'fiscal'){
    if(v.orders.length!==1||v.orders[0].order_id!==order)return denied(404);
    const doc=await dataFetch(snapshot.dataApiUrl+'/rpc/read_my_city_external_fiscal_document',{method:'POST',headers:{Authorization:'Bearer '+fresh.accessToken,'Content-Type':'application/json','Accept':'application/json','Accept-Profile':'marketplace','Content-Profile':'marketplace'},body:JSON.stringify({p_order:order}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});
    const f=await boundedJson(doc,2_800_000);
    if(f===null)return denied(404);
    need(f?.orderId===order&&uuid(f.documentId)&&f.externalIssuerReviewed===true&&f.governmentValidatedByGramSetu===false&&['TAX_INVOICE','BILL_OF_SUPPLY'].includes(f.kind)&&f.currency==='INR'&&f.totalMinor===v.orders[0].amount_minor&&f.mime==='application/pdf'&&hex(f.sha256)&&typeof f.bytesBase64==='string'&&f.bytesBase64.length<=2796204&&/^[A-Za-z0-9+/]+={0,2}$/.test(f.bytesBase64));
    const bytes=Buffer.from(f.bytesBase64,'base64');need(bytes.length>=20&&bytes.length<=2097152&&bytes.subarray(0,5).toString()==='%PDF-'&&sha(bytes)===f.sha256);
    if(!await freshSession())return sessionDenied();if(!await still())return denied();return new Response(bytes,{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="gramsetu-seller-document.pdf"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'X-Robots-Tag':'noindex, nofollow'}});
   }
   return box(display(v.orders,Boolean(order),snapshot.externalFiscalReadApproved===true));
  }catch{return denied();}};
 }catch{return async()=>denied();}
}
