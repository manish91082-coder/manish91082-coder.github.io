/** Independently reviewed LIVE configuration preflight, intentionally cannot activate.
 * Current exact live release scope must also be independently enforced by the DB. */
import {createHash} from 'node:crypto';
import {createReviewedHostBinding, commercialManifestFingerprint, canonicalCommercialJSON} from './reviewed-host-binding.mjs';
const hex=/^[a-f0-9]{64}$/;
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const sha=b=>createHash('sha256').update(b).digest('hex');
const mandatory=['TECH','OPERATIONS','OWNER'];
const checks=['NATIVE_DATABASE','BROWSER_DESKTOP_MOBILE','SECURITY_ACCESS','STOCK_LEDGER_RECOVERY','PROVIDER_CONTRACT','RELEASE_ROLLBACK','HOSTED_CITY_E2E','CATALOGUE_MEDIA_CONTROLS','LEGAL_BUSINESS_AND_TAX','REAL_PARTNER_SITE_AND_CAPACITY','REAL_PRODUCT_PRICE_STOCK_AND_RIGHTS','CATEGORY_COMPLIANCE','POLICIES_PRIVACY_AND_SUPPORT','ACTUAL_DEVICE_ACCESSIBILITY','REAL_FIELD_REHEARSAL','OPS_RECOVERY_HANDOVER','MERCHANT_AND_SETTLEMENT','ACTUAL_PROVIDER_SANDBOX'];
export const validLiveDeployment=(provider,id)=>typeof id==='string'&&(provider==='VERCEL'?/^dpl_[A-Za-z0-9]+$/.test(id):provider==='CLOUDFLARE_WORKERS'?/^cfw_[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id):false);
const categories=new Set(['VILLAGE_NONFOOD','MP_ART_HANDLOOM']); // low risk first, no food or regulated launch expansion
const fail=()=>{throw Error('commercial_live_configuration_invalid');};
const unavailable=()=>({configurationVerified:false,activationEnabled:false,productionReady:false,blocker:'LIVE_REVIEW_BINDING_UNAVAILABLE'});
/** All information here is a private host input. Record reader is independent,
 * read-only, current (not browser flag), receives exact signed scope + signal.
 * It binds packet/report source/host/merchant and reviewed low-risk pin rows.
 * This function returns readiness for independent review only, never a Request handler.
 */
