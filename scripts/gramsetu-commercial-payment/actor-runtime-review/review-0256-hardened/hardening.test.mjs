import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {digest,roleAllowlistFingerprint} from '../live-rpc-contract.mjs';import {createProtectedTestCore} from './core-test-assembly.mjs';import {composeReviewedVillageCityCore} from './reviewed-host-composition.mjs';
const actor='d0000000-0000-4000-8000-000000000001',offer='d0000000-0000-4000-8000-000000000002',slot='d0000000-0000-4000-8000-000000000003',proofKeys={customer:Buffer.alloc(32,1),seller:Buffer.alloc(32,2)},now=Math.floor(Date.now()/1000);
const p={mode:'test',profile_id:actor,source_sha:'9a8b83769c7b2040bcc2af29f41da68c66013416',archive_sha256:'a'.repeat(64),backend_binding_sha256:'b'.repeat(64),database:'gramsetu_stock_test_918273645abc',deployment_id:'dpl_LOCALTEST',origin:'https://example.invalid',offer_scope_id:offer,pickup_slot_id:slot,max_quantity:1,valid_from:now-1,valid_until:now+120,lanes:Object.fromEntries(Object.keys(proofKeys).map((k,i)=>['gs_live_'+k+'_rpc',{key_id:'synthetic'+i,transport_review_sha256:'a'.repeat(64),role_review_sha256:'b'.repeat(64),allowlist_sha256:roleAllowlistFingerprint(k),key_sha256:createHash('sha256').update(proofKeys[k]).digest('hex'),actors:[actor]}]))};
const ph=digest(p),hostScope={sourceSha:p.source_sha,origin:p.origin,deploymentId:p.deployment_id,archiveSha256:p.archive_sha256,profileSha:ph};
const cfg={enabled:true,profile:p,profileSha:ph,hostScope,proofKeys,hostAdmission:{enabled:true,admit:async()=>true,verify:async()=>true},currentSession:async()=>({userId:actor,sessionId:'fixture',expiresAtMs:Date.now()+60000}),limitGlobal:async()=>true,limitActor:async()=>true};
const request=site=>new Request(p.origin+'/api/gramsetu/rpc/private/list_my_city_commercial_orders',{method:'POST',headers:{origin:p.origin,'sec-fetch-site':site,'content-type':'application/json','x-gramsetu-expected-actor':actor},body:'{"p_limit":1}'});
test('cross-site, missing same-origin and late connection disposal',async()=>{
 let connected=0,disposed=0;
 const h=createProtectedTestCore({...cfg,connect:async()=>{connected++;await new Promise(r=>setTimeout(r,4200));return {query:()=>{throw Error('must not execute')},dispose:()=>{disposed++;return new Promise(()=>{})}}}});
 assert.equal((await h(request('same-site'))).status,403);assert.equal(connected,0);
 assert.equal((await h(request('same-origin'))).status,503);
 await new Promise(r=>setTimeout(r,350));assert.equal(connected,1);assert.equal(disposed,1);
});
test('hanging initial backend review closes',async()=>{
 const h=await composeReviewedVillageCityCore({enabled:true,profile:p,profileSha:ph,host:{scope:{sourceSha:p.source_sha,origin:p.origin,deploymentId:p.deployment_id,mode:'test',artifactManifestSha256:'c'.repeat(64)},observedOrigin:p.origin,observedDeploymentId:p.deployment_id},backendAdmission:{enabled:true,verify:()=>new Promise(()=>{})}});
 assert.equal((await h(request('same-origin'))).status,503);
});
