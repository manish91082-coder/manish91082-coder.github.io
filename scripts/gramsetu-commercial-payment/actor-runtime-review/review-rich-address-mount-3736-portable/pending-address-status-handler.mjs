// Separate default-closed owner metadata readback only; no write/route mounting.
import {createHash} from 'node:crypto';
const SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const match=(r,v)=>typeof v==='string'&&r.test(v),exact=(v,k)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x)),need=x=>{if(!x)throw Error('PENDING_STATUS_DENIED')};
const offsetOK=x=>Number.isInteger(x)&&x>=0&&x<=1000&&x%20===0;
const recordOK=r=>exact(r,['draftId','requestId','revision','status'])&&match(UUID,r.draftId)&&match(UUID,r.requestId)&&Number.isInteger(r.revision)&&r.revision>=1&&r.revision<=100&&['PENDING_INDEPENDENT_REVIEW','REVOKED_PENDING_DRAFT'].includes(r.status);
export function validatePendingStatus(body,v){
 need(v?.testOnly===true&&v.homeBookingEnabled===false&&v.operation===body.operation);
 if(body.operation==='LOOKUP'){
  need(exact(body,['operation','draftId','requestId'])&&match(UUID,body.draftId)&&match(UUID,body.requestId)&&exact(v,['operation','outcome','record','current','testOnly','homeBookingEnabled']));
  if(v.outcome==='UNKNOWN_NOT_PROVEN')need(v.record===null&&v.current===null);
  else need(v.outcome==='COMMITTED'&&recordOK(v.record)&&recordOK(v.current)&&v.record.draftId===body.draftId&&v.record.requestId===body.requestId&&v.current.draftId===body.draftId&&v.current.revision>=v.record.revision&&(v.current.revision!==v.record.revision||v.current.requestId===v.record.requestId&&v.current.status===v.record.status));
 }else{
  need(body.operation==='LIST'&&exact(body,['operation','offset'])&&offsetOK(body.offset)&&exact(v,['operation','rows','nextOffset','testOnly','homeBookingEnabled'])&&Array.isArray(v.rows)&&v.rows.length<=20&&v.rows.every(recordOK)&&new Set(v.rows.map(r=>r.draftId)).size===v.rows.length&&(v.nextOffset===null||v.nextOffset===body.offset+20&&offsetOK(v.nextOffset)&&v.rows.length===20));
 }
 return v;
}
const output=(status,value)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Cookie, Origin','X-Content-Type-Options':'nosniff'}});
export function createPendingAddressStatusHandler({enabled=false,origin,profileId,profileSha256,routeReviewSha256,expectedRouteReviewSha256,currentSession,readScope,readStatus,limitRequest,clock=Date.now}={}){
 if(enabled!==true)return async()=>output(503,{error:'pending_status_disabled'});
 need(typeof origin==='string'&&origin.startsWith('https://')&&new URL(origin).origin===origin&&match(UUID,profileId)&&match(SHA,profileSha256)&&match(SHA,routeReviewSha256)&&routeReviewSha256===expectedRouteReviewSha256&&typeof currentSession==='function'&&typeof readScope==='function'&&typeof readStatus==='function'&&typeof limitRequest==='function');
 return async req=>{
  try{
   const u=new URL(req.url);need(req instanceof Request&&req.method==='POST'&&u.origin===origin&&u.pathname==='/api/gramsetu/test-pending-address/status'&&!u.search&&req.headers.get('origin')===origin&&!req.headers.has('authorization')&&(!req.headers.has('sec-fetch-site')||req.headers.get('sec-fetch-site')==='same-origin')&&/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')&&match(UUID,req.headers.get('x-gramsetu-expected-actor'))&&!req.signal.aborted);
   const actor=req.headers.get('x-gramsetu-expected-actor'),size=req.headers.get('content-length');need(size===null||/^\d+$/.test(size)&&Number(size)<=256);need(req.body&&await limitRequest(req)===true);
   const reader=req.body.getReader(),parts=[];let n=0;try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;need(n<=256);parts.push(Buffer.from(value));}}finally{reader.releaseLock();}
   need(size===null||Number(size)===n);const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts)));
   need(body?.operation==='LOOKUP'?exact(body,['operation','draftId','requestId'])&&match(UUID,body.draftId)&&match(UUID,body.requestId):body?.operation==='LIST'&&exact(body,['operation','offset'])&&offsetOK(body.offset));
   const current=async()=>{
    const p=await currentSession(req);need(p?.userId===actor&&typeof p.sessionId==='string'&&p.sessionId.length>=8&&p.sessionId.length<=200&&Number.isSafeInteger(p.expiresAtMs)&&p.expiresAtMs>clock()&&!req.signal.aborted);
    const sessionSha256=createHash('sha256').update(p.sessionId).digest('hex'),s=await readScope({actor,sessionSha256,signal:req.signal});
    need(exact(s,['actor','sessionSha256','profileId','profileSha256','expiresAt','buyerCurrent','synthetic'])&&s.actor===actor&&s.sessionSha256===sessionSha256&&s.profileId===profileId&&s.profileSha256===profileSha256&&s.buyerCurrent===true&&s.synthetic===true&&Number.isSafeInteger(s.expiresAt)&&s.expiresAt>clock()&&!req.signal.aborted);
    const f=await currentSession(req);need(f?.userId===actor&&f.sessionId===p.sessionId&&f.expiresAtMs>clock());return {...s,expiresAt:Math.min(s.expiresAt,p.expiresAtMs,f.expiresAtMs)};
   };
   const s=await current(),r=await readStatus({...s,...body,signal:req.signal});need(exact(r,['authorized','userId','sessionSha256','result'])&&r.authorized===true&&r.userId===actor&&r.sessionSha256===s.sessionSha256);const result=validatePendingStatus(body,r.result),fresh=await current();need(fresh.sessionSha256===s.sessionSha256&&!req.signal.aborted);return output(200,result);
  }catch{return output(403,{error:'pending_status_unavailable'});}
 };
}
