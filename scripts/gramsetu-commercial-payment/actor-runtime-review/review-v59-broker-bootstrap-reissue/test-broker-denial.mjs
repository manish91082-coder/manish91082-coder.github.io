import {strict as assert} from 'node:assert';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {EventEmitter} from 'node:events';
const base=resolve(process.argv[2]);const load=n=>import(pathToFileURL(resolve(base,n)).href);
const store=await load('store.mjs'),server=await load('broker-server.mjs');
let calls=0;globalThis.fetch=async()=>{calls++;throw Error('network forbidden')};
const bad={enabled:true,local:false,databasePath:'/never-open',highwaterPath:'/never-open-highwater',observationKey:Buffer.alloc(32)};
assert.throws(()=>store.createReviewedBrokerStore({...bad,payloadKey:Buffer.alloc(32,1)}));console.log('PASS nonlocal broker rejected before storage');
assert.throws(()=>store.createReviewedSignerStore(bad));console.log('PASS nonlocal signer rejected before storage');
assert.throws(()=>store.createReviewedBrokerStore());assert.throws(()=>store.createReviewedSignerStore());console.log('PASS disabled constructors reject');
assert.throws(()=>server.createHttpsSignerPorts());console.log('PASS disabled HTTPS signer port rejected');
const req=()=>new Request('https://unit.invalid/v1/gramsetu/protected-test/packet',{method:'POST',body:'{}'});
for(const [label,handler] of [
 ['disabled broker',server.createReviewedBrokerHandler()],
 ['forged broker capability',server.createReviewedBrokerHandler({enabled:true,store:{},signerPorts:{},review:{}})],
 ['disabled signer',server.createReviewedSignerHandler()],
 ['forged signer capability',server.createReviewedSignerHandler({enabled:true,signer:{},review:{}})]
]){
 const r=await handler(req());assert.equal(r.status,503);assert.equal(r.headers.get('cache-control'),'private, no-store');assert.deepEqual(await r.json(),{error:'broker_unavailable'});console.log('PASS '+label+' closed');
}
const adapter=server.createNodeBrokerAdapter(()=>{throw Error('must never call')});
const res={writeHead:s=>{res.status=s},end:b=>{res.body=b}};await adapter(new EventEmitter,res);assert.equal(res.status,503);console.log('PASS unminted Node ingress closed');
assert.equal(calls,0);console.log('PASS zero outbound requests');
