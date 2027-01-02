import {test} from 'node:test';import assert from 'node:assert/strict';import {createHash,createHmac} from 'node:crypto';
import {createRefundDiscoveryReader,createRefundDiscoveryHandler,refundDiscoveryAclSha256,refundDiscoveryPinDigest,allowedRefundDiscoverySQL} from './refund-status-discovery.mjs';
const h=x=>createHash('sha256').update(x).digest('hex'),u=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),key=Buffer.alloc(32,0x44);
const pin={project:'project-qa-only',branch:'br-qa-only',database:'gramsetu_stock_test_918273645abc',deploymentId:'dpl_SYNTHETIC',sourceSha:'a'.repeat(40),hostname:'refund.example.invalid',backendBindingSha256:h('backend'),releaseId:null,testOfferScopeId:u(1),mode:'test',accountId:'acc_TEST',merchantId:u(2),keyId:'qa-discovery-key',lane:'gs_refund_status_discovery',transportReviewSha256:h('transport'),roleReviewSha256:h('role'),testProfileSha256:'e'.repeat(64),allowlistSha256:refundDiscoveryAclSha256};
const origin='https://'+pin.hostname,clock=()=>1700000000000;
const actor={userId:u(3),sessionId:'verified_dummy_session',expiresAtMs:clock()+60000},scope={userId:actor.userId,sessionSha256:h(actor.sessionId),role:'OWNER',action:'LIST',offset:0};
const row={handle:h('opaque'),orderLabel:'GS-REF-0123456789AB',state:'REFUNDED',amountMinor:2500,recordedRefundMinor:2500,currency:'INR',kind:'RETURN',canonicalRecorded:true};
const page={rows:[row],nextOffset:null},out={authorized:true,...scope,result:page};
function native(options={}){
 const calls=[];let disposed=0;const input=options.scope??scope,proofScope={...input};delete proofScope.handle;
 const connect=async({lane})=>{assert.equal(lane,pin.lane);return {dispose(){disposed++},async query(sql,args){
  assert.ok(allowedRefundDiscoverySQL.includes(sql));calls.push(sql);
  if(sql.includes('.challenge()'))return {rows:[{value:{...Object.fromEntries(Object.entries(pin).filter(([k])=>k!=='testProfileSha256')),test_profile_sha256:pin.testProfileSha256,xid:'1234',pid:5678,...options.challenge}}]};
  if(sql.includes('.list_status(')||sql.includes('.read_status(')){
   const expiry=1700000015,msg=['GS-REFUND-TEST-DISCOVERY-v1',pin.testProfileSha256,pin.deploymentId,pin.project,pin.branch,pin.database,pin.sourceSha,pin.hostname,pin.backendBindingSha256,'-',pin.testOfferScopeId,pin.mode,pin.accountId,pin.merchantId,pin.lane,pin.keyId,pin.transportReviewSha256,pin.roleReviewSha256,pin.allowlistSha256,'1234',5678,input.sessionSha256,input.userId,input.role,input.action,input.offset,input.handle??'-',expiry].join('|');
   assert.deepEqual(args,[input.userId,input.sessionSha256,input.role,input.offset,...(input.action==='READ'?[input.handle]:[]),expiry,createHmac('sha256',key).update(msg).digest('hex')]);
   return {rows:[{value:options.result??{authorized:true,...proofScope,result:input.action==='READ'?row:page}}]};
  }
  if(sql==='COMMIT'&&options.unknown)throw Error('uncertain');
  return {rows:[]};
 }}};
 return {reader:createRefundDiscoveryReader({enabled:true,pin,reviewPin:refundDiscoveryPinDigest(pin),proofKey:key,connect,clock}),calls,get disposed(){return disposed}};
}
test('exact native list/read opaque projections and ACL, default off',async()=>{
 assert.equal(refundDiscoveryAclSha256,'6b64fdcdd158707a3d3e066e1ecdb6deb74662b99e360135acef303cf558bbf3');
 const n=native();assert.deepEqual(await n.reader({...scope,signal:new AbortController().signal}),out);assert.equal(n.calls.length,7);assert.equal(n.disposed,1);
 const s={...scope,action:'READ',handle:row.handle},r=native({scope:s});assert.deepEqual((await r.reader({...s,signal:new AbortController().signal})).result,row);
 assert.equal(await createRefundDiscoveryReader()({}),null);
});
test('native unexpected IDs, provider refs, malformed labels, forgery, wrong pin, abort and unknown commit fail closed',async()=>{
 for(const opt of [{challenge:{test_profile_sha256:'f'.repeat(64)}},{challenge:{accountId:'acc_WRONG'}},{result:{...out,userId:u(9)}},{result:{...out,result:{rows:[{...row,orderId:u(4)}],nextOffset:null}}},{result:{...out,result:{rows:[{...row,providerRefundId:'rfnd_LEAK'}],nextOffset:null}}},{result:{...out,result:{rows:[{...row,orderLabel:u(4)}],nextOffset:null}}},{result:{...out,result:{rows:[row,row],nextOffset:null}}},{unknown:true}]){
  const n=native(opt);assert.equal(await n.reader({...scope,signal:new AbortController().signal}),null);assert.equal(n.disposed,1);assert.ok(n.calls.filter(x=>x==='COMMIT').length<=1);
 }
 const n=native(),ac=new AbortController();ac.abort();assert.equal(await n.reader({...scope,signal:ac.signal}),null);assert.equal(n.calls.length,0);
});
function req({body={offset:0},headers={},method='POST'}={}){return new Request(origin+'/refund/discovery',{method,headers:{origin,'content-type':'application/json','x-gramsetu-expected-actor':actor.userId,...headers},...(method==='POST'?{body:JSON.stringify(body)}:{})});}
test('host same-origin role and action fixed, bounded body, no-store list/read',async()=>{
 const n=native(),handler=createRefundDiscoveryHandler({enabled:true,pin,currentSession:async()=>actor,readDiscovery:n.reader,allowedOrigin:origin,limitRequest:async()=>true,clock});
 const r=await handler(req());assert.equal(r.status,200);assert.deepEqual(await r.json(),page);assert.equal(r.headers.get('cache-control'),'no-store');
 const s={...scope,action:'READ',handle:row.handle},rd=native({scope:s});const reader=createRefundDiscoveryHandler({enabled:true,pin,currentSession:async()=>actor,readDiscovery:rd.reader,allowedOrigin:origin,limitRequest:async()=>true,clock,action:'READ'});
 assert.deepEqual(await (await reader(req({body:{offset:0,handle:row.handle}}))).json(),row);
 assert.equal((await createRefundDiscoveryHandler()(req())).status,503);
});
test('host cross-origin, browser role/ID, expired/replaced actor/session, bearer all denied',async()=>{
 let count=0;
 const handler=createRefundDiscoveryHandler({enabled:true,pin,currentSession:async()=>actor,readDiscovery:async()=>{count++;return out},allowedOrigin:origin,limitRequest:async()=>true,clock});
 for(const q of [req({headers:{origin:'https://evil.invalid'}}),req({headers:{authorization:'Bearer dummy'}}),req({headers:{'sec-fetch-site':'cross-site'}}),req({headers:{'x-gramsetu-expected-actor':u(5)}}),req({body:{offset:0,role:'FINANCE_STATUS'}}),req({body:{offset:0,orderId:u(4)}}),req({body:{offset:1}}),req({body:{offset:'a'.repeat(600)}}),req({method:'GET'})])assert.equal((await handler(q)).status,403);
 assert.equal(count,0);
 for(const fresh of [null,{...actor,sessionId:'replacement_session'},{...actor,userId:u(99)},{...actor,expiresAtMs:clock()}]){
  let reads=0;const h=createRefundDiscoveryHandler({enabled:true,pin,currentSession:async()=>reads++===0?actor:fresh,readDiscovery:async()=>out,allowedOrigin:origin,limitRequest:async()=>true,clock});
  assert.equal((await h(req())).status,403);
 }
});
