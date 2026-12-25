/** Commercial server auth. No browser import, no secret logging, no network at import. */
import {createPublicKey,verify as verifySignature} from 'node:crypto';
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x);
const isObject=x=>x&&typeof x==='object'&&!Array.isArray(x);
const b64=/^[A-Za-z0-9_-]+$/;
const cookieValue=/^[A-Za-z0-9._~%+=\/-]{16,4096}$/;
export const LOCAL_SESSION_COOKIE='__Host-gramsetu_commercial_session';
export function authBaseUrl(value){
 const u=new URL(value);
 // Managed Neon Auth exact branch URL only: no redirects, arbitrary hostname,
 // credentials in URL, alternate port, query/fragment or path from request.
 if(u.protocol!=='https:'||!/^ep-[a-z0-9-]+\.neonauth\.(?:c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech$/.test(u.hostname)||u.port||u.username||u.password||
  !/^\/[A-Za-z0-9_-]+\/auth$/.test(u.pathname)||u.search||u.hash||u.href!==value)throw Error('commercial_auth_branch_url_invalid');
 return u.href;
}
/** Exact reviewed claims formats: legacy database auth path with a pinned
 * opaque audience, or managed Neon host-only issuer AND audience. This does
 * not infer claim values from tokens or replace the database-bound JWKS URL. */
export function reviewedNeonJwtClaims(baseUrl,issuer,audience){
 try{
  const base=authBaseUrl(baseUrl),host=new URL(base).origin;
  if(issuer===host)return audience===host;
  if(issuer!==base||typeof audience!=='string'||!audience||audience.length>300)return false;
  // Legacy reviewed audiences remain pinned exact; URL-shaped audiences must
  // use this same endpoint, never another branch, URL path or wildcard.
  return audience===base||audience===host||/^[A-Za-z0-9_.:-]{1,300}$/.test(audience);
 }catch{return false;}
}
export function publicOrigin(value){
 const u=new URL(value);
 if(u.protocol!=='https:'||u.origin!==value||u.username||u.password)throw Error('commercial_auth_origin_invalid');
 return u.origin;
}
export function upstreamCookieName(value){
 if(typeof value!=='string'||!/^(__Secure-)?[A-Za-z0-9_.-]{3,100}\.session_token$/.test(value))throw Error('commercial_auth_cookie_name_invalid');
 return value;
}
export function sessionCookie(request){
 const raw=request?.headers?.get('cookie');if(typeof raw!=='string'||raw.length>8192)return null;
 const matches=raw.split(';').map(x=>x.trim()).filter(x=>x.startsWith(LOCAL_SESSION_COOKIE+'='));
 if(matches.length!==1)return null;
 const v=matches[0].slice(LOCAL_SESSION_COOKIE.length+1);
 return cookieValue.test(v)?v:null;
}
export async function boundedJson(response,maxBytes=65536){
 if(!response?.ok||!response.body)throw Error('commercial_auth_upstream_unconfirmed');
 const type=response.headers.get('content-type')||'';
 if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(type))throw Error('commercial_auth_upstream_content_type');
 const declared=response.headers.get('content-length');
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>maxBytes))throw Error('commercial_auth_upstream_size');
 let bytes=0;const chunks=[],reader=response.body.getReader();
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>maxBytes){await reader.cancel();throw Error('commercial_auth_upstream_size');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 if(bytes===0)throw Error('commercial_auth_upstream_empty');
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,bytes)));
}
function parsePart(s,max){
 if(typeof s!=='string'||s.length>max||!b64.test(s))throw Error('commercial_auth_token_invalid');
 const raw=Buffer.from(s,'base64url');
 if(raw.toString('base64url')!==s)throw Error('commercial_auth_token_invalid');
 const x=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
 if(!isObject(x))throw Error('commercial_auth_token_invalid');
 return x;
}
function time(x){return Number.isSafeInteger(x)&&x>0;}
export function createNeonJwtVerifier({baseUrl,issuer,audience,fetchImpl,clock=Date.now}={}){
 const base=authBaseUrl(baseUrl);
 // Pin issuer from reviewed branch auth config. Audience is not inferred from
 // a request or guessed from another branch's token. Explicit reviewed string.
 if(!reviewedNeonJwtClaims(base,issuer,audience)||typeof fetchImpl!=='function')throw Error('commercial_auth_jwt_config_invalid');
 let keys=new Map(),fetchedAt=-Infinity,inflight;
 async function refresh(){
  if(inflight)return inflight;
  inflight=(async()=>{
   const response=await fetchImpl(base+'/.well-known/jwks.json',{method:'GET',headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(5000),cache:'no-store'});
   const json=await boundedJson(response,32768);
   if(!Array.isArray(json?.keys)||json.keys.length<1||json.keys.length>16)throw Error('commercial_auth_jwks_invalid');
   const next=new Map();
   for(const j of json.keys){
    if(!isObject(j)||typeof j.kid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(j.kid)||next.has(j.kid)||j.kty!=='OKP'||j.crv!=='Ed25519'||j.d!==undefined||typeof j.x!=='string'||!b64.test(j.x)||Buffer.from(j.x,'base64url').length!==32||
      (j.alg!==undefined&&j.alg!=='EdDSA')||(j.use!==undefined&&j.use!=='sig')||(j.key_ops!==undefined&&(!Array.isArray(j.key_ops)||j.key_ops.length!==1||j.key_ops[0]!=='verify')))throw Error('commercial_auth_jwks_invalid');
    next.set(j.kid,createPublicKey({key:{kty:'OKP',crv:'Ed25519',x:j.x},format:'jwk'}));
   }
   keys=next;fetchedAt=clock();
  })();
  try{await inflight;}finally{inflight=null;}
 }
 return async(accessToken)=>{
  if(typeof accessToken!=='string'||accessToken.length<50||accessToken.length>8192)throw Error('commercial_auth_token_invalid');
  const parts=accessToken.split('.');if(parts.length!==3)throw Error('commercial_auth_token_invalid');
  const [header,payload,sig]=parts,h=parsePart(header,1024),p=parsePart(payload,6500);
  if(h.alg!=='EdDSA'||typeof h.kid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(h.kid)||(h.typ!==undefined&&h.typ!=='JWT')||
    ['jku','jwk','x5u','x5c','crit','b64'].some(k=>Object.hasOwn(h,k))||!b64.test(sig)||Buffer.from(sig,'base64url').length!==64||Buffer.from(sig,'base64url').toString('base64url')!==sig)
   throw Error('commercial_auth_token_invalid');
  const now=Math.floor(clock()/1000);
  if(p.iss!==issuer||!(p.aud===audience||Array.isArray(p.aud)&&p.aud.length===1&&p.aud[0]===audience)||p.role!=='authenticated'||!uuid(p.sub)||
   !time(p.iat)||!time(p.exp)||p.exp<=now||p.iat>now+5||p.exp<=p.iat||p.exp-p.iat>960||now-p.iat>960||
   (p.nbf!==undefined&&(!time(p.nbf)||p.nbf>now)))
   throw Error('commercial_auth_token_claims_invalid');
  if(clock()-fetchedAt>60000||(!keys.has(h.kid)&&clock()-fetchedAt>=10000))await refresh();
  const key=keys.get(h.kid);
  if(!key||!verifySignature(null,Buffer.from(header+'.'+payload),key,Buffer.from(sig,'base64url')))throw Error('commercial_auth_signature_invalid');
  return Object.freeze({userId:p.sub,expiresAtMs:p.exp*1000,issuedAtMs:p.iat*1000});
 };
}
/** Actual uncached session proof at the same verified managed Auth branch.
 * Only the server-controlled exact cookie is sent; never send session_data/cache
 * cookies or the browser bearer to any other endpoint. No recent-auth claim:
 * same-user active session is not proof that user just re-authenticated.
 */
