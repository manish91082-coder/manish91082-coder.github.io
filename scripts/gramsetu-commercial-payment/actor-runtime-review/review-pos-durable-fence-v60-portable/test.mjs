import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {mkdtempSync,rmSync,chmodSync,unlinkSync} from 'node:fs';
import {createHash,generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {createPosIssuerFence,digest} from './pos-fence.mjs';
import {createLocalPosReviewedHandler} from './pos-reviewed-http.mjs';
const h=x=>createHash('sha256').update(x).digest('hex'), origin='https://gs-pos-reviewed.invalid', prefix='/api/gramsetu/local-test/pos-reviewed/', tech=generateKeyPairSync('ed25519'),ops=generateKeyPairSync('ed25519'),ui=generateKeyPairSync('ed25519');
const a={origin,sourceSha:'77813e1d35cb6e5778e09ac3d8d9ad3f3db41d6d',routeManifestSha256:h('route'),reviewSha256:h('ui'),ops:randomUUID(),operator:randomUUID(),other:randomUUID(),packetId:randomUUID(),allotmentId:randomUUID(),validUntilMs:Date.now()+120000};
const publicKeys={tech:tech.publicKey.export({format:'pem',type:'spki'}),operations:ops.publicKey.export({format:'pem',type:'spki'})};
function signed(r){const m=Buffer.from('GS-POS-ISSUER-FENCE-REVIEW-v1|'+digest(r));return {review:r,reviewPublicKeys:publicKeys,reviewSignatures:{tech:sign(null,m,tech.privateKey).toString('hex'),operations:sign(null,m,ops.privateKey).toString('hex')}}}
const session={userId:a.ops,sessionId:randomUUID(),expiresAtMs:a.validUntilMs};let current=true;
const auth={currentSession:async r=>current?({...session,userId:r.headers.get('x-test-actor')||session.userId}):null};
const req=(operation,b,actor=session.userId)=>new Request(origin+prefix+operation,{method:'POST',headers:{origin,'sec-fetch-site':'same-origin','content-type':'application/json','x-gramsetu-expected-actor':actor,'x-test-actor':actor},body:JSON.stringify(b)});
const authz=(actor=session.userId)=>req('AUTHORIZE',{path:actor===a.ops?'/workspace/ops/verification':'/workspace/franchise/operations',nonce:h('browser nonce')},actor);
const readcap=async handler=>{const r=await handler(authz());assert.equal(r.status,200);const cap=await r.json();return {cap,body:JSON.parse(cap.payload)}};
assert.equal((await createLocalPosReviewedHandler()()).status,503);assert.equal(createPosIssuerFence(),null);
for(const outcome of ['ROLLED_BACK','COMMITTED','ACK_BEFORE_NATIVE']){
 const dir=mkdtempSync('/tmp/gs-pos-fence-');chmodSync(dir,0o700);
 const databasePath=dir+'/fence.sqlite';
 let calls=0,verifyCalls=0,ready=true,closed=false,stock=0,admitted=new Map(),nonce;
 const review={version:'GS_POS_ISSUER_FENCE_REVIEW_V1',mode:'test',operation:'CLOSE',sourceSha:a.sourceSha,archiveSha256:'6ced5b2a80d0218f4acd178ebc5949be728751160d4608f672840cebc6b3fedf',routeManifestSha256:a.routeManifestSha256,uiReviewSha256:a.reviewSha256,nativeReviewSha256:h('native'),origin,database:'gramsetu_stock_test_aabbccddeeff',actor:a.ops,allotmentId:a.allotmentId,packetId:a.packetId,packetSha256:h('exact packet'),closeId:randomUUID(),evidenceSha256:h('private evidence'),allocated:1,recorded:0,counted:1,storeId:randomUUID(),validFromMs:Date.now()-1000,validUntilMs:a.validUntilMs};
 const create=(initialize=false)=>createPosIssuerFence({enabled:true,localTest:true,databasePath,initialize,...signed(review),verifyCurrent:async q=>{verifyCalls++;assert.equal(q.review.packetSha256,review.packetSha256);assert.equal(q.session.actor,a.ops);assert.equal(q.args.packetId,a.packetId);return ready}});
 let fence=create(true);
 const nativePort={admit:async q=>{admitted.set(q.sid,q.operation);return true},list:async q=>({mode:'test',actor:q.actor,role:q.actor===a.ops?'OPS':'SELLER',rows:q.actor!==a.ops?[]:[{allotmentId:a.allotmentId,state:closed?'CLOSED':'COUNT_REQUIRED',closeId:closed?review.closeId:null,held:1-stock,returned:stock,packet:closed||admitted.get(q.sid)!=='CLOSE'?null:{packetId:a.packetId,counted:1,validUntilMs:a.validUntilMs}}]}),close:async q=>{calls++;assert.match(q.nativeNonce,/^[0-9a-f-]{36}$/);nonce=q.nativeNonce;if(outcome==='ROLLED_BACK')throw Error('rolled back native test');closed=true;stock=1;return {status:'CLOSE_RECORDED_STATUS_ONLY'}}};
 function make(){return createLocalPosReviewedHandler({enabled:true,a,auth,key:ui.privateKey,publicKey:ui.publicKey,nativePort,fence})}
 let handler=make();
 const first=await readcap(handler);assert.equal(first.body.readbackOnly,false);
 assert.equal((await handler(req('CLOSE',{capability:first.cap,packetId:randomUUID(),confirmed:true}))).status,403);
 assert.equal((await handler(req('CLOSE',{capability:first.cap,packetId:a.packetId,confirmed:false}))).status,403);
 const packet=await handler(req('LIST',{capability:first.cap}));assert.equal((await packet.json()).rows[0].packet.packetId,a.packetId);
 // A durable claim before native dispatch, or actual transport ambiguity.
 if(outcome==='ACK_BEFORE_NATIVE'){
  const claim=await fence.claim({actor:a.ops,sid:h(session.sessionId)},{packetId:a.packetId,confirmed:true});assert.equal(claim.dispatchAllowed,true);nonce=claim.nativeNonce;
 }else{
  const body={capability:first.cap,packetId:a.packetId,confirmed:true};
  const responses=await Promise.all([handler(req('CLOSE',body)),handler(req('CLOSE',body))]);
  for(const r of responses){assert.equal(r.status,503);assert.equal((await r.json()).error,'OUTCOME_UNKNOWN_STATUS_ONLY')}
 }
 assert.ok(nonce);assert.equal(calls,outcome==='ACK_BEFORE_NATIVE'?0:1);
 const old=await handler(req('LIST',{capability:first.cap}));assert.equal((await old.json()).rows[0].packet,null);
 let next=await readcap(handler);assert.equal(next.body.readbackOnly,true);assert.equal(next.body.packetId,null);
 assert.equal((await handler(req('CLOSE',{capability:next.cap,packetId:a.packetId,confirmed:true}))).status,403);
 // Durable reopen: no process-local session/admission state survives.
 fence.close();
 const restart=spawnSync(process.execPath,[fileURLToPath(new URL('./reopen-worker.mjs',import.meta.url))],{input:JSON.stringify({config:{databasePath,...signed(review)},session:{actor:a.ops,sid:h(session.sessionId)},args:{packetId:a.packetId,confirmed:true}}),encoding:'utf8',timeout:5000});assert.equal(restart.status,0,restart.stderr);assert.match(restart.stdout,/independent process reopen status-only/);
 admitted=new Map();fence=create();handler=make();
 next=await readcap(handler);assert.equal(next.body.readbackOnly,true);
 const same=await handler(req('LIST',{capability:next.cap}));assert.equal((await same.json()).rows[0].packet,null);
 session.sessionId=randomUUID();next=await readcap(handler);assert.equal(next.body.readbackOnly,true);
 const fresh=await handler(req('LIST',{capability:next.cap}));const row=(await fresh.json()).rows[0];
 assert.equal(row.state,outcome==='COMMITTED'?'CLOSED':'COUNT_REQUIRED');assert.equal(row.returned,outcome==='COMMITTED'?1:0);assert.equal(row.packet,null);
 assert.equal((await handler(req('CLOSE',{capability:next.cap,packetId:a.packetId,confirmed:true}))).status,403);
 session.sessionId=randomUUID();const foreign=await handler(authz(a.other));assert.equal(foreign.status,200);const fc=await foreign.json();assert.deepEqual((await (await handler(req('LIST',{capability:fc},a.other))).json()).rows,[]);
 current=false;assert.equal((await handler(authz())).status,403);current=true;
 assert.equal(calls,outcome==='ACK_BEFORE_NATIVE'?0:1);assert.equal(stock,outcome==='COMMITTED'?1:0);
 fence.close();unlinkSync(databasePath);assert.throws(()=>create());assert.throws(()=>create(true));
 rmSync(dir,{recursive:true,force:true});console.log('PASS',outcome,'durable same SID reload, handler reopen, fresh SID, foreign denial, no repeated native dispatch, exact readback/no packet');
}
