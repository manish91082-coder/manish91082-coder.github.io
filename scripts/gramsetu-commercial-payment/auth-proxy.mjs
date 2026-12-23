/** Narrow managed Auth relay, NOT an unrestricted reverse proxy. Off by default. */
import {authBaseUrl,publicOrigin,upstreamCookieName,sessionCookie,LOCAL_SESSION_COOKIE,boundedJson} from './neon-auth.mjs';
const cookieRe=/^[A-Za-z0-9._~%+=\/-]{16,4096}$/;
const response=(status,body,setCookie)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...(setCookie?{'Set-Cookie':setCookie}:{})}});
const localCookie=value=>LOCAL_SESSION_COOKIE+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict';
const clearCookie=LOCAL_SESSION_COOKIE+'=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0';
function extractCookie(res,upstream){
 const rows=res.headers.getSetCookie?.();if(!Array.isArray(rows))return null;
 const exact=rows.map(x=>x.split(';')[0]).filter(x=>x.startsWith(upstream+'='));
 if(exact.length!==1)return null;const v=exact[0].slice(upstream.length+1);
 return cookieRe.test(v)?v:null;
}
function keys(v,k){return v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));}
const email=x=>typeof x==='string'&&x.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x);
const password=x=>typeof x==='string'&&x.length>=1&&x.length<=128&&!/[\u0000\r\n]/.test(x);
const otp=x=>typeof x==='string'&&/^[0-9]{6,10}$/.test(x);
async function input(req){
 if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')||
  (req.headers.get('content-encoding')&&req.headers.get('content-encoding')!=='identity'))return null;
 const raw=req.headers.get('content-length');
 if(raw!==null&&(!/^\d+$/.test(raw)||Number(raw)>8192))return null;
 if(!req.body)return null;let n=0;const chunks=[],reader=req.body.getReader();
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>8192){await reader.cancel();return null;}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 if(!n||raw!==null&&Number(raw)!==n)return null;
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,n)));}catch(_){return null;}
}
export function createCommercialAuthProxy({enabled=false,baseUrl,allowedOrigin,cookieName,fetchImpl,auth,limitRequest,otpExistingOnlyVerified=false}={}){
 if(!enabled)return async()=>response(503,{error:'commercial_auth_proxy_disabled'});
 const base=authBaseUrl(baseUrl),origin=publicOrigin(allowedOrigin),upstream=upstreamCookieName(cookieName);
 if(typeof fetchImpl!=='function'||typeof auth?.currentSession!=='function'||typeof limitRequest!=='function')throw Error('commercial_auth_proxy_config_invalid');
 const prefix='/api/gramsetu/auth/';
 const routes=new Set(['signin','otp/send','otp/signin','session','logout']);
 async function limit(scope,subject='shared'){return (await limitRequest({scope,subject}))?.allowed===true;}
 async function send(path,body,request,{useExistingCookie=false}={}){
  const cookie=useExistingCookie?sessionCookie(request):null;
  const headers={Origin:origin,Accept:'application/json','Content-Type':'application/json'};
  if(cookie)headers.Cookie=upstream+'='+cookie;
  return fetchImpl(base+path,{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(7000),cache:'no-store'});
 }
 return async(req)=>{
  try{
   const u=new URL(req.url),route=u.pathname.startsWith(prefix)?u.pathname.slice(prefix.length):'';
   if(u.origin!==origin||u.search||!routes.has(route))return response(404,{error:'not_found'});
   if(req.method!=='POST')return response(405,{error:'method_not_allowed'});
   if(req.headers.get('origin')!==origin||req.headers.get('sec-fetch-site')==='cross-site')return response(403,{error:'origin_denied'});
   // No arbitrary upstream URLs, routes, methods, callback URL or forwarded
   // Authorization/Host/Cookie headers. Never proxy sign-up/admin/OAuth/reset.
   const b=await input(req);if(!b)return response(400,{error:'invalid_request'});
   if(route==='session'){
    if(!keys(b,[]))return response(400,{error:'invalid_request'});
    if(!await limit('auth_session_global'))return response(429,{error:'too_many_requests'});
    const s=await auth.currentSession(req);
    if(!s)return response(401,{error:'authentication_required'},clearCookie);
    // Only the signed short-lived token intended for API Authorization, never
    // the opaque session cookie, raw provider session body, account PII.
    return response(200,{userId:s.userId,accessToken:s.accessToken,expiresAtMs:s.expiresAtMs});
   }
   if(route==='logout'){
    if(!keys(b,[]))return response(400,{error:'invalid_request'});
    if(!await limit('auth_logout_global'))return response(429,{error:'too_many_requests'},clearCookie);
    if(!sessionCookie(req))return response(200,{signedOut:true},clearCookie);
    try{const r=await send('/sign-out',{},req,{useExistingCookie:true});
     if(!r.ok||(await boundedJson(r,8192))?.success!==true)return response(503,{error:'remote_logout_unconfirmed'},clearCookie);
     return response(200,{signedOut:true},clearCookie);
    }catch(_){return response(503,{error:'remote_logout_unconfirmed'},clearCookie);}
   }
   if(route==='signin'){
    if(!keys(b,['email','password'])||!email(b.email)||!password(b.password))return response(400,{error:'invalid_request'});
    if(!await limit('auth_signin_global')||!await limit('auth_signin_subject',b.email.trim().toLowerCase()))return response(429,{error:'too_many_requests'});
    const res=await send('/sign-in/email',{email:b.email,password:b.password,rememberMe:false},req);
    if(!res.ok)return response(res.status===429?429:res.status>=500?503:401,{error:res.status===429?'too_many_requests':'signin_failed'});
    const v=extractCookie(res,upstream);
    if(!v)return response(503,{error:'session_cookie_unconfirmed'},clearCookie);
    return response(200,{signedIn:true},localCookie(v));
   }
   // Upstream Email OTP plugin may automatically sign up unknown addresses.
   // Explicit separately reviewed branch disableSignUp/existing-only feature
   // proof required. No signup fallbacks, arbitrary OTP type or email change.
   if(!otpExistingOnlyVerified)return response(503,{error:'otp_existing_only_not_verified'});
   if(!keys(b,route==='otp/send'?['email']:['email','otp'])||!email(b.email)||(route==='otp/signin'&&!otp(b.otp)))return response(400,{error:'invalid_request'});
   if(!await limit('auth_otp_global')||!await limit('auth_otp_subject',b.email.trim().toLowerCase()))return response(429,{error:'too_many_requests'});
   if(route==='otp/send'){
    const res=await send('/email-otp/send-verification-otp',{email:b.email,type:'sign-in'},req);
    if(res.status===429)return response(429,{error:'too_many_requests'});
    // Identical reply for allowed/unknown account; no upstream details exposed.
    if(res.status>=500)return response(503,{error:'auth_upstream_unavailable'});
    return response(200,{requested:true});
   }
   const res=await send('/sign-in/email-otp',{email:b.email,otp:b.otp},req);
   if(!res.ok)return response(res.status===429?429:res.status>=500?503:401,{error:res.status===429?'too_many_requests':'signin_failed'});
   const v=extractCookie(res,upstream);
   if(!v)return response(503,{error:'session_cookie_unconfirmed'},clearCookie);
   return response(200,{signedIn:true},localCookie(v));
  }catch(_){return response(503,{error:'auth_upstream_unavailable'});}
 };
}
