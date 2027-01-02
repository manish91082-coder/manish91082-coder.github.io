/** Review-only default-closed 0222 native refund discovery. No raw canonical IDs,
 * provider references, payment worker or refund initiation. */
import {createHash,createHmac} from 'node:crypto';
const lane='gs_refund_status_discovery',SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const challenge='SELECT gramsetu_refund_discovery_runtime.challenge() AS value';
const list='SELECT gramsetu_refund_discovery_runtime.list_status($1::uuid,$2::text,$3::text,$4::integer,$5::bigint,$6::text) AS value';
const read='SELECT gramsetu_refund_discovery_runtime.read_status($1::uuid,$2::text,$3::text,$4::integer,$5::text,$6::bigint,$7::text) AS value';
const settings=['SET LOCAL statement_timeout = 1500','SET LOCAL lock_timeout = 750','SET LOCAL idle_in_transaction_session_timeout = 4000'];
export const allowedRefundDiscoverySQL=Object.freeze(['BEGIN','COMMIT',...settings,challenge,list,read]);
export const refundDiscoveryAclSha256=createHash('sha256').update(JSON.stringify(['gramsetu_refund_discovery_runtime.challenge()','gramsetu_refund_discovery_runtime.list_status(uuid,text,text,integer,bigint,text)','gramsetu_refund_discovery_runtime.read_status(uuid,text,text,integer,text,bigint,text)'])).digest('hex');
const exact=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const need=x=>{if(!x)throw Error('refund_discovery_denied')};
const hash=x=>createHash('sha256').update(x).digest('hex');
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&Object.getPrototypeOf(x)===Object.prototype?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
export const refundDiscoveryPinDigest=x=>hash(JSON.stringify(canonical(x)));
const pinKeys=['project','branch','database','deploymentId','sourceSha','hostname','backendBindingSha256','releaseId','testOfferScopeId','mode','accountId','merchantId','keyId','lane','transportReviewSha256','roleReviewSha256','allowlistSha256'];
const scopeKeys=['userId','sessionSha256','role','action','offset'];
const roleOK=x=>['OWNER','FINANCE_STATUS'].includes(x);
const offsetOK=x=>Number.isInteger(x)&&x>=0&&x<=1000&&x%20===0;
function pinValid(p,d){
 need(exact(p,p?.mode==='test'?[...pinKeys,'testProfileSha256']:pinKeys)&& (p.mode!=='test'||SHA.test(p.testProfileSha256||''))&&SHA.test(d||'')&&refundDiscoveryPinDigest(p)===d&&p.lane===lane&&p.allowlistSha256===refundDiscoveryAclSha256
 &&[p.backendBindingSha256,p.transportReviewSha256,p.roleReviewSha256].every(x=>SHA.test(x||''))&&/^[a-f0-9]{40}$/.test(p.sourceSha||'')&&UUID.test(p.merchantId||'')
 &&/^[a-z0-9-]{5,100}$/.test(p.project||'')&&/^br-[a-z0-9-]{6,100}$/.test(p.branch||'')&&/^[a-zA-Z0-9_-]{3,63}$/.test(p.database||'')
 &&/^(?:dpl_[A-Za-z0-9]+|cfw_[a-f0-9-]{36})$/.test(p.deploymentId||'')&&/^[a-z0-9](?:[a-z0-9.-]{0,250}[a-z0-9])?$/.test(p.hostname||'')&&p.hostname.includes('.')&&!p.hostname.includes('..')
 &&/^acc_[A-Za-z0-9]{1,100}$/.test(p.accountId||'')&&/^[A-Za-z0-9_-]{8,64}$/.test(p.keyId||''));
 need(p.mode==='test'?/^gramsetu_stock_test_[a-f0-9]{12}$/.test(p.database)&&p.releaseId===null&&UUID.test(p.testOfferScopeId||''):p.mode==='live'&&!/test|synthetic|qa|sandbox|disposable/i.test(p.database)&&UUID.test(p.releaseId||'')&&p.testOfferScopeId===null);
}
function rowOK(v){
 return exact(v,['handle','orderLabel','state','amountMinor','recordedRefundMinor','currency','kind','canonicalRecorded'])&&SHA.test(v.handle||'')&&/^GS-REF-[A-F0-9]{12}$/.test(v.orderLabel||'')&&['APPROVED','WORKING','REVIEW','BOUND','REFUNDED'].includes(v.state)&&Number.isSafeInteger(v.amountMinor)&&v.amountMinor>0&&v.currency==='INR'&&['RETURN','CANCELLATION'].includes(v.kind)&&v.recordedRefundMinor===(v.state==='REFUNDED'?v.amountMinor:0)&&v.canonicalRecorded===(v.state==='REFUNDED');
}
function resultOK(v,scope){
 if(scope.action==='READ')return rowOK(v)&&v.handle===scope.handle;
 return exact(v,['rows','nextOffset'])&&Array.isArray(v.rows)&&v.rows.length<=20&&v.rows.every(rowOK)&&new Set(v.rows.map(x=>x.handle)).size===v.rows.length&&(v.nextOffset===null||v.nextOffset===scope.offset+20&&offsetOK(v.nextOffset));
}
export function createRefundDiscoveryReader({enabled=false,pin,reviewPin,proofKey,connect,clock=Date.now}={}){
 if(enabled!==true)return async()=>null;
 pinValid(pin,reviewPin);pin=Object.freeze({...pin});need(Buffer.isBuffer(proofKey)&&proofKey.length===32&&typeof connect==='function');proofKey=Buffer.from(proofKey);
 return async input=>{
  let c;
  try{
   const {signal,...scope}=input||{},isRead=scope.action==='READ';
   need(signal instanceof AbortSignal&&!signal.aborted&&exact(scope,isRead?[...scopeKeys,'handle']:scopeKeys)&&['LIST','READ'].includes(scope.action)&&UUID.test(scope.userId||'')&&SHA.test(scope.sessionSha256||'')&&roleOK(scope.role)&&offsetOK(scope.offset)&&(!isRead||SHA.test(scope.handle||'')));
   c=await connect({lane,signal});need(c&&typeof c.query==='function'&&typeof c.dispose==='function');
   const q=async(sql,args=[])=>{need(!signal.aborted&&allowedRefundDiscoverySQL.includes(sql));return c.query(sql,args,{signal})};
   const one=r=>{need(r?.rows?.length===1&&exact(r.rows[0],['value']));return r.rows[0].value};
   await q('BEGIN');for(const x of settings)await q(x);
   const ch=one(await q(challenge));need(exact(ch,[...pinKeys,'xid','pid',...(pin.mode==='test'?['test_profile_sha256']:[])])&&(pin.mode!=='test'||ch.test_profile_sha256===pin.testProfileSha256)&&pinKeys.every(k=>ch[k]===pin[k])&&/^[1-9][0-9]{0,19}$/.test(ch.xid||'')&&Number.isSafeInteger(ch.pid)&&ch.pid>0);
   const expiry=Math.floor(clock()/1000)+15;
   const msg=[...(pin.mode==='test'?['GS-REFUND-TEST-DISCOVERY-v1',pin.testProfileSha256]:['GS-REFUND-DISCOVERY-v1']),pin.deploymentId,pin.project,pin.branch,pin.database,pin.sourceSha,pin.hostname,pin.backendBindingSha256,pin.releaseId??'-',pin.testOfferScopeId??'-',pin.mode,pin.accountId,pin.merchantId,pin.lane,pin.keyId,pin.transportReviewSha256,pin.roleReviewSha256,pin.allowlistSha256,ch.xid,ch.pid,scope.sessionSha256,scope.userId,scope.role,scope.action,scope.offset,scope.handle??'-',expiry].join('|');
   const mac=createHmac('sha256',proofKey).update(msg).digest('hex');
   const args=[scope.userId,scope.sessionSha256,scope.role,scope.offset,...(isRead?[scope.handle]:[]),expiry,mac];
   const result=one(await q(isRead?read:list,args));
   need(exact(result,['authorized',...scopeKeys,'result'])&&result.authorized===true&&scopeKeys.every(k=>result[k]===scope[k])&&resultOK(result.result,scope)&&expiry>Math.floor(clock()/1000));
   await q('COMMIT');need(!signal.aborted&&expiry>Math.floor(clock()/1000));return result;
  }catch{return null;}finally{try{await c?.dispose();}catch{}}
 };
}
/** Same-origin HttpOnly-cookie actor binding. Host chooses role/action route. */
export function createRefundDiscoveryHandler({enabled=false,pin,currentSession,readDiscovery,role='OWNER',allowedOrigin,limitRequest,clock=Date.now,action='LIST'}={}){
 const output=(status,value)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Cookie, Origin','X-Content-Type-Options':'nosniff'}});
 const denied=()=>output(403,{error:'refund_discovery_unavailable'});
 if(enabled!==true)return async()=>output(503,{error:'refund_discovery_disabled'});
 need(typeof currentSession==='function'&&typeof readDiscovery==='function'&&typeof limitRequest==='function'&&roleOK(role)&&['LIST','READ'].includes(action)&&new URL(allowedOrigin).origin===allowedOrigin&&new URL(allowedOrigin).hostname===pin.hostname&&(pin.mode==='test'||allowedOrigin.startsWith('https://')));
 const principal=async req=>{
  const p=await currentSession(req);
  need(p&&p.userId===req.headers.get('x-gramsetu-expected-actor')&&UUID.test(p.userId||'')&&typeof p.sessionId==='string'&&p.sessionId.length>=8&&p.sessionId.length<=200&&Number.isSafeInteger(p.expiresAtMs)&&p.expiresAtMs>clock());
  return {userId:p.userId,sessionSha256:hash(p.sessionId)};
 };
 return async req=>{
  try{
   if(!(req instanceof Request)||req.method!=='POST'||new URL(req.url).origin!==allowedOrigin||req.headers.get('origin')!==allowedOrigin||req.headers.has('authorization')||req.headers.get('sec-fetch-site')&&req.headers.get('sec-fetch-site')!=='same-origin'||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')||!UUID.test(req.headers.get('x-gramsetu-expected-actor')||''))return denied();
   const n=req.headers.get('content-length');if(n!==null&&(!/^\d+$/.test(n)||Number(n)>512))return denied();
   if(!req.body)return denied();const r=req.body.getReader();let size=0;const chunks=[];
   try{for(;;){const {value,done}=await r.read();if(done)break;size+=value.byteLength;if(size>512){await r.cancel();return denied();}chunks.push(Buffer.from(value));}}finally{r.releaseLock();}
   need(n===null||Number(n)===size);const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
   need(exact(body,action==='LIST'?['offset']:['offset','handle'])&&offsetOK(body.offset)&&(action==='LIST'||SHA.test(body.handle||'')));
   need(await limitRequest(req)===true);const p=await principal(req),scope={...p,role,action,offset:body.offset,...(action==='READ'?{handle:body.handle}:{})};
   const result=await readDiscovery({...scope,signal:req.signal});
   need(result?.authorized===true&&scopeKeys.every(k=>result[k]===scope[k])&&resultOK(result.result,scope)&&!req.signal.aborted);
   const fresh=await principal(req);need(fresh.userId===p.userId&&fresh.sessionSha256===p.sessionSha256&&!req.signal.aborted);
   return output(200,result.result);
  }catch{return denied();}
 };
}
