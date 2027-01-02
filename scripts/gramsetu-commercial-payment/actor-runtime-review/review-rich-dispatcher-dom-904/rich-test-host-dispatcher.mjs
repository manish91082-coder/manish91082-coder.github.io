/** Review-only, protected TEST host request composition. Never a deployment. */
import{createHash}from'node:crypto';import{createPinnedRefundDiscoveryConnect}from './refund-discovery-driver.mjs';import{readFile}from'node:fs/promises';import{resolve}from'node:path';import{pathToFileURL}from'node:url';
const SOURCE='904507184a9e7e62ed56741269e3828c036eaabf',SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const R='scripts/gramsetu-commercial-payment/',AR=R+'actor-runtime-review/',PINS={
 [AR+'review-rich-test-payment-commissioning/rich-test-payment-server.mjs']:'497698945072f002150c7a2e4b882accffc7c98bdf8135517004988a9ce03975',
 [R+'auth-proxy.mjs']:'88ed2fa5519c455642800a6ebf582f7d058d0581b76b67022055ed7e750ab739',
 [R+'neon-auth.mjs']:'7d6d8d4a210840fc4ca5d7f7ee53daf89923c8612c4a1d404da44af49de7778e',
 [AR+'increment-0226/refund-status-discovery.mjs']:'bf39fe9dbbcfc4bb6071623da01bbd4a27fc8e9f5bbadb0da4f7ef1b216e9ba0',
 [R+'rate-limiter.mjs']:'1daca32a8a0136d9c135384851dea3ab0d9bfaa0b0c6a3f6c4dfbcf5a80659e6',
 [AR+'increment-0224-hardening/guest-collection-route.mjs']:'e2f6d56ab80eff394f6e9ac74ab48b80dece5cd31024632d1ed59640d89a7913',
 [AR+'increment-0224-hardening/collection-committed-runner.mjs']:'3f1fd2bf7c702b9c71bb72e5d461ee770c9f2a536d0955a3b8ac95f9d85164e5'};
