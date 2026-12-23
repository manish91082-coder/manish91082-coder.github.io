/** Reviewed LIVE-capable pickup ONLINE entry. Missing 0193 database gate means closed.
 * No deploy, key issuance, external transport or live enablement on import. */
import {createHash} from 'node:crypto';
import {createCommercialHostHandler,createRestrictedCommittedRunner} from './host-adapter.mjs';
import {canonicalCommercialJSON,commercialManifestFingerprint} from './reviewed-host-binding.mjs';
import {createCommercialExactStaticPort} from './deployment-entry.mjs';
import {preflightInertLivePickup,validLiveDeployment} from './live-candidate-preflight.mjs';
const SHA=/^[a-f0-9]{64}$/,COMMIT=/^[a-f0-9]{40}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const sha=b=>createHash('sha256').update(b).digest('hex');
const deny=()=>new Response(JSON.stringify({error:'commercial_live_release_unavailable'}),{status:503,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const fail=()=>{throw Error('commercial_live_release_invalid');};
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const parse=(s,max)=>{if(typeof s!=='string'||Buffer.byteLength(s)>max)fail();return JSON.parse(s);};
const GATE_SQL='SELECT gramsetu_live_launch_runtime.read_release($1::uuid) AS value';
export const liveScopeEvidenceFingerprint=rows=>sha(canonicalCommercialJSON([...rows].sort((a,b)=>((a.pin+'/'+a.category)<(b.pin+'/'+b.category)?-1:(a.pin+'/'+a.category)>(b.pin+'/'+b.category)?1:0))));
function approvedRowsMatch(v,approved,scopeEvidence){
 if(v.scope_evidence_sha256!==liveScopeEvidenceFingerprint(approved)||!Array.isArray(v.scope_rows)||!v.scope_rows.length||v.scope_count!==v.scope_rows.length||v.scope_rows.length>1000)return false;
 const reviewed=new Map(scopeEvidence.map(e=>[e.scope_fingerprint,e.sha256]));
 const map=new Map(approved.map(a=>[a.pin+'/'+a.category,{daily:a.daily_limit,digest:reviewed.get(sha(canonicalCommercialJSON(a)))}])),seen=new Set(),offers=new Set();
 for(const row of v.scope_rows){
  const k=row.pincode+'/'+row.category_class,expected=map.get(k);
  if(!expected||!SHA.test(expected.digest||'')||row.scope_evidence_sha256!==expected.digest||!UUID.test(row.offer_scope_id||'')||offers.has(row.offer_scope_id)||row.daily_limit!==expected.daily||!Number.isSafeInteger(row.daily_limit)||row.daily_limit<1)return false;
  offers.add(row.offer_scope_id);seen.add(k);
 }
 return seen.size===map.size;
}
export const liveBackendBindingFingerprint=scope=>sha(canonicalCommercialJSON({sourceSha:scope.sourceSha,origin:scope.origin,dataApiUrl:scope.dataApiUrl,authBaseUrl:scope.authBaseUrl,authIssuer:scope.authIssuer,authAudience:scope.authAudience,authCookieName:scope.authCookieName,merchantAccountId:scope.merchantAccountId}));
function gateReader({r,neon,hostname,database}){
 const u=new URL(r.connectionString);
 if(u.protocol!=='postgresql:'||u.hostname!==hostname||u.pathname!=='/'+database||decodeURIComponent(u.username)!==r.expected.login||!u.password||u.hash||u.port&&u.port!=='5432'||!['require','verify-full'].includes(u.searchParams.get('sslmode'))||[...u.searchParams.keys()].some(x=>!['sslmode','channel_binding'].includes(x)))fail();
 const db=neon(r.connectionString,{fullResults:true,arrayMode:false});if(typeof db?.query!=='function')fail();
 return async(releaseId)=>{
  if(!UUID.test(releaseId))fail();
  const result=await db.query(GATE_SQL,[releaseId],{fullResults:true,arrayMode:false});
  if(!Array.isArray(result?.rows)||result.rows.length!==1||!Object.hasOwn(result.rows[0],'value'))fail();
  const v=result.rows[0].value;return typeof v==='string'?JSON.parse(v):v;
 };
}
/** Uses trusted private env + observed deployment ID. The only LIVE host path
 * when separately verified server wrappers AND independently current DB release
 * controls are both present. No test credentials accepted by this builder. */
export function createReviewedLivePickupDeployment({env={},observedDeploymentId,neon,authFetch,providerFetch,clock=Date.now}={}){
 try{
  const raw=env.GRAMSETU_MANIFEST_JSON;if(typeof raw!=='string'||!SHA.test(env.GRAMSETU_MANIFEST_SHA256||'')||sha(raw)!==env.GRAMSETU_MANIFEST_SHA256)fail();
  const manifest=parse(raw,256000),cfg=parse(env.GRAMSETU_PRIVATE_RUNTIME_JSON,1500000);
  if(!exact(cfg,['origin','sourceSha','deploymentId','testModeAuthorized','liveModeAuthorized','privateConfig','roles','reviewedBinding'])||cfg.testModeAuthorized!==false||cfg.liveModeAuthorized!==true||cfg.deploymentId!==observedDeploymentId||!COMMIT.test(cfg.sourceSha)||manifest.source_sha!==cfg.sourceSha||manifest.mode!=='REVIEWED_PAYMENT_CANDIDATE'||manifest.payment_mode!=='live'||manifest.origin!==cfg.origin||manifest.production_ready!==false||typeof neon!=='function'||typeof authFetch!=='function'||typeof providerFetch!=='function')fail();
  const pc=cfg.privateConfig,rb=cfg.reviewedBinding;
  if(pc?.mode!=='live'||pc.authProxyEnabled!==true||pc.paymentEnabled!==true||pc.allowedOrigin!==cfg.origin||pc.payment?.mode!=='live'||pc.payment?.allowLive!==true||pc.payment?.allowTest===true||Object.entries(pc).some(([k,v])=>/(?:Verified|Enabled)$/.test(k)&&!['authProxyEnabled','paymentEnabled'].includes(k)&&v===true))fail();
  if(!exact(rb,['scope','approvals','trustedReviewers','releaseId','releasePacketJson'])||!UUID.test(rb.releaseId)||typeof rb.releasePacketJson!=='string'||!exact(cfg.roles,['rate','payment','launch']))fail();
  const db=new URL(pc.dataApiUrl),hostname=db.hostname.replace('.apirest.','.'),database=db.pathname.split('/')[1];
  const seen=new Set(),runners={};
  for(const role of ['rate','payment','launch']){
   const r=cfg.roles[role];if(!exact(r,['connectionString','expected','roleVerified','reviewEvidenceSha256'])||r.roleVerified!==true||!SHA.test(r.reviewEvidenceSha256)||r.expected.hostname!==hostname||r.expected.database!==database||!/^gs_[a-z0-9_]{6,48}$/.test(r.expected.login)||seen.has(r.expected.login))fail();
   seen.add(r.expected.login);
   runners[role]=role==='launch'?gateReader({r,neon,hostname,database}):createRestrictedCommittedRunner({role,connectionString:r.connectionString,expected:r.expected,neon,roleVerified:true});
  }
  const readAsset=createCommercialExactStaticPort(env.ASSETS,cfg.origin,manifest),releasePacketBytes=Buffer.from(rb.releasePacketJson);
  const packet=parse(rb.releasePacketJson,1024*1024),approvedScope=packet?.candidate?.scope,scopeEvidence=packet?.scope_evidence,provider=packet?.candidate?.deployment_provider;if(!validLiveDeployment(provider,observedDeploymentId)||packet.candidate.deployment!==observedDeploymentId||!Array.isArray(approvedScope)||approvedScope.length<1||approvedScope.length>100||!Array.isArray(scopeEvidence)||scopeEvidence.length!==approvedScope.length)fail();
  const independent=async(scope,{signal}={})=>{
   if(signal?.aborted)return null;
   const v=await runners.launch(rb.releaseId);
   if(signal?.aborted||!v||v.current!==true||v.release_id!==rb.releaseId||v.source_sha!==cfg.sourceSha||v.deployment_id!==observedDeploymentId||v.deployment_provider!==provider||v.hostname!==new URL(cfg.origin).host||v.backend_binding_sha256!==liveBackendBindingFingerprint(scope)||v.evidence_sha256!==scope.evidence.completeReleasePacket||v.mode!=='live'||v.service!=='PICKUP'||v.payment_method!=='ONLINE'||v.provider_account_id!==scope.merchantAccountId||v.database_name!==database||!approvedRowsMatch(v,approvedScope,scopeEvidence)||typeof v.valid_until!=='string'||!/(?:Z|[+-]\d\d:\d\d)$/.test(v.valid_until)||!Number.isFinite(Date.parse(v.valid_until))||Date.parse(v.valid_until)<=clock())return null;
   return {verified:true,current:true,releasePacketSha256:v.evidence_sha256,manifestSha256:commercialManifestFingerprint(manifest),origin:cfg.origin,sourceSha:cfg.sourceSha,deploymentId:observedDeploymentId,deploymentProvider:provider,merchantAccountId:v.provider_account_id,provider:'RAZORPAY',service:'PICKUP',paymentMethod:'ONLINE',validUntilMs:Date.parse(v.valid_until)};
  };
  const reviewedGuard={...rb};delete reviewedGuard.releaseId;delete reviewedGuard.releasePacketJson;reviewedGuard.deploymentId=observedDeploymentId;
  const preflight=async()=>preflightInertLivePickup({manifest,origin:cfg.origin,sourceSha:cfg.sourceSha,privateConfig:pc,guard:{...reviewedGuard,verifyLiveStillApproved:null},readAsset,releasePacketBytes,readCurrentLaunchRecord:independent,clock});
  const guarded={...reviewedGuard,verifyLiveStillApproved:async(scope,{signal})=>Boolean(await independent(scope,{signal}))};
  const handler=createCommercialHostHandler({manifest,origin:cfg.origin,sourceSha:cfg.sourceSha,privateConfig:pc,readAsset,reviewedGuard:guarded,rateRunCommitted:runners.rate,paymentRunCommitted:runners.payment,authFetch,providerFetch,clock});
  let checked=false;
  return async request=>{try{
   if(new URL(request.url).origin!==cfg.origin)return new Response(null,{status:403,headers:{'Cache-Control':'private, no-store'}});
   if(!checked){const result=await preflight();if(result.configurationVerified!==true)return deny();checked=true;}
   // Existing host re-reads independently current launch record and verifies
   // signed exact manifest on every operation; DB additionally gates direct RPCs.
   return await handler(request);
  }catch{return deny();}};
 }catch{return async()=>deny();}
}
