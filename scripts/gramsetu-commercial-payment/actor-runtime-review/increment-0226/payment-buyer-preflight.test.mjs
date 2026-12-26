import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,createHash} from 'node:crypto';
import {createPaymentBuyerPreflightAuthorize,paymentPreflightPinDigest,paymentPreflightAclSha256,allowedPaymentPreflightSQL} from './payment-buyer-preflight.mjs';
const u='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',order='33333333-3333-4333-8333-333333333333',merchant='44444444-4444-4444-8444-444444444444',scopeId='55555555-5555-4555-8555-555555555555';
const key=Buffer.alloc(32,34),sessionSha256=createHash('sha256').update('fixture session').digest('hex');
const pin={project:'project-qa-only',branch:'br-qa-only',database:'gramsetu_stock_test_918273645abc',deploymentId:'dpl_SYNTHETIC',sourceSha:'a'.repeat(40),hostname:'payment.example.invalid',backendBindingSha256:'b'.repeat(64),releaseId:null,testOfferScopeId:scopeId,mode:'test',accountId:'acc_MOCK',merchantId:merchant,keyId:'qa-key-id',lane:'gs_payment_buyer_preflight',transportReviewSha256:'c'.repeat(64),roleReviewSha256:'d'.repeat(64),testProfileSha256:'e'.repeat(64),allowlistSha256:paymentPreflightAclSha256};
const clock=()=>1700000000000,q={provider:'RAZORPAY',mode:'test',accountId:pin.accountId,userId:u,sessionSha256,orderId:order,operation:'START'};
function fixture({wrongChallenge=false,wrongProfile=false,wrongResult=false,deny=false,unknownCommit=false,abort=false}={}){
 let calls=[],disposed=0;const ctl=new AbortController();
 const create=()=>createPaymentBuyerPreflightAuthorize({enabled:true,pin,reviewPin:paymentPreflightPinDigest(pin),proofKey:key,clock,connect:async({lane,signal})=>{
  assert.equal(lane,pin.lane);assert.equal(signal,ctl.signal);
  return {dispose:()=>disposed++,async query(sql,values){
   assert.ok(allowedPaymentPreflightSQL.includes(sql));calls.push([sql,values]);
   if(sql==='COMMIT'&&unknownCommit)throw Error('uncertain commit');
   if(sql.includes('.challenge('))return{rows:[{value:{...Object.fromEntries(Object.entries(pin).filter(([k])=>k!=='testProfileSha256')),test_profile_sha256:wrongProfile?'f'.repeat(64):pin.testProfileSha256,xid:'123',pid:456,...(wrongChallenge?{releaseId:other}:{})}}]};
   if(sql.includes('.authorize(')){
    const exp=1700000015;const msg=['GS-PAYMENT-TEST-BUYER-v1',pin.testProfileSha256,pin.deploymentId,pin.project,pin.branch,pin.database,pin.sourceSha,pin.hostname,pin.backendBindingSha256,'-',scopeId,pin.mode,pin.accountId,merchant,pin.lane,pin.keyId,pin.transportReviewSha256,pin.roleReviewSha256,pin.allowlistSha256,'123',456,sessionSha256,u,order,'START',exp].join('|');
    assert.deepEqual(values,[u,sessionSha256,order,'START','test',pin.accountId,exp,createHmac('sha256',key).update(msg).digest('hex')]);
    if(deny)throw Error('native deny');if(abort)ctl.abort();
    return{rows:[{value:{authorized:true,...q,...(wrongResult?{userId:other}:{})}}]};
   }
   return{rows:[]};
  }};
 }});
 return {create,ctl,calls,disposed:()=>disposed};
}
test('default closed; exact verified scope and single native transaction no generic SQL',async()=>{
 const off=createPaymentBuyerPreflightAuthorize();assert.equal(await off({...q,signal:new AbortController().signal}),null);
 const f=fixture(),auth=f.create();assert.deepEqual(await auth({...q,signal:f.ctl.signal}),{authorized:true,...q});assert.equal(f.disposed(),1);
 assert.equal(f.calls.length,7);assert.equal(f.calls.filter(([s])=>s.includes('.authorize(')).length,1);
});
test('pin and runtime exact route inputs, wrong provider/merchant/order proof denied',async()=>{
 assert.throws(()=>createPaymentBuyerPreflightAuthorize({enabled:true,pin,reviewPin:'0'.repeat(64),proofKey:key,connect:()=>{}}));
 const f=fixture(),auth=f.create();
 for(const extra of [{provider:'OTHER'},{accountId:'acc_WRONG'},{orderId:'bad'},{rawCookie:'forbidden'},{operation:'REFUND'}])assert.equal(await auth({...q,...extra,signal:f.ctl.signal}),null);
 assert.equal(f.calls.length,0);
});
test('wrong challenge, invalid exact result, native denial, abort and unknown commit fail closed; no retry',async()=>{
 for(const options of [{wrongProfile:true},{wrongChallenge:true},{wrongResult:true},{deny:true},{unknownCommit:true},{abort:true}]){
  const f=fixture(options);assert.equal(await f.create()({...q,signal:f.ctl.signal}),null);assert.equal(f.disposed(),1);
  assert.ok(f.calls.filter(([s])=>s.includes('.authorize(')).length<=1);
 }
});