const need=x=>{if(!x)throw Error('GS_DISPATCHER_CLOSED')},hash=x=>createHash('sha256').update(x).digest('hex'),exact=(v,k)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===k.length&&k.every(n=>Object.hasOwn(v,n));
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&Object.getPrototypeOf(x)===Object.prototype?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
export const dispatcherManifestDigest=x=>hash(JSON.stringify(canonical(x)));
const security={'cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY'};
const json=(status,body,extra={})=>new Response(JSON.stringify(body),{status,headers:{...security,'content-type':'application/json; charset=utf-8','content-security-policy':"default-src 'none'; frame-ancestors 'none'",...extra}});
const closed=()=>json(503,{code:'GS_HOST_CLOSED'}),denied=()=>json(403,{code:'GS_REQUEST_DENIED'});
const csp="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; worker-src 'none'; frame-ancestors 'none'";
const clearCookie='__Host-gramsetu_commercial_session=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0';
const wait=async(fn,ms,parent)=>{const c=new AbortController();let done,t;const abort=()=>{c.abort();done?.(null)};if(parent?.aborted)return null;parent?.addEventListener('abort',abort,{once:true});try{return await Promise.race([new Promise(r=>{done=r;t=setTimeout(abort,ms)}),Promise.resolve().then(()=>c.signal.aborted?null:fn(c.signal))])}finally{clearTimeout(t);parent?.removeEventListener('abort',abort)}};
async function modules(root,textRoot){const x=await wait(async signal=>{for(const [p,h]of Object.entries(PINS)){need(!signal.aborted);need(hash(await readFile(resolve(root,p),{signal}))===h)}
 const load=async p=>{need(!signal.aborted);return import(pathToFileURL(resolve(root,p)).href)};
 let text={};if(textRoot){for(const [n,h] of Object.entries({'rich-reviewed-host-binding.mjs':'5d6d5d22a50bcac0c33946ae547cd52b4418b11eef5fca2a820afa65896f6380','rich-text-deployment.mjs':'c64dcb46fcb009420c2e9febeab06d676298deb6db7df582150e9c5ea0982d4e','approved-text-handler.mjs':'c6f1e8120355170a85ad565dd336122f842972508b25d9833d64bb82d62b6f8a'})){need(!signal.aborted&&hash(await readFile(resolve(textRoot,n),{signal}))===h)}text={binder:await import(pathToFileURL(resolve(textRoot,'rich-reviewed-host-binding.mjs')).href),textAdapter:await import(pathToFileURL(resolve(textRoot,'rich-text-deployment.mjs')).href)}}
 return {...text,payment:await load(AR+'review-rich-test-payment-commissioning/rich-test-payment-server.mjs'),auth:await load(R+'neon-auth.mjs'),proxy:await load(R+'auth-proxy.mjs'),rate:await load(R+'rate-limiter.mjs'),guest:await load(AR+'increment-0224-hardening/guest-collection-route.mjs'),native:await load(AR+'increment-0224-hardening/collection-committed-runner.mjs'),refund:await load(AR+'increment-0226/refund-status-discovery.mjs')};
},5000);need(x);return x}
async function requestBytes(req,max,signal){const cl=req.headers.get('content-length');need(req.body&&/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')&&(!req.headers.has('content-encoding')||req.headers.get('content-encoding')==='identity')&&(cl===null||/^\d+$/.test(cl)&&Number(cl)<=max));
 const reader=req.body.getReader(),parts=[];let size=0;const abort=()=>void reader.cancel().catch(()=>{});signal.addEventListener('abort',abort,{once:true});try{for(;;){need(!signal.aborted);const x=await reader.read();need(!signal.aborted);if(x.done)break;need(x.value instanceof Uint8Array);size+=x.value.byteLength;need(size<=max);parts.push(Buffer.from(x.value))}}finally{signal.removeEventListener('abort',abort);if(signal.aborted||size>max)abort();reader.releaseLock()}need(size>0&&(cl===null||Number(cl)===size));return Buffer.concat(parts);
}
/* Explicit independent text adapter is not yet mounted. Both path families
   are reserved closed before generic/static handling, no fallback. */
const textPath=p=>p==='/gramsetu/marketplace/commercial-artifacts'||p.startsWith('/gramsetu/marketplace/commercial-artifacts/')||p==='/api/gramsetu/ops/artifacts/text'||p.startsWith('/api/gramsetu/ops/artifacts/text/');
const mime=n=>n.endsWith('.html')?'text/html; charset=utf-8':n.endsWith('.js')||n.endsWith('.mjs')?'text/javascript; charset=utf-8':n.endsWith('.css')?'text/css; charset=utf-8':n.endsWith('.json')||n.endsWith('.webmanifest')?'application/json; charset=utf-8':n.endsWith('.svg')?'image/svg+xml':n.endsWith('.txt')?'text/plain; charset=utf-8':null;
const fields=['version','sourceSha','origin','deploymentId','routeManifestSha256','hostIsolationReviewSha256','authReviewSha256','auth','guestPinSha256','paymentApprovalSha256','textReviewSha256','nativeReview','localPaymentUiSha256','localPaymentActorSha256'];
const coreNames=['read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup','list_my_city_commercial_orders','read_my_city_commercial_cancel','request_my_city_commercial_cancel','accept_city_commercial_pickup_order'];
const readNames=['list_my_city_commercial_pickup_slots'];const supportNames=['open_my_city_commercial_support','list_my_city_commercial_support','read_my_city_commercial_support_case','list_city_commercial_support_assignees','act_my_city_commercial_support'];const deliveryNames=['pack_city_commercial_pickup','handover_city_commercial_pickup','list_my_city_commercial_customer_receipt_orders','read_my_city_commercial_customer_receipt','list_my_city_commercial_return_work','read_my_city_commercial_return','approve_city_commercial_return','receive_city_commercial_return'];const offerPath='/api/gramsetu/rpc/guest/list_city_commercial_pickup_offers';const acceptWorkPath='/api/gramsetu/aftercare/private/list_my_city_commercial_operations_work';
const nativeReviewKeys=['profileSha','archiveSha256','backendReviewSha256','coreRateReviewSha256','pickupRateReviewSha256','aftercareRateReviewSha256','aftercareGrantReviewSha256','refundDiscoveryReviewSha256','refundRateReviewSha256','refundWorkerReviewSha256','supportActorsSha256','supportRateReviewSha256','supportGrantReviewSha256','offerRateReviewSha256','pin'];
const AFTERCARE_PINS=Object.freeze({'aftercare-http.mjs':'7aec19124653219538edbeebbd4b1e82332f66aba446ff8198e47c0ec36b98ee','pinned-aftercare-driver.mjs':'10bbb63b25e0f98843c7b25bfc497eb30080b6ebd6cd02da4406a18e788f0831'});
const nativePins={'../live-rpc-contract.mjs':'60aa67a6dc731e0e41013303a703c71a148239fa047f220bb83848d005ed4d8e','../bounds.mjs':'5259399e1056f4dbc4b577c10baa67372e554b963a5ecb08c36c6536affa86ba','../live-native-driver.mjs':'e7237e39dc6f2611f3fab761fcfff0aa1c5bfc98a36aed590a3e26a14b9a13e8'};
async function nativeModules(coreRoot,pickupRoot){
 const result=await wait(async signal=>{
  const load=async(root,files)=>{for(const[n,h]of Object.entries({...nativePins,...files})){need(!signal.aborted&&hash(await readFile(resolve(root,n),{signal}))===h)}const out={};for(const n of Object.keys(files)){need(!signal.aborted);Object.assign(out,await import(pathToFileURL(resolve(root,n)).href))}return out};
  const core=await load(coreRoot,{'core-test-assembly.mjs':'39b6f65ce8af616c35306f22e954b3429a228e3b0d6f63c710a23e13eccc6135','pinned-test-driver.mjs':'393a223ab30334fc86bd5414b61b61035b0695e75400ab45d660ac20957d0b26'}),pickup=await load(pickupRoot,{'pickup-read-http.mjs':'789e02dbff5ec4ae7ab4f43fb659024713e904cbaf85429eb2f62097219c3124','pinned-pickup-read-driver.mjs':'24f9f11415a95e84be126b8dcfba5d8c0b0d97b49a817a3466fca65a03dc9672'});
  return {core,pickup};
 },5000);need(result);return result;
}
const authFields=['baseUrl','issuer','audience','cookieName'];
/** Root is trusted immutable reviewed source; protection is a separately verified
 * host-level admission (not a URL/header flag or client cookie alone). All private
 * connection callbacks require independent deployment/role evidence. */
export async function createProtectedRichTestDispatcher({enabled=false,sourceRoot,textReviewRoot,artifact,hostBinding,dispatcherManifest,authFetch,authRateRunCommitted,rateLimitHashSecret,guestConfig,paymentConfig,textConfig,nativeConfig,localPaymentConfig,verifyProtectedRequest,clock=Date.now,requestDeadlineMs=35000}={}){
 if(enabled!==true)return async()=>closed();
 try{
  need(Number.isSafeInteger(requestDeadlineMs)&&requestDeadlineMs>=1&&requestDeadlineMs<=35000&&typeof verifyProtectedRequest==='function');need(typeof textReviewRoot==='string');const mods=await modules(sourceRoot,textReviewRoot),m=dispatcherManifest;
  need(exact(m,fields)&&m.version==='GS_RICH_TEST_DISPATCHER_V1'&&m.sourceSha===SOURCE&&m.origin===artifact.config.origin&&m.deploymentId===hostBinding.observedDeploymentId&&m.routeManifestSha256===artifact.manifest.routeManifestSha256&&m.paymentApprovalSha256===artifact.manifest.paymentApprovalSha256&&(m.textReviewSha256===null?artifact.opsTextApproval===undefined&&textConfig===undefined:SHA.test(m.textReviewSha256)&&m.textReviewSha256===artifact.opsTextApproval?.artifactConfig?.manifestSha256&&textConfig)&&(m.nativeReview===null?nativeConfig===undefined:exact(m.nativeReview,nativeReviewKeys)&&nativeReviewKeys.filter(k=>!['pin','aftercareRateReviewSha256','aftercareGrantReviewSha256','refundDiscoveryReviewSha256','refundRateReviewSha256','refundWorkerReviewSha256','supportActorsSha256','supportRateReviewSha256','supportGrantReviewSha256','offerRateReviewSha256'].includes(k)).every(k=>SHA.test(m.nativeReview[k]))&&(m.nativeReview.aftercareRateReviewSha256===null?m.nativeReview.aftercareGrantReviewSha256===null:SHA.test(m.nativeReview.aftercareRateReviewSha256)&&SHA.test(m.nativeReview.aftercareGrantReviewSha256))&&(m.nativeReview.refundDiscoveryReviewSha256===null?m.nativeReview.refundRateReviewSha256===null&&m.nativeReview.refundWorkerReviewSha256===null:[m.nativeReview.refundDiscoveryReviewSha256,m.nativeReview.refundRateReviewSha256,m.nativeReview.refundWorkerReviewSha256].every(x=>SHA.test(x)))&&(m.nativeReview.supportActorsSha256===null?m.nativeReview.supportRateReviewSha256===null&&m.nativeReview.supportGrantReviewSha256===null:[m.nativeReview.supportActorsSha256,m.nativeReview.supportRateReviewSha256,m.nativeReview.supportGrantReviewSha256].every(x=>SHA.test(x)))&&(m.nativeReview.offerRateReviewSha256===null||SHA.test(m.nativeReview.offerRateReviewSha256))&&/^[1-9][0-9]{5}$/.test(m.nativeReview.pin)&&nativeConfig)&&(m.localPaymentUiSha256===null?m.localPaymentActorSha256===null&&localPaymentConfig===undefined&&artifact.localPaymentUiApproval===undefined:SHA.test(m.localPaymentUiSha256)&&m.localPaymentUiSha256===artifact.manifest.localPaymentUiSha256&&localPaymentConfig?.enabled===true&&localPaymentConfig.reviewSha256===m.localPaymentUiSha256&&typeof localPaymentConfig.issue==='function'&&UUID.test(localPaymentConfig.actor||'')&&hash(localPaymentConfig.actor)===m.localPaymentActorSha256&&m.nativeReview!==null&&/^https:\/\/[a-z0-9-]+\.invalid$/.test(m.origin))&&SHA.test(m.hostIsolationReviewSha256)&&SHA.test(m.authReviewSha256)&&exact(m.auth,authFields)&&hostBinding.scope.evidence.hostIsolation===dispatcherManifestDigest(m));
  const origin=m.origin,authConfig=Object.freeze({...m.auth}),route=JSON.parse(artifact.config.routeManifestJson).routes;
  // Exact available lanes only. The absent actor RPC host source cannot be
  // replaced with generic SQL/transport callback or a LIVE contract.
  need(route.auth.includes('session')&&route.auth.every(x=>['session','signin','logout'].includes(x))&&(m.nativeReview?.offerRateReviewSha256?route.guest.length===1&&route.guest[0]==='list_city_commercial_pickup_offers':route.guest.length===0)&&route.packet.length===0&&(m.nativeReview?.refundDiscoveryReviewSha256?route.refundStatus.length===4&&['owner-list','owner-read','finance-list','finance-read'].every(x=>route.refundStatus.includes(x)):route.refundStatus.length===0)&&(m.nativeReview===null?route.aftercare.length===0:m.nativeReview.aftercareRateReviewSha256===null?route.aftercare.length===1&&route.aftercare[0]==='list_my_city_commercial_operations_work':route.aftercare.includes('list_my_city_commercial_operations_work')&&route.aftercare.every(x=>['list_my_city_commercial_operations_work',...deliveryNames,...(m.nativeReview.supportActorsSha256?supportNames:[])].includes(x))&&deliveryNames.every(x=>route.aftercare.includes(x))&&(!m.nativeReview.supportActorsSha256||supportNames.every(x=>route.aftercare.includes(x))))&&route.private.every(x=>(m.nativeReview!==null&&[...coreNames,...readNames].includes(x))||(m.textReviewSha256!==null&&x==='read_my_city_commercial_pickup_quote'))&&route.operations.every(x=>m.textReviewSha256!==null&&['list_my_city_commercial_membership_documents','issue_my_city_commercial_membership_document','read_my_city_commercial_membership_document'].includes(x))&&(m.nativeReview===null||[...coreNames,...readNames].every(x=>route.private.includes(x))));
  need(/^https:\/\/ep-[a-z0-9-]+\.neonauth\.(?:c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech\/gramsetu_stock_test_[a-f0-9]{12}\/auth$/.test(authConfig.baseUrl));
  const binding=await mods.binder.createRichReviewedHostBinding({...hostBinding,enabled:true,sourceRoot,artifact,clock});need(binding.enabled);
  const limit=mods.rate.createCommercialRateLimiter({runCommitted:authRateRunCommitted,hashSecret:rateLimitHashSecret});
  const upstream=new URL(authConfig.baseUrl),authPaths=new Set([upstream.pathname+'/.well-known/jwks.json',upstream.pathname+'/get-session',upstream.pathname+'/sign-in/email',upstream.pathname+'/sign-out']);
  const safeAuthFetch=async(url,o)=>{const u=new URL(url);need(u.origin===upstream.origin&&!u.username&&!u.password&&!u.hash&&authPaths.has(u.pathname)&&o.redirect==='error'&&o.cache==='no-store'&&(u.pathname===upstream.pathname+'/get-session'?u.search==='?disableCookieCache=true'&&o.method==='GET':!u.search));return authFetch(url,o)};
  const auth=mods.auth.createNeonCommercialAuth({...authConfig,allowedOrigin:origin,fetchImpl:safeAuthFetch,clock});
  const authProxy=mods.proxy.createCommercialAuthProxy({...authConfig,allowedOrigin:origin,enabled:true,auth,limitRequest:limit,fetchImpl:safeAuthFetch});
  const session=async req=>{const s=await auth.currentSession(req);return s&&UUID.test(s.userId)&&typeof s.sessionId==='string'&&s.expiresAtMs>clock()?s:null};
  let offer=null,guest=null,payment=null,text=null,core=null,reads=null,aftercare=null,refundReads=null,support=null;
  if(m.guestPinSha256!==null){need(artifact.collectionApproval?.routeReviewSha256===guestConfig?.pin?.reviewSha&&artifact.collectionApproval?.sourceSha===SOURCE&&artifact.collectionApproval?.origin===origin&&guestConfig&&guestConfig.pin?.origin===origin&&guestConfig.pin.mode==='test'&&guestConfig.pin.sourceSha===SOURCE&&guestConfig.pin.database===new URL(authConfig.baseUrl).pathname.split('/')[1]&&m.guestPinSha256===guestConfig.pinSha&&mods.guest.publicCollectionBindingDigest(guestConfig.pin)===guestConfig.pinSha&&guestConfig.runner?.expected?.database===guestConfig.pin.database&&guestConfig.runner.expected.hostname===upstream.hostname.replace('.neonauth.','.'));
    const runCommitted=mods.native.createPublicCollectionCommittedRunner(guestConfig.runner);
    guest=mods.guest.createPublicCollectionGuestRoute({...guestConfig,enabled:true,runCommitted,clock});
  }else need(m.guestPinSha256===null&&guestConfig===undefined&&artifact.collectionApproval===undefined);
  if(route.payment.length){need(paymentConfig&&paymentConfig.approval?.hostReviewSha256===m.hostIsolationReviewSha256&&m.paymentApprovalSha256===paymentConfig.approvalSha256&&mods.payment.approvalDigest(paymentConfig.approval)===m.paymentApprovalSha256&&paymentConfig.preflightPin?.database===upstream.pathname.split('/')[1]&&(!guestConfig||paymentConfig.preflightPin.project===guestConfig.pin.project&&paymentConfig.preflightPin.branch===guestConfig.pin.branch));
   // A current host check is independent and also required immediately before
   // any provider call; currentSession is the same canonical signed-cookie verifier.
   payment=await mods.payment.createRichTestPaymentBoundary({...paymentConfig,enabled:true,sourceRoot,build:artifact.config,observedDeploymentId:m.deploymentId,currentSession:session,verifyCurrentApproval:async(a,o)=>await binding.verify()&&await paymentConfig.verifyCurrentApproval(a,o)===true,clock});
  }else need(m.paymentApprovalSha256===null&&paymentConfig===undefined);
  if(nativeConfig){
   const nr=m.nativeReview,p=nativeConfig.profile,profileSha=nr.profileSha;if(localPaymentConfig)need(p.lanes?.gs_live_customer_rpc?.actors?.includes(localPaymentConfig.actor));need(new Set([nr.backendReviewSha256,nr.coreRateReviewSha256,nr.pickupRateReviewSha256]).size===3&&exact(nativeConfig.coreProofKeys,['customer','seller'])&&exact(nativeConfig.pickupProofKeys,['SLOTS','ACCEPT']));const proofKeys=[...Object.values(nativeConfig.coreProofKeys),...Object.values(nativeConfig.pickupProofKeys)];need(proofKeys.every(k=>Buffer.isBuffer(k)&&k.length===32)&&new Set(proofKeys.map(hash)).size===4);need(p?.source_sha===SOURCE&&p.mode==='test'&&p.origin===origin&&p.deployment_id===m.deploymentId&&p.archive_sha256===nr.archiveSha256&&p.database===upstream.pathname.split('/')[1]&&p.hostname===upstream.hostname.replace('.neonauth.','.')&&p.auth_base===authConfig.baseUrl&&p.auth_issuer===authConfig.issuer&&p.auth_audience===authConfig.audience&&(!guestConfig||p.project===guestConfig.pin.project&&p.branch===guestConfig.pin.branch));
   need(nativeConfig.backendAdmission?.enabled===true&&nativeConfig.backendAdmission.reviewSha256===nr.backendReviewSha256&&typeof nativeConfig.backendAdmission.verify==='function');
   for(const [r,reviewSha256]of [[nativeConfig.coreRateAdmission,nr.coreRateReviewSha256],[nativeConfig.pickupRateAdmission,nr.pickupRateReviewSha256]])need(r?.enabled===true&&r.mode==='test'&&r.profileSha===profileSha&&r.reviewSha256===reviewSha256&&typeof r.consumeGlobal==='function'&&typeof r.consumeActor==='function');
   const deps=await nativeModules(nativeConfig.coreReviewRoot,nativeConfig.pickupReviewRoot),scope=Object.freeze({profileSha,sourceSha:SOURCE,origin,deploymentId:m.deploymentId,archiveSha256:nr.archiveSha256}),readScope=Object.freeze({...scope,pin:nr.pin});
   const current=async()=>await binding.verify()&&await wait(signal=>nativeConfig.backendAdmission.verify(scope,artifact.manifestSha256,{signal}),1500)===true;
   need(await current());
   const admission={enabled:true,admit:async req=>await binding.admit(req)&&await current(),verify:current};
   if(nr.offerRateReviewSha256!==null){const cfg=nativeConfig.offer,r=cfg?.rateAdmission;need(cfg&&r?.enabled===true&&r.mode==='test'&&r.profileSha===profileSha&&r.reviewSha256===nr.offerRateReviewSha256&&typeof r.consumeGlobal==='function'&&Buffer.isBuffer(cfg.proofKey)&&cfg.proofKey.length===32&&hash(cfg.proofKey)===p.lanes.gs_test_pickup_offer_read.key_sha256);const all=[...proofKeys,...Object.values(nativeConfig.aftercareProofKeys??{}),nativeConfig.refundDiscovery?.proofKey,...Object.values(nativeConfig.support?.proofKeys??{})].filter(k=>Buffer.isBuffer(k));need(!all.some(k=>k.equals(cfg.proofKey))&&cfg.pin===nr.pin);const root=resolve(new URL('.',import.meta.url).pathname),pins={'pickup-offer-http.mjs':'c806c26a4980e6dd417ea720d8e341ba32b95931998e3643d8eea92272cbc118','pinned-pickup-offer-driver.mjs':'0d545dc6c68bc3f4a33817507b4c733b0697f686d01aafb95dfb6a7133592b86','live-rpc-contract.mjs':'60aa67a6dc731e0e41013303a703c71a148239fa047f220bb83848d005ed4d8e','bounds.mjs':'5259399e1056f4dbc4b577c10baa67372e554b963a5ecb08c36c6536affa86ba','live-native-driver.mjs':'e7237e39dc6f2611f3fab761fcfff0aa1c5bfc98a36aed590a3e26a14b9a13e8'};const mods=await wait(async signal=>{for(const[n,h]of Object.entries(pins))need(!signal.aborted&&hash(await readFile(resolve(root,n),{signal}))===h);const{createPinnedPickupOfferConnect}=await import(pathToFileURL(resolve(root,'pinned-pickup-offer-driver.mjs')).href),{createScopedPickupOfferRead}=await import(pathToFileURL(resolve(root,'pickup-offer-http.mjs')).href);return{createPinnedPickupOfferConnect,createScopedPickupOfferRead}},5000);need(mods);const connect=mods.createPinnedPickupOfferConnect({...cfg.driver,enabled:true,profile:p,profileSha});offer=mods.createScopedPickupOfferRead({enabled:true,profile:p,profileSha,scope:readScope,proofKey:cfg.proofKey,connect,hostAdmission:admission,limitGlobal:()=>r.consumeGlobal('test_pickup_offer_global'),clock});}else need(nativeConfig.offer===undefined);
   const coreDriver=deps.core.createPinnedTestCoreConnect({...nativeConfig.coreDriver,enabled:true,profile:p,profileSha}),readDriver=deps.pickup.createPinnedPickupReadConnect({...nativeConfig.pickupDriver,enabled:true,profile:p,profileSha});
   core=deps.core.createProtectedTestCore({enabled:true,profile:p,profileSha,proofKeys:nativeConfig.coreProofKeys,connect:coreDriver,hostAdmission:admission,hostScope:scope,currentSession:session,limitGlobal:()=>nativeConfig.coreRateAdmission.consumeGlobal('test_core_global'),limitActor:actor=>nativeConfig.coreRateAdmission.consumeActor('test_core_actor',actor),clock});
   reads=deps.pickup.createScopedPickupReads({enabled:true,profile:p,profileSha,scope:readScope,proofKeys:nativeConfig.pickupProofKeys,connect:readDriver,hostAdmission:admission,currentSession:session,limitGlobal:op=>nativeConfig.pickupRateAdmission.consumeGlobal('test_pickup_read_global',op),limitActor:(op,actor)=>nativeConfig.pickupRateAdmission.consumeActor('test_pickup_read_actor',op,actor),clock});
   if(nr.aftercareRateReviewSha256!==null){
    const a=nativeConfig.aftercareRateAdmission,g=nativeConfig.aftercareGrantAdmission,lanes=['gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc'];need(a?.enabled===true&&a.mode==='test'&&a.profileSha===profileSha&&a.reviewSha256===nr.aftercareRateReviewSha256&&typeof a.consumeGlobal==='function'&&typeof a.consumeActor==='function'&&g?.enabled===true&&g.profileSha===profileSha&&g.reviewSha256===nr.aftercareGrantReviewSha256&&typeof g.resolve==='function'&&exact(nativeConfig.aftercareProofKeys,lanes));
    const all=[...proofKeys,...Object.values(nativeConfig.aftercareProofKeys)];need(all.every(k=>Buffer.isBuffer(k)&&k.length===32)&&new Set(all.map(hash)).size===7&&new Set([nr.backendReviewSha256,nr.coreRateReviewSha256,nr.pickupRateReviewSha256,nr.aftercareRateReviewSha256,nr.aftercareGrantReviewSha256]).size===5);
    const ad=await wait(async signal=>{const root=nativeConfig.aftercareReviewRoot;for(const [name,h] of Object.entries({...nativePins,...AFTERCARE_PINS})){need(!signal.aborted&&hash(await readFile(resolve(root,name),{signal}))===h)}const load=n=>import(pathToFileURL(resolve(root,n)).href);return {...await load('aftercare-http.mjs'),...await load('pinned-aftercare-driver.mjs')}},5000);need(ad);
    const connect=ad.createPinnedAftercareConnect({...nativeConfig.aftercareDriver,enabled:true,profile:p,profileSha});aftercare=ad.createScopedAftercareGrantHttp({enabled:true,profile:p,profileSha,scope,proofKeys:nativeConfig.aftercareProofKeys,connect,hostAdmission:admission,currentSession:session,limitGlobal:name=>a.consumeGlobal('test_aftercare_global',name),limitActor:(name,actor)=>a.consumeActor('test_aftercare_actor',name,actor),resolveGrant:intent=>g.resolve(intent),clock});
   }else need(nativeConfig.aftercareDriver===undefined&&nativeConfig.aftercareGrantAdmission===undefined&&nativeConfig.aftercareRateAdmission===undefined);
   if(nr.refundDiscoveryReviewSha256!==null){
    const rd=nativeConfig.refundDiscovery,r=rd?.rateAdmission,pin=rd?.pin;
    need(rd&&pin?.sourceSha===SOURCE&&pin.mode==='test'&&pin.deploymentId===m.deploymentId&&pin.testProfileSha256===profileSha&&pin.database===p.database&&pin.project===p.project&&pin.branch===p.branch&&'https://'+pin.hostname===origin&&pin.accountId===p.provider_account_id&&pin.merchantId===p.merchant_account_id&&pin.testOfferScopeId===p.offer_scope_id&&mods.refund.refundDiscoveryPinDigest(pin)===nr.refundDiscoveryReviewSha256&&r?.enabled===true&&r.mode==='test'&&r.profileSha===profileSha&&r.reviewSha256===nr.refundRateReviewSha256&&typeof r.consumeActor==='function'&&typeof r.consumeGlobal==='function');
    need(Buffer.isBuffer(rd.proofKey)&&rd.proofKey.length===32&&hash(rd.proofKey)===p.lanes.gs_refund_status_discovery.key_sha256&&!proofKeys.some(k=>k.equals(rd.proofKey))&&(!nativeConfig.aftercareProofKeys||!Object.values(nativeConfig.aftercareProofKeys).some(k=>k.equals(rd.proofKey))));
    const connect=await createPinnedRefundDiscoveryConnect({...rd.driver,enabled:true,sourceRoot,profile:p,profileSha});
    const readDiscovery=mods.refund.createRefundDiscoveryReader({enabled:true,pin,reviewPin:nr.refundDiscoveryReviewSha256,proofKey:rd.proofKey,connect,clock});refundReads=new Map();
    for(const [name,role] of [['owner','OWNER'],['finance','FINANCE_STATUS']])for(const action of ['LIST','READ']){const path='/api/gramsetu/refund-status/'+name+'/'+action.toLowerCase();const handler=mods.refund.createRefundDiscoveryHandler({enabled:true,pin,currentSession:session,readDiscovery,role,action,allowedOrigin:origin,clock,limitRequest:async req=>{if(!await current()||await r.consumeGlobal('test_refund_discovery_global',role,action)!==true)return false;const s=await session(req);return !!s&&s.userId===req.headers.get('x-gramsetu-expected-actor')&&await r.consumeActor('test_refund_discovery_actor',role,action,s.userId)===true}});refundReads.set(path,handler)}
   }else need(nativeConfig.refundDiscovery===undefined);
   if(nr.supportActorsSha256!==null){
    const cfg=nativeConfig.support,rate=cfg?.rateAdmission,grants=cfg?.grantAdmission,actorMap=cfg?.actors;
    need(cfg&&nativeConfig.aftercareProofKeys&&dispatcherManifestDigest(actorMap)===nr.supportActorsSha256&&rate?.enabled===true&&rate.mode==='test'&&rate.profileSha===profileSha&&rate.reviewSha256===nr.supportRateReviewSha256&&typeof rate.consumeGlobal==='function'&&typeof rate.consumeActor==='function'&&grants?.enabled===true&&grants.profileSha===profileSha&&grants.reviewSha256===nr.supportGrantReviewSha256&&typeof grants.resolve==='function');
    const buyer='gs_ops_aftercare_buyer_rpc',staff='gs_ops_aftercare_support_rpc',ops='gs_ops_aftercare_assign_rpc';need(exact(cfg.proofKeys,[buyer,staff,ops])&&cfg.proofKeys[buyer].equals(nativeConfig.aftercareProofKeys[buyer]));
    const distinct=[...proofKeys,...Object.values(nativeConfig.aftercareProofKeys),nativeConfig.refundDiscovery.proofKey,cfg.proofKeys[staff],cfg.proofKeys[ops]];need(distinct.every(k=>Buffer.isBuffer(k)&&k.length===32)&&new Set(distinct.map(hash)).size===10);
    const sd=await wait(async signal=>{const root=cfg.reviewRoot;for(const [name,h] of Object.entries({...nativePins,'support-http.mjs':'aa7b8012ac2929aaa8762a6140ea1abe0f2f429d40a45867b3f689a12f986d1a','pinned-support-driver.mjs':'6c698af004ed4927027a0148063ed27b3c0ae878cafc42cdfda05ca2024228a0'})){need(!signal.aborted&&hash(await readFile(resolve(root,name),{signal}))===h)}const load=n=>import(pathToFileURL(resolve(root,n)).href);return {...await load('support-http.mjs'),...await load('pinned-support-driver.mjs')}},5000);need(sd);
    const connect=sd.createPinnedSupportConnect({...cfg.driver,enabled:true,profile:p,profileSha});support=sd.createScopedSupportGrantHttp({enabled:true,profile:p,profileSha,scope,proofKeys:cfg.proofKeys,connect,hostAdmission:admission,currentSession:session,limitGlobal:name=>rate.consumeGlobal('test_support_global',name),limitActor:(name,actor)=>rate.consumeActor('test_support_actor',name,actor),resolveGrant:intent=>grants.resolve(intent),supportActors:actorMap,supportActorsSha256:nr.supportActorsSha256,clock});
   }else need(nativeConfig.support===undefined);



  }
  if(textConfig){
   need(Array.isArray(textConfig.registrations)&&textConfig.registrations.length>0&&typeof textConfig.verifyGrantCurrent==='function'&&typeof textConfig.lookupCurrentMapping==='function');
   const digests=[...new Set(textConfig.registrations.flatMap(r=>r.scope.grants.map(g=>g.sha256)))];
   const authenticate=await createReviewedTextAuthenticator({enabled:true,sourceRoot,authConfig,origin,allowedArtifactDigests:digests,verifyArtifactAdmission:(req)=>binding.approvedTextAdmission(req,m.textReviewSha256,artifact.manifestSha256),authFetch:safeAuthFetch,lookupCurrentMapping:textConfig.lookupCurrentMapping,clock});
   text=mods.textAdapter.createReviewedTextDeploymentAdapter({enabled:true,artifact,host:binding,observedDeploymentId:m.deploymentId,authenticate,verifyGrantCurrent:textConfig.verifyGrantCurrent,registrations:textConfig.registrations,clock});need(text.enabled);
  }
  const prefix='/gramsetu/marketplace/',authPrefix='/api/gramsetu/auth/',guestPath='/api/gramsetu/rpc/guest/list_city_commercial_pickup_collection_page',localCallbackPath='/api/gramsetu/local-test/payment-callback';
  return async req=>{
   try{
    const u=new URL(req.url),p=u.pathname;need(u.origin===origin&&!u.username&&!u.password&&!u.search&&!u.hash&&!req.headers.has('authorization')&&req.headers.get('sec-fetch-site')!=='cross-site');
    // Provider webhook must independently be admitted by a protected endpoint
    // policy authorized for exactly this path; never a broad SSO exception.
    if(await wait(signal=>verifyProtectedRequest(req,{signal}),1500,req.signal)!==true||!await binding.verify())return closed();
    if(textPath(p))return text&&text.handles(req)?await text.handle(req):closed();
    if(req.method==='GET'){
     need(p.startsWith(prefix));const n=p===prefix?'index.html':p.slice(prefix.length);need(/^[a-zA-Z0-9_.-]+$/.test(n)&&Object.hasOwn(artifact.manifest.files,n)&&mime(n));
     const b=artifact.readAsset(n);need(b instanceof Uint8Array&&hash(b)===artifact.manifest.files[n]&&await binding.verify());
     return new Response(b,{headers:{...security,'content-type':mime(n),'content-security-policy':csp}});
    }
    need(req.method==='POST');const isPayment=p.startsWith('/api/gramsetu/payment/'),webhook=p==='/api/gramsetu/payment/webhook';
    if(p===localCallbackPath){if(req.headers.get('sec-fetch-site')!=='same-origin'||!localPaymentConfig||!await binding.localPaymentUiAdmission(req,m.localPaymentUiSha256))return closed();}else if(p===offerPath){if(!offer||!await binding.admit(req)||req.headers.has('cookie')||req.headers.has('x-gramsetu-expected-actor'))return closed();}else if(isPayment){if(!payment||!await binding.paymentAdmission(req,m.paymentApprovalSha256))return closed()}else if(p===guestPath){if(!guest||!await binding.guestCollectionAdmission(req,artifact.collectionApproval.routeReviewSha256))return closed();if(req.headers.has('cookie')||req.headers.has('x-gramsetu-expected-actor'))return denied()}else if(!await binding.admit(req))return closed();
    if(!webhook&&req.headers.get('origin')!==origin)return denied();
    const max=webhook?262144:[guestPath,offerPath,localCallbackPath].includes(p)?2048:p.startsWith(authPrefix)?8192:16384;
    const bytes=await wait(signal=>requestBytes(req,max,signal),1500,req.signal);if(!bytes)return denied();
    // Preserve exact webhook bytes for canonical signature; no parse/reserialize.
    let result=await wait(async signal=>{
     const cleanReq=new Request(req.url,{method:'POST',headers:req.headers,body:bytes,signal});
     if(signal.aborted||!await binding.verify()||signal.aborted)return closed();
     if(p===offerPath)return offer?offer(cleanReq):closed();if(p===localCallbackPath){const args=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));if(!exact(args,['providerOrderId','amountMinor'])||!/^order_LOCAL[A-Za-z0-9]+$/.test(args.providerOrderId||'')||!Number.isSafeInteger(args.amountMinor)||args.amountMinor<1)return denied();const s=await session(cleanReq);if(!s||s.userId!==localPaymentConfig.actor||cleanReq.headers.get('x-gramsetu-expected-actor')!==s.userId||signal.aborted)return denied();const v=await localPaymentConfig.issue(Object.freeze({...args}),{signal,actor:s.userId});if(signal.aborted||!exact(v,['providerOrderId','providerPaymentId','signature'])||v.providerOrderId!==args.providerOrderId||!/^pay_LOCAL[A-Za-z0-9]+$/.test(v.providerPaymentId)||! /^[a-f0-9]{64}$/.test(v.signature))return closed();return json(200,v)}if(isPayment)return payment(cleanReq);
     if(p===guestPath)return guest?guest(cleanReq):closed();
     const privateName=p.match(/^\/api\/gramsetu\/rpc\/private\/([a-z_]+)$/)?.[1];if(core&&coreNames.includes(privateName))return core(cleanReq);if(reads&&readNames.includes(privateName))return reads(cleanReq);if(p===acceptWorkPath){const args=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));if(!exact(args,['p_operation','p_limit']))return denied();if(args.p_operation==='ACCEPT'&&reads)return reads(cleanReq);if(['PACK','HANDOVER'].includes(args.p_operation)&&aftercare)return aftercare(cleanReq);return json(400,{code:'INVALID_ARGUMENTS'})}const aftercareName=p.match(/^\/api\/gramsetu\/aftercare\/private\/([a-z_]+)$/)?.[1];if(aftercare&&deliveryNames.includes(aftercareName))return aftercare(cleanReq);if(support&&supportNames.includes(aftercareName))return support(cleanReq);if(refundReads?.has(p))return refundReads.get(p)(cleanReq);
     if(p===authPrefix+'session'){
      const b=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));if(!exact(b,[])||!(await limit({scope:'auth_session_global',subject:'shared'}))?.allowed)return denied();
      if(signal.aborted)return closed();const s=await session(cleanReq);if(signal.aborted)return closed();return s?json(200,{userId:s.userId,expiresAtMs:s.expiresAtMs}):json(401,{error:'authentication_required'},{'set-cookie':clearCookie});
     }
     if(p===authPrefix+'signin'||p===authPrefix+'logout')return authProxy(cleanReq);
     return closed();
    },requestDeadlineMs,req.signal);
    // No automatic retry or successful response after review revocation. Side
    // effects may already exist; native/payment readback rules remain authoritative.
    if(!(result instanceof Response)||!await binding.verify())return closed();
    return result;
   }catch{return denied()}
  };
 }catch{return async()=>closed()}
}

