/** Detached review-only callback for tokenless refund status.
 * Only dedicated 0217 typed challenge/authorize. No provider or financial port.
 * connect is an independently reviewed TLS-pinned, least-privilege native lane;
 * no host binder activates this callback itself.
 */
import {createHash,createHmac} from 'node:crypto';
const lane='gs_refund_status_read';
const SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,COMMIT=/^[a-f0-9]{40}$/;
const CHALLENGE='SELECT gramsetu_refund_read_runtime.challenge() AS value',AUTHORIZE='SELECT gramsetu_refund_read_runtime.status($1::uuid,$2::text,$3::uuid,$4::uuid,$5::text,$6::text,$7::text,$8::bigint,$9::text) AS value';
export const allowedRefundStatusSQL=Object.freeze(['BEGIN','COMMIT','SET LOCAL statement_timeout = 1500','SET LOCAL lock_timeout = 750','SET LOCAL idle_in_transaction_session_timeout = 4000',CHALLENGE,AUTHORIZE]);
export const refundStatusAclSha256=createHash('sha256').update(JSON.stringify(['gramsetu_refund_read_runtime.challenge()','gramsetu_refund_read_runtime.status(uuid,text,uuid,uuid,text,text,text,bigint,text)'])).digest('hex');
const exact=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const need=x=>{if(!x)throw Error('payment_preflight_denied');};
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&Object.getPrototypeOf(x)===Object.prototype?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
export const refundStatusPinDigest=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
const pinKeys=['project','branch','database','deploymentId','sourceSha','hostname','backendBindingSha256','releaseId','testOfferScopeId','mode','accountId','merchantId','keyId','lane','transportReviewSha256','roleReviewSha256','allowlistSha256'];
const proofKeys=['provider','mode','accountId','userId','sessionSha256','orderId','refundId','role'];
const settings=allowedRefundStatusSQL.slice(2,5);
function pinValid(p,reviewPin){
 need(exact(p,p?.mode==='test'?[...pinKeys,'testProfileSha256']:pinKeys)&& (p.mode!=='test'||SHA.test(p.testProfileSha256||''))&&SHA.test(reviewPin||'')&&refundStatusPinDigest(p)===reviewPin&&p.lane===lane&&p.allowlistSha256===refundStatusAclSha256
 &&[p.backendBindingSha256,p.transportReviewSha256,p.roleReviewSha256].every(x=>SHA.test(x||''))&&COMMIT.test(p.sourceSha||'')&&UUID.test(p.merchantId||'')
 &&/^[a-z0-9-]{5,100}$/.test(p.project||'')&&/^br-[a-z0-9-]{6,100}$/.test(p.branch||'')&&/^[a-zA-Z0-9_-]{3,63}$/.test(p.database||'')
 &&/^(?:dpl_[A-Za-z0-9]+|cfw_[a-f0-9-]{36})$/.test(p.deploymentId||'')&&/^[a-z0-9](?:[a-z0-9.-]{0,250}[a-z0-9])?$/.test(p.hostname||'')&&p.hostname.includes('.')&&!p.hostname.includes('..')
 &&/^acc_[A-Za-z0-9]{1,100}$/.test(p.accountId||'')&&/^[A-Za-z0-9_-]{8,64}$/.test(p.keyId||''));
 need(p.mode==='test'?/^gramsetu_stock_test_[a-f0-9]{12}$/.test(p.database)&&p.releaseId===null&&UUID.test(p.testOfferScopeId||''):p.mode==='live'&&!/test|synthetic|qa|sandbox|disposable/i.test(p.database)&&UUID.test(p.releaseId||'')&&p.testOfferScopeId===null);
}
const statusKeys=['orderId','refundId','state','amountMinor','recordedRefundMinor','currency','kind','canonicalRecorded'];
function statusValid(s,scope){return exact(s,statusKeys)&&s.orderId===scope.orderId&&s.refundId===scope.refundId&&['APPROVED','WORKING','REVIEW','BOUND','REFUNDED'].includes(s.state)&&Number.isSafeInteger(s.amountMinor)&&s.amountMinor>0&&s.currency==='INR'&&['RETURN','CANCELLATION'].includes(s.kind)&&s.recordedRefundMinor===(s.state==='REFUNDED'?s.amountMinor:0)&&s.canonicalRecorded===(s.state==='REFUNDED');}
export function createRefundStatusReader({enabled=false,pin,reviewPin,proofKey,connect,clock=Date.now}={}){
 if(enabled!==true)return async()=>null;
 pinValid(pin,reviewPin);pin=Object.freeze({...pin});
 need(Buffer.isBuffer(proofKey)&&proofKey.length===32&&typeof connect==='function');proofKey=Buffer.from(proofKey);
 return async input=>{
  let c;
  try{
   const {signal,...scope}=input||{};need(signal instanceof AbortSignal&&!signal.aborted&&exact(scope,proofKeys)&&scope.provider==='RAZORPAY'&&scope.mode===pin.mode&&scope.accountId===pin.accountId
   &&UUID.test(scope.userId||'')&&UUID.test(scope.orderId||'')&&SHA.test(scope.sessionSha256||'')&&UUID.test(scope.refundId||'')&&['OWNER','FINANCE_STATUS'].includes(scope.role));
   c=await connect({lane,signal});need(c&&typeof c.query==='function'&&typeof c.dispose==='function'&&!signal.aborted);
   const q=async(text,values=[])=>{need(allowedRefundStatusSQL.includes(text)&&!signal.aborted);return c.query(text,values,{signal});};
   const one=r=>{need(r?.rows?.length===1&&exact(r.rows[0],['value']));return r.rows[0].value;};
   await q('BEGIN');for(const t of settings)await q(t);
   const ch=one(await q(CHALLENGE));need(exact(ch,[...pinKeys,'xid','pid',...(pin.mode==='test'?['test_profile_sha256']:[])])&&(pin.mode!=='test'||ch.test_profile_sha256===pin.testProfileSha256)&&pinKeys.every(k=>ch[k]===pin[k])&&/^[1-9][0-9]{0,19}$/.test(ch.xid||'')&&Number.isSafeInteger(ch.pid)&&ch.pid>0);
   const expiry=Math.floor(clock()/1000)+15;need(Number.isSafeInteger(expiry));
   const msg=[...(pin.mode==='test'?['GS-REFUND-TEST-STATUS-v1',pin.testProfileSha256]:['GS-REFUND-STATUS-v1']),pin.deploymentId,pin.project,pin.branch,pin.database,pin.sourceSha,pin.hostname,pin.backendBindingSha256,pin.releaseId??'-',pin.testOfferScopeId??'-',pin.mode,pin.accountId,pin.merchantId,pin.lane,pin.keyId,pin.transportReviewSha256,pin.roleReviewSha256,pin.allowlistSha256,ch.xid,ch.pid,scope.sessionSha256,scope.userId,scope.orderId,scope.refundId,scope.role,expiry].join('|');
   const mac=createHmac('sha256',proofKey).update(msg).digest('hex');
   const result=one(await q(AUTHORIZE,[scope.userId,scope.sessionSha256,scope.orderId,scope.refundId,scope.role,scope.mode,scope.accountId,expiry,mac]));
   need(exact(result,['authorized',...proofKeys,'status'])&&statusValid(result.status,scope)&&result.authorized===true&&proofKeys.every(k=>result[k]===scope[k])&&expiry>Math.floor(clock()/1000)&&!signal.aborted);
   await q('COMMIT');need(!signal.aborted&&expiry>Math.floor(clock()/1000));return Object.freeze({...result,status:Object.freeze({...result.status})});
  }catch{return null;}finally{try{await c?.dispose();}catch{}}
 };
}
/** Future tokenless host adapter, read-only. No provider network, no worker,
 * no receipt/history expansion. Server chooses lane role, not browser.
 * Live activation remains separately reviewed; default disabled. */
