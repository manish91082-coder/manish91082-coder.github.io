import {test} from 'node:test';import assert from 'node:assert/strict';import {createHash,generateKeyPairSync,sign} from 'node:crypto';import {resolve} from 'node:path';import {readFile} from 'node:fs/promises';import {pathToFileURL} from 'node:url';
import {prepareRichTestArtifact,createRichReviewedHostBinding} from './rich-reviewed-host-binding.mjs';
import {createReviewedTextDeploymentAdapter} from './rich-text-deployment.mjs';
import {approvedTextMessage} from './approved-text-handler.mjs';
const sourceRoot=resolve(process.env.GS_REPO_ROOT),closedRoot=resolve(process.env.GS_CLOSED_ROOT),sourceSha='7d4c54cdac6c33dd170757090ecf6e8be85d4a65',origin='https://text-host.example.test',deploymentId='dpl_testfixture123',now=1710000000000;
const {commercialApprovalMessage}=await import(pathToFileURL(resolve(sourceRoot,'scripts/gramsetu-commercial-payment/reviewed-host-binding.mjs')));
const {createOperationalArtifactLoader}=await import(pathToFileURL(resolve(sourceRoot,'gramsetu/marketplace/operational-artifact-loader.mjs')));
const {createVillageCityBrowserBridge}=await import(pathToFileURL(resolve(sourceRoot,'gramsetu/marketplace/village-city-browser-bridge-v8.mjs')));
const digest=b=>createHash('sha256').update(b).digest('hex'),id=n=>'0000000'+n+'-1111-4111-8111-111111111111',actor=id(1),session=id(2),policy=id(3),doc=id(4),offer=id(5),outsider=id(6);
const input=[['ENROLLMENT_TERMS',policy,'T1','केवल काल्पनिक खरीदार शर्तें।'],['ENROLLMENT_PRIVACY',policy,'P1','काल्पनिक निजता सूचना।'],['DOCUMENT_TEMPLATE',doc,'D1','काल्पनिक ग्रामसेतु कार्ड। सरकारी प्रमाणपत्र नहीं।'],['OFFER_TERMS',offer,1,'काल्पनिक लिखित भाव; वास्तविक भुगतान नहीं।']];
const grants=input.map(([kind,id,version,text])=>({kind,id,version,sha256:digest(text)})),bytesBySha=new Map(input.map(x=>[digest(x[3]),Buffer.from(x[3])]));
const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:digest('TEST route review'),routes:{guest:[],private:['read_my_city_commercial_pickup_quote'],operations:['list_my_city_commercial_membership_documents','issue_my_city_commercial_membership_document','read_my_city_commercial_membership_document'],auth:['session'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{[offer]:{revision:1,sha256:grants[3].sha256}}};
const manifestJson=JSON.stringify({version:'GS_OPS_APPROVED_TEXTS_V1',mode:'test',origin,sourceSha,reviewSha256:digest('TEST content review'),enrollmentArtifacts:{[policy]:{role:'BUYER',termsVersion:'T1',privacyVersion:'P1',termsSha:grants[0].sha256,privacySha:grants[1].sha256}},documentArtifacts:{[doc]:{templateVersion:'D1',sha256:grants[2].sha256}}});
const approval={version:'GS_RICH_OPS_UI_BINDING_V1',mode:'test',sourceSha,routeManifestSha256:digest(JSON.stringify(m)),opsUiReviewSha256:digest('TEST membership UI review'),groups:['membership'],artifactConfig:{manifestJson,manifestSha256:digest(manifestJson)}};
const readClosedAsset=n=>readFile(resolve(closedRoot,n));
const make=(over={})=>prepareRichTestArtifact({sourceRoot,origin,routeManifestJson:JSON.stringify(m),readClosedAsset,opsTextApproval:approval,...over});
const artifact=await make(),base=await make({opsTextApproval:null});
const hostKeys=Object.fromEntries(['TEST_TECH','TEST_OPERATIONS'].map(k=>[k,generateKeyPairSync('ed25519')]));
const trusted=(pairs)=>Object.fromEntries(Object.entries(pairs).map(([k,v])=>[k,{reviewerId:k+'.test',key:v.publicKey}]));
const trustedHost=trusted(hostKeys);
const hostScope=a=>({version:'GS_RICH_TEST_HOST_APPROVAL_V1',sourceSha,origin,deploymentId,mode:'test',closedManifestSha256:a.manifest.closedManifestSha256,artifactManifestSha256:a.manifestSha256,routeManifestSha256:a.manifest.routeManifestSha256,paymentApprovalSha256:a.manifest.paymentApprovalSha256,createdAtMs:now-1000,expiresAtMs:now+60000,evidence:{artifactReview:digest('artifact review'),hostIsolation:digest('host isolation'),cookieDisposalQa:digest('cookie disposal')}});
const hostApprovals=s=>Object.entries(hostKeys).map(([role,k])=>{const a={role,reviewerId:trustedHost[role].reviewerId,approvedAtMs:now};return {...a,signature:sign(null,commercialApprovalMessage(s,a),k.privateKey).toString('base64url')}});
const host=(a=artifact,over={})=>{const scope=hostScope(a);return createRichReviewedHostBinding({enabled:true,sourceRoot,artifact:a,observedDeploymentId:deploymentId,observedOrigin:origin,scope,approvals:hostApprovals(scope),trustedReviewers:trustedHost,clock:()=>now,readDeployedAsset:a.readAsset,listDeployedAssets:()=>Object.keys(a.manifest.files),verifyCurrentApproval:()=>true,...over})};
const textKeys=Object.fromEntries(['TEST_TECH','TEST_OPERATIONS'].map(k=>[k,generateKeyPairSync('ed25519')])),trustedReviewers=trusted(textKeys);
const scope={version:'GS_APPROVED_TEXT_SCOPE_V1',mode:'test',origin,sourceSha,deploymentId,hostManifestSha256:artifact.manifestSha256,routeManifestSha256:artifact.config.routeManifestSha256,opsManifestSha256:approval.artifactConfig.manifestSha256,actor,session,generation:3,role:'BUYER',issuedAtMs:now-100,expiresAtMs:now+60000,grants};
const textApprovals=s=>Object.fromEntries(Object.entries(textKeys).map(([k,v])=>[k,{reviewerId:trustedReviewers[k].reviewerId,signature:sign(null,Buffer.concat([approvedTextMessage(s),Buffer.from(':'+k+':'+trustedReviewers[k].reviewerId)]),v.privateKey).toString('base64url')}]));
const registration={scope,approvals:textApprovals(scope),trustedReviewers,bytesBySha},identity={actor,session,generation:3,role:'BUYER',revoked:false,expiresAtMs:now+60000};
const authHeaders={'sec-fetch-site':'same-origin','sec-fetch-mode':'same-origin','sec-fetch-dest':'empty',origin,'content-type':'application/json','x-gramsetu-expected-actor':actor};
const post=()=>new Request(origin+'/api/gramsetu/ops/artifacts/text/'+grants[0].sha256,{method:'POST',headers:authHeaders,body:'{}'});
const get=()=>new Request(origin+'/gramsetu/marketplace/commercial-artifacts/'+grants[3].sha256+'.txt',{headers:{'sec-fetch-site':'same-origin','sec-fetch-mode':'same-origin','sec-fetch-dest':'empty'}});
const adapter=(h,over={})=>createReviewedTextDeploymentAdapter({enabled:true,artifact,host:h,observedDeploymentId:deploymentId,authenticate:()=>identity,verifyGrantCurrent:()=>true,registrations:[registration],clock:()=>now,...over});
test('exact rebuilt archive: only two declarations enabled, all other bytes unchanged; old base remains default text-closed',async()=>{
 assert.equal(Object.keys(base.manifest.files).length,Object.keys(artifact.manifest.files).length);
 const diffs=Object.keys(base.manifest.files).filter(k=>base.manifest.files[k]!==artifact.manifest.files[k]);assert.deepEqual(diffs,['rich-city-build.js']);
 const original=base.readAsset('rich-city-build.js').toString(),updated=artifact.readAsset('rich-city-build.js').toString();
 assert.equal(updated.replace(/^export const RICH_CITY_OPS_UI_BUILD=.*;$/m,'export const RICH_CITY_OPS_UI_BUILD=null;'),original);
 assert.equal((updated.match(/^export const .*?=null;$/gm)||[]).length,17);assert(!Object.keys(artifact.manifest.files).some(k=>k.includes('commercial-artifacts')||k.includes('artifact-data')));
 const loaded=await import('data:text/javascript;base64,'+Buffer.from(updated).toString('base64'));assert.deepEqual(loaded.RICH_CITY_OPS_UI_BUILD,approval);assert.deepEqual(loaded.RICH_CITY_BUILD,artifact.config);
 const h=await host(base);assert(h.enabled);assert(!await h.approvedTextAdmission(post(),scope.opsManifestSha256,base.manifestSha256));
});
test('canonical loaders through actual signed parent host and exact adapter, no generic path admission or static fallback',async()=>{
 const h=await host();assert(h.enabled);assert(!await h.admit(post()));assert(!await h.admit(get()));assert(await h.approvedTextAdmission(post(),scope.opsManifestSha256,artifact.manifestSha256));
 const a=adapter(h);assert(a.enabled);assert(a.handles(post()));assert(a.handles(get()));
 const fetchImpl=async(url,opts)=>{const headers={'sec-fetch-site':'same-origin','sec-fetch-mode':'same-origin','sec-fetch-dest':'empty',...(opts.method==='POST'?{origin}:{}),...opts.headers};const req=new Request(url,{...opts,headers});assert(a.handles(req));const res=await a.handle(req);Object.defineProperty(res,'url',{value:url});return res;};
 const l=await createOperationalArtifactLoader({...artifact.opsTextApproval.artifactConfig,sourceSha,origin,mode:'test',expectedActor:actor,getSession:()=>({user:{id:actor}}),fetchImpl});
 assert.deepEqual(await l.loadApprovedArtifacts({role:'BUYER',policyId:policy,termsVersion:'T1',privacyVersion:'P1'}),{termsText:input[0][3],privacyText:input[1][3]});assert.equal(await l.loadApprovedDocumentTemplate({documentPolicyId:doc,templateVersion:'D1',sha256:grants[2].sha256}),input[2][3]);
 const bridge=await createVillageCityBrowserBridge({config:artifact.config,origin,fetchImpl});assert.equal(await bridge.loadApprovedOfferTerms({scopeId:offer,revision:1,sha256:grants[3].sha256}),input[3][3]);
});
test('separate content config scope and parent artifact digest; wrong route group, same-content wrong artifact/host, invalid digest, extra static inventory denied',async()=>{
 await assert.rejects(make({opsTextApproval:{...approval,groups:['staffReview']}}));await assert.rejects(make({opsTextApproval:{...approval,groups:['deliveryDocuments']}}));await assert.rejects(make({opsTextApproval:{...approval,artifactConfig:{...approval.artifactConfig,manifestSha256:'a'.repeat(64)}}}));
 const other=await make({opsTextApproval:{...approval,opsUiReviewSha256:digest('another build review')}}),h2=await host(other);assert(h2.enabled);assert(!await h2.approvedTextAdmission(post(),scope.opsManifestSha256,artifact.manifestSha256));assert.equal((await adapter(h2).handle(post())).status,403);
 const h=await host(artifact,{listDeployedAssets:()=>[...Object.keys(artifact.manifest.files),'commercial-artifacts/'+grants[3].sha256+'.txt']});assert(!h.enabled);assert.equal((await adapter(h).handle(post())).status,403);
});
test('off, revoked host, wrong current actor/session or role/generation, policy denied, malformed reserved path never falls through',async()=>{
 let current=true;const h=await host(artifact,{verifyCurrentApproval:()=>current});assert(h.enabled);
 let identityNow=identity;const a=adapter(h,{authenticate:()=>identityNow});assert.equal((await a.handle(get())).status,200);
 for(const bad of [{actor:outsider},{session:outsider},{generation:4},{role:'SELLER'},{revoked:true}]){identityNow={...identity,...bad};assert.equal((await a.handle(get())).status,403)}
 identityNow=identity;current=false;assert.equal((await a.handle(post())).status,403);current=true;
 assert.equal((await adapter(h,{verifyGrantCurrent:()=>false}).handle(get())).status,403);
 const disabled=adapter(h,{enabled:false});assert(disabled.handles(post()));assert.equal((await disabled.handle(post())).status,403);
 const malformed=new Request(origin+'/gramsetu/marketplace/commercial-artifacts/unknown');assert(a.handles(malformed));assert.equal((await a.handle(malformed)).status,403);
});
test('actual canonical managed auth prior method denies offer GET without Origin before any upstream call',async()=>{
 const {createNeonCommercialAuth,LOCAL_SESSION_COOKIE}=await import(pathToFileURL(resolve(sourceRoot,'scripts/gramsetu-commercial-payment/neon-auth.mjs')));
 const baseUrl='https://ep-isolated-qa.neonauth.us-east-2.aws.neon.tech/neondb/auth',issuer=new URL(baseUrl).origin;
 let calls=0;const auth=createNeonCommercialAuth({baseUrl,issuer,audience:issuer,allowedOrigin:origin,cookieName:'__Secure-neon-auth.session_token',clock:()=>now,fetchImpl:()=>{calls++;throw Error('unexpected_network')}});
 const r=new Request(get().url,{headers:{...Object.fromEntries(get().headers),Cookie:LOCAL_SESSION_COOKIE+'=synthetic_opaque_session_cookie'}});
 assert.equal(r.headers.get('origin'),null);assert.equal(await auth.currentSession(r),null);assert.equal(calls,0);
});
