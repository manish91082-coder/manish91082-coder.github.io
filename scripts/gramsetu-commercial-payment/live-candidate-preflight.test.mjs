import test from 'node:test';import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {fileURLToPath} from 'node:url';import {execFileSync} from 'node:child_process';
import {preflightInertLivePickup} from './live-candidate-preflight.mjs';
import {commercialApprovalMessage,commercialManifestFingerprint,canonicalCommercialJSON} from './reviewed-host-binding.mjs';
import {createCommercialDeploymentEntry} from './deployment-entry.mjs';
const origin='https://inert-live-fixture.invalid',source='f'.repeat(40),deploymentId='cfw_11111111-1111-4111-8111-111111111111',deploymentProvider='CLOUDFLARE_WORKERS',sha=x=>createHash('sha256').update(x).digest('hex'),auth='https://ep-synthetic.neonauth.us-east-2.aws.neon.tech/fixture/auth',data='https://ep-synthetic.apirest.us-east-2.aws.neon.tech/fixture/rest/v1';
const checks=['NATIVE_DATABASE','BROWSER_DESKTOP_MOBILE','SECURITY_ACCESS','STOCK_LEDGER_RECOVERY','PROVIDER_CONTRACT','RELEASE_ROLLBACK','HOSTED_CITY_E2E','CATALOGUE_MEDIA_CONTROLS','LEGAL_BUSINESS_AND_TAX','REAL_PARTNER_SITE_AND_CAPACITY','REAL_PRODUCT_PRICE_STOCK_AND_RIGHTS','CATEGORY_COMPLIANCE','POLICIES_PRIVACY_AND_SUPPORT','ACTUAL_DEVICE_ACCESSIBILITY','REAL_FIELD_REHEARSAL','OPS_RECOVERY_HANDOVER','MERCHANT_AND_SETTLEMENT','ACTUAL_PROVIDER_SANDBOX'];
const roles=['TECH','OPERATIONS','OWNER'];
const reviewers={TECH:'aaaaaaaa-1111-4111-8111-111111111111',OPERATIONS:'bbbbbbbb-1111-4111-8111-111111111111',OWNER:'synthetic-OWNER'};
const role=n=>({connectionString:'postgresql://gs_'+n+'_fixture:synthetic-only@ep-synthetic.us-east-2.aws.neon.tech/fixture?sslmode=require',expected:{login:'gs_'+n+'_fixture',hostname:'ep-synthetic.us-east-2.aws.neon.tech',database:'fixture'},roleVerified:true,reviewEvidenceSha256:sha(n)});
const runtimeRoles=Object.fromEntries(['rate','payment','launch','reauth','media'].map(n=>[n,role(n)]));
const coreCapabilityReviews={support:sha('support'),mediaStorage:sha('mediaStorage'),pickupReauth:sha('pickupReauth'),customerReceipts:sha('customerReceipts'),externalFiscal:sha('externalFiscal-reviewed-issuer-and-private-retention')};
async function fixture(t,editPacket=()=>{},identity={deploymentId,deploymentProvider},staffEnrollment=false){
 const {deploymentId,deploymentProvider}=identity;
 const d=await mkdtemp(join(tmpdir(),'gs-live-inert-fixture-'));t.after(()=>rm(d,{recursive:true,force:true}));
 const repo=fileURLToPath(new URL('../../',import.meta.url));
 execFileSync('python3',['-c',`
from pathlib import Path
from hashlib import sha256
import sys
sys.path.insert(0,'scripts')
from package_gramsetu_city_commercial import package
from assemble_city_live_pickup_candidate import assemble_inert_live_pickup, fingerprint
tmp,source,origin,auth,data,deployment_id,deployment_provider,staff=Path(sys.argv[1]),*sys.argv[2:]
closed,candidate=tmp/'closed',tmp/'candidate'
package(Path.cwd(),closed,source)
cfg={'origin':origin,'authMode':'same_origin','authUrl':origin+'/api/gramsetu/auth','anonymousAuthUrl':auth,'dataApiUrl':data,'approvedArtifactHashes':[],'enrollmentArtifacts':{},'offerArtifacts':{},'supplyArtifacts':{}}
cp=sha256((closed/'commercial-packet.json').read_bytes()).hexdigest()
try:assemble_inert_live_pickup(closed,tmp/'wrong',cfg,{},expected_closed_sha256=cp,expected_public_sha256='0'*64,deployment_provider=deployment_provider,deployment_id=deployment_id)
except ValueError:pass
else:raise AssertionError('wrong public binding')
for provider,identifier in [('VERCEL','cfw_11111111-1111-4111-8111-111111111111'),('CLOUDFLARE_WORKERS','worker_fake'),('OTHER','dpl_fake')]:
 try:assemble_inert_live_pickup(closed,tmp/'wrong2',cfg,{},expected_closed_sha256=cp,expected_public_sha256=fingerprint(cfg),deployment_provider=provider,deployment_id=identifier)
 except ValueError:pass
 else:raise AssertionError('wrong deployment identity')
assemble_inert_live_pickup(closed,candidate,cfg,{},expected_closed_sha256=cp,expected_public_sha256=fingerprint(cfg),deployment_provider=deployment_provider,deployment_id=deployment_id,staff_enrollment_review=staff=='true')
`,d,source,origin,auth,data,deploymentId,deploymentProvider,String(staffEnrollment)],{cwd:repo});
 const raw=await readFile(d+'/candidate/commercial-packet.json','utf8'),manifest=JSON.parse(raw),readAsset=n=>readFile(d+'/candidate/gramsetu/marketplace/'+n);assert.equal(manifest.production_ready,false);assert.equal(manifest.payment_mode,'live');
 const cfg=JSON.parse((await readAsset('city-commercial-build.js')).toString().trim().replace(/^export const CITY_COMMERCIAL_BUILD = /,'').replace(/;$/,''));assert.equal(cfg.mode,'live');assert.equal(cfg.paymentEnabled,true);assert.ok(['paymentEnabled','pickupReauthEnabled','publicMediaEnabled','supportEnabled','customerReceiptsEnabled','externalFiscalEnabled'].every(k=>cfg[k]===true));assert.equal(cfg.enrollmentReviewEnabled,staffEnrollment);assert.ok(Object.entries(cfg).filter(([k])=>k.endsWith('Enabled')&&!['paymentEnabled','pickupReauthEnabled','publicMediaEnabled','supportEnabled','customerReceiptsEnabled','externalFiscalEnabled','enrollmentReviewEnabled'].includes(k)).every(([k,v])=>v===false));
 const checkedAt=Date.now()-10000;
 const packet={packet_version:2,candidate:{commit:source,deployment:deploymentId,deployment_provider:deploymentProvider,origin,mode:'CITY_COMMERCIAL_CANDIDATE',scope:[{pin:'456001',journey:'CITY_FRANCHISE',service:'PICKUP',category:'MP_ART_HANDLOOM',payment_method:'ONLINE',daily_limit:2}]},evidence:[],scope_evidence:[],approvals:[]};
 editPacket(packet);
 const fp=sha(canonicalCommercialJSON(packet.candidate)),layers=['DISPOSABLE_DATABASE','BROWSER_AUTOMATED','SECURITY_TEST','DISPOSABLE_DATABASE','MOCK_PROVIDER','PROTECTED_STAGING','HOSTED_SYNTHETIC','AUTOMATED_QA','VERIFIED_BUSINESS','VERIFIED_BUSINESS','VERIFIED_BUSINESS','VERIFIED_BUSINESS','VERIFIED_BUSINESS','PHYSICAL_DEVICE','PHYSICAL_FIELD','VERIFIED_OPERATIONS','VERIFIED_MERCHANT','PROVIDER_SANDBOX'];
 packet.evidence=checks.map((kind,i)=>({kind,layer:layers[i],result:'PASS',sha256:sha(kind),candidate_fingerprint:fp,reference:'synthetic/'+kind+'.txt',completed_at:new Date(checkedAt).toISOString()}));
 const coverage=packet.candidate.scope.map((row,i)=>({scope_fingerprint:sha(canonicalCommercialJSON(row)),layer:'HOSTED_SYNTHETIC',result:'PASS',sha256:sha('scope'+i),candidate_fingerprint:fp,reference:'synthetic/scope'+i+'.txt',completed_at:new Date(checkedAt).toISOString()}));
 packet.scope_evidence=coverage;
 const efp=sha(canonicalCommercialJSON({evidence:packet.evidence,scope_evidence:coverage}));
 packet.approvals=roles.map((role,i)=>({role,reviewer_id:reviewers[role],decision:'APPROVED',sha256:sha(role),candidate_fingerprint:fp,evidence_fingerprint:efp,reference:'synthetic/'+role+'.txt',approved_at:new Date(checkedAt+1000+i*1000).toISOString()}));
 const releasePacketBytes=Buffer.from(JSON.stringify(packet)),at=Date.now(),scope={manifestSha256:commercialManifestFingerprint(manifest),sourceSha:source,deploymentId,origin,mode:'live',provider:'RAZORPAY',merchantAccountId:'acc_SyntheticLIVE',keyId:'rzp_live_SyntheticOnly',dataApiUrl:data,authBaseUrl:auth,authIssuer:auth,authAudience:'synthetic',authCookieName:'__Secure-neon-auth.session_token',createdAtMs:at-1000,expiresAtMs:at+100000,evidence:{...Object.fromEntries(['protectedHostQa','restrictedRoleQa','providerSandboxQa','merchantAndBusinessReview','operatorReadiness'].map(x=>[x,sha(x)])),completeReleasePacket:sha(releasePacketBytes)}};
 const release={release_id:'11111111-1111-4111-8111-111111111111',current:true,source_sha:source,deployment_id:deploymentId,deployment_provider:deploymentProvider,hostname:new URL(origin).host,backend_binding_sha256:liveBackendBindingFingerprint(scope),evidence_sha256:scope.evidence.completeReleasePacket,approved_at:new Date(at-1000).toISOString(),valid_until:new Date(at+100000).toISOString(),mode:'live',service:'PICKUP',payment_method:'ONLINE',provider_account_id:scope.merchantAccountId,merchant_account_id:'99999999-1111-4111-8111-111111111111',database_name:'fixture',neon_project_id:'synthetic-project',neon_branch_id:'br-synthetic',technical_reviewer_id:reviewers.TECH,operations_approver_id:reviewers.OPERATIONS,technical_review_sha256:sha('TECH'),operations_review_sha256:sha('OPERATIONS'),max_orders:10,max_total_minor:100000,scope_evidence_sha256:liveScopeEvidenceFingerprint(packet.candidate.scope),scope_count:1,scope_rows:[{offer_scope_id:'22222222-2222-4222-8222-222222222222',seller_organisation_id:'33333333-2222-4222-8222-222222222222',merchant_scope_id:'44444444-2222-4222-8222-222222222222',pickup_approval_id:'55555555-2222-4222-8222-222222222222',pincode:'456001',category_class:'MP_ART_HANDLOOM',daily_limit:2,max_quantity:3,max_orders:5,max_order_amount_minor:10000,scope_evidence_sha256:packet.scope_evidence[0].sha256}]};
 release.receipt_templates=[{offer_scope_id:release.scope_rows[0].offer_scope_id,template_id:'66666666-2222-4222-8222-222222222222',issuer_org_id:release.scope_rows[0].seller_organisation_id,disclosure_id:'77777777-2222-4222-8222-222222222222',template_sha256:sha('template'),fiscal_policy_review_sha256:sha('fiscalpolicy'),reviewed_at:new Date(at-1000).toISOString(),expires_at:new Date(at+100000).toISOString(),verifier_id:'12345678-1111-4111-8111-111111111111',finance_id:'12345678-2222-4222-8222-222222222222',ops_id:reviewers.OPERATIONS}];
 const reviewedCapabilities=staffEnrollment?{...coreCapabilityReviews,enrollmentReview:sha('staffEnrollmentReview')}:coreCapabilityReviews;
 scope.evidence.coreCapabilityBindings=liveCoreCapabilitiesFingerprint(runtimeRoles,reviewedCapabilities,staffEnrollment);
 scope.evidence.exactLaunchRecord=liveReleaseRecordFingerprint(release);
 const keys=Object.fromEntries(roles.map(r=>[r,generateKeyPairSync('ed25519')])),approvals=roles.map((role,i)=>{const a={role,reviewerId:reviewers[role],approvedAtMs:at-300+i*90};return {...a,signature:sign(null,commercialApprovalMessage(scope,a),keys[role].privateKey).toString('base64url')};});
 const trustedReviewers=Object.fromEntries(approvals.map(a=>[a.role,{reviewerId:a.reviewerId,key:keys[a.role].publicKey}]));
 const guard={deploymentId,scope,approvals,trustedReviewers,verifyLiveStillApproved:null};
 const privateConfig={mode:'live',allowedOrigin:origin,authProxyEnabled:true,paymentEnabled:true,pickupReauthVerified:true,publicMediaVerified:true,customerReceiptsVerified:true,externalFiscalVerified:true,enrollmentReviewVerified:staffEnrollment,reauthEvidenceSecret:'synthetic-proof-evidence-secret-32-bytes',dataApiUrl:data,auth:{baseUrl:auth,issuer:auth,audience:'synthetic',cookieName:'__Secure-neon-auth.session_token'},payment:{mode:'live',allowLive:true,accountId:scope.merchantAccountId,keyId:scope.keyId}};
 const dbRecord={verified:true,current:true,releasePacketSha256:sha(releasePacketBytes),manifestSha256:scope.manifestSha256,origin,sourceSha:source,deploymentId,deploymentProvider,coreCapabilityBindings:scope.evidence.coreCapabilityBindings,exactLaunchRecord:scope.evidence.exactLaunchRecord,merchantAccountId:scope.merchantAccountId,provider:'RAZORPAY',service:'PICKUP',paymentMethod:'ONLINE',validUntilMs:at+200000};
 return {release,reviewedCapabilities,opts:{manifest,origin,sourceSha:source,privateConfig,guard,readAsset,releasePacketBytes,readCurrentLaunchRecord:async()=>dbRecord,clock:()=>at},dbRecord,raw};
}
test('signed synthetic live packet, low-risk exact scope and current independent record valid but remains inert',async t=>{
 const f=await fixture(t);assert.deepEqual(await preflightInertLivePickup(f.opts),{configurationVerified:true,activationEnabled:false,productionReady:false,blocker:'LIVE_PREFLIGHT_ONLY_REQUIRES_ENFORCED_SCOPE_GATE'});
 const vercel=await fixture(t,()=>{},{deploymentId:'dpl_SyntheticFixture',deploymentProvider:'VERCEL'});assert.equal((await preflightInertLivePickup(vercel.opts)).configurationVerified,true);
 const staff=await fixture(t,()=>{},{deploymentId,deploymentProvider},true);assert.equal((await preflightInertLivePickup(staff.opts)).configurationVerified,true);
 assert.equal((await preflightInertLivePickup({...staff.opts,privateConfig:{...staff.opts.privateConfig,enrollmentReviewVerified:false}})).configurationVerified,false);
 assert.equal((await preflightInertLivePickup({...f.opts,privateConfig:{...f.opts.privateConfig,enrollmentReviewVerified:true}})).configurationVerified,false);
 assert.equal((await preflightInertLivePickup({...f.opts,privateConfig:{...f.opts.privateConfig,externalFiscalVerified:false}})).configurationVerified,false);
 const generic=createCommercialDeploymentEntry({env:{GRAMSETU_MANIFEST_JSON:f.raw,GRAMSETU_MANIFEST_SHA256:sha(f.raw),GRAMSETU_PRIVATE_RUNTIME_JSON:JSON.stringify({origin,sourceSha:source,deploymentId,testModeAuthorized:true,privateConfig:f.opts.privateConfig,roles:{},reviewedBinding:null})},observedDeploymentId:deploymentId});
 assert.equal((await generic(new Request(origin+'/gramsetu/marketplace/'))).status,503);
});
test('revocation, wrong account, malformed scope, missing independent signed approval, or changed packet deny',async t=>{
 const f=await fixture(t);
 for(const bad of [{deploymentProvider:'VERCEL'},{current:false},{merchantAccountId:'acc_Other'},{service:'HOME_DELIVERY'},{paymentMethod:'COD'},{releasePacketSha256:'0'.repeat(64)}])assert.equal((await preflightInertLivePickup({...f.opts,readCurrentLaunchRecord:async()=>({...f.dbRecord,...bad})})).configurationVerified,false);
 assert.equal((await preflightInertLivePickup({...f.opts,releasePacketBytes:Buffer.from('{}')})).configurationVerified,false);
 assert.equal((await preflightInertLivePickup({...f.opts,guard:{...f.opts.guard,approvals:f.opts.guard.approvals.slice(0,2)}})).configurationVerified,false);
 for(const edit of [p=>{p.candidate.scope[0].service='HOME_DELIVERY'},p=>{p.candidate.scope[0].category='VILLAGE_COW_BASED'},p=>{p.candidate.deployment_provider='VERCEL'},p=>{p.packet_version=1},p=>{p.candidate.origin='https://wrong.invalid'}]){
   const b=await fixture(t,edit);assert.equal((await preflightInertLivePickup(b.opts)).configurationVerified,false);
 }
});

