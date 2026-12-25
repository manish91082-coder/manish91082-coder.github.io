/* Review-only cookie-mode TEST composition, no deploy or secret discovery. */
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';
const SHA=/^[a-f0-9]{64}$/,COMMIT=/^[a-f0-9]{40}$/,KEY=/^rzp_test_[A-Za-z0-9]{4,96}$/,ACCOUNT=/^acc_[A-Za-z0-9]{2,96}$/;
const exact=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===k.length&&k.every(a=>Object.hasOwn(x,a));
const hash=x=>createHash('sha256').update(x).digest('hex');
const canon=x=>Array.isArray(x)?x.map(canon):x&&Object.getPrototypeOf(x)===Object.prototype?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
export const approvalDigest=x=>hash(JSON.stringify(canon(x)));
const deny=()=>new Response(JSON.stringify({error:'commercial_payments_disabled'}),{status:503,headers:{'content-type':'application/json','cache-control':'private, no-store'}});
const need=x=>{if(!x)throw Error('rich_test_payment_closed')};
const paths=['session','checkout','status','webhook'].map(x=>'/api/gramsetu/payment/'+x);
const keys=['version','sourceSha','origin','deploymentId','routeManifestSha256','hostReviewSha256','merchantReviewSha256','transportReviewSha256','profileSha256','preflightPinSha256','accountId','keyId','expiresAtMs'];
const withinValue=async(fn,ms)=>{const c=new AbortController();let t;try{return await Promise.race([Promise.resolve().then(()=>fn(c.signal)),new Promise(resolve=>{t=setTimeout(()=>{c.abort();resolve(null)},ms)})])}finally{clearTimeout(t)}};
const within=async fn=>await withinValue(fn,1500)===true;
export function isReviewedTestProviderRequest(url,options){try{const u=new URL(url);return u.origin==='https://api.razorpay.com'&&!u.username&&!u.password&&!u.search&&!u.hash&&options?.redirect==='error'&&(options.method==='POST'&&u.pathname==='/v1/orders'||options.method==='GET'&&/^\/v1\/(payments\/pay_|refunds\/rfnd_)[A-Za-z0-9]{1,100}$/.test(u.pathname));}catch{return false}}
/* All configuration is private reviewed host input, never request data.
   verifyCurrentApproval must be an independently authorized read checking exact
   signed current host/deployment/merchant scope, not a caller constant. */
