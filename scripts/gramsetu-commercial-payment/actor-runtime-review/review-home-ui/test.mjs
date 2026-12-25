import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {createHomeStatusHandler,homeStatusApprovalMessage} from './home-status-server.mjs';
import {validateHomeStatus,readHomeStatus} from './home-status.mjs';
const tech=generateKeyPairSync('ed25519'),ops=generateKeyPairSync('ed25519');
const pem=x=>x.publicKey.export({type:'spki',format:'pem'});
const t=Date.now();let clock=t;const id=x=>'00000000-0000-0000-0000-'+String(x).padStart(12,'0');
const actual={origin:'https://local-test.example',sourceSha:'ebf31cd8e1eb22d272d25de3efe7d2916f8fab08',routeManifestSha256:'a'.repeat(64),hostReviewSha256:'b'.repeat(64),aclSha256:'c'.repeat(64),deploymentId:'dpl_reviewfixture',database:'gramsetu_stock_test_000000000001'};
let calls=0,authCalls=0;const req=(body='{}',origin=actual.origin,path='/api/gramsetu/home-status/read',site='same-origin',signal)=>new Request(actual.origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','Sec-Fetch-Site':site},body,signal});
for(const role of ['BUYER','SELLER','COURIER']){
 const scope={...actual,mode:'test',actor:id(1),session:id(2),generation:1,order:id(3),role,issuedAtMs:t-1,expiresAtMs:t+60000};
 const approvals={TECH:sign(null,homeStatusApprovalMessage(scope),tech.privateKey).toString('base64'),OPS:sign(null,homeStatusApprovalMessage(scope),ops.privateKey).toString('base64')};
 const keys={TECH:pem(tech),OPS:pem(ops)};let session={actor:scope.actor,session:scope.session,generation:1,role,revoked:false},raw={mode:'test',actor_id:id(1),role,rows:[{order_id:id(3),order_status:'PACKED',recovery_status:'FAILED_HELD',action:'NONE',private_address:'NEVER DISPLAY',proof:'NEVER DISPLAY'},{order_id:id(4),order_status:'DELIVERED'}]};
 const opts={scope,approvals,keys,actual,authenticate:async()=>{authCalls++;return session},readCanonical:async a=>{calls++;assert.equal(a.order,id(3));assert.equal(a.role,role);assert.equal(a.generation,1);return raw},clock:()=>clock};
 const h=createHomeStatusHandler(opts);let r=await h(req());assert.equal(r.status,200);let p=await r.json();assert.equal(p.status,'FAILED_HELD');assert.equal(p.role,role);assert(!JSON.stringify(p).includes('NEVER'));assert(!JSON.stringify(p).includes(id(3)));
 assert.equal((await h(req('{"order":"x"}'))).status,403);assert.equal((await h(req('{}','https://wrong.example'))).status,403);assert.equal((await h(req('{}',actual.origin,'/wrong'))).status,403);assert.equal((await h(req('{}',actual.origin,'/api/gramsetu/home-status/read','cross-site'))).status,403);
 session={...session,actor:id(9)};assert.equal((await h(req())).status,403); session={actor:id(1),session:id(2),generation:1,role,revoked:false};raw.rows[0].action='OFFER';assert.equal((await h(req())).status,403);raw.rows[0].action='NONE';raw.rows.shift();assert.equal((await h(req())).status,403);
 // Independent fresh handler scope for role/session/generation/revocation negatives.
 const valid={actor:id(1),session:id(2),generation:1,role,revoked:false};
 const denied=createHomeStatusHandler({...opts,readCanonical:async()=>{throw Error('must not reach database')}});
 for(const change of [{session:id(77)},{generation:2},{role:'ADMIN'},{revoked:true}]){session={...valid,...change};assert.equal((await denied(req())).status,403)}
 session=valid;
 raw.rows=[{order_id:id(3),order_status:'PACKED',recovery_status:'FAILED_HELD',action:'NONE'}];
 for(const change of [{session:id(77)},{generation:2},{role:'ADMIN'},{revoked:true}]){
  let n=0;const midway=createHomeStatusHandler({...opts,authenticate:async()=>++n===1?valid:{...valid,...change}});
  assert.equal((await midway(req())).status,403);assert.equal(n,2);
 }
 const limited=createHomeStatusHandler(opts);
 for(let i=0;i<12;i++)assert.equal((await limited(req())).status,200);
 const lastCalls=calls;assert.equal((await limited(req())).status,403);assert.equal(calls,lastCalls);
 const controller=new AbortController();let unblock,entered;
 const started=new Promise(r=>entered=r),delay=new Promise(r=>unblock=r);
 const blocked=createHomeStatusHandler({...opts,readCanonical:async()=>{entered();await delay;return raw}});
 const first=blocked(req('{}',actual.origin,'/api/gramsetu/home-status/read','same-origin',controller.signal));
 await started;assert.equal((await blocked(req())).status,403);
 controller.abort();assert.equal((await first).status,403);assert.equal((await blocked(req())).status,403);
 unblock();await new Promise(r=>setImmediate(r));assert.equal((await blocked(req())).status,200);
 if(role==='BUYER'){
  let finished,observedSignal;
  const delay=new Promise(r=>finished=r),stalled=createHomeStatusHandler({...opts,readCanonical:async ({signal})=>{observedSignal=signal;await delay;return raw}});
  const start=Date.now(),keepAlive=setTimeout(()=>{},10000);
  try{assert.equal((await stalled(req())).status,403);assert(Date.now()-start>=7900&&Date.now()-start<9800);assert(observedSignal.aborted);assert.equal((await stalled(req())).status,403)}finally{clearTimeout(keepAlive);finished();}
  const clientAbort=new AbortController(),hang=readHomeStatus({origin:actual.origin,role,isCurrent:()=>true,fetchImpl:()=>new Promise(()=>{}),signal:clientAbort.signal});
  clientAbort.abort();await assert.rejects(hang);
 }
 assert.throws(()=>createHomeStatusHandler({...opts,keys:{TECH:pem(tech),OPS:pem(tech)}}));assert.throws(()=>createHomeStatusHandler({...opts,scope:{...scope,order:id(9)}}));assert.throws(()=>createHomeStatusHandler({...opts,actual:{...actual,database:'prod'}}));
 clock=t+60001;assert.equal((await h(req())).status,403);clock=t;
 assert.throws(()=>validateHomeStatus({...p,address:'secret'},{role}));
}
console.log('PASS three assigned roles; exact single-order projection, held precedence, cross-origin/body/route/actor/signature/expiry denies, raw fields excluded; pre/post role/session/generation/revocation, ingress rate/concurrency/abort and fixed 8s timeout fail closed; canonical calls='+calls+' auth calls='+authCalls);