export function createNeonCommercialAuth({baseUrl,issuer,audience,allowedOrigin,cookieName,fetchImpl,clock=Date.now}={}){
 const base=authBaseUrl(baseUrl),origin=publicOrigin(allowedOrigin),upstream=upstreamCookieName(cookieName);
 const verifyJwt=createNeonJwtVerifier({baseUrl:base,issuer,audience,fetchImpl,clock});
 async function currentSession(request){
  if(new URL(request.url).origin!==origin||request.headers.get('origin')!==origin)return null;
  const cookie=sessionCookie(request);if(!cookie)return null;
  const response=await fetchImpl(base+'/get-session?disableCookieCache=true',{method:'GET',headers:{Origin:origin,Accept:'application/json',Cookie:upstream+'='+cookie},redirect:'error',signal:AbortSignal.timeout(5000),cache:'no-store'});
  if(response.status===401||response.status===403)return null;
  const value=await boundedJson(response,65536);
  if(!isObject(value)||!isObject(value.user)||!isObject(value.session))return null;
  const u=value.user,s=value.session,expires=Date.parse(s.expiresAt);
  if(!uuid(u.id)||s.userId!==u.id||typeof s.id!=='string'||!s.id||s.id.length>200||!Number.isFinite(expires)||expires<=clock()||
    u.emailVerified!==true||u.banned===true||u.isAnonymous===true)return null;
  // Official Neon get-session response issues set-auth-jwt. Verify again;
  // never trust a JSON session.token field (may be opaque cookie credential).
  const jwt=response.headers.get('set-auth-jwt');
  if(!jwt)return null;
  const p=await verifyJwt(jwt);
  if(p.userId!==u.id)return null;
  return Object.freeze({userId:u.id,expiresAtMs:Math.min(expires,p.expiresAtMs),accessToken:jwt,sessionId:s.id,sessionCreatedAtMs:Number.isFinite(Date.parse(s.createdAt))?Date.parse(s.createdAt):null});
 }
 async function verifySession({accessToken,request,includeSessionId=false}={}){
  // Verify bearer before contacting session endpoint. Same user is required
  // across branch signature, live cookie-backed session and freshly issued JWT.
  try{
   const p=await verifyJwt(accessToken),s=await currentSession(request);
   if(!s||s.userId!==p.userId)return null;
   return Object.freeze({verified:true,active:true,userId:p.userId,expiresAtMs:Math.min(s.expiresAtMs,p.expiresAtMs),recentAuthVerified:false,...(includeSessionId===true?{sessionId:s.sessionId}:{})});
  }catch(_){return null;}
 }
 return Object.freeze({verifySession,currentSession});
}
