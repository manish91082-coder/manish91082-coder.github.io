/** Private Cloudflare Workers server-only bootstrap for the reviewed live pickup entry.
 * Merely importing this module does not select/provision a host, fetch, or activate anything. */
import {createHash} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {authBaseUrl,reviewedNeonJwtClaims} from './neon-auth.mjs';
import {createReviewedLivePickupDeployment} from './live-deployment-entry.mjs';

const provider='CLOUDFLARE_WORKERS';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const COMMIT=/^[a-f0-9]{40}$/;
const SHA=/^[a-f0-9]{64}$/;
const PENDING='eligible-for-independent-live-review';
const LIMIT=1_700_000;
const roles=Object.freeze({
 rate:'GRAMSETU_CF_NEON_RATE_DSN',
 payment:'GRAMSETU_CF_NEON_PAYMENT_DSN',
 launch:'GRAMSETU_CF_NEON_LAUNCH_DSN',
 reauth:'GRAMSETU_CF_NEON_REAUTH_DSN',
 media:'GRAMSETU_CF_NEON_MEDIA_DSN'
});
const reviewerRoles=['TECH','OPERATIONS','OWNER'];
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const assert=condition=>{if(!condition)throw Error('cloudflare_reviewed_worker_invalid');};
const hash=value=>createHash('sha256').update(value).digest('hex');
const deny=(status=503)=>new Response(JSON.stringify({error:status===404?'not_found':'commercial_worker_unavailable'}),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
 'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex'
}});
const json=(raw,max)=>{assert(typeof raw==='string'&&Buffer.byteLength(raw)<=max);return JSON.parse(raw);};
const credential=(env,key,min,max)=>{const s=env[key];assert(typeof s==='string'&&s.length>=min&&s.length<=max&&s.trim()===s&&!/[\r\n\0]/.test(s));return s;};

function expectedOrigin(value){
 assert(typeof value==='string');
 const u=new URL(value);
 assert(u.protocol==='https:'&&u.origin===value&&!u.username&&!u.password&&!u.port&&!u.hostname.endsWith('.workers.dev'));
 return u.origin;
}

/** Provider-provided env only. Never accept an incoming header or deployment assignment ID. */
export function observedCloudflareVersion(env){
 const id=env?.CF_VERSION_METADATA?.id;
 if(typeof id!=='string'||!UUID.test(id)||id==='00000000-0000-0000-0000-000000000000')return null;
 return 'cfw_'+id;
}

async function readRegistry(bucket,key){
 assert(typeof bucket?.get==='function');
 const object=await bucket.get(key);
 if(object?.key!==key||!Number.isSafeInteger(object?.size)||object.size<2||object.size>LIMIT||object?.httpMetadata?.contentType!=='application/json'||!object?.body?.getReader){
  try{await object?.body?.cancel();}catch{}
  assert(false);
 }
 // Read into a declared-size bounded buffer. Never trust arrayBuffer() on R2
 // metadata alone and never select a caller-supplied key.
 const reader=object.body.getReader();const bytes=new Uint8Array(object.size);let read=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;if(!(value instanceof Uint8Array)||read+value.byteLength>bytes.length){await reader.cancel();assert(false);}
   bytes.set(value,read);read+=value.byteLength;}
 }finally{reader.releaseLock();}
 assert(read===bytes.length);
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}

function trustedRoots(raw){
 const roots=json(raw,16_384);assert(exact(roots,reviewerRoles));
 for(const role of reviewerRoles){
  const r=roots[role];
  assert(exact(r,['reviewerId','key'])&&typeof r.reviewerId==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{2,100}$/.test(r.reviewerId)&&
   typeof r.key==='string'&&/^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+-----END PUBLIC KEY-----\r?\n?$/.test(r.key)&&r.key.length<2048);
 }
 return roots;
}

