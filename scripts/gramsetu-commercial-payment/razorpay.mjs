/**
 * Server-side Razorpay candidate transport. Never import this in a browser.
 * No default-enabled endpoint, payment capture, refund initiation, or payout.
 * A trusted durable ledger port must exist before activation.
 */
import {createHmac, createHash, timingSafeEqual} from 'node:crypto';

export class PaymentContractError extends Error {
  constructor(code, status=409) { super(code); this.name='PaymentContractError'; this.code=code; this.status=status; }
}
const fail=(code,status)=>{throw new PaymentContractError(code,status);};
const check=(condition,code,status)=>{if(!condition) fail(code,status);};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const ref=(x,prefix)=>typeof x==='string' && new RegExp('^'+prefix+'_[A-Za-z0-9]{1,100}$').test(x);
const eventId=x=>typeof x==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(x);
const id=(x)=>check(typeof x==='string' && UUID.test(x),'invalid_reference',400);
const minor=x=>Number.isSafeInteger(x) && x>=0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const fixedReceipt=paymentId=>'gs_'+hash(paymentId).slice(0,36);
function secretEqual(body,key,signature) {
  if (!Buffer.isBuffer(body) || typeof key!=='string' || key.length<16 || typeof signature!=='string' || !/^[a-fA-F0-9]{64}$/.test(signature)) return false;
  const expected=createHmac('sha256',key).update(body).digest();
  return timingSafeEqual(expected,Buffer.from(signature,'hex'));
}
const API='https://api.razorpay.com/v1';
const storeMethods=['authorize','claimIntent','completeIntent','markAmbiguous','findBuyerIntent','findProviderIntent','findRefundBinding','recordEvidence'];
const providerStates=new Set(['created','authorized','captured','refunded','failed']);
const paymentEvents=new Set(['payment.authorized','payment.captured','payment.failed','order.paid']);
const refundEvents=new Set(['refund.created','refund.processed','refund.failed']);

/**
 * config is private server config, not request input. 'off' by default.
 * Required store methods obey the transactional, durable contract in README.
 * All IDs in start/checkout come from a server-authenticated principal.
 */
