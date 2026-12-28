import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createCommercialRefundWorker,createCommercialRefundPostgresPort} from './refund-worker-v2.mjs';
const refundId='11111111-1111-4111-8111-111111111111',paymentId='22222222-2222-4222-8222-222222222222',orderId='33333333-3333-4333-8333-333333333333',claimId='44444444-4444-4444-8444-444444444444';
const config={mode:'test',allowTest:true,allowRefunds:true,keyId:'rzp_test_MOCK',keySecret:'dummy-key-only-no-real',accountId:'acc_MOCK'};
const receipt='gr_'+createHash('sha256').update(refundId).digest('hex').slice(0,36),ctx={provider:'RAZORPAY',mode:'test',accountId:config.accountId};
function fixture({ambiguous=false,preflightMismatch=false,wrongReceipt=false,pending=false,commitFail=false,wrongAmount=false}={}){
 let state='APPROVED',remoteId=null,calls=[],post=0,journal=0,closed=0,refunded=preflightMismatch?100:0;
 let r={entity:'refund',id:'rfnd_MOCK',payment_id:'pay_MOCK',amount:700,currency:'INR',receipt,status:pending?'pending':'processed'};
 const view=()=>({...ctx,refundId,paymentId,orderId,claimId,providerOrderId:'order_MOCK',providerPaymentId:'pay_MOCK',providerRefundId:remoteId,amountMinor:700,paymentAmountMinor:1200,priorRefundedMinor:0,currency:'INR',state:state==='CLAIMED'?'WORKING':state});
 const store={
 async claim(){if(state==='APPROVED'){state='CLAIMED';return {...view(),state:'CLAIMED'};}return view();},
 async view(){return view();},
 async markReview(o){assert.equal(o.claimId,claimId);if(state!=='BOUND'){state='REVIEW';remoteId=o.providerRefundId??remoteId;}},
 async bind(o){assert.equal(o.claimId,claimId);assert.equal(o.amountMinor,700);assert.equal(o.receipt,receipt);remoteId=o.providerRefundId;state='BOUND';return view();},
 async recordEvidence(o){assert.equal(o.refundId,refundId);assert.equal(o.data.refundMinor,700);assert.equal(o.data.providerPaymentId,'pay_MOCK');assert.ok(!JSON.stringify(o).includes('private-email'));if(commitFail)throw Error('private DB failure');
  if(journal)return {result:'DUPLICATE'};if(o.data.refundCandidate){journal++;state='REFUNDED';return {result:'COMMITTED'};}return {result:'REVIEW'};},
 async finalize(){if(state!=='REFUNDED')return false;closed=1;return true;}
 };
 const fetchImpl=async(url,o)=>{calls.push([url,o.method]);assert.ok(url.startsWith('https://api.razorpay.com/v1/payments/pay_MOCK'));assert.equal(o.redirect,'error');assert.ok(o.signal instanceof AbortSignal);
  if(o.method==='POST'){post++;assert.deepEqual(JSON.parse(o.body),{amount:700,speed:'normal',receipt});refunded=pending?0:700;if(ambiguous)throw Error('timeout after provider accepted');return {ok:true,json:async()=>({...r,amount:wrongAmount?701:700})};}
  if(url.includes('/refunds/'))return {ok:true,json:async()=>({...r,receipt:wrongReceipt?'wrong':r.receipt})};
  return {ok:true,json:async()=>({entity:'payment',id:'pay_MOCK',order_id:'order_MOCK',amount:1200,currency:'INR',status:'captured',captured:true,amount_refunded:refunded,email:'private-email'})};};
 const worker=createCommercialRefundWorker({config,store,fetchImpl});
 return {worker,calls,counts:()=>({post,journal,closed,state}),observe:(amount,status)=>{refunded=amount;r.status=status;},settle:()=>{r.status='processed';refunded=700;}};
}
test('default disabled and explicit mode gates',async()=>{const off=createCommercialRefundWorker();await assert.rejects(off.issue({refundId}),{code:'commercial_refunds_disabled'});assert.throws(()=>createCommercialRefundWorker({config,store:{},fetchImpl:()=>{}}),{code:'commercial_refund_private_config_invalid'});});
test('one normal refund POST exact cents, receipt/refetch, one journal, verified closure',async()=>{const f=fixture();assert.deepEqual(await f.worker.issue({refundId,amountMinor:1}),{state:'REFUNDED',returnClosed:true});assert.deepEqual(await f.worker.issue({refundId}),{state:'REFUNDED',returnClosed:true});assert.deepEqual(f.counts(),{post:1,journal:1,closed:1,state:'REFUNDED'});});
test('ambiguous external POST never repeated, recover exact verified receipt through GET only',async()=>{const f=fixture({ambiguous:true});await assert.rejects(f.worker.issue({refundId}),{code:'commercial_refund_reconciliation_required'});assert.deepEqual(await f.worker.issue({refundId}),{state:'REVIEW'});assert.deepEqual(await f.worker.reconcile({refundId,providerRefundId:'rfnd_MOCK'}),{state:'REFUNDED',returnClosed:true});assert.equal(f.counts().post,1);assert.equal(f.counts().journal,1);});
test('prior provider total mismatch stops before POST; no journal',async()=>{const f=fixture({preflightMismatch:true});await assert.rejects(f.worker.issue({refundId}));assert.deepEqual(f.counts(),{post:0,journal:0,closed:0,state:'REVIEW'});});
test('bad provider response amount or receipt never posts canonical refund',async()=>{for(const o of [{wrongReceipt:true},{wrongAmount:true}]){const f=fixture(o);await assert.rejects(f.worker.issue({refundId}));assert.equal(f.counts().journal,0);assert.equal(f.counts().post,1);}});
test('pending refund means processing until authoritative provider confirmation',async()=>{const f=fixture({pending:true});assert.deepEqual(await f.worker.issue({refundId}),{state:'PROCESSING'});assert.equal(f.counts().journal,0);f.settle();assert.deepEqual(await f.worker.reconcile({refundId}),{state:'REFUNDED',returnClosed:true});assert.equal(f.counts().post,1);});
test('failed DB journal never returns success and no second provider post',async()=>{const f=fixture({commitFail:true});await assert.rejects(f.worker.issue({refundId}));assert.equal(f.counts().journal,0);assert.deepEqual(await f.worker.issue({refundId}),{state:'PROCESSING'});assert.equal(f.counts().post,1);});
test('worker PG port only fixed parameterized wrappers, failed commit propagates',async()=>{const calls=[],port=createCommercialRefundPostgresPort({runCommitted:async(sql,args)=>{calls.push([sql,args]);return {rows:[{value:true}]};}});const b={...ctx,refundId,claimId};await port.claim(b);await port.view(b);await port.markReview(b);await port.bind({...b,providerRefundId:'rfnd_MOCK',amountMinor:700,receipt});await port.recordEvidence({...b,providerEventId:"attack');--",digest:'a'.repeat(64),data:{refundId}});await port.finalize(b);assert.equal(calls.length,6);assert.ok(calls.every(([sql])=>sql.startsWith('SELECT gramsetu_refund_runtime.')&&!sql.includes('attack')));const broken=createCommercialRefundPostgresPort({runCommitted:async()=>{throw Error('commit failed');}});await assert.rejects(broken.claim(b),/commit failed/);});

