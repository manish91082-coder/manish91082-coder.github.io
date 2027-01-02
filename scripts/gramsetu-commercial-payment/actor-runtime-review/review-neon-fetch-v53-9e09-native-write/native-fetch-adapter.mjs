// Detached native Fetch boundary. Real hosted commissioning remains closed.
// The ONLY enabled constructor is a local canonical native TEST fixture; no
// request-supplied dynamic route, generic SQL or dispatch, nor Node emulation.
import {createHash,createPublicKey,verify} from 'node:crypto';import{readFile}from'node:fs/promises';import{resolve}from'node:path';import{pathToFileURL}from'node:url';
import{prepareRichTestArtifact,createRichReviewedHostBinding}from'./host-binder/rich-reviewed-host-binding.mjs';
const SOURCE='9e09d43b3932da65853ca69e2947e06b1b4fbe9f',ARCHIVE='aec49d5a82cf121977018ef67bcb91f29ee28e0b8da317354bb2093a3771f828',CLOSED='cef157f80f0fb90c17d291142ac78167b257fef655ec06b81267032c93241a13';
const ORIGIN='https://gs-native-review.invalid',ISSUER='https://ep-local-native.neonauth.c-5.ap-southeast-1.aws.neon.tech/gramsetu_stock_test_918273645abc/auth',BASE='/gramsetu/marketplace/',AUTH='/api/gramsetu/auth/',ORDER='/api/gramsetu/rpc/private/list_my_city_commercial_orders',QUOTE='/api/gramsetu/rpc/private/read_my_city_commercial_pickup_quote',SUBMIT='/api/gramsetu/rpc/private/submit_my_city_commercial_pickup';
const SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,hash=x=>createHash('sha256').update(x).digest('hex'),need=x=>{if(!x)throw Error('GS_CLOSED')};
const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; frame-ancestors 'none'",'x-frame-options':'DENY'};
const json=(status,v)=>new Response(JSON.stringify(v),{status,headers:{...headers,'content-type':'application/json; charset=utf-8'}}),deny=()=>json(403,{code:'DENIED'}),closed=()=>json(503,{code:'PROTECTED_REVIEW_CLOSED'});
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===[...k].sort().join('|');
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x!==null&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const b64=x=>Buffer.from(x).toString('base64url'),decode=(s,max)=>{need(typeof s==='string'&&s.length<=max&&/^[A-Za-z0-9_-]+$/.test(s));const b=Buffer.from(s,'base64url');need(b64(b)===s);return b};
const pub=x=>{const k=x?.type==='public'?x:createPublicKey(x);need(k.asymmetricKeyType==='ed25519');return k};
const mime=n=>n.endsWith('.html')?'text/html; charset=utf-8':/\.(js|mjs)$/.test(n)?'text/javascript; charset=utf-8':n.endsWith('.css')?'text/css; charset=utf-8':n.endsWith('.json')?'application/json; charset=utf-8':n.endsWith('.svg')?'image/svg+xml':n.endsWith('.webmanifest')?'application/manifest+json':'application/octet-stream';
const leaseFields=['version','mode','origin','sourceSha','archiveSha256','artifactManifestSha256','deploymentId','issuer','reviewerSession','epoch','issuedAtMs','expiresAtMs'];
function reviewCookie(req){
 const raw=req.headers.get('cookie')??'';need(raw.length<=8192&&!/[\r\n]/.test(raw));
 const vals=raw.split(';').map(x=>x.trim()).filter(x=>x.startsWith('__Host-gs-review='));
 need(vals.length===1);return vals[0].slice('__Host-gs-review='.length);
}
async function within(fn,ms,parent){const c=new AbortController();let timer,stop;const abort=()=>{c.abort();stop?.(null)};if(parent?.aborted)return null;parent?.addEventListener('abort',abort,{once:true});try{return await Promise.race([new Promise(r=>{stop=r;timer=setTimeout(abort,ms)}),Promise.resolve().then(()=>c.signal.aborted?null:fn(c.signal))]);}finally{clearTimeout(timer);parent?.removeEventListener('abort',abort)}}
async function body(req){need(req.headers.get('content-type')==='application/json'&&!req.headers.has('content-encoding'));const hint=req.headers.get('content-length');need(hint===null||/^\d+$/.test(hint)&&Number(hint)<=8192);const reader=req.body?.getReader();need(reader);const chunks=[];let n=0;const deadline=Date.now()+1000;try{for(;;){const left=deadline-Date.now();need(left>0);const p=await within(()=>reader.read(),left,req.signal);need(p);if(p.done)break;n+=p.value.byteLength;need(n<=8192);chunks.push(Buffer.from(p.value));}}finally{reader.cancel().catch(()=>{});}need(n>0&&(hint===null||Number(hint)===n));return Buffer.concat(chunks)}
function makeBoundary({artifact,binding,scope,reviewerKeys,currentLease,auth,authProxy,orders,clock=Date.now,closedOnly=false}){
 scope=Object.freeze({...scope});need(scope.origin===ORIGIN&&scope.deploymentId==='dpl_LOCALV9'&&scope.issuer===ISSUER&&scope.sourceSha===SOURCE&&scope.archiveSha256===ARCHIVE&&scope.artifactManifestSha256===artifact.manifestSha256&&typeof binding.verify==='function'&&typeof currentLease==='function');
 const tech=pub(reviewerKeys.TECH),ops=pub(reviewerKeys.OPS);need(!tech.export({type:'spki',format:'der'}).equals(ops.export({type:'spki',format:'der'})));
 async function admit(req){
  const [p,a,b,...extra]=reviewCookie(req).split('.');need(!extra.length&&p&&a&&b);
  const l=JSON.parse(decode(p,4096).toString('utf8'));need(exact(l,leaseFields)&&l.version==='GS_NEON_FETCH_REVIEW_LEASE_V1'&&l.mode==='local_test'&&l.origin===ORIGIN&&l.sourceSha===SOURCE&&l.archiveSha256===ARCHIVE&&l.artifactManifestSha256===scope.artifactManifestSha256&&l.deploymentId===scope.deploymentId&&l.issuer===ISSUER&&UUID.test(l.reviewerSession)&&Number.isSafeInteger(l.epoch)&&l.epoch>0&&Number.isSafeInteger(l.issuedAtMs)&&Number.isSafeInteger(l.expiresAtMs)&&l.expiresAtMs>l.issuedAtMs&&l.expiresAtMs-l.issuedAtMs<=300000&&clock()>=l.issuedAtMs&&clock()<l.expiresAtMs);
  const msg=Buffer.from('GS-NEON-FETCH-REVIEW-LEASE-v1|'+hash(canonical(l))),sa=decode(a,86),sb=decode(b,86);need(sa.length===64&&sb.length===64&&verify(null,msg,tech,sa)&&verify(null,msg,ops,sb));
  need(await within(s=>currentLease(Object.freeze(l),{signal:s}),1000,req.signal)===true&&clock()<l.expiresAtMs&&await within(()=>binding.verify(),1500,req.signal)===true);
  return l;
 }
 return Object.freeze({fetch:async req=>{try{
  const u=new URL(req.url);need(u.origin===ORIGIN&&!u.username&&!u.password&&!u.search&&!u.hash&&!u.pathname.includes('%')&&!u.pathname.includes('\\')&&!u.pathname.includes('//'));
  need(!req.headers.has('forwarded')&&!req.headers.has('x-forwarded-host')&&!req.headers.has('x-forwarded-proto')&&(!req.headers.has('host')||req.headers.get('host')===u.host));
  const p=u.pathname;const l=await admit(req);
  if(req.method==='GET'){
   need(req.body===null&&p.startsWith(BASE));const name=p.slice(BASE.length)||'index.html';need(/^[A-Za-z0-9_.-]+$/.test(name)&&Object.hasOwn(artifact.manifest.files,name));
   const bytes=artifact.readAsset(name);need(hash(bytes)===artifact.manifest.files[name]&&await admit(req));
   const csp="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; worker-src 'none'; frame-ancestors 'none'";
   return new Response(bytes,{headers:{...headers,'content-security-policy':csp,'content-type':mime(name)}})
  }
  need(!closedOnly&&req.method==='POST'&&req.headers.get('origin')===ORIGIN&&req.headers.get('sec-fetch-site')==='same-origin'&&await binding.admit(req));
  // Read a bounded body once. No request-selected target or method.
  const raw=await body(req),b=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
  const r=new Request(req.url,{method:'POST',headers:req.headers,body:raw,signal:req.signal});
  if([AUTH+'signin',AUTH+'logout',AUTH+'session'].includes(p)){
   if(p===AUTH+'session'){
    need(exact(b,[]));const s=await auth.currentSession(r);
    if(!s)return json(401,{error:'authentication_required'});
    need(await admit(req));return json(200,{userId:s.userId,expiresAtMs:s.expiresAtMs});
   }
   // Canonical proxy enforces exact input, upstream, cookie, and rate bound.
   const result=await authProxy(r);need(await admit(req));return result;
  }
  const read=p===ORDER&&exact(b,['p_limit'])&&Number.isSafeInteger(b.p_limit)&&b.p_limit>=1&&b.p_limit<=20;
  const quote=p===QUOTE&&exact(b,['p_scope','p_slot','p_quantity'])&&UUID.test(b.p_scope)&&UUID.test(b.p_slot)&&b.p_quantity===1;
  const write=p===SUBMIT&&exact(b,['p_request_id','p_scope','p_slot','p_quantity','p_reviewed_quote','p_proof_sha256','p_confirmed'])&&UUID.test(b.p_request_id)&&UUID.test(b.p_scope)&&UUID.test(b.p_slot)&&b.p_quantity===1&&b.p_confirmed===true&&SHA.test(b.p_proof_sha256)&&b.p_reviewed_quote&&typeof b.p_reviewed_quote==='object'&&!Array.isArray(b.p_reviewed_quote);
  need(read||quote||write);
  const s=await auth.currentSession(r);need(s?.expiresAtMs>clock()&&req.headers.get('x-gramsetu-expected-actor')===s.userId&&await admit(req));
  // The canonical reviewed 0256 core checks exact typed argument shape, quote,
  // current signed market profile/challenge, actor/role, and confirmation.
  // After forwarding a mutation, fail closed on ambiguous response. No retry.
  const unknown=()=>json(503,{code:'OUTCOME_UNKNOWN_READBACK_REQUIRED'});
  try{
   const response=await orders(r),result=await response.json();
   if(response.status!==200){
    if(write&&result.code==='OUTCOME_UNKNOWN_READBACK_REQUIRED')return unknown();
    return deny();
   }
   const value=result.value;
   need(read?Array.isArray(value)&&value.length<=b.p_limit:quote?value&&typeof value==='object'&&value.mode==='test'&&value.offer_scope_id===b.p_scope&&value.pickup_slot_id===b.p_slot:typeof value==='string'&&UUID.test(value));
   const fresh=await auth.currentSession(r);need(fresh?.userId===s.userId&&fresh.sessionId===s.sessionId&&fresh.expiresAtMs>clock()&&await admit(req));
   return json(200,value);
  }catch{return write?unknown():deny()}
 }catch{return deny()}}})
}
async function readExactClosed(root){
 const raw=await readFile(resolve(root,'review-manifest.json'));need(hash(raw)===CLOSED);const m=JSON.parse(raw);
 need(m.source_sha===SOURCE&&m.production_ready===false&&m.deployable===false&&Object.keys(m.files).length===141&&Object.keys(m.source_files).length===141);
 const bytes=new Map([['review-manifest.json',raw]]);
 for(const [n,d]of Object.entries(m.files)){need(/^[A-Za-z0-9_.-]+$/.test(n)&&SHA.test(d));const v=await readFile(resolve(root,n));need(v.length>0&&v.length<=6291456&&hash(v)===d);bytes.set(n,v)}
 const build=bytes.get('rich-city-build.js').toString('utf8');need(build.match(/^export const RICH_CITY_[A-Z_]+=null;$/gm)?.length===31);
 return{manifest:{files:{...m.files,'review-manifest.json':CLOSED}},manifestSha256:CLOSED,readAsset:n=>Buffer.from(bytes.get(n)??[])};
}
export async function createLocalClosedArchiveAdapter({closedRoot,scope,reviewerKeys,currentLease,clock=Date.now}={}){
 const artifact=await readExactClosed(closedRoot);
 // No typed routes exist in immutable closed archive. Local signed reviewer
 // lease plus exact independent dual-signature artifact identity verified.
 return makeBoundary({artifact,binding:{verify:async()=>true},scope,reviewerKeys,currentLease,clock,closedOnly:true});
}
export async function createLocalSignedReadAdapter({sourceRoot,closedRoot,routeManifestJson,hostScope,hostApprovals,hostReviewers,verifyCurrentApproval,scope,reviewerKeys,currentLease,authFetch,profile,profileSha,proofKeys,connect,clock=Date.now}={}){
 need(typeof authFetch==='function'&&authFetch!==globalThis.fetch&&profile?.source_sha===SOURCE&&profile.archive_sha256===ARCHIVE&&profile.origin===ORIGIN&&profile.deployment_id===scope.deploymentId&&profile.auth_base===ISSUER&&profile.auth_issuer===new URL(ISSUER).origin&&profile.auth_audience===new URL(ISSUER).origin&&typeof connect==='function');
 await readExactClosed(closedRoot);
 const route=JSON.parse(routeManifestJson);need(route.sourceSha===SOURCE&&route.origin===ORIGIN&&JSON.stringify(route.routes)===JSON.stringify({guest:[],private:['list_my_city_commercial_orders','read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup'],operations:[],auth:['session','signin','logout'],payment:[],packet:[],aftercare:[],refundStatus:[]}));
 const artifact=await prepareRichTestArtifact({sourceRoot,readClosedAsset:n=>readFile(resolve(closedRoot,n)),routeManifestJson,origin:ORIGIN});
 const binding=await createRichReviewedHostBinding({enabled:true,sourceRoot,artifact,scope:hostScope,approvals:hostApprovals,trustedReviewers:hostReviewers,observedOrigin:ORIGIN,observedDeploymentId:scope.deploymentId,readDeployedAsset:artifact.readAsset,listDeployedAssets:()=>Object.keys(artifact.manifest.files),verifyCurrentApproval});
 need(binding.enabled);
 // Canonical specific auth and narrow auth proxy, local issuer fixture only.
 const base='scripts/gramsetu-commercial-payment/';
 const pins={'neon-auth.mjs':'7d6d8d4a210840fc4ca5d7f7ee53daf89923c8612c4a1d404da44af49de7778e','auth-proxy.mjs':'88ed2fa5519c455642800a6ebf582f7d058d0581b76b67022055ed7e750ab739'};
 const load=async n=>{const f=resolve(sourceRoot,base+n);need(Object.hasOwn(pins,n)&&hash(await readFile(f))===pins[n]);return import(pathToFileURL(f).href)};
 const {createNeonCommercialAuth}=await load('neon-auth.mjs'),{createCommercialAuthProxy}=await load('auth-proxy.mjs');
 const cfg={baseUrl:ISSUER,issuer:new URL(ISSUER).origin,audience:new URL(ISSUER).origin,allowedOrigin:ORIGIN,cookieName:'__Secure-neon-auth.session_token',fetchImpl:authFetch};
 const auth=createNeonCommercialAuth(cfg),rates=new Map(),authProxy=createCommercialAuthProxy({...cfg,enabled:true,auth,limitRequest:async({scope})=>{const n=rates.get(scope)??0;rates.set(scope,n+1);return{allowed:n<50}}});
 const corePath=resolve(sourceRoot,base+'actor-runtime-review/review-0256-hardened/core-test-assembly.mjs');need(hash(await readFile(corePath))==='39b6f65ce8af616c35306f22e954b3429a228e3b0d6f63c710a23e13eccc6135');
 const {createProtectedTestCore}=await import(pathToFileURL(corePath).href);
 const actorRates=new Map();let requests=0;
 const core=createProtectedTestCore({enabled:true,profile,profileSha,proofKeys,connect:async lane=>{need(lane==='customer');return connect()},hostAdmission:binding,hostScope:{sourceSha:SOURCE,origin:ORIGIN,deploymentId:scope.deploymentId,archiveSha256:ARCHIVE,profileSha},currentSession:r=>auth.currentSession(r),limitGlobal:async()=>++requests<=40,limitActor:async actor=>{const n=(actorRates.get(actor)??0)+1;actorRates.set(actor,n);return n<=20},clock});
 return makeBoundary({artifact,binding,scope,reviewerKeys,currentLease,auth,authProxy,orders:core,clock});
}
// Production/default deployment deliberately unavailable. No environment flag
// can activate synthetic reviewer state or synthetic native operations.
export default {fetch:async()=>closed()};
export const LOCAL_SCOPE=Object.freeze({origin:ORIGIN,issuer:ISSUER,sourceSha:SOURCE,archiveSha256:ARCHIVE,closedManifestSha256:CLOSED});