import {createReviewedLivePickupDeployment,liveBackendBindingFingerprint,liveScopeEvidenceFingerprint,liveCoreCapabilitiesFingerprint,liveReleaseRecordFingerprint} from './live-deployment-entry.mjs';
test('LIVE software fixture requires exact dedicated current 0193 readback each operation; no real call, lost gate denies',async t=>{
 const f=await fixture(t),opts=f.opts,scope=opts.guard.scope,releaseId='11111111-1111-4111-8111-111111111111';
 const cfg={origin,sourceSha:source,deploymentId,testModeAuthorized:false,liveModeAuthorized:true,privateConfig:{...opts.privateConfig,rateLimitHashSecret:'synthetic-rate-key-at-least-32-bytes',payment:{...opts.privateConfig.payment,keySecret:'synthetic-only-private-key',webhookSecret:'synthetic-only-webhook-key'}},roles:runtimeRoles,coreCapabilityReviews,reviewedBinding:{scope,releaseId,releasePacketJson:opts.releasePacketBytes.toString(),approvals:opts.guard.approvals,trustedReviewers:Object.fromEntries(Object.entries(opts.guard.trustedReviewers).map(([role,v])=>[role,{reviewerId:v.reviewerId,key:v.key.export({format:'pem',type:'spki'})}]))}};
 const ASSETS={fetch:async req=>new Response(await opts.readAsset(new URL(req.url).pathname.replace('/gramsetu/marketplace/','')))};
 let reads=0,otherCalls=0,current=true,record=f.release;
 const image=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.alloc(24)]),assetId='88888888-1111-4111-8111-111111111111',imageHash=sha(image);
 const media={assetId,sha256:imageHash,mimeType:'image/png',byteCount:image.length,width:800,height:600,logicalKey:'commercial-public/'+assetId+'/'+imageHash+'.png'};
 const APPROVED_MEDIA_OBJECTS={get:async k=>{assert.equal(k,media.logicalKey);return {size:image.length,body:new Response(image).body};}};
 const driver=dsn=>({query:async(sql,args)=>{
  if(dsn.includes('gs_rate_fixture'))return {rows:[{value:true}]};
  if(dsn.includes('gs_media_fixture')){assert.match(sql,/gramsetu_public_media_runtime.authorize_asset/);return {rows:[{value:media}]};}
  if(!dsn.includes('gs_launch_fixture')){otherCalls++;throw Error('no synthetic money or auth call');}
  reads++;assert.equal(sql,'SELECT gramsetu_live_launch_runtime.read_release($1::uuid) AS value');assert.deepEqual(args,[releaseId]);return {rows:[{value:{...record,current}}]};}});
 const make=(config=cfg)=>createReviewedLivePickupDeployment({env:{ASSETS,APPROVED_MEDIA_OBJECTS,GRAMSETU_MANIFEST_JSON:f.raw,GRAMSETU_MANIFEST_SHA256:sha(f.raw),GRAMSETU_PRIVATE_RUNTIME_JSON:JSON.stringify(config)},observedDeploymentId:deploymentId,neon:driver,authFetch:async()=>{throw Error('no provider call')},providerFetch:async()=>{throw Error('no provider call')}});
 const h=make();let r=await h(new Request(origin+'/gramsetu/marketplace/'));assert.equal(r.status,200);assert.match(r.headers.get('content-security-policy'),/checkout\.razorpay\.com/);assert.ok(reads>=2);
 const original=record;
 r=await h(new Request(origin+'/api/gramsetu/media/'+assetId));assert.equal(r.status,200);assert.deepEqual(Buffer.from(await r.arrayBuffer()),image);
 r=await h(new Request(origin+'/api/gramsetu/auth/pickup-reauth',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'}));assert.equal(r.status,401);
 const firstReads=reads;r=await h(new Request(origin+'/gramsetu/marketplace/'));assert.equal(r.status,200);assert.equal(reads,firstReads+1);
 current=false;r=await h(new Request(origin+'/gramsetu/marketplace/'));assert.equal(r.status,503);
 current=true;record={...record,backend_binding_sha256:'0'.repeat(64)};assert.equal((await h(new Request(origin+'/gramsetu/marketplace/'))).status,503);
 record={...record,backend_binding_sha256:liveBackendBindingFingerprint(scope),scope_rows:[{...record.scope_rows[0],daily_limit:3}]};assert.equal((await h(new Request(origin+'/gramsetu/marketplace/'))).status,503);
 for(const patch of [{deployment_provider:'VERCEL'},{scope_rows:[{...original.scope_rows[0],scope_evidence_sha256:'0'.repeat(64)}]},{scope_rows:[{...original.scope_rows[0],category_class:'VILLAGE_COW_BASED'}]}]){
  record={...original,...patch};assert.equal((await h(new Request(origin+'/gramsetu/marketplace/'))).status,503);
 }
 record={...original,scope_count:2,scope_rows:[original.scope_rows[0],{...original.scope_rows[0],offer_scope_id:'33333333-3333-4333-8333-333333333333'}]};assert.equal((await h(new Request(origin+'/gramsetu/marketplace/'))).status,503);
 for(const patch of [{neon_branch_id:'br-other'},{max_total_minor:original.max_total_minor+100},{receipt_templates:[]},{receipt_templates:[{...original.receipt_templates[0],template_sha256:sha('other')}]},{technical_reviewer_id:reviewers.OPERATIONS},{scope_rows:[{...original.scope_rows[0],seller_organisation_id:original.scope_rows[0].pickup_approval_id}]}]){record={...original,...patch};assert.equal((await h(new Request(origin+'/gramsetu/marketplace/'))).status,503);}
 record=original;assert.equal((await make({...cfg,privateConfig:{...cfg.privateConfig,externalFiscalVerified:false}})(new Request(origin+'/gramsetu/marketplace/'))).status,503);assert.equal((await make({...cfg,coreCapabilityReviews:{...coreCapabilityReviews,externalFiscal:sha('tampered-fiscal-issuer')}})(new Request(origin+'/gramsetu/marketplace/'))).status,503);assert.equal((await make({...cfg,privateConfig:{...cfg.privateConfig,enrollmentReviewVerified:true}})(new Request(origin+'/gramsetu/marketplace/'))).status,503);assert.equal((await make({...cfg,privateConfig:{...cfg.privateConfig,customerReceiptsVerified:false}})(new Request(origin+'/gramsetu/marketplace/'))).status,503);assert.equal((await make({...cfg,coreCapabilityReviews:{...coreCapabilityReviews,support:sha('changed')}})(new Request(origin+'/gramsetu/marketplace/'))).status,503);
 assert.equal((await make({...cfg,roles:{...cfg.roles,launch:cfg.roles.rate}})(new Request(origin+'/gramsetu/marketplace/'))).status,503);
 assert.equal(otherCalls,0);
});
