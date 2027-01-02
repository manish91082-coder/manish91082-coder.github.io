/** Default-closed signed TEST-only statements. No provider or write methods. */
import {createHash,createHmac} from 'node:crypto';
const lane='gs_test_commercial_statement_read',SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const challenge='SELECT gramsetu_statement_runtime.challenge() AS value',list='SELECT gramsetu_statement_runtime.list_statements($1::uuid,$2::text,$3::text,$4::integer,$5::bigint,$6::text) AS value';
const settings=['SET LOCAL statement_timeout = 1500','SET LOCAL lock_timeout = 750','SET LOCAL idle_in_transaction_session_timeout = 4000'];
export const allowedStatementSQL=Object.freeze(['BEGIN','COMMIT',...settings,challenge,list]);
const hash=x=>createHash('sha256').update(x).digest('hex');
export const statementAclSha256=hash(JSON.stringify(['gramsetu_statement_runtime.challenge()','gramsetu_statement_runtime.list_statements(uuid,text,text,integer,bigint,text)']));
const exact=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const need=x=>{if(!x)throw Error('statement_read_denied')};
const canon=x=>Array.isArray(x)?x.map(canon):x&&Object.getPrototypeOf(x)===Object.prototype?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
export const statementPinDigest=x=>hash(JSON.stringify(canon(x)));
const pinKeys=['testProfileSha256','lane','keyId','transportReviewSha256','roleReviewSha256','allowlistSha256','origin'];
const scopeKeys=['userId','sessionSha256','role','offset'];
const kinds={SELLER:'SELLER_PAYABLE',FRANCHISE:'FRANCHISE_SELLER_PAYABLE',COUNTER:'COUNTER_PAYABLE',PRODUCER:'PRODUCER_NO_DIRECT_ALLOCATION',FINANCE:'FINANCE_ASSIGNED_ORDER'};
const roleOK=r=>Object.hasOwn(kinds,r),offsetOK=n=>Number.isInteger(n)&&n>=0&&n<=1000&&n%20===0,minor=n=>Number.isSafeInteger(n)&&n>=0;
const baseKeys=['label','kind','state','amountMinor','currency','reviewCurrent','paidBySystem'];
const financeKeys=['capturedMinor','refundedMinor','providerFeeMinor','providerFeeTaxMinor','sellerPayableMinor','counterPayableMinor','commissionPayableMinor','merchantServicePayableMinor','taxLiabilityMinor'];
function rowOK(r,role){
 if(!exact(r,role==='FINANCE'?[...baseKeys,...financeKeys]:baseKeys)||!/^GS-ST-[A-F0-9]{12}$/.test(r.label||'')||r.kind!==kinds[role]||r.currency!=='INR'||r.paidBySystem!==false||r.reviewCurrent!==(r.state==='REVIEWED_STATEMENT_MATCH'))return false;
 if(role==='PRODUCER')return r.state==='NO_DIRECT_PRODUCER_ALLOCATION'&&r.amountMinor===null;
 if(r.state==='AWAITING_ALLOCATION')return role!=='FINANCE'&&r.amountMinor===null;
 if(!['AWAITING_OPS_CONFIRMATION','REVIEWED_STATEMENT_MATCH','HISTORICAL_REVIEW_REQUIRED'].includes(r.state)||!minor(r.amountMinor))return false;
 if(role==='FINANCE')return financeKeys.every(k=>minor(r[k]))&&r.capturedMinor-r.refundedMinor-r.providerFeeMinor-r.providerFeeTaxMinor===r.amountMinor&&['sellerPayableMinor','counterPayableMinor','commissionPayableMinor','merchantServicePayableMinor','taxLiabilityMinor'].reduce((a,k)=>a+r[k],0)===r.amountMinor;
 return true;
}
function resultOK(v,scope){
 return exact(v,['testOnly','scope','rows','nextOffset','wholesale','wholesaleTruncated','payoutsEnabled'])&&v.testOnly===true&&v.scope==='PICKUP_AND_EXACT_WHOLESALE'&&v.payoutsEnabled===false&&Array.isArray(v.rows)&&v.rows.length<=20&&v.rows.every(r=>rowOK(r,scope.role))&&new Set(v.rows.map(x=>x.label)).size===v.rows.length
 &&(v.nextOffset===null||v.nextOffset===scope.offset+20&&offsetOK(v.nextOffset))&&Array.isArray(v.wholesale)&&v.wholesale.length<=20&&typeof v.wholesaleTruncated==='boolean'
 &&(scope.offset===0&&['SELLER','FRANCHISE'].includes(scope.role)?v.wholesale.every(w=>exact(w,['label','kind','state','amountMinor','currency','paidBySystem'])&&/^GS-WH-[A-F0-9]{12}$/.test(w.label||'')&&w.kind===(scope.role==='SELLER'?'SUPPLIER_PAID_EVIDENCE':'FRANCHISE_PURCHASE_EVIDENCE')&&['RECORDED_PAID_TITLE','HISTORICAL_EVIDENCE_REVOKED'].includes(w.state)&&minor(w.amountMinor)&&w.amountMinor>0&&w.currency==='INR'&&w.paidBySystem===false)&&new Set(v.wholesale.map(x=>x.label)).size===v.wholesale.length:v.wholesale.length===0&&v.wholesaleTruncated===false);
}
export function createStatementReader({enabled=false,pin,reviewPin,proofKey,connect,clock=Date.now}={}){
 if(enabled!==true)return async()=>null;
 need(exact(pin,pinKeys)&&SHA.test(reviewPin||'')&&statementPinDigest(pin)===reviewPin&&pin.lane===lane&&pin.allowlistSha256===statementAclSha256&&[pin.testProfileSha256,pin.transportReviewSha256,pin.roleReviewSha256].every(x=>SHA.test(x||''))&&/^[A-Za-z0-9_-]{8,64}$/.test(pin.keyId||'')&&new URL(pin.origin).origin===pin.origin&&pin.origin.startsWith('https://')&&Buffer.isBuffer(proofKey)&&proofKey.length===32&&typeof connect==='function');
 pin=Object.freeze({...pin});proofKey=Buffer.from(proofKey);
 return async input=>{
  let c;
  try{
   const {signal,...scope}=input||{};need(signal instanceof AbortSignal&&!signal.aborted&&exact(scope,scopeKeys)&&UUID.test(scope.userId||'')&&SHA.test(scope.sessionSha256||'')&&roleOK(scope.role)&&offsetOK(scope.offset));
   c=await connect({lane,signal});need(c&&typeof c.query==='function'&&typeof c.dispose==='function');
   const q=async(sql,args=[])=>{need(!signal.aborted&&allowedStatementSQL.includes(sql));return c.query(sql,args,{signal})};
   const one=r=>{need(r?.rows?.length===1&&exact(r.rows[0],['value']));return r.rows[0].value};
   await q('BEGIN');for(const x of settings)await q(x);
   const ch=one(await q(challenge));need(exact(ch,['test_profile_sha256','lane','key_id','transport_review_sha256','role_review_sha256','allowlist_sha256','xid','pid'])&&ch.test_profile_sha256===pin.testProfileSha256&&ch.lane===lane&&ch.key_id===pin.keyId&&ch.transport_review_sha256===pin.transportReviewSha256&&ch.role_review_sha256===pin.roleReviewSha256&&ch.allowlist_sha256===pin.allowlistSha256&&/^[1-9][0-9]{0,19}$/.test(ch.xid||'')&&Number.isSafeInteger(ch.pid)&&ch.pid>0);
   const expiry=Math.floor(clock()/1000)+15;
   const msg=['GS-TEST-STATEMENT-v1',pin.testProfileSha256,lane,pin.keyId,pin.transportReviewSha256,pin.roleReviewSha256,pin.allowlistSha256,ch.xid,ch.pid,scope.sessionSha256,scope.userId,scope.role,scope.offset,expiry].join('|'),mac=createHmac('sha256',proofKey).update(msg).digest('hex');
   const result=one(await q(list,[scope.userId,scope.sessionSha256,scope.role,scope.offset,expiry,mac]));
   need(exact(result,['authorized',...scopeKeys,'result'])&&result.authorized===true&&scopeKeys.every(k=>result[k]===scope[k])&&resultOK(result.result,scope)&&expiry>Math.floor(clock()/1000));
   await q('COMMIT');need(!signal.aborted&&expiry>Math.floor(clock()/1000));return result;
  }catch{return null;}finally{try{await c?.dispose();}catch{}}
 };
}
export function createStatementHandler({enabled=false,pin,currentSession,readStatements,role,limitRequest,clock=Date.now}={}){
 const output=(status,v)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Cookie, Origin','X-Content-Type-Options':'nosniff'}});
 const no=()=>output(403,{error:'statement_unavailable'});
 if(enabled!==true)return async()=>output(503,{error:'statement_disabled'});
 need(roleOK(role)&&typeof currentSession==='function'&&typeof readStatements==='function'&&typeof limitRequest==='function'&&new URL(pin.origin).origin===pin.origin&&pin.origin.startsWith('https://'));
 const principal=async req=>{const p=await currentSession(req);need(p&&p.userId===req.headers.get('x-gramsetu-expected-actor')&&UUID.test(p.userId||'')&&typeof p.sessionId==='string'&&p.sessionId.length>=8&&p.sessionId.length<=200&&Number.isSafeInteger(p.expiresAtMs)&&p.expiresAtMs>clock());return {userId:p.userId,sessionSha256:hash(p.sessionId)}};
 return async req=>{
  try{
   if(!(req instanceof Request)||req.method!=='POST'||new URL(req.url).origin!==pin.origin||req.headers.get('origin')!==pin.origin||req.headers.has('authorization')||req.headers.get('sec-fetch-site')&&req.headers.get('sec-fetch-site')!=='same-origin'||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')||!UUID.test(req.headers.get('x-gramsetu-expected-actor')||''))return no();
   const n=req.headers.get('content-length');if(n!==null&&(!/^\d+$/.test(n)||Number(n)>128))return no();
   if(!req.body)return no();const reader=req.body.getReader();let size=0;const chunks=[];
   try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>128){await reader.cancel();return no();}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
   need(n===null||Number(n)===size);const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
   need(exact(body,['offset'])&&offsetOK(body.offset)&&await limitRequest(req)===true);const p=await principal(req),scope={...p,role,offset:body.offset};
   const result=await readStatements({...scope,signal:req.signal});need(result?.authorized===true&&scopeKeys.every(k=>scope[k]===result[k])&&resultOK(result.result,scope)&&!req.signal.aborted);
   const fresh=await principal(req);need(fresh.userId===p.userId&&fresh.sessionSha256===p.sessionSha256&&!req.signal.aborted);return output(200,result.result);
  }catch{return no();}
 };
}
