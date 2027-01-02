import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFile,mkdtemp,rm,writeFile,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import starter,{createCloudflareCommercialWorker,observedCloudflareVersion} from './cloudflare-worker.mjs';
import {canonicalCommercialJSON as canon,commercialApprovalMessage,commercialManifestFingerprint} from './reviewed-host-binding.mjs';
import {liveBackendBindingFingerprint,liveCoreCapabilitiesFingerprint,liveReleaseRecordFingerprint,liveScopeEvidenceFingerprint} from './live-deployment-entry.mjs';

const uuid='11111111-1111-4111-8111-111111111111',id='cfw_'+uuid,origin='https://cloudflare-host-fixture.invalid',source='d'.repeat(40);
const repo=fileURLToPath(new URL('../../',import.meta.url));
const request=()=>new Request(origin+'/gramsetu/marketplace/',{headers:{'X-Forwarded-Host':'invented.invalid','CF-Worker-Version':'invented'}});
const sha=v=>createHash('sha256').update(v).digest('hex');
const auth='https://ep-fixture.neonauth.us-east-2.aws.neon.tech/store/auth',data='https://ep-fixture.apirest.us-east-2.aws.neon.tech/store/rest/v1';
const labels={NATIVE_DATABASE:'DISPOSABLE_DATABASE',BROWSER_DESKTOP_MOBILE:'BROWSER_AUTOMATED',SECURITY_ACCESS:'SECURITY_TEST',STOCK_LEDGER_RECOVERY:'DISPOSABLE_DATABASE',PROVIDER_CONTRACT:'MOCK_PROVIDER',RELEASE_ROLLBACK:'PROTECTED_STAGING',HOSTED_CITY_E2E:'HOSTED_SYNTHETIC',CATALOGUE_MEDIA_CONTROLS:'AUTOMATED_QA',LEGAL_BUSINESS_AND_TAX:'VERIFIED_BUSINESS',REAL_PARTNER_SITE_AND_CAPACITY:'VERIFIED_BUSINESS',REAL_PRODUCT_PRICE_STOCK_AND_RIGHTS:'VERIFIED_BUSINESS',CATEGORY_COMPLIANCE:'VERIFIED_BUSINESS',POLICIES_PRIVACY_AND_SUPPORT:'VERIFIED_BUSINESS',ACTUAL_DEVICE_ACCESSIBILITY:'PHYSICAL_DEVICE',REAL_FIELD_REHEARSAL:'PHYSICAL_FIELD',OPS_RECOVERY_HANDOVER:'VERIFIED_OPERATIONS',MERCHANT_AND_SETTLEMENT:'VERIFIED_MERCHANT',ACTUAL_PROVIDER_SANDBOX:'PROVIDER_SANDBOX'};
const rev={TECH:'aaaaaaaa-1111-4111-8111-111111111111',OPERATIONS:'bbbbbbbb-1111-4111-8111-111111111111',OWNER:'synthetic-owner'};

