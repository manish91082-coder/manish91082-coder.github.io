/** Actual exact reviewed dispatcher + reviewed pg transport assembly for
 * protected TEST Vercel Node. No platform/provider/DB call at import. */
import{createHash}from'node:crypto';import{readFile}from'node:fs/promises';import{resolve}from'node:path';import{pathToFileURL}from'node:url';
import{createPlatformAdmission,digest,readVercelRuntimeMetadata}from'./platform-admission.mjs';import{createIngressBoundary,closedIngress}from'./ingress.mjs';
const need=x=>{if(!x)throw Error('GS_VERCEL_COMPOSITION_CLOSED')},hash=x=>createHash('sha256').update(x).digest('hex'),plain=x=>x&&Object.getPrototypeOf(x)===Object.prototype;
const AR='scripts/gramsetu-commercial-payment/actor-runtime-review/';
const SOURCE='904507184a9e7e62ed56741269e3828c036eaabf';
const DISP='d59d8360ba9db379bf77d74016c72a4f1b251c27d1ff2e09ade9582aabca59ec',PG='65e5bb1655bec0536a15ffea874afba310d02f1d7a8ef3cdfecdd1eef68097c0';
const DIRECT_INGRESS='229d2457a691e5a8dd56cd038a92bbbbcfdd6e7595f3f96f0ecbe266f1d8e8f2';
const coreRoles=['gs_live_customer_rpc','gs_live_seller_rpc','gs_test_pickup_slot_read','gs_test_pickup_accept_read'],aftercareRoles=['gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc'];
const coreRoutes=['read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup','list_my_city_commercial_orders','read_my_city_commercial_cancel','request_my_city_commercial_cancel','accept_city_commercial_pickup_order','list_my_city_commercial_pickup_slots'];
const aftercareRoutes=['list_my_city_commercial_operations_work','pack_city_commercial_pickup','handover_city_commercial_pickup','list_my_city_commercial_customer_receipt_orders','read_my_city_commercial_customer_receipt','list_my_city_commercial_return_work','read_my_city_commercial_return','approve_city_commercial_return','receive_city_commercial_return'];
const authRoutes=['session','signin','logout'];
async function verifiedPackage(root,digest){
 const list=await readFile(resolve(root,'SHA256SUMS'));need(hash(list)===digest);
 for(const line of list.toString().trim().split('\n')){const m=/^([a-f0-9]{64})  ([a-zA-Z0-9_/.\-]+)$/.exec(line);need(m&&!m[2].split('/').includes('..'));need(hash(await readFile(resolve(root,m[2])))===m[1])}
}
function exactList(x,y){return Array.isArray(x)&&new Set(x).size===x.length&&JSON.stringify([...x].sort())===JSON.stringify([...y].sort())}
function routePaths(artifact,nr){
 const routes=JSON.parse(artifact.config.routeManifestJson).routes;
 need(exactList(routes.auth,authRoutes)&&exactList(routes.private,coreRoutes)&&exactList(routes.aftercare,nr.aftercareRateReviewSha256===null?['list_my_city_commercial_operations_work']:aftercareRoutes)&&['guest','operations','payment','packet'].every(k=>exactList(routes[k],[])));
 const refunds=nr.refundDiscoveryReviewSha256===null?[]:['owner-list','owner-read','finance-list','finance-read'];
 need(exactList(routes.refundStatus,refunds));
 const paths=new Set(['GET /gramsetu/marketplace/']);
 for(const n of Object.keys(artifact.manifest.files)){need(/^[a-zA-Z0-9_.-]+$/.test(n));paths.add('GET /gramsetu/marketplace/'+n)}
 for(const n of routes.auth)paths.add('POST /api/gramsetu/auth/'+n);
 for(const n of routes.private)paths.add('POST /api/gramsetu/rpc/private/'+n);
 for(const n of routes.aftercare)paths.add('POST /api/gramsetu/aftercare/private/'+n);
 for(const n of refunds){const [role,action]=n.split('-');paths.add('POST /api/gramsetu/refund-status/'+role+'/'+action)}
 return paths;
}
/** This exact initial protected lane deliberately mounts auth and reviewed
 * pickup native core + optional already-reviewed aftercare/refund discovery.
 * Guest/payment/support/enrollment/text issuers require separate native review
 * and remain closed. No caller-supplied generic dispatch or pg Client. */