/** Separate future approved-text GET cookie session bridge. Not registered in
 * the dispatcher above. No injected/fabricated request Origin. Browser GET
 * metadata must be exact same-origin; upstream Origin is trusted configured
 * server-to-server policy and is never accepted from the incoming request. */
export async function createScopedApprovedTextGetSession({enabled=false,sourceRoot,authConfig,origin,allowedArtifactDigests,verifyArtifactAdmission,authFetch,clock=Date.now,deadlineMs=5000}={}){
 if(enabled!==true)return async()=>null;
 try{
  deadlineMs=Number(deadlineMs);need(Number.isSafeInteger(deadlineMs)&&deadlineMs>=1&&deadlineMs<=5000&&exact(authConfig,authFields)&&typeof authFetch==='function'&&typeof verifyArtifactAdmission==='function'&&Array.isArray(allowedArtifactDigests)&&allowedArtifactDigests.length>0&&allowedArtifactDigests.length<=100&&allowedArtifactDigests.every(x=>typeof x==='string'&&SHA.test(x))&&new Set(allowedArtifactDigests).size===allowedArtifactDigests.length);
  const {auth}=await modules(sourceRoot),base=auth.authBaseUrl(authConfig.baseUrl),app=auth.publicOrigin(origin),upstream=auth.upstreamCookieName(authConfig.cookieName),permitted=new Set(allowedArtifactDigests);
  need(/^\/gramsetu_stock_test_[a-f0-9]{12}\/auth$/.test(new URL(base).pathname));
  const verifier=auth.createNeonJwtVerifier({...authConfig,fetchImpl:async(url,o)=>{need(url===base+'/.well-known/jwks.json'&&o.redirect==='error'&&o.cache==='no-store');return authFetch(url,o)},clock});
  return async req=>{try{
   const u=new URL(req.url),digest=/^\/gramsetu\/marketplace\/commercial-artifacts\/([a-f0-9]{64})\.txt$/.exec(u.pathname)?.[1];
   need(req.method==='GET'&&u.origin===app&&!u.username&&!u.password&&!u.search&&!u.hash&&permitted.has(digest)&&!req.headers.has('authorization')&&req.headers.get('sec-fetch-site')==='same-origin'&&req.headers.get('sec-fetch-mode')==='same-origin'&&req.headers.get('sec-fetch-dest')==='empty'&&(!req.headers.has('origin')||req.headers.get('origin')===app));
   if(req.headers.has('referer')){const ref=new URL(req.headers.get('referer'));need(ref.origin===app&&!ref.username&&!ref.password)}
   const cookie=auth.sessionCookie(req);need(cookie);
   const result=await wait(async signal=>{
    if(await verifyArtifactAdmission(req,digest,{signal})!==true||signal.aborted)return null;
    const response=await authFetch(base+'/get-session?disableCookieCache=true',{method:'GET',headers:{Origin:app,Accept:'application/json',Cookie:upstream+'='+cookie},redirect:'error',signal,cache:'no-store'});
    if(signal.aborted||response.status===401||response.status===403)return null;
    const v=await auth.boundedJson(response,65536);if(signal.aborted)return null;
    const user=v?.user,s=v?.session,expires=Date.parse(s?.expiresAt);
    need(UUID.test(user?.id||'')&&s?.userId===user.id&&typeof s.id==='string'&&s.id.length>0&&s.id.length<=200&&Number.isFinite(expires)&&expires>clock()&&user.emailVerified===true&&user.banned!==true&&user.isAnonymous!==true);
    const jwt=response.headers.get('set-auth-jwt');need(jwt);const claims=await verifier(jwt);need(!signal.aborted&&claims.userId===user.id&&claims.expiresAtMs>clock());
    if(await verifyArtifactAdmission(req,digest,{signal})!==true||signal.aborted)return null;
    return Object.freeze({userId:user.id,sessionId:s.id,expiresAtMs:Math.min(expires,claims.expiresAtMs)});
   },deadlineMs,req.signal);
   return result||null;
  }catch{return null}};
 }catch{return async()=>null}
}