async function fixture(t,staffEnrollment=false){
 const tmp=await mkdtemp(join(tmpdir(),'cfw-commercial-local-'));t.after(()=>rm(tmp,{recursive:true,force:true}));
 execFileSync('python3',['-c',[
  "from pathlib import Path",
  "from hashlib import sha256",
  "import sys",
  "sys.path.insert(0,'scripts')",
  "from package_gramsetu_city_commercial import package",
  "from assemble_city_live_pickup_candidate import assemble_inert_live_pickup, fingerprint",
  "tmp,src,origin,auth,data,uid,staff=Path(sys.argv[1]),*sys.argv[2:]",
  "source,candidate=tmp/'closed',tmp/'candidate'",
  "package(Path.cwd(),source,src)",
  "cfg={'origin':origin,'authMode':'same_origin','authUrl':origin+'/api/gramsetu/auth','anonymousAuthUrl':auth,'dataApiUrl':data,'approvedArtifactHashes':[],'enrollmentArtifacts':{},'offerArtifacts':{},'supplyArtifacts':{}}",
  "assemble_inert_live_pickup(source,candidate,cfg,{},expected_closed_sha256=sha256((source/'commercial-packet.json').read_bytes()).hexdigest(),expected_public_sha256=fingerprint(cfg),deployment_provider='CLOUDFLARE_WORKERS',deployment_id=uid,staff_enrollment_review=staff=='true')"
 ].join('\n'),tmp,source,origin,auth,data,id,String(staffEnrollment)],{cwd:repo});
 const dir=join(tmp,'candidate'),raw=await readFile(join(dir,'commercial-packet.json'),'utf8'),manifest=JSON.parse(raw);
 const at=Date.now()-8000,iso=n=>new Date(n).toISOString(),until=Date.now()+60000;
 const item={pin:'456001',journey:'CITY_FRANCHISE',service:'PICKUP',category:'MP_ART_HANDLOOM',payment_method:'ONLINE',daily_limit:2};
 const candidate={commit:source,deployment:id,deployment_provider:'CLOUDFLARE_WORKERS',origin,mode:'CITY_COMMERCIAL_CANDIDATE',scope:[item]};
 const cf=sha(canon(candidate));
 const doc=(kind,layer)=>({kind,layer,result:'PASS',sha256:sha(kind),candidate_fingerprint:cf,reference:'synthetic/'+kind+'.txt',completed_at:iso(at)});
 const evidence=Object.entries(labels).map(([kind,layer])=>doc(kind,layer));
 const scope_evidence=[{...doc('ONLY_SCOPE','HOSTED_SYNTHETIC'),scope_fingerprint:sha(canon(item))}];
 delete scope_evidence[0].kind;
 const ef=sha(canon({evidence,scope_evidence}));
 const approvals=Object.entries(rev).map(([role,reviewer_id],idx)=>({role,reviewer_id,decision:'APPROVED',candidate_fingerprint:cf,evidence_fingerprint:ef,sha256:sha(role),reference:'synthetic/'+role+'.txt',approved_at:iso(at+500+idx)}));
 const releasePacketJson=JSON.stringify({packet_version:2,candidate,evidence,scope_evidence,approvals});
 const roleNames=['rate','payment','launch','reauth','media'];
 const roles=Object.fromEntries(roleNames.map(n=>[n,{roleVerified:true,reviewEvidenceSha256:sha(n),expected:{login:'gs_'+n+'_fixture',hostname:'ep-fixture.us-east-2.aws.neon.tech',database:'store'}}]));
 const coreCapabilityReviews={support:sha('support'),mediaStorage:sha('mediaStorage'),pickupReauth:sha('pickupReauth'),customerReceipts:sha('customerReceipts'),externalFiscal:sha('externalFiscal'),...(staffEnrollment?{enrollmentReview:sha('staffEnrollmentReview')}:{} )};
 const scope={manifestSha256:commercialManifestFingerprint(manifest),sourceSha:source,deploymentId:id,origin,mode:'live',provider:'RAZORPAY',merchantAccountId:'acc_WorkerSynthetic',keyId:'rzp_live_WorkerSynthetic',dataApiUrl:data,authBaseUrl:auth,authIssuer:auth,authAudience:'synthetic-worker',authCookieName:'__Secure-neon-auth.session_token',createdAtMs:at+504,expiresAtMs:until,
  evidence:{...Object.fromEntries(['protectedHostQa','restrictedRoleQa','providerSandboxQa','merchantAndBusinessReview','operatorReadiness'].map(k=>[k,sha(k)])),completeReleasePacket:sha(releasePacketJson),coreCapabilityBindings:liveCoreCapabilitiesFingerprint(roles,coreCapabilityReviews,staffEnrollment)}};
 const releaseId='11111111-3333-4111-8888-111111111111';
 const record={release_id:releaseId,current:true,source_sha:source,deployment_id:id,deployment_provider:'CLOUDFLARE_WORKERS',hostname:new URL(origin).host,backend_binding_sha256:liveBackendBindingFingerprint(scope),evidence_sha256:scope.evidence.completeReleasePacket,approved_at:iso(at+506),valid_until:iso(until-1000),mode:'live',service:'PICKUP',payment_method:'ONLINE',provider_account_id:scope.merchantAccountId,merchant_account_id:'99999999-1111-4111-8111-111111111111',database_name:'store',neon_project_id:'synthetic-project',neon_branch_id:'br-synthetic',technical_reviewer_id:rev.TECH,operations_approver_id:rev.OPERATIONS,technical_review_sha256:sha('TECH'),operations_review_sha256:sha('OPERATIONS'),max_orders:10,max_total_minor:100000,scope_evidence_sha256:liveScopeEvidenceFingerprint([item]),scope_count:1,scope_rows:[{offer_scope_id:'22222222-2222-4222-8222-222222222222',seller_organisation_id:'33333333-2222-4222-8222-222222222222',merchant_scope_id:'44444444-2222-4222-8222-222222222222',pickup_approval_id:'55555555-2222-4222-8222-222222222222',pincode:item.pin,category_class:item.category,daily_limit:2,max_quantity:3,max_orders:5,max_order_amount_minor:10000,scope_evidence_sha256:scope_evidence[0].sha256}]};
 record.receipt_templates=[{offer_scope_id:record.scope_rows[0].offer_scope_id,template_id:'66666666-2222-4222-8222-222222222222',
  issuer_org_id:record.scope_rows[0].seller_organisation_id,disclosure_id:'77777777-2222-4222-8222-222222222222',
  template_sha256:sha('receipt-template'),fiscal_policy_review_sha256:sha('receipt-fiscal-policy'),
  reviewed_at:iso(at-500),expires_at:iso(until+1000),verifier_id:'12345678-1111-4111-8111-111111111111',
  finance_id:'12345678-2222-4222-8222-222222222222',ops_id:rev.OPERATIONS}];
 scope.evidence.exactLaunchRecord=liveReleaseRecordFingerprint(record);
 const roots={};
 const signed=Object.entries(rev).map(([role,reviewerId],i)=>{
  const keys=generateKeyPairSync('ed25519');
  roots[role]={reviewerId,key:keys.publicKey.export({format:'pem',type:'spki'})};
  const a={role,reviewerId,approvedAtMs:at+510+i};
  return {...a,signature:sign(null,commercialApprovalMessage(scope,a),keys.privateKey).toString('base64url')};
 });
 const runtime={origin,sourceSha:source,deploymentId:id,testModeAuthorized:false,liveModeAuthorized:true,
  privateConfig:{mode:'live',allowedOrigin:origin,authProxyEnabled:true,paymentEnabled:true,pickupReauthVerified:true,publicMediaVerified:true,customerReceiptsVerified:true,externalFiscalVerified:true,enrollmentReviewVerified:staffEnrollment,dataApiUrl:data,auth:{baseUrl:auth,issuer:auth,audience:scope.authAudience,cookieName:scope.authCookieName},payment:{mode:'live',allowLive:true,accountId:scope.merchantAccountId,keyId:scope.keyId}},
  coreCapabilityReviews,roles,reviewedBinding:{scope,approvals:signed,releaseId,releasePacketJson}};
 const envelope={schema_version:1,deployment_id:id,manifest_json:raw,manifest_sha256:sha(raw),runtime};
 const flags={GRAMSETU_CF_ACTIVATION:'eligible-for-independent-live-review',GRAMSETU_CF_EXPECTED_ORIGIN:origin,GRAMSETU_CF_SOURCE_SHA:source,CF_VERSION_METADATA:{id:uuid,tag:'fixture',timestamp:iso(at)},
  GRAMSETU_CF_REVIEWER_ROOTS_JSON:JSON.stringify(roots),GRAMSETU_CF_RATE_HMAC_SECRET:'rate-only-fixture-secret-over-32-characters',GRAMSETU_CF_REAUTH_EVIDENCE_SECRET:'reauth-only-fixture-secret-over-32-characters',
  GRAMSETU_CF_PROVIDER_KEY_SECRET:'key-fixture-only-1',GRAMSETU_CF_PROVIDER_WEBHOOK_SECRET:'webhook-fixture-only-2',
  ...Object.fromEntries(roleNames.map(n=>['GRAMSETU_CF_NEON_'+n.toUpperCase()+'_DSN','postgresql://'+roles[n].expected.login+':fixture-only-password@ep-fixture.us-east-2.aws.neon.tech/store?sslmode=require']))};
 const stats={registry:[],assets:[],runs:0,upstream:0,nonLaunch:0,loads:0};
 const ASSETS={fetch:async req=>{
  assert.equal(req.method,'GET');assert.equal(new URL(req.url).origin,origin);
  const name=new URL(req.url).pathname;
  stats.assets.push(name);
  return new Response(await readFile(join(dir,name.slice(1))));
 }};
 const APPROVED_MEDIA_OBJECTS={get:async()=>{throw Error('unexpected media IO')}};
 function registry(value){return{get:async key=>{stats.registry.push(key);if(key!=='reviewed-live-pickup/'+id+'.json'||!value)return null;
  const body=new TextEncoder().encode(JSON.stringify(value));
  return{key,size:body.length,httpMetadata:{contentType:'application/json'},body:new Response(body).body};
 }};}
 const env={...flags,ASSETS,APPROVED_MEDIA_OBJECTS,PRIVATE_RELEASE_REGISTRY:registry(envelope)};
 const driver=dsn=>({query:async(sql,args)=>{
  if(!dsn.includes('gs_launch_fixture')){stats.nonLaunch++;throw Error('synthetic SQL only');}
  stats.runs++;assert.equal(sql,'SELECT gramsetu_live_launch_runtime.read_release($1::uuid) AS value');assert.deepEqual(args,[releaseId]);
  return{rows:[{value:{...record}}]};
 }});
 const worker=createCloudflareCommercialWorker({loadNeon:async()=>{stats.loads++;return driver;},fetchUpstream:async()=>{stats.upstream++;throw Error('synthetic transport only');}});
 return {worker,env,envelope,registry,record,stats,tmp,dir,raw};
}