export async function createProtectedVercelNodeHandler({enabled=false,sourceRoot,pgReviewRoot,platformOptions,dispatcherOptions,pgOptions,requestDeadlineMs=15000}={}){
 if(enabled!==true)return closedIngress;
 try{
  need(typeof sourceRoot==='string'&&sourceRoot.startsWith('/')&&plain(dispatcherOptions)&&plain(pgOptions)&&plain(platformOptions)&&platformOptions.runtimeMetadata===undefined);
  const dp=resolve(sourceRoot,AR+'review-rich-dispatcher-dom-904'),pgRoot=pgReviewRoot||resolve(sourceRoot,AR+'review-pg-transport');
  await verifiedPackage(dp,DISP);await verifiedPackage(pgRoot,PG);await verifiedPackage(resolve(sourceRoot,AR+'review-rich-node-ingress'),DIRECT_INGRESS);
  const r=platformOptions.review,m=dispatcherOptions.dispatcherManifest,a=dispatcherOptions.artifact,n=dispatcherOptions.nativeConfig,nr=m?.nativeReview;
  need(r.sourceSha===SOURCE&&r.dispatcherPackageSha256===DISP&&r.pgPackageSha256===PG&&r.pgReviewSha256===pgOptions.expectedReviewSha256&&r.artifactManifestSha256===a?.manifestSha256&&r.profileSha===nr?.profileSha&&r.archiveSha256===nr?.archiveSha256&&r.origin===m.origin&&r.deploymentId===m.deploymentId&&m.sourceSha===SOURCE);
  // This first commissioning lane excludes independent guest/provider/extra
  // role transports and content/enrollment not covered by current pg package.
  need(m.guestPinSha256===null&&m.paymentApprovalSha256===null&&m.textReviewSha256===null&&m.localPaymentUiSha256===null&&m.localPaymentActorSha256===null&&nr.offerRateReviewSha256===null&&dispatcherOptions.localPaymentConfig===undefined&&nr.supportActorsSha256===null&&nr.supportRateReviewSha256===null&&nr.supportGrantReviewSha256===null&&dispatcherOptions.paymentConfig===undefined&&dispatcherOptions.guestConfig===undefined&&dispatcherOptions.textConfig===undefined&&dispatcherOptions.verifyProtectedRequest===undefined&&plain(n)&&n.support===undefined&&n.coreDriver===undefined&&n.pickupDriver===undefined&&n.aftercareDriver===undefined&&n.refundDiscovery?.driver===undefined);
  const expectedRoles=[...coreRoles,...(nr.aftercareRateReviewSha256===null?[]:aftercareRoles),...(nr.refundDiscoveryReviewSha256===null?[]:['gs_refund_status_discovery'])].sort();
  need(r.roleMapSha256===digest(expectedRoles)&&exactList(pgOptions.review.rolePins.map(x=>x.role),expectedRoles)&&pgOptions.profileSha===r.profileSha&&pgOptions.profile===n.profile&&pgOptions.hostScope?.artifactManifestSha256===r.artifactManifestSha256&&pgOptions.hostScope?.deploymentId===r.deploymentId&&pgOptions.hostScope?.sourceSha===r.sourceSha&&pgOptions.review.validUntilMs<=r.validUntilMs);
  const disp=await import(pathToFileURL(resolve(dp,'rich-test-host-dispatcher.mjs')).href);need(disp.dispatcherManifestDigest(m)===r.dispatcherManifestSha256);
  const pg=await import(pathToFileURL(resolve(pgRoot,'adapter.mjs')).href);
  const platform=createPlatformAdmission({...platformOptions,runtimeMetadata:readVercelRuntimeMetadata,clock:Date.now});
  const drivers=await pg.buildReviewedPgTestDriverInputs({...pgOptions,enabled:true,sourceRoot,clock:Date.now});
  const cfg={...n,coreReviewRoot:resolve(sourceRoot,AR+'review-0256-hardened'),pickupReviewRoot:resolve(sourceRoot,AR+'review-0257-v8'),coreDriver:drivers.coreDriver,pickupDriver:drivers.pickupDriver,...(drivers.aftercareDriver?{aftercareReviewRoot:resolve(sourceRoot,AR+'review-fulfilment-aftercare-http'),aftercareDriver:drivers.aftercareDriver}:{}),...(drivers.refundDiscoveryDriver?{refundDiscovery:{...n.refundDiscovery,driver:drivers.refundDiscoveryDriver}}:{})};
  const paths=routePaths(a,nr);
  return await createIngressBoundary({platform,paths,requestDeadlineMs,makeDispatch:verifyProtectedRequest=>disp.createProtectedRichTestDispatcher({...dispatcherOptions,enabled:true,sourceRoot,textReviewRoot:resolve(dp,'host-binder'),nativeConfig:cfg,verifyProtectedRequest,clock:Date.now})});
 }catch{return closedIngress}
}
