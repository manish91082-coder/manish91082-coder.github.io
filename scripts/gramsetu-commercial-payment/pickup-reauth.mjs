/** Server-only recent password reauth; no bearer alone and no proof creation. */
import {createHmac} from 'node:crypto';
import {authBaseUrl,publicOrigin,upstreamCookieName,sessionCookie,LOCAL_SESSION_COOKIE,boundedJson} from './neon-auth.mjs';
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
const mail=s=>typeof s==='string'&&s.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const pass=s=>typeof s==='string'&&s.length>0&&s.length<=128&&!/[\u0000\r\n]/.test(s);
const response=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
function cookieFrom(res,name){const rows=res.headers.getSetCookie?.();if(!Array.isArray(rows))return null;const values=rows.map(x=>x.split(';')[0]).filter(x=>x.startsWith(name+'='));if(values.length!==1)return null;const v=values[0].slice(name.length+1);return /^[A-Za-z0-9._~%+=\/-]{16,4096}$/.test(v)?v:null;}
async function input(req){if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')||req.headers.has('content-encoding')&&req.headers.get('content-encoding')!=='identity')return null;const n=req.headers.get('content-length');if(n!==null&&(!/^\d+$/.test(n)||Number(n)>4096)||!req.body)return null;const reader=req.body.getReader(),chunks=[];let total=0;try{for(;;){const r=await reader.read();if(r.done)break;total+=r.value.byteLength;if(total>4096){await reader.cancel();return null;}chunks.push(Buffer.from(r.value));}}finally{reader.releaseLock();}if(!total||n!==null&&total!==Number(n))return null;try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,total)));}catch{return null;}}
export function createPickupReauthHandler({enabled=false,baseUrl,allowedOrigin,cookieName,auth,limitRequest,fetchImpl,runCommitted,evidenceSecret,clock=Date.now}={}){
 if(enabled!==true)return async()=>response(503,{error:'pickup_reauth_disabled'});
 const base=authBaseUrl(baseUrl),origin=publicOrigin(allowedOrigin),upstream=upstreamCookieName(cookieName);
 if(typeof auth?.currentSession!=='function'||typeof limitRequest!=='function'||typeof fetchImpl!=='function'||typeof runCommitted!=='function'||typeof evidenceSecret!=='string'||Buffer.byteLength(evidenceSecret)<32)throw Error('pickup_reauth_config_invalid');
 const limit=async(scope,subject)=>(await limitRequest({scope,subject}))?.allowed===true;
 const send=(path,body,cookie)=>fetchImpl(base+path,{method:'POST',headers:{Origin:origin,Accept:'application/json','Content-Type':'application/json',...(cookie?{Cookie:upstream+'='+cookie}:{})},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(7000),cache:'no-store'});
 return async req=>{
  let newCookie=null;
  try{
   const u=new URL(req.url);if(u.origin!==origin||u.pathname!=='/api/gramsetu/auth/pickup-reauth'||u.search)return response(404,{error:'not_found'});
   if(req.method!=='POST')return response(405,{error:'method_not_allowed'});
   if(req.headers.get('origin')!==origin||req.headers.get('sec-fetch-site')==='cross-site')return response(403,{error:'origin_denied'});
   if(!await limit('auth_session_global','shared'))return response(429,{error:'too_many_requests'});
   const old=await auth.currentSession(req);if(!old||!uuid(old.userId)||!old.sessionId||!sessionCookie(req))return response(401,{error:'authentication_required'});
   const b=await input(req);
   if(!b||Object.keys(b).length!==4||!uuid(b.orderId)||!uuid(b.requestId)||!mail(b.email)||!pass(b.password))return response(400,{error:'invalid_request'});
   if(!await limit('auth_signin_global','shared')||!await limit('auth_signin_subject',b.email.trim().toLowerCase()))return response(429,{error:'too_many_requests'});
   const started=clock();const signed=await send('/sign-in/email',{email:b.email.trim().toLowerCase(),password:b.password,rememberMe:false});
   if(!signed.ok)return response(401,{error:'reauth_failed'});
   newCookie=cookieFrom(signed,upstream);if(!newCookie||newCookie===sessionCookie(req))return response(401,{error:'reauth_failed'});
   const proof=await auth.currentSession(new Request(origin+'/api/gramsetu/auth/session',{method:'POST',headers:{Origin:origin,Cookie:LOCAL_SESSION_COOKIE+'='+newCookie}}));
   const checked=clock();
   // Verify fresh provider-created session, actual successful password sign-in,
   // and the same canonical user. JWT iat alone is not freshness.
   if(!proof||proof.userId!==old.userId||!proof.sessionId||proof.sessionId===old.sessionId||!Number.isFinite(proof.sessionCreatedAtMs)||proof.sessionCreatedAtMs<started-10000||proof.sessionCreatedAtMs>checked+5000||checked-started>60000||proof.expiresAtMs<=checked)return response(401,{error:'reauth_failed'});
   const evidence=createHmac('sha256',evidenceSecret).update(JSON.stringify([old.userId,proof.sessionId,b.orderId,b.requestId,checked])).digest('hex');
   // Revoke the separate ephemeral reauth session only; old session cookie is
   // not sent to this action. Do not mint authorization if revocation ambiguous.
   const out=await send('/sign-out',{},newCookie);if(!out.ok||(await boundedJson(out,8192))?.success!==true)return response(503,{error:'reauth_unconfirmed'});
   newCookie=null;
   const result=await runCommitted('SELECT gramsetu_pickup_reauth_runtime.authorize_pickup_proof_reissue($1::uuid,$2::uuid,$3::uuid,$4::text,$5::timestamptz) AS value',[old.userId,b.orderId,b.requestId,evidence,new Date(checked).toISOString()]);
   const v=result?.rows?.[0]?.value;
   if(!v||v.orderId!==b.orderId||v.requestId!==b.requestId||!['AUTHORIZED','REPLAY'].includes(v.status))return response(503,{error:'reauth_unconfirmed'});
   return response(200,{approved:true,orderId:b.orderId,requestId:b.requestId});
  }catch{return response(503,{error:'reauth_unconfirmed'});}
  finally{if(newCookie){try{await send('/sign-out',{},newCookie);}catch{/* never expose temporary cookie, no auth grant */}}}
 };
}
