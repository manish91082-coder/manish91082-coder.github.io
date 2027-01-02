import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {createPublicGuestReviewPolicy} from './runtime/public-guest-review-policy.mjs';
const origin='https://br-spring-snow-bi727x8j-gsujjaincheckout.compute.c-5.ap-southeast-1.aws.neon.tech',generation='gs-ujjain-checkout-20261224-v1',prefix='/gramsetu/marketplace/';
const sha=x=>createHash('sha256').update(x).digest('hex'),stable=x=>JSON.stringify(x,Object.keys(x).sort());
const pin={sourceSha:'a'.repeat(40),packetSha:'b'.repeat(64),scopePlanSha:'c'.repeat(64),reviewSha:'d'.repeat(64),ciSha:'e'.repeat(64)};
const offer={id:'00000001-0000-4000-8000-000000000001',revision:1,mode:'test',sale_model:'INDEPENDENT_SELLER_ONLINE',category_class:'MP_ART_HANDLOOM',unit_price_minor:2500,tax_per_unit_minor:0,pickup_fee_minor:500,max_quantity:1,product_name:'QA woven pack commercial fixture',sku_code:'QA-COMM-SYNTHETIC',net_quantity:1,quantity_unit:'piece',public_name:'QA synthetic SELLER',district:'Ujjain',village:'QA synthetic village',activity_claim:'MADE',location_name:'QA synthetic site FRANCHISE'};
const now=Date.now(),guestPins={...pin,origin,generation,approvedAtMs:now-1000,expiresAtMs:now+3600000,protectedE2ESha:'f'.repeat(64),guestApprovalSha:'1'.repeat(64),guestOfferSha:sha(stable(offer))};
const env={GS_CHECKOUT_PUBLIC_GUEST_REVIEW:'1',GS_CHECKOUT_EXPECTED_ORIGIN:origin,GS_CHECKOUT_GENERATION:generation,NEON_BRANCH_ID:'br-spring-snow-bi727x8j',GS_CHECKOUT_PUBLIC_E2E_SHA:guestPins.protectedE2ESha,GS_CHECKOUT_PUBLIC_APPROVAL_SHA:guestPins.guestApprovalSha,GS_CHECKOUT_PUBLIC_OFFER_SHA:guestPins.guestOfferSha,GS_CHECKOUT_PUBLIC_EXPIRY_MS:String(guestPins.expiresAtMs)};
const plan={mode:'test',pin:'456001',reviewSha:pin.reviewSha,offerId:offer.id,offerRevision:offer.revision,termsSha:'2'.repeat(64)};
const disabled=['payment','passwordReset','pickupReauth','privateEvidence','batchBag','publicMedia','homeTest','support','membershipDocuments','posTestReview','homeAftercareTest','privateEvidenceIntake','centerCashTest','opsHealth','catalogueImport','enrollmentReview','customerReceipts','fiscalQa','externalFiscal'].map(k=>k+'Enabled');
const cfg={enabled:true,sourceSha:pin.sourceSha,mode:'test',origin,authMode:'same_origin',authUrl:origin+'/api/gramsetu/auth',rpcMode:'same_origin_server',enrollment:'managed',approvedArtifactHashes:[plan.termsSha],offerArtifacts:{[plan.offerId]:{revision:1,sha256:plan.termsSha}},enrollmentArtifacts:{},supplyArtifacts:{},...Object.fromEntries(disabled.map(k=>[k,false]))};
const names=['index.html','city-commercial-entry.js','city-commercial-easy.js','local-hindi-speech.js','city-commercial-app.js','city-commercial-build.js','city-commercial-transport.js','city-commercial-enrollment.js','city-commercial-buyer.js','city-commercial-operations.js','city-commercial-aftercare.js','city-commercial-stock.js','city-commercial-catalogue.js','city-commercial-delivery.js','city-commercial-finance.js','city-commercial-bag.js','city-commercial-home.js','city-commercial-support.js','city-commercial-membership-documents.js','city-commercial-pos-review.js','city-commercial-home-returns.js','city-commercial-evidence-intake.js','city-commercial-center-cash.js','city-commercial-ops-health.js','city-commercial-catalogue-import.js','city-commercial-public-disclosure.js','city-commercial-customer-receipts.js','city-commercial-fiscal-qa.js','city-commercial-external-fiscal.js','city-commercial-enrollment-review.js','city-commercial.css','styles.css','experience.css','icon.svg','neon-browser-sdk-0.10.3.mjs','neon-browser-sdk-NOTICES.txt','commercial-artifacts/'+plan.termsSha+'.txt'];
const asset=n=>n==='city-commercial-build.js'?'export const CITY_COMMERCIAL_BUILD = '+JSON.stringify(cfg)+';\n':'test bytes '+n;
const manifest={mode:'PROTECTED_TEST',origin,source_sha:pin.sourceSha,production_ready:false,rpc_mode:'same_origin_server',server_runtime_included:false,review_sha:pin.reviewSha,scope_sha:pin.scopePlanSha,ci_sha:pin.ciSha,files:Object.fromEntries(names.map(n=>[n,sha(asset(n))]))};
const settings={env,pins:pin,guestPins,manifest,cfg,plan,publicOffer:offer,clock:()=>now};
const home='/api/gramsetu/rpc/guest/list_city_commercial_pickup_offers',collection='/api/gramsetu/rpc/guest/list_city_commercial_pickup_collection_offers';
const req=(p,method='GET',args=null,headers={})=>new Request(origin+p,{method,headers:{...(args?{'Content-Type':'application/json','Origin':origin}:{}),...headers},...(args?{body:JSON.stringify(args)}:{})});
const args={p_pin:'456001',p_limit:12};
function handlerFactory(change=null){
 const calls=[];
 return {calls,handler:async r=>{const p=new URL(r.url).pathname;calls.push({p,method:r.method,auth:r.headers.get('authorization'),cookie:r.headers.get('cookie'),actor:r.headers.get('x-gramsetu-expected-actor')});if(change)return change(r);
 if(p.startsWith(prefix)){const n=p.slice(prefix.length)||'index.html',type=n.endsWith('.html')?'text/html':n.endsWith('.css')?'text/css':n.endsWith('.svg')?'image/svg+xml':'text/javascript';
 return new Response(r.method==='HEAD'?null:asset(n),{headers:{'content-type':type+'; charset=utf-8'}});}
 const rows=(p===collection&&!(await r.json()).p_collection.match(/^(ALL|MP_ART_HANDLOOM)$/))?[]:[offer];
 return new Response(JSON.stringify({value:p===home?rows:{offers:rows,limited:false}}),{headers:{'content-type':'application/json; charset=utf-8'}});
 }};
}
test('closed by default, exact source, packet, reviews, actor-independent synthetic snapshot; no unapproved flag',async()=>{
 const h=handlerFactory();
 for(const override of [{env:{}},{env:{...env,GS_CHECKOUT_PUBLIC_GUEST_REVIEW:'0'}},{guestPins:undefined},{guestPins:{...guestPins,protectedE2ESha:'0'.repeat(64)}},{guestPins:{...guestPins,packetSha:'0'.repeat(64)}},{manifest:{...manifest,mode:'REVIEWED_CANDIDATE'}},{cfg:{...cfg,mode:'live'}},{cfg:{...cfg,paymentEnabled:true}},{cfg:{...cfg,nestedSecret:'hidden'}},{cfg:{...cfg,dataApiUrl:'https://no.invalid'}},{plan:{...plan,pin:'456003'}},{publicOffer:{...offer,product_name:'Real product'}},{publicOffer:{...offer,public_name:'QA synthetic somebody@example.invalid'}}]){
  const gate=createPublicGuestReviewPolicy({...settings,handler:h.handler,...override});assert.equal(gate.enabled,false);assert.equal(await gate.handle(req(prefix)),null);
 }
 assert.equal(h.calls.length,0);
});
test('only manifest-checked static and fixed guest, no contract or SDK, anonymous session/private/signin denied without Basic',async()=>{
 const h=handlerFactory(),g=createPublicGuestReviewPolicy({...settings,handler:h.handler});assert.equal(g.enabled,true);
 for(const n of names.slice(0,34)){
  const r=await g.handle(req(prefix+n,'GET',null,{Cookie:'session=never-forward'}));assert.equal(r.status,200,n);assert.equal(await r.text(),asset(n));assert.match(r.headers.get('content-security-policy'),/connect-src 'self';/);assert.equal(r.headers.get('cache-control'),'private, no-store');assert.equal(r.headers.get('www-authenticate'),null);
 }
 assert.equal((await g.handle(req(prefix,'HEAD'))).status,200);
 let before=h.calls.length;
 for(const p of [prefix+'commercial-artifacts/'+plan.termsSha+'.txt',prefix+'neon-browser-sdk-0.10.3.mjs',prefix+'neon-browser-sdk-NOTICES.txt',prefix+'commercial-packet.json',prefix+'checkout-pins.mjs','/','/api/gramsetu/payment/session','/api/gramsetu/evidence/review']){
  const r=await g.handle(req(p));assert.ok([403,404].includes(r.status));assert.equal(r.headers.get('www-authenticate'),null);
 }
 for(const p of ['/api/gramsetu/auth/session','/api/gramsetu/auth/signin','/api/gramsetu/auth/signup','/api/gramsetu/auth/reset/send','/api/gramsetu/rpc/private/list_my_city_commercial_orders','/api/gramsetu/rpc/private/submit_my_city_commercial_pickup']){
  const r=await g.handle(req(p,'POST',{}, {Cookie:'session=never-forward'}));assert.equal(r.status,401);assert.equal(r.headers.get('www-authenticate'),null);assert.equal((await r.json()).code,'CONTROLLED_TEST_ACCOUNT_REQUIRED');
 }
 assert.equal(h.calls.length,before);
 const r=await g.handle(req(home,'POST',args,{Cookie:'session=never-forward'}));assert.equal(r.status,200);assert.deepEqual(await r.json(),{value:[offer]});
 const c=await g.handle(req(collection,'POST',{...args,p_collection:'MP_ART_HANDLOOM',p_mode:'test'}));assert.deepEqual(await c.json(),{value:{offers:[offer],limited:false}});
 before=h.calls.length;
 for(const path of [home,collection]){const b=path===home?{...args,p_pin:'456003'}:{...args,p_pin:'456003',p_collection:'ALL',p_mode:'test'};const x=await g.handle(req(path,'POST',b));assert.deepEqual(await x.json(),{value:path===home?[]:{offers:[],limited:false}});}
 assert.equal(h.calls.length,before);
 assert.ok(h.calls.every(c=>c.auth===null&&c.cookie===null&&c.actor===null));
});
test('wrong origin/mode/verb/name/query/actor injection, malformed input denied before inner dispatch',async()=>{
 const h=handlerFactory(),g=createPublicGuestReviewPolicy({...settings,handler:h.handler});
 const invalid=[req(home,'GET'),req(home+'?v=1','POST',args),req(home,'POST',args,{Origin:'https://bad.invalid'}),req(home,'POST',args,{'X-GramSetu-Expected-Actor':offer.id}),req(home,'POST',args,{Authorization:'Basic eA=='}),req(home,'POST',{...args,p_pin:'४५६००१'}),req(home,'POST',{...args,p_limit:20}),req(home,'POST',{...args,p_any:'x'}),req(collection,'POST',{...args,p_collection:'ALL',p_mode:'live'}),req(collection,'POST',{...args,p_collection:'OTHER',p_mode:'test'}),new Request('https://bad.invalid'+prefix),req(home,'POST',args,{'Sec-Fetch-Site':'cross-site'}),req(home,'POST',{...args,p_pin:'X'.repeat(2000)}),req(home,'POST',args,{'Content-Type':'text/plain'}),req(prefix+'index.html?rev=abcdef1')];
 for(const r of invalid){const out=await g.handle(r);assert.ok([400,403,404].includes(out.status),r.url);}
 assert.equal(h.calls.length,0);
});
test('current source never stale replay: empty is valid; changed/sensitive/redirect/error outputs suppressed; guest budget bounded',async()=>{
 for(const value of [[],[{...offer,unit_price_minor:9000}],[{...offer,id:'00000002-0000-4000-8000-000000000002'}],[{...offer,customer_email:'private@example.invalid'}],[{...offer,mode:'live'}],[offer,offer]]){
  const h=handlerFactory(()=>new Response(JSON.stringify({value}),{headers:{'content-type':'application/json'}})),g=createPublicGuestReviewPolicy({...settings,handler:h.handler});
  const r=await g.handle(req(home,'POST',args));assert.equal(r.status,value.length?503:200);assert.equal((await r.text()).includes('private@example.invalid'),false);
 }
 const h=handlerFactory(()=>new Response('body changed',{headers:{'content-type':'text/html','Set-Cookie':'leak=bad'}})),g=createPublicGuestReviewPolicy({...settings,handler:h.handler});assert.equal((await g.handle(req(prefix))).status,503);
 const redirect=handlerFactory(()=>new Response('',{status:302,headers:{location:'https://bad.invalid'}}));const gate=createPublicGuestReviewPolicy({...settings,handler:redirect.handler});assert.equal((await gate.handle(req(home,'POST',args))).status,503);
 const regular=handlerFactory(),budget=createPublicGuestReviewPolicy({...settings,handler:regular.handler,clock:()=>now});
 for(let i=0;i<12;i++)assert.equal((await budget.handle(req(home,'POST',args))).status,200);
 assert.equal((await budget.handle(req(home,'POST',args))).status,429);assert.equal(regular.calls.length,12);
});


test('time-bound approval expires fail-closed without dispatch',async()=>{let t=now;const h=handlerFactory(),g=createPublicGuestReviewPolicy({...settings,handler:h.handler,clock:()=>t});assert.equal(g.enabled,true);t=guestPins.expiresAtMs;const r=await g.handle(req(prefix));assert.equal(r.status,404);assert.equal(h.calls.length,0);});