export function createCommercialPaymentService({config={},store,fetchImpl=globalThis.fetch}={}) {
  const mode=config.mode??'off';
  check(['off','test','live'].includes(mode),'invalid_mode',500);
  if(mode==='off') {
    const disabled=async()=>fail('commercial_payments_disabled',503);
    return Object.freeze({start:disabled,checkout:disabled,webhook:disabled,inspectRefund:disabled});
  }
  const {keyId,keySecret,webhookSecret,previousWebhookSecret,accountId}=config;
  check(mode==='test'?config.allowTest===true:config.allowLive===true,'activation_switch_off',503);
  check(typeof keyId==='string'&&keyId.startsWith('rzp_'+mode+'_')&&keyId.length<=100 &&
    typeof keySecret==='string'&&keySecret.length>=16 &&
    typeof webhookSecret==='string'&&webhookSecret.length>=16 && keySecret!==webhookSecret &&
    ref(accountId,'acc') && (previousWebhookSecret==null || typeof previousWebhookSecret==='string'&&previousWebhookSecret.length>=16&&previousWebhookSecret!==keySecret) &&
    typeof fetchImpl==='function' && storeMethods.every(m=>typeof store?.[m]==='function'),'private_provider_configuration_invalid',503);
  const context=Object.freeze({provider:'RAZORPAY',mode,accountId});
  async function gate(operation){
    const a=await store.authorize({...context,operation});
    check(a?.allowed===true&&a.provider===context.provider&&a.mode===mode&&a.accountId===accountId&&
          a.durable===true&&a.canonicalLedger===true&&a.merchantVerified===true&&
          (operation==='VERIFY'||a.salesEnabled===true)&&
          (mode!=='live'||(operation==='VERIFY'?a.liveVerificationApproved===true:a.liveLaunchApproved===true)),'commercial_activation_gate_closed',503);
  }
  async function provider(method,path,body){
    try {
      const headers={Authorization:'Basic '+Buffer.from(keyId+':'+keySecret).toString('base64'),Accept:'application/json'};
      if(body!==undefined) headers['Content-Type']='application/json';
      const res=await fetchImpl(API+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(8000)});
      if(!res?.ok) fail('provider_status_unconfirmed',503);
      const data=await res.json();
      check(data&&typeof data==='object'&&!Array.isArray(data),'provider_response_invalid',503);
      return data;
    } catch(_) { fail('provider_transport_or_response_unconfirmed',503); }
  }
  function validBinding(b){
    check(b && b.provider==='RAZORPAY'&&b.mode===mode&&b.accountId===accountId,'payment_binding_missing',409);
    id(b.paymentId); id(b.orderId);
    check(b.currency==='INR'&&minor(b.amountMinor)&&b.amountMinor>=100,'canonical_amount_invalid',409);
    return b;
  }
  function validateOrder(o,b){
    check(o?.entity==='order'&&ref(o.id,'order')&&o.amount===b.amountMinor&&o.currency===b.currency&&
      o.receipt===fixedReceipt(b.paymentId)&&['created','attempted','paid'].includes(o.status)&&
      minor(o.amount_paid)&&minor(o.amount_due)&&o.amount_paid+o.amount_due===o.amount&&o.partial_payment!==true,
      'provider_order_mismatch',409);
  }
  function checkoutView(b){
    check(ref(b.providerOrderId,'order')&&b.providerOrderStatus==='created','payment_intent_not_open',409);
    return Object.freeze({keyId,providerOrderId:b.providerOrderId,amountMinor:b.amountMinor,currency:b.currency,mode});
  }
  async function start({principal,orderId}={}){
    id(principal?.userId); id(orderId);
    await gate('START');
    // claimIntent must authenticate this order owner and verify current approved
    // seller, order amount, valid stock/slot, authorized route, and no prior payment.
    // One committed durable claim is allowed to issue one outbound POST, never retry.
    const b=validBinding(await store.claimIntent({...context,orderId,userId:principal.userId}));
    check(b.orderId===orderId&&b.buyerUserId===principal.userId,'payment_order_owner_mismatch',403);
    if(b.state==='OPEN') return checkoutView(b);
    if(b.state!=='CLAIMED') fail('payment_creation_review_required',409);
    id(b.claimId);
    let remote;
    try {
      remote=await provider('POST','/orders',{amount:b.amountMinor,currency:b.currency,receipt:fixedReceipt(b.paymentId),partial_payment:false});
      validateOrder(remote,b);
      check(remote.status==='created'&&remote.amount_paid===0,'new_provider_order_not_open',409);
      const persisted=validBinding(await store.completeIntent({...context,paymentId:b.paymentId,claimId:b.claimId,providerOrderId:remote.id,providerOrderStatus:remote.status,receipt:fixedReceipt(b.paymentId)}));
      check(persisted.paymentId===b.paymentId&&persisted.orderId===orderId&&persisted.buyerUserId===principal.userId&&
        persisted.amountMinor===b.amountMinor&&persisted.currency===b.currency&&persisted.providerOrderId===remote.id&&persisted.state==='OPEN',
        'provider_order_persistence_mismatch',503);
      return checkoutView(persisted);
    } catch(_) {
      // Ambiguous POST or persistence result: preserve locked intent; do not try again.
      // If provider id is known, retain it as review evidence, never expose as checkout.
      try{await store.markAmbiguous({...context,paymentId:b.paymentId,claimId:b.claimId,providerOrderId:ref(remote?.id,'order')?remote.id:null});}catch(_){}
      fail('payment_creation_review_required',503);
    }
  }
  async function authoritativePayment(paymentId,b,provenRemote=null){
    check(ref(paymentId,'pay')&&ref(b.providerOrderId,'order'),'provider_payment_reference_invalid',400);
    const p=provenRemote??await provider('GET','/payments/'+paymentId);
    check(p?.entity==='payment'&&p.id===paymentId&&p.order_id===b.providerOrderId&&minor(p.amount)&&p.amount>0&&
      typeof p.currency==='string'&&/^[A-Z]{3}$/.test(p.currency)&&providerStates.has(p.status)&&minor(p.amount_refunded)&&p.amount_refunded<=p.amount&&
      typeof p.captured==='boolean','provider_payment_mismatch',409);
    // No fulfillment authorization here. Actual state & immutable evidence go to
    // durable canonical transaction. Older webhook cannot override latest fetch.
    return {providerPaymentId:p.id,providerOrderId:p.order_id,amountMinor:p.amount,currency:p.currency,
      providerState:p.status,captured:p.captured,amountRefundedMinor:p.amount_refunded,
      captureCandidate:p.status==='captured'&&p.captured===true&&p.amount_refunded===0&&p.amount===b.amountMinor&&p.currency===b.currency};
  }
  async function verifiedRefund(refundId,b,expectedPaymentId,provenPayment=null,knownBinding=null){
    check(ref(refundId,'rfnd')&&ref(expectedPaymentId,'pay'),'provider_refund_reference_invalid',400);
    const r=await provider('GET','/refunds/'+refundId);
    check(r?.entity==='refund'&&r.id===refundId&&r.payment_id===expectedPaymentId&&
      typeof r.currency==='string'&&/^[A-Z]{3}$/.test(r.currency)&&minor(r.amount)&&r.amount>0&&
      ['pending','processed','failed'].includes(r.status),'provider_refund_mismatch',409);
    const binding=knownBinding??await store.findRefundBinding({...context,paymentId:b.paymentId,providerRefundId:refundId});
    const matched=!!binding&&UUID.test(binding.refundId)&&binding.amountMinor===r.amount&&binding.currency===r.currency&&
      binding.paymentId===b.paymentId&&binding.providerPaymentId===expectedPaymentId&&binding.providerRefundId===refundId;
    const payment=await authoritativePayment(expectedPaymentId,b,provenPayment);
    return {...payment,providerRefundId:r.id,refundId:matched?binding.refundId:null,refundMinor:r.amount,refundCurrency:r.currency,
      refundState:r.status,refundCandidate:matched&&r.status==='processed'&&r.currency===payment.currency&&r.amount<=payment.amountMinor&&payment.amountRefundedMinor>=r.amount};
  }
  async function record(kind,providerEventId,digest,data,b=null) {
    const response=await store.recordEvidence({...context,kind,providerEventId,digest,
      canonicalPaymentId:b?.paymentId||null,canonicalOrderId:b?.orderId||null,data});
    check(['COMMITTED','DUPLICATE','REVIEW'].includes(response?.result),'payment_evidence_not_durable',503);
    // No provider secrets, raw event, contact information or claims of success.
    return Object.freeze({result:response.result,mode,paymentId:b?.paymentId||null});
  }
  async function checkout({principal,orderId,providerPaymentId,providerOrderId,signature}={}){
    id(principal?.userId);id(orderId);
    await gate('VERIFY');
    const b=validBinding(await store.findBuyerIntent({...context,orderId,userId:principal.userId}));
    check(b.orderId===orderId&&b.buyerUserId===principal.userId&&b.providerOrderId===providerOrderId&&
      ref(providerPaymentId,'pay')&&ref(providerOrderId,'order'),'checkout_owner_or_order_mismatch',403);
    const bytes=Buffer.from(b.providerOrderId+'|'+providerPaymentId);
    check(secretEqual(bytes,keySecret,signature),'checkout_signature_invalid',401);
    const evidence=await authoritativePayment(providerPaymentId,b);
    const fingerprint=hash(Buffer.from(JSON.stringify(evidence)));
    return record('CHECKOUT_FETCH','checkout_'+providerPaymentId+'_'+fingerprint.slice(0,16),fingerprint,evidence,b);
  }
  async function webhook({rawBody,signature,providerEventId}={}){
    await gate('VERIFY');
    check(Buffer.isBuffer(rawBody)&&rawBody.length>0&&rawBody.length<=524288&&eventId(providerEventId),'invalid_webhook_request',400);
    check(secretEqual(rawBody,webhookSecret,signature)||secretEqual(rawBody,previousWebhookSecret,signature),'webhook_signature_invalid',401);
    const digest=hash(rawBody);
    let e;
    try { e=JSON.parse(rawBody.toString('utf8')); } catch(_) { fail('invalid_webhook_json',400); }
    check(e&&e.entity==='event'&&e.account_id===accountId&&typeof e.event==='string'&&/^[a-z.]{1,64}$/.test(e.event),
      'webhook_merchant_mismatch',403);
    const p=e.payload?.payment?.entity;
    const refund=e.payload?.refund?.entity;
    if(paymentEvents.has(e.event)||refundEvents.has(e.event)){
      const providerPaymentId=refundEvents.has(e.event)?refund?.payment_id:p?.id;
      if(!ref(providerPaymentId,'pay')) fail('webhook_payment_reference_invalid',400);
      if(refundEvents.has(e.event)) {
        check(ref(refund?.id,'rfnd'),'webhook_refund_reference_invalid',400);
      }
      // Get the provider payment even when webhook omits payment.order_id
      // (refund events). Only then find a previously bound canonical intent.
      const remote=await provider('GET','/payments/'+providerPaymentId);
      check(remote?.id===providerPaymentId&&remote?.entity==='payment'&&ref(remote.order_id,'order'),'webhook_payment_reference_unverified',409);
      const b=await store.findProviderIntent({...context,providerOrderId:remote.order_id});
      if(!b) return record('UNBOUND_PROVIDER_EVENT',providerEventId,digest,{event:e.event,providerPaymentId,providerOrderId:remote.order_id,refundId:ref(refund?.id,'rfnd')?refund.id:null});
      validBinding(b);
      check(b.providerOrderId===remote.order_id,'webhook_order_binding_mismatch',409);
      if (p?.order_id!=null) check(p.order_id===remote.order_id,'webhook_snapshot_order_mismatch',409);
      if(e.payload?.order?.entity?.id!=null) check(e.payload.order.entity.id===remote.order_id,'webhook_snapshot_order_mismatch',409);
      const evidence=refundEvents.has(e.event)
        ?await verifiedRefund(refund.id,b,providerPaymentId,remote):await authoritativePayment(providerPaymentId,b,remote);
      return record(refundEvents.has(e.event)?'REFUND_FETCH':'PAYMENT_FETCH',providerEventId,digest,{...evidence,event:e.event},b);
    }
    // Signed settlement/dispute/other events are review only. No payout, no
    // automatic bank/settlement assertion, no unsupported raw payload retention.
    return record('PROVIDER_REVIEW',providerEventId,digest,{event:e.event});
  }
  async function inspectRefund({principal,orderId,refundId}={}){
    // This is an owner-visible status read, not a refund request/creation.
    id(principal?.userId);id(orderId);id(refundId);
    await gate('VERIFY');
    const b=validBinding(await store.findBuyerIntent({...context,orderId,userId:principal.userId}));
    check(b.orderId===orderId&&b.buyerUserId===principal.userId,'refund_owner_mismatch',403);
    const binding=await store.findRefundBinding({...context,paymentId:b.paymentId,refundId});
    check(binding?.refundId===refundId&&binding.paymentId===b.paymentId&&ref(binding.providerPaymentId,'pay')&&ref(binding.providerRefundId,'rfnd'),'refund_binding_missing',403);
    const providerRefundId=binding.providerRefundId;
    const evidence=await verifiedRefund(providerRefundId,b,binding.providerPaymentId,null,binding);
    check(evidence.refundId!==null,'refund_binding_missing',403);
    const fingerprint=hash(Buffer.from(JSON.stringify(evidence)));
    return record('REFUND_QUERY','query_'+providerRefundId+'_'+fingerprint.slice(0,20),fingerprint,evidence,b);
  }
  return Object.freeze({start,checkout,webhook,inspectRefund});
}
