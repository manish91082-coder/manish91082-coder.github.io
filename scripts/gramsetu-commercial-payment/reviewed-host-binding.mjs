/** Server-only exact candidate binding. Verification, not approval issuance. */
import {createHash, createPublicKey, verify} from 'node:crypto';
import {reviewedNeonJwtClaims} from './neon-auth.mjs';

export const REVIEWED_CANDIDATE = 'REVIEWED_PAYMENT_CANDIDATE';
export const CHECKOUT_SCRIPT_SOURCE = 'https://checkout.razorpay.com/v1/checkout.js';
export const CHECKOUT_FRAME_ORIGIN = 'https://api.razorpay.com';
const HEX=/^[a-f0-9]{64}$/;
const ACCOUNT=/^acc_[A-Za-z0-9]{2,96}$/;
const REVIEWER=/^[A-Za-z0-9][A-Za-z0-9_.-]{2,100}$/;
const LIVE_DEPLOYMENT=/^(?:dpl_[A-Za-z0-9]+|cfw_[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;
const DEPLOYMENT=/^(?:dpl|worker|host|release)_[A-Za-z0-9][A-Za-z0-9_.-]{3,99}$/;
const MAX_GRANT_MS=24*60*60*1000;
const utf8=new TextDecoder('utf-8',{fatal:true});
const sha=b=>createHash('sha256').update(b).digest('hex');
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export function canonicalCommercialJSON(value){
 if(value===null||typeof value==='string'||typeof value==='boolean'||Number.isSafeInteger(value))return JSON.stringify(value);
 if(Array.isArray(value))return '['+value.map(canonicalCommercialJSON).join(',')+']';
 if(value&&Object.getPrototypeOf(value)===Object.prototype)return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonicalCommercialJSON(value[k])).join(',')+'}';
 throw Error('commercial_host_binding_invalid');
}
export const commercialManifestFingerprint=m=>sha(canonicalCommercialJSON(m));
export const commercialApprovalMessage=(scope,{role,reviewerId,approvedAtMs})=>Buffer.from(canonicalCommercialJSON({domain:'gramsetu.commercial-host.approval.v1',scope,role,reviewerId,approvedAtMs}));
const keyProfile=key=>{const k=key?.type==='public'?key:createPublicKey(key);if(k.asymmetricKeyType!=='ed25519')throw Error('commercial_host_binding_invalid');return {k,fp:sha(k.export({type:'spki',format:'der'}))};};
function dbEndpoint(value,service,suffix){
 const u=new URL(value);
 const host=new RegExp('^(ep-[a-z0-9-]+)\\.'+service+'\\.((?:c-[0-9]+\\.)?[a-z0-9-]+)\\.aws\\.neon\\.tech$').exec(u.hostname);
 if(u.protocol!=='https:'||!host||!new RegExp('^/[a-zA-Z0-9_-]+/'+suffix+'$').test(u.pathname)||u.username||u.password||u.port||u.hash||u.search||u.href!==value)throw Error('commercial_host_binding_invalid');
 return [host[1],host[2],u.pathname.split('/')[1]].join('/');
}
const manifestKeys=['mode','payment_mode','source_sha','origin','server_runtime_included','production_ready','parent_manifest_sha256','files'];
const scopeKeys=['manifestSha256','sourceSha','deploymentId','origin','mode','provider','merchantAccountId','keyId','dataApiUrl','authBaseUrl','authIssuer','authAudience','authCookieName','createdAtMs','expiresAtMs','evidence'];
const testEvidence=['protectedHostQa','restrictedRoleQa','sandboxMerchantReview'];
const liveEvidence=['protectedHostQa','restrictedRoleQa','providerSandboxQa','completeReleasePacket','merchantAndBusinessReview','operatorReadiness','coreCapabilityBindings','exactLaunchRecord'];
async function checkLiveCurrent(read, scope){
 const controller=new AbortController();
 let timer;
 const deadline=new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(false);},1500);});
 try{return await Promise.race([Promise.resolve().then(()=>read(scope,{signal:controller.signal})),deadline])===true;}
 finally{clearTimeout(timer);}
}

/**
 * environment.deploymentId must be obtained from the trusted host deployment,
 * never a request field or manifest. verifyLiveStillApproved is a private,
 * read-only revocation/launch-record check (false/error means deny). The
 * existing SQL provider gate remains independently required for every event.
 */
