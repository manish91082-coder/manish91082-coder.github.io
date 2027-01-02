import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,chmodSync} from 'node:fs';
import {createHash,generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {createInterface} from 'node:readline';
import {createPosIssuerFence,digest} from './pos-fence.mjs';
import {createLocalPosReviewedHandler} from './pos-reviewed-http.mjs';
const rl=createInterface({input:process.stdin})[Symbol.asyncIterator](),next=async()=>JSON.parse((await rl.next()).value),send=v=>process.stdout.write(JSON.stringify(v)+'\n'),c=await next();
const h=x=>createHash('sha256').update(x).digest('hex'),origin='https://gs-pos-reviewed.invalid',prefix='/api/gramsetu/local-test/pos-reviewed/',tech=generateKeyPairSync('ed25519'),ops=generateKeyPairSync('ed25519'),ui=generateKeyPairSync('ed25519');
const a={origin,sourceSha:'72975fa90604c6e550518d8f64f4971e88adb976',routeManifestSha256:h('historical signed local POS route'),reviewSha256:h('historical synthetic POS UI review'),ops:c.ops,operator:c.operator,other:c.other,packetId:c.packetId,allotmentId:c.allotmentId,validUntilMs:c.validUntilMs};
const review={version:'GS_POS_ISSUER_FENCE_REVIEW_V1',mode:'test',operation:'CLOSE',sourceSha:a.sourceSha,archiveSha256:'03f4b68e25f1123a061949b4ebf72acdfe92c4485059fa225192f58360e26fb7',routeManifestSha256:a.routeManifestSha256,uiReviewSha256:a.reviewSha256,nativeReviewSha256:h('historical typed native scope'),origin,database:c.database,actor:c.ops,allotmentId:c.allotmentId,packetId:c.packetId,packetSha256:c.packetSha256,closeId:c.closeId,evidenceSha256:c.evidenceSha256,allocated:1,recorded:0,counted:1,storeId:randomUUID(),validFromMs:Date.now()-1000,validUntilMs:a.validUntilMs};
const publicKeys={tech:tech.publicKey.export({format:'pem',type:'spki'}),operations:ops.publicKey.export({format:'pem',type:'spki'})},m=Buffer.from('GS-POS-ISSUER-FENCE-REVIEW-v1|'+digest(review)),signatures={tech:sign(null,m,tech.privateKey).toString('hex'),operations:sign(null,m,ops.privateKey).toString('hex')};
const dir=mkdtempSync('/tmp/gs-pos-fence-');chmodSync(dir,0o700);
let sessionId=randomUUID(),closes=0;
const auth={currentSession:async r=>({userId:r.headers.get('x-test-actor'),sessionId,expiresAtMs:a.validUntilMs})};
const req=(op,b,actor=a.ops)=>new Request(origin+prefix+op,{method:'POST',headers:{origin,'sec-fetch-site':'same-origin','content-type':'application/json','x-gramsetu-expected-actor':actor,'x-test-actor':actor},body:JSON.stringify(b)});
let pending=Promise.resolve();
function bridge(kind,args){const work=pending.then(async()=>{send({kind,...args});const v=await next();if(v.error)throw Error('native denied');return v.value});pending=work.catch(()=>{});return work}
const nativePort={admit:x=>bridge('admit',x),list:x=>bridge('list',x),close:x=>{closes++;return bridge('close',x)}};
function create(initialize=false){return createPosIssuerFence({enabled:true,localTest:true,databasePath:dir+'/fence.sqlite',initialize,review,reviewPublicKeys:publicKeys,reviewSignatures:signatures,verifyCurrent:q=>bridge('verify',{...q.session,args:q.args,packetSha256:q.review.packetSha256,evidenceSha256:q.review.evidenceSha256})})}
let fence=create(true);
function make(){return createLocalPosReviewedHandler({enabled:true,a,auth,key:ui.privateKey,publicKey:ui.publicKey,nativePort,fence})}
let handler=make();
async function authorize(actor=a.ops){const r=await handler(req('AUTHORIZE',{path:actor===a.ops?'/workspace/ops/verification':'/workspace/franchise/operations',nonce:h('local challenge')},actor));assert.equal(r.status,200);const cap=await r.json();return{cap,body:JSON.parse(cap.payload)}}
try{
 const first=await authorize();assert.equal(first.body.readbackOnly,false);
 if(c.outcome==='ACK_BEFORE_NATIVE'){const v=await fence.claim({actor:a.ops,sid:h(sessionId)},{packetId:a.packetId,confirmed:true});assert.equal(v.dispatchAllowed,true)}
 else{const r=await handler(req('CLOSE',{capability:first.cap,packetId:a.packetId,confirmed:true}));assert.equal(r.status,503);assert.equal((await r.json()).error,'OUTCOME_UNKNOWN_STATUS_ONLY')}
 const old=await handler(req('LIST',{capability:first.cap}));assert.equal((await old.json()).rows[0].packet,null);
 let fresh=await authorize();assert.equal(fresh.body.readbackOnly,true);assert.equal((await handler(req('CLOSE',{capability:fresh.cap,packetId:a.packetId,confirmed:true}))).status,403);
 fence.close();fence=create();handler=make();
 fresh=await authorize();assert.equal(fresh.body.readbackOnly,true);assert.equal((await (await handler(req('LIST',{capability:fresh.cap}))).json()).rows[0].packet,null);
 sessionId=randomUUID();fresh=await authorize();assert.equal(fresh.body.readbackOnly,true);
 const row=(await (await handler(req('LIST',{capability:fresh.cap}))).json()).rows[0];assert.equal(row.packet,null);assert.equal(row.state,c.outcome==='COMMITTED'?'CLOSED':'COUNT_REQUIRED');assert.equal(row.returned,c.outcome==='COMMITTED'?1:0);
 assert.equal((await handler(req('CLOSE',{capability:fresh.cap,packetId:a.packetId,confirmed:true}))).status,403);
 sessionId=randomUUID();const foreign=await authorize(a.other);assert.deepEqual((await (await handler(req('LIST',{capability:foreign.cap},a.other))).json()).rows,[]);
 send({kind:'result',closes});
}finally{fence.close();rmSync(dir,{recursive:true,force:true});await rl.return?.()}
