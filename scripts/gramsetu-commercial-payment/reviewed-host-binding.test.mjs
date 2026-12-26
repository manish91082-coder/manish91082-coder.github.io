import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac,generateKeyPairSync,sign} from 'node:crypto';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createCommercialHostHandler} from './host-adapter.mjs';
import {commercialApprovalMessage,commercialManifestFingerprint,REVIEWED_CANDIDATE} from './reviewed-host-binding.mjs';
const ORIGIN='https://payment-candidate.invalid',SOURCE='3a8af026d3cfef1891d357676c61b7845ca7bd7f';
const AUTH='https://ep-qa.neonauth.us-east-2.aws.neon.tech/candidate/auth', DATA='https://ep-qa.apirest.us-east-2.aws.neon.tech/candidate/rest/v1';
const AUD='gramsetu-synthetic-test',COOKIE='__Secure-neon-auth.session_token', MERCHANT='acc_TestOnly';
const at=1766000000000,DEPLOYMENT='dpl_SYNTHETICONLY', sha=x=>createHash('sha256').update(x).digest('hex');
const req=(path,options,origin=ORIGIN)=>new Request(origin+path,options);
const response=value=>({rows:[{value}]});
const scopeEvidence=keys=>Object.fromEntries(keys.map(k=>[k,sha(k)]));
const mpath='/gramsetu/marketplace/';
let packetPath, fixtureRoot;
async function buildPacket(){
 if(packetPath)return;
 fixtureRoot=await mkdtemp(join(tmpdir(),'gramsetu-reviewed-host-'));
 packetPath=join(fixtureRoot,'candidate');
 process.on('exit',()=>{try{execFileSync('python3',['-c','from pathlib import Path; import shutil,sys; shutil.rmtree(Path(sys.argv[1]))',fixtureRoot],{stdio:'ignore'});}catch{}});
 const repo=fileURLToPath(new URL('../../',import.meta.url));
 execFileSync('python3',['-c',`
from pathlib import Path
from hashlib import sha256
import json,sys
sys.path.insert(0,'scripts')
from package_gramsetu_city_commercial import package
from bind_gramsetu_protected_commercial import bind
from bind_gramsetu_reviewed_payment_candidate import bind_reviewed_payment_test
repo,tmp,source,origin,auth,data=Path.cwd(),Path(sys.argv[1]),*sys.argv[2:]
closed,test,candidate=tmp/'closed',tmp/'protected',tmp/'candidate'
package(repo,closed,source)
cfg={'origin':origin,'authMode':'same_origin','authUrl':origin+'/api/gramsetu/auth','anonymousAuthUrl':auth,'dataApiUrl':data,'approvedArtifactHashes':[],'enrollmentArtifacts':{},'offerArtifacts':{},'supplyArtifacts':{}}
bind(closed,test,cfg,{},expected_manifest_sha=sha256((closed/'commercial-packet.json').read_bytes()).hexdigest(),approved_test=True)
parent=sha256((test/'commercial-packet.json').read_bytes()).hexdigest()
for source_dir,dest,expected in [(test,tmp/'wrong_hash','0'*64),(closed,tmp/'wrong_mode',sha256((closed/'commercial-packet.json').read_bytes()).hexdigest())]:
 try:bind_reviewed_payment_test(source_dir,dest,expected_parent_sha256=expected)
 except ValueError:pass
 else:raise AssertionError('invalid parent accepted')
 assert not dest.exists()
m=bind_reviewed_payment_test(test,candidate,expected_parent_sha256=parent)
assert m['production_ready'] is False and m['mode']=='REVIEWED_PAYMENT_CANDIDATE' and m['payment_mode']=='test'
path=Path('gramsetu/marketplace/city-commercial-build.js')
def read_build(out):
 return json.loads((out/path).read_text().removeprefix('export const CITY_COMMERCIAL_BUILD = ').strip().removesuffix(';'))
orig,reviewed=read_build(test),read_build(candidate)
assert orig['paymentEnabled'] is False and reviewed['paymentEnabled'] is True
assert {k:v for k,v in orig.items() if k!='paymentEnabled'}=={k:v for k,v in reviewed.items() if k!='paymentEnabled'}
`,fixtureRoot,SOURCE,ORIGIN,AUTH,DATA],{cwd:repo});
}
async function fixture(mode='test'){
 await buildPacket();
 const manifest=JSON.parse(await readFile(packetPath+'/commercial-packet.json','utf8'));
 const assets=async n=>readFile(packetPath+'/gramsetu/marketplace/'+n);
 const reviewedAssets=mode==='test'?assets:async n=>n!=='city-commercial-build.js'?assets(n):Buffer.from((await assets(n)).toString().replace('"mode":"test"','"mode":"live"'));
 if(mode!=='test'){manifest.payment_mode=mode;manifest.files['city-commercial-build.js']=sha(await reviewedAssets('city-commercial-build.js'));}
 const privateConfig={authProxyEnabled:true,paymentEnabled:true,allowedOrigin:ORIGIN,dataApiUrl:DATA,mode,
   auth:{baseUrl:AUTH,issuer:AUTH,audience:AUD,cookieName:COOKIE},rateLimitHashSecret:'synthetic-rate-key-with-no-live-authority',
   payment:{keyId:'rzp_'+mode+'_SyntheticOnly',accountId:MERCHANT,webhookSecret:'synthetic-webhook-key-only',keySecret:'synthetic-merchant-key-only',mode,[mode==='test'?'allowTest':'allowLive']:true}};
 const scope={manifestSha256:commercialManifestFingerprint(manifest),sourceSha:SOURCE,deploymentId:DEPLOYMENT,origin:ORIGIN,mode,provider:'RAZORPAY',merchantAccountId:MERCHANT,keyId:privateConfig.payment.keyId,dataApiUrl:DATA,authBaseUrl:AUTH,authIssuer:AUTH,authAudience:AUD,authCookieName:COOKIE,createdAtMs:at-10000,expiresAtMs:at+10000,
 evidence:scopeEvidence(mode==='test'?['protectedHostQa','restrictedRoleQa','sandboxMerchantReview']:['protectedHostQa','restrictedRoleQa','providerSandboxQa','completeReleasePacket','merchantAndBusinessReview','operatorReadiness','coreCapabilityBindings','exactLaunchRecord'])};
 const roles=mode==='test'?['TEST_TECH']:['TECH','OPERATIONS','OWNER'];
 const keys=Object.fromEntries(roles.map(role=>[role,generateKeyPairSync('ed25519')]));
 const approvals=roles.map((role,i)=>{const a={role,reviewerId:'synthetic-'+role,approvedAtMs:at-9000+i*1000};return {...a,signature:sign(null,commercialApprovalMessage(scope,a),keys[role].privateKey).toString('base64url')};});
 const trustedReviewers=Object.fromEntries(approvals.map(a=>[a.role,{reviewerId:a.reviewerId,key:keys[a.role].publicKey}]));
 let now=at, allowed=true;
 const reviewedGuard={deploymentId:DEPLOYMENT,scope,approvals,trustedReviewers,verifyLiveStillApproved:null};
 const calls=[],providerCalls=[];
 const paymentRunCommitted=async(sql,args)=>{
  calls.push({sql,args});
  if(sql.includes('.authorize('))return response({allowed,provider:'RAZORPAY',mode,accountId:MERCHANT,durable:true,canonicalLedger:true,merchantVerified:true,salesEnabled:true,liveVerificationApproved:false,liveLaunchApproved:false});
  if(sql.includes('.record_evidence('))return response({result:'COMMITTED'});
  throw Error('unexpected synthetic payment wrapper');
 };
 const opts={manifest,origin:ORIGIN,sourceSha:SOURCE,readAsset:reviewedAssets,privateConfig,reviewedGuard,paymentRunCommitted,rateRunCommitted:async()=>response(true),
  authFetch:async()=>{throw Error('no auth outbound')},providerFetch:async(...args)=>{providerCalls.push(args);throw Error('no provider outbound')},clock:()=>now};
 return {opts,manifest,scope,keys,approvals,calls,providerCalls,advance:()=>{now=at+10000}, deny:()=>{allowed=false}};
}
async function webhook(h,f){
 const body=`{ "entity":"event", "account_id": "${MERCHANT}",       "event":"settlement.processed" }\n`;
 const s=createHmac('sha256',f.opts.privateConfig.payment.webhookSecret).update(body).digest('hex');
 const r=await h(req('/api/gramsetu/payment/webhook',{method:'POST',headers:{'Content-Type':'application/json','x-razorpay-signature':s,'x-razorpay-event-id':'evt_SyntheticFixture'},body}));
 return {r,body};
}
test('isolated bound TEST host: active provider headers only for exact signed package and synthetic webhook normal route',async()=>{
 const f=await fixture(),h=createCommercialHostHandler(f.opts);
 const site=await h(req(mpath));
 assert.equal(site.status,200);assert.equal(site.headers.get('cache-control'),'no-store');
 const csp=site.headers.get('content-security-policy');
 assert.match(csp,/script-src 'self' https:\/\/checkout\.razorpay\.com\/v1\/checkout\.js;/);
 const deniedRecovery=await h(req('/api/gramsetu/recovery/pickup/by-request',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}));assert.ok([403,404,405,503].includes(deniedRecovery.status));assert.equal(f.providerCalls.length,0);
 assert.match(csp,/frame-src https:\/\/api\.razorpay\.com;/);
 assert.ok(!csp.includes('*')&&!csp.includes('unsafe-inline'));
 assert.ok(!csp.includes('razorpay.com; connect-src')); // no broad relaxation.
 const {r,body}=await webhook(h,f);
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{received:true});
 assert.match(r.headers.get('cache-control'),/no-store/);
 assert.equal(f.calls.length,2);
 assert.match(f.calls[0].sql,/authorize/);
 assert.ok(f.calls[1].args.includes(sha(body))); // Gateway parsed original raw bytes, not reserialization.
 assert.deepEqual(f.providerCalls,[]);
 f.deny();
 assert.equal((await webhook(h,f)).r.status,503);
 assert.equal(f.calls.length,3); // no additional evidence on missing independent SQL gate
 const wrongAuth=await h(req('/api/gramsetu/auth/signin',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://wrong.invalid'},body:'{}'}));
 assert.equal(wrongAuth.status,403);
});
test('closed/protected defaults cannot attain payment path or provider CSP even with a reviewed label elsewhere',async()=>{
 const f=await fixture();
 const path=join(fixtureRoot,'protected');
 const manifest=JSON.parse(await readFile(path+'/commercial-packet.json','utf8'));
 const opts={...f.opts,manifest,readAsset:n=>readFile(path+'/gramsetu/marketplace/'+n),
   privateConfig:{...f.opts.privateConfig,protectedTestAuthorized:true,paymentEnabled:false}};
 const h=createCommercialHostHandler(opts);
 const r=await h(req(mpath));assert.equal(r.status,200);assert.ok(!r.headers.get('content-security-policy').includes('razorpay.com'));
 assert.equal((await webhook(h,f)).r.status,503);
 assert.deepEqual(f.calls,[]);
 assert.throws(()=>createCommercialHostHandler({...opts,privateConfig:{...opts.privateConfig,paymentEnabled:true}}),/test_not_authorized/);
});
test('tamper, mismatched deployment/mode/site, wrong signatures, bad asset, and expiry fail closed',async()=>{
 const f=await fixture(),o=f.opts,g=o.reviewedGuard;
 for(const altered of [
  {...o,reviewedGuard:undefined},
  {...o,reviewedGuard:{...g,deploymentId:'dpl_UNREVIEWED'}},
  {...o,manifest:{...o.manifest,parent_manifest_sha256:sha('wrong')}},
  {...o,privateConfig:{...o.privateConfig,dataApiUrl:DATA.replace('ep-qa','ep-other')}},
  {...o,privateConfig:{...o.privateConfig,payment:{...o.privateConfig.payment,allowLive:true}}},
  {...o,reviewedGuard:{...g,approvals:[{...g.approvals[0],signature:'A'.repeat(86)}]}},
  {...o,reviewedGuard:{...g,scope:{...g.scope,merchantAccountId:'acc_Other'}}},
 ])assert.throws(()=>createCommercialHostHandler(altered),/binding_invalid/);
 const wrong=createCommercialHostHandler({...o,readAsset:n=>n==='city-commercial-build.js'?Buffer.from('wrong'):o.readAsset(n)});
 assert.equal((await wrong(req(mpath))).status,503);
 assert.equal((await webhook(wrong,f)).r.status,503);
 const h=createCommercialHostHandler(o);
 assert.equal((await h(req(mpath))).status,200);
 assert.equal((await h(req(mpath,undefined,'https://unreviewed.invalid'))).status,403);
 f.advance();
 assert.equal((await h(req(mpath))).status,503);
 assert.deepEqual(f.calls,[]);
});
test('expired candidate stops without affecting its retained protected package',async()=>{
 const f=await fixture();
 const candidate=createCommercialHostHandler(f.opts);
 const retainedPath=join(fixtureRoot,'protected');
 const retainedManifest=JSON.parse(await readFile(join(retainedPath,'commercial-packet.json'),'utf8'));
 // The retained static package has no provider configuration. Receiving the
 // candidate's clock advance cannot authorize it for payment.
 const {payment, ...nonPaymentConfig}=f.opts.privateConfig;
 const retained=createCommercialHostHandler({
  ...f.opts,
  manifest:retainedManifest,
  reviewedGuard:undefined,
  readAsset:name=>readFile(join(retainedPath,'gramsetu/marketplace',name)),
  privateConfig:{...nonPaymentConfig,protectedTestAuthorized:true,paymentEnabled:false},
 });
 const retainedBefore=await retained(req(mpath));
 assert.equal(retainedBefore.status,200);
 const body=await retainedBefore.text();
 const csp=retainedBefore.headers.get('content-security-policy');
 assert.doesNotMatch(csp,/razorpay/);
 assert.equal((await candidate(req(mpath))).status,200);

 f.advance();
 const blocked=await candidate(req(mpath));
 assert.equal(blocked.status,503);
 assert.equal(blocked.headers.get('cache-control'),'private, no-store');
 assert.equal((await webhook(candidate,f)).r.status,503);

 const restored=await retained(req(mpath));
 assert.equal(restored.status,200);
 assert.equal(restored.headers.get('content-security-policy'),csp);
 assert.equal(await restored.text(),body);
 assert.equal((await webhook(retained,f)).r.status,503);
 assert.deepEqual(f.calls,[]);
 assert.deepEqual(f.providerCalls,[]);
});
test('live is blocked absent an independent, current, exactly signed launch record and still blocked by canonical SQL',async()=>{
 const f=await fixture('live'),o=f.opts,g=o.reviewedGuard;
 assert.throws(()=>createCommercialHostHandler(o),/binding_invalid/);
 const closed={...o,reviewedGuard:{...g,verifyLiveStillApproved:async()=>false}};
 assert.equal((await createCommercialHostHandler(closed)(req(mpath))).status,503);
 assert.deepEqual(f.calls,[]);
 const a2={...g.approvals[2],approvedAtMs:g.approvals[0].approvedAtMs-1};
 a2.signature=sign(null,commercialApprovalMessage(f.scope,a2),f.keys.OWNER.privateKey).toString('base64url');
 assert.throws(()=>createCommercialHostHandler({...closed,reviewedGuard:{...closed.reviewedGuard,approvals:[...g.approvals.slice(0,2),a2]}}),/binding_invalid/);
 assert.throws(()=>createCommercialHostHandler({...closed,reviewedGuard:{...closed.reviewedGuard,trustedReviewers:{...g.trustedReviewers,OWNER:{reviewerId:g.approvals[2].reviewerId,key:f.keys.TECH.publicKey}}}}),/binding_invalid/);
 // Synthetic signers, private record and signed raw webhook are fixtures only.
 // Canonical SQL here refuses actual live entitlement; never call a provider.
 const sqlClosed=createCommercialHostHandler({...closed,reviewedGuard:{...closed.reviewedGuard,verifyLiveStillApproved:async x=>x===undefined?false:x.manifestSha256===commercialManifestFingerprint(f.manifest)}});
 assert.equal((await webhook(sqlClosed,f)).r.status,503);
 assert.deepEqual(f.providerCalls,[]);assert.equal(f.calls.length,1);
});

