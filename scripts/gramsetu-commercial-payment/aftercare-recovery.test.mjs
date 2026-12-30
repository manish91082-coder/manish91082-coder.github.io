import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createPickupAftercareRecovery,createRestrictedAftercareRunner,AFTERCARE_RECOVERY_STATEMENTS as Q} from './aftercare-recovery.mjs';
const id=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
const job={refundId:id(1),packetSha256:'a'.repeat(64)};
const cfg={mode:'test',allowRead:true,allowTest:true,accountId:'acc_QA',keyId:'rzp_test_QA',keySecret:'synthetic-only-secret'};
const packet={refundId:id(1),packetSha256:job.packetSha256,mode:'test',accountId:'acc_QA',provider:'RAZORPAY',kind:'CANCELLATION',claimId:id(2),orderId:id(3),paymentId:id(4),providerRefundId:'rfnd_QA',providerPaymentId:'pay_QA',providerOrderId:'order_QA',currency:'INR',amountMinor:3000,priorRefundedMinor:0,paymentAmountMinor:3000,state:'REVIEW'};
const r={entity:'refund',id:'rfnd_QA',payment_id:'pay_QA',amount:3000,currency:'INR',receipt:'gr_'+createHash('sha256').update(job.refundId).digest('hex').slice(0,36),status:'processed'};
const p={entity:'payment',id:'pay_QA',order_id:'order_QA',amount:3000,currency:'INR',captured:true,status:'refunded',amount_refunded:3000};
function fixture({override={},refund={},payment={},commit=false,invalid=false,throwDB=false,throwProvider=false}={}){
 const b={...packet,...override},calls=[],fetches=[];
 const runCommitted=async (sql,a)=>{
  calls.push(sql);assert.ok(Q.includes(sql));assert.deepEqual(a.slice(0,4),[job.refundId,cfg.accountId,'test',job.packetSha256]);
  if(throwDB)throw Error('DB ambiguous');
  if(invalid)throw Error('packet mismatch');
  let v;
  if(sql===Q[0])v={...b};
  if(sql===Q[1]){assert.equal(a[5],b.providerRefundId);b.state='BOUND';v={...b};}
  if(sql===Q[2]){assert.equal(JSON.parse(a[6]).captureCandidate,false);b.state='REFUNDED';v={result:'COMMITTED'};}
  if(sql===Q[3])v=false;
  if(sql===Q[4]){assert.equal(a[4],b.orderId);v=id(11);}
  return {rows:[{value:v}]};
 };
 const fetchImpl=async (url,opts)=>{
  fetches.push([url,opts]);assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');
  if(throwProvider)throw Error('provider unavailable');
  const path=new URL(url).pathname;
  let v=path.includes('/refunds/')?{...r,...refund}:path==='/v1/orders/order_QA'?{entity:'order',id:'order_QA',status:'paid',currency:'INR',amount:3000,amount_paid:3000,amount_due:0,attempts:1}:path.endsWith('/payments')?{entity:'collection',count:1,items:[{...p,...payment}]}:{...p,...payment};
  return new Response(JSON.stringify(v));
 };
 return {api:createPickupAftercareRecovery({config:{...cfg,allowEvidenceCommit:commit},runCommitted,fetchImpl}),calls,fetches,b};
}
test('default off; never issue/claim; verify-only reads even when clicked reconcile',async()=>{
 const off=createPickupAftercareRecovery();await assert.rejects(off.reconcile(job),/disabled/);assert.equal(off.issue,undefined);
 const f=fixture();assert.deepEqual(await f.api.reconcile(job),{state:'VERIFIED_PROVIDER_ONLY',canonicalState:'REVIEW',committed:false});assert.deepEqual(f.calls,[Q[0]]);assert.equal(f.fetches.length,2);await assert.rejects(f.api.observeCancellation(job),/commit_disabled/);
});
test('wrong packet, wrong refund/provider scope, unknown reference blocked before provider GET',async()=>{
 for(const options of [{invalid:true},{override:{providerRefundId:null}},{override:{amountMinor:0}},{override:{packetSha256:'b'.repeat(64)}}]){
  const f=fixture(options);await assert.rejects(f.api.verify(job));assert.equal(f.fetches.length,0);
 }
 const f=fixture();await assert.rejects(f.api.reconcile({...job,amount:1}));assert.deepEqual(f.calls,[]);
});
test('provider mismatch/partial, unavailable, pending do not become success',async()=>{
 const f=fixture({refund:{receipt:'bad'}});await assert.rejects(f.api.verify(job),/mismatch/);assert.deepEqual(f.calls,[Q[0]]);
 assert.equal((await fixture({payment:{amount_refunded:2500}}).api.verify(job)).state,'REVIEW');
 assert.equal((await fixture({refund:{status:'pending'}}).api.verify(job)).state,'PROCESSING');
 await assert.rejects(fixture({throwProvider:true}).api.verify(job),/unconfirmed/);
});
test('explicit recovery evidence commit + canonical re-read; replay does not issue money; observation independently awaits dual approval',async()=>{
 const f=fixture({commit:true});await assert.rejects(f.api.observeCancellation(job),/terminal/);
 assert.equal((await f.api.reconcile(job)).state,'REFUNDED');assert.equal(f.b.state,'REFUNDED');
 assert.equal((await f.api.reconcile(job)).state,'REFUNDED');
 assert.equal(f.calls.filter(s=>s===Q[1]).length,1);assert.equal(f.calls.filter(s=>s===Q[2]).length,1);
 assert.deepEqual(await f.api.observeCancellation(job),{observationId:id(11),state:'DUAL_REVIEW_REQUIRED'});
 assert.ok(f.fetches.every(x=>x[1].method==='GET'));
});
test('commit failure cannot be treated as success or repeated automatically',async()=>{
 const f=fixture({commit:true,throwDB:true});await assert.rejects(f.api.reconcile(job));assert.equal(f.calls.length,1);assert.equal(f.fetches.length,0);
});
test('restricted role and fixed statements; claim and generic SQL unavailable',async()=>{
 const cfg={connectionString:'postgresql://gs_recovery_qa:synth@ep-stage.us-east-2.aws.neon.tech/gsdb?sslmode=require',expected:{hostname:'ep-stage.us-east-2.aws.neon.tech',login:'gs_recovery_qa',database:'gsdb',role:'gramsetu_commercial_aftercare_recovery'},neon:()=>({query:async()=>({rows:[{value:true}]})}),roleVerified:true,reviewEvidenceSha256:'f'.repeat(64)};
 assert.throws(()=>createRestrictedAftercareRunner({...cfg,roleVerified:false}),/role_unverified/);
 const run=createRestrictedAftercareRunner(cfg);await assert.rejects(run('SELECT gramsetu_refund_runtime.claim($1,$2,$3)',[job.refundId,'acc_QA','test']),/statement_denied/);
 await assert.rejects(run('SELECT 1',[]),/statement_denied/);assert.deepEqual(await run(Q[0],[job.refundId,'acc_QA','test',job.packetSha256]),{rows:[{value:true}]});
});

test('pending observation cannot undercut a previously recorded refund',async()=>{
 const payment={status:'captured',amount_refunded:250},refund={amount:500,status:'pending'};
 const f=fixture({override:{kind:'RETURN',priorRefundedMinor:250,amountMinor:500},refund,payment});
 async function observe(total,state){
  payment.amount_refunded=total;
  assert.deepEqual(await f.api.reconcile(job),{state,canonicalState:'REVIEW',committed:false});
 }
 await observe(250,'PROCESSING');
 await observe(249,'REVIEW');
 await observe(249,'REVIEW');
 await observe(751,'REVIEW');
 refund.status='processed';
 await observe(750,'VERIFIED_PROVIDER_ONLY');
 refund.status='unknown';
 await assert.rejects(f.api.reconcile(job),/provider_binding_mismatch/);
 assert.deepEqual(f.calls,Array(6).fill(Q[0]));
 assert.equal(f.fetches.length,12);
 assert.ok(f.fetches.every(([,opts])=>opts.method==='GET'));
 assert.equal(f.b.state,'REVIEW');
});
