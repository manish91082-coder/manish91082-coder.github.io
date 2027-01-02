import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createRestrictedCommittedRunner,createCommercialHostHandler} from './host-adapter.mjs';
const F='https://gs-fixture.invalid',source='7dc792b02e728d7dd3ffcd0dd29c88f46b4ea797';
const role={hostname:'ep-fixture.us-east-2.aws.neon.tech',database:'gramsetu_test',login:'gs_payment_fixture'};
const dsn='postgresql://gs_payment_fixture:synthetic-only@ep-fixture.us-east-2.aws.neon.tech/gramsetu_test?sslmode=require';
const rate='SELECT gramsetu_runtime_security.consume($1::text,$2::text) AS value';
const pay='SELECT gramsetu_payment_runtime.buyer_status($1::uuid,$2::uuid,$3::text,$4::text) AS value';
test('exact wrapper and parameters one successful autocommit, no arbitrary SQL or wrong role',async()=>{
 let calls=[];const neon=(url,opts)=>{assert.equal(url,dsn);assert.equal(opts.fullResults,true);return{query:async(sql,args)=>{calls.push({sql,args});return{rows:[{value:{status:'PENDING'}}]}}};};
 const run=createRestrictedCommittedRunner({role:'payment',connectionString:dsn,expected:role,roleVerified:true,neon});
 const args=['buyer','order','acc_QA','test'];assert.deepEqual(await run(pay,args),{rows:[{value:{status:'PENDING'}}]});
 await assert.rejects(run(rate,['buyer_auth','shared']),/statement_denied/);await assert.rejects(run(pay,['x']),/statement_denied/);
 await assert.rejects(run('SELECT * FROM marketplace.payments',[]),/statement_denied/);
 assert.deepEqual(calls,[{sql:pay,args}]);
 assert.throws(()=>createRestrictedCommittedRunner({role:'payment',connectionString:dsn,expected:role,neon}),/role_unverified/);
 assert.throws(()=>createRestrictedCommittedRunner({role:'payment',connectionString:dsn.replace('ep-fixture','ep-other'),expected:role,roleVerified:true,neon}),/endpoint_invalid/);
 assert.throws(()=>createRestrictedCommittedRunner({role:'payment',connectionString:dsn.replace('require','disable'),expected:role,roleVerified:true,neon}),/endpoint_invalid/);
});
test('ambiguous driver result sanitized no retry',async()=>{
 let n=0;const run=createRestrictedCommittedRunner({role:'payment',connectionString:dsn,expected:role,roleVerified:true,neon:()=>({query:async()=>{n++;throw Error('secret raw exception');}})});
 await assert.rejects(run(pay,['a','b','c','d']),e=>e.message==='commercial_db_commit_unconfirmed');assert.equal(n,1);
});

test('closed packet exact integrity, host/origin, no API, no synthetic or secret path',async(t)=>{
 let packet=process.env.GRAMSETU_CLOSED_PACKET_DIR;if(!packet){const d=await mkdtemp(join(tmpdir(),'gramsetu-host-test-'));t.after(()=>rm(d,{recursive:true,force:true}));packet=join(d,'packet');const repo=fileURLToPath(new URL('../../',import.meta.url));execFileSync('python3',[join(repo,'scripts/package_gramsetu_city_commercial.py'),'--repo',repo,'--out',packet,'--sha',source]);}
 const manifest=JSON.parse(await readFile(packet+'/commercial-packet.json','utf8'));
 const h=createCommercialHostHandler({sourceSha:manifest.source_sha,origin:F,manifest,readAsset:n=>readFile(packet+'/gramsetu/marketplace/'+n),privateConfig:{paymentEnabled:true}});
 const req=(path,method='GET',origin=F)=>new Request(origin+path,{method});
 const index=await h(req('/gramsetu/marketplace/'));assert.equal(index.status,200);assert.match(await index.text(),/city-commercial-entry/);assert.equal(index.headers.get('cache-control'),'no-store');
 assert.equal((await h(req('/gramsetu/marketplace/city-commercial-build.js'))).status,200);
 const recoveryModule=await h(req('/gramsetu/marketplace/rich-pickup-request-recovery.mjs'));assert.equal(recoveryModule.status,200);assert.match(recoveryModule.headers.get('content-type'),/text\/javascript/);assert.ok(manifest.files['rich-pickup-request-recovery.mjs']);
 assert.equal((await h(req('/api/gramsetu/recovery/pickup/by-request','POST'))).status,503);
 assert.equal((await h(req('/api/gramsetu/payment/session','POST'))).status,503);
 assert.equal((await h(req('/api/gramsetu/auth/signin','POST'))).status,503);
 for(const name of ['ops-route-arg-shapes-0212.mjs','ops-route-arg-shapes-0227.mjs']){
  const module=await h(req('/gramsetu/marketplace/'+name));
  assert.equal(module.status,200);
  assert.match(module.headers.get('content-type'),/text\/javascript/);
 }
 assert.equal((await h(req('/gramsetu/marketplace/pickup-ratings-fixture.js'))).status,404);
 assert.equal((await h(req('/gramsetu/marketplace/experience.js'))).status,404);
 assert.equal((await h(req('/gramsetu/marketplace/../../scripts/gramsetu-commercial-payment/runtime.mjs'))).status,404);
 assert.equal((await h(req('/gramsetu/marketplace/','GET','https://wrong.invalid'))).status,403);
 assert.equal((await h(req('/gramsetu/marketplace/','POST'))).status,405);
 const bad=createCommercialHostHandler({sourceSha:manifest.source_sha,origin:F,manifest,readAsset:async()=>new Uint8Array([1])});assert.equal((await bad(req('/gramsetu/marketplace/'))).status,503);
 assert.throws(()=>createCommercialHostHandler({sourceSha:manifest.source_sha,origin:F,manifest:{...manifest,mode:'PROTECTED_TEST'},readAsset:async()=>new Uint8Array()}),/test_not_authorized/);
});
