import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {readFile,lstat} from 'node:fs/promises';
import {CHECKOUT_PINS,CHECKOUT_GUEST_PINS} from './checkout-pins.mjs';
import {createPublicGuestReviewPolicy} from './public-guest-review-policy.mjs';
import {createCommercialHostHandler} from './scripts/gramsetu-commercial-payment/host-adapter.mjs';
import {createReviewedSyntheticRpcHandler} from './transport/reviewed-rpc-handler.mjs';
import {FIRST_GUEST,FIRST_PRIVATE,scopePlanHash,createCanonicalScope} from './transport/canonical-scope.mjs';
import {createNeonCommercialAuth} from './neon-auth.mjs';
import {createCommercialAuthProxy} from './canary-auth-proxy.mjs';
import {createRateRunner} from './rate-driver.mjs';
import {LIMITS,within} from './transport/bounds.mjs';
const PROJECT='soft-unit-80489373',BRANCH='br-spring-snow-bi727x8j',DB='gramsetu_stock_test_72fa50c13be8',HOST='ep-small-bar-bi9uc1ef.c-5.ap-southeast-1.aws.neon.tech',GEN='gs-ujjain-checkout-20261224-v1';
export const ORIGIN='https://br-spring-snow-bi727x8j-gsujjaincheckout.compute.c-5.ap-southeast-1.aws.neon.tech';
export const AUTH='https://ep-small-bar-bi9uc1ef.neonauth.c-5.ap-southeast-1.aws.neon.tech/'+DB+'/auth';
const SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const ACTOR_SHA='801efb29c5ff5da322bcbb1dae21cf9517a1fe20db71134cca1213e9bff75c99';
const hash=b=>createHash('sha256').update(b).digest(),hex=b=>hash(b).toString('hex');
const die=()=>{throw Error('checkout_closed');};
const closed=()=>new Response('Synthetic checkout unavailable',{status:503,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'}});
const challenge=()=>new Response('Protected synthetic checkout only',{status:401,headers:{'WWW-Authenticate':'Basic realm="GramSetu private checkout QA", charset="UTF-8"','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'}});
const json=(n,code)=>new Response(JSON.stringify({code}),{status:n,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const privatePaths=FIRST_PRIVATE.map(n=>'/api/gramsetu/rpc/private/'+n),guestPaths=FIRST_GUEST.map(n=>'/api/gramsetu/rpc/guest/'+n);
const authPaths=new Set(['session','signin','logout'].map(n=>'/api/gramsetu/auth/'+n));
function key(v){if(typeof v!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(v))die();const b=Buffer.from(v,'base64url');if(b.length!==32||b.toString('base64url')!==v)die();return b;}
function planActors(plan){const a=plan?.actors;const roles=['BUYER','OUTSIDER','SELLER','PRODUCER','FRANCHISE','VERIFIER','OPS','RECEIVER'];if(!a||Object.keys(a).length!==roles.length||roles.some(r=>!UUID.test(a[r]||''))||new Set(Object.values(a)).size!==8||hex(Object.values(a).sort().join('\n'))!==ACTOR_SHA)die();return new Set(Object.values(a));}
function termsConfig(c,plan,artifacts){
 if(!c||c.enabled!==true||c.rpcMode!=='same_origin_server'||c.authMode!=='same_origin'||c.mode!=='test'||c.enrollment!=='managed'||c.origin!==ORIGIN||c.authUrl!==ORIGIN+'/api/gramsetu/auth'||c.paymentEnabled!==false||Object.hasOwn(c,'dataApiUrl')||Object.hasOwn(c,'anonymousAuthUrl')||!Array.isArray(c.approvedArtifactHashes)||c.approvedArtifactHashes.length!==1||c.approvedArtifactHashes[0]!==plan.termsSha||artifacts.size!==1||!artifacts.has(plan.termsSha))die();
 const offer=c.offerArtifacts?.[plan.offerId];if(Object.keys(c.offerArtifacts||{}).length!==1||!offer||Object.keys(offer).sort().join(',')!=='revision,sha256'||offer.sha256!==plan.termsSha||!Number.isSafeInteger(plan.offerRevision)||plan.offerRevision<=0||offer.revision!==plan.offerRevision||Object.keys(c.enrollmentArtifacts||{}).length||Object.keys(c.supplyArtifacts||{}).length)die();
}
async function boundedAuthBody(req){const size=req.headers.get('content-length');if(size!==null&&(!/^\d+$/.test(size)||Number(size)>8192||Number(size)<1))die();if(!req.body||!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')||req.headers.get('content-encoding')&&req.headers.get('content-encoding')!=='identity')die();const reader=req.body.getReader();let n=0;const chunks=[];try{await within((async()=>{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>8192){void reader.cancel().catch(()=>{});die();}chunks.push(Buffer.from(value));}})(),LIMITS.body,()=>{void reader.cancel().catch(()=>{});});}finally{try{reader.releaseLock();}catch{}}if(!n||size!==null&&Number(size)!==n)die();return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,n)));}
/** Package pins originate solely from generated build module. No origin, source,
 * scope, actor or manifest chosen by browser paths/headers or fallback. */
export async function createCheckoutPreview({env={},Client,authFetch=globalThis.fetch,packetUrl=new URL('./packet/',import.meta.url),pins=CHECKOUT_PINS,guestPins=CHECKOUT_GUEST_PINS}={}){
 try{
  if(!/^[a-f0-9]{40}$/.test(pins.sourceSha||'')||['packetSha','scopePlanSha','reviewSha','ciSha'].some(k=>!SHA.test(pins[k]||''))||env.GS_CHECKOUT_ENABLE!=='1'||env.GS_CHECKOUT_REVIEWED_PROJECT!==PROJECT||env.NEON_PROJECT_ID&&env.NEON_PROJECT_ID!==PROJECT||env.NEON_BRANCH_ID!==BRANCH||env.NEON_AUTH_JWKS_URL!==AUTH+'/.well-known/jwks.json'||env.GS_CHECKOUT_GENERATION!==GEN||env.GS_CHECKOUT_EXPECTED_ORIGIN!==ORIGIN||env.GS_CHECKOUT_ROLE_REVIEW_SHA!==pins.reviewSha||env.GS_CHECKOUT_SCOPE_SHA!==pins.scopePlanSha||typeof authFetch!=='function')die();
  const plan=JSON.parse(env.GS_CHECKOUT_PLAN_JSON||'null');const actorSet=planActors(plan);if(plan.mode!=='test'||plan.pin!=='456001'||plan.reviewSha!==pins.reviewSha||scopePlanHash(plan)!==pins.scopePlanSha||!Array.isArray(plan.orderIds)||plan.orderIds.length!==0)die();createCanonicalScope({stage:'CHECKOUT',plan});
  const outer=key(env.GS_CHECKOUT_OUTER_SECRET),proof=key(env.GS_CHECKOUT_PROOF_KEY),rateKey=key(env.GS_CHECKOUT_RATE_SECRET);if(outer.equals(proof)||outer.equals(rateKey)||proof.equals(rateKey))die();
  const authRateSecret=createHmac('sha256',rateKey).update('auth-subject').digest('hex'),rpcRateSecret=createHmac('sha256',rateKey).update('rpc-actor').digest('hex');
  const raw=await readFile(new URL('commercial-packet.json',packetUrl));if(hex(raw)!==pins.packetSha)die();const manifest=JSON.parse(raw);
  if(manifest.mode!=='PROTECTED_TEST'||manifest.rpc_mode!=='same_origin_server'||manifest.source_sha!==pins.sourceSha||manifest.origin!==ORIGIN||manifest.production_ready!==false||manifest.server_runtime_included!==false||manifest.review_sha!==pins.reviewSha||manifest.scope_sha!==pins.scopePlanSha||manifest.ci_sha!==pins.ciSha||Object.keys(manifest.files||{}).length!==37)die();
  const assets=new Map(),artifacts=new Set();for(const [n,h] of Object.entries(manifest.files)){
   const match=/^commercial-artifacts\/([a-f0-9]{64})\.txt$/.exec(n);if(match&&match[1]!==h||!match&&(!/^[A-Za-z0-9_.-]+$/.test(n)||n==='.'||n==='..')||!SHA.test(h))die();
   const path=new URL('gramsetu/marketplace/'+n,packetUrl),s=await lstat(path);if(!s.isFile()||s.size>(match?256000:5*1024*1024))die();const b=await readFile(path);if(hex(b)!==h)die();if(match){const t=new TextDecoder('utf-8',{fatal:true}).decode(b);if(!t.includes('केवल नियंत्रित synthetic QA परीक्षण')||!t.includes('कोई वास्तविक सामान, पैसा'))die();artifacts.add(h);}assets.set(n,b);
  }
  const build=assets.get('city-commercial-build.js')?.toString('utf8'),prefix='export const CITY_COMMERCIAL_BUILD = ';if(!build?.startsWith(prefix)||!build.endsWith(';\n'))die();const cfg=JSON.parse(build.slice(prefix.length,-2));if(cfg.sourceSha!==pins.sourceSha)die();termsConfig(cfg,plan,artifacts);
  const rate=createRateRunner({dsn:env.GS_CHECKOUT_RATE_DSN,Client});
  const authConfig={baseUrl:AUTH,issuer:new URL(AUTH).origin,audience:new URL(AUTH).origin,cookieName:'__Secure-neon-auth.session_token',allowedOrigin:ORIGIN,fetchImpl:authFetch};
  const auth=createNeonCommercialAuth(authConfig);
  const active=async req=>{try{const s=await within(auth.currentSession(req),LIMITS.auth);return s&&actorSet.has(s.userId)?s:null;}catch{return null;}};
  const authLimit=async({scope,subject})=>{if(!['auth_signin_global','auth_signin_subject','auth_session_global','auth_logout_global'].includes(scope)||typeof subject!=='string'||!subject.length||subject.length>254)return {allowed:false};if(scope==='auth_signin_subject')subject=createHmac('sha256',authRateSecret).update(scope+'\0'+subject.toLowerCase()).digest('hex');else if(subject!=='shared')return {allowed:false};return rate({scope,subject});};
  const authProxy=createCommercialAuthProxy({enabled:true,...authConfig,auth:{currentSession:active},limitRequest:authLimit});
  const rpc=createReviewedSyntheticRpcHandler({mode:'PROTECTED_SYNTHETIC_ONLY',stage:'CHECKOUT',pin:{origin:ORIGIN,authBase:AUTH,hostname:HOST,database:DB,cloneId:BRANCH,deploymentId:GEN,reviewManifestSha:pins.reviewSha,scopePlanSha:pins.scopePlanSha},plan,authConfig,privateDsn:env.GS_CHECKOUT_RPC_DSN,guestDsn:env.GS_CHECKOUT_GUEST_DSN,Client,proofKey:proof});
  const handler=createCommercialHostHandler({manifest,origin:ORIGIN,sourceSha:pins.sourceSha,readAsset:async n=>assets.get(n),privateConfig:{mode:'test',rpcMode:'same_origin_server',qaCheckoutGeneration:GEN,allowedOrigin:ORIGIN,protectedTestAuthorized:true,authProxyEnabled:true,paymentEnabled:false,qaRateHashSecret:rpcRateSecret,rateLimitHashSecret:authRateSecret,auth:authConfig},qaRpcHandler:rpc,qaRpcPaths:[...guestPaths,...privatePaths],qaRateCommitted:rate,qaAuthHandler:authProxy});
  let publicOffer=null;
  if(env.GS_CHECKOUT_PUBLIC_GUEST_REVIEW==='1'&&guestPins){try{const raw=env.GS_CHECKOUT_PUBLIC_OFFER_JSON;if(typeof raw==='string'&&Buffer.byteLength(raw)<=4096)publicOffer=JSON.parse(raw);}catch{}}
  const publicGuest=createPublicGuestReviewPolicy({env,pins,guestPins,manifest,cfg,plan,publicOffer,handler});
  const expected=hash('qa:'+env.GS_CHECKOUT_OUTER_SECRET);let concurrency=0;
  return async request=>{let occupied=false;try{
   if(new URL(request.url).origin!==ORIGIN)return closed();if(!request.headers.has('authorization')&&publicGuest.enabled)return publicGuest.handle(request);const value=request.headers.get('authorization')||'';if(!/^Basic [A-Za-z0-9+/]{1,256}={0,2}$/.test(value))return challenge();const bytes=Buffer.from(value.slice(6),'base64');if(bytes.toString('base64')!==value.slice(6)){bytes.fill(0);return challenge();}const digest=hash(bytes);bytes.fill(0);if(!timingSafeEqual(expected,digest))return challenge();
   const u=new URL(request.url);if(u.pathname.startsWith('/api/gramsetu/')){if(concurrency>=4)return json(429,'TOO_MANY_REQUESTS');concurrency++;occupied=true;}
   const headers=new Headers(request.headers);headers.delete('authorization');let safe;
   if(authPaths.has(u.pathname)&&request.method==='POST'){let b;try{b=await boundedAuthBody(request);}catch{return json(400,'INVALID_REQUEST');}headers.delete('content-length');safe=new Request(request.url,{method:'POST',headers,body:JSON.stringify(b)});}
   else safe=new Request(request,{headers});
   if(privatePaths.includes(u.pathname)&&!actorSet.has(headers.get('x-gramsetu-expected-actor')))return json(401,'AUTH_REQUIRED');
   const response=await handler(safe);const h=new Headers(response.headers);h.set('Cache-Control','private, no-store');h.set('X-Robots-Tag','noindex, nofollow');return new Response(response.body,{status:response.status,statusText:response.statusText,headers:h});
  }catch{return closed();}finally{if(occupied)concurrency--;}};
 }catch{return async()=>closed();}
}
