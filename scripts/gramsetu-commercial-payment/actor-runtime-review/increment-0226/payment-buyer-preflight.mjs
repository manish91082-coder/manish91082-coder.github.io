/** Detached review-only callback for runtime's same_origin_server principal.
 * Only dedicated 0213 typed challenge/authorize. No provider or financial port.
 * connect is an independently reviewed TLS-pinned, least-privilege native lane;
 * no host binder activates this callback itself.
 */
import {createHash,createHmac} from 'node:crypto';
const lane='gs_payment_buyer_preflight';
const SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,COMMIT=/^[a-f0-9]{40}$/;
const CHALLENGE='SELECT gramsetu_payment_buyer_runtime.challenge() AS value',AUTHORIZE='SELECT gramsetu_payment_buyer_runtime.authorize($1::uuid,$2::text,$3::uuid,$4::text,$5::text,$6::text,$7::bigint,$8::text) AS value';
export const allowedPaymentPreflightSQL=Object.freeze(['BEGIN','COMMIT','SET LOCAL statement_timeout = 1500','SET LOCAL lock_timeout = 750','SET LOCAL idle_in_transaction_session_timeout = 4000',CHALLENGE,AUTHORIZE]);
export const paymentPreflightAclSha256=createHash('sha256').update(JSON.stringify(['gramsetu_payment_buyer_runtime.authorize(uuid,text,uuid,text,text,text,bigint,text)','gramsetu_payment_buyer_runtime.challenge()'])).digest('hex');
const exact=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const need=x=>{if(!x)throw Error('payment_preflight_denied');};
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&Object.getPrototypeOf(x)===Object.prototype?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
export const paymentPreflightPinDigest=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
const pinKeys=['project','branch','database','deploymentId','sourceSha','hostname','backendBindingSha256','releaseId','testOfferScopeId','mode','accountId','merchantId','keyId','lane','transportReviewSha256','roleReviewSha256','allowlistSha256'];
const proofKeys=['provider','mode','accountId','userId','sessionSha256','orderId','operation'];
const settings=allowedPaymentPreflightSQL.slice(2,5);
function pinValid(p,reviewPin){
 need(exact(p,p?.mode==='test'?[...pinKeys,'testProfileSha256']:pinKeys)&& (p.mode!=='test'||SHA.test(p.testProfileSha256||''))&&SHA.test(reviewPin||'')&&paymentPreflightPinDigest(p)===reviewPin&&p.lane===lane&&p.allowlistSha256===paymentPreflightAclSha256
 &&[p.backendBindingSha256,p.transportReviewSha256,p.roleReviewSha256].every(x=>SHA.test(x||''))&&COMMIT.test(p.sourceSha||'')&&UUID.test(p.merchantId||'')
 &&/^[a-z0-9-]{5,100}$/.test(p.project||'')&&/^br-[a-z0-9-]{6,100}$/.test(p.branch||'')&&/^[a-zA-Z0-9_-]{3,63}$/.test(p.database||'')
 &&/^(?:dpl_[A-Za-z0-9]+|cfw_[a-f0-9-]{36})$/.test(p.deploymentId||'')&&/^[a-z0-9](?:[a-z0-9.-]{0,250}[a-z0-9])?$/.test(p.hostname||'')&&p.hostname.includes('.')&&!p.hostname.includes('..')
 &&/^acc_[A-Za-z0-9]{1,100}$/.test(p.accountId||'')&&/^[A-Za-z0-9_-]{8,64}$/.test(p.keyId||''));
 need(p.mode==='test'?/^gramsetu_stock_test_[a-f0-9]{12}$/.test(p.database)&&p.releaseId===null&&UUID.test(p.testOfferScopeId||''):p.mode==='live'&&!/test|synthetic|qa|sandbox|disposable/i.test(p.database)&&UUID.test(p.releaseId||'')&&p.testOfferScopeId===null);
}
export function createPaymentBuyerPreflightAuthorize({enabled=false,pin,reviewPin,proofKey,connect,clock=Date.now}={}){
 if(enabled!==true)return async()=>null;
 pinValid(pin,reviewPin);pin=Object.freeze({...pin});
 need(Buffer.isBuffer(proofKey)&&proofKey.length===32&&typeof connect==='function');proofKey=Buffer.from(proofKey);
 return async input=>{
  let c;
  try{
   const {signal,...scope}=input||{};need(signal instanceof AbortSignal&&!signal.aborted&&exact(scope,proofKeys)&&scope.provider==='RAZORPAY'&&scope.mode===pin.mode&&scope.accountId===pin.accountId
   &&UUID.test(scope.userId||'')&&UUID.test(scope.orderId||'')&&SHA.test(scope.sessionSha256||'')&&['START','VERIFY','STATUS'].includes(scope.operation));
   c=await connect({lane,signal});need(c&&typeof c.query==='function'&&typeof c.dispose==='function'&&!signal.aborted);
   const q=async(text,values=[])=>{need(allowedPaymentPreflightSQL.includes(text)&&!signal.aborted);return c.query(text,values,{signal});};
   const one=r=>{need(r?.rows?.length===1&&exact(r.rows[0],['value']));return r.rows[0].value;};
   await q('BEGIN');for(const t of settings)await q(t);
   const ch=one(await q(CHALLENGE));need(exact(ch,[...pinKeys,'xid','pid',...(pin.mode==='test'?['test_profile_sha256']:[])])&&(pin.mode!=='test'||ch.test_profile_sha256===pin.testProfileSha256)&&pinKeys.every(k=>ch[k]===pin[k])&&/^[1-9][0-9]{0,19}$/.test(ch.xid||'')&&Number.isSafeInteger(ch.pid)&&ch.pid>0);
   const expiry=Math.floor(clock()/1000)+15;need(Number.isSafeInteger(expiry));
   const msg=[...(pin.mode==='test'?['GS-PAYMENT-TEST-BUYER-v1',pin.testProfileSha256]:['GS-PAYMENT-BUYER-v1']),pin.deploymentId,pin.project,pin.branch,pin.database,pin.sourceSha,pin.hostname,pin.backendBindingSha256,pin.releaseId??'-',pin.testOfferScopeId??'-',pin.mode,pin.accountId,pin.merchantId,pin.lane,pin.keyId,pin.transportReviewSha256,pin.roleReviewSha256,pin.allowlistSha256,ch.xid,ch.pid,scope.sessionSha256,scope.userId,scope.orderId,scope.operation,expiry].join('|');
   const mac=createHmac('sha256',proofKey).update(msg).digest('hex');
   const result=one(await q(AUTHORIZE,[scope.userId,scope.sessionSha256,scope.orderId,scope.operation,scope.mode,scope.accountId,expiry,mac]));
   need(exact(result,['authorized',...proofKeys])&&result.authorized===true&&proofKeys.every(k=>result[k]===scope[k])&&expiry>Math.floor(clock()/1000)&&!signal.aborted);
   await q('COMMIT');need(!signal.aborted&&expiry>Math.floor(clock()/1000));return Object.freeze({...result});
  }catch{return null;}finally{try{await c?.dispose();}catch{}}
 };
}