test('default worker stays off; spoofed request headers do not create version identity or permit binding IO',async()=>{
 let touched=0;
 const attempted={get PRIVATE_RELEASE_REGISTRY(){touched++;throw Error('unexpected');}};
 assert.equal((await starter.fetch(request(),attempted)).status,503);assert.equal(touched,0);
 for(const version of [undefined,'','cfw_'+uuid,uuid.toUpperCase().replace('11111111','FFFFFFFF'),'00000000-0000-0000-0000-000000000000','dpl_example'])assert.equal(observedCloudflareVersion({CF_VERSION_METADATA:{id:version}}),null);
 assert.equal(observedCloudflareVersion({CF_VERSION_METADATA:{id:uuid}}),id);
 const req=new Request(origin+'/gramsetu/marketplace/',{headers:{'CF_VERSION_METADATA':uuid,'X-Deployment-Id':id}});
 assert.equal((await starter.fetch(req,Object.assign(Object.create(attempted),{GRAMSETU_CF_ACTIVATION:'eligible-for-independent-live-review'}))).status,503);
});

test('actual Worker entry + portable LIVE gate: exact private version, verified assets, immediate release denial, no provider/other SQL',async t=>{
 const f=await fixture(t);
 let r=await f.worker.fetch(request(),f.env);
 assert.equal(r.status,200);assert.match(r.headers.get('content-security-policy'),/checkout\.razorpay\.com/);assert.equal(r.headers.get('cache-control'),'no-store');
 assert.ok((await r.text()).includes('ग्रामसेतु'));assert.equal(f.stats.registry[0],'reviewed-live-pickup/'+id+'.json');
 assert.ok(f.stats.assets.includes('/gramsetu/marketplace/index.html'));
 assert.ok(f.stats.runs>=2);
 const originalTemplate=f.record.receipt_templates;
 f.record.receipt_templates=[{...originalTemplate[0],template_sha256:sha('replaced-template')}];
 assert.equal((await f.worker.fetch(request(),f.env)).status,503);
 f.record.receipt_templates=[];
 assert.equal((await f.worker.fetch(request(),f.env)).status,503);
 f.record.receipt_templates=originalTemplate;
 f.record.current=false;
 r=await f.worker.fetch(request(),f.env);assert.equal(r.status,503);assert.match(r.headers.get('cache-control'),/no-store/);
 assert.equal(f.stats.registry.length,4);
 assert.equal(f.stats.upstream,0);assert.equal(f.stats.nonLaunch,0);
 const staff=await fixture(t,true);
 assert.equal((await staff.worker.fetch(request(),staff.env)).status,200);
 const staffMismatch=structuredClone(staff.envelope);
 staffMismatch.runtime.privateConfig.enrollmentReviewVerified=false;
 assert.equal((await staff.worker.fetch(request(),{...staff.env,PRIVATE_RELEASE_REGISTRY:staff.registry(staffMismatch)})).status,503);
});

