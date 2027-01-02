import test from 'node:test';import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createCommercialDeploymentEntry,createCommercialObjectPort} from './deployment-entry.mjs';
import {commercialApprovalMessage,commercialManifestFingerprint} from './reviewed-host-binding.mjs';
const origin='https://candidate.invalid',source='f'.repeat(40),deploymentId='worker_SyntheticFixture',sha=b=>createHash('sha256').update(b).digest('hex');
const auth='https://ep-qa.neonauth.us-east-2.aws.neon.tech/candidate/auth',data='https://ep-qa.apirest.us-east-2.aws.neon.tech/candidate/rest/v1';
const req=(path,init)=>new Request(origin+path,init),path='/gramsetu/marketplace/';
async function fixture(t,mode){
 const d=await mkdtemp(join(tmpdir(),'gs-entry-test-'));t.after(()=>rm(d,{recursive:true,force:true}));
 const repo=fileURLToPath(new URL('../../',import.meta.url));
 execFileSync('python3',['-c',`
from pathlib import Path
from hashlib import sha256
import sys
sys.path.insert(0,'scripts')
from package_gramsetu_city_commercial import package
from bind_gramsetu_protected_commercial import bind
from bind_gramsetu_reviewed_payment_candidate import bind_reviewed_payment_test
tmp,source,origin,auth,data=Path(sys.argv[1]),*sys.argv[2:]
closed,test,candidate=tmp/'closed',tmp/'protected',tmp/'candidate'
package(Path.cwd(),closed,source)
cfg={'origin':origin,'authMode':'same_origin','authUrl':origin+'/api/gramsetu/auth','anonymousAuthUrl':auth,'dataApiUrl':data,'approvedArtifactHashes':[],'enrollmentArtifacts':{},'offerArtifacts':{},'supplyArtifacts':{}}
bind(closed,test,cfg,{},expected_manifest_sha=sha256((closed/'commercial-packet.json').read_bytes()).hexdigest(),approved_test=True)
bind_reviewed_payment_test(test,candidate,expected_parent_sha256=sha256((test/'commercial-packet.json').read_bytes()).hexdigest())
`,d,source,origin,auth,data],{cwd:repo});
 const folder=join(d,mode),raw=await readFile(folder+'/commercial-packet.json','utf8'),manifest=JSON.parse(raw);
 const calls=[];
 const ASSETS={fetch:async r=>{calls.push(r.url);const u=new URL(r.url);assert.equal(u.origin,origin);assert.equal(u.search,'');assert.equal(r.headers.get('authorization'),null);const name=u.pathname.slice(path.length);return new Response(await readFile(folder+path+name));}};
 const cfg={origin,sourceSha:source,deploymentId,testModeAuthorized:mode!=='closed',privateConfig:{},roles:{},reviewedBinding:null};
 if(mode!=='closed'){Object.assign(cfg.privateConfig,{mode:'test',allowedOrigin:origin,protectedTestAuthorized:true,authProxyEnabled:true,paymentEnabled:false,auth:{baseUrl:auth,issuer:auth,audience:'synthetic',cookieName:'__Secure-neon-auth.session_token'},dataApiUrl:data,rateLimitHashSecret:'synthetic-only-test-rate-limit-key'});
  const role=n=>({connectionString:'postgresql://gs_'+n+'_fixture:synthetic-only@ep-qa.us-east-2.aws.neon.tech/candidate?sslmode=require',expected:{login:'gs_'+n+'_fixture',hostname:'ep-qa.us-east-2.aws.neon.tech',database:'candidate'},roleVerified:true,reviewEvidenceSha256:sha(n)});
  cfg.roles.rate=role('rate');
  if(mode==='candidate'){cfg.roles.payment=role('payment');Object.assign(cfg.privateConfig,{paymentEnabled:true,payment:{mode:'test',allowTest:true,accountId:'acc_Synthetic',keyId:'rzp_test_Synthetic',keySecret:'dummy-secret-synthetic',webhookSecret:'dummy-webhook-synthetic'}});
   const at=Date.now(),kp=generateKeyPairSync('ed25519'),scope={manifestSha256:commercialManifestFingerprint(manifest),sourceSha:source,deploymentId,origin,mode:'test',provider:'RAZORPAY',merchantAccountId:'acc_Synthetic',keyId:'rzp_test_Synthetic',dataApiUrl:data,authBaseUrl:auth,authIssuer:auth,authAudience:'synthetic',authCookieName:'__Secure-neon-auth.session_token',createdAtMs:at-1000,expiresAtMs:at+60000,evidence:Object.fromEntries(['protectedHostQa','restrictedRoleQa','sandboxMerchantReview'].map(x=>[x,sha(x)]))};
   const a={role:'TEST_TECH',reviewerId:'synthetic-tech',approvedAtMs:at};
   cfg.reviewedBinding={scope,approvals:[{...a,signature:sign(null,commercialApprovalMessage(scope,a),kp.privateKey).toString('base64url')}],trustedReviewers:{TEST_TECH:{reviewerId:a.reviewerId,key:kp.publicKey.export({format:'pem',type:'spki'})}}};
  }
 }
 const make=(edits={})=>({env:{GRAMSETU_MANIFEST_JSON:raw,GRAMSETU_MANIFEST_SHA256:sha(raw),GRAMSETU_PRIVATE_RUNTIME_JSON:JSON.stringify(edits.cfg??cfg),ASSETS,...edits.env},observedDeploymentId:edits.deployment??deploymentId,neon:()=>({query:async()=>({rows:[{value:true}]})}),authFetch:async()=>{throw Error('no outbound auth')},providerFetch:async()=>{throw Error('no outbound provider')}});
 return {cfg,manifest,make,calls,ASSETS};
}
test('closed exact static bytes and default disabled APIs; no request host/header reinterpretation',async t=>{
 const f=await fixture(t,'closed');const h=createCommercialDeploymentEntry(f.make());
 const r=await h(req(path,{headers:{'X-Forwarded-Host':'other.invalid'}}));assert.equal(r.status,200);assert.match(await r.text(),/city-commercial-entry/);assert.equal(r.headers.get('cache-control'),'no-store');
 assert.deepEqual(f.calls,[origin+path+'index.html']);
 assert.equal((await h(new Request('https://other.invalid'+path,{headers:{Host:'candidate.invalid'}}))).status,403);
 assert.equal((await h(req('/api/gramsetu/auth/session',{method:'POST'}))).status,503);
 assert.equal((await createCommercialDeploymentEntry(f.make({deployment:'worker_other_fixture'}))(req(path))).status,503);
 assert.equal((await createCommercialDeploymentEntry(f.make({env:{GRAMSETU_MANIFEST_SHA256:'0'.repeat(64)}}))(req(path))).status,503);
 assert.equal((await createCommercialDeploymentEntry(f.make({env:{ASSETS:{fetch:async()=>new Response('tampered')}}}))(req(path))).status,503);
});
test('protected and reviewed test-only activation; independent role shape/branch and manifest/config controls',async t=>{
 const f=await fixture(t,'protected');let h=createCommercialDeploymentEntry(f.make());assert.equal((await h(req(path))).status,200);assert.equal((await h(req('/api/gramsetu/payment/session',{method:'POST'}))).status,503);
 const denied={...f.cfg,testModeAuthorized:false};assert.equal((await createCommercialDeploymentEntry(f.make({cfg:denied}))(req(path))).status,503);
 const x=await fixture(t,'candidate');h=createCommercialDeploymentEntry(x.make());const r=await h(req(path));assert.equal(r.status,200);assert.match(r.headers.get('content-security-policy'),/checkout\.razorpay\.com/);
 assert.equal((await h(req('/api/gramsetu/payment/session',{method:'POST'}))).status,403);
 const dup={...x.cfg,roles:{...x.cfg.roles,payment:x.cfg.roles.rate}};
 assert.equal((await createCommercialDeploymentEntry(x.make({cfg:dup}))(req(path))).status,503);
 const live={...x.cfg,privateConfig:{...x.cfg.privateConfig,mode:'live'}};
 assert.equal((await createCommercialDeploymentEntry(x.make({cfg:live}))(req(path))).status,503);
});
test('bounded object namespace and conditional atomic replay, no overwrite on conflict or untrusted keys',async()=>{
 const key='private-evidence-intake/11111111-1111-4111-8111-111111111111',items=new Map();
 const bucket={put:async(k,v,opt)=>{assert.equal(opt.onlyIf.get('If-None-Match'),'*');if(items.has(k))return null;items.set(k,Buffer.from(v));return {size:v.byteLength};},get:async k=>{const b=items.get(k);return b?{body:new Response(b).body,size:b.byteLength}:null;}};
 const p=createCommercialObjectPort(bucket,'intake'),b=Buffer.from('QA bytes'),meta={mimeType:'text/plain',sha256:sha(b),byteCount:b.length,private:true};
 assert.deepEqual(await p.putIfAbsent(key,b,meta),{status:'STORED'});
 assert.deepEqual(await p.putIfAbsent(key,b,meta),{status:'EXISTS'});
 const changed=Buffer.from('new value');assert.deepEqual(await p.putIfAbsent(key,changed,{...meta,sha256:sha(changed),byteCount:changed.length}),{status:'EXISTS'});
 assert.deepEqual(await p.getBytes(key,b.length),b);
 await assert.rejects(p.getBytes(key,b.length-1));await assert.rejects(p.getBytes('../secret',10));await assert.rejects(p.putIfAbsent(key,b,{...meta,sha256:'0'.repeat(64)}));
 const review=createCommercialObjectPort(bucket,'evidence');await assert.rejects(review.getBytes(key,10));assert.equal(review.putIfAbsent,undefined);
 const dishonest=createCommercialObjectPort({get:async()=>({size:1,body:new Response('overflow').body}),put:bucket.put},'intake');await assert.rejects(dishonest.getBytes(key,3));
});