export function createRefundStatusHandler({enabled=false,pin,currentSession,readStatus,role='OWNER',allowedOrigin,limitRequest}={}){
 const output=(status,value)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Cookie, Origin','X-Content-Type-Options':'nosniff'}});
 const denied=()=>output(403,{error:'refund_status_unavailable'});
 if(enabled!==true)return async()=>output(503,{error:'refund_status_disabled'});
 need(typeof currentSession==='function'&&typeof readStatus==='function'&&typeof limitRequest==='function'&&['OWNER','FINANCE_STATUS'].includes(role)&&typeof allowedOrigin==='string'&&new URL(allowedOrigin).origin===allowedOrigin&&new URL(allowedOrigin).hostname===pin.hostname&&(pin.mode==='test'||allowedOrigin.startsWith('https://')));
 const principal=async req=>{
  const p=await currentSession(req);
  need(p&&UUID.test(p.userId||'')&&typeof p.sessionId==='string'&&p.sessionId.length>=8&&p.sessionId.length<=256);
  return {userId:p.userId,sessionSha256:createHash('sha256').update(p.sessionId).digest('hex')};
 };
 return async req=>{
  try{
   if(!(req instanceof Request)||req.method!=='POST'||new URL(req.url).origin!==allowedOrigin||req.headers.get('origin')!==allowedOrigin||req.headers.has('authorization')||req.headers.get('sec-fetch-site')&&req.headers.get('sec-fetch-site')!=='same-origin'||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return denied();
   const contentLength=req.headers.get('content-length');if(contentLength!==null&&(!/^\d+$/.test(contentLength)||Number(contentLength)>512))return denied();
   if(!req.body)return denied();
   const reader=req.body.getReader();let size=0;const chunks=[];
   try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>512){await reader.cancel();return denied();}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
   const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));need(exact(body,['orderId','refundId'])&&UUID.test(body.orderId||'')&&UUID.test(body.refundId||''));
   need(await limitRequest(req)===true);
   const p=await principal(req),scope={...p,provider:'RAZORPAY',mode:pin.mode,accountId:pin.accountId,role,orderId:body.orderId,refundId:body.refundId};
   const result=await readStatus({...scope,signal:req.signal});
   need(result&&result.authorized===true&&proofKeys.every(k=>result[k]===scope[k])&&statusValid(result.status,scope)&&!req.signal.aborted);
   const fresh=await principal(req);need(fresh.userId===p.userId&&fresh.sessionSha256===p.sessionSha256&&!req.signal.aborted);
   return output(200,result.status);
  }catch{return denied();}
 };
}
