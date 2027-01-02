import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createApprovedTextHandler,approvedTextMessage} from './approved-text-handler.mjs';
const root=resolve(process.env.GS_REPO_ROOT);
const hash=b=>createHash('sha256').update(b).digest('hex');
for(const [file,digest] of Object.entries({
 'gramsetu/marketplace/operational-artifact-loader.mjs':'b0239889eee6a5b3ded922ee7f14b3e9a1b837c74cae0a5ebf06b7a516b460c3',
 'gramsetu/marketplace/village-city-browser-bridge-v8.mjs':'2265e2eddbbb09f4351634a60c9111f9aea740ab9480fdc58d488288567d80e8'
}))assert.equal(hash(await readFile(resolve(root,file))),digest);
const {createOperationalArtifactLoader}=await import(pathToFileURL(resolve(root,'gramsetu/marketplace/operational-artifact-loader.mjs')));
const {createVillageCityBrowserBridge}=await import(pathToFileURL(resolve(root,'gramsetu/marketplace/village-city-browser-bridge-v8.mjs')));
const sourceSha='9a8b83769c7b2040bcc2af29f41da68c66013416',origin='https://gs-artifact-review.example.test',deploymentId='dpl_fixture123',actor='00000001-1111-4111-8111-111111111111',session='00000002-1111-4111-8111-111111111111',policy='00000003-1111-4111-8111-111111111111',doc='00000004-1111-4111-8111-111111111111',offer='00000005-1111-4111-8111-111111111111';
const inputs=[['ENROLLMENT_TERMS',policy,'QA-HI-1','केवल काल्पनिक परीक्षण: खरीदार की स्वीकृत शर्तें। वास्तविक व्यापार की मंजूरी नहीं।'],['ENROLLMENT_PRIVACY',policy,'QA-HI-2','काल्पनिक निजता सूचना। वास्तविक पहचान या बैंक सूचना जमा नहीं करें।'],['DOCUMENT_TEMPLATE',doc,'QA-DOC-1','केवल काल्पनिक परीक्षण · ग्रामसेतु खरीदार कार्ड। सरकारी प्रमाणपत्र नहीं।'],['OFFER_TERMS',offer,1,'केवल काल्पनिक खरीद भाव, केंद्र और शुल्क। वास्तविक भुगतान की अनुमति नहीं।']];
const grants=inputs.map(([kind,id,version,text])=>({kind,id,version,sha256:hash(text)})),bytesBySha=new Map(inputs.map(x=>[hash(x[3]),Buffer.from(x[3])]));
const routeManifest={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:hash('route review'),routes:{guest:[],private:['read_my_city_commercial_pickup_quote'],operations:['read_city_commercial_enrollment_policy','list_my_city_commercial_membership_documents'],auth:['session'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{[offer]:{revision:1,sha256:grants[3].sha256}}};
const opsManifest={version:'GS_OPS_APPROVED_TEXTS_V1',mode:'test',origin,sourceSha,reviewSha256:hash('ops review'),enrollmentArtifacts:{[policy]:{role:'BUYER',termsVersion:'QA-HI-1',privacyVersion:'QA-HI-2',termsSha:grants[0].sha256,privacySha:grants[1].sha256}},documentArtifacts:{[doc]:{templateVersion:'QA-DOC-1',sha256:grants[2].sha256}}};
const routeManifestJson=JSON.stringify(routeManifest),opsManifestJson=JSON.stringify(opsManifest),routeManifestSha256=hash(routeManifestJson),opsManifestSha256=hash(opsManifestJson);
const hostManifestSha256=hash('isolated synthetic host manifest');const now=1710000000000;
const actual={origin,sourceSha,deploymentId,hostManifestSha256,routeManifestSha256,opsManifestSha256,mode:'test'};
const baseScope={version:'GS_APPROVED_TEXT_SCOPE_V1',...actual,actor,session,generation:4,role:'BUYER',issuedAtMs:now-100,expiresAtMs:now+60000,grants};
const keyRoles=['TEST_TECH','TEST_OPERATIONS'];const pairs=Object.fromEntries(keyRoles.map(k=>[k,generateKeyPairSync('ed25519')]));
const trustedReviewers=Object.fromEntries(keyRoles.map(k=>[k,{reviewerId:k+'.fixture',key:pairs[k].publicKey}]));
const approvalsFor=s=>Object.fromEntries(keyRoles.map(k=>[k,{reviewerId:trustedReviewers[k].reviewerId,signature:sign(null,Buffer.concat([approvedTextMessage(s),Buffer.from(':'+k+':'+trustedReviewers[k].reviewerId)]),pairs[k].privateKey).toString('base64url')}]));
const identity={actor,session,generation:4,role:'BUYER',revoked:false,expiresAtMs:now+60000};
function create(over={}){const scope=over.scope??baseScope;return createApprovedTextHandler({enabled:true,scope,actual,routeManifestJson,opsManifestJson,approvals:approvalsFor(scope),trustedReviewers,bytesBySha,verifyHostCurrent:()=>true,verifyGrantCurrent:()=>true,authenticate:()=>identity,clock:()=>now,...over})}
const postPath=g=>'/api/gramsetu/ops/artifacts/text/'+g.sha256,getPath=g=>'/gramsetu/marketplace/commercial-artifacts/'+g.sha256+'.txt';
const headers={'sec-fetch-site':'same-origin','sec-fetch-mode':'same-origin','sec-fetch-dest':'empty'};
const req=(g=grants[0],{method='POST',url=origin+(method==='POST'?postPath(g):getPath(g)),extra={},body=method==='POST'?'{}':undefined}={})=>new Request(url,{method,headers:{...headers,...(method==='POST'?{origin,'content-type':'application/json','x-gramsetu-expected-actor':actor}:{}),...extra},body});
const deny=async(h,r=req())=>{const res=await h(r);assert.equal(res.status,403);assert.equal(await res.text(),'GS_APPROVED_TEXT_CLOSED');assert.equal(res.headers.get('cache-control'),'private, no-store, max-age=0')};
const loader=(h,active=()=>actor)=>createOperationalArtifactLoader({manifestJson:opsManifestJson,manifestSha256:opsManifestSha256,sourceSha,origin,mode:'test',expectedActor:actor,getSession:async()=>({user:{id:active()}}),fetchImpl:async(url,opts)=>{const r=await h(new Request(url,{...opts,headers:{...headers,origin,...opts.headers}}));Object.defineProperty(r,'url',{value:url});return r}});
test('canonical loader and canonical buyer offer GET read exact Hindi reviewed bytes; private no-store',async()=>{
 const h=create(),l=await loader(h);assert.deepEqual(await l.loadApprovedArtifacts({role:'BUYER',policyId:policy,termsVersion:'QA-HI-1',privacyVersion:'QA-HI-2'}),{termsText:inputs[0][3],privacyText:inputs[1][3]});
 assert.equal(await l.loadApprovedAgreementTerms({policyId:policy,termsVersion:'QA-HI-1',sha256:grants[0].sha256}),inputs[0][3]);assert.equal(await l.loadApprovedDocumentTemplate({documentPolicyId:doc,templateVersion:'QA-DOC-1',sha256:grants[2].sha256}),inputs[2][3]);
 const config={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson,routeManifestSha256};
 const bridge=await createVillageCityBrowserBridge({config,origin,fetchImpl:async(url,opts)=>{assert.equal(opts.method,'GET');assert(!opts.headers['X-GramSetu-Expected-Actor']);assert.equal(opts.credentials,'same-origin');const r=await h(new Request(url,{...opts,headers:{...headers,...opts.headers}}));assert.equal(r.headers.get('cache-control'),'private, no-store, max-age=0');assert.equal(r.headers.get('content-type'),'text/plain; charset=utf-8');Object.defineProperty(r,'url',{value:url});return r}});
 assert.equal(await bridge.loadApprovedOfferTerms({scopeId:offer,revision:1,sha256:grants[3].sha256}),inputs[3][3]);await assert.rejects(bridge.loadApprovedOfferTerms({scopeId:offer,revision:2,sha256:grants[3].sha256}));
});
test('exact endpoint shape, method, host, origin, actor hint, no raw list/foreign/traversal, no GET private or POST offer',async()=>{
 const h=create();for(const opts of [{method:'GET'},{url:origin+postPath(grants[3])},{url:origin+'/api/gramsetu/ops/artifacts/text/'},{url:origin+'/api/gramsetu/ops/artifacts/text/'+hash('unknown')},{url:'https://foreign.example.test'+postPath(grants[0])},{url:origin+postPath(grants[0])+'?x=1'},{url:origin+postPath(grants[0])+'%2f..'},{extra:{'x-gramsetu-expected-actor':session}},{extra:{'sec-fetch-site':'cross-site'}},{extra:{origin:'https://foreign.example.test'}},{extra:{authorization:'Bearer synthetic'}},{extra:{range:'bytes=0-5'}},{body:'{"id":1}'},{body:'{ }'},{extra:{'content-length':'3'}}])await deny(h,req(grants[0],opts));
 const r=await h(req());assert.equal(r.status,200);
});
test('bad trust/signature/manifest/bytes or disabled, wrong assignment, tampered/unsupported role, private content not returned',async()=>{
 for(const over of [{enabled:false},{actual:{...actual,sourceSha:'b'.repeat(40)}},{routeManifestJson:routeManifestJson+' '},{opsManifestJson:opsManifestJson+' '},{scope:{...baseScope,mode:'live'}},{scope:{...baseScope,role:'SELLER'}},{scope:{...baseScope,grants:[...grants,{...grants[0]}]}},{scope:{...baseScope,expiresAtMs:now-1}},{approvals:{...approvalsFor(baseScope),TEST_TECH:approvalsFor({...baseScope,generation:5}).TEST_TECH}},{trustedReviewers:{...trustedReviewers,TEST_OPERATIONS:{...trustedReviewers.TEST_OPERATIONS,key:pairs.TEST_TECH.publicKey}}},{bytesBySha:new Map([...bytesBySha,[grants[0].sha256,Buffer.from('wrong')]])},{bytesBySha:new Map([...bytesBySha,[grants[0].sha256,Buffer.alloc(256001)]])}])await deny(create(over));
});
test('fresh actor session generation, role, expiry, revocation and current policy/host denial before and after bytes',async()=>{
 await deny(create({authenticate:()=>null}));for(const bad of [{actor:session},{session:actor},{generation:5},{role:'SELLER'},{revoked:true},{expiresAtMs:now}])await deny(create({authenticate:()=>({...identity,...bad})}));
 for(const key of ['verifyHostCurrent','verifyGrantCurrent']){let calls=0;await deny(create({[key]:()=>++calls===1}));assert.equal(calls,2)}
 let calls=0;await deny(create({authenticate:()=>++calls===1?identity:{...identity,generation:5}}));assert.equal(calls,2);
 let t=now,h=create({clock:()=>t});t=baseScope.expiresAtMs;await deny(h);
});
test('snapshot immutable bytes; noncooperative timeout holds concurrency; local rate bound and no raw identifiers on denial',async()=>{
 const b=new Map([...bytesBySha].map(([k,v])=>[k,Buffer.from(v)]));const h=create({bytesBySha:b});b.get(grants[0].sha256).fill(0);assert.equal(await (await h(req())).text(),inputs[0][3]);
 let release,signal;const slow=create({deadlineMs:30,authenticate:(_,o)=>{signal=o.signal;return new Promise(r=>release=r)}});const p=slow(req());
 // AbortSignal.timeout uses an unref'ed timer. A real HTTP request keeps the
 // server event loop alive; hold a referenced test-only handle so Node22's
 // runner cannot cancel this noncooperative timeout assertion as pending.
 const testKeepAlive=setTimeout(()=>{},1000);
 try{await new Promise(r=>setTimeout(r,5));await deny(slow);await deny(async()=>p);assert(signal.aborted);await deny(slow);release(identity);await new Promise(r=>setTimeout(r,5));}
 finally{clearTimeout(testKeepAlive);}
 const limited=create();for(let n=0;n<24;n++)assert.equal((await limited(req())).status,200);await deny(limited);
});

test('canonical loader detects client account change after valid server bytes; wrong policy/version/template never fetches',async()=>{let actorChecks=0,network=0;const h=create(),l=await loader(async r=>{network++;return h(r)},()=>++actorChecks===1?actor:session);await assert.rejects(l.loadApprovedAgreementTerms({policyId:policy,termsVersion:'QA-HI-1',sha256:grants[0].sha256}));assert.equal(network,1);await assert.rejects(l.loadApprovedDocumentTemplate({documentPolicyId:doc,templateVersion:'wrong',sha256:grants[2].sha256}));await assert.rejects(l.loadApprovedArtifacts({role:'SELLER',policyId:policy,termsVersion:'QA-HI-1',privacyVersion:'QA-HI-2'}));assert.equal(network,1);});
