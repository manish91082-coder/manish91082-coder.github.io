/** Trusted Fetch deployment entry. No deploy, default URLs, provider calls or secrets on import.
 * Works with Node Fetch or Workers' compatible static and conditional object bindings. */
import {createHash} from 'node:crypto';
import {createCommercialHostHandler,createRestrictedCommittedRunner} from './host-adapter.mjs';
const SHA=/^[a-f0-9]{64}$/,COMMIT=/^[a-f0-9]{40}$/;
const ID='[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
const evidenceKey=new RegExp('^catalogue-evidence/'+ID+'/[A-Za-z0-9_-]{1,100}$');
const uploadKey=new RegExp('^private-evidence-intake/'+ID+'$');
const publicKey=new RegExp('^commercial-public/'+ID+'/[a-f0-9]{64}\\.(?:webp|png|jpg|jpeg)$');
const hash=b=>createHash('sha256').update(b).digest('hex');
const fail=()=>{throw Error('commercial_deployment_configuration_invalid');};
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const readJson=(s,max)=>{if(typeof s!=='string'||Buffer.byteLength(s)>max)fail();return JSON.parse(s);};
const generic=()=>new Response(JSON.stringify({error:'commercial_deployment_unavailable'}),{status:503,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const bytesMax=8*1024*1024;
async function boundedBody(body,max,knownSize=null){
 if(!Number.isSafeInteger(max)||max<1||max>bytesMax||!body?.getReader)fail();
 if(knownSize!==null&&(!Number.isSafeInteger(knownSize)||knownSize<0||knownSize>max))fail();
 const reader=body.getReader();const chunks=[];let length=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(!(value instanceof Uint8Array)||length+value.byteLength>max){await reader.cancel();fail();}chunks.push(value);length+=value.byteLength;}}
 finally{reader.releaseLock();}
 if(knownSize!==null&&knownSize!==length)fail();
 return Buffer.concat(chunks,length);
}
/** Conditional immutable upload. Separate R2-shaped private binding required; never browser-accessible. */
export function createCommercialObjectPort(bucket,role){
 const pattern=role==='evidence'?evidenceKey:role==='media'?publicKey:role==='intake'?uploadKey:null;
 if(!pattern||typeof bucket?.get!=='function'||role==='intake'&&typeof bucket?.put!=='function')fail();
 const valid=k=>{if(typeof k!=='string'||!pattern.test(k))fail();};
 const getBytes=async(key,maxBytes)=>{
  valid(key);if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>bytesMax)fail();
  const o=await bucket.get(key);if(!o||!Number.isSafeInteger(o.size)||o.size>maxBytes||o.size<=0){try{await o?.body?.cancel();}catch{}fail();}
  return boundedBody(o.body,maxBytes,o.size);
 };
 if(role!=='intake')return Object.freeze({getBytes});
 return Object.freeze({getBytes,async putIfAbsent(key,value,meta){
  valid(key);
  if(!(value instanceof Uint8Array)||value.byteLength<1||value.byteLength>bytesMax||!exact(meta,['mimeType','sha256','byteCount','private'])||meta.private!==true||value.byteLength!==meta.byteCount||!SHA.test(meta.sha256)||hash(value)!==meta.sha256||!['image/png','image/jpeg','image/webp','application/pdf','text/plain'].includes(meta.mimeType))fail();
  // R2 documented conditional create only; null means preexisting and caller rereads bytes.
  // No unconditional writes, overwrite, list, delete or public URL generation.
  const stored=await bucket.put(key,value,{onlyIf:new Headers({'If-None-Match':'*'}),httpMetadata:{contentType:meta.mimeType},customMetadata:{sha256:meta.sha256,scope:'private'}});
  if(stored===null)return {status:'EXISTS'};
  if(!stored||stored.size!==value.byteLength)fail();
  return {status:'STORED'};
 }});
}
function staticPort(assets,origin,manifest){
 if(typeof assets?.fetch!=='function')fail();
 return async name=>{
  if(typeof name!=='string'||!Object.hasOwn(manifest.files,name)||!/^([a-zA-Z0-9_.-]+|commercial-artifacts\/[a-f0-9]{64}\.txt)$/.test(name)||name==='.'||name==='..')fail();
  const u=new URL('/gramsetu/marketplace/'+name,origin);
  const r=await assets.fetch(new Request(u,{method:'GET',redirect:'error'}));
  if(!r||r.status!==200||r.redirected)fail();
  const n=r.headers.get('content-length');if(n!==null&&!/^\d{1,9}$/.test(n))fail();
  return boundedBody(r.body,5*1024*1024,n===null?null:Number(n));
 };
}
/** No active runtime unless an explicit TEST-only private configuration was supplied.
 * env is a host binding, never from request. The observed version identifier comes
 * from the platform metadata, not URI/header/manifest. Live stays unsupported here. */
