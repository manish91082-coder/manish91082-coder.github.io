import test from 'node:test';import assert from 'node:assert/strict';import {generateKeyPairSync,createHash,sign} from 'node:crypto';import {createOwnerAftercareReadHost,ownerAftercareApprovalMessage} from './owner-aftercare-read.mjs';import {canonicalCommercialJSON} from './reviewed-host-binding.mjs';import {LOCAL_SESSION_COOKIE} from './neon-auth.mjs';
const now=1700000000000,origin='https://gramsetu.example.invalid',authBase='https://ep-stage.neonauth.us-east-2.aws.neon.tech/neondb/auth',data='https://ep-stage.apirest.us-east-2.aws.neon.tech/neondb/rest/v1',aud='reviewed-aftercare',upstream='__Secure-neon-auth.session_token',path='/gramsetu/aftercare/',uid='11111111-1111-4111-8111-111111111111',order='22222222-2222-4222-8222-222222222222',release='33333333-3333-4333-8333-333333333333';
const hash=x=>createHash('sha256').update(x).digest('hex');const k=generateKeyPairSync('ed25519');const jwk={...k.publicKey.export({format:'jwk'}),kid:'fixture',alg:'EdDSA',use:'sig'};const p=x=>Buffer.from(JSON.stringify(x)).toString('base64url');const token=(actor=uid)=>{const s=p({alg:'EdDSA',kid:jwk.kid,typ:'JWT'})+'.'+p({iss:authBase,aud,sub:actor,role:'authenticated',iat:now/1000-1,exp:now/1000+600});return s+'.'+sign(null,Buffer.from(s),k.privateKey).toString('base64url');};
const json=(v,s=200,h={})=>new Response(JSON.stringify(v),{status:s,headers:{'Content-Type':'application/json',...h}});
function fixture(fiscal=false,badDigest=false){
 const sourceSha='a'.repeat(40),merchantAccountId='acc_AftercareFixture';
 const b={releaseId:release,releasePacketSha256:'b'.repeat(64),sourceSha,deploymentProvider:'VERCEL',originalDeploymentId:'dpl_fixtureOriginal',hostname:new URL(origin).host,backendBindingSha256:hash(canonicalCommercialJSON({sourceSha,origin,dataApiUrl:data,authBaseUrl:authBase,authIssuer:authBase,authAudience:aud,authCookieName:upstream,merchantAccountId})),neonProjectId:'project-fixture',neonBranchId:'br-fixture',merchantAccountId};
 const scope={mode:'AFTERCARE_READ_ONLY',origin,deploymentId:'dpl_fixtureAftercare',binding:b,dataApiUrl:data,authBaseUrl:authBase,authIssuer:authBase,authAudience:aud,authCookieName:upstream,createdAtMs:now-1000,expiresAtMs:now+60000,reviewEvidenceSha256:'d'.repeat(64),externalFiscalReadApproved:fiscal};
 const approvals=[],trustedReviewers={};for(const role of ['TECH','OPERATIONS','OWNER']){const kk=generateKeyPairSync('ed25519'),a={role,reviewerId:role+'-fixture',approvedAtMs:now};trustedReviewers[role]={reviewerId:a.reviewerId,key:kk.publicKey};approvals.push({...a,signature:sign(null,ownerAftercareApprovalMessage(scope,a),kk.privateKey).toString('base64url')});}
 let active=true,session=true,sessionId="fixture",actor=uid,onData=()=>{},calls=[];const config={enabled:true,scope,approvals,trustedReviewers};let jwt=token();
 const args={config,observedDeploymentId:scope.deploymentId,clock:()=>now,verifyReadStillApproved:async()=>active,authFetch:async(url,o)=>{
  calls.push(['auth',url,o.method]);assert.equal(o.method,'GET');if(url.endsWith('/.well-known/jwks.json'))return json({keys:[jwk]});if(!session)return json(null);
  return json({user:{id:actor,emailVerified:true},session:{id:sessionId,userId:actor,expiresAt:new Date(now+600000).toISOString()}},200,{'set-auth-jwt':jwt});
 },dataFetch:async(url,o)=>{
  calls.push(['db',url,o.method]);assert.equal(o.headers.Authorization,'Bearer '+jwt);assert.equal(o.headers.Cookie,undefined);onData(url);
  if(url===data+'/rpc/read_my_city_external_fiscal_document'){assert.equal(fiscal,true);assert.deepEqual(JSON.parse(o.body),{p_order:order});const pdf=Buffer.from('%PDF-1.4\nQA BYTES NOT A REAL FISCAL DOCUMENT\n%%EOF');return json({orderId:order,documentId:release,externalIssuerReviewed:true,governmentValidatedByGramSetu:false,kind:'BILL_OF_SUPPLY',currency:'INR',totalMinor:3000,mime:'application/pdf',sha256:badDigest?'a'.repeat(64):hash(pdf),bytesBase64:pdf.toString('base64')});}
  assert.equal(url,data+'/rpc/read_my_city_pickup_aftercare');
  const q=JSON.parse(o.body);assert.deepEqual(q.p_binding,b);assert.ok(q.p_order===null||q.p_order===order);assert.equal(q.p_limit,50);
  return json({read_only:true,orders:[{order_id:order,order_number:'QA1',product_name:'<script>unsafe</script>',amount_minor:3000,currency:'INR',payment_status:'CAPTURED',order_status:'DELIVERED',payment_receipt:{
   receipt_kind:'CANONICAL_PAYMENT_CAPTURE_RECORD',captured_minor:3000,refunded_minor:2500,
   recorded_at:'2023-11-14T22:13:20.000Z'
  },returns:[],complaints:[{ticket_id:'QA-PRIVATE-CASE',status:'OPEN'}]}]});
 }};
 return {args,calls,off:()=>active=false,logout:()=>session=false,changeSession:()=>sessionId='replacement',changeActor:()=>{actor='44444444-4444-4444-8444-444444444444';jwt=token(actor);},invalidateSessionId:()=>sessionId='',duringData:fn=>onData=fn,jwt};
}
function req(p=path+'read',headers={},body=''){return new Request(origin+p,{method:'POST',headers:{Origin:origin,Cookie:LOCAL_SESSION_COOKIE+'=opaque_fixture_session_cookie','Content-Type':'application/x-www-form-urlencoded',...headers},body});}
test('default off and independently revoked read grant deny without auth or db',async()=>{const f=fixture();assert.equal((await createOwnerAftercareReadHost()(req())).status,503);const h=createOwnerAftercareReadHost(f.args);f.off();assert.equal((await h(req())).status,503);assert.deepEqual(f.calls,[]);});
test('signed current read grant, same-origin active owner, exact branch RPC only, escaped private display',async()=>{const f=fixture(),h=createOwnerAftercareReadHost(f.args);const shell=await h(new Request(origin+path));assert.equal(shell.status,200);assert.equal(f.calls.length,0);const response=await h(req(path+'read',{},'order='+order));assert.equal(response.status,200);const text=await response.text();assert.match(text,/&lt;script&gt;unsafe/);assert.ok(!text.includes(f.jwt));assert.equal(response.headers.get('cache-control'),'private, no-store');assert.equal(f.calls.filter(c=>c[0]==='db').length,1);});
test('wrong role signature, hostile origin, payment starts, arbitrary keys and invalid session denied',async()=>{const f=fixture(),h=createOwnerAftercareReadHost(f.args);assert.equal((await h(req('/api/gramsetu/payment/session'))).status,404);assert.equal((await h(req(path+'read',{Origin:'https://evil.invalid'}))).status,403);assert.equal((await h(req(path+'read',{},'actor='+uid))).status,400);assert.deepEqual(f.calls,[]);f.logout();assert.equal((await h(req())).status,401);assert.equal(f.calls.filter(c=>c[0]==='db').length,0);const second=fixture();second.args.config.approvals[0].signature=second.args.config.approvals[1].signature;assert.equal((await createOwnerAftercareReadHost(second.args)(req())).status,503);assert.equal(second.calls.length,0);});