export async function preflightInertLivePickup({manifest,origin,sourceSha,privateConfig,guard,readAsset,releasePacketBytes,readCurrentLaunchRecord,clock=Date.now}={}){
 try{
  if(manifest?.payment_mode!=='live'||privateConfig?.mode!=='live'||typeof readCurrentLaunchRecord!=='function'||!(releasePacketBytes instanceof Uint8Array)||releasePacketBytes.byteLength>1024*1024)fail();
  const packetHash=sha(releasePacketBytes),packet=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(releasePacketBytes));
  if(packetHash!==guard?.scope?.evidence?.completeReleasePacket||!exact(packet,['packet_version','candidate','evidence','scope_evidence','approvals'])||packet.packet_version!==2)fail();
  const c=packet.candidate;
  if(!exact(c,['commit','deployment','deployment_provider','origin','mode','scope'])||c.commit!==sourceSha||c.origin!==origin||!validLiveDeployment(c.deployment_provider,c.deployment)||c.deployment!==guard?.deploymentId||c.mode!=='CITY_COMMERCIAL_CANDIDATE'||!Array.isArray(c.scope)||!c.scope.length||c.scope.length>100)fail();
  const keys=new Set();
  for(const s of c.scope){
   if(!exact(s,['pin','journey','service','category','payment_method','daily_limit'])||!/^\d{6}$/.test(s.pin)||s.pin.startsWith('0')||s.journey!=='CITY_FRANCHISE'||s.service!=='PICKUP'||s.payment_method!=='ONLINE'||!categories.has(s.category)||!Number.isSafeInteger(s.daily_limit)||s.daily_limit<1||s.daily_limit>100000)fail();
   const key=s.pin+'/'+s.category;if(keys.has(key))fail();keys.add(key);
  }
  // Readiness packet content is independently verified by existing integrity
  // checker + trusted reviewers; here we bind completeness and reject unknown
  // evidence. This is not the evidence truth verifier nor an approval issuer.
  if(!Array.isArray(packet.evidence)||packet.evidence.length!==checks.length||!Array.isArray(packet.scope_evidence)||packet.scope_evidence.length!==c.scope.length||!Array.isArray(packet.approvals)||packet.approvals.length!==mandatory.length)fail();
  const candidateFp=sha(canonicalCommercialJSON(c)),evidenceFp=sha(canonicalCommercialJSON({evidence:packet.evidence,scope_evidence:packet.scope_evidence}));
  const layers={NATIVE_DATABASE:'DISPOSABLE_DATABASE',BROWSER_DESKTOP_MOBILE:'BROWSER_AUTOMATED',SECURITY_ACCESS:'SECURITY_TEST',STOCK_LEDGER_RECOVERY:'DISPOSABLE_DATABASE',PROVIDER_CONTRACT:'MOCK_PROVIDER',RELEASE_ROLLBACK:'PROTECTED_STAGING',HOSTED_CITY_E2E:'HOSTED_SYNTHETIC',CATALOGUE_MEDIA_CONTROLS:'AUTOMATED_QA',LEGAL_BUSINESS_AND_TAX:'VERIFIED_BUSINESS',REAL_PARTNER_SITE_AND_CAPACITY:'VERIFIED_BUSINESS',REAL_PRODUCT_PRICE_STOCK_AND_RIGHTS:'VERIFIED_BUSINESS',CATEGORY_COMPLIANCE:'VERIFIED_BUSINESS',POLICIES_PRIVACY_AND_SUPPORT:'VERIFIED_BUSINESS',ACTUAL_DEVICE_ACCESSIBILITY:'PHYSICAL_DEVICE',REAL_FIELD_REHEARSAL:'PHYSICAL_FIELD',OPS_RECOVERY_HANDOVER:'VERIFIED_OPERATIONS',MERCHANT_AND_SETTLEMENT:'VERIFIED_MERCHANT',ACTUAL_PROVIDER_SANDBOX:'PROVIDER_SANDBOX'};
  const digests=new Set(),refs=new Set(),times=[];
  const validRef=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.\-/]{0,180}$/.test(x)&&!x.split('/').some(p=>p==='.'||p==='..'||!p);
  const ts=x=>typeof x==='string'&&/(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
  for(const kind of checks){const es=packet.evidence.filter(e=>e?.kind===kind);if(es.length!==1)fail();const e=es[0],at=ts(e.completed_at);if(e.result!=='PASS'||e.layer!==layers[kind]||e.candidate_fingerprint!==candidateFp||!Number.isFinite(at)||at>clock()||!hex.test(e.sha256||'')||digests.has(e.sha256)||!validRef(e.reference)||refs.has(e.reference))fail();digests.add(e.sha256);refs.add(e.reference);times.push(at);}
  const scopes=new Set(c.scope.map(s=>sha(canonicalCommercialJSON(s)))),seenScopes=new Set();
  for(const e of packet.scope_evidence){
   const at=ts(e?.completed_at),key=e?.scope_fingerprint;
   if(!scopes.has(key)||seenScopes.has(key)||e.result!=='PASS'||e.layer!=='HOSTED_SYNTHETIC'||e.candidate_fingerprint!==candidateFp||!Number.isFinite(at)||at>clock()||!hex.test(e.sha256||'')||digests.has(e.sha256)||!validRef(e.reference)||refs.has(e.reference))fail();
   seenScopes.add(key);digests.add(e.sha256);refs.add(e.reference);times.push(at);
  }
  const approvedAt=new Map(),reviewers=new Set();
  for(const role of mandatory){const rs=packet.approvals.filter(a=>a?.role===role);if(rs.length!==1)fail();const a=rs[0],at=ts(a.approved_at);if(a.decision!=='APPROVED'||a.candidate_fingerprint!==candidateFp||a.evidence_fingerprint!==evidenceFp||!Number.isFinite(at)||at>clock()||at<Math.max(...times)||!hex.test(a.sha256||'')||digests.has(a.sha256)||!validRef(a.reference)||refs.has(a.reference)||typeof a.reviewer_id!=='string'||reviewers.has(a.reviewer_id.toLowerCase())||a.reviewer_id!==guard.approvals?.find(r=>r.role===role)?.reviewerId)fail();reviewers.add(a.reviewer_id.toLowerCase());digests.add(a.sha256);refs.add(a.reference);approvedAt.set(role,at);}
  if(approvedAt.get('OWNER')<Math.max(approvedAt.get('TECH'),approvedAt.get('OPERATIONS')))fail();
  const asset=await readAsset('city-commercial-build.js');
  if(!(asset instanceof Uint8Array)||asset.byteLength>512000||sha(asset)!==manifest.files['city-commercial-build.js'])fail();
  const cfg=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(asset).trim().replace(/^export const CITY_COMMERCIAL_BUILD = /,'').replace(/;$/,''));
  const core=['paymentEnabled','pickupReauthEnabled','publicMediaEnabled','supportEnabled','customerReceiptsEnabled','externalFiscalEnabled'];
  const staff=privateConfig.enrollmentReviewVerified===true;
  if(cfg.enrollmentReviewEnabled!==staff)fail();
  if(staff)core.push('enrollmentReviewEnabled');
  if(cfg.mode!=='live'||core.some(k=>cfg[k]!==true)||Object.entries(cfg).some(([k,v])=>k.endsWith('Enabled')&&!core.includes(k)&&v!==false))fail();
  if(privateConfig.pickupReauthVerified!==true||privateConfig.publicMediaVerified!==true||privateConfig.customerReceiptsVerified!==true||privateConfig.externalFiscalVerified!==true)fail();
  if(Object.entries(privateConfig).some(([k,v])=>/^(home|centerCash|cod|pos|batchBag)/i.test(k)&&v===true))fail();
  const binding=await createReviewedHostBinding({manifest,origin,sourceSha,privateConfig,readAsset,clock,guard:{...guard,verifyLiveStillApproved:async(scope,{signal})=>{
   const record=await readCurrentLaunchRecord(scope,{signal});
   return record?.verified===true&&record.current===true&&record.releasePacketSha256===packetHash&&record.manifestSha256===commercialManifestFingerprint(manifest)&&record.origin===origin&&record.sourceSha===sourceSha&&record.deploymentId===scope.deploymentId&&record.deploymentProvider===c.deployment_provider&&record.exactLaunchRecord===scope.evidence.exactLaunchRecord&&record.coreCapabilityBindings===scope.evidence.coreCapabilityBindings&&record.merchantAccountId===scope.merchantAccountId&&record.provider==='RAZORPAY'&&record.service==='PICKUP'&&record.paymentMethod==='ONLINE'&&Number.isSafeInteger(record.validUntilMs)&&record.validUntilMs>clock();
  }}});
  if(!await binding())fail();
  return {configurationVerified:true,activationEnabled:false,productionReady:false,blocker:'LIVE_PREFLIGHT_ONLY_REQUIRES_ENFORCED_SCOPE_GATE'};
 }catch{return unavailable();}
}
