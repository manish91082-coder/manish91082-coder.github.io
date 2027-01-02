// Future private typed mixed TEST ingress. Closed by default. No host,
// database, provider, role provision or approval issuer included.
// The executable contract accepts only reserved .invalid synthetic origins.
import {createHash} from 'node:crypto';
const U=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,H=/^[a-f0-9]{64}$/,C=/^[a-f0-9]{40}$/;
const prefix='/api/gramsetu/protected-test/mixed/';
const ops=['QUOTE','RESERVE','GROUP_STATUS','LINE_STATUS','LINE_CLAIM'];
const exact=(v,k)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const hash=x=>createHash('sha256').update(x).digest('hex'),integer=x=>Number.isSafeInteger(x)&&x>=0&&x<=999999999999;
const canonical=x=>x===null||typeof x==='string'||typeof x==='boolean'||Number.isSafeInteger(x)?JSON.stringify(x):Array.isArray(x)?'['+x.map(canonical).join(',')+']':x&&Object.getPrototypeOf(x)===Object.prototype?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':(()=>{throw Error('shape')})();
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
const closed=()=>json({code:'GS_MIXED_CLOSED'},503),deny=()=>json({code:'GS_MIXED_DENIED'},403);
const unknown=(op)=>json({code:op==='RESERVE'?'OUTCOME_UNKNOWN_GROUP_STATUS_ONLY':'OUTCOME_UNKNOWN_LINE_STATUS_ONLY',retryAllowed:false},503);
const requireOk=x=>{if(!x)throw Error('denied')};
async function body(req,signal){
 const cl=req.headers.get('content-length');requireOk(req.body&&/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')&&(!req.headers.has('content-encoding')||req.headers.get('content-encoding')==='identity')&&(cl===null||/^\d+$/.test(cl)&&Number(cl)<=8192));
 const rd=req.body.getReader();let n=0;const parts=[],abort=()=>void rd.cancel().catch(()=>{});requireOk(!signal?.aborted);signal?.addEventListener("abort",abort,{once:true});try{for(;;){const x=await rd.read();requireOk(!signal?.aborted);if(x.done)break;n+=x.value.byteLength;requireOk(n<=8192);parts.push(Buffer.from(x.value));}}catch{await rd.cancel().catch(()=>{});throw Error('denied')}finally{signal?.removeEventListener("abort",abort);rd.releaseLock()}
 requireOk(n>0&&(cl===null||Number(cl)===n));return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts,n)));
}
const bounded=(f,ms=1500)=>{let t,controller=new AbortController();return Promise.race([Promise.resolve().then(()=>f(controller.signal)),new Promise((_,reject)=>{t=setTimeout(()=>{controller.abort();reject(Error('unconfirmed'));},ms);})]).finally(()=>clearTimeout(t));};
const lineKeys=['journey','scopeId','sellerId','skuId','lotId','slotId','merchantScopeId','merchantAccountId','currency','amountMinor','feeMinor','quantity','termsSha256','quoteSha256'];
function validLine(l,i){return exact(l,lineKeys)&&l.journey===(i===0?'PICKUP':'HOME')&&['scopeId','sellerId','skuId','lotId','slotId','merchantScopeId','merchantAccountId'].every(k=>U.test(l[k]||''))&&l.currency==='INR'&&integer(l.amountMinor)&&l.amountMinor>=100&&integer(l.feeMinor)&&l.feeMinor<=l.amountMinor&&l.quantity===1&&H.test(l.termsSha256||'')&&H.test(l.quoteSha256||'')}
const scopeKeys=['version','mode','origin','sourceSha','archiveSha256','routeManifestSha256','deploymentId','database','profileId','actor','sessionSha256','groupRequest','reviewerId','approverId','reviewSha256','approvalSha256','issuedAtMs','expiresAtMs','operation','lines'];
function scopeOK(s,c,now,actor,sid,op,group){
 return exact(s,scopeKeys)&&s.version==='GS_MIXED_NATIVE_SCOPE_V1'&&s.mode==='test'&&['origin','sourceSha','archiveSha256','routeManifestSha256','deploymentId','database'].every(k=>s[k]===c[k])&&s.actor===actor&&s.sessionSha256===sid&&s.groupRequest===group&&s.operation===op&&[s.profileId,s.reviewerId,s.approverId].every(x=>U.test(x||''))&&new Set([s.actor,s.reviewerId,s.approverId]).size===3&&[s.reviewSha256,s.approvalSha256].every(x=>H.test(x||''))&&s.reviewSha256!==s.approvalSha256&&Number.isSafeInteger(s.issuedAtMs)&&Number.isSafeInteger(s.expiresAtMs)&&s.issuedAtMs<=now&&s.expiresAtMs>now&&s.expiresAtMs-s.issuedAtMs<=300000&&Array.isArray(s.lines)&&s.lines.length===2&&s.lines.every(validLine)&&['scopeId','sellerId','lotId','merchantScopeId','merchantAccountId','quoteSha256'].every(k=>s.lines[0][k]!==s.lines[1][k]);
}
function validateInput(op,b){
 if(op==='QUOTE'||op==='GROUP_STATUS')return exact(b,['groupRequest'])&&U.test(b.groupRequest);
 if(op==='RESERVE')return exact(b,['groupRequest','requestId','quoteDigest','pickupConfirmed','homeConfirmed'])&&U.test(b.groupRequest)&&U.test(b.requestId)&&H.test(b.quoteDigest)&&b.pickupConfirmed===true&&b.homeConfirmed===true;
 if(op==='LINE_STATUS')return exact(b,['groupRequest','orderId'])&&U.test(b.groupRequest)&&U.test(b.orderId);
 return exact(b,['groupRequest','orderId','requestId','amountMinor','statusDigest','confirmed'])&&[b.groupRequest,b.orderId,b.requestId].every(x=>U.test(x))&&integer(b.amountMinor)&&b.amountMinor>=100&&H.test(b.statusDigest)&&b.confirmed===true;
}
const states=new Set(['PENDING_SELLER','SELLER_DECLINED','CANCELLED','AWAITING_SEPARATE_CONFIRMATION','STATUS_ONLY_REVIEW','STATUS_ONLY_PENDING','STATUS_ONLY_UNKNOWN','CAPTURED_TEST']);
// Canonical port returns durable status, never callback-provided payment truth.
// Private merchant mapping stays server-side. No aggregate charge.
function lineStatus(v,s){
 if(!exact(v,['journey','orderId','merchantScopeId','merchantAccountId','state','amountMinor','feeMinor','statusDigest','newPaymentAllowed','retryAllowed'])||!U.test(v.orderId||'')||!H.test(v.statusDigest||'')||!states.has(v.state)||v.retryAllowed!==false)return false;
 const l=s.lines.find(x=>x.journey===v.journey);
 return !!l&&v.merchantScopeId===l.merchantScopeId&&v.merchantAccountId===l.merchantAccountId&&v.amountMinor===l.amountMinor&&v.feeMinor===l.feeMinor&&v.newPaymentAllowed===(v.state==='AWAITING_SEPARATE_CONFIRMATION');
}
const projectLine=({merchantScopeId,merchantAccountId,...v})=>v;
function project(op,v,s,b){
 if(op==='QUOTE'){
  requireOk(exact(v,['status','groupRequest','quoteDigest','expiresAtMs','lines'])&&v.status==='REVIEW_ONLY'&&v.groupRequest===s.groupRequest&&H.test(v.quoteDigest||'')&&Number.isSafeInteger(v.expiresAtMs)&&v.expiresAtMs<=s.expiresAtMs&&v.expiresAtMs>s.issuedAtMs&&canonical(v.lines)===canonical(s.lines));
  return {...v,lines:v.lines.map(({merchantScopeId,merchantAccountId,lotId,...x})=>x)};
 }
 if(op==='GROUP_STATUS'||op==='LINE_STATUS'){
  if(exact(v,['status','groupRequest','retryAllowed'])&&v.status==='NO_MATCH'&&v.groupRequest===s.groupRequest&&v.retryAllowed===false)return v;
  if(op==='LINE_STATUS'){requireOk(exact(v,['status','groupRequest','line'])&&v.status==='LINE_STATUS'&&v.groupRequest===s.groupRequest&&lineStatus(v.line,s)&&v.line.orderId===b.orderId);return {...v,line:projectLine(v.line)};}
  requireOk(exact(v,['status','groupRequest','lines','retryAllowed','aggregateChargeAllowed'])&&v.status==='GROUP_STATUS'&&v.groupRequest===s.groupRequest&&v.retryAllowed===false&&v.aggregateChargeAllowed===false&&Array.isArray(v.lines)&&v.lines.length===2&&v.lines.every((x,i)=>x.journey===s.lines[i].journey&&lineStatus(x,s))&&v.lines[0].orderId!==v.lines[1].orderId);
  return {...v,lines:v.lines.map(projectLine)};
 }
 // Even a positive write acknowledgement is not an instruction to retry/charge.
 if(op==='RESERVE'){requireOk(exact(v,['status','groupRequest','requestId','retryAllowed'])&&v.status==='GROUP_STATUS_REQUIRED'&&v.groupRequest===s.groupRequest&&v.requestId===b.requestId&&v.retryAllowed===false);return v;}
 requireOk(exact(v,['status','groupRequest','orderId','requestId','amountMinor','merchantScopeId','merchantAccountId','retryAllowed'])&&v.status==='LINE_STATUS_REQUIRED'&&v.groupRequest===s.groupRequest&&v.orderId===b.orderId&&v.requestId===b.requestId&&v.amountMinor===b.amountMinor&&v.retryAllowed===false&&s.lines.some(l=>l.merchantScopeId===v.merchantScopeId&&l.merchantAccountId===v.merchantAccountId&&l.amountMinor===v.amountMinor));
 const {merchantScopeId,merchantAccountId,...out}=v;return out;
}
// Native port obligations (external): atomic current scope+session+role check,
// DB-owned quote/status digest and exact group/order/merchant binding, durable
// idempotency and no re-execution, canonical journal, no aggregate charge.
// No route is mounted by this module; actual provider/host unavailable.
export function createMixedNativeTestContract({enabled=false,config,hostAdmission,auth,scopeVerifier,rateAdmission,native,clock=Date.now}={}){
 if(enabled!==true)return closed;
 const c=config,fields=['mode','origin','sourceSha','archiveSha256','routeManifestSha256','deploymentId','database'];
 if(!exact(c,fields)||c.mode!=='test'||!/^https:\/\/[a-z0-9-]+\.invalid$/.test(c.origin)||!C.test(c.sourceSha)||![c.archiveSha256,c.routeManifestSha256].every(x=>H.test(x))||!/^host_[a-zA-Z0-9_-]{6,100}$/.test(c.deploymentId)||!/^gramsetu_stock_test_[a-f0-9]{12}$/.test(c.database)||typeof hostAdmission?.admit!=='function'||typeof hostAdmission?.verify!=='function'||typeof auth?.currentSession!=='function'||typeof scopeVerifier?.verifyCurrentDualReviewedScope!=='function'||typeof rateAdmission?.consume!=='function'||!['quote','reserve','groupStatus','lineStatus','lineClaim'].every(k=>typeof native?.[k]==='function'))return closed;
 const cfg=Object.freeze({...c});const current=async req=>await bounded(signal=>hostAdmission.verify(cfg,{signal}))===true&&await bounded(signal=>hostAdmission.admit(req,cfg,{signal}))===true;
 const actor=async req=>{const s=await bounded(signal=>auth.currentSession(req,{signal}));requireOk(s&&U.test(s.userId||'')&&typeof s.sessionId==='string'&&s.sessionId.length>=8&&s.sessionId.length<=512&&Number.isSafeInteger(s.expiresAtMs)&&s.expiresAtMs>clock()&&req.headers.get('x-gramsetu-expected-actor')===s.userId);return {actor:s.userId,sid:hash(s.sessionId)}};
 return async req=>{let writeDispatched=false,op;try{
  const url=new URL(req.url);requireOk(url.origin===cfg.origin&&!url.search&&!url.hash&&req.method==='POST'&&url.pathname.startsWith(prefix)&&req.headers.get('origin')===cfg.origin&&req.headers.get('sec-fetch-site')==='same-origin'&&!req.headers.has('authorization')&&!req.headers.has('forwarded')&&!req.headers.has('x-forwarded-host')&&!req.headers.has('x-forwarded-for'));
  op=url.pathname.slice(prefix.length);requireOk(ops.includes(op)&&await current(req));
  const a=await actor(req),b=await bounded(signal=>body(req,signal),3000);requireOk(validateInput(op,b)&&await bounded(signal=>rateAdmission.consume({actor:a.actor,operation:op},{signal}))===true);
  const intent=Object.freeze({...cfg,actor:a.actor,sessionSha256:a.sid,groupRequest:b.groupRequest,operation:op});
  const scope=await bounded(signal=>scopeVerifier.verifyCurrentDualReviewedScope(intent,{signal}));requireOk(scopeOK(scope,cfg,clock(),a.actor,a.sid,op,b.groupRequest));
  const s=JSON.parse(JSON.stringify(scope));const scopeStillCurrent=async()=>{const next=await bounded(signal=>scopeVerifier.verifyCurrentDualReviewedScope(intent,{signal}));return scopeOK(next,cfg,clock(),a.actor,a.sid,op,b.groupRequest)&&canonical(next)===canonical(s);};requireOk(await current(req)&&await scopeStillCurrent());const fresh=await actor(req);requireOk(fresh.actor===a.actor&&fresh.sid===a.sid&&s.expiresAtMs>clock());
  const work=Object.freeze({scope:s,request:JSON.parse(JSON.stringify(b))});
  // For line claim, authoritative native read must resolve exact order mapping;
  // the write port repeats all checks atomically with the durable status digest.
  if(op==='LINE_CLAIM'){
   const v=await bounded(signal=>native.lineStatus({scope:s,request:{groupRequest:b.groupRequest,orderId:b.orderId}},{signal}),5000);
   requireOk(exact(v,['status','groupRequest','line'])&&v.status==='LINE_STATUS'&&v.groupRequest===b.groupRequest&&lineStatus(v.line,s)&&v.line.orderId===b.orderId&&v.line.amountMinor===b.amountMinor&&v.line.statusDigest===b.statusDigest&&v.line.newPaymentAllowed===true&&await current(req)&&await scopeStillCurrent());
   const latest=await actor(req);requireOk(latest.sid===a.sid&&latest.actor===a.actor&&s.expiresAtMs>clock());
   // Pass resolved merchant binding, not client or first-line fallback.
   work.request.merchantScopeId=v.line.merchantScopeId;work.request.merchantAccountId=v.line.merchantAccountId;
  }
  const fn={QUOTE:'quote',RESERVE:'reserve',GROUP_STATUS:'groupStatus',LINE_STATUS:'lineStatus',LINE_CLAIM:'lineClaim'}[op];
  writeDispatched=op==='RESERVE'||op==='LINE_CLAIM';
  const result=await bounded(signal=>native[fn](work,{signal}),15000);
  requireOk(await current(req));const after=await actor(req);requireOk(after.sid===a.sid&&after.actor===a.actor&&s.expiresAtMs>clock()&&await scopeStillCurrent());
  if(op==='LINE_CLAIM')requireOk(result.merchantScopeId===work.request.merchantScopeId&&result.merchantAccountId===work.request.merchantAccountId);
  return json(project(op,result,s,b));
 }catch{return writeDispatched?unknown(op):deny();}};
}
export default Object.freeze({fetch:closed});
