// Actual DB is injected by the Python fixture via stdio, no network/socket.
import assert from 'node:assert/strict';
import {createInterface} from 'node:readline';
import {createPublicCollectionGuestRoute,COLLECTION_SQL,publicCollectionBindingDigest} from './guest-collection-route.mjs';
import {createCollectionPageClient} from './collection-page-client.mjs';
import {COLLECTION_PAGE_PATH} from './collection-page-contract.mjs';
const rl=createInterface({input:process.stdin});const iterator=rl[Symbol.asyncIterator]();
const next=async()=>JSON.parse((await iterator.next()).value);
const setup=await next(),pin=setup.pin,pinSha=publicCollectionBindingDigest(pin);
assert.equal(pinSha,setup.pinSha);
let time=setup.now, current=true, rate=true, calls=0, rates=0;
const route=createPublicCollectionGuestRoute({enabled:true,pin,pinSha,roleVerified:true,cursorSecret:Buffer.alloc(32,17),clock:()=>time,
 verifyCurrentReview:async()=>({current,bindingSha:pinSha,validUntilMs:pin.expiresAtMs}),
 limitGlobal:async scope=>{assert.equal(scope,'public_collection_guest_global');rates++;return rate;},
 runCommitted:async(sql,args)=>{assert.equal(sql,COLLECTION_SQL);assert.equal(args.length,9);calls++;process.stdout.write(JSON.stringify({sql,args})+'\n');const r=await next();if(r.code){const e=Error('DB');e.code=r.code;throw e;}return r;}});
const base={p_pin:'456001',p_collection:'MP_ART_HANDLOOM',p_mode:'test',p_search:'',p_origin:'ANY',p_cursor:null,p_limit:3};
const req=(args=base,{path=COLLECTION_PAGE_PATH,origin=pin.origin,headers={},method='POST'}={})=>new Request(pin.origin+path,{method,headers:{'Content-Type':'application/json','Origin':origin,'Sec-Fetch-Site':'same-origin',...headers},body:method==='POST'?JSON.stringify(args):undefined});
const get=async(a=base,o)=>{const r=await route(req(a,o));return {status:r.status,body:await r.json(),cache:r.headers.get('cache-control')};};
try{
 const p=await get();assert.equal(p.status,200);assert.equal(p.cache,'private, no-store');assert.deepEqual(p.body.value.offers,[]);assert.equal(p.body.value.limited,true);
 const cursor=p.body.value.next_cursor;assert.match(cursor,/^v1\./);assert.notEqual(cursor,setup.internalCursor);assert.ok(!cursor.includes(setup.internalCursor));
 let n=calls;assert.equal((await get({...base,p_cursor:setup.internalCursor})).status,400);assert.equal(calls,n);
 const tamper=cursor.slice(0,-2)+(cursor.slice(-2,-1)==='A'?'B':'A')+cursor.slice(-1);n=calls;assert.equal((await get({...base,p_cursor:tamper})).status,400);assert.equal(calls,n);
 n=calls;assert.equal((await get({...base,p_search:'कपड़ा',p_cursor:cursor})).status,400);assert.equal(calls,n);
 n=calls;assert.equal((await get({...base,p_collection:'VILLAGE_ORIGIN',p_cursor:cursor})).status,400);assert.equal(calls,n);
 n=calls;assert.equal((await get({...base,p_pin:'456002',p_cursor:cursor})).status,400);assert.equal(calls,n);
 n=calls;assert.deepEqual((await get({...base,p_pin:'456002'})).body.value,{offers:[],limited:false,next_cursor:null});assert.equal(calls,n);
 const q=await get({...base,p_cursor:cursor});assert.equal(q.status,200);assert.equal(q.body.value.offers.length,3);assert.ok(q.body.value.offers.every(x=>x.mode==='test'&&x.category_class==='MP_ART_HANDLOOM'));assert.ok(q.body.value.next_cursor.startsWith('v1.'));
 const village=await get({...base,p_collection:'VILLAGE_ORIGIN',p_search:'ＱＡ कपड़ा',p_origin:'MADE_OR_PROCESSED'});assert.equal(village.status,200);assert.equal(village.body.value.offers.length,1);
 const client=createCollectionPageClient({origin:pin.origin,mode:'test',locationLike:{origin:pin.origin},fetchImpl:async(url,opts)=>{
  assert.equal(url,pin.origin+COLLECTION_PAGE_PATH);assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');assert.ok(opts.signal instanceof AbortSignal);assert.equal(Object.hasOwn(opts.headers,'Authorization'),false);
  return route(new Request(url,{...opts,headers:{...opts.headers,Origin:pin.origin,'Sec-Fetch-Site':'same-origin'}}));
 }});
 const clientPage=await client({...base,p_collection:'VILLAGE_ORIGIN',p_search:'कपड़ा',p_origin:'MADE_OR_PROCESSED'});assert.equal(clientPage.offers.length,1);
 rate=false;await assert.rejects(client(base),e=>e.code==='RATE_DENIED'&&e.status===429);rate=true;

 assert.equal((await get({...base,p_mode:'live'})).status,400);
 assert.equal((await get(base,{origin:'https://other.invalid'})).status,403);
 assert.equal((await get(base,{headers:{Authorization:'Bearer never'}})).status,403);
 assert.equal((await get(base,{path:'/api/gramsetu/rpc/private/list_my_city_commercial_orders'})).status,403);
 n=calls;rate=false;assert.equal((await get()).status,429);assert.equal(calls,n);rate=true;
 current=false;assert.equal((await get()).status,503);assert.equal(calls,n);current=true;
 time+=300001;assert.equal((await get({...base,p_cursor:cursor})).status,400);assert.equal(calls,n);
 assert.ok(rates>0);
 process.stdout.write(JSON.stringify({done:true,calls,rates})+'\n');
}catch(e){process.stdout.write(JSON.stringify({failure:e.message,stack:e.stack})+'\n');process.exitCode=1;}finally{rl.close();}