/** Internal adapter for reviewed text handlers. The independently authorized
 * issuer mapping must read the current managed opaque session -> UUID grant
 * identity with generation/role; no hash-based or browser-supplied role map. */
export async function createReviewedTextAuthenticator({enabled=false,sourceRoot,authConfig,origin,allowedArtifactDigests,verifyArtifactAdmission,authFetch,lookupCurrentMapping,clock=Date.now,deadlineMs=5000}={}){
 if(enabled!==true)return async()=>null;
 try{
  need(typeof lookupCurrentMapping==='function'&&typeof verifyArtifactAdmission==='function'&&typeof authFetch==='function'&&Number.isSafeInteger(deadlineMs)&&deadlineMs>0&&deadlineMs<=5000);
  const getSession=await createScopedApprovedTextGetSession({enabled:true,sourceRoot,authConfig,origin,allowedArtifactDigests,verifyArtifactAdmission,authFetch,clock,deadlineMs});
  const {auth}=await modules(sourceRoot),postAuth=auth.createNeonCommercialAuth({...authConfig,allowedOrigin:origin,fetchImpl:authFetch,clock}),allowed=new Set(allowedArtifactDigests);
  return async(req,{signal:outer}={})=>{try{
   const u=new URL(req.url),isGet=req.method==='GET',p=isGet?/^\/gramsetu\/marketplace\/commercial-artifacts\/([a-f0-9]{64})\.txt$/:/^\/api\/gramsetu\/ops\/artifacts\/text\/([a-f0-9]{64})$/,digest=p.exec(u.pathname)?.[1];
   need(u.origin===origin&&!u.username&&!u.password&&!u.hash&&!u.search&&allowed.has(digest)&&!req.headers.has('authorization')&&(isGet||req.method==='POST'&&req.headers.get('origin')===origin&&req.headers.get('sec-fetch-site')==='same-origin'));
   const parent=outer?AbortSignal.any([outer,req.signal]):req.signal;
   return await wait(async signal=>{
    if(await verifyArtifactAdmission(req,digest,{signal})!==true||signal.aborted)return null;
    const s=await(isGet?getSession(req):postAuth.currentSession(req));if(signal.aborted||!s||!UUID.test(s.userId)||!Number.isSafeInteger(s.expiresAtMs)||s.expiresAtMs<=clock()||typeof s.sessionId!=='string'||(!isGet&&req.headers.get('x-gramsetu-expected-actor')!==s.userId))return null;
    const mapped=await lookupCurrentMapping(Object.freeze({userId:s.userId,managedSessionId:s.sessionId}),{signal});need(!signal.aborted&&exact(mapped,['actor','managedSessionId','session','generation','role','revoked','expiresAtMs'])&&mapped.actor===s.userId&&mapped.managedSessionId===s.sessionId&&UUID.test(mapped.session)&&Number.isSafeInteger(mapped.generation)&&mapped.generation>=0&&['BUYER','SELLER','PRODUCER','FRANCHISE','DISTRIBUTOR','DELIVERY'].includes(mapped.role)&&mapped.revoked===false&&Number.isSafeInteger(mapped.expiresAtMs)&&mapped.expiresAtMs>clock()&&mapped.expiresAtMs<=s.expiresAtMs);
    if(await verifyArtifactAdmission(req,digest,{signal})!==true||signal.aborted)return null;
    return Object.freeze({actor:mapped.actor,session:mapped.session,generation:mapped.generation,role:mapped.role,revoked:false,expiresAtMs:mapped.expiresAtMs});
   },deadlineMs,parent)||null;
  }catch{return null}};
 }catch{return async()=>null}
}