test('separately signed external fiscal attachment only for exact own historical order and digest',async()=>{const disabled=fixture(),off=createOwnerAftercareReadHost(disabled.args);assert.equal((await off(req(path+'fiscal',{},'order='+order))).status,404);assert.equal(disabled.calls.length,0);const f=fixture(true),h=createOwnerAftercareReadHost(f.args);const r=await h(req(path+'fiscal',{},'order='+order));assert.equal(r.status,200);assert.equal(r.headers.get('Content-Type'),'application/pdf');assert.match(r.headers.get('Content-Disposition'),/^attachment/);assert.equal(r.headers.get('Cache-Control'),'private, no-store');assert.match(await r.text(),/QA BYTES NOT A REAL FISCAL DOCUMENT/);assert.equal(f.calls.filter(c=>c[0]==='db').length,2);const wrong=fixture(true,true);assert.equal((await createOwnerAftercareReadHost(wrong.args)(req(path+'fiscal',{},'order='+order))).status,503);});

test('revoked session during owner history lookup never returns private record',async()=>{
 const f=fixture(),h=createOwnerAftercareReadHost(f.args);f.duringData(()=>f.logout());
 const r=await h(req(path+'read',{},'order='+order));assert.equal(r.status,401);assert.ok(!(await r.text()).includes('QA1'));
});
test('different active session during owner history lookup cannot release old session response',async()=>{
 const f=fixture(),h=createOwnerAftercareReadHost(f.args);f.duringData(()=>f.changeSession());
 const r=await h(req(path+'read',{},'order='+order));assert.equal(r.status,401);assert.ok(!(await r.text()).includes('QA1'));
});
test('session revoked during fiscal ownership check prevents PDF fetch',async()=>{
 const f=fixture(true),h=createOwnerAftercareReadHost(f.args);f.duringData(()=>f.logout());
 const r=await h(req(path+'fiscal',{},'order='+order));assert.equal(r.status,401);assert.equal(f.calls.filter(c=>c[0]==='db').length,1);assert.notEqual(r.headers.get('Content-Type'),'application/pdf');
});
test('session replaced during PDF retrieval prevents attachment delivery',async()=>{
 const f=fixture(true),h=createOwnerAftercareReadHost(f.args);f.duringData(url=>{if(url.endsWith('/read_my_city_external_fiscal_document'))f.changeSession();});
 const r=await h(req(path+'fiscal',{},'order='+order));assert.equal(r.status,401);assert.equal(f.calls.filter(c=>c[0]==='db').length,2);assert.notEqual(r.headers.get('Content-Type'),'application/pdf');
});

