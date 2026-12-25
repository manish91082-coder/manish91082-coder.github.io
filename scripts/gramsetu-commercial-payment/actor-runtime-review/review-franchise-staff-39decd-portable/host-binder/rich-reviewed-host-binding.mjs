/* REVIEW ONLY. Exact default-closed rich archive -> TEST candidate; no host deployment. */
import {createHash,createPublicKey,verify} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {validateRichTextApproval} from './rich-text-deployment.mjs';
const SHA=/^[a-f0-9]{64}$/,SOURCE='39decd8fe7eca5fa67db680830ea5000cacdbf33';
const CLOSED='1a7b80764dc362d9cb1092e5f133789106aa865fd9ca69f0989e09b6483c7f7f';
const pins={'scripts/gramsetu-commercial-payment/reviewed-host-binding.mjs': 'b577d9a9c0fba1224eeda662d51c9b826444446225b2819af89082df83d55586', 'gramsetu/marketplace/village-city-browser-bridge-v8.mjs': '2265e2eddbbb09f4351634a60c9111f9aea740ab9480fdc58d488288567d80e8', 'gramsetu/marketplace/rich-shell-binding-v8.mjs': '4674ef8ff211e10dfc68e6581e5370bb0b96e066aa1da70bd1a54237611749d5', 'scripts/package_gramsetu_rich_city_closed_v5_1.py': '9d3ac8ec250961a294d07cb68c5b52d56a24872c366c72888d0ca22d6a78141e', 'scripts/rich-city-closed-source-allowlist-v5-1.json': '4172a7f03a14e3df5f7ed826b8e59b76d8e78568b3bcd46c8f3b09709122ba01', 'gramsetu/marketplace/rich-city-shell.js': '94616d15842f509dcb80dc8be4ee2d8aa80e87a7db6b1f6e0cda0ec833d30612', 'gramsetu/marketplace/city-franchise-title-test.js': 'be74486c05a2ee5191591fe9c0c52e2d6584e547399148ced0d26c6f5f0f983f'};
const hash=b=>createHash('sha256').update(b).digest('hex'),need=x=>{if(!x)throw Error('GS_RICH_HOST_CLOSED')};
const exact=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===k.length&&k.every(n=>Object.hasOwn(x,n));
const originOk=x=>{try{const u=new URL(x);return u.protocol==='https:'&&u.origin===x&&!u.username&&!u.password}catch{return false}};
const utf8=new TextDecoder('utf-8',{fatal:true});
const closedResult=()=>Object.freeze({enabled:false,verify:async()=>false,admit:async()=>false,paymentAdmission:async()=>false,approvedTextAdmission:async()=>false,guestCollectionAdmission:async()=>false,localPaymentUiAdmission:async()=>false,complaintPhotoUiAdmission:async()=>false,slotReplacementUiAdmission:async()=>false,titleUiAdmission:async()=>false});
const deadline=(ms,max)=>{need(Number.isSafeInteger(ms)&&ms>=1&&ms<=max);return ms};
const bound=async(fn,ms=1500,parent)=>{
 const c=new AbortController();let timer,stop;const abort=()=>{c.abort();stop?.(false)};
 if(parent?.aborted)return false;parent?.addEventListener('abort',abort,{once:true});
 try{return await Promise.race([new Promise(r=>{stop=r;timer=setTimeout(abort,ms)}),Promise.resolve().then(()=>{if(c.signal.aborted)return false;return fn(c.signal)})]);}
 finally{clearTimeout(timer);parent?.removeEventListener('abort',abort)}
};
const routeKeys=['guest','private','operations','auth','payment','packet','aftercare','refundStatus'];
const scopeKeys=['version','sourceSha','origin','deploymentId','mode','closedManifestSha256','artifactManifestSha256','routeManifestSha256','paymentApprovalSha256','createdAtMs','expiresAtMs','evidence'];
const reviewRoles=['TEST_TECH','TEST_OPERATIONS'];
const prepared=new WeakSet();
async function checkedModules(root){
 // root is a trusted immutable local source directory, not an HTTP/remote resolver
 // or user-selected path. Filesystem and import are bounded in aggregate;
 // dynamic import itself is not cancellable and must only load trusted source.
 const result=await bound(async signal=>{
  for(const [p,h] of Object.entries(pins)){need(!signal.aborted);need(hash(await readFile(resolve(root,p),{signal}))===h)}
  const load=async p=>{need(!signal.aborted);return import(pathToFileURL(resolve(root,p)).href)};
  return {signer:await load('scripts/gramsetu-commercial-payment/reviewed-host-binding.mjs'),bridge:await load('gramsetu/marketplace/village-city-browser-bridge-v8.mjs'),binding:await load('gramsetu/marketplace/rich-shell-binding-v8.mjs')};
 },5000);need(result);return result;
}
/* Read the exact deterministic archive members, including original closed bytes.
   The resulting candidate bytes differ only in RICH_CITY_BUILD; legacy, operational,
   all other flags and closed CSP remain unmodified. This is not a deployable archive. */