test('registry forgery, bad R2 bytes, missing pin, stale version, swapped roles and static bypass deny',async t=>{
 const f=await fixture(t),before=()=>({loads:f.stats.loads,db:f.stats.runs,assets:f.stats.assets.length});
 const first=before(),foreign=new Request('https://not-approved.invalid/gramsetu/marketplace/',{headers:{'X-Forwarded-Host':new URL(origin).host}});
 assert.equal((await f.worker.fetch(foreign,f.env)).status,404);
 assert.equal((await f.worker.fetch(new Request(origin+'/commercial-packet.json'),f.env)).status,404);
 assert.deepEqual(f.stats.registry,[]);
 const invalidRendered=structuredClone(f.envelope);
 invalidRendered.runtime.reviewedBinding.trustedReviewers={TECH:'attacker'};
 const alteredHash={...f.envelope,manifest_json:'{}'};
 const receiptOff=structuredClone(f.envelope);receiptOff.runtime.privateConfig.customerReceiptsVerified=false;
 const fiscalOff=structuredClone(f.envelope);fiscalOff.runtime.privateConfig.externalFiscalVerified=false;
 const fiscalTamper=structuredClone(f.envelope);fiscalTamper.runtime.coreCapabilityReviews.externalFiscal=sha('wrong-fiscal-review');
 const staffEscalation=structuredClone(f.envelope);staffEscalation.runtime.privateConfig.enrollmentReviewVerified=true;
 const publicSignup=structuredClone(f.envelope);publicSignup.runtime.privateConfig.signupEmailVerificationVerified=true;
 const tamperedEnvelope=structuredClone(f.envelope);
 tamperedEnvelope.runtime.privateConfig.payment.keySecret='registry-disallowed';
 for(const patch of [
  {CF_VERSION_METADATA:undefined},
  {CF_VERSION_METADATA:{id:'22222222-1111-4111-8111-111111111111'}},
  {PRIVATE_RELEASE_REGISTRY:f.registry(null)},
  {PRIVATE_RELEASE_REGISTRY:f.registry(invalidRendered)},
  {PRIVATE_RELEASE_REGISTRY:f.registry(alteredHash)},
  {PRIVATE_RELEASE_REGISTRY:f.registry(tamperedEnvelope)},
  {PRIVATE_RELEASE_REGISTRY:f.registry(receiptOff)},
  {PRIVATE_RELEASE_REGISTRY:f.registry(fiscalOff)},
  {PRIVATE_RELEASE_REGISTRY:f.registry(staffEscalation)},
  {PRIVATE_RELEASE_REGISTRY:f.registry(publicSignup)},
  {PRIVATE_RELEASE_REGISTRY:{get:async key=>({key,size:2,httpMetadata:{contentType:'application/json'},body:new Response('{}overflow').body})}},
  {PRIVATE_RELEASE_REGISTRY:{get:async key=>({key,size:10,httpMetadata:{contentType:'application/json'},body:new Response('{}').body})}},
  {PRIVATE_RELEASE_REGISTRY:{get:async key=>({key,size:1_700_001,httpMetadata:{contentType:'application/json'},body:new Response('{}').body})}},
  {PRIVATE_RELEASE_REGISTRY:f.env.APPROVED_MEDIA_OBJECTS},
  {GRAMSETU_CF_REVIEWER_ROOTS_JSON:'{"TECH":{"reviewerId":"fake","key":"fake"}}'},
  {GRAMSETU_CF_NEON_RATE_DSN:undefined}
 ])assert.equal((await f.worker.fetch(request(),{...f.env,...patch})).status,503);
 assert.deepEqual(before(),first);
 assert.equal((await f.worker.fetch(request(),{...f.env,PRIVATE_RELEASE_REGISTRY:f.registry(fiscalTamper)})).status,503);
 assert.deepEqual({db:f.stats.runs,assets:f.stats.assets.length,up:f.stats.upstream},{db:0,assets:0,up:0});
 assert.equal((await f.worker.fetch(request(),{...f.env,GRAMSETU_CF_NEON_MEDIA_DSN:f.env.GRAMSETU_CF_NEON_REAUTH_DSN})).status,503);
 assert.deepEqual({db:f.stats.runs,assets:f.stats.assets.length,up:f.stats.upstream},{db:0,assets:0,up:0});
 const bad=structuredClone(f.envelope);bad.runtime.reviewedBinding.approvals[0].signature='n'.repeat(86);
 assert.equal((await f.worker.fetch(request(),{...f.env,PRIVATE_RELEASE_REGISTRY:f.registry(bad)})).status,503);
 assert.equal(f.stats.runs,0);assert.equal(f.stats.upstream,0);
});

