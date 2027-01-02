
import assert from 'node:assert/strict';
import {createHmac, createHash} from 'node:crypto';
import {createCommercialPaymentService, PaymentContractError} from './razorpay.mjs';
const fail=(code,status)=>{throw new PaymentContractError(code,status);};
const fixedReceipt=paymentId=>'gs_'+createHash('sha256').update(paymentId).digest('hex').slice(0,36);
import {test} from 'node:test';

const IDs={buyer:'11111111-1111-4111-8111-111111111111',foreign:'22222222-2222-4222-8222-222222222222',
  order:'33333333-3333-4333-8333-333333333333',payment:'44444444-4444-4444-8444-444444444444',
  claim:'55555555-5555-4555-8555-555555555555',refund:'66666666-6666-4666-8666-666666666666'};
const testConfig={mode:'test',allowTest:true,keyId:'rzp_test_DUMMY0000001',keySecret:'local-fake-key-secret-ONLY',
  webhookSecret:'local-fake-webhook-secret-ONLY',previousWebhookSecret:'old-fake-webhook-secret-ONLY',accountId:'acc_MOCK1'};
const principal={userId:IDs.buyer};
const signature=(raw,key=testConfig.webhookSecret)=>createHmac('sha256',key).update(raw).digest('hex');
const rejects=(promise,code)=>assert.rejects(promise,{name:'PaymentContractError',code});
function setup({config=testConfig,ambiguous=false,mismatchAmount=false,failCommit=false,failRecord=false,salesEnabled=true,merchantVerified=true}={}){
  const providerOrderId='order_SYNTH1',providerPaymentId='pay_SYNTH1',providerRefundId='rfnd_SYNTH1';
  let binding=null,postCount=0,requestCount=0,evidenceCommitCount=0;
  const events=new Map(),digests=new Set(),observations=[];
  let remotePayment={entity:'payment',id:providerPaymentId,order_id:providerOrderId,amount:3000,currency:'INR',
      status:'captured',captured:true,amount_refunded:0,email:'not-a-real-account@example.invalid',contact:'never-stored'},
    remoteRefund={entity:'refund',id:providerRefundId,payment_id:providerPaymentId,amount:2500,currency:'INR',status:'processed'};
  const ctx={provider:'RAZORPAY',mode:config.mode,accountId:config.accountId};
  const guard=o=>assert.ok(o?.provider===ctx.provider&&o.mode===ctx.mode&&o.accountId===ctx.accountId);
  const store={
    async authorize(o){guard(o);return {...ctx,allowed:true,durable:true,canonicalLedger:true,merchantVerified,liveLaunchApproved:false,liveVerificationApproved:false,salesEnabled};},
    async claimIntent(o){guard(o); if(o.orderId!==IDs.order||o.userId!==IDs.buyer) fail('not_owned',403);
      if(binding) return {...binding};
      binding={...ctx,orderId:IDs.order,paymentId:IDs.payment,buyerUserId:IDs.buyer,currency:'INR',amountMinor:3000,claimId:IDs.claim,state:'WORKING'};
      return {...binding,state:'CLAIMED'};
    },
    async completeIntent(o){guard(o);assert.equal(o.paymentId,IDs.payment);assert.equal(o.claimId,IDs.claim);
      if(failCommit) throw Error('lost db response');
      binding={...binding,state:'OPEN',providerOrderId:o.providerOrderId,providerOrderStatus:o.providerOrderStatus};
      return {...binding};
    },
    async markAmbiguous(o){guard(o); assert.equal(o.claimId,IDs.claim); if(binding.state!=='OPEN') binding={...binding,state:'REVIEW'};},
    async findBuyerIntent(o){guard(o);if(o.orderId!==IDs.order||o.userId!==IDs.buyer) return null;return binding?{...binding}:null;},
    async findProviderIntent(o){guard(o);return binding?.providerOrderId===o.providerOrderId?{...binding}:null;},
    async findRefundBinding(o){guard(o);if(o.paymentId!==IDs.payment||(o.refundId!==IDs.refund&&o.providerRefundId!==providerRefundId))return null;
      return {paymentId:IDs.payment,refundId:IDs.refund,providerPaymentId,providerRefundId,amountMinor:2500,currency:'INR'};
    },
    async recordEvidence(o){guard(o); if(failRecord)throw Error('transaction unavailable');
      // Mock port: enforce stable event ID + raw digest conflict; stable digest replay
      // across changed header ID. A real implementation uses durable SQL uniqueness.
      if(events.has(o.providerEventId)) {
        if(events.get(o.providerEventId)!==o.digest)fail('conflicting_event_header',409);
        return {result:'DUPLICATE'};
      }
      if(digests.has(o.digest)) return {result:'DUPLICATE'};
      events.set(o.providerEventId,o.digest);digests.add(o.digest);evidenceCommitCount++;
      observations.push(structuredClone(o));
      return {result:o.kind.includes('REVIEW')||o.kind.includes('UNBOUND')||(o.canonicalPaymentId&&(o.data.amountMinor!==3000||o.data.currency!=='INR') )?'REVIEW':'COMMITTED'};
    }
  };
  async function fetchImpl(url,options){
    requestCount++;
    assert.ok(url.startsWith('https://api.razorpay.com/v1/'));
    assert.equal(options.redirect,'error');assert.ok(options.signal instanceof AbortSignal);
    assert.equal(options.headers.Authorization,'Basic '+Buffer.from(config.keyId+':'+config.keySecret).toString('base64'));
    if(url.endsWith('/orders')&&options.method==='POST'){
      postCount++;
      const body=JSON.parse(options.body);assert.equal(body.amount,3000);assert.equal(body.currency,'INR');
      assert.equal(body.receipt,fixedReceipt(IDs.payment));assert.equal(body.receipt.length,39);assert.equal(body.partial_payment,false);
      if(ambiguous)throw Error('timeout after provider created');
      return {ok:true,json:async()=>({entity:'order',id:providerOrderId,amount:mismatchAmount?3001:3000,amount_due:mismatchAmount?3001:3000,amount_paid:0,currency:'INR',receipt:body.receipt,status:'created'})};
    }
    assert.equal(options.method,'GET');
    if(url.endsWith('/payments/'+providerPaymentId))return {ok:true,json:async()=>({...remotePayment})};
    if(url.endsWith('/refunds/'+providerRefundId))return {ok:true,json:async()=>({...remoteRefund})};
    throw Error('unexpected outbound request');
  }
  const service=createCommercialPaymentService({config,store,fetchImpl});
  const start=()=>service.start({principal,orderId:IDs.order,amountMinor:99999}); // caller amount must not affect provider
  const cb=()=>({principal,orderId:IDs.order,providerPaymentId,providerOrderId,
    signature:signature(Buffer.from(providerOrderId+'|'+providerPaymentId),config.keySecret)});
  const body=(event='payment.captured',account=config.accountId)=>Buffer.from(JSON.stringify({entity:'event',account_id:account,event,payload:{
    payment:{entity:{id:providerPaymentId,order_id:providerOrderId,status:'authorized',captured:false}},
    refund:{entity:{id:providerRefundId,payment_id:providerPaymentId}}
  }}));
  const wb=(rawBody=body(),providerEventId='evt_TEST1',key=config.webhookSecret)=>service.webhook({rawBody,providerEventId,signature:signature(rawBody,key)});
  return {service,start,cb,body,wb,observations,store,setPayment:p=>remotePayment={...remotePayment,...p},
    setRefund:r=>remoteRefund={...remoteRefund,...r},
    counts:()=>({postCount,requestCount,evidenceCommitCount}),binding:()=>binding};
}
test('default off, switches and environment matching fail closed without network',async()=>{
  let calls=0;const f=()=>{calls++;throw Error('network');};
  const off=createCommercialPaymentService({fetchImpl:f});
  for(const name of ['start','webhook','checkout','inspectRefund'])await rejects(off[name](),'commercial_payments_disabled');
  assert.throws(()=>createCommercialPaymentService({config:{...testConfig,allowTest:false},fetchImpl:f}),{code:'activation_switch_off'});
  assert.throws(()=>createCommercialPaymentService({config:{...testConfig,keyId:'rzp_live_BAD'},fetchImpl:f}),{code:'private_provider_configuration_invalid'});
  assert.equal(calls,0);
});
test('live keys and explicit environment switch alone are insufficient',async()=>{
  const h=setup({config:{...testConfig,mode:'live',allowLive:true,keyId:'rzp_live_DUMMY_NOT_REAL'}});
  await rejects(h.start(),'commercial_activation_gate_closed');
  assert.equal(h.counts().postCount,0);
});
test('one durable claim, canonical amount only, same order retry and concurrent clicks',async()=>{
  const h=setup();
  const both=await Promise.allSettled([h.start(),h.start()]);
  assert.equal(both.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(h.counts().postCount,1);
  const x=await h.start();
  assert.equal(h.counts().postCount,1);assert.equal(x.amountMinor,3000);
  assert.equal(x.providerOrderId,'order_SYNTH1');assert.equal(x.keyId,testConfig.keyId);
  assert.deepEqual(Object.keys(x).sort(),['amountMinor','currency','keyId','mode','providerOrderId'].sort());
});
test('wrong buyer and paused sales have no provider side effects',async()=>{
  const h=setup(),paused=setup({salesEnabled:false});
  await rejects(h.service.start({principal:{userId:IDs.foreign},orderId:IDs.order}),'not_owned');
  await rejects(paused.start(),'commercial_activation_gate_closed');
  assert.equal(h.counts().postCount+paused.counts().postCount,0);
});
for (const scenario of [{ambiguous:true},{mismatchAmount:true},{failCommit:true}]) {
  test('ambiguous POST or binding response locks review, never retries '+JSON.stringify(scenario),async()=>{
    const h=setup(scenario);await rejects(h.start(),'payment_creation_review_required');
    assert.equal(h.binding().state,'REVIEW');await rejects(h.start(),'payment_creation_review_required');assert.equal(h.counts().postCount,1);
  });
}
test('signed checkout authoritative amount, identity, status; tamper and no PII',async()=>{
  const h=setup();await h.start();
  await rejects(h.service.checkout({...h.cb(),signature:'0'.repeat(64)}),'checkout_signature_invalid');
  await rejects(h.service.checkout({...h.cb(),providerOrderId:'order_OTH'}),'checkout_owner_or_order_mismatch');
  await rejects(h.service.checkout({...h.cb(),principal:{userId:IDs.foreign}}),'payment_binding_missing');
  const x=await h.service.checkout(h.cb());assert.equal(x.result,'COMMITTED');
  const e=h.observations[0];assert.equal(e.data.captureCandidate,true);assert.equal(e.data.amountMinor,3000);
  assert.ok(!JSON.stringify(e).includes('contact')&&!JSON.stringify(e).includes('@'));
  assert.equal((await h.service.checkout(h.cb())).result,'DUPLICATE');
  h.setPayment({amount:3001});assert.equal((await h.service.checkout(h.cb())).result,'REVIEW');
  assert.equal(h.observations.at(-1).data.captureCandidate,false);assert.equal(h.observations.at(-1).data.amountMinor,3001);
});
test('pay authorization is not captured; later authoritative status does not downgrade',async()=>{
  const h=setup();await h.start();h.setPayment({status:'authorized',captured:false});
  assert.equal((await h.service.checkout(h.cb())).result,'COMMITTED');
  assert.equal(h.observations.at(-1).data.captureCandidate,false);
  h.setPayment({status:'captured',captured:true});
  assert.equal((await h.service.checkout(h.cb())).result,'COMMITTED');assert.equal(h.observations.at(-1).data.captureCandidate,true);
  assert.equal((await h.wb(h.body('payment.authorized'),'evt_AFTER')).result,'COMMITTED');
  assert.equal(h.observations.at(-1).data.providerState,'captured');
});
test('raw webhook tamper, merchant, event id, replay with changed header and old secret',async()=>{
  const h=setup();await h.start();const raw=h.body();
  const count=h.counts().requestCount;
  await rejects(h.service.webhook({rawBody:Buffer.concat([raw,Buffer.from(' ')]),signature:signature(raw),providerEventId:'evt_BAD'}),'webhook_signature_invalid');
  await rejects(h.wb(h.body('payment.captured','acc_OTHER')),'webhook_merchant_mismatch');
  await rejects(h.wb(raw,'../BAD'),'invalid_webhook_request');
  assert.equal(h.counts().requestCount,count);
  assert.equal((await h.wb(raw,'evt_FIRST',testConfig.previousWebhookSecret)).result,'COMMITTED');
  assert.equal((await h.wb(raw,'evt_FIRST')).result,'DUPLICATE');
  assert.equal((await h.wb(raw,'evt_OTHERHEADER')).result,'DUPLICATE');
  assert.equal(h.counts().evidenceCommitCount,1);
  await rejects(h.wb(h.body('payment.failed'),'evt_FIRST'),'conflicting_event_header');
});
test('refund candidate only after exact approved provider refund binding and authoritative refund amount',async()=>{
  const h=setup();await h.start();h.setPayment({amount_refunded:2500});
  let x=await h.wb(h.body('refund.processed'),'evt_REF1');assert.equal(x.result,'COMMITTED');
  assert.equal(h.observations.at(-1).data.refundCandidate,true);
  assert.equal(h.observations.at(-1).data.captureCandidate,false);
  assert.equal(h.observations.at(-1).data.refundMinor,2500);
  x=await h.service.inspectRefund({principal,orderId:IDs.order,refundId:IDs.refund});
  assert.equal(x.result,'COMMITTED');
  h.setRefund({amount:2400});await h.wb(h.body('refund.created'),'evt_REF2');
  assert.equal(h.observations.at(-1).data.refundCandidate,false);
  await rejects(h.service.inspectRefund({principal,orderId:IDs.order,refundId:IDs.refund}),'refund_binding_missing');
});
test('unknown and settlement/dispute events remain review only; no financial assertion',async()=>{
  const h=setup();assert.equal((await h.wb()).result,'REVIEW');
  assert.equal(h.observations[0].kind,'UNBOUND_PROVIDER_EVENT');
  assert.equal((await h.wb(h.body('settlement.processed'),'evt_SET')).result,'REVIEW');
  assert.equal(h.observations.at(-1).kind,'PROVIDER_REVIEW');
  assert.equal(h.observations.at(-1).canonicalPaymentId,null);
});
test('webhook is not acknowledged when durable commit unavailable',async()=>{
  const h=setup({failRecord:true});await h.start();await assert.rejects(h.wb(),/transaction unavailable/);
  assert.equal(h.counts().evidenceCommitCount,0);
});
