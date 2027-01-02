// Detached TEST-only HTTP facade. No registration or host/deployment wiring.
import {createHash} from 'node:crypto';
import {createPendingAddressService} from './pending-address.mjs';
const SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const need=x=>{if(!x)throw Error('GS_PENDING_ADDRESS_DENIED')};
const exact=(v,k)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const match=(r,v)=>typeof v==='string'&&r.test(v);
const hash=x=>createHash('sha256').update(x).digest('hex');
const output=(status,value)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Cookie, Origin','X-Content-Type-Options':'nosniff'}});
const denied=()=>output(403,{error:'pending_address_unavailable'});
export function createPendingAddressHandler({enabled=false,origin,profileId,profileSha256,routeReviewSha256,expectedRouteReviewSha256,currentSession,readScope,limitRequest,applyAtomic,cryptoConfig,clock=Date.now}={}){
 if(enabled!==true)return async()=>output(503,{error:'pending_address_disabled'});
 need(typeof origin==='string'&&origin.startsWith('https://')&&new URL(origin).origin===origin&&match(UUID,profileId)&&match(SHA,profileSha256)&&match(SHA,routeReviewSha256)&&routeReviewSha256===expectedRouteReviewSha256&&typeof currentSession==='function'&&typeof readScope==='function'&&typeof limitRequest==='function'&&typeof applyAtomic==='function'&&cryptoConfig);
 // Reject invalid crypto config at construction, even on admit-only call.
 const keyConfig=Object.freeze({...cryptoConfig,key:Buffer.from(cryptoConfig.key||[])});
 createPendingAddressService({...keyConfig,enabled:true,mode:'test',readActor:async()=>null,applyAtomic,clock});
 return async req=>{
  let attempted=false;
  try{
   const path=new URL(req.url);
   need(req instanceof Request&&req.method==='POST'&&path.origin===origin&&path.search===''&&['/api/gramsetu/test-pending-address/admit','/api/gramsetu/test-pending-address/act'].includes(path.pathname)&&req.headers.get('origin')===origin&&!req.headers.has('authorization')&&(!req.headers.has('sec-fetch-site')||req.headers.get('sec-fetch-site')==='same-origin')&&/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')&&match(UUID,req.headers.get('x-gramsetu-expected-actor'))&&!req.signal.aborted);
   const expectedActor=req.headers.get('x-gramsetu-expected-actor'),length=req.headers.get('content-length');need(length===null||/^\d+$/.test(length)&&Number(length)<=4096);need(req.body&&await limitRequest(req)===true);
   const reader=req.body.getReader(),chunks=[];let n=0;
   try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>4096){await reader.cancel();return denied();}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
   need(length===null||Number(length)===n);const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
   const current=async()=>{
    const p=await currentSession(req);need(p&&p.userId===expectedActor&&typeof p.sessionId==='string'&&p.sessionId.length>=8&&p.sessionId.length<=200&&Number.isSafeInteger(p.expiresAtMs)&&p.expiresAtMs>clock()&&!req.signal.aborted);
    const sessionSha256=hash(p.sessionId),s=await readScope({actor:p.userId,sessionSha256,signal:req.signal});
    need(exact(s,['actor','sessionSha256','profileId','profileSha256','expiresAt','buyerCurrent','synthetic'])&&s.actor===p.userId&&s.sessionSha256===sessionSha256&&s.profileId===profileId&&s.profileSha256===profileSha256&&s.buyerCurrent===true&&s.synthetic===true&&Number.isSafeInteger(s.expiresAt)&&s.expiresAt>clock());
    const fresh=await currentSession(req);need(fresh?.userId===p.userId&&fresh.sessionId===p.sessionId&&fresh.expiresAtMs>clock()&&!req.signal.aborted);
    return {...s,expiresAt:Math.min(s.expiresAt,p.expiresAtMs,fresh.expiresAtMs)};
   };
   if(path.pathname.endsWith('/admit')){need(exact(body,[]));await current();return output(200,{testOnly:true,addressDraftEnabled:true,homeBookingEnabled:false});}
   const service=createPendingAddressService({...keyConfig,enabled:true,mode:'test',readActor:current,applyAtomic:async(...args)=>{attempted=true;return applyAtomic(...args)},clock});
   const result=await service({expectedActor,input:body,signal:req.signal});
   return result?output(result.status==='OUTCOME_UNKNOWN'?409:200,result):denied();
  }catch{return attempted?output(409,{status:'OUTCOME_UNKNOWN',testOnly:true,homeBookingEnabled:false}):denied();}
 };
}