test('different verified actor under same session id cannot get old private record',async()=>{
 const f=fixture(),h=createOwnerAftercareReadHost(f.args);f.duringData(()=>f.changeActor());
 const r=await h(req(path+'read',{},'order='+order));assert.equal(r.status,401);assert.ok(!(await r.text()).includes('QA1'));
});
test('missing fresh session id is denied without releasing private history',async()=>{
 const f=fixture(),h=createOwnerAftercareReadHost(f.args);f.duringData(()=>f.invalidateSessionId());
 const r=await h(req(path+'read',{},'order='+order));assert.equal(r.status,401);assert.ok(!(await r.text()).includes('QA1'));
});

test('revoked read grant discards an in-flight receipt and stops refresh and replay before upstream calls', async () => {
 const f=fixture(), h=createOwnerAftercareReadHost(f.args);
 const read=()=>req(path+'read',{},'order='+order);
 const original=await h(read());
 assert.equal(original.status,200);
 assert.equal(original.headers.get('cache-control'),'private, no-store');
 const record=await original.text();
 assert.match(record,/मूल सत्यापित भुगतान: ₹30\.00 · दर्ज धनवापसी: ₹25\.00/);
 assert.match(record,/QA-PRIVATE-CASE/);

 f.duringData(f.off);
 const interrupted=await h(read());
 const callsAfterRevocation=f.calls.slice();
 assert.equal(callsAfterRevocation.filter(([service])=>service==='db').length,2);
 for(const response of [interrupted,await h(new Request(origin+path)),await h(read())]){
  assert.equal(response.status,503);
  assert.equal(response.headers.get('cache-control'),'private, no-store');
  assert.doesNotMatch(await response.text(),/QA1|QA-PRIVATE-CASE|₹30\.00|₹25\.00/);
 }
 assert.deepEqual(f.calls,callsAfterRevocation);
 assert.ok(f.calls.filter(([service])=>service==='db').every(([,url])=>
  url===data+'/rpc/read_my_city_pickup_aftercare'));
});

test('revoked read grant during the ownership lookup prevents the fiscal attachment read and replay', async () => {
 const f=fixture(true), h=createOwnerAftercareReadHost(f.args);
 f.duringData(f.off);
 for(const response of [
  await h(req(path+'fiscal',{},'order='+order)),
  await h(req(path+'fiscal',{},'order='+order))
 ]){
  assert.equal(response.status,503);
  assert.equal(response.headers.get('content-disposition'),null);
  assert.doesNotMatch(await response.text(),/QA1|QA-PRIVATE-CASE|%PDF/);
 }
 assert.deepEqual(f.calls.filter(([service])=>service==='db'),[
  ['db',data+'/rpc/read_my_city_pickup_aftercare','POST']
 ]);
});