export function createReviewedHostBinding({manifest,origin,sourceSha,privateConfig,guard,readAsset,clock=Date.now}){
 const fail=()=>{throw Error('commercial_host_binding_invalid');};
 if(!exact(manifest,manifestKeys)||manifest.mode!==REVIEWED_CANDIDATE||manifest.production_ready!==false||manifest.server_runtime_included!==false||!HEX.test(manifest.parent_manifest_sha256)||typeof readAsset!=='function')fail();
 if(!exact(guard,['deploymentId','scope','approvals','trustedReviewers','verifyLiveStillApproved']))fail();
 const {scope,approvals,trustedReviewers,verifyLiveStillApproved}=guard;
 const mode=manifest.payment_mode, pay=privateConfig?.payment, auth=privateConfig?.auth;
 if(!['test','live'].includes(mode)||!exact(scope,scopeKeys)||!(mode==='live'?LIVE_DEPLOYMENT:DEPLOYMENT).test(guard.deploymentId)||scope.deploymentId!==guard.deploymentId||scope.origin!==origin||manifest.origin!==origin||scope.sourceSha!==sourceSha||scope.manifestSha256!==commercialManifestFingerprint(manifest)||scope.mode!==mode||scope.provider!=='RAZORPAY')fail();
 if(privateConfig.allowedOrigin!==origin||privateConfig.mode!==mode||privateConfig.authProxyEnabled!==true||privateConfig.paymentEnabled!==true||pay?.mode!==mode||!ACCOUNT.test(pay.accountId||'')||scope.merchantAccountId!==pay.accountId||scope.keyId!==pay.keyId||!new RegExp('^rzp_'+mode+'_[A-Za-z0-9]{4,96}$').test(pay.keyId||'')||(mode==='test'?(pay.allowTest!==true||pay.allowLive===true):(pay.allowLive!==true||pay.allowTest===true)))fail();
 if(scope.dataApiUrl!==privateConfig.dataApiUrl||scope.authBaseUrl!==auth?.baseUrl||scope.authIssuer!==auth?.issuer||scope.authAudience!==auth?.audience||scope.authCookieName!==auth?.cookieName||!scope.authCookieName||!reviewedNeonJwtClaims(scope.authBaseUrl,scope.authIssuer,scope.authAudience)||dbEndpoint(scope.dataApiUrl,'apirest','rest/v1')!==dbEndpoint(scope.authBaseUrl,'neonauth','auth'))fail();
 const created=scope.createdAtMs,expires=scope.expiresAtMs,now=clock();
 if(![created,expires,now].every(Number.isSafeInteger)||created>now||expires<=now||expires<=created||expires-created>MAX_GRANT_MS)fail();
 if(!exact(scope.evidence,mode==='test'?testEvidence:liveEvidence)||!Object.values(scope.evidence).every(x=>typeof x==='string'&&HEX.test(x))||new Set(Object.values(scope.evidence)).size!==Object.keys(scope.evidence).length)fail();
 const roles=mode==='test'?['TEST_TECH']:['TECH','OPERATIONS','OWNER'];
 if(mode==='live'&&typeof verifyLiveStillApproved!=='function')fail();
 if(!Array.isArray(approvals)||approvals.length!==roles.length||!exact(trustedReviewers,roles))fail();
 const usedRoles=new Set(),usedReviewers=new Set(),usedKeys=new Set(),reviewTimes=new Map();
 for(const a of approvals){
  if(!exact(a,['role','reviewerId','approvedAtMs','signature'])||!roles.includes(a.role)||usedRoles.has(a.role)||typeof a.reviewerId!=='string'||!REVIEWER.test(a.reviewerId)||usedReviewers.has(a.reviewerId.toLowerCase())||!Number.isSafeInteger(a.approvedAtMs)||a.approvedAtMs<created||a.approvedAtMs>now||typeof a.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(a.signature))fail();
  const t=trustedReviewers[a.role];
  if(!exact(t,['reviewerId','key'])||a.reviewerId!==t.reviewerId)fail();
  const {k,fp}=keyProfile(t.key);
  if(usedKeys.has(fp)||!verify(null,commercialApprovalMessage(scope,a),k,Buffer.from(a.signature,'base64url')))fail();
  usedKeys.add(fp);usedRoles.add(a.role);usedReviewers.add(a.reviewerId.toLowerCase());reviewTimes.set(a.role,a.approvedAtMs);
 }
 if(mode==='live'&&(reviewTimes.get('OWNER')<reviewTimes.get('TECH')||reviewTimes.get('OWNER')<reviewTimes.get('OPERATIONS')))fail();
 const scopeSnapshot=Object.freeze({...scope,evidence:Object.freeze({...scope.evidence})});
 const expectedBuildSha=manifest.files['city-commercial-build.js'];
 let buildVerified=false;
 return async()=>{
  try{
   const current=clock();
   if(!Number.isSafeInteger(current)||current<created||current>=expires)return false;
   if(mode==='live'&&!await checkLiveCurrent(verifyLiveStillApproved,scopeSnapshot))return false;
   if(!buildVerified){
    const b=await readAsset('city-commercial-build.js');
    if(!(b instanceof Uint8Array)||b.byteLength>512000||sha(b)!==expectedBuildSha)return false;
    const match=/^export const CITY_COMMERCIAL_BUILD = (\{[^\n]+\});\n?$/.exec(utf8.decode(b));
    if(!match)return false;
    const cfg=JSON.parse(match[1]);
    if(cfg.enabled!==true||cfg.sourceSha!==sourceSha||cfg.origin!==origin||cfg.mode!==mode||cfg.authMode!=='same_origin'||cfg.authUrl!==origin+'/api/gramsetu/auth'||cfg.anonymousAuthUrl!==scopeSnapshot.authBaseUrl||cfg.dataApiUrl!==scopeSnapshot.dataApiUrl||cfg.paymentEnabled!==true)return false;
    buildVerified=true;
   }
   return true;
  }catch{return false;}
 };
}
