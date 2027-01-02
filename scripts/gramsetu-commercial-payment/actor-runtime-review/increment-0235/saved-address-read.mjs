/** Default-closed signed TEST-only saved addresses. No provider or write methods. */
import {createHash,createHmac} from 'node:crypto';
const lane='gs_test_saved_address_read',SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const challenge='SELECT gramsetu_address_read_runtime.challenge() AS value',list='SELECT gramsetu_address_read_runtime.list_reviews($1::uuid,$2::text,$3::integer,$4::bigint,$5::text) AS value';
const settings=['SET LOCAL statement_timeout = 1500','SET LOCAL lock_timeout = 750','SET LOCAL idle_in_transaction_session_timeout = 4000'];
export const allowedSavedAddressSQL=Object.freeze(['BEGIN','COMMIT',...settings,challenge,list]);
const hash=x=>createHash('sha256').update(x).digest('hex');
export const savedAddressAclSha256=hash(JSON.stringify(['gramsetu_address_read_runtime.challenge()','gramsetu_address_read_runtime.list_reviews(uuid,text,integer,bigint,text)']));
const exact=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const need=x=>{if(!x)throw Error('savedAddress_read_denied')};
const canon=x=>Array.isArray(x)?x.map(canon):x&&Object.getPrototypeOf(x)===Object.prototype?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
export const savedAddressPinDigest=x=>hash(JSON.stringify(canon(x)));
const pinKeys=['testProfileSha256','lane','keyId','transportReviewSha256','roleReviewSha256','allowlistSha256','origin'];
const scopeKeys=['userId','sessionSha256','offset'];
const offsetOK=n=>Number.isInteger(n)&&n>=0&&n<=1000&&n%20===0;
function resultOK(v,scope){return exact(v,['testOnly','rows','nextOffset','homeBookingEnabled'])&&v.testOnly===true&&v.homeBookingEnabled===false&&Array.isArray(v.rows)&&v.rows.length<=20&&v.rows.every(r=>exact(r,['label','district','pincode','confirmed','reviewCurrent'])&&/^GS-ADR-[A-F0-9]{12}$/.test(r.label||'')&&typeof r.district==='string'&&r.district.trim().length>=1&&r.district.length<=100&&/^[1-9][0-9]{5}$/.test(r.pincode||'')&&typeof r.confirmed==='boolean'&&typeof r.reviewCurrent==='boolean')&&new Set(v.rows.map(x=>x.label)).size===v.rows.length&&(v.nextOffset===null||v.nextOffset===scope.offset+20&&offsetOK(v.nextOffset)&&v.rows.length===20);}
export function createSavedAddressReader({enabled=false,pin,reviewPin,proofKey,connect,clock=Date.now}={}){
 if(enabled!==true)return async()=>null;
 need(exact(pin,pinKeys)&&SHA.test(reviewPin||'')&&savedAddressPinDigest(pin)===reviewPin&&pin.lane===lane&&pin.allowlistSha256===savedAddressAclSha256&&[pin.testProfileSha256,pin.transportReviewSha256,pin.roleReviewSha256].every(x=>SHA.test(x||''))&&/^[A-Za-z0-9_-]{8,64}$/.test(pin.keyId||'')&&new URL(pin.origin).origin===pin.origin&&pin.origin.startsWith('https://')&&Buffer.isBuffer(proofKey)&&proofKey.length===32&&typeof connect==='function');
 pin=Object.freeze({...pin});proofKey=Buffer.from(proofKey);
 return async input=>{
  let c;
  try{
   const {signal,...scope}=input||{};need(signal instanceof AbortSignal&&!signal.aborted&&exact(scope,scopeKeys)&&UUID.test(scope.userId||'')&&SHA.test(scope.sessionSha256||'')&&offsetOK(scope.offset));
   c=await connect({lane,signal});need(c&&typeof c.query==='function'&&typeof c.dispose==='function');
   const q=async(sql,args=[])=>{need(!signal.aborted&&allowedSavedAddressSQL.includes(sql));return c.query(sql,args,{signal})};
   const one=r=>{need(r?.rows?.length===1&&exact(r.rows[0],['value']));return r.rows[0].value};
   await q('BEGIN');for(const x of settings)await q(x);
   const ch=one(await q(challenge));need(exact(ch,['test_profile_sha256','lane','key_id','transport_review_sha256','role_review_sha256','allowlist_sha256','xid','pid'])&&ch.test_profile_sha256===pin.testProfileSha256&&ch.lane===lane&&ch.key_id===pin.keyId&&ch.transport_review_sha256===pin.transportReviewSha256&&ch.role_review_sha256===pin.roleReviewSha256&&ch.allowlist_sha256===pin.allowlistSha256&&/^[1-9][0-9]{0,19}$/.test(ch.xid||'')&&Number.isSafeInteger(ch.pid)&&ch.pid>0);
   const expiry=Math.floor(clock()/1000)+15;
   const msg=['GS-TEST-SAVED-ADDRESS-v1',pin.testProfileSha256,lane,pin.keyId,pin.transportReviewSha256,pin.roleReviewSha256,pin.allowlistSha256,ch.xid,ch.pid,scope.sessionSha256,scope.userId,scope.offset,expiry].join('|'),mac=createHmac('sha256',proofKey).update(msg).digest('hex');
   const result=one(await q(list,[scope.userId,scope.sessionSha256,scope.offset,expiry,mac]));
   need(exact(result,['authorized',...scopeKeys,'result'])&&result.authorized===true&&scopeKeys.every(k=>result[k]===scope[k])&&resultOK(result.result,scope)&&expiry>Math.floor(clock()/1000));
   await q('COMMIT');need(!signal.aborted&&expiry>Math.floor(clock()/1000));return result;
  }catch{return null;}finally{try{await c?.dispose();}catch{}}
 };
}
export function createSavedAddressHandler({enabled=false,pin,currentSession,readSavedAddresses,limitRequest,clock=Date.now}={}){
 const output=(status,v)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Cookie, Origin','X-Content-Type-Options':'nosniff'}});
 const no=()=>output(403,{error:'saved_address_unavailable'});
 if(enabled!==true)return async()=>output(503,{error:'saved_address_disabled'});
 need(typeof currentSession==='function'&&typeof readSavedAddresses==='function'&&typeof limitRequest==='function'&&new URL(pin.origin).origin===pin.origin&&pin.origin.startsWith('https://'));
 const principal=async req=>{const p=await currentSession(req);need(p&&p.userId===req.headers.get('x-gramsetu-expected-actor')&&UUID.test(p.userId||'')&&typeof p.sessionId==='string'&&p.sessionId.length>=8&&p.sessionId.length<=200&&Number.isSafeInteger(p.expiresAtMs)&&p.expiresAtMs>clock());return {userId:p.userId,sessionSha256:hash(p.sessionId)}};
 return async req=>{
  try{
   if(!(req instanceof Request)||req.method!=='POST'||new URL(req.url).origin!==pin.origin||new URL(req.url).pathname!=='/api/gramsetu/saved-addresses/list'||new URL(req.url).search||req.headers.get('origin')!==pin.origin||req.headers.has('authorization')||req.headers.get('sec-fetch-site')&&req.headers.get('sec-fetch-site')!=='same-origin'||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')||!UUID.test(req.headers.get('x-gramsetu-expected-actor')||''))return no();
   const n=req.headers.get('content-length');if(n!==null&&(!/^\d+$/.test(n)||Number(n)>128))return no();
   if(!req.body)return no();const reader=req.body.getReader();let size=0;const chunks=[];
   try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>128){await reader.cancel();return no();}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
   need(n===null||Number(n)===size);const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
   need(exact(body,['offset'])&&offsetOK(body.offset)&&await limitRequest(req)===true);const p=await principal(req),scope={...p,offset:body.offset};
   const result=await readSavedAddresses({...scope,signal:req.signal});need(result?.authorized===true&&scopeKeys.every(k=>scope[k]===result[k])&&resultOK(result.result,scope)&&!req.signal.aborted);
   const fresh=await principal(req);need(fresh.userId===p.userId&&fresh.sessionSha256===p.sessionSha256&&!req.signal.aborted);return output(200,result.result);
  }catch{return no();}
 };
}
