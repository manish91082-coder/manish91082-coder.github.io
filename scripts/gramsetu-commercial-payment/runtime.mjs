/** Server-only payment boundary. Never ship this module or its private config to static hosting. */
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {PaymentContractError,createCommercialPaymentService} from './razorpay.mjs';
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const ref=(v,p)=>typeof v==='string'&&new RegExp('^'+p+'_[A-Za-z0-9]{1,100}$').test(v);
const sig=v=>typeof v==='string'&&/^[0-9a-fA-F]{64}$/.test(v);
const err=(code,status)=>{throw new PaymentContractError(code,status);};
const allowedErrors=new Set(['commercial_payments_disabled','invalid_request','origin_denied','authentication_required','not_found','method_not_allowed','payload_too_large','unsupported_content_type','payment_unavailable','payment_creation_review_required','payment_intent_not_open','webhook_signature_invalid','checkout_signature_invalid','commercial_activation_gate_closed','too_many_requests']);
const response=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const exact=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
async function readBytes(req,max){
 const encoding=req.headers.get('content-encoding');if(encoding&&encoding!=='identity')err('unsupported_content_type',415);
 const type=req.headers.get('content-type')||'';if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(type))err('unsupported_content_type',415);
 const n=req.headers.get('content-length');if(n!==null&&(!/^\d+$/.test(n)||Number(n)>max))err('payload_too_large',413);
 if(!req.body)err('invalid_request',400);
 const reader=req.body.getReader(),chunks=[];let len=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;len+=value.byteLength;if(len>max){await reader.cancel();err('payload_too_large',413);}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 if(!len||n!==null&&Number(n)!==len)err('invalid_request',400);
 return Buffer.concat(chunks,len);
}
function parse(bytes){try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch(_){err('invalid_request',400);}}
function validateOrigin(origin){const u=new URL(origin);return u.origin===origin&&(u.protocol==='https:'||u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname));}
const statusValues=new Set(['PENDING','AUTHORIZED','CAPTURED','PARTIALLY_REFUNDED','REFUNDED','FAILED','CANCELLED','REVIEW']);
export function createCommercialPaymentHandler({enabled=false,config={},store,fetchImpl,verifySession,currentSession,authorizeBuyer,principalMode='bearer',limitRequest,allowedOrigin,clock=Date.now}={}){
 if(!enabled||!['test','live'].includes(config.mode))return async()=>response(503,{error:'commercial_payments_disabled'});
 const cookieMode=principalMode==='same_origin_server';
 // A separate reviewed proof adapter (not a browser flag) must be injected.
 // Until its native typed order-scope authorization exists, this mode stays closed.
 if(!['bearer','same_origin_server'].includes(principalMode)||cookieMode&&(typeof currentSession!=='function'||typeof authorizeBuyer!=='function')||!cookieMode&&typeof verifySession!=='function'||typeof limitRequest!=='function'||typeof store?.buyerStatus!=='function'||!validateOrigin(allowedOrigin)||config.mode==='live'&&!allowedOrigin.startsWith('https://'))throw Error('private_runtime_configuration_invalid');
 const service=createCommercialPaymentService({config,store,fetchImpl});
 const ctx={provider:'RAZORPAY',mode:config.mode,accountId:config.accountId};
 async function limit(scope,subject){
  const result=await limitRequest({scope,subject});
  if(result?.allowed!==true)err('too_many_requests',429);
 }
 async function readPrincipal(req){
  if(req.headers.get('origin')!==allowedOrigin||new URL(req.url).origin!==allowedOrigin||req.headers.get('sec-fetch-site')==='cross-site')err('origin_denied',403);
  let p;
  try{
   if(cookieMode){
    // Outer transport auth must already be stripped by the reviewed host.
    // The browser sends only same-origin HttpOnly cookie and expected actor
    // for continuity; neither alone is authority. Never accept a bearer here.
    if(req.headers.has('authorization')||!UUID.test(req.headers.get('x-gramsetu-expected-actor')||''))err('authentication_required',401);
    p=await currentSession(req);
    if(p?.userId!==req.headers.get('x-gramsetu-expected-actor'))err('authentication_required',401);
   }else{
    const a=req.headers.get('authorization')||'';
    if(!/^Bearer [A-Za-z0-9._~-]{16,8192}$/.test(a))err('authentication_required',401);
    p=await verifySession({accessToken:a.slice(7),request:req,includeSessionId:true});
    if(p?.verified!==true||p.active!==true)err('authentication_required',401);
   }
  }catch(_){err('authentication_required',401);}
  if(!UUID.test(p?.userId||'')||typeof p.sessionId!=='string'||!p.sessionId||p.sessionId.length>200||!Number.isSafeInteger(p.expiresAtMs)||p.expiresAtMs<=clock())err('authentication_required',401);
  return Object.freeze({userId:p.userId,sessionId:p.sessionId,sessionSha256:createHash('sha256').update(p.sessionId).digest('hex'),expiresAtMs:p.expiresAtMs});
 }
 async function principal(req){
  if(req.headers.get('origin')!==allowedOrigin||new URL(req.url).origin!==allowedOrigin||req.headers.get('sec-fetch-site')==='cross-site')err('origin_denied',403);
  // Reject invalid headers before consuming the authenticated ingress limit.
  if(cookieMode?(req.headers.has('authorization')||!UUID.test(req.headers.get('x-gramsetu-expected-actor')||'')):!/^Bearer [A-Za-z0-9._~-]{16,8192}$/.test(req.headers.get('authorization')||''))err('authentication_required',401);
  await limit('buyer_auth','shared');
  const p=await readPrincipal(req);
  await limit('buyer_payment',p.userId);
  return p;
 }
 async function fresh(req,p){
  const q=await readPrincipal(req);
  if(q.userId!==p.userId||q.sessionId!==p.sessionId||q.expiresAtMs<=clock())err('authentication_required',401);
  return q;
 }
 async function scope(req,p,orderId,operation){
  await fresh(req,p);
  if(!cookieMode)return;
  // Read-only native authorization callback: exact actor-bound proof for
  // this operation and order, separate from payment worker/merchant authority.
  // A typed START proof must include safe replay of an already-open intent.
  const request=Object.freeze({...ctx,userId:p.userId,sessionSha256:p.sessionSha256,orderId,operation});
  let proof,timer;const control=new AbortController();
  try{
   proof=await Promise.race([authorizeBuyer({...request,signal:control.signal}),new Promise(resolve=>timer=setTimeout(()=>{control.abort();resolve(null);},3500))]);
  }catch(_){err('payment_unavailable',503);}finally{clearTimeout(timer);}
  const k=['authorized',...Object.keys(request)];
  if(!exact(proof,k)||proof.authorized!==true||Object.keys(request).some(x=>proof[x]!==request[x]))err('not_found',404);
  await fresh(req,p);
 }
 async function buyerStatus(p,orderId){
   const b=await store.buyerStatus({...ctx,userId:p.userId,orderId});
   if(!b||b.orderId!==orderId||b.buyerUserId!==p.userId)err('not_found',404);
   if(!statusValues.has(b.status)||b.currency!=='INR'||!Number.isSafeInteger(b.amountMinor)||b.amountMinor<100)err('payment_unavailable',503);
   return {orderId,status:b.status,amountMinor:b.amountMinor,currency:'INR'};
 }
 return async(req)=>{
  try{
   const url=new URL(req.url);const path=url.pathname;
   if(url.search||!['/api/gramsetu/payment/session','/api/gramsetu/payment/checkout','/api/gramsetu/payment/status','/api/gramsetu/payment/webhook'].includes(path))err('not_found',404);
   if(req.method!=='POST')err('method_not_allowed',405);
   if(url.origin!==allowedOrigin)err('origin_denied',403);
   if(path.endsWith('/webhook')){
    // Provider authenticates the exact raw bytes, never re-serialized JSON.
    const signature=req.headers.get('x-razorpay-signature'),providerEventId=req.headers.get('x-razorpay-event-id');
    if(!sig(signature)||!providerEventId||!/^[A-Za-z0-9_-]{1,128}$/.test(providerEventId))err('invalid_request',400);
    await limit('webhook_ingress','shared');
    const rawBody=await readBytes(req,524288);
    // Reject unsigned data before the adapter's database/provider gate.
    const matched=[config.webhookSecret,config.previousWebhookSecret].filter(k=>typeof k==='string').some(k=>timingSafeEqual(createHmac('sha256',k).update(rawBody).digest(),Buffer.from(signature,'hex')));
    if(!matched)err('webhook_signature_invalid',401);
    await limit('webhook_verified',ctx.accountId);
    await service.webhook({rawBody,signature,providerEventId});
    // Acknowledge durable evidence; not capture, payment, or settlement success.
    return response(200,{received:true});
   }
   const p=await principal(req);
   const body=parse(await readBytes(req,16384));
   const keys=path.endsWith('/checkout')?['orderId','providerPaymentId','providerOrderId','signature']:['orderId'];
   if(!exact(body,keys)||!UUID.test(body.orderId))err('invalid_request',400);
   const actor={userId:p.userId}; // no cookie/session/token material at provider or ledger
   if(path.endsWith('/session')){
    await scope(req,p,body.orderId,'START');
    const b=await service.start({principal:actor,orderId:body.orderId});
    // Never undo a durable claim/provider outcome if the initiating session
    // changes; withhold checkout information and let a fresh owner read/reconcile.
    await scope(req,p,body.orderId,'START');
    return response(200,{orderId:body.orderId,checkout:{keyId:b.keyId,providerOrderId:b.providerOrderId,amountMinor:b.amountMinor,currency:'INR',mode:b.mode}});
   }
   if(path.endsWith('/checkout')){
    if(!ref(body.providerPaymentId,'pay')||!ref(body.providerOrderId,'order')||!sig(body.signature))err('invalid_request',400);
    await scope(req,p,body.orderId,'VERIFY');
    // Provider evidence is financial truth, independent of session expiry after
    // the authorized call starts. Complete durable evidence; no blind retry.
    await service.checkout({principal:actor,...body});
   }
   // Read durable canonical status after capture evidence commit. Never infer paid
   // from the browser callback, provider redirect, webhook ACK or evidence result.
   await scope(req,p,body.orderId,'STATUS');
   const status=await buyerStatus(actor,body.orderId);
   await scope(req,p,body.orderId,'STATUS');
   return response(200,status);
  }catch(e){
   if(e instanceof PaymentContractError){
    if(e.status===403||e.status===404)return response(e.code==='origin_denied'?403:404,{error:e.code==='origin_denied'?'origin_denied':'not_found'});
    const status=[400,401,405,409,413,415,429,500,503].includes(e.status)?e.status:503;
    return response(status,{error:allowedErrors.has(e.code)?e.code:'payment_unavailable'});
   }
   return response(503,{error:'payment_unavailable'});
  }
 };
}