for(const [amount,status,expected] of [[701,'pending','REVIEW'],[1200,'pending','REVIEW'],[701,'processed','REVIEW'],[700,'pending','PROCESSING'],[699,'processed','PROCESSING'],[700,'processed','REFUNDED']]){
 test('authoritative cumulative '+amount+' during '+status,async()=>{
  const f=fixture({pending:true});
  assert.equal((await f.worker.issue({refundId})).state,'PROCESSING');
  f.observe(amount,status);
  const response=await f.worker.reconcile({refundId});
  assert.equal(response.state,expected);
  assert.equal(f.counts().post,1);
  assert.equal(f.counts().journal,Number(expected==='REFUNDED'));
  assert.equal(f.counts().closed,Number(expected==='REFUNDED'));
 });
}

test('concurrent issue and excess readback never repeat a provider POST',async()=>{
 const f=fixture({pending:true});
 const request={refundId};
 const first=await Promise.all([f.worker.issue(request),f.worker.issue(request)]);
 assert.equal(first[0].state,'PROCESSING');
 assert.equal(first[1].state,'REVIEW');
 f.observe(701,'pending');
 for (const row of await Promise.all([f.worker.reconcile(request),f.worker.reconcile(request)])){
  assert.deepEqual(row,{state:'REVIEW'});
 }
 assert.deepEqual(f.counts(),{post:1,journal:0,closed:0,state:'BOUND'});
});
