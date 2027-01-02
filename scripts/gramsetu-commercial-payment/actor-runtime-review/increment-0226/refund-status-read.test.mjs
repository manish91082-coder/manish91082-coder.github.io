import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {createRefundStatusReader,createRefundStatusHandler,refundStatusAclSha256,refundStatusPinDigest,allowedRefundStatusSQL} from './refund-status-read.mjs';
const h=x=>createHash('sha256').update(x).digest('hex'),u=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),key=Buffer.alloc(32,0x33);
const pin={project:'project-qa-only',branch:'br-qa-only',database:'gramsetu_stock_test_918273645abc',deploymentId:'dpl_SYNTHETIC',sourceSha:'a'.repeat(40),hostname:'refund.example.invalid',backendBindingSha256:h('backend'),releaseId:null,testOfferScopeId:u(1),mode:'test',accountId:'acc_TEST',merchantId:u(2),keyId:'qa-refund-key',lane:'gs_refund_status_read',transportReviewSha256:h('transport'),roleReviewSha256:h('role'),testProfileSha256:'e'.repeat(64),allowlistSha256:refundStatusAclSha256};
const origin='https://'+pin.hostname,clock=()=>1700000000000;
const actor={userId:u(3),sessionId:'verified_dummysession'},scope={provider:'RAZORPAY',mode:'test',accountId:'acc_TEST',userId:actor.userId,sessionSha256:h(actor.sessionId),orderId:u(4),refundId:u(5),role:'OWNER'};
const status={orderId:scope.orderId,refundId:scope.refundId,state:'REFUNDED',amountMinor:2500,recordedRefundMinor:2500,currency:'INR',kind:'RETURN',canonicalRecorded:true};
const out={authorized:true,...scope,status};
function native(options={}){
 const calls=[];let disposed=0;
 const connect=async({lane})=>{assert.equal(lane,pin.lane);return {dispose(){disposed++},async query(sql,args){
  assert.ok(allowedRefundStatusSQL.includes(sql));calls.push(sql);
  if (sql.includes('.challenge()'))return {rows:[{value:{...Object.fromEntries(Object.entries(pin).filter(([k])=>k!=='testProfileSha256')),test_profile_sha256:pin.testProfileSha256,xid:'1234',pid:5678,...options.challenge}}]};
  if(sql.includes('.status(')){
   const expiry=1700000015,msg=['GS-REFUND-TEST-STATUS-v1',pin.testProfileSha256,pin.deploymentId,pin.project,pin.branch,pin.database,pin.sourceSha,pin.hostname,pin.backendBindingSha256,'-',pin.testOfferScopeId,pin.mode,pin.accountId,pin.merchantId,pin.lane,pin.keyId,pin.transportReviewSha256,pin.roleReviewSha256,pin.allowlistSha256,'1234',5678,scope.sessionSha256,scope.userId,scope.orderId,scope.refundId,scope.role,expiry].join('|');
   assert.deepEqual(args,[scope.userId,scope.sessionSha256,scope.orderId,scope.refundId,scope.role,scope.mode,scope.accountId,expiry,createHmac('sha256',key).update(msg).digest('hex')]);return {rows:[{value:options.result??out}]};
  }
  if(sql==='COMMIT'&&options.unknownCommit)throw Error('uncertain');
  return {rows:[]};
 }}};
 return {reader:createRefundStatusReader({enabled:true,pin,reviewPin:refundStatusPinDigest(pin),proofKey:key,connect,clock}),calls,get disposed(){return disposed}};
}
test('typed read contract exact bound refund and canonical journal status, no provider or worker access',async()=>{
 const n=native();assert.equal(refundStatusAclSha256,'ac3b42808549f5d75d0f27d1742594efa081786cbd6081d268efd37bfcd5a5b3');
 assert.deepEqual(await n.reader({...scope,signal:new AbortController().signal}),out);assert.equal(n.disposed,1);assert.equal(n.calls.length,7);
 assert.equal(await createRefundStatusReader()({}),null);
});
test('wrong pin, forged result, aborted and ambiguous commit fail closed without retry',async()=>{
 for(const opts of [{challenge:{test_profile_sha256:'f'.repeat(64)}},{challenge:{accountId:'acc_OTHER'}},{result:{...out,userId:u(99)}},{result:{...out,status:{...status,providerRefundId:'rfnd_LEAK'}}},{result:{...out,status:{...status,recordedRefundMinor:0}}},{unknownCommit:true}]){
  const n=native(opts);assert.equal(await n.reader({...scope,signal:new AbortController().signal}),null);assert.equal(n.disposed,1);assert.ok(n.calls.filter(x=>x==='COMMIT').length<=1);
 }
 const n=native();const a=new AbortController();a.abort();assert.equal(await n.reader({...scope,signal:a.signal}),null);assert.equal(n.calls.length,0);
 assert.equal(await n.reader({...scope,role:'REFUND_ISSUE',signal:new AbortController().signal}),null);
});
function req({headers={},body={orderId:scope.orderId,refundId:scope.refundId},method='POST',url=origin+'/refund/status'}={}){
 return new Request(url,{method,headers:{origin,'content-type':'application/json',...headers},...(method==='POST'?{body:JSON.stringify(body)}:{})});
}
test('same-origin host read-only owner projection and no-store response, default disabled',async()=>{
 const n=native(),handler=createRefundStatusHandler({enabled:true,pin,currentSession:async()=>actor,readStatus:n.reader,allowedOrigin:origin,limitRequest:async()=>true});
 const r=await handler(req());assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.deepEqual(await r.json(),status);
 assert.equal((await createRefundStatusHandler()(req())).status,503);
});
test('same-origin host denies cross-origin, bearer, role or actor supplied by browser; stale session and changed actor withhold result',async()=>{
 let reads=0,session=actor;const handler=createRefundStatusHandler({enabled:true,pin,currentSession:async()=>session,readStatus:async()=>{reads++;return out},allowedOrigin:origin,limitRequest:async()=>true});
 for(const bad of [req({headers:{origin:'https://other.invalid'}}),req({headers:{authorization:'Bearer DUMMY'}}),req({headers:{'sec-fetch-site':'cross-site'}}),req({body:{orderId:scope.orderId,refundId:scope.refundId,role:'FINANCE_STATUS'}}),req({method:'GET'}),req({body:{orderId:'a'.repeat(800),refundId:scope.refundId}})])assert.equal((await handler(bad)).status,403);
 assert.equal(reads,0);
 for(const fresh of [null,{...actor,sessionId:'replacement_session'},{...actor,userId:u(99)}]){
  let n=0;const handler=createRefundStatusHandler({enabled:true,pin,currentSession:async()=>n++===0?actor:fresh,readStatus:async()=>out,allowedOrigin:origin,limitRequest:async()=>true});
  const r=await handler(req());assert.equal(r.status,403);assert.deepEqual(await r.json(),{error:'refund_status_unavailable'});
 }
});
