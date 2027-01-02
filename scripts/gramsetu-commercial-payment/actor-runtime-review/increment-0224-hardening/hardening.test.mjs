import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {createPublicCollectionGuestRoute,publicCollectionBindingDigest,COLLECTION_SQL} from './guest-collection-route.mjs';
import {createPublicCollectionCommittedRunner} from './collection-committed-runner.mjs';
import {COLLECTION_PAGE_PATH} from './collection-page-contract.mjs';
const now=Date.now(),pin={origin:'https://review.invalid',mode:'test',sourceSha:'1'.repeat(40),database:'gramsetu_stock_test_123456abcdef',branch:'br-test-synthetic',project:'synthetic-project',reviewSha:'a'.repeat(64),role:'gs_public_collection_rpc',bindingId:'00000000-0000-4000-8000-000000000001',scopeSha:createHash('sha256').update('456001:MP_ART_HANDLOOM').digest('hex'),scopes:[{pin:'456001',collection:'MP_ART_HANDLOOM'}],expiresAtMs:now+500000};
const pinSha=publicCollectionBindingDigest(pin),base={p_pin:'456001',p_collection:'MP_ART_HANDLOOM',p_mode:'test',p_search:'',p_origin:'ANY',p_cursor:null,p_limit:12};
const req=(args=base,origin=pin.origin)=>new Request(pin.origin+COLLECTION_PAGE_PATH,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(args)});
const empty={offers:[],limited:false,next_cursor:null};
test('rate denial and hostile/malformed/expired inputs perform no review or catalogue query',async()=>{
 let rates=0,reviews=0,reads=0,rate=false,current=true,time=now;
 const handler=createPublicCollectionGuestRoute({enabled:true,pin,pinSha,roleVerified:true,cursorSecret:Buffer.alloc(32,17),clock:()=>time,limitGlobal:async()=>{rates++;return rate;},verifyCurrentReview:async()=>{reviews++;return {current,bindingSha:pinSha,validUntilMs:pin.expiresAtMs};},runCommitted:async(q,a,o)=>{reads++;assert.equal(q,COLLECTION_SQL);assert.ok(o.signal instanceof AbortSignal);return {rows:[{value:empty}]};}});
 assert.equal((await handler(req())).status,429);assert.deepEqual([rates,reviews,reads],[1,0,0]);
 assert.equal((await handler(req(base,'https://foreign.invalid'))).status,403);assert.equal((await handler(req({...base,p_pin:'x'}))).status,400);assert.deepEqual([rates,reviews,reads],[1,0,0]);
 rate=true;current=false;assert.equal((await handler(req())).status,503);assert.deepEqual([rates,reviews,reads],[2,1,0]);
 current=true;assert.equal((await handler(req())).status,200);assert.deepEqual([rates,reviews,reads],[3,2,1]);
 time=pin.expiresAtMs;assert.equal((await handler(req())).status,503);assert.deepEqual([rates,reviews,reads],[3,2,1]);
});
const expected={login:pin.role,database:pin.database,hostname:'ep-synthetic.c-5.ap-southeast-1.aws.neon.tech'},connectionString='postgresql://'+pin.role+':placeholder@'+expected.hostname+'/'+expected.database+'?sslmode=verify-full';
const args=[pin.bindingId,pinSha,'456001','MP_ART_HANDLOOM','test','','ANY',null,12];
function fixture({mismatch={},hold=false,sqlError=false}={}){
 const calls=[],released=[];let driverConfig;
 class Pool {constructor(cfg){driverConfig=cfg;}on(){}async end(){}async connect(){return {release(d){released.push(d);},query:async(text,p)=>{calls.push(text);if(text.startsWith('SELECT current_user'))return {rows:[{current_role:pin.role,session_role:pin.role,database:pin.database,isolation:'read committed',read_only:'off',statement_timeout:'1500ms',lock_timeout:'500ms',...mismatch}]};if(text===COLLECTION_SQL){if(hold)return new Promise(()=>{});if(sqlError){const e=Error('private');e.code='22023';throw e;}assert.deepEqual(p,args);return {rows:[{value:empty}]};}return {rows:[]};}};}}
 const options={connectionString,expected,Pool,roleVerified:true,nativeDriverVerified:true};
 return {run:createPublicCollectionCommittedRunner(options),options,calls,released,driverConfig};
}
test('native restricted-role READ COMMITTED with locking, server limits, exact role/settings and commit independently checked',async()=>{
 const f=fixture();assert.equal(f.driverConfig.connectionTimeoutMillis,700);
 assert.deepEqual((await f.run(COLLECTION_SQL,args)).rows,[{value:empty}]);assert.deepEqual(f.released,[undefined]);
 assert.deepEqual(f.calls.slice(0,3),['BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE',"SET LOCAL statement_timeout = '1500ms'","SET LOCAL lock_timeout = '500ms'"]);assert.equal(f.calls.at(-1),'COMMIT');
 await assert.rejects(f.run('SELECT * FROM marketplace.orders',args));
 assert.throws(()=>createPublicCollectionCommittedRunner({...f.options,nativeDriverVerified:false}));
 for(const mismatch of [{isolation:'repeatable read'},{session_role:'owner'},{current_role:'owner'},{read_only:'on'},{database:'different'},{statement_timeout:'0'},{lock_timeout:'0'}]){
  const bad=fixture({mismatch});await assert.rejects(bad.run(COLLECTION_SQL,args),/UNAVAILABLE/);assert.equal(bad.calls.includes(COLLECTION_SQL),false);assert.deepEqual(bad.released,[true]);
 }
 const err=fixture({sqlError:true});await assert.rejects(err.run(COLLECTION_SQL,args),e=>e.code==='22023'&&!e.message.includes('private'));assert.deepEqual(err.released,[true]);
});
test('on caller cancellation or native deadline destroy connection and never commit or release for reuse',async()=>{
 const f=fixture({hold:true}),c=new AbortController();
 const pending=f.run(COLLECTION_SQL,args,{signal:c.signal});setTimeout(()=>c.abort(),15);await assert.rejects(pending,/UNAVAILABLE/);assert.deepEqual(f.released,[true]);assert.equal(f.calls.includes('COMMIT'),false);
 const deadline=fixture({hold:true});await assert.rejects(deadline.run(COLLECTION_SQL,args),/UNAVAILABLE/);assert.deepEqual(deadline.released,[true]);assert.equal(deadline.calls.includes('COMMIT'),false);
});