/** R2 cannot supply secrets or replace the independent reviewer roster. */
function hydrate(env,packet,origin,id){
 assert(exact(packet,['schema_version','deployment_id','manifest_json','manifest_sha256','runtime'])&&packet.schema_version===1&&packet.deployment_id===id&&SHA.test(packet.manifest_sha256||''));
 const m=json(packet.manifest_json,256000);
 assert(hash(packet.manifest_json)===packet.manifest_sha256&&m?.mode==='REVIEWED_PAYMENT_CANDIDATE'&&m?.payment_mode==='live'&&m?.origin===origin&&m?.source_sha===env.GRAMSETU_CF_SOURCE_SHA&&m?.production_ready===false);
 const cfg=packet.runtime;
 assert(exact(cfg,['origin','sourceSha','deploymentId','testModeAuthorized','liveModeAuthorized','privateConfig','roles','coreCapabilityReviews','reviewedBinding'])&&
  cfg.origin===origin&&COMMIT.test(cfg.sourceSha||'')&&cfg.sourceSha===env.GRAMSETU_CF_SOURCE_SHA&&cfg.deploymentId===id&&cfg.testModeAuthorized===false&&cfg.liveModeAuthorized===true);
 assert(exact(cfg.roles,Object.keys(roles)));
 const staff=cfg.privateConfig?.enrollmentReviewVerified;
 assert(typeof staff==='boolean'&&exact(cfg.coreCapabilityReviews,['support','pickupReauth','mediaStorage','customerReceipts','externalFiscal',...(staff?['enrollmentReview']:[])])&&Object.values(cfg.coreCapabilityReviews).every(x=>typeof x==='string'&&SHA.test(x)));
 const rb=cfg.reviewedBinding;
 assert(exact(rb,['scope','approvals','releaseId','releasePacketJson'])&&rb.scope?.deploymentId===id&&rb.scope?.origin===origin&&rb.scope?.sourceSha===cfg.sourceSha&&UUID.test(rb.releaseId||'')&&Array.isArray(rb.approvals)&&rb.approvals.length===3);
 const release=json(rb.releasePacketJson,1_048_576);
 assert(release?.candidate?.deployment_provider===provider&&release.candidate.deployment===id&&release.candidate.origin===origin&&release.candidate.commit===cfg.sourceSha);
 const pc=cfg.privateConfig,pay=pc?.payment;
 assert(exact(pc,['mode','allowedOrigin','authProxyEnabled','paymentEnabled','pickupReauthVerified','publicMediaVerified','customerReceiptsVerified','externalFiscalVerified','enrollmentReviewVerified','dataApiUrl','auth','payment'])&&
  pc.mode==='live'&&pc.allowedOrigin===origin&&pc.authProxyEnabled===true&&pc.paymentEnabled===true&&pc.pickupReauthVerified===true&&pc.publicMediaVerified===true&&pc.customerReceiptsVerified===true&&pc.externalFiscalVerified===true&&
  exact(pc.auth,['baseUrl','issuer','audience','cookieName'])&&reviewedNeonJwtClaims(pc.auth.baseUrl,pc.auth.issuer,pc.auth.audience)&&
  exact(pay,['mode','allowLive','accountId','keyId'])&&pay.mode==='live'&&pay.allowLive===true);
 const base=authBaseUrl(pc.auth.baseUrl);
 assert(rb.scope.authBaseUrl===base&&rb.scope.dataApiUrl===pc.dataApiUrl&&rb.scope.keyId===pay.keyId&&rb.scope.merchantAccountId===pay.accountId);
 const loginNames=new Set(),bindings={};
 for(const [role,name] of Object.entries(roles)){
  const r=cfg.roles[role];
  assert(exact(r,['expected','roleVerified','reviewEvidenceSha256'])&&exact(r.expected,['hostname','database','login'])&&r.roleVerified===true&&SHA.test(r.reviewEvidenceSha256||'')&&/^gs_[a-z0-9_]{6,48}$/.test(r.expected.login||'')&&!loginNames.has(r.expected.login));
  loginNames.add(r.expected.login);
  // Actual branch/path/user/password/params checked again by the committed
  // database guard; this mapping prevents a registry-selected binding name.
  bindings[role]={...r,connectionString:credential(env,name,30,2048)};
 }
 const privateConfig={...pc,
  rateLimitHashSecret:credential(env,'GRAMSETU_CF_RATE_HMAC_SECRET',32,512),
  reauthEvidenceSecret:credential(env,'GRAMSETU_CF_REAUTH_EVIDENCE_SECRET',32,512),
  payment:{...pay,
    keySecret:credential(env,'GRAMSETU_CF_PROVIDER_KEY_SECRET',16,512),
    webhookSecret:credential(env,'GRAMSETU_CF_PROVIDER_WEBHOOK_SECRET',16,512)
  }};
 assert(new Set([privateConfig.rateLimitHashSecret,privateConfig.reauthEvidenceSecret,privateConfig.payment.keySecret,privateConfig.payment.webhookSecret]).size===4);
 return {authBase:base,runtime:{...cfg,roles:bindings,privateConfig,
  reviewedBinding:{...rb,trustedReviewers:trustedRoots(env.GRAMSETU_CF_REVIEWER_ROOTS_JSON)}
 }};
}

