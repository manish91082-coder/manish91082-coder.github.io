/** Private scheduler-only recovery; never register as HTTP route or checkout.
 * A job is an exact existing DB packet fingerprint, not a customer/URL input.
 * Default OFF; when enabled, verify-only unless separately opted into evidence
 * commit. No issue, claim, POST, release of stock, payout or blind retry. */
import {createHash} from 'node:crypto';
import {createCommercialRefundWorker} from './refund-worker.mjs';
import {createCommercialCancellationObserver} from './cancellation-observer.mjs';
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v);
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const ref=(v,p)=>typeof v==='string'&&new RegExp('^'+p+'_[A-Za-z0-9]{1,100}$').test(v);
const minor=v=>Number.isSafeInteger(v)&&v>=0;
const fail=code=>{throw Error(code)};
const need=(v,c)=>{if(!v)fail(c)};
const Q=Object.freeze({
 view:'SELECT gramsetu_aftercare_runtime.view($1::uuid,$2::text,$3::text,$4::text) AS value',
 bind:'SELECT gramsetu_aftercare_runtime.bind($1::uuid,$2::text,$3::text,$4::text,$5::uuid,$6::text,$7::bigint,$8::text) AS value',
 evidence:'SELECT gramsetu_aftercare_runtime.record_evidence($1::uuid,$2::text,$3::text,$4::text,$5::text,$6::text,$7::jsonb) AS value',
 finalize:'SELECT gramsetu_aftercare_runtime.finalize($1::uuid,$2::text,$3::text,$4::text) AS value',
 observe:'SELECT gramsetu_aftercare_runtime.observe($1::uuid,$2::text,$3::text,$4::text,$5::uuid,$6::jsonb,$7::text) AS value'
});
export const AFTERCARE_RECOVERY_STATEMENTS=Object.freeze(Object.values(Q));
export function createRestrictedAftercareRunner({connectionString,expected,neon,roleVerified=false,reviewEvidenceSha256}={}){
 need(roleVerified===true&&sha(reviewEvidenceSha256)&&expected&&typeof neon==='function'&&/^gs_[a-z0-9_]{6,48}$/.test(expected.login||'')&&/^[-a-zA-Z0-9_]{1,63}$/.test(expected.database||'')&&expected.role==='gramsetu_commercial_aftercare_recovery','aftercare_db_role_unverified');
 const u=new URL(connectionString);
 need(u.protocol==='postgresql:'&&/^ep-[a-z0-9-]+\.(?:c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech$/.test(u.hostname)&&u.hostname===expected.hostname&&decodeURIComponent(u.username)===expected.login&&u.pathname==='/'+expected.database&&u.password&&!u.hash&&(!u.port||u.port==='5432')&&['require','verify-full'].includes(u.searchParams.get('sslmode'))&&[...u.searchParams.keys()].length===1,'aftercare_db_endpoint_denied');
 const driver=neon(connectionString,{fullResults:true,arrayMode:false});
 need(typeof driver?.query==='function','aftercare_driver_invalid');
 return async(sql,args)=>{
  need(AFTERCARE_RECOVERY_STATEMENTS.includes(sql)&&Array.isArray(args)&&args.length===Math.max(...Array.from(sql.matchAll(/\$(\d+)/g),m=>Number(m[1])))&&args.every(x=>x!==undefined&&typeof x!=='function'),'aftercare_statement_denied');
  try{
   const r=await driver.query(sql,args,{fullResults:true,arrayMode:false});
   need(r?.rows?.length===1&&Object.hasOwn(r.rows[0],'value'),'aftercare_result_invalid');
   return {rows:r.rows};
  }catch{fail('aftercare_db_commit_unconfirmed');}
 };
}
export function createPickupAftercareRecovery({config={},runCommitted,fetchImpl}={}){
 const mode=config.mode??'off';
 if(mode==='off'){const off=async()=>fail('aftercare_recovery_disabled');return Object.freeze({verify:off,reconcile:off,observeCancellation:off});}
 const {accountId,keyId,keySecret}=config;
 need(['test','live'].includes(mode)&&config.allowRead===true&&(mode==='test'?config.allowTest===true:config.allowLive===true)&&ref(accountId,'acc')&&typeof keyId==='string'&&keyId.startsWith('rzp_'+mode+'_')&&keyId.length<=100&&typeof keySecret==='string'&&keySecret.length>=16&&typeof runCommitted==='function'&&typeof fetchImpl==='function','aftercare_private_configuration_invalid');
 const commit=config.allowEvidenceCommit===true;
 // Defense in depth: an injected worker cannot perform a non-GET or follow
 // redirect. Provider access remains limited to exact reference path + origin.
 function readOnlyFetch(url,init){
  const u=new URL(url);
  need(init?.method==='GET'&&!init.body&&u.origin==='https://api.razorpay.com'&&!u.search&&!u.hash&&(/^\/v1\/payments\/pay_[A-Za-z0-9]{1,100}(\/refunds\/rfnd_[A-Za-z0-9]{1,100})?$/.test(u.pathname)||/^\/v1\/orders\/order_[A-Za-z0-9]{1,100}(\/payments)?$/.test(u.pathname)),'aftercare_non_get_denied');
  return fetchImpl(url,{...init,redirect:'error'});
 }
 function scope(job){
  need(job&&Object.keys(job).length===2&&uuid(job.refundId)&&sha(job.packetSha256),'aftercare_exact_existing_packet_required');
  return [job.refundId,accountId,mode,job.packetSha256];
 }
 async function call(sql,args){
  const r=await runCommitted(sql,args);need(r?.rows?.length===1&&Object.hasOwn(r.rows[0],'value'),'aftercare_result_unconfirmed');return r.rows[0].value;
 }
 async function binding(job){
  const [id]=scope(job),b=await call(Q.view,scope(job));
  need(b?.refundId===id&&b.packetSha256===job.packetSha256&&b.provider==='RAZORPAY'&&b.accountId===accountId&&b.mode===mode&&['RETURN','CANCELLATION'].includes(b.kind)&&uuid(b.claimId)&&uuid(b.paymentId)&&uuid(b.orderId)&&ref(b.providerRefundId,'rfnd')&&ref(b.providerPaymentId,'pay')&&ref(b.providerOrderId,'order')&&b.currency==='INR'&&minor(b.amountMinor)&&b.amountMinor>0&&minor(b.priorRefundedMinor)&&minor(b.paymentAmountMinor)&&b.priorRefundedMinor+b.amountMinor<=b.paymentAmountMinor&&['WORKING','REVIEW','BOUND','REFUNDED'].includes(b.state),'aftercare_binding_mismatch');
  return b;
 }
 async function get(path){
  try{const r=await readOnlyFetch('https://api.razorpay.com/v1'+path,{method:'GET',headers:{Authorization:'Basic '+Buffer.from(keyId+':'+keySecret).toString('base64'),Accept:'application/json'},signal:AbortSignal.timeout(8000)});need(r?.ok,'aftercare_provider_unconfirmed');const v=await r.json();need(v&&typeof v==='object'&&!Array.isArray(v),'aftercare_provider_invalid');return v;}catch{fail('aftercare_provider_unconfirmed');}
 }
 async function verify(job){
  const b=await binding(job);
  const [r,p]=await Promise.all([get('/payments/'+b.providerPaymentId+'/refunds/'+b.providerRefundId),get('/payments/'+b.providerPaymentId)]);
  const receipt='gr_'+createHash('sha256').update(b.refundId).digest('hex').slice(0,36);
  need(r?.entity==='refund'&&r.id===b.providerRefundId&&r.payment_id===b.providerPaymentId&&r.amount===b.amountMinor&&r.currency===b.currency&&r.receipt===receipt&&['pending','processed','failed'].includes(r.status)&&p?.entity==='payment'&&p.id===b.providerPaymentId&&p.order_id===b.providerOrderId&&p.amount===b.paymentAmountMinor&&p.currency===b.currency&&p.captured===true&&['captured','refunded'].includes(p.status)&&minor(p.amount_refunded)&&p.amount_refunded<=p.amount,'aftercare_provider_binding_mismatch');
  if(p.amount_refunded<b.priorRefundedMinor)return {state:'REVIEW',canonicalState:b.state,committed:false};
  const exact=p.amount_refunded===b.priorRefundedMinor+b.amountMinor;
  return {state:r.status==='processed'&&exact?'VERIFIED_PROVIDER_ONLY':r.status==='pending'&&p.amount_refunded<=b.priorRefundedMinor+b.amountMinor?'PROCESSING':'REVIEW',canonicalState:b.state,committed:false};
 }
 function port(job){
  const a=scope(job);const stop=async()=>fail('aftercare_claim_or_retry_denied');
  return {view:()=>binding(job),claim:stop,markReview:stop,bind:o=>call(Q.bind,[...a,o.claimId,o.providerRefundId,o.amountMinor,o.receipt]),recordEvidence:o=>call(Q.evidence,[...a,o.providerEventId,o.digest,JSON.stringify(o.data)]),finalize:()=>call(Q.finalize,a)};
 }
 async function reconcile(job){
  scope(job);
  if(!commit)return verify(job);
  const b=await binding(job);
  const worker=createCommercialRefundWorker({config:{mode,allowRefunds:true,allowTest:mode==='test',allowLive:mode==='live',accountId,keyId,keySecret},store:port(job),fetchImpl:readOnlyFetch});
  // Known durable reference only. If previously unknown, independent incident
  // investigation and existing reviewed candidate binding must precede recovery.
  return worker.reconcile({refundId:b.refundId,providerRefundId:b.providerRefundId});
 }
 async function observeCancellation(job){
  if(!commit)fail('aftercare_observation_commit_disabled');
  const b=await binding(job);
  need(b.kind==='CANCELLATION'&&b.state==='REFUNDED','aftercare_terminal_canonical_refund_required');
  const observer=createCommercialCancellationObserver({config:{mode,allowCancelReview:true,allowTest:mode==='test',allowLive:mode==='live',accountId,keyId,keySecret},fetchImpl:readOnlyFetch,runCommitted:async(sql,args)=>{
   need(sql==='SELECT gramsetu_payment_runtime.record_cancel_observation($1::uuid,$2::text,$3::text,$4::jsonb,$5::text) AS value'&&args[0]===b.orderId&&args[1]===accountId&&args[2]===mode,'aftercare_observation_scope_denied');
   return runCommitted(Q.observe,[...scope(job),b.orderId,args[3],args[4]]);
  }});
  return observer({orderId:b.orderId,providerOrderId:b.providerOrderId});
 }
 return Object.freeze({verify,reconcile,observeCancellation});
}