export async function prepareRichTestArtifact({sourceRoot,readClosedAsset,routeManifestJson,origin,paymentApprovalSha256=null,closedAssetDeadlineMs=10000,opsTextApproval=null,collectionApproval=null,aftercareApproval=null,refundUiApproval=null,localPaymentUiApproval=null,complaintPhotoUiApproval=null,slotReplacementUiApproval=null,titleUiApproval=null}){
 const {signer,bridge}=await checkedModules(sourceRoot);
 need(originOk(origin)&&typeof routeManifestJson==='string'&&Buffer.byteLength(routeManifestJson)<=65536&&typeof readClosedAsset==='function');
 deadline(closedAssetDeadlineMs,10000);const reviewedBytes=await bound(async signal=>{
 const closedBytes=await readClosedAsset('review-manifest.json',{signal});need(!signal.aborted);need(closedBytes instanceof Uint8Array&&hash(closedBytes)===CLOSED);
 const closed=JSON.parse(utf8.decode(closedBytes));need(closed.source_sha===SOURCE&&closed.mode==='DEFAULT_CLOSED_REVIEW'&&closed.deployable===false&&closed.production_ready===false&&closed.server_runtime_included===false);
 const assets=new Map();
 for(const [name,expected] of Object.entries(closed.files)){need(!signal.aborted&&/^[a-zA-Z0-9_.-]+$/.test(name)&&SHA.test(expected));const b=await readClosedAsset(name,{signal});need(!signal.aborted&&b instanceof Uint8Array&&b.byteLength>0&&b.byteLength<=6291456&&hash(b)===expected);assets.set(name,Buffer.from(b))}
 return assets;
 },closedAssetDeadlineMs);need(reviewedBytes);
 const m=JSON.parse(routeManifestJson);need(exact(m,['version','mode','origin','sourceSha','audience','reviewSha256','routes','offerArtifacts'])&&m.mode==='test'&&m.origin===origin&&m.sourceSha===SOURCE&&exact(m.routes,routeKeys));
 const payment=m.routes.payment;need(Array.isArray(payment)&&(payment.length===0?paymentApprovalSha256===null:m.audience==='full_synthetic'&&payment.length===3&&['session','checkout','status'].every(x=>payment.includes(x))&&SHA.test(paymentApprovalSha256||'')));
 const config=Object.freeze({enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha:SOURCE,authUrl:origin+'/api/gramsetu/auth',routeManifestJson,routeManifestSha256:hash(routeManifestJson)});
 // Canonical V8 contract validates entire route inventory and rejects broad/unknown routes. No fetch.
 await bridge.createVillageCityBrowserBridge({config,origin,fetchImpl:()=>{throw Error('unexpected_network')}});
 const checkedText=opsTextApproval===null?null:await validateRichTextApproval({sourceRoot,config,approval:opsTextApproval});
 const checkedCollection=collectionApproval===null?null:(()=>{const a=collectionApproval;need(exact(a,['version','mode','sourceSha','origin','routeReviewSha256','uiReviewSha256','route'])&&a.version==='GS_RICH_COLLECTION_UI_V1'&&a.mode==='test'&&a.sourceSha===SOURCE&&a.origin===origin&&SHA.test(a.routeReviewSha256)&&SHA.test(a.uiReviewSha256)&&a.route==='list_city_commercial_pickup_collection_page');return Object.freeze({...a})})();
 const checkedGroup=(a,version,field,allowed)=>{if(a===null)return null;need(exact(a,['version','mode','sourceSha','routeManifestSha256','uiReviewSha256',field])&&a.version===version&&a.mode==='test'&&a.sourceSha===SOURCE&&a.routeManifestSha256===config.routeManifestSha256&&SHA.test(a.uiReviewSha256)&&m.audience==='full_synthetic'&&Array.isArray(a[field])&&a[field].length>0&&new Set(a[field]).size===a[field].length&&a[field].every(x=>allowed.includes(x)));return Object.freeze({...a,[field]:Object.freeze([...a[field]])})};
 const checkedCare=checkedGroup(aftercareApproval,'GS_RICH_AFTERCARE_UI_V1','groups',['receipt','buyerSupportRead','buyerSupportWrite','staffSupportRead','staffSupportWrite','buyerReturnRead','returnStaffRead','counterRead','counterProof','sellerPickupAccept','sellerPickupPack','returnStaffReview','returnStaffReceive','opsSupportRead','opsSupportAssign']);
 const checkedRefund=checkedGroup(refundUiApproval,'GS_RICH_REFUND_UI_V1','roles',['owner','finance']);
 const checkedLocalPay=localPaymentUiApproval===null?null:(()=>{const a=localPaymentUiApproval;need(exact(a,['version','mode','origin','sourceSha','routeManifestSha256','reviewSha256'])&&a.version==='GS_RICH_LOCAL_TEST_PAYMENT_UI_V1'&&a.mode==='test'&&a.origin===origin&&/^https:\/\/[a-z0-9-]+\.invalid$/.test(origin)&&a.sourceSha===SOURCE&&a.routeManifestSha256===config.routeManifestSha256&&SHA.test(a.reviewSha256)&&m.audience==='full_synthetic'&&payment.length===3&&paymentApprovalSha256!==null);return Object.freeze({...a})})();
 const checkedPhoto=complaintPhotoUiApproval===null?null:(()=>{const a=complaintPhotoUiApproval;need(exact(a,['version','mode','origin','sourceSha','routeManifestSha256','reviewSha256'])&&a.version==='GS_RICH_COMPLAINT_PHOTO_UI_V1'&&a.mode==='test'&&a.origin===origin&&/^https:\/\/[a-z0-9-]+\.invalid$/.test(origin)&&a.sourceSha===SOURCE&&a.routeManifestSha256===config.routeManifestSha256&&SHA.test(a.reviewSha256)&&m.audience==='full_synthetic'&&checkedCare?.groups.includes('buyerSupportRead')&&checkedCare.groups.includes('staffSupportRead'));return Object.freeze({...a})})();
 const checkedSlot=slotReplacementUiApproval===null?null:(()=>{const a=slotReplacementUiApproval;need(exact(a,['version','mode','origin','sourceSha','routeManifestSha256','reviewSha256'])&&a.version==='GS_RICH_SLOT_REPLACEMENT_UI_V1'&&a.mode==='test'&&a.origin===origin&&/^https:\/\/[a-z0-9-]+\.invalid$/.test(origin)&&a.sourceSha===SOURCE&&a.routeManifestSha256===config.routeManifestSha256&&SHA.test(a.reviewSha256)&&m.audience==='full_synthetic'&&m.routes.private.includes('list_my_city_commercial_orders')&&m.routes.auth.includes('session'));return Object.freeze({...a})})();
 const checkedTitle=titleUiApproval===null?null:(()=>{const a=titleUiApproval;need(exact(a,['version','mode','origin','sourceSha','routeManifestSha256','reviewSha256'])&&a.version==='GS_RICH_FRANCHISE_TITLE_UI_V2'&&a.mode==='test'&&a.origin===origin&&/^https:\/\/[a-z0-9-]+\.invalid$/.test(origin)&&a.sourceSha===SOURCE&&a.routeManifestSha256===config.routeManifestSha256&&SHA.test(a.reviewSha256)&&m.audience==='full_synthetic'&&m.routes.auth.includes('session'));return Object.freeze({...a})})();
 const assets=reviewedBytes;
 const build=utf8.decode(assets.get('rich-city-build.js'));need((build.match(/^export const RICH_CITY_BUILD=null;$/gm)||[]).length===1);
 let compiled=build.replace(/^export const RICH_CITY_BUILD=null;$/m,'export const RICH_CITY_BUILD='+JSON.stringify(config)+';');
 if(checkedText){need((compiled.match(/^export const RICH_CITY_OPS_UI_BUILD=null;$/gm)||[]).length===1);compiled=compiled.replace(/^export const RICH_CITY_OPS_UI_BUILD=null;$/m,'export const RICH_CITY_OPS_UI_BUILD='+JSON.stringify(checkedText)+';');}
 if(checkedCollection){need((compiled.match(/^export const RICH_CITY_COLLECTION_UI_BUILD=null;$/gm)||[]).length===1);compiled=compiled.replace(/^export const RICH_CITY_COLLECTION_UI_BUILD=null;$/m,'export const RICH_CITY_COLLECTION_UI_BUILD='+JSON.stringify(checkedCollection)+';');}
 for(const [name,a] of [['RICH_CITY_AFTERCARE_UI_BUILD',checkedCare],['RICH_CITY_REFUND_UI_BUILD',checkedRefund],['RICH_CITY_LOCAL_TEST_PAYMENT_UI_BUILD',checkedLocalPay],['RICH_CITY_COMPLAINT_PHOTO_UI_BUILD',checkedPhoto],['RICH_CITY_SLOT_REPLACEMENT_UI_BUILD',checkedSlot],['RICH_CITY_FRANCHISE_TITLE_UI_BUILD',checkedTitle]])if(a){const re=new RegExp('^export const '+name+'=null;$','gm');need((compiled.match(re)||[]).length===1);compiled=compiled.replace(re,'export const '+name+'='+JSON.stringify(a)+';');}
 assets.set('rich-city-build.js',Buffer.from(compiled));
 const manifest={version:'GS_RICH_HOST_TEST_ARTIFACT_V1',mode:'test',sourceSha:SOURCE,origin,closedManifestSha256:CLOSED,routeManifestSha256:config.routeManifestSha256,paymentApprovalSha256,...(checkedText?{approvedTextManifestSha256:checkedText.artifactConfig.manifestSha256}:{}),...(checkedCollection?{collectionUiSha256:signer.commercialManifestFingerprint(checkedCollection)}:{}),...(checkedCare?{aftercareUiSha256:signer.commercialManifestFingerprint(checkedCare)}:{}),...(checkedRefund?{refundUiSha256:signer.commercialManifestFingerprint(checkedRefund)}:{}),...(checkedLocalPay?{localPaymentUiSha256:signer.commercialManifestFingerprint(checkedLocalPay)}:{}),...(checkedPhoto?{complaintPhotoUiSha256:signer.commercialManifestFingerprint(checkedPhoto)}:{}),...(checkedSlot?{slotReplacementUiSha256:signer.commercialManifestFingerprint(checkedSlot)}:{}),...(checkedTitle?{titleUiSha256:signer.commercialManifestFingerprint(checkedTitle)}:{}),productionReady:false,deployable:false,files:Object.fromEntries([...assets].map(([n,b])=>[n,hash(b)]))};
 const result=Object.freeze({manifest:Object.freeze({...manifest,files:Object.freeze(manifest.files)}),manifestSha256:signer.commercialManifestFingerprint(manifest),config,...(checkedText?{opsTextApproval:checkedText}:{}),...(checkedCollection?{collectionApproval:checkedCollection}:{}),...(checkedCare?{aftercareApproval:checkedCare}:{}),...(checkedRefund?{refundUiApproval:checkedRefund}:{}),...(checkedLocalPay?{localPaymentUiApproval:checkedLocalPay}:{}),...(checkedPhoto?{complaintPhotoUiApproval:checkedPhoto}:{}),...(checkedSlot?{slotReplacementUiApproval:checkedSlot}:{}),...(checkedTitle?{titleUiApproval:checkedTitle}:{}),readAsset:n=>assets.has(n)?Buffer.from(assets.get(n)):null});prepared.add(result);return result;
}
function pathFor(lane,n){return ({guest:'/api/gramsetu/rpc/guest/',private:'/api/gramsetu/rpc/private/',operations:'/api/gramsetu/ops/private/',auth:'/api/gramsetu/auth/',payment:'/api/gramsetu/payment/',aftercare:'/api/gramsetu/aftercare/private/',refundStatus:'/api/gramsetu/refund-status/'})[lane]+(lane==='refundStatus'?n.replace('-','/'):n)}
/* Runtime receives immutable trusted deployment facts, exact current approval read,
   and actual deployed bytes. Neither callback nor artifact independently proves a
   real host identity, DB role, merchant, or permission. */
