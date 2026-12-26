import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {createVillageCityBrowserBridge} from '../village-city-browser-bridge-v8.mjs';import {DELIVERY_OPS,STOCK_INTEREST_OPS} from '../ops-route-arg-shapes-0227.mjs';
const origin='https://delivery-review.invalid',sourceSha='a'.repeat(40),actor='00000001-1111-4111-8111-111111111111',other='00000002-1111-4111-8111-111111111111',m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'c'.repeat(64),routes:{guest:[],private:[],operations:[...DELIVERY_OPS,'submit_city_commercial_enrollment'],auth:['session'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}};
const cfg=x=>{const j=JSON.stringify(x);return{enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:j,routeManifestSha256:createHash('sha256').update(j).digest('hex')}};
let active=actor,calls=[];const f=async(url,o)=>{let body;if(url.endsWith('/auth/session'))body={userId:active,expiresAtMs:Date.now()+60000};else {assert(url.startsWith(origin+'/api/gramsetu/ops/private/'));assert.equal(o.headers['X-GramSetu-Expected-Actor'],actor);assert(!o.headers.Authorization);calls.push([url,JSON.parse(o.body)]);body={value:'verified'};}const r=new Response(JSON.stringify(body),{headers:{'content-type':'application/json'}});Object.defineProperty(r,'url',{value:url});return r;};
const b=await createVillageCityBrowserBridge({config:cfg(m),origin,fetchImpl:f}),t=await b.captureAction(actor),v=b.bindView(t);
const submit={p_policy_id:actor,p_terms_sha256:'b'.repeat(64),p_privacy_sha256:'c'.repeat(64),p_payload:{application_type:'DELIVERY'},p_consent:{accepted:true},p_request_id:other,p_confirmed:true};
assert.equal(await v.callRpc(DELIVERY_OPS[0],submit),'verified');assert.equal(await v.callRpc(DELIVERY_OPS[1],{}),'verified');assert.equal(await v.callRpc(DELIVERY_OPS[2],{p_assignment:actor,p_request_id:other,p_confirmed:true}),'verified');assert.equal(calls.length,3);
for(const a of [{...submit,p_role:'DELIVERY'},{...submit,p_confirmed:false},{...submit,p_terms_sha256:'wrong'},{...submit,p_policy_id:null},{...submit,p_payload:[]},{...submit,p_evidence_sha256:'b'.repeat(64)}])await assert.rejects(v.callRpc(DELIVERY_OPS[0],a));
await assert.rejects(v.callRpc('submit_city_commercial_enrollment',{...submit,p_role:'DELIVERY'}));await assert.rejects(v.callRpc(DELIVERY_OPS[2],{p_assignment:actor,p_request_id:other,p_confirmed:false}));assert.equal(calls.length,3);
await assert.rejects(createVillageCityBrowserBridge({config:cfg({...m,routes:{...m.routes,operations:[],private:[DELIVERY_OPS[0]]}}),origin,fetchImpl:f}));
await assert.rejects(createVillageCityBrowserBridge({config:cfg({...m,audience:'controlled_review'}),origin,fetchImpl:f}));
active=other;await assert.rejects(v.callRpc(DELIVERY_OPS[1],{}));assert.equal(calls.length,3);console.log('PASS V8 exact dedicated 0227 typed ops, expected actor, no generic delivery submit, confirmation and SHA/shape/role/controlled-review/actor negatives.');

active=actor;
calls=[];
const stockManifest={...m,routes:{...m.routes,operations:Object.values(STOCK_INTEREST_OPS)}};
const stockBridge=await createVillageCityBrowserBridge({config:cfg(stockManifest),origin,fetchImpl:f});
const stockView=stockBridge.bindView(await stockBridge.captureAction(actor));
const pageArgs={p_pin:'456001',p_after:null,p_limit:12};
const reviewArgs={p_scope:other,p_follow:true,p_notice_version:'GRAMSETU-CITY-TEST-COMMERCIAL-STOCK-INTEREST-1.0',p_expected_actor:actor,p_expected_revision:null};
assert.equal(await stockView.callRpc(STOCK_INTEREST_OPS.list,pageArgs),'verified');
assert.equal(await stockView.callRpc(STOCK_INTEREST_OPS.review,reviewArgs),'verified');
for(const invalid of [{...pageArgs,p_pin:'045600'},{...pageArgs,p_limit:21},{...pageArgs,p_after:'untrusted'}]){
 await assert.rejects(stockView.callRpc(STOCK_INTEREST_OPS.list,invalid));
}
for(const invalid of [{...reviewArgs,p_follow:null},{...reviewArgs,p_scope:null},
 {...reviewArgs,p_expected_actor:other},{...reviewArgs,p_notice_version:'wrong'},
 {...reviewArgs,p_contact_email:'synthetic@example.invalid'}]){
 await assert.rejects(stockView.callRpc(STOCK_INTEREST_OPS.review,invalid));
}
await assert.rejects(createVillageCityBrowserBridge({config:cfg({...stockManifest,audience:'controlled_review'}),origin,fetchImpl:f}));
active=other;
await assert.rejects(stockView.callRpc(STOCK_INTEREST_OPS.list,pageArgs));
assert.equal(calls.length,2);
console.log('PASS V8 City stock interest exact typed page and review, wrong actor/notice/shape and closed review audience deny before RPC.');
