/** Default-closed signed TEST-only media metadata. No provider or write methods. */
import {createHash,createHmac} from 'node:crypto';
const lane='gs_test_legacy_image_metadata',SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const challenge='SELECT gramsetu_legacy_image_runtime.challenge() AS value',list='SELECT gramsetu_legacy_image_runtime.list_metadata($1::uuid,$2::text,$3::bigint,$4::text) AS value';
const settings=['SET LOCAL statement_timeout = 1500','SET LOCAL lock_timeout = 750','SET LOCAL idle_in_transaction_session_timeout = 4000'];
export const allowedLegacyImageMetadataSQL=Object.freeze(['BEGIN','COMMIT',...settings,challenge,list]);
const hash=x=>createHash('sha256').update(x).digest('hex');
export const legacyImageMetadataAclSha256=hash(JSON.stringify(['gramsetu_legacy_image_runtime.challenge()','gramsetu_legacy_image_runtime.list_metadata(uuid,text,bigint,text)']));
const exact=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const need=x=>{if(!x)throw Error('legacyImageMetadata_read_denied')};
const canon=x=>Array.isArray(x)?x.map(canon):x&&Object.getPrototypeOf(x)===Object.prototype?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
export const legacyImageMetadataPinDigest=x=>hash(JSON.stringify(canon(x)));
const pinKeys=['testProfileSha256','lane','keyId','transportReviewSha256','roleReviewSha256','allowlistSha256','origin'];
const scopeKeys=['userId','sessionSha256'];
const sliceSha='4eb16c970d0ed19672f95872b5cff0144737eeb8a8e3b26aef617c33ea6cad11';
function resultOK(v){return exact(v,['testOnly','readOnly','scope','rows','counts','displayImagesAllowed'])&&v.testOnly===true&&v.readOnly===true&&v.scope==='UJJAIN_RESEARCH_METADATA_ONLY'&&v.displayImagesAllowed===false&&Array.isArray(v.rows)&&v.rows.length===15&&hash(JSON.stringify(canon(v.rows)))===sliceSha&&exact(v.counts,['total','aiExamples','stagingExactReferences','manifestPending','unknown'])&&v.counts.total===15&&v.counts.aiExamples===11&&v.counts.stagingExactReferences===1&&v.counts.manifestPending===3&&v.counts.unknown===0;}
export function createLegacyImageMetadataReader({enabled=false,pin,reviewPin,proofKey,connect,clock=Date.now}={}){
 if(enabled!==true)return async()=>null;
 need(exact(pin,pinKeys)&&SHA.test(reviewPin||'')&&legacyImageMetadataPinDigest(pin)===reviewPin&&pin.lane===lane&&pin.allowlistSha256===legacyImageMetadataAclSha256&&[pin.testProfileSha256,pin.transportReviewSha256,pin.roleReviewSha256].every(x=>SHA.test(x||''))&&/^[A-Za-z0-9_-]{8,64}$/.test(pin.keyId||'')&&new URL(pin.origin).origin===pin.origin&&pin.origin.startsWith('https://')&&Buffer.isBuffer(proofKey)&&proofKey.length===32&&typeof connect==='function');
 pin=Object.freeze({...pin});proofKey=Buffer.from(proofKey);
 return async input=>{
  let c;
  try{
   const {signal,...scope}=input||{};need(signal instanceof AbortSignal&&!signal.aborted&&exact(scope,scopeKeys)&&UUID.test(scope.userId||'')&&SHA.test(scope.sessionSha256||''));
   c=await connect({lane,signal});need(c&&typeof c.query==='function'&&typeof c.dispose==='function');
   const q=async(sql,args=[])=>{need(!signal.aborted&&allowedLegacyImageMetadataSQL.includes(sql));return c.query(sql,args,{signal})};
   const one=r=>{need(r?.rows?.length===1&&exact(r.rows[0],['value']));return r.rows[0].value};
   await q('BEGIN');for(const x of settings)await q(x);
   const ch=one(await q(challenge));need(exact(ch,['test_profile_sha256','lane','key_id','transport_review_sha256','role_review_sha256','allowlist_sha256','xid','pid'])&&ch.test_profile_sha256===pin.testProfileSha256&&ch.lane===lane&&ch.key_id===pin.keyId&&ch.transport_review_sha256===pin.transportReviewSha256&&ch.role_review_sha256===pin.roleReviewSha256&&ch.allowlist_sha256===pin.allowlistSha256&&/^[1-9][0-9]{0,19}$/.test(ch.xid||'')&&Number.isSafeInteger(ch.pid)&&ch.pid>0);
   const expiry=Math.floor(clock()/1000)+15;
   const msg=['GS-TEST-LEGACY-IMAGE-METADATA-v1',pin.testProfileSha256,lane,pin.keyId,pin.transportReviewSha256,pin.roleReviewSha256,pin.allowlistSha256,ch.xid,ch.pid,scope.sessionSha256,scope.userId,expiry].join('|'),mac=createHmac('sha256',proofKey).update(msg).digest('hex');
   const result=one(await q(list,[scope.userId,scope.sessionSha256,expiry,mac]));
   need(exact(result,['authorized',...scopeKeys,'result'])&&result.authorized===true&&scopeKeys.every(k=>result[k]===scope[k])&&resultOK(result.result)&&expiry>Math.floor(clock()/1000));
   await q('COMMIT');need(!signal.aborted&&expiry>Math.floor(clock()/1000));return result;
  }catch{return null;}finally{try{await c?.dispose();}catch{}}
 };
}
export function createLegacyImageMetadataHandler({enabled=false,pin,currentSession,readLegacyImageMetadata,limitRequest,clock=Date.now}={}){
 const output=(status,v)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Cookie, Origin','X-Content-Type-Options':'nosniff'}});
 const no=()=>output(403,{error:'legacy_image_metadata_unavailable'});
 if(enabled!==true)return async()=>output(503,{error:'legacy_image_metadata_disabled'});
 need(typeof currentSession==='function'&&typeof readLegacyImageMetadata==='function'&&typeof limitRequest==='function'&&new URL(pin.origin).origin===pin.origin&&pin.origin.startsWith('https://'));
 const principal=async req=>{const p=await currentSession(req);need(p&&p.userId===req.headers.get('x-gramsetu-expected-actor')&&UUID.test(p.userId||'')&&typeof p.sessionId==='string'&&p.sessionId.length>=8&&p.sessionId.length<=200&&Number.isSafeInteger(p.expiresAtMs)&&p.expiresAtMs>clock());return {userId:p.userId,sessionSha256:hash(p.sessionId)}};
 return async req=>{
  try{
   if(!(req instanceof Request)||req.method!=='POST'||new URL(req.url).origin!==pin.origin||new URL(req.url).pathname!=='/api/gramsetu/legacy-images/list'||new URL(req.url).search||req.headers.get('origin')!==pin.origin||req.headers.has('authorization')||req.headers.get('sec-fetch-site')&&req.headers.get('sec-fetch-site')!=='same-origin'||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')||!UUID.test(req.headers.get('x-gramsetu-expected-actor')||''))return no();
   const n=req.headers.get('content-length');if(n!==null&&(!/^\d+$/.test(n)||Number(n)>128))return no();
   if(!req.body)return no();const reader=req.body.getReader();let size=0;const chunks=[];
   try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>128){await reader.cancel();return no();}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
   need(n===null||Number(n)===size);const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
   need(exact(body,[])&&await limitRequest(req)===true);const scope=await principal(req),p=scope;
   const result=await readLegacyImageMetadata({...scope,signal:req.signal});need(result?.authorized===true&&scopeKeys.every(k=>scope[k]===result[k])&&resultOK(result.result)&&!req.signal.aborted);
   const fresh=await principal(req);need(fresh.userId===p.userId&&fresh.sessionSha256===p.sessionSha256&&!req.signal.aborted);return output(200,result.result);
  }catch{return no();}
 };
}