export async function createRichReviewedHostBinding({enabled=false,sourceRoot,artifact,readDeployedAsset,listDeployedAssets,observedDeploymentId,observedOrigin,scope,approvals,trustedReviewers,verifyCurrentApproval,clock=Date.now,deployedAssetDeadlineMs=15000}={}){
 if(enabled!==true)return closedResult();
 try{
 const {signer}=await checkedModules(sourceRoot);
 need(exact(scope,scopeKeys)&&scope.version==='GS_RICH_TEST_HOST_APPROVAL_V1'&&scope.sourceSha===SOURCE&&scope.mode==='test'&&scope.closedManifestSha256===CLOSED&&originOk(observedOrigin)&&scope.origin===observedOrigin&&scope.deploymentId===observedDeploymentId&&/^(?:dpl|worker|host)_[A-Za-z0-9_.-]{4,100}$/.test(observedDeploymentId||'')&&typeof verifyCurrentApproval==='function'&&typeof readDeployedAsset==='function'&&typeof listDeployedAssets==='function');
 need(prepared.has(artifact));const manifest=artifact?.manifest,cfg=artifact?.config,now=clock();
 need(manifest?.origin===observedOrigin&&manifest.mode==='test'&&manifest.sourceSha===SOURCE&&manifest.productionReady===false&&manifest.deployable===false&&manifest.closedManifestSha256===CLOSED&&scope.artifactManifestSha256===signer.commercialManifestFingerprint(manifest)&&scope.routeManifestSha256===manifest.routeManifestSha256&&scope.routeManifestSha256===hash(cfg.routeManifestJson)&&scope.paymentApprovalSha256===manifest.paymentApprovalSha256&&cfg.origin===observedOrigin&&cfg.sourceSha===SOURCE&&cfg.mode==='test');
 need([scope.createdAtMs,scope.expiresAtMs,now].every(Number.isSafeInteger)&&scope.createdAtMs<=now&&now<scope.expiresAtMs&&scope.expiresAtMs-scope.createdAtMs<=86400000);
 need(exact(scope.evidence,['artifactReview','hostIsolation','cookieDisposalQa'])&&Object.values(scope.evidence).every(x=>SHA.test(x))&&new Set(Object.values(scope.evidence)).size===3&&Array.isArray(approvals)&&approvals.length===2&&exact(trustedReviewers,reviewRoles));
 const used=new Set(),reviewers=new Set(),roles=new Set();
 for(const a of approvals){need(exact(a,['role','reviewerId','approvedAtMs','signature'])&&reviewRoles.includes(a.role)&&!roles.has(a.role)&&/^[A-Za-z0-9_.-]{3,101}$/.test(a.reviewerId)&&!reviewers.has(a.reviewerId.toLowerCase())&&Number.isSafeInteger(a.approvedAtMs)&&a.approvedAtMs>=scope.createdAtMs&&a.approvedAtMs<=now&&/^[A-Za-z0-9_-]{86}$/.test(a.signature));
 const t=trustedReviewers[a.role];need(exact(t,['reviewerId','key'])&&t.reviewerId===a.reviewerId);const k=t.key?.type==='public'?t.key:createPublicKey(t.key);const fp=hash(k.export({type:'spki',format:'der'}));need(k.asymmetricKeyType==='ed25519'&&!used.has(fp)&&verify(null,signer.commercialApprovalMessage(scope,a),k,Buffer.from(a.signature,'base64url')));roles.add(a.role);used.add(fp);reviewers.add(a.reviewerId.toLowerCase());
 }
 const frozen=Object.freeze({...scope,evidence:Object.freeze({...scope.evidence})}),files=Object.freeze({...manifest.files});
 const current=async()=>{try{return clock()>=frozen.createdAtMs&&clock()<frozen.expiresAtMs&&await bound(signal=>verifyCurrentApproval(frozen,{signal}))===true&&clock()<frozen.expiresAtMs}catch{return false}};
 // A newly observed deployment must match every candidate asset exactly, no extra static members.
 deadline(deployedAssetDeadlineMs,15000);
 const inventoryVerified=await bound(async signal=>{
  const inventory=await listDeployedAssets({signal});need(!signal.aborted&&Array.isArray(inventory)&&new Set(inventory).size===inventory.length&&JSON.stringify([...inventory].sort())===JSON.stringify(Object.keys(files).sort()));
  for(const [name,h] of Object.entries(files)){need(!signal.aborted);const b=await readDeployedAsset(name,{signal});need(!signal.aborted&&b instanceof Uint8Array&&b.byteLength<=6291456&&hash(b)===h)}return true;
 },deployedAssetDeadlineMs);need(inventoryVerified===true);
 need(await current());
 const routes=JSON.parse(cfg.routeManifestJson).routes;
 const routeSet=new Set(routeKeys.filter(k=>k!=='payment'&&k!=='packet').flatMap(k=>routes[k].map(n=>pathFor(k,n))));if(routes.packet.includes('action'))routeSet.add('/api/gramsetu/ops/packet-action');
 const payments=new Set(routes.payment.map(n=>pathFor('payment',n)));if(payments.size)payments.add('/api/gramsetu/payment/webhook');
 // Text paths are separately admitted by exact content manifest; generic path
 // admission remains closed and the separate actor/policy handler is mandatory.
 const textSha=manifest.approvedTextManifestSha256??null;
 const validText=req=>{try{const u=new URL(req.url);return u.origin===frozen.origin&&!u.username&&!u.password&&!u.search&&!u.hash&&((req.method==='POST'&&/^\/api\/gramsetu\/ops\/artifacts\/text\/[a-f0-9]{64}$/.test(u.pathname))||(req.method==='GET'&&/^\/gramsetu\/marketplace\/commercial-artifacts\/[a-f0-9]{64}\.txt$/.test(u.pathname)))}catch{return false}};

 function validRequest(req){try{const u=new URL(req.url);return req.method==='POST'&&u.origin===frozen.origin&&!u.username&&!u.password&&!u.search&&!u.hash?u.pathname:null}catch{return null}}
 return Object.freeze({enabled:true,verify:current,admit:async req=>routeSet.has(validRequest(req))&&await current(),approvedTextAdmission:async(req,approvalDigest,artifactDigest)=>textSha!==null&&approvalDigest===textSha&&artifactDigest===frozen.artifactManifestSha256&&validText(req)&&await current(),guestCollectionAdmission:async(req,reviewSha)=>SHA.test(reviewSha||'')&&artifact.collectionApproval?.routeReviewSha256===reviewSha&&manifest.collectionUiSha256===signer.commercialManifestFingerprint(artifact.collectionApproval)&&validRequest(req)==='/api/gramsetu/rpc/guest/list_city_commercial_pickup_collection_page'&&await current(),localPaymentUiAdmission:async(req,approvalDigest)=>artifact.localPaymentUiApproval&&/^https:\/\/[a-z0-9-]+\.invalid$/.test(frozen.origin)&&approvalDigest===manifest.localPaymentUiSha256&&approvalDigest===signer.commercialManifestFingerprint(artifact.localPaymentUiApproval)&&validRequest(req)==='/api/gramsetu/local-test/payment-callback'&&await current(),complaintPhotoUiAdmission:async(req,approvalDigest)=>artifact.complaintPhotoUiApproval&&/^https:\/\/[a-z0-9-]+\.invalid$/.test(frozen.origin)&&approvalDigest===manifest.complaintPhotoUiSha256&&approvalDigest===signer.commercialManifestFingerprint(artifact.complaintPhotoUiApproval)&&/^\/api\/gramsetu\/local-test\/complaint-photo\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/(?:intent|list|read|upload\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(validRequest(req)||'')&&await current(),slotReplacementUiAdmission:async(req,approvalDigest)=>artifact.slotReplacementUiApproval&&/^https:\/\/[a-z0-9-]+\.invalid$/.test(frozen.origin)&&approvalDigest===manifest.slotReplacementUiSha256&&approvalDigest===signer.commercialManifestFingerprint(artifact.slotReplacementUiApproval)&&['/api/gramsetu/slot-replacement/read','/api/gramsetu/slot-replacement/apply'].includes(validRequest(req))&&await current(),titleUiAdmission:async(req,approvalDigest)=>artifact.titleUiApproval&&/^https:\/\/[a-z0-9-]+\.invalid$/.test(frozen.origin)&&approvalDigest===manifest.titleUiSha256&&approvalDigest===signer.commercialManifestFingerprint(artifact.titleUiApproval)&&/^\/api\/gramsetu\/local-test\/franchise-title\/(?:FINANCE\/(?:ADMIT|READ|ACK|CONFIRM_PAID_REVIEW)|OPS\/(?:ADMIT|READ|ACK|APPROVE_RETAIL|CONVERT_TITLE))$/.test(validRequest(req)||'')&&await current(),paymentAdmission:async(req,approvalDigest)=>frozen.paymentApprovalSha256!==null&&approvalDigest===frozen.paymentApprovalSha256&&payments.has(validRequest(req))&&await current()});
 }catch{return closedResult()}
}
/* Controlled browser binding using canonical V8 actor/cookie checks and mandatory
   view-disposal. The guard is a trusted same-build current admission read. */
export async function createScopedRichView({sourceRoot,config,origin,fetchImpl,verifyCurrent,onClearPrivate,clock=Date.now,fetchDeadlineMs=12000}){
 const {binding}=await checkedModules(sourceRoot);need(typeof verifyCurrent==='function'&&typeof onClearPrivate==='function'&&typeof fetchImpl==='function');deadline(fetchDeadlineMs,12000);
 const lifecycle=new AbortController();let disposed=false;const clear=reason=>{if(!disposed){disposed=true;lifecycle.abort();onClearPrivate(reason)}};
 const reviewCurrent=async()=>{try{return !disposed&&await bound(signal=>verifyCurrent({signal}),1500,lifecycle.signal)===true&&!disposed}catch{return false}};
 const guardedFetch=async(url,opts)=>{
  try{
   const u=new URL(url);need(opts?.method==='POST'&&u.origin===origin&&!u.username&&!u.password&&!u.search&&!u.hash);
   // Terms/artifact GET requires independently reviewed content-addressed host route.
   need(await reviewCurrent());const parent=opts.signal?AbortSignal.any([opts.signal,lifecycle.signal]):lifecycle.signal;
   const r=await bound(async signal=>{
    const raw=await fetchImpl(url,{...opts,signal});need(!signal.aborted&&raw&&!raw.redirected&&raw.url===url&&raw.body);
    // Retain the canonical Response metadata; buffer only bounded JSON response
    // bytes so a stalled or noncooperative body cannot escape this deadline.
    const reader=raw.body.getReader(),chunks=[];let size=0;const cancel=()=>{void reader.cancel().catch(()=>{})};signal.addEventListener('abort',cancel,{once:true});
    try{for(;;){need(!signal.aborted);const {done,value}=await reader.read();need(!signal.aborted);if(done)break;size+=value.byteLength;need(size<=98304);chunks.push(Buffer.from(value))}}
    finally{signal.removeEventListener('abort',cancel);if(signal.aborted||size>98304)cancel();reader.releaseLock()}
    const response=new Response(Buffer.concat(chunks),{status:raw.status,statusText:raw.statusText,headers:raw.headers});Object.defineProperty(response,'url',{value:raw.url});return response;
   },fetchDeadlineMs,parent);
   need(r&&!parent.aborted&&await reviewCurrent()&&!parent.aborted);return r;
  }catch{clear('host_review_closed');throw Error('GS_RICH_HOST_CLOSED')}
 };
 // Actor changes are handled by canonical binding generations. On sign-out/denial
 // or host revocation, require a completely fresh wrapper before mounting again.
 const b=await binding.createRichShellBinding({config,origin,clock,fetchImpl:guardedFetch,onClearPrivate:reason=>{onClearPrivate(reason);if(reason==='private_request_denied'){disposed=true;lifecycle.abort()}}});
 return Object.freeze({bind:async()=>{if(!await reviewCurrent()){clear('host_review_closed');need(false)}const result=await b.bind();need(!disposed);return result},dispose:()=>clear('review_disposed')});
}
