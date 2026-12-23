/** Internal refund worker. Never expose a public HTTP handler or browser API. */
import {createHash} from 'node:crypto';
import {PaymentContractError} from './razorpay.mjs';
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x);
const ref=(x,p)=>typeof x==='string'&&new RegExp('^'+p+'_[A-Za-z0-9]{1,100}$').test(x);
const minor=x=>Number.isSafeInteger(x)&&x>=0;
const hash=s=>createHash('sha256').update(s).digest('hex');
const receipt=id=>'gr_'+hash(id).slice(0,36);
const fail=(code,status=409)=>{throw new PaymentContractError(code,status);};
const check=(ok,code,status)=>{if(!ok)fail(code,status);};
export function createCommercialRefundWorker({config={},store,fetchImpl}={}){
 const mode=config.mode??'off';
 if(mode==='off') {const off=async()=>fail('commercial_refunds_disabled',503);return Object.freeze({issue:off,reconcile:off});}
 const {accountId,keyId,keySecret}=config;
 check(['test','live'].includes(mode)&&config.allowRefunds===true&&(mode==='test'?config.allowTest===true:config.allowLive===true)&&
  ref(accountId,'acc')&&typeof keyId==='string'&&keyId.startsWith('rzp_'+mode+'_')&&keyId.length<=100&&typeof keySecret==='string'&&keySecret.length>=16&&
  typeof fetchImpl==='function'&&['claim','view','markReview','bind','recordEvidence','finalize'].every(k=>typeof store?.[k]==='function'),'commercial_refund_private_config_invalid',503);
 const ctx=Object.freeze({provider:'RAZORPAY',mode,accountId});
 async function provider(method,path,body){
  try{
   const res=await fetchImpl('https://api.razorpay.com/v1'+path,{method,headers:{Authorization:'Basic '+Buffer.from(keyId+':'+keySecret).toString('base64'),Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(8000)});
   if(!res?.ok)fail('commercial_refund_provider_unconfirmed',503);
   const result=await res.json();check(result&&typeof result==='object'&&!Array.isArray(result),'commercial_refund_provider_response_invalid',503);return result;
  }catch(_){fail('commercial_refund_provider_unconfirmed',503);}
 }
 function binding(b,id){
  check(b?.refundId===id&&b.provider===ctx.provider&&b.mode===mode&&b.accountId===accountId&&uuid(b.claimId)&&uuid(b.paymentId)&&uuid(b.orderId)&&
   ref(b.providerPaymentId,'pay')&&ref(b.providerOrderId,'order')&&b.currency==='INR'&&minor(b.amountMinor)&&b.amountMinor>0&&minor(b.priorRefundedMinor)&&
   minor(b.paymentAmountMinor)&&b.priorRefundedMinor+b.amountMinor<=b.paymentAmountMinor&&['APPROVED','CLAIMED','WORKING','REVIEW','BOUND','REFUNDED'].includes(b.state),'commercial_refund_binding_invalid');
  return b;
 }
 function payment(p,b){
  check(p?.entity==='payment'&&p.id===b.providerPaymentId&&p.order_id===b.providerOrderId&&p.amount===b.paymentAmountMinor&&p.currency===b.currency&&
   ['captured','refunded'].includes(p.status)&&p.captured===true&&minor(p.amount_refunded)&&p.amount_refunded<=p.amount,'commercial_refund_payment_mismatch');
  return p;
 }
 function refund(r,b,expectedId){
  check(r?.entity==='refund'&&ref(r.id,'rfnd')&&(!expectedId||r.id===expectedId)&&r.payment_id===b.providerPaymentId&&r.amount===b.amountMinor&&r.currency===b.currency&&
   r.receipt===receipt(b.refundId)&&['pending','processed','failed'].includes(r.status),'commercial_refund_reference_mismatch');return r;
 }
 async function query(b,providerRefundId){
  check(ref(providerRefundId,'rfnd'),'commercial_refund_reference_missing');
  return refund(await provider('GET','/payments/'+b.providerPaymentId+'/refunds/'+providerRefundId),b,providerRefundId);
 }
 async function finalizeEvidence(b,r){
  const p=payment(await provider('GET','/payments/'+b.providerPaymentId),b);
  // Provider may return pending or eventual consistency. Do not claim refunded
  // until canonical journal has actually been written and reread, not HTTP ACK.
  if(r.status==='pending'||r.status==='processed'&&p.amount_refunded<b.priorRefundedMinor+b.amountMinor)return {state:'PROCESSING'};
  const evidence={providerPaymentId:p.id,providerOrderId:p.order_id,amountMinor:p.amount,currency:p.currency,providerState:p.status,captured:p.captured,
   amountRefundedMinor:p.amount_refunded,captureCandidate:false,providerRefundId:r.id,refundId:b.refundId,refundMinor:r.amount,refundCurrency:r.currency,
   refundState:r.status,refundCandidate:r.status==='processed'&&p.amount_refunded===b.priorRefundedMinor+b.amountMinor};
  // Excess provider refund is suspicious, not an allocation. 0144 may allocate
  // matching approved refund if cumulative >= approved; refuse worker posting
  // on unexpected excess until independent reconciliation/incident review.
  if(p.amount_refunded>b.priorRefundedMinor+b.amountMinor)return {state:'REVIEW'};
  const digest=hash(JSON.stringify(evidence));
  const res=await store.recordEvidence({...ctx,refundId:b.refundId,providerEventId:'refund_'+r.id+'_'+digest.slice(0,24),digest,data:evidence});
  check(['COMMITTED','DUPLICATE','REVIEW'].includes(res?.result),'commercial_refund_evidence_not_committed',503);
  const q=binding(await store.view({...ctx,refundId:b.refundId}),b.refundId);
  if(q.state==='REFUNDED'){
   const closed=await store.finalize({...ctx,refundId:b.refundId});
   return {state:'REFUNDED',returnClosed:closed===true};
  }
  return {state:'REVIEW'};
 }
 async function issue({refundId}={}){
  check(uuid(refundId),'commercial_refund_reference_invalid',400);
  const b=binding(await store.claim({...ctx,refundId}),refundId);
  if(b.state==='REFUNDED')return {state:'REFUNDED',returnClosed:(await store.finalize({...ctx,refundId}))===true};
  if(b.state==='BOUND')return {state:'PROCESSING'};
  if(b.state!=='CLAIMED')return {state:'REVIEW'};
  let remote;
  try{
   const p=payment(await provider('GET','/payments/'+b.providerPaymentId),b);
   check(p.status==='captured'&&p.amount_refunded===b.priorRefundedMinor,'commercial_refund_prior_provider_mismatch');
   remote=refund(await provider('POST','/payments/'+b.providerPaymentId+'/refund',{amount:b.amountMinor,speed:'normal',receipt:receipt(refundId)}),b);
   const exact=await query(b,remote.id); // authoritative fetch before DB binding
   const bound=binding(await store.bind({...ctx,refundId,claimId:b.claimId,providerRefundId:exact.id,amountMinor:exact.amount,receipt:exact.receipt}),refundId);
   check(bound.state==='BOUND'||bound.state==='REFUNDED','commercial_refund_binding_not_committed',503);
   return await finalizeEvidence(bound,exact);
  }catch(_){
   // Even a definite-looking timeout can follow provider acceptance. Never POST
   // again, never change receipt or amount, never report a refund as successful.
   try{await store.markReview({...ctx,refundId,claimId:b.claimId,providerRefundId:ref(remote?.id,'rfnd')?remote.id:null});}catch(_){}
   fail('commercial_refund_reconciliation_required',503);
  }
 }
 async function reconcile({refundId,providerRefundId}={}){
  check(uuid(refundId),'commercial_refund_reference_invalid',400);
  const b=binding(await store.view({...ctx,refundId}),refundId);
  if(b.state==='REFUNDED')return {state:'REFUNDED',returnClosed:(await store.finalize({...ctx,refundId}))===true};
  check(['WORKING','REVIEW','BOUND'].includes(b.state),'commercial_refund_not_claimed');
  const id=b.providerRefundId??providerRefundId;
  check(!providerRefundId||id===providerRefundId,'commercial_refund_reference_conflict');
  const exact=await query(b,id); // external operator-provided candidate never trusted alone
  const bound=b.state==='BOUND'?b:binding(await store.bind({...ctx,refundId,claimId:b.claimId,providerRefundId:exact.id,amountMinor:exact.amount,receipt:exact.receipt}),refundId);
  return finalizeEvidence(bound,exact);
 }
 return Object.freeze({issue,reconcile});
}
export function createCommercialRefundPostgresPort({runCommitted}={}){
 if(typeof runCommitted!=='function')throw Error('commercial_refund_db_executor_required');
 const context=o=>{if(o?.provider!=='RAZORPAY'||!['test','live'].includes(o.mode)||!ref(o.accountId,'acc')||!uuid(o.refundId))throw Error('commercial_refund_db_scope_invalid');return [o.refundId,o.accountId,o.mode];};
 async function call(sql,args){const r=await runCommitted(sql,args);if(r?.rows?.length!==1||!Object.hasOwn(r.rows[0],'value'))throw Error('commercial_refund_db_result_invalid');return r.rows[0].value;}
 return Object.freeze({
  view:o=>call('SELECT gramsetu_refund_runtime.view($1::uuid,$2::text,$3::text) AS value',context(o)),
  claim:o=>call('SELECT gramsetu_refund_runtime.claim($1::uuid,$2::text,$3::text) AS value',context(o)),
  markReview:o=>call('SELECT gramsetu_refund_runtime.mark_review($1::uuid,$2::uuid,$3::text,$4::text,$5::text) AS value',[context(o)[0],o.claimId,o.accountId,o.mode,o.providerRefundId??null]),
  bind:o=>call('SELECT gramsetu_refund_runtime.bind($1::uuid,$2::uuid,$3::text,$4::text,$5::text,$6::bigint,$7::text) AS value',[context(o)[0],o.claimId,o.accountId,o.mode,o.providerRefundId,o.amountMinor,o.receipt]),
  recordEvidence:o=>call('SELECT gramsetu_refund_runtime.record_evidence($1::uuid,$2::text,$3::text,$4::text,$5::text,$6::jsonb) AS value',[...context(o),o.providerEventId,o.digest,JSON.stringify(o.data)]),
  finalize:o=>call('SELECT gramsetu_refund_runtime.finalize($1::uuid,$2::text,$3::text) AS value',context(o))
 });
}
