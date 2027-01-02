import {test} from 'node:test';import assert from 'node:assert/strict';import {createHash,createHmac} from 'node:crypto';
import {createPaymentBuyerPreflightAuthorize,paymentPreflightPinDigest,paymentPreflightAclSha256} from './payment-buyer-preflight.mjs';
import {createRefundStatusReader,refundStatusPinDigest,refundStatusAclSha256} from './refund-status-read.mjs';
import {createRefundDiscoveryReader,refundDiscoveryPinDigest,refundDiscoveryAclSha256} from './refund-status-discovery.mjs';
const h=x=>createHash('sha256').update(x).digest('hex'),u=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),key=Buffer.alloc(32,0x77),clock=()=>1700000000000;
const base={project:'project-review-only',branch:'br-reviewonly',database:'gramsetu_release',deploymentId:'dpl_LOCALONLY',sourceSha:'a'.repeat(40),hostname:'protected.example.invalid',backendBindingSha256:h('backend'),releaseId:u(1),testOfferScopeId:null,mode:'live',accountId:'acc_DUMMYONLY',merchantId:u(2),keyId:'dummy-contract-key',transportReviewSha256:h('transport'),roleReviewSha256:h('role')};
const scope={provider:'RAZORPAY',mode:'live',accountId:base.accountId,userId:u(3),sessionSha256:h('session'),orderId:u(4)};
const row={state:'REFUNDED',amountMinor:2500,recordedRefundMinor:2500,currency:'INR',kind:'RETURN',canonicalRecorded:true};
const variants=[
 {make:createPaymentBuyerPreflightAuthorize,digest:paymentPreflightPinDigest,lane:'gs_payment_buyer_preflight',acl:paymentPreflightAclSha256,domain:'GS-PAYMENT-BUYER-v1',input:{...scope,operation:'STATUS'},args:[scope.userId,scope.sessionSha256,scope.orderId,'STATUS','live',scope.accountId],tail:[scope.orderId,'STATUS'],result:{authorized:true,...scope,operation:'STATUS'}},
 {make:createRefundStatusReader,digest:refundStatusPinDigest,lane:'gs_refund_status_read',acl:refundStatusAclSha256,domain:'GS-REFUND-STATUS-v1',input:{...scope,refundId:u(5),role:'OWNER'},args:[scope.userId,scope.sessionSha256,scope.orderId,u(5),'OWNER','live',scope.accountId],tail:[scope.orderId,u(5),'OWNER'],result:{authorized:true,...scope,refundId:u(5),role:'OWNER',status:{orderId:scope.orderId,refundId:u(5),...row}}},
 {make:createRefundDiscoveryReader,digest:refundDiscoveryPinDigest,lane:'gs_refund_status_discovery',acl:refundDiscoveryAclSha256,domain:'GS-REFUND-DISCOVERY-v1',input:{userId:scope.userId,sessionSha256:scope.sessionSha256,role:'OWNER',action:'LIST',offset:0},args:[scope.userId,scope.sessionSha256,'OWNER',0],tail:['OWNER','LIST',0,'-'],result:{authorized:true,userId:scope.userId,sessionSha256:scope.sessionSha256,role:'OWNER',action:'LIST',offset:0,result:{rows:[{...row,handle:h('opaque'),orderLabel:'GS-REF-0123456789AB'}],nextOffset:null}}}
];
for(const v of variants)test('LIVE proof format remains unchanged (mock contract only): '+v.lane,async()=>{
 const pin={...base,lane:v.lane,allowlistSha256:v.acl};let calls=0;const expiry=1700000015;
 const connect=async()=>({dispose(){},async query(sql,args){calls++;if(sql.includes('.challenge()'))return {rows:[{value:{...pin,xid:'1234',pid:5678}}]};if(sql.includes('.authorize(')||sql.includes('.status(')||sql.includes('.list_status(')){
  const msg=[v.domain,pin.deploymentId,pin.project,pin.branch,pin.database,pin.sourceSha,pin.hostname,pin.backendBindingSha256,pin.releaseId,'-',pin.mode,pin.accountId,pin.merchantId,pin.lane,pin.keyId,pin.transportReviewSha256,pin.roleReviewSha256,pin.allowlistSha256,'1234',5678,scope.sessionSha256,scope.userId,...v.tail,expiry].join('|');
  assert.deepEqual(args,[...v.args,expiry,createHmac('sha256',key).update(msg).digest('hex')]);return {rows:[{value:v.result}]};}return {rows:[]};}});
 const reader=v.make({enabled:true,pin,reviewPin:v.digest(pin),proofKey:key,connect,clock});assert.deepEqual(await reader({...v.input,signal:new AbortController().signal}),v.result);assert.equal(calls,7);
 const wrong={...pin,testProfileSha256:h('forbidden live field')};assert.throws(()=>v.make({enabled:true,pin:wrong,reviewPin:v.digest(wrong),proofKey:key,connect,clock}));
});
