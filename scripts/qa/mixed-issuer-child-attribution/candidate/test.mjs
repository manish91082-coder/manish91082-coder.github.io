import test from'node:test';import assert from'node:assert/strict';
import{generateKeyPairSync,sign,randomUUID,createHash}from'node:crypto';
import{mkdtempSync,rmSync,statSync,unlinkSync}from'node:fs';import{join}from'node:path';import{spawn}from'node:child_process';import{fileURLToPath}from'node:url';
import{createMixedIssuerFence,IDENTITY,digest}from'./fence.mjs';
import{makeDiagnosticParser}from'./qa-diagnostic.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex'),pub=k=>k.publicKey.export({format:'pem',type:'spki'}).toString(),f=()=>randomUUID();
const now=Date.now(),keys=[generateKeyPairSync('ed25519'),generateKeyPairSync('ed25519')],issuer=generateKeyPairSync('ed25519');
const publicKeys={tech:pub(keys[0]),operations:pub(keys[1])};
const dual=(domain,b)=>Object.fromEntries(['tech','operations'].map((role,i)=>[role,sign(null,Buffer.from(domain+'|'+digest(b)),keys[i].privateKey).toString('base64url')]));
const makeLine=(i)=>({journey:i?'HOME':'PICKUP',scopeId:f(),sellerId:f(),skuId:f(),lotId:f(),slotId:f(),merchantScopeId:f(),merchantAccountId:f(),providerAccountId:'acc_fixture'+i,currency:'INR',amountMinor:i?3200:3000,feeMinor:i?700:0,quantity:1,termsSha256:sha('terms'+i),quoteSha256:sha('quote'+i)});
function fixture(){
 const dir=mkdtempSync('/tmp/gs-mixed-fence-'),path=join(dir,'fence.sqlite'),actor=f(),group=f(),lines=[makeLine(0),makeLine(1)],session={actor,sid:sha('session fixture'+f())};
 const review={version:'GS_MIXED_ISSUER_FENCE_REVIEW_V1',...IDENTITY,database:'gramsetu_stock_test_918273645abc',deploymentId:'dpl_LOCALFENCE',richRouteSha256:sha('rich route'),uiReviewSha256:sha('independent UI review'),issuerPublicKey:pub(issuer),storeId:f(),validFromMs:now-1000,validUntilMs:now+600000};
 const opts={enabled:true,localTest:true,databasePath:path,review,reviewPublicKeys:publicKeys,reviewSignatures:dual('GS-MIXED-FENCE-REVIEW-v1',review),verifyCurrent:async()=>true,verifyTerminal:async()=>false};
 const envelope=(s=session,op='RESERVE',g=group)=>{const scope={version:'GS_MIXED_NATIVE_EXTENSION_V1',mode:'test',parentSha:sha('parent'),sourceSha:IDENTITY.sourceSha,archiveSha256:IDENTITY.archiveSha256,routeManifestSha256:IDENTITY.nativeRouteSha256,origin:IDENTITY.origin,deploymentId:review.deploymentId,database:review.database,actor:s.actor,sessionSha256:s.sid,operation:op,groupRequest:g,homeContract:f(),homeAddress:f(),lines,validUntil:Math.floor(Date.now()/1000)+240,aclSha:'b8e7e0d193023fbeb2ff1fe1e456257b615173e898d9c3df99fd575309495e16',keySha:sha('key fixture'+f())};return{profileId:f(),parentId:f(),scopeSha:digest(scope),scope}};
 const cap=(s=session,op='RESERVE',g=group,expires=Date.now()+240000,path=op==='RESERVE'?'/workspace/customer/cart':'/workspace/customer/orders')=>{const payload=JSON.stringify({version:'GS_MIXED_NATIVE_UI_CAP_V2',mode:'test',actor:s.actor,sessionSha256:s.sid,role:'BUYER',path,origin:IDENTITY.origin,sourceSha:IDENTITY.sourceSha,routeManifestSha256:review.richRouteSha256,nativeRouteSha256:IDENTITY.nativeRouteSha256,reviewSha256:review.uiReviewSha256,operation:op,groupRequest:g,pickup:{scope:lines[0].scopeId,slot:lines[0].slotId,quantity:1},home:{scope:lines[1].scopeId,slot:lines[1].slotId,quantity:1},expiresAtMs:expires});return {payload,signature:sign(null,Buffer.from(payload),issuer.privateKey).toString('base64url')}};
 const args=(g=group)=>({groupRequest:g,requestId:f(),quoteDigest:sha('quote'),pickupConfirmed:true,homeConfirmed:true,pickupProofSha256:sha('pickup'+f()),homeProofSha256:sha('home'+f())});
 return{dir,path,opts,session,group,envelope,cap,args,close(){rmSync(dir,{recursive:true,force:true})}};
}
const mode=(operation)=>({operation,retryAllowed:false}),status={status:'STATUS_ONLY',dispatchAllowed:false,retryAllowed:false},missing={status:'NO_MATCH',dispatchAllowed:false,retryAllowed:false};
function child(opts,call){
 const worker=fileURLToPath(new URL('./worker.mjs',import.meta.url)),p=spawn(process.execPath,[worker],{stdio:['pipe','pipe','pipe','pipe']});
 const {verifyCurrent,verifyTerminal,...o}=opts;return new Promise((resolve,reject)=>{let out='';const diagnostic=makeDiagnosticParser();p.stdout.on('data',b=>out+=b);p.stderr.resume();p.stdio[3].on('data',b=>diagnostic.consume(b));p.on('error',()=>reject(Error('child spawn failed')));p.on('close',code=>{if(code===0){try{resolve(JSON.parse(out))}catch{reject(Error('child output invalid'))}}else reject(Error('child exit '+(Number.isInteger(code)?code:'UNKNOWN')+' '+diagnostic.summary()))});p.stdin.end(JSON.stringify({opts:o,call}))});
}
test('defaults closed, require exact independent admitted review and private existing store',async()=>{
 const x=fixture();let s;try{assert.equal(createMixedIssuerFence(),null);assert.equal(createMixedIssuerFence({...x.opts,localTest:false}),null);assert.throws(()=>createMixedIssuerFence(x.opts));
  assert.throws(()=>createMixedIssuerFence({...x.opts,initialize:true,reviewSignatures:{...x.opts.reviewSignatures,operations:x.opts.reviewSignatures.tech}}));s=createMixedIssuerFence({...x.opts,initialize:true});assert.equal(statSync(x.path).mode&0o777,0o600);s.close();s=null;
  assert.throws(()=>createMixedIssuerFence({...x.opts,initialize:true}));assert.throws(()=>createMixedIssuerFence({...x.opts,review:{...x.opts.review,sourceSha:'a'.repeat(40)}}));
  // A lost SQLite DB alone must not silently reinitialize an empty fence.
  unlinkSync(x.path);assert.throws(()=>createMixedIssuerFence(x.opts));assert.throws(()=>createMixedIssuerFence({...x.opts,initialize:true}));

 }finally{s?.close();x.close()}
});
test('actual independent concurrent processes claim exactly once; restart and fresh session stay status-only, no blind retry',async()=>{
 const x=fixture();let s;try{s=createMixedIssuerFence({...x.opts,initialize:true});assert.deepEqual(await s.authorizeMode({session:x.session,envelope:x.envelope()}),mode('RESERVE'));s.close();s=null;
  const call={session:x.session,envelope:x.envelope(),cap:x.cap(),args:x.args()};
  const outcomes=await Promise.all([child(x.opts,call),child(x.opts,{...call,args:x.args()})]);assert.equal(outcomes.filter(v=>v.dispatchAllowed).length,1);assert.equal(outcomes.filter(v=>v.status==='STATUS_ONLY').length,1);
  // No outcome is recorded; winner process exited after durable commit before
  // any native dispatch. Fresh process still cannot dispatch same or changed request.
  const again=await child(x.opts,call);assert.deepEqual(again,status);
  s=createMixedIssuerFence(x.opts);assert.deepEqual(await s.authorizeMode({session:x.session,envelope:x.envelope()}),mode('READ'));
  const fresh={actor:x.session.actor,sid:sha('fresh session')};
  await assert.rejects(s.claim({...call,session:fresh,envelope:x.envelope(fresh)})); // old cap/session
  assert.deepEqual(await s.authorizeMode({session:fresh,envelope:x.envelope(fresh)}),mode('READ'));
  assert.deepEqual(await s.claim({session:fresh,envelope:x.envelope(fresh),cap:x.cap(fresh),args:x.args()}),status);
  assert.deepEqual(await s.readStatus({session:fresh,envelope:x.envelope(fresh,'GROUP_STATUS'),cap:x.cap(fresh,'READ')}),status);
  assert.deepEqual(await s.readStatus({session:fresh,envelope:x.envelope(fresh,'GROUP_STATUS'),cap:x.cap(fresh,'READ',x.group,Date.now()+240000,'/workspace/customer/cart')}),status);

  const foreign={actor:f(),sid:sha('foreign session')};assert.deepEqual(await s.readStatus({session:foreign,envelope:x.envelope(foreign,'GROUP_STATUS'),cap:x.cap(foreign,'READ')}),missing);
  await assert.rejects(s.readStatus({session:foreign,envelope:x.envelope(foreign,'GROUP_STATUS'),cap:x.cap(fresh,'READ')}));
  await assert.rejects(s.claim({...call,cap:x.cap(x.session,'RESERVE',x.group,Date.now()-1000)}));
  await assert.rejects(s.claim({...call,args:{...call.args,pickupConfirmed:false}}));
  await assert.rejects(s.claim({...call,args:{...call.args,homeProofSha256:call.args.pickupProofSha256}}));
  await assert.rejects(s.claim({...call,envelope:{...call.envelope,scope:{...call.envelope.scope,operation:'QUOTE'}}}));
 }finally{s?.close();x.close()}
});
test('NO_MATCH not rollback; independent terminal review and exact successor required; committed successor never redispatched',async()=>{
 const x=fixture();let s;try{
  // Trusted verifier is a synthetic explicit allowlist, not real native observer.
  const evidence=sha('terminal rollback synthetic proof'),committedEvidence=sha('terminal committed synthetic proof');
  s=createMixedIssuerFence({...x.opts,initialize:true,verifyTerminal:async b=>[evidence,committedEvidence].includes(b.evidenceSha256)});
  const env=x.envelope(),cap=x.cap(),a=x.args(),first=await s.claim({session:x.session,envelope:env,cap,args:a});assert.equal(first.dispatchAllowed,true);
  const terminal=(claim,env,args,disposition,hash)=>({version:'GS_MIXED_FENCE_TERMINAL_V1',...IDENTITY,database:x.opts.review.database,deploymentId:x.opts.review.deploymentId,actor:x.session.actor,groupRequest:x.group,requestId:args.requestId,attemptId:claim.attemptId,claimNonce:claim.claimNonce,scopeSha:env.scopeSha,sessionSha256:env.scope.sessionSha256,consentSha256:digest(args),disposition,evidenceSha256:hash,observedAtMs:Date.now(),validUntilMs:Date.now()+60000});
  const falseEvidence=terminal(first,env,a,'ROLLED_BACK_TERMINAL',sha('unverified absence'));
  await assert.rejects(s.recordTerminal({body:falseEvidence,signatures:dual('GS-MIXED-FENCE-TERMINAL-v1',falseEvidence)}));
  const wrongState=terminal(first,env,a,'NO_MATCH',evidence);await assert.rejects(s.recordTerminal({body:wrongState,signatures:dual('GS-MIXED-FENCE-TERMINAL-v1',wrongState)}));
  const outcome=terminal(first,env,a,'ROLLED_BACK_TERMINAL',evidence),termSig=dual('GS-MIXED-FENCE-TERMINAL-v1',outcome);
  await assert.rejects(s.recordTerminal({body:outcome,signatures:{...termSig,operations:termSig.tech}}));
  assert.deepEqual(await s.recordTerminal({body:outcome,signatures:termSig}),status);
  assert.deepEqual(await s.authorizeMode({session:x.session,envelope:env}),mode('READ'));
  const env2=x.envelope(),c2=x.cap(),a2=x.args(),call={session:x.session,envelope:env2,cap:c2,args:a2};
  assert.deepEqual(await s.claim(call),status);
  const next={version:'GS_MIXED_FENCE_SUCCESSOR_V1',...IDENTITY,database:x.opts.review.database,deploymentId:x.opts.review.deploymentId,actor:x.session.actor,groupRequest:x.group,priorAttemptId:first.attemptId,rollbackDigest:digest(outcome),requestId:a2.requestId,sessionSha256:x.session.sid,scopeSha:env2.scopeSha,consentSha256:digest(a2),capSha256:digest(c2),validFromMs:Date.now()-1,validUntilMs:Date.now()+60000};
  const ticket={body:next,signatures:dual('GS-MIXED-FENCE-SUCCESSOR-v1',next)};
  assert.deepEqual(await s.claim({...call,args:x.args(),successor:ticket}),status);
  const second=await s.claim({...call,successor:ticket});assert.equal(second.dispatchAllowed,true);assert.notEqual(second.attemptId,first.attemptId);
  assert.deepEqual(await s.claim({...call,successor:ticket}),status);
  const done=terminal(second,env2,a2,'COMMITTED_TERMINAL',committedEvidence);
  assert.deepEqual(await s.recordTerminal({body:done,signatures:dual('GS-MIXED-FENCE-TERMINAL-v1',done)}),status);
  s.close();s=createMixedIssuerFence(x.opts);
  assert.deepEqual(await s.claim({...call,args:x.args(),successor:ticket}),status);
 }finally{s?.close();x.close()}
});
