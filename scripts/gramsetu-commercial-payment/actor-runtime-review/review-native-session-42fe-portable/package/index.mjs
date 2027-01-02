/** Source-only Neon Functions TEST managed-session commissioning. No database,
 * generic RPC, commerce, payment, external reviewer provider, signup or public
 * assets. Actual default export remains closed until reviewed bootstrap exists. */
import{createHash,createHmac,createPublicKey,verify,randomBytes}from'node:crypto';
import{readFile,realpath}from'node:fs/promises';import{resolve}from'node:path';import{pathToFileURL,fileURLToPath}from'node:url';
const SOURCE='42fe9a7e0f7aba25906228b8c396cca9806e92d8',TREE='427a4ad507f931b20937306719b7423dc8a25542';
const ARTIFACT_PATHS=['index.mjs','scripts/gramsetu-commercial-payment/auth-proxy.mjs','scripts/gramsetu-commercial-payment/neon-auth.mjs'];
const AUTH_PINS=Object.freeze({'neon-auth.mjs':'7d6d8d4a210840fc4ca5d7f7ee53daf89923c8612c4a1d404da44af49de7778e','auth-proxy.mjs':'88ed2fa5519c455642800a6ebf582f7d058d0581b76b67022055ed7e750ab739'});
const SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,BR=/^br-[a-z0-9-]{5,100}$/,SLUG=/^[a-z0-9]{1,20}$/,DB=/^gramsetu_stock_test_[a-f0-9]{12}$/;
const HOST_SUFFIX=/^\.compute\.(?:c-[0-9]+\.)?(?:us-east-1|us-east-2|eu-central-1|ap-southeast-1)\.aws\.neon\.tech$/;
const need=x=>{if(!x)throw Error('GS_NATIVE_TEST_CLOSED')},hash=x=>createHash('sha256').update(x).digest('hex');
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype,exact=(x,k)=>plain(x)&&Object.keys(x).length===k.length&&k.every(n=>Object.hasOwn(x,n));
const canonical=x=>Array.isArray(x)?x.map(canonical):plain(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
export const nativeReviewDigest=x=>hash(JSON.stringify(canonical(x)));
const b64=x=>Buffer.from(x).toString('base64url'),decode=(s,cap)=>{need(typeof s==='string'&&s.length<=cap&&/^[A-Za-z0-9_-]+$/.test(s));const b=Buffer.from(s,'base64url');need(b64(b)===s);return b};
const keysOf=v=>{need(exact(v,['TECH','OPS']));const out={};for(const k of Object.keys(v)){need(typeof v[k]==='string'&&v[k].startsWith('-----BEGIN PUBLIC KEY-----\n'));out[k]=createPublicKey(v[k]);need(out[k].asymmetricKeyType==='ed25519')}need(!out.TECH.export({type:'spki',format:'der'}).equals(out.OPS.export({type:'spki',format:'der'})));return out};
function dual(keys,signatures,domain,payload){need(exact(signatures,['TECH','OPS']));const m=Buffer.from(domain+'|'+nativeReviewDigest(payload));for(const k of ['TECH','OPS']){const s=decode(signatures[k],86);need(s.length===64&&verify(null,m,keys[k],s))}}
const headers={'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; frame-ancestors 'none'",'x-frame-options':'DENY'};
const json=(code,v,extra={})=>new Response(JSON.stringify(v),{status:code,headers:{...headers,...extra}}),deny=()=>json(403,{error:'protected_test_unavailable'}),closed=()=>json(503,{error:'protected_test_unavailable'});
const ROUTES=['/api/gramsetu/auth/signin','/api/gramsetu/auth/session','/api/gramsetu/auth/logout'];
const FIELDS=['version','mode','sourceSha','sourceTree','packageSha256','artifactManifestSha256','projectId','branchId','parentBranchId','branchName','functionSlug','nativeDeploymentId','origin','authBase','jwksUrl','issuer','audience','database','syntheticActors','admissionEpoch','durableRateReviewSha256','isolationReviewSha256','validFromMs','validUntilMs'];
const LEASE=['version','mode','reviewSha256','origin','branchId','functionSlug','nativeDeploymentId','sourceSha','sourceTree','packageSha256','artifactManifestSha256','actorId','emailTag','leaseId','epoch','validFromMs','validUntilMs'];
const OBS=['version','mode','reviewSha256','nonce','phase','route','origin','projectId','branchId','parentBranchId','branchName','database','functionSlug','nativeDeploymentId','sourceSha','sourceTree','packageSha256','artifactManifestSha256','leaseId','actorId','epoch','activeStatus','branchDefault','syntheticScopeVerified','signupDisabled','emailVerificationRequired','reviewerAdmissionCurrent','authBase','jwksUrl','observedAtMs','validUntilMs'];
export function readNeonInjectedMetadata(env=process.env){return Object.freeze({branchId:env.NEON_BRANCH_ID,branchName:env.NEON_BRANCH,hostSuffix:env.NEON_FUNCTION_HOST_SUFFIX,authBase:env.NEON_AUTH_BASE_URL,jwksUrl:env.NEON_AUTH_JWKS_URL})}
// An external actual control-plane observation is mandatory. Neon Functions
// inject branch-scoped metadata, not immutable native deployment identity.
// Never substitute project/deployment values supplied by HTTP callers.
const nativeOrigin=m=>{need(BR.test(m.branchId)&&typeof m.hostSuffix==='string'&&HOST_SUFFIX.test(m.hostSuffix));return slug=>{need(SLUG.test(slug));return 'https://'+m.branchId+'-'+slug+m.hostSuffix}};
const exactHost=s=>{const u=new URL(s);need(u.protocol==='https:'&&u.origin===s&&!u.username&&!u.password&&!u.port);return u};
const emailTag=(key,email)=>{need(typeof email==='string'&&email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));return createHmac('sha256',key).update(email.trim().toLowerCase()).digest('hex')};
function cookie(req,name){const all=req.headers.get('cookie')??'';need(all.length<=8192&&!/[\r\n]/.test(all));const matches=all.split(';').map(x=>x.trim()).filter(x=>x.startsWith(name+'='));need(matches.length===1);return matches[0].slice(name.length+1)}
async function body(req,signal){need(!signal?.aborted&&req.headers.get('content-type')==='application/json'&&!req.headers.has('content-encoding')&&req.body);const cl=req.headers.get('content-length');need(cl===null||/^\d+$/.test(cl)&&Number(cl)<=8192);const reader=req.body.getReader(),parts=[];let n=0;const cancel=()=>void reader.cancel().catch(()=>{});signal?.addEventListener('abort',cancel,{once:true});try{for(;;){need(!signal?.aborted);const p=await reader.read();need(!signal?.aborted);if(p.done)break;n+=p.value.byteLength;need(n<=8192);parts.push(Buffer.from(p.value))}}finally{signal?.removeEventListener('abort',cancel);reader.cancel().catch(()=>{});reader.releaseLock()}need(!signal?.aborted&&n>0&&(cl===null||Number(cl)===n));const raw=Buffer.concat(parts);return{raw,value:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))}}
async function bounded(work,ms=2500){let timer;const c=new AbortController();try{return await Promise.race([Promise.resolve().then(()=>work(c.signal)),new Promise((_,r)=>{timer=setTimeout(()=>{c.abort();r(Error('timeout'))},ms)})])}finally{clearTimeout(timer)}}
function sanitized(req,path,raw,cookieOverride){const h=new Headers();for(const k of ['origin','sec-fetch-site','content-type','cookie']){const v=req.headers.get(k);if(v!==null)h.set(k,v)}if(cookieOverride)h.set('cookie',cookieOverride);return new Request(new URL(path,req.url),{method:'POST',headers:h,body:raw})}
export async function createNeonProtectedTestSessionEntry({enabled=false,sourceRoot,review,reviewSha,reviewPublicKeys,signatures,emailTagKey,readCurrentObservation,durableRateLimit,authFetch=globalThis.fetch,runtimeMetadata=readNeonInjectedMetadata,clock=Date.now}={}){
 try{
  need(enabled===true&&exact(review,FIELDS)&&review.version==='GS_NEON_NATIVE_TEST_SESSION_V2'&&review.mode==='test'&&review.sourceSha===SOURCE&&review.sourceTree===TREE&&SHA.test(review.packageSha256)&&SHA.test(review.artifactManifestSha256)&&SHA.test(reviewSha)&&nativeReviewDigest(review)===reviewSha&&/^[-a-z0-9]+-[0-9]+$/.test(review.projectId)&&BR.test(review.branchId)&&BR.test(review.parentBranchId)&&review.branchId!==review.parentBranchId&&typeof review.branchName==='string'&&!/^(main|production)$/i.test(review.branchName)&&SLUG.test(review.functionSlug)&&Number.isSafeInteger(review.nativeDeploymentId)&&review.nativeDeploymentId>0&&DB.test(review.database));
  const u=exactHost(review.origin),authUrl=new URL(review.authBase);need(authUrl.protocol==='https:'&&/^ep-[a-z0-9-]+\.neonauth\.c-[0-9]+\.[a-z0-9-]+\.aws\.neon\.tech$/.test(authUrl.hostname)&&authUrl.pathname==='/'+review.database+'/auth'&&!authUrl.search&&!authUrl.hash&&!authUrl.username&&!authUrl.password&&review.jwksUrl===review.authBase+'/.well-known/jwks.json'&&review.issuer===authUrl.origin&&review.audience===authUrl.origin);
  need(Array.isArray(review.syntheticActors)&&review.syntheticActors.length>=1&&review.syntheticActors.length<=8&&review.syntheticActors.every(x=>exact(x,['actorId','emailTag'])&&UUID.test(x.actorId)&&SHA.test(x.emailTag))&&new Set(review.syntheticActors.map(x=>x.actorId)).size===review.syntheticActors.length&&new Set(review.syntheticActors.map(x=>x.emailTag)).size===review.syntheticActors.length&&Buffer.isBuffer(emailTagKey)&&emailTagKey.length===32&&Number.isSafeInteger(review.admissionEpoch)&&review.admissionEpoch>0&&SHA.test(review.durableRateReviewSha256)&&SHA.test(review.isolationReviewSha256)&&Number.isSafeInteger(review.validFromMs)&&Number.isSafeInteger(review.validUntilMs)&&review.validFromMs<=clock()&&clock()<review.validUntilMs&&review.validUntilMs-review.validFromMs<=900000&&typeof readCurrentObservation==='function'&&typeof durableRateLimit==='function'&&typeof authFetch==='function');
  const keys=keysOf(reviewPublicKeys);dual(keys,signatures,'GS-NEON-NATIVE-TEST-SESSION-v2',review);review=structuredClone(review);emailTagKey=Buffer.from(emailTagKey);
  const valid=()=>review.validFromMs<=clock()&&clock()<review.validUntilMs;
  const runtime=()=>{const m=runtimeMetadata();return exact(m,['branchId','branchName','hostSuffix','authBase','jwksUrl'])&&m.branchId===review.branchId&&m.branchName===review.branchName&&nativeOrigin(m)(review.functionSlug)===u.origin&&m.authBase===review.authBase&&m.jwksUrl===review.jwksUrl};
  need(runtime());
  // Independently signed manifest identifies actual extracted package bytes. The
  // observer separately attests the uploaded archive digest against native version.
  const root=await realpath(sourceRoot),manifestPath=resolve(root,'native-auth-manifest.json');
  need(await realpath(manifestPath)===manifestPath&&await realpath(fileURLToPath(import.meta.url))===resolve(root,'index.mjs'));
  const manifestBytes=await readFile(manifestPath);need(manifestBytes.length<=4096&&hash(manifestBytes)===review.artifactManifestSha256);
  const manifest=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(manifestBytes));need(exact(manifest,['version','sourceSha','sourceTree','files'])&&manifest.version==='GS_NEON_NATIVE_AUTH_ARTIFACT_V2'&&manifest.sourceSha===SOURCE&&manifest.sourceTree===TREE&&exact(manifest.files,ARTIFACT_PATHS));
  for(const n of ARTIFACT_PATHS){const path=resolve(root,n);need(await realpath(path)===path&&SHA.test(manifest.files[n])&&hash(await readFile(path))===manifest.files[n]);}
  const base=resolve(root,'scripts/gramsetu-commercial-payment');for(const [n,h] of Object.entries(AUTH_PINS))need(manifest.files['scripts/gramsetu-commercial-payment/'+n]===h);
  const {createNeonCommercialAuth}=await import(pathToFileURL(resolve(base,'neon-auth.mjs')).href),{createCommercialAuthProxy}=await import(pathToFileURL(resolve(base,'auth-proxy.mjs')).href);
  const cfg={baseUrl:review.authBase,issuer:review.issuer,audience:review.audience,allowedOrigin:review.origin,cookieName:'__Secure-neon-auth.session_token',fetchImpl:authFetch,clock};
  const auth=createNeonCommercialAuth(cfg);
  function lease(req){need(valid()&&runtime());const [p,t,o,...rest]=cookie(req,'__Host-gs-native-review').split('.');need(!rest.length);const l=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(decode(p,4096)));need(exact(l,LEASE)&&l.version==='GS_NEON_NATIVE_TEST_VIEWER_V2'&&l.mode==='test'&&l.reviewSha256===reviewSha&&['origin','branchId','functionSlug','nativeDeploymentId','sourceSha','sourceTree','packageSha256','artifactManifestSha256'].every(k=>l[k]===review[k])&&review.syntheticActors.some(a=>a.actorId===l.actorId&&a.emailTag===l.emailTag)&&UUID.test(l.leaseId)&&l.epoch===review.admissionEpoch&&Number.isSafeInteger(l.validFromMs)&&Number.isSafeInteger(l.validUntilMs)&&l.validFromMs>=review.validFromMs&&l.validUntilMs<=review.validUntilMs&&l.validFromMs<=clock()&&clock()<l.validUntilMs&&l.validUntilMs-l.validFromMs<=300000);dual(keys,{TECH:t,OPS:o},'GS-NEON-NATIVE-TEST-VIEWER-v2',l);return l}
  async function observe(l,route,phase){need(valid()&&runtime()&&clock()<l.validUntilMs);const nonce=randomBytes(24).toString('hex'),c={reviewSha256:reviewSha,nonce,phase,route,origin:review.origin,projectId:review.projectId,branchId:review.branchId,parentBranchId:review.parentBranchId,branchName:review.branchName,database:review.database,functionSlug:review.functionSlug,nativeDeploymentId:review.nativeDeploymentId,sourceSha:review.sourceSha,sourceTree:review.sourceTree,packageSha256:review.packageSha256,artifactManifestSha256:review.artifactManifestSha256,leaseId:l.leaseId,actorId:l.actorId,epoch:l.epoch};
   const r=await bounded(signal=>readCurrentObservation(Object.freeze(c),{signal}));need(valid()&&runtime()&&clock()<l.validUntilMs&&exact(r,['observation','signatures'])&&exact(r.observation,OBS));const o=r.observation;need(o.version==='GS_NEON_NATIVE_TEST_OBSERVATION_V2'&&o.mode==='test'&&Object.entries(c).every(([k,v])=>o[k]===v)&&o.activeStatus==='completed'&&o.branchDefault===false&&o.syntheticScopeVerified===true&&o.signupDisabled===true&&o.emailVerificationRequired===true&&o.reviewerAdmissionCurrent===true&&o.authBase===review.authBase&&o.jwksUrl===review.jwksUrl&&Number.isSafeInteger(o.observedAtMs)&&Number.isSafeInteger(o.validUntilMs)&&o.observedAtMs<=clock()&&clock()<o.validUntilMs&&o.validUntilMs-o.observedAtMs<=30000&&o.validUntilMs<=l.validUntilMs);dual(keys,r.signatures,'GS-NEON-NATIVE-TEST-OBSERVATION-v2',o)}
  async function rate(l,scope){const v=await bounded(signal=>durableRateLimit({reviewSha256:reviewSha,rateReviewSha256:review.durableRateReviewSha256,leaseId:l.leaseId,actorId:l.actorId,scope,signal}));need(exact(v,['allowed','durable','reviewSha256'])&&v.allowed===true&&v.durable===true&&v.reviewSha256===review.durableRateReviewSha256);return {allowed:true}}
  return Object.freeze({fetch:async req=>{try{
   const url=new URL(req.url),route=url.pathname;
   // Everything but the three synthetic session routes is closed, including
   // private reads, order creation, payment, signup, webhook, static assets.
   if(!ROUTES.includes(route))return closed();
   need(req.method==='POST'&&url.origin===review.origin&&!url.search&&!url.hash&&!url.username&&!url.password&&req.headers.get('origin')===review.origin&&req.headers.get('sec-fetch-site')==='same-origin'&&!req.headers.has('authorization')&&!req.headers.has('forwarded')&&!req.headers.has('x-forwarded-host')&&!req.headers.has('x-forwarded-proto')&&(!req.headers.has('host')||req.headers.get('host')===u.host));
   const l=lease(req);await observe(l,route,'BEFORE');await rate(l,'native_test_viewer');const b=await bounded(signal=>body(req,signal),1000);
   const proxy=createCommercialAuthProxy({...cfg,enabled:true,auth,limitRequest:async ({scope})=>rate(l,scope)});
   const replay=sanitized(req,route,b.raw);
   let out,current=null,currentReq=null;
   if(route.endsWith('/signin')){
    need(exact(b.value,['email','password'])&&emailTag(emailTagKey,b.value.email)===l.emailTag);
    const v=await proxy(replay);need(v.status===200);const set=v.headers.get('set-cookie');need(set&&set.startsWith('__Host-gramsetu_commercial_session=')&&/;\s*Secure/i.test(set)&&/;\s*HttpOnly/i.test(set)&&/;\s*SameSite=Strict/i.test(set));
    currentReq=sanitized(req,'/api/gramsetu/auth/session',Buffer.from('{}'),set.split(';')[0]);current=await auth.currentSession(currentReq);need(current?.userId===l.actorId&&current.expiresAtMs>clock());out=json(200,{signedIn:true},{'set-cookie':set});
   }else{
    need(exact(b.value,[]));const session=await auth.currentSession(replay);need(session?.userId===l.actorId&&session.expiresAtMs>clock());
    if(route.endsWith('/session')){current=session;currentReq=sanitized(req,'/api/gramsetu/auth/session',Buffer.from('{}'));out=json(200,{userId:session.userId,expiresAtMs:session.expiresAtMs});}
    else out=await proxy(replay);
   }
   await observe(l,route,'AFTER');if(current){const fresh=await auth.currentSession(currentReq);need(fresh?.userId===current.userId&&fresh.sessionId===current.sessionId&&fresh.expiresAtMs>clock()&&current.expiresAtMs>clock());}need(valid()&&runtime()&&clock()<l.validUntilMs);return out;
  }catch{return deny()}}});
 }catch{return Object.freeze({fetch:async()=>closed()})}
}
// Configuration check only. No actual connection/login grant. Existing strict
// PG client excludes this read-only role and profile admits Vercel/CF IDs, so
// the native DB route MUST remain closed pending reviewed native identity/ACL.
export function nativeReadDsnPreflight({connectionString,hostname,database,role}={}){
 try{need(role==='gs_test_pickup_request_read'&&DB.test(database)&&/^ep-[a-z0-9-]+\.(?:c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech$/.test(hostname)&&!hostname.includes('-pooler'));need(typeof connectionString==='string'&&connectionString.length<=8192);const u=new URL(connectionString);need(u.protocol==='postgresql:'&&u.hostname===hostname&&(!u.port||u.port==='5432')&&u.pathname==='/'+database&&decodeURIComponent(u.username)===role&&decodeURIComponent(u.password).length>0&&decodeURIComponent(u.password).length<=4096&&!decodeURIComponent(u.password).includes('\0')&&!u.hash&&[...u.searchParams].length===2&&u.searchParams.get('sslmode')==='verify-full'&&u.searchParams.get('channel_binding')==='require');return true}catch{return false}
}
export default Object.freeze({fetch:async()=>closed()});