test('stage exact allowlist only; no packet or stray data enters ASSETS',async t=>{
 const f=await fixture(t),output=join(f.tmp,'assets');
 await writeFile(join(f.dir,'private.txt'),'synthetic not for assets');
 const args=['scripts/stage_gramsetu_cloudflare_assets.py','--candidate',f.dir,'--out',output,'--manifest-sha256'];
 assert.throws(()=>execFileSync('python3',[...args,'0'.repeat(64)],{cwd:repo,stdio:'pipe'}));
 assert.match(execFileSync('python3',[...args,sha(f.raw)],{cwd:repo}).toString(),/exact allowlisted assets staged locally/);
 assert.deepEqual(await readdir(output),['gramsetu']);
 assert.ok((await readdir(join(output,'gramsetu','marketplace'))).includes('index.html'));
 assert.throws(()=>execFileSync('python3',[...args,sha(f.raw)],{cwd:repo,stdio:'pipe'}));
});


test('checked Wrangler example is private, worker first and binds platform metadata and distinct private buckets',async()=>{
 const c=JSON.parse(await readFile(new URL('./cloudflare-wrangler.example.jsonc',import.meta.url),'utf8'));
 assert.equal(c.main,'./cloudflare-worker.mjs');
 assert.equal(c.workers_dev,false);assert.equal(c.preview_urls,false);assert.deepEqual(c.routes,[]);
 assert.ok(c.compatibility_flags.includes('nodejs_compat'));
 assert.equal(c.vars.GRAMSETU_CF_ACTIVATION,'off');
 assert.deepEqual(c.version_metadata,{binding:'CF_VERSION_METADATA'});
 assert.deepEqual(c.assets,{directory:'./.cloudflare-allowlisted-assets',binding:'ASSETS',run_worker_first:true,html_handling:'none',not_found_handling:'none'});
 assert.deepEqual(c.r2_buckets.map(r=>r.binding),['PRIVATE_RELEASE_REGISTRY','APPROVED_MEDIA_OBJECTS']);
 assert.equal(new Set(c.r2_buckets.map(r=>r.bucket_name)).size,2);
 assert.ok(c.r2_buckets.every(r=>!/^[a-z0-9-]+$/.test(r.bucket_name)));
});
