import {test} from 'node:test';import assert from 'node:assert/strict';import {createHash,createHmac} from 'node:crypto';
import {createStatementReader,createStatementHandler,statementAclSha256,statementPinDigest,allowedStatementSQL} from './beneficiary-statements.mjs';
const h=x=>createHash('sha256').update(x).digest('hex'),u=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),key=Buffer.alloc(32,0x88),clock=()=>1700000000000;
const pin={testProfileSha256:h('profile'),lane:'gs_test_commercial_statement_read',keyId:'qa-statement-key',transportReviewSha256:h('transport'),roleReviewSha256:h('role'),allowlistSha256:statementAclSha256,origin:'https://protected.example.invalid'};
const actor={userId:u(1),sessionId:'verified_dummy_session',expiresAtMs:clock()+60000},scope={userId:actor.userId,sessionSha256:h(actor.sessionId),role:'SELLER',offset:0};
const row={label:'GS-ST-0123456789AB',kind:'SELLER_PAYABLE',state:'REVIEWED_STATEMENT_MATCH',amountMinor:2000,currency:'INR',reviewCurrent:true,paidBySystem:false};
const wholesale={label:'GS-WH-0123456789AB',kind:'SUPPLIER_PAID_EVIDENCE',state:'RECORDED_PAID_TITLE',amountMinor:900,currency:'INR',paidBySystem:false};
const result={testOnly:true,scope:'PICKUP_AND_EXACT_WHOLESALE',rows:[row],nextOffset:null,wholesale:[wholesale],wholesaleTruncated:false,payoutsEnabled:false};
const out={authorized:true,...scope,result};
function native({override={},input=scope,res=out,unknown=false}={}){
 let disposed=0,calls=[];const connect=async({lane})=>{assert.equal(lane,pin.lane);return{dispose(){disposed++},async query(sql,args){
  assert.ok(allowedStatementSQL.includes(sql));calls.push(sql);
  if(sql.includes('.challenge()'))return {rows:[{value:{test_profile_sha256:pin.testProfileSha256,lane,key_id:pin.keyId,transport_review_sha256:pin.transportReviewSha256,role_review_sha256:pin.roleReviewSha256,allowlist_sha256:pin.allowlistSha256,xid:'1234',pid:5678,...override}}]};
  if(sql.includes('.list_statements(')){const expiry=1700000015,msg=['GS-TEST-STATEMENT-v1',pin.testProfileSha256,lane,pin.keyId,pin.transportReviewSha256,pin.roleReviewSha256,pin.allowlistSha256,'1234',5678,input.sessionSha256,input.userId,input.role,input.offset,expiry].join('|');assert.deepEqual(args,[input.userId,input.sessionSha256,input.role,input.offset,expiry,createHmac('sha256',key).update(msg).digest('hex')]);return {rows:[{value:res}]};}
  if(sql==='COMMIT'&&unknown)throw Error('unknown');return{rows:[]};
 }}};
 return {reader:createStatementReader({enabled:true,pin,reviewPin:statementPinDigest(pin),proofKey:key,connect,clock}),calls,get disposed(){return disposed}};
}
test('exact signed TEST statement native proof and read-only projection',async()=>{
 assert.equal(statementAclSha256,'e745865e707ccc305ba9b946c7073a9338b6ae7000943753e771426b81998cf3');const n=native();assert.deepEqual(await n.reader({...scope,signal:new AbortController().signal}),out);assert.equal(n.calls.length,7);assert.equal(n.disposed,1);assert.equal(await createStatementReader()({}),null);
});
test('wrong profile, private identifiers, payout or cross-role amount claims denied',async()=>{
 for(const opt of [{override:{test_profile_sha256:h('wrong')}},{res:{...out,result:{...result,rows:[{...row,orderId:u(4)}]}}},{res:{...out,result:{...result,rows:[{...row,paidBySystem:true}]}}},{res:{...out,result:{...result,rows:[{...row,kind:'COUNTER_PAYABLE'}]}}},{res:{...out,result:{...result,wholesale:[wholesale,wholesale]}}},{unknown:true}]){
  const n=native(opt);assert.equal(await n.reader({...scope,signal:new AbortController().signal}),null);assert.ok(n.calls.filter(x=>x==='COMMIT').length<=1);assert.equal(n.disposed,1);
 }
 const n=native();const ac=new AbortController();ac.abort();assert.equal(await n.reader({...scope,signal:ac.signal}),null);assert.equal(n.calls.length,0);
});
test('producer provenance never becomes payable; Finance exact line arithmetic and no whole batch',async()=>{
 const p={...scope,role:'PRODUCER'},pr={...row,kind:'PRODUCER_NO_DIRECT_ALLOCATION',state:'NO_DIRECT_PRODUCER_ALLOCATION',amountMinor:null,reviewCurrent:false},pv={...result,rows:[pr],wholesale:[]};
 const n=native({input:p,res:{authorized:true,...p,result:pv}});assert.deepEqual((await n.reader({...p,signal:new AbortController().signal})).result,pv);
 const f={...scope,role:'FINANCE'},fr={...row,kind:'FINANCE_ASSIGNED_ORDER',amountMinor:500,capturedMinor:3000,refundedMinor:2500,providerFeeMinor:0,providerFeeTaxMinor:0,sellerPayableMinor:0,counterPayableMinor:500,commissionPayableMinor:0,merchantServicePayableMinor:0,taxLiabilityMinor:0},fv={...result,rows:[fr],wholesale:[]};
 const g=native({input:f,res:{authorized:true,...f,result:fv}});assert.deepEqual((await g.reader({...f,signal:new AbortController().signal})).result,fv);
 const bad=native({input:f,res:{authorized:true,...f,result:{...fv,rows:[{...fr,counterPayableMinor:499}]}}});assert.equal(await bad.reader({...f,signal:new AbortController().signal}),null);
});
function req({body={offset:0},headers={}}={}){return new Request(pin.origin+'/statements',{method:'POST',headers:{origin:pin.origin,'content-type':'application/json','x-gramsetu-expected-actor':actor.userId,...headers},body:JSON.stringify(body)});}
test('same-origin actor/role fixed host with no-store and privacy rejection',async()=>{
 const n=native(),host=createStatementHandler({enabled:true,pin,currentSession:async()=>actor,readStatements:n.reader,role:'SELLER',limitRequest:async()=>true,clock});
 const r=await host(req());assert.equal(r.status,200);assert.deepEqual(await r.json(),result);assert.equal(r.headers.get('cache-control'),'no-store');
 for(const q of [req({body:{offset:0,role:'FINANCE'}}),req({body:{offset:0,organisationId:u(2)}}),req({headers:{origin:'https://other.invalid'}}),req({headers:{authorization:'Bearer dummy'}}),req({headers:{'x-gramsetu-expected-actor':u(3)}})])assert.equal((await host(q)).status,403);
 for(const fresh of [null,{...actor,sessionId:'replacement_session'},{...actor,userId:u(9)},{...actor,expiresAtMs:clock()}]){let i=0;const a=createStatementHandler({enabled:true,pin,currentSession:async()=>i++===0?actor:fresh,readStatements:async()=>out,role:'SELLER',limitRequest:async()=>true,clock});assert.equal((await a(req())).status,403);}
 assert.equal((await createStatementHandler()(req())).status,503);
});