export function createCommercialDeploymentEntry({env={},observedDeploymentId,neon,authFetch,providerFetch}={}){
 try{
  const raw=env.GRAMSETU_MANIFEST_JSON;
  if(typeof raw!=='string'||!SHA.test(env.GRAMSETU_MANIFEST_SHA256||'')||hash(raw)!==env.GRAMSETU_MANIFEST_SHA256)fail();
  const manifest=readJson(raw,256000), cfg=readJson(env.GRAMSETU_PRIVATE_RUNTIME_JSON,256000);
  if(!exact(cfg,['origin','sourceSha','deploymentId','testModeAuthorized','privateConfig','roles','reviewedBinding'])||typeof observedDeploymentId!=='string'||cfg.deploymentId!==observedDeploymentId||!COMMIT.test(cfg.sourceSha)||manifest.source_sha!==cfg.sourceSha||new URL(cfg.origin).origin!==cfg.origin||!cfg.origin.startsWith('https://'))fail();
  if(manifest.mode==='CLOSED'){
   if(cfg.testModeAuthorized!==false||cfg.reviewedBinding!==null||!exact(cfg.roles,[])||!exact(cfg.privateConfig,[]))fail();
   return createCommercialHostHandler({manifest,origin:cfg.origin,sourceSha:cfg.sourceSha,readAsset:staticPort(env.ASSETS,cfg.origin,manifest)});
  }
  const pc=cfg.privateConfig, reviewed=manifest.mode==='REVIEWED_PAYMENT_CANDIDATE';
  if(!['PROTECTED_TEST','REVIEWED_PAYMENT_CANDIDATE'].includes(manifest.mode)||cfg.testModeAuthorized!==true||pc?.mode!=='test'||pc.allowedOrigin!==cfg.origin||pc.authProxyEnabled!==true||manifest.origin!==cfg.origin||manifest.production_ready!==false||typeof neon!=='function'||typeof authFetch!=='function')fail();
  if(reviewed?(manifest.payment_mode!=='test'||pc.paymentEnabled!==true||pc.payment?.mode!=='test'||pc.payment?.allowLive===true||typeof providerFetch!=='function'):(pc.paymentEnabled===true||pc.payment!==undefined||cfg.reviewedBinding!==null))fail();
  const mandatory=['rate',...(reviewed?['payment']:[]),...(pc.pickupReauthVerified===true?['reauth']:[]),...(pc.privateEvidenceVerified===true?['evidence']:[]),...(pc.publicMediaVerified===true?['media']:[]),...(pc.privateEvidenceIntakeVerified===true?['intake']:[])];
  if(!exact(cfg.roles,mandatory))fail();
  const db=new URL(pc.dataApiUrl);const expectedHost=db.hostname.replace('.apirest.','.'),expectedDatabase=db.pathname.split('/')[1];
  const names=new Set(),runners={};
  for(const role of mandatory){
   const r=cfg.roles[role];if(!exact(r,['connectionString','expected','roleVerified','reviewEvidenceSha256'])||r.roleVerified!==true||!SHA.test(r.reviewEvidenceSha256)||r.expected.hostname!==expectedHost||r.expected.database!==expectedDatabase||names.has(r.expected.login))fail();
   names.add(r.expected.login);
   runners[role+'RunCommitted']=createRestrictedCommittedRunner({role,connectionString:r.connectionString,expected:r.expected,neon,roleVerified:true});
  }
  const ports={};
  for(const [role,binding] of [['evidence','PRIVATE_REVIEW_OBJECTS'],['media','APPROVED_MEDIA_OBJECTS'],['intake','PRIVATE_INTAKE_OBJECTS']])if(mandatory.includes(role))ports[role==='media'?'publicMediaStorage':role==='evidence'?'evidenceStorage':'intakeStorage']=createCommercialObjectPort(env[binding],role);
  const buckets=['PRIVATE_REVIEW_OBJECTS','APPROVED_MEDIA_OBJECTS','PRIVATE_INTAKE_OBJECTS'].map(k=>env[k]).filter(Boolean);if(new Set(buckets).size!==buckets.length)fail();
  let reviewedGuard;
  if(reviewed){if(!exact(cfg.reviewedBinding,['scope','approvals','trustedReviewers']))fail();reviewedGuard={...cfg.reviewedBinding,deploymentId:observedDeploymentId,verifyLiveStillApproved:null};}
  return createCommercialHostHandler({manifest,origin:cfg.origin,sourceSha:cfg.sourceSha,readAsset:staticPort(env.ASSETS,cfg.origin,manifest),privateConfig:pc,reviewedGuard,authFetch,providerFetch,...runners,...ports});
 }catch{return async()=>generic();}
}
export {staticPort as createCommercialExactStaticPort};