export async function createRichTestPaymentBoundary({enabled=false,sourceRoot,build,approval,approvalSha256,observedDeploymentId,privatePayment,rateLimitHashSecret,preflightPin,proofKey,paymentRunCommitted,rateRunCommitted,preflightConnect,currentSession,providerFetch,verifyCurrentApproval,clock=Date.now,sessionDeadlineMs=5000}={}){
 if(enabled!==true)return async()=>deny();
 try{
  need(typeof sourceRoot==='string'&&exact(approval,keys)&&approval.version==='GS_RICH_TEST_PAYMENT_V1'&&COMMIT.test(approval.sourceSha)&&SHA.test(approvalSha256||'')&&approvalDigest(approval)===approvalSha256&&approval.deploymentId===observedDeploymentId&&new URL(approval.origin).origin===approval.origin&&approval.origin.startsWith('https://')&&[approval.routeManifestSha256,approval.hostReviewSha256,approval.merchantReviewSha256,approval.transportReviewSha256,approval.profileSha256,approval.preflightPinSha256].every(x=>SHA.test(x||''))&&ACCOUNT.test(approval.accountId)&&KEY.test(approval.keyId)&&Number.isSafeInteger(approval.expiresAtMs)&&approval.expiresAtMs>clock()&&approval.expiresAtMs-clock()<=86400000);
  need(build?.enabled===true&&build.mode==='test'&&build.sourceSha===approval.sourceSha&&build.origin===approval.origin&&build.rpcMode==='same_origin_village_city_v8'&&build.authUrl===approval.origin+'/api/gramsetu/auth'&&build.routeManifestSha256===approval.routeManifestSha256&&hash(build.routeManifestJson)===approval.routeManifestSha256);
  const m=JSON.parse(build.routeManifestJson);need(m.version==='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8'&&m.mode==='test'&&m.audience==='full_synthetic'&&m.origin===approval.origin&&m.sourceSha===approval.sourceSha&&Array.isArray(m.routes?.payment)&&m.routes.payment.length===3&&['session','checkout','status'].every(x=>m.routes.payment.includes(x)));
  need(exact(privatePayment,['mode','allowTest','allowLive','keyId','keySecret','webhookSecret','accountId'])&&privatePayment.mode==='test'&&privatePayment.allowTest===true&&privatePayment.allowLive===false&&privatePayment.keyId===approval.keyId&&privatePayment.accountId===approval.accountId&&typeof privatePayment.keySecret==='string'&&privatePayment.keySecret.length>=16&&typeof privatePayment.webhookSecret==='string'&&privatePayment.webhookSecret.length>=16&&privatePayment.keySecret!==privatePayment.webhookSecret);
  need(Number.isSafeInteger(sessionDeadlineMs)&&sessionDeadlineMs>=1&&sessionDeadlineMs<=5000);
  need([paymentRunCommitted,rateRunCommitted,preflightConnect,currentSession,providerFetch,verifyCurrentApproval].every(x=>typeof x==='function')&&new Set([paymentRunCommitted,rateRunCommitted,preflightConnect]).size===3);
  const canonicalPins={'runtime.mjs':'43eb59d28bf71b25c4c97a038162c4fb4dff24c6ffb5da678d486793239bca15','razorpay.mjs':'c06855b5c2f5b76a02b8fe622bb1ce8666d3a7dfb0969bad6ef9a5d44e9e780c','postgres-port.mjs':'779ac628393859c9d666fd262af15ed74cc883fd3d537f609437264a2e28ee70','rate-limiter.mjs':'1daca32a8a0136d9c135384851dea3ab0d9bfaa0b0c6a3f6c4dfbcf5a80659e6','actor-runtime-review/increment-0226/payment-buyer-preflight.mjs':'7cc5d620e8bb3e229eaa0a4061aed29e74e7c023d9026a88cf00c8a93fee0400'};
  const base=resolve(sourceRoot,'scripts/gramsetu-commercial-payment');for(const [file,sha] of Object.entries(canonicalPins))need(hash(await readFile(resolve(base,file)))===sha);
  const load=relative=>import(pathToFileURL(resolve(base,relative)).href);
  const {createCommercialPaymentHandler}=await load('runtime.mjs'),{createCommercialPostgresLedgerPort}=await load('postgres-port.mjs'),{createCommercialRateLimiter}=await load('rate-limiter.mjs');
  const {createPaymentBuyerPreflightAuthorize,paymentPreflightPinDigest}=await load('actor-runtime-review/increment-0226/payment-buyer-preflight.mjs');
  need(preflightPin?.mode==='test'&&preflightPin.sourceSha===approval.sourceSha&&preflightPin.deploymentId===approval.deploymentId&&'https://'+preflightPin.hostname===approval.origin&&preflightPin.accountId===approval.accountId&&preflightPin.testProfileSha256===approval.profileSha256&&preflightPin.transportReviewSha256===approval.transportReviewSha256&&paymentPreflightPinDigest(preflightPin)===approval.preflightPinSha256&&Buffer.isBuffer(proofKey)&&proofKey.length===32);
  const authorizeBuyer=createPaymentBuyerPreflightAuthorize({enabled:true,pin:preflightPin,reviewPin:approval.preflightPinSha256,proofKey,connect:preflightConnect,clock});
  const frozen=Object.freeze({...approval}),isCurrent=async()=>clock()<frozen.expiresAtMs&&await within(signal=>verifyCurrentApproval(frozen,{signal}))&&clock()<frozen.expiresAtMs;
  const safeProvider=async(url,options)=>{need(isReviewedTestProviderRequest(url,options));need(await isCurrent());return providerFetch(url,options)};
  const boundedCurrentSession=req=>withinValue(signal=>currentSession(req,{signal}),sessionDeadlineMs);
  const handler=createCommercialPaymentHandler({enabled:true,principalMode:'same_origin_server',config:Object.freeze({...privatePayment}),store:createCommercialPostgresLedgerPort({runCommitted:paymentRunCommitted}),fetchImpl:safeProvider,currentSession:boundedCurrentSession,authorizeBuyer,limitRequest:createCommercialRateLimiter({runCommitted:rateRunCommitted,hashSecret:rateLimitHashSecret}),allowedOrigin:frozen.origin,clock});
  return async req=>{try{const u=new URL(req.url);if(req.method!=='POST'||u.origin!==frozen.origin||!paths.includes(u.pathname)||u.search||u.hash||!await isCurrent())return deny();return await handler(req)}catch{return deny()}};
 }catch{return async()=>deny()}
}
