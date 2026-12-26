/** Local-only protected same-origin server RPC lane. No transport, credentials,
 * DB driver, or external network ownership. Default off. */
import {createHmac} from 'node:crypto';
const mode='same_origin_server';
const guest=Object.freeze(['list_city_commercial_pickup_offers','list_city_commercial_pickup_collection_offers']);
const privateNames=Object.freeze(['current_auth_user_id','read_my_city_commercial_enrollments','list_my_city_commercial_orders','list_my_city_commercial_pickup_slots','read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup','read_my_city_commercial_cancel','request_my_city_commercial_cancel','list_my_city_commercial_operations_work','accept_city_commercial_pickup_order']);
const allowedPaths=new Set([...guest.map(x=>'/api/gramsetu/rpc/guest/'+x),...privateNames.map(x=>'/api/gramsetu/rpc/private/'+x)]);
const authPaths=new Set(['signin','session','logout'].map(x=>'/api/gramsetu/auth/'+x));
const disabled=['payment','passwordReset','pickupReauth','privateEvidence','batchBag','publicMedia','homeTest','support','membershipDocuments','posTestReview','homeAftercareTest','privateEvidenceIntake','centerCashTest','opsHealth','catalogueImport','enrollmentReview','customerReceipts','fiscalQa','externalFiscal'].map(k=>k+'Enabled');
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const err=()=>{throw Error('qa_server_host_closed');};
const result=(n,error)=>new Response(JSON.stringify({error}),{status:n,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
const nativeOrigin='https://br-spring-snow-bi727x8j-gsujjaincheckout.compute.c-5.ap-southeast-1.aws.neon.tech';
const generation='gs-ujjain-checkout-20261224-v1';
const privateApproved=['paymentEnabled','otpExistingOnlyVerified','signupEmailVerificationVerified','passwordResetRevokesSessionsVerified','pickupReauthVerified','privateEvidenceVerified','publicMediaVerified','privateEvidenceIntakeVerified'];
// Every requested scope is a fixed literal; handler receives this interface for
// its post-auth committed actor quota, but cannot ask host for arbitrary scope.
function boundedRate(rate,scope,subject){return (async()=>{let timer;try{return (await Promise.race([Promise.resolve().then(()=>rate({scope,subject})),new Promise(resolve=>{timer=setTimeout(()=>resolve({allowed:false}),4800);})]))?.allowed===true;}catch{return false;}finally{clearTimeout(timer);}})();}
export function createLocalQaServerHost({manifest,origin,sourceSha,privateConfig,qaRpcHandler,qaRpcPaths,qaRateCommitted,rateRunCommitted,readAsset,sha}={}){
 if(privateConfig?.rpcMode!==mode)return null;
 // Exact protected checkout generation, never a general hosted mode.
 if(origin!==nativeOrigin||privateConfig.qaCheckoutGeneration!==generation||manifest.mode!=='PROTECTED_TEST'||manifest.rpc_mode!==mode||manifest.origin!==origin||manifest.production_ready!==false||privateConfig.mode!=='test'||privateConfig.authProxyEnabled!==true||privateConfig.protectedTestAuthorized!==true||privateConfig.allowedOrigin!==origin||privateConfig.paymentEnabled!==false||Object.hasOwn(privateConfig,'dataApiUrl')||Object.hasOwn(privateConfig,'anonymousAuthUrl')||privateApproved.some(k=>privateConfig[k]!==undefined&&privateConfig[k]!==false)||Object.keys(privateConfig).some(k=>/(Enabled|Verified)$/.test(k)&&k!=='authProxyEnabled'&&!privateApproved.includes(k)&&privateConfig[k]!==false)||typeof privateConfig.qaRateHashSecret!=='string'||Buffer.byteLength(privateConfig.qaRateHashSecret)<32||privateConfig.qaRateHashSecret===privateConfig.rateLimitHashSecret||typeof qaRpcHandler!=='function'||typeof qaRateCommitted!=='function'||qaRateCommitted===rateRunCommitted||typeof readAsset!=='function'||typeof sha!=='function'||!Array.isArray(qaRpcPaths)||qaRpcPaths.length===0||qaRpcPaths.some(k=>!allowedPaths.has(k))||new Set(qaRpcPaths).size!==qaRpcPaths.length)err();
 const paths=new Set(qaRpcPaths);
 let packetPromise;
 async function packet(){
  if(!packetPromise)packetPromise=(async()=>{try{
   const bytes=await readAsset('city-commercial-build.js');if(!(bytes instanceof Uint8Array)||bytes.byteLength>65536||sha(bytes)!==manifest.files['city-commercial-build.js'])return false;
   const t=new TextDecoder('utf-8',{fatal:true}).decode(bytes),prefix='export const CITY_COMMERCIAL_BUILD = ';
   if(!t.startsWith(prefix)||!t.endsWith(';\n'))return false;const c=JSON.parse(t.slice(prefix.length,-2));
   if(!c||c.enabled!==true||c.mode!=='test'||c.rpcMode!==mode||c.sourceSha!==sourceSha||c.origin!==origin||c.authMode!=='same_origin'||c.authUrl!==origin+'/api/gramsetu/auth'||c.enrollment!=='managed'||Object.hasOwn(c,'dataApiUrl')||Object.hasOwn(c,'anonymousAuthUrl')||disabled.some(k=>c[k]!==false))return false;
   // Unknown feature switches fail closed instead of activating accidentally.
   return !Object.keys(c).some(k=>k.endsWith('Enabled')&&!disabled.includes(k));
  }catch{return false;}})();
  return packetPromise;
 }
 async function handle(req,api){
  const u=new URL(req.url);if(req.headers.has('authorization'))return result(403,'outer_gate_not_sanitized');
  if(!await packet())return result(503,'qa_packet_unavailable');
  if(!u.pathname.startsWith('/api/gramsetu/'))return null;
  if(u.search||u.hash||!authPaths.has(u.pathname)&&!paths.has(u.pathname))return result(404,'not_found');
  if(req.method!=='POST')return result(405,'method_not_allowed');
  if(req.headers.get('origin')!==origin||req.headers.get('sec-fetch-site')==='cross-site')return result(403,'origin_denied');
  if(authPaths.has(u.pathname))return api(req);
  const lane=u.pathname.includes('/private/')?'private':'guest';
  const expected=req.headers.get('x-gramsetu-expected-actor');
  if(lane==='private'&&!UUID.test(expected||'')||lane==='guest'&&expected!==null)return result(401,'authentication_required');
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')||(req.headers.get('content-encoding')&&req.headers.get('content-encoding')!=='identity')||!req.body)return result(400,'invalid_request');
  const len=req.headers.get('content-length');if(len!==null&&(!/^\d+$/.test(len)||Number(len)<1||Number(len)>16384))return result(400,'invalid_request');
  if(!await boundedRate(qaRateCommitted,'qa_rpc_global','shared'))return result(429,'too_many_requests');
  try{
   let actorRate=null;
   const response=await qaRpcHandler(req,{limitActor:actor=>{if(lane!=='private'||expected!==actor||!UUID.test(actor||''))return Promise.resolve(false);if(!actorRate){const hash=createHmac('sha256',privateConfig.qaRateHashSecret).update('qa_rpc_actor\x00'+actor).digest('hex');actorRate=boundedRate(qaRateCommitted,'qa_rpc_actor',hash);}return actorRate;}});
   if(lane==='private'&&response instanceof Response&&response.ok&&(!actorRate||!await actorRate))return result(503,'rpc_actor_rate_unconfirmed');
   if(!(response instanceof Response)||response.status>=300&&response.status<400||response.headers.has('www-authenticate')||response.headers.has('set-cookie')||!/^application\/json(?:;|$)/i.test(response.headers.get('content-type')||''))return result(503,'rpc_unavailable');
   const headers=new Headers(response.headers);headers.set('Cache-Control','private, no-store');headers.set('X-Robots-Tag','noindex, nofollow');headers.set('X-Content-Type-Options','nosniff');headers.delete('access-control-allow-origin');headers.delete('location');
   return new Response(response.body,{status:response.status,headers});
  }catch{return result(503,'rpc_unavailable');}
 }
 return Object.freeze({handle});
}