function pinnedFetch(fetchImpl,authBase,kind){
 const base=new URL(kind==='auth'?authBase:'https://api.razorpay.com/v1');
 return (input,init={})=>{
  assert(typeof input==='string'&&typeof fetchImpl==='function');
  const target=new URL(input);
  const method=init.method||'GET';
  assert(target.href===input&&target.protocol==='https:'&&target.origin===base.origin&&!target.username&&!target.password&&!target.hash&&
   target.pathname.startsWith(base.pathname+'/')&&!target.pathname.includes('%')&&['GET','POST'].includes(method));
  if(kind==='auth')assert(target.search===''||target.pathname===base.pathname+'/get-session'&&target.search==='?disableCookieCache=true');
  else assert(!target.search&&(
   (method==='POST'&&target.pathname==='/v1/orders')||
   (method==='GET'&&/^\/v1\/(?:payments|refunds)\/[A-Za-z0-9_]+$/.test(target.pathname))));
  return fetchImpl(input,{...init,redirect:'error',cache:'no-store'});
 };
}

/** Test may inject only the reviewed driver and upstream transport, not the host gate. */
export function createCloudflareCommercialWorker({loadNeon=async()=> (await import('@neondatabase/serverless')).neon,fetchUpstream=(...args)=>fetch(...args)}={}){
 return Object.freeze({
  async fetch(request,env){
   try{
    if(env?.GRAMSETU_CF_ACTIVATION!==PENDING)return deny();
    const id=observedCloudflareVersion(env);
    assert(id!==null&&COMMIT.test(env.GRAMSETU_CF_SOURCE_SHA||''));
    const origin=expectedOrigin(env.GRAMSETU_CF_EXPECTED_ORIGIN);
    // Fast reject before private IO. Origin checks never use forwarded headers.
    const url=new URL(request.url);
    if(url.origin!==origin||!(url.pathname.startsWith('/gramsetu/marketplace/')||url.pathname.startsWith('/api/gramsetu/')))return deny(404);
    const assets=env.ASSETS,media=env.APPROVED_MEDIA_OBJECTS,registry=env.PRIVATE_RELEASE_REGISTRY;
    assert(typeof assets?.fetch==='function'&&typeof media?.get==='function'&&registry!==media);
    const packet=await readRegistry(registry,'reviewed-live-pickup/'+id+'.json');
    const config=hydrate(env,packet,origin,id);
    const neon=await loadNeon();
    assert(typeof neon==='function');
    // R2 raw capabilities are not surfaced as routes, cache or request fields.
    // Media derivative reader is a separate, read-only shaped port.
    const handler=createReviewedLivePickupDeployment({
     env:{ASSETS:{fetch:r=>assets.fetch(r)},APPROVED_MEDIA_OBJECTS:{get:k=>media.get(k)},
      GRAMSETU_MANIFEST_JSON:packet.manifest_json,GRAMSETU_MANIFEST_SHA256:packet.manifest_sha256,
      GRAMSETU_PRIVATE_RUNTIME_JSON:JSON.stringify(config.runtime)},
     observedDeploymentId:id,neon,authFetch:pinnedFetch(fetchUpstream,config.authBase,'auth'),
     providerFetch:pinnedFetch(fetchUpstream,null,'provider')
    });
    // Preserve the original body bytes, URL and headers for webhook authentication.
    return await handler(request);
   }catch{return deny();}
  }
 });
}

export default createCloudflareCommercialWorker();
