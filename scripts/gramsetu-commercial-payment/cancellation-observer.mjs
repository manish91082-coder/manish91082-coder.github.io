/** Trusted read-only cancellation evidence. No provider cancel/refund POST. */
import {createHash} from 'node:crypto';
import {PaymentContractError} from './razorpay.mjs';
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x);
const ref=(x,p)=>typeof x==='string'&&new RegExp('^'+p+'_[A-Za-z0-9]{1,100}$').test(x);
const minor=x=>Number.isSafeInteger(x)&&x>=0;
const require=(b,c)=>{if(!b)throw new PaymentContractError(c,409);};
export function createCommercialCancellationObserver({config={},fetchImpl,runCommitted}={}){
 const mode=config.mode??'off';
 if(mode==='off')return async()=>{throw new PaymentContractError('commercial_cancel_observation_disabled',503);};
 require(['test','live'].includes(mode)&&config.allowCancelReview===true&&(mode==='test'?config.allowTest===true:config.allowLive===true)&&
 typeof fetchImpl==='function'&&typeof runCommitted==='function'&&ref(config.accountId,'acc')&&typeof config.keyId==='string'&&config.keyId.startsWith('rzp_'+mode+'_')&&
 typeof config.keySecret==='string'&&config.keySecret.length>=16,'commercial_cancel_observer_config_invalid');
 const fetchJson=async(path)=>{
  try{const r=await fetchImpl('https://api.razorpay.com/v1'+path,{method:'GET',headers:{Authorization:'Basic '+Buffer.from(config.keyId+':'+config.keySecret).toString('base64'),Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8000)});
   require(r?.ok,'commercial_cancel_provider_unavailable');const v=await r.json();require(v&&typeof v==='object'&&!Array.isArray(v),'commercial_cancel_provider_invalid');return v;
  }catch(_){throw new PaymentContractError('commercial_cancel_provider_unconfirmed',503);}
 };
 return async({orderId,providerOrderId}={})=>{
  // orderId/providerOrderId must originate from independently authorized
  // cancellation work item, never raw browser or arbitrary user input. SQL rechecks.
  require(uuid(orderId)&&ref(providerOrderId,'order'),'commercial_cancel_reference_invalid');
  const o=await fetchJson('/orders/'+providerOrderId);
  // Razorpay documented created/attempted states remain payable. No negative
  // payment list/age/timeout may be treated as cancellation terminal proof.
  require(o.entity==='order'&&o.id===providerOrderId&&o.status==='paid'&&o.currency==='INR'&&minor(o.amount)&&o.amount>0&&o.amount_paid===o.amount&&o.amount_due===0&&
   Number.isInteger(o.attempts)&&o.attempts>=1&&o.attempts<=100,'commercial_cancel_provider_order_not_terminal_paid');
  const list=await fetchJson('/orders/'+providerOrderId+'/payments');
  require(list.entity==='collection'&&list.count===o.attempts&&Array.isArray(list.items)&&list.items.length===o.attempts,'commercial_cancel_payment_attempts_incomplete');
  const seen=new Set();let captured=0;
  const payments=list.items.map(p=>{
   require(p.entity==='payment'&&ref(p.id,'pay')&&!seen.has(p.id)&&p.order_id===providerOrderId&&p.amount===o.amount&&p.currency==='INR'&&
    minor(p.amount_refunded)&&typeof p.captured==='boolean','commercial_cancel_provider_payment_invalid');seen.add(p.id);
   if(p.status==='refunded'&&p.captured===true&&p.amount_refunded===p.amount)captured++;
   else require(p.status==='failed'&&p.captured===false&&p.amount_refunded===0,'commercial_cancel_payment_not_resolved');
   return {providerPaymentId:p.id,providerOrderId:p.order_id,amountMinor:p.amount,amountRefundedMinor:p.amount_refunded,captured:p.captured,status:p.status};
  }).sort((a,b)=>a.providerPaymentId.localeCompare(b.providerPaymentId));
  require(captured===1,'commercial_cancel_full_refund_not_confirmed');
  const evidence={providerOrderId,orderStatus:o.status,currency:o.currency,amountMinor:o.amount,amountPaidMinor:o.amount_paid,amountDueMinor:o.amount_due,attempts:o.attempts,payments};
  const digest=createHash('sha256').update(JSON.stringify(evidence)).digest('hex');
  const result=await runCommitted('SELECT gramsetu_payment_runtime.record_cancel_observation($1::uuid,$2::text,$3::text,$4::jsonb,$5::text) AS value',[orderId,config.accountId,mode,JSON.stringify(evidence),digest]);
  require(result?.rows?.length===1&&uuid(result.rows[0].value),'commercial_cancel_observation_commit_unconfirmed');
  return {observationId:result.rows[0].value,state:'DUAL_REVIEW_REQUIRED'};
 };
}
