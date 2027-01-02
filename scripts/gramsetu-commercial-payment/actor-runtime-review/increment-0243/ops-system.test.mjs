import test from 'node:test';import assert from 'node:assert/strict';import {createHash,createHmac} from 'node:crypto';
import {createOpsSystemHandler,createOpsSystemReader,opsSystemPinDigest,opsSystemAclSha256,validOpsSystemResult} from './ops-system.mjs';
const actor='00000000-0000-4000-8000-000000000001',sha='a'.repeat(64),origin='https://test.invalid',pin={testProfileSha256:sha,project:'synthetic-local',branch:'br-localfixture',database:'gramsetu_stock_test_918273645abc',deploymentId:'dpl_TEST',lane:'gs_test_ops_system_read',keyId:'freshkey01',transportReviewSha256:sha,roleReviewSha256:sha,allowlistSha256:opsSystemAclSha256,origin},session={userId:actor,sessionId:'managed-session',expiresAtMs:Date.now()+60000},args={};
const sid=createHash('sha256').update(session.sessionId).digest('hex'),safe=()=>({testOnly:true,readOnly:true,signedProfileCurrent:true,databaseTestMode:true,scope:'SIGNED_ASSIGNED_PICKUP_ONLY',pickupOfferGateCurrent:true,pickupQuoteAvailable:true,liveDatabaseModeAllowed:false,liveActorWiringEnabled:false,liveReleasePresent:false,liveHomeRuntimeAuthorized:false,liveCenterCashRuntimeAuthorized:false,realPaymentModeAllowed:false,homeCodStatus:'NOT_AUTHORIZED_IN_TEST_DATABASE',hostHealth:'NOT_CHECKED',globalHealth:'NOT_CHECKED',aiControls:'UNAVAILABLE',legacyImageControls:'UNAVAILABLE'});
const req=(body=args,headers={},path='/api/gramsetu/ops-system/read')=>new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/json','x-gramsetu-expected-actor':actor,...headers},body:JSON.stringify(body)});
const envelope=r=>({authorized:true,userId:actor,sessionSha256:sid,result:r});
test('strict status, no false global health or live capability, no raw fields',()=>{
 assert.ok(validOpsSystemResult(safe()));assert.ok(validOpsSystemResult({...safe(),pickupOfferGateCurrent:false,pickupQuoteAvailable:false}));
 for(const bad of [{...safe(),liveActorWiringEnabled:true},{...safe(),globalHealth:'HEALTHY'},{...safe(),rawOrderId:actor},{...safe(),pickupOfferGateCurrent:false},{...safe(),aiControls:'ENABLED'},{...safe(),realPaymentModeAllowed:true}])assert.equal(validOpsSystemResult(bad),false);
});
test('handler default closed, strict input, actor/session recheck and stripped public result',async()=>{
 assert.equal((await createOpsSystemHandler()(req())).status,503);let n=0;const base={enabled:true,pin,currentSession:async()=>session,limitRequest:async()=>true,readSystem:async()=>envelope(safe())};const h=createOpsSystemHandler(base);
 const response=await h(req());assert.equal(response.status,200);assert.deepEqual(await response.json(),safe());assert.equal(response.headers.get('cache-control'),'private, no-store');
 for(const b of [{...args,p_order:actor},{...args,p_actor:actor},{p_limit:0},{p_limit:5},{...args,p_mode:'live'}])assert.equal((await h(req(b))).status,403);
 for(const headers of [{authorization:'Bearer fake'},{'content-encoding':'gzip'},{origin:'https://other.invalid'}, {'x-gramsetu-expected-actor':'bad'}])assert.equal((await h(req(args,headers))).status,403);
 assert.equal((await h(req(args,{},'/api/gramsetu/ops-system/read?order=x'))).status,403);
 assert.equal((await createOpsSystemHandler({...base,currentSession:async()=>++n===1?session:{...session,sessionId:'changed'}})(req())).status,403);
 assert.equal((await createOpsSystemHandler({...base,readSystem:async()=>envelope({...safe(),actorId:actor})})(req())).status,403);
 let identityCalls=0;assert.equal((await createOpsSystemHandler({...base,limitRequest:async()=>false,currentSession:async()=>{identityCalls++;return session;}})(req())).status,403);assert.equal(identityCalls,0);
});
test('reader exact native challenge/HMAC/read committed and disposal, no raw/fallback on failure',async()=>{
 const ch={test_profile_sha256:sha,deployment_id:pin.deploymentId,project:pin.project,branch:pin.branch,database:pin.database,lane:pin.lane,key_id:pin.keyId,transport_review_sha256:sha,role_review_sha256:sha,allowlist_sha256:pin.allowlistSha256,xid:'12',pid:3};
 const key=Buffer.alloc(32,1);
 for(const bad of [null,'wrongBranch','raw','wrongIsolation']){
  let disposed=false,committed=false;const reader=createOpsSystemReader({enabled:true,pin,reviewPin:opsSystemPinDigest(pin),proofKey:key,connect:async()=>({query:async(sql,params)=>{
   if(sql.includes('transaction_isolation'))return {rows:[{value:bad==='wrongIsolation'?'repeatable read':'read committed'}]};
   if(sql.includes('.challenge'))return {rows:[{value:bad==='wrongBranch'?{...ch,branch:'br-wrong'}:ch}]};
   if(sql.includes('.read_system')){
    const expiry=params[2],msg=['GS-OPS-SYSTEM-TEST-v1',sha,pin.deploymentId,pin.project,pin.branch,pin.database,pin.lane,pin.keyId,sha,sha,pin.allowlistSha256,ch.xid,ch.pid,sid,actor,expiry].join('|');
    assert.deepEqual(params,[actor,sid,expiry,createHmac('sha256',key).update(msg).digest('hex')]);
    return {rows:[{value:envelope(bad==='raw'?{...safe(),actorId:actor}:safe())}]};
   }
   if(sql==='COMMIT')committed=true;return {rows:[]};
  },dispose:async()=>{disposed=true;}})});
  const r=await reader({...args,userId:actor,sessionSha256:sid,signal:new AbortController().signal});assert.equal(!!r,!bad);assert.equal(committed,!bad);assert.equal(disposed,true);
 }
});