test('same-origin active synthetic session through approved host: one test POST, re-read, verified callback and foreign/revoked denial',async()=>{
 const f=await fixture(),o=f.opts, tokenKey=generateKeyPairSync('ed25519');
 const uid='11111111-1111-4111-8111-111111111111',orderId='33333333-3333-4333-8333-333333333333',
  paymentId='44444444-4444-4444-8444-444444444444',claimId='55555555-5555-4555-8555-555555555555';
 const providerOrderId='order_Synthetic',providerPaymentId='pay_Synthetic',sessionCookie='synthetic_cookie_opaque',json=(data,headers={})=>new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json',...headers}});
 const basePart=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
 const input=basePart({alg:'EdDSA',kid:'test-k',typ:'JWT'})+'.'+basePart({iss:AUTH,aud:AUD,sub:uid,role:'authenticated',iat:Math.floor(at/1000)-10,exp:Math.floor(at/1000)+890});
 const jwt=input+'.'+sign(null,Buffer.from(input),tokenKey.privateKey).toString('base64url');
 let revoked=false,active=null,captured=false,posts=0,getCalls=0;
 const authFetch=async(url,r)=>{
  assert.equal(r.redirect,'error');
  if(url===AUTH+'/.well-known/jwks.json')return json({keys:[{...tokenKey.publicKey.export({format:'jwk'}),kid:'test-k',alg:'EdDSA',use:'sig'}]});
  assert.equal(url,AUTH+'/get-session?disableCookieCache=true');assert.equal(r.headers.Cookie,COOKIE+'='+sessionCookie);
  return revoked?json(null):json({user:{id:uid,emailVerified:true},session:{id:'session_synthetic',userId:uid,expiresAt:new Date(at+600000).toISOString()}},{'set-auth-jwt':jwt});
 };
 const paymentRunCommitted=async(sql,args)=>{
  if(sql.includes('.authorize('))return response({allowed:true,provider:'RAZORPAY',mode:'test',accountId:MERCHANT,durable:true,canonicalLedger:true,merchantVerified:true,salesEnabled:true});
  if(sql.includes('.claim_intent(')){assert.equal(args[0],uid);assert.equal(args[1],orderId);if(active)return response(active);active={buyerUserId:uid,orderId,paymentId,claimId,currency:'INR',amountMinor:1200,state:'CLAIMED',provider:'RAZORPAY',mode:'test',accountId:MERCHANT};return response(active);}
  if(sql.includes('.complete_intent(')){assert.equal(args[0],paymentId);assert.equal(args[1],claimId);active={...active,providerOrderId:args[4],providerOrderStatus:args[5],state:'OPEN'};return response(active);}
  if(sql.includes('.buyer_status('))return response({orderId,buyerUserId:uid,amountMinor:1200,currency:'INR',status:captured?'CAPTURED':'PENDING',privateNote:'NOT_SENT'});
  if(sql.includes('.find_buyer_intent(')){assert.equal(args[0],uid);return response(active);}
  if(sql.includes('.record_evidence(')){assert.equal(JSON.parse(args[7]).captureCandidate,true);assert.equal(args[5],paymentId);captured=true;return response({result:'COMMITTED'});}
  throw Error('unexpected synthetic payment wrapper');
 };
 const providerFetch=async(url,options)=>{
  assert.equal(options.redirect,'error');
  if(options.method==='POST'){
   assert.equal(url,'https://api.razorpay.com/v1/orders');posts++;
   const data=JSON.parse(options.body);assert.equal(data.amount,1200);
   return json({entity:'order',id:providerOrderId,status:'created',amount:data.amount,amount_due:data.amount,amount_paid:0,currency:'INR',receipt:data.receipt,partial_payment:false});
  }
  assert.equal(url,'https://api.razorpay.com/v1/payments/'+providerPaymentId);getCalls++;
  return json({entity:'payment',id:providerPaymentId,order_id:providerOrderId,amount:1200,currency:'INR',status:'captured',captured:true,amount_refunded:0});
 };
 const h=createCommercialHostHandler({...o,authFetch,providerFetch,paymentRunCommitted});
 const post=(name,v={orderId},headers={})=>h(req('/api/gramsetu/payment/'+name,{method:'POST',headers:{Origin:ORIGIN,'Content-Type':'application/json',Authorization:'Bearer '+jwt,Cookie:'__Host-gramsetu_commercial_session='+sessionCookie,...headers},body:JSON.stringify(v)}));
 assert.equal((await post('session',{orderId},{Cookie:''})).status,401);
 assert.equal((await post('session',{orderId},{Origin:'https://foreign.invalid'})).status,403);
 let r=await post('session');assert.equal(r.status,200);assert.deepEqual(await r.json(),{orderId,checkout:{keyId:o.privateConfig.payment.keyId,providerOrderId,amountMinor:1200,currency:'INR',mode:'test'}});
 assert.equal((await post('session')).status,200);assert.equal(posts,1);
 r=await post('status');assert.deepEqual(await r.json(),{orderId,status:'PENDING',amountMinor:1200,currency:'INR'});
 const signature=createHmac('sha256',o.privateConfig.payment.keySecret).update(providerOrderId+'|'+providerPaymentId).digest('hex');
 r=await post('checkout',{orderId,providerPaymentId,providerOrderId,signature});assert.equal(r.status,200);
 assert.deepEqual(await r.json(),{orderId,status:'CAPTURED',amountMinor:1200,currency:'INR'});assert.equal(getCalls,1);
 revoked=true;assert.equal((await post('status')).status,401);
});
