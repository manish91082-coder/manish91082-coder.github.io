/** Exact same-origin public collection read. Detached, disabled by default.
 * Must be mounted only inside reviewed outer host guard; separately verified
 * currentReview and committed global limiter and dedicated DB role required.
 */
import {createHash,createHmac,createCipheriv,createDecipheriv,randomBytes,timingSafeEqual} from 'node:crypto';
import {COLLECTION_PAGE_PATH,validateCollectionPageArgs,validateCanonicalCollectionPageResult,validateCollectionPageResult,emptyCollectionPage} from './collection-page-contract.mjs';
export const COLLECTION_SQL='SELECT gramsetu_public_collection_runtime.collection_page($1::uuid,$2::text,$3::text,$4::text,$5::text,$6::text,$7::text,$8::text,$9::integer) AS value';
const SHA=/^[a-f0-9]{64}$/,COMMIT=/^[a-f0-9]{40}$/,PIN=/^[1-9][0-9]{5}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const COLLECTIONS=new Set(['ALL','VILLAGE_ORIGIN','MP_LOCAL_FOOD','MP_ART_HANDLOOM','VILLAGE_COW_BASED']);
const fields=['origin','mode','sourceSha','database','branch','project','reviewSha','role','bindingId','scopeSha','scopes','expiresAtMs'];
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
const exact=(v,ks)=>plain(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const digest=v=>createHash('sha256').update(JSON.stringify(Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])))).digest('hex');
const http=(status,value)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; frame-ancestors 'none'"}});
const deny=(status,code)=>http(status,{code});
const within=(p,ms)=>{let t;return Promise.race([Promise.resolve(p),new Promise((_,reject)=>{t=setTimeout(()=>reject(Error('TIMEOUT')),ms);})]).finally(()=>clearTimeout(t));};
function validPin(p,hash,clock){
 if(!exact(p,fields)||!SHA.test(hash||'')||digest(p)!==hash||!['test','live'].includes(p.mode)||!COMMIT.test(p.sourceSha||'')||!SHA.test(p.reviewSha||'')||p.role!=='gs_public_collection_rpc'||!/^br-[a-z0-9-]{6,100}$/.test(p.branch)||!UUID.test(p.bindingId||'')||!SHA.test(p.scopeSha||''))return false;
 const u=new URL(p.origin);
 if(u.protocol!=='https:'||u.origin!==p.origin||u.username||u.password||!/^[-a-zA-Z0-9_]{1,63}$/.test(p.database)||!/^[a-z0-9-]{5,100}$/.test(p.project)||!Array.isArray(p.scopes)||!p.scopes.length||p.scopes.length>100||!p.scopes.every(x=>exact(x,['pin','collection'])&&typeof x.pin==='string'&&PIN.test(x.pin)&&typeof x.collection==='string'&&COLLECTIONS.has(x.collection))||!Number.isSafeInteger(p.expiresAtMs)||p.expiresAtMs<=clock())return false;
 const scopes=p.scopes.map(x=>x.pin+':'+x.collection).sort();
 if(new Set(scopes).size!==scopes.length||createHash('sha256').update(scopes.join('|')).digest('hex')!==p.scopeSha)return false;
 return (p.mode==='test')===/^gramsetu_stock_test_[0-9a-f]{12}$/.test(p.database);
}
async function boundedJson(req){
 const len=req.headers.get('content-length'),cap=2048;
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')||req.headers.has('content-encoding')&&req.headers.get('content-encoding')!=='identity'||len!==null&&(!/^\d+$/.test(len)||Number(len)<1||Number(len)>cap)||!req.body)throw Error('BODY');
 const r=req.body.getReader(),chunks=[];let count=0;
 try{await within((async()=>{while(true){const {done,value}=await r.read();if(done)break;if(!(value instanceof Uint8Array)||(count+=value.byteLength)>cap)throw Error('BODY');chunks.push(Buffer.from(value));}})(),1500);}
 catch(e){void r.cancel().catch(()=>{});throw e;}
 finally{try{r.releaseLock();}catch{}}
 if(count===0||len!==null&&Number(len)!==count)throw Error('BODY');
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,count)));
}
// Internal 0221 cursor is never exposed. Encrypt to hide position and
// authenticate envelope with independent HMAC (domain-separated keys).
const cursorCtx=(pin,pinSha,a)=>Buffer.from(JSON.stringify(['GS_GUEST_CURSOR_V1',pin.origin,pin.bindingId,pinSha,a.p_pin,a.p_collection,a.p_mode,a.p_search,a.p_origin,a.p_limit]),'utf8');
const derive=(secret,label)=>createHmac('sha256',secret).update(label).digest();
const base64=s=>{const b=Buffer.from(s,'base64url');if(b.toString('base64url')!==s)throw Error('CURSOR');return b;};
function sealCursor(raw,ctx,secret,expiry){
 if(!SHA.test(raw)||!Number.isSafeInteger(expiry))throw Error('CURSOR');
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',derive(secret,'gs-guest-cursor-encryption-v1'),iv);
 cipher.setAAD(ctx);const payload=Buffer.from(JSON.stringify([raw,expiry]),'utf8');
 const data=Buffer.concat([iv,cipher.update(payload),cipher.final(),cipher.getAuthTag()]);
 const encoded=data.toString('base64url'),mac=createHmac('sha256',derive(secret,'gs-guest-cursor-hmac-v1')).update(ctx).update('.'+encoded).digest('base64url');
 return 'v1.'+encoded+'.'+mac;
}
function openCursor(token,ctx,secret,clock,validUntil){
 const parts=token.split('.');if(parts.length!==3||parts[0]!=='v1')throw Error('CURSOR');
 const mac=base64(parts[2]),expected=createHmac('sha256',derive(secret,'gs-guest-cursor-hmac-v1')).update(ctx).update('.'+parts[1]).digest();
 if(mac.length!==expected.length||!timingSafeEqual(mac,expected))throw Error('CURSOR');
 const data=base64(parts[1]);if(data.byteLength<30||data.byteLength>140)throw Error('CURSOR');
 const decipher=createDecipheriv('aes-256-gcm',derive(secret,'gs-guest-cursor-encryption-v1'),data.subarray(0,12));decipher.setAAD(ctx);decipher.setAuthTag(data.subarray(-16));
 const value=JSON.parse(Buffer.concat([decipher.update(data.subarray(12,-16)),decipher.final()]).toString('utf8'));
 if(!Array.isArray(value)||value.length!==2||!SHA.test(value[0]||'')||!Number.isSafeInteger(value[1])||value[1]<=clock()||value[1]>validUntil)throw Error('CURSOR');
 return value[0];
}
export const publicCollectionBindingDigest=digest;
export function createPublicCollectionGuestRoute({enabled=false,pin,pinSha,roleVerified=false,verifyCurrentReview,limitGlobal,runCommitted,cursorSecret,clock=Date.now}={}){
 let available=false;try{available=enabled===true&&roleVerified===true&&Buffer.isBuffer(cursorSecret)&&cursorSecret.length===32&&validPin(pin,pinSha,clock)&&[verifyCurrentReview,limitGlobal,runCommitted].every(x=>typeof x==='function');}catch{}
 if(!available)return async()=>deny(503,'COLLECTION_BINDING_CLOSED');
 cursorSecret=Buffer.from(cursorSecret);
 pin=Object.freeze({...pin,scopes:Object.freeze(pin.scopes.map(x=>Object.freeze({...x})))});
 return async request=>{
  try{
   const u=new URL(request.url);
   if(u.origin!==pin.origin||u.pathname!==COLLECTION_PAGE_PATH||u.search||u.hash||request.method!=='POST'||request.headers.get('origin')!==pin.origin||request.headers.get('sec-fetch-site')==='cross-site'||request.headers.has('authorization')||request.headers.has('x-gramsetu-expected-actor'))return deny(403,'DENIED');
   let args;try{args=validateCollectionPageArgs(await boundedJson(request),pin.mode);}catch{return deny(400,'INVALID_ARGUMENTS');}
   // Cheap local expiry/scope syntax before any backend operation. Every valid
   // request consumes a committed limiter admission before the review lookup.
   if(!validPin(pin,pinSha,clock))return deny(503,'COLLECTION_REVIEW_UNAVAILABLE');
   if(await within(limitGlobal('public_collection_guest_global'),2000)!==true)return deny(429,'RATE_DENIED');
   const current=await within(verifyCurrentReview(),3000);
   if(!validPin(pin,pinSha,clock)||!exact(current,['current','bindingSha','validUntilMs'])||current.current!==true||current.bindingSha!==pinSha||!Number.isSafeInteger(current.validUntilMs)||current.validUntilMs<=clock()||current.validUntilMs>pin.expiresAtMs)return deny(503,'COLLECTION_REVIEW_UNAVAILABLE');
   if(!pin.scopes.some(x=>x.pin===args.p_pin&&x.collection===args.p_collection)){if(args.p_cursor!==null)return deny(400,'INVALID_ARGUMENTS');return http(200,{value:emptyCollectionPage()});}
   const ctx=cursorCtx(pin,pinSha,args);let internal=null;try{if(args.p_cursor!==null)internal=openCursor(args.p_cursor,ctx,cursorSecret,clock,current.validUntilMs);}catch{return deny(400,'INVALID_ARGUMENTS');}
   const cancellation=new AbortController();
   let result;
   try{result=await within(runCommitted(COLLECTION_SQL,[pin.bindingId,pinSha,args.p_pin,args.p_collection,args.p_mode,args.p_search,args.p_origin,internal,args.p_limit],{signal:cancellation.signal}),3000);}
   finally{cancellation.abort();}
   if(!Array.isArray(result?.rows)||result.rows.length!==1||!Object.hasOwn(result.rows[0],'value'))return deny(503,'COLLECTION_UNAVAILABLE');
   const value=validateCanonicalCollectionPageResult(result.rows[0].value,{...args,p_cursor:internal});
   if(current.validUntilMs<=clock()||pin.expiresAtMs<=clock())return deny(503,'COLLECTION_REVIEW_UNAVAILABLE');
   const external={...value,next_cursor:value.next_cursor===null?null:sealCursor(value.next_cursor,ctx,cursorSecret,Math.min(clock()+300000,current.validUntilMs,pin.expiresAtMs))};
   return http(200,{value:validateCollectionPageResult(external,args)});
  }catch(e){return deny(e?.code==='22023'?400:503,e?.code==='22023'?'INVALID_ARGUMENTS':'COLLECTION_UNAVAILABLE');}
 };
}
