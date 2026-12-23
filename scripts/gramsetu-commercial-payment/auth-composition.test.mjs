import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {createNeonCommercialAuth,createNeonJwtVerifier,LOCAL_SESSION_COOKIE} from './neon-auth.mjs';
import {createCommercialAuthProxy} from './auth-proxy.mjs';
import {createCommercialRateLimiter} from './rate-limiter.mjs';
import {createCommercialRuntime} from './composition.mjs';
const base='https://ep-test-auth.neonauth.us-east-2.aws.neon.tech/neondb/auth',origin='https://gramsetu.example.invalid',aud='gramsetu-reviewed-test-audience';
const uid='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const now=1700000000000,clock=()=>now,upstream='__Secure-neon-auth.session_token',cookie='opaque_fake_signed_session_cookie';
const {privateKey,publicKey}=generateKeyPairSync('ed25519');
const jwk={...publicKey.export({format:'jwk'}),kid:'test-key',alg:'EdDSA',use:'sig'};
const {privateKey:wrongKey}=generateKeyPairSync('ed25519');
const part=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
function jwt(extra={},header={},key=privateKey){const input=part({alg:'EdDSA',kid:jwk.kid,typ:'JWT',...header})+'.'+part({iss:base,aud,sub:uid,role:'authenticated',iat:Math.floor(now/1000)-10,exp:Math.floor(now/1000)+890,...extra});return input+'.'+sign(null,Buffer.from(input),key).toString('base64url');}
const req=(path='/api/gramsetu/auth/session',body={},headers={})=>new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:LOCAL_SESSION_COOKIE+'='+cookie+'; unrelated_sensitive_cookie=do_not_forward',...headers},body:JSON.stringify(body)});
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json',...headers}});
function fixture({revoked=false,sessionUser=uid,verified=true,ban=false,missingJwt=false,jwksFail=false}={}){
 const calls=[];const access=jwt();
 const fetchImpl=async(url,opt)=>{
  calls.push([url,opt.method]);
  assert.equal(opt.redirect,'error');assert.ok(opt.signal instanceof AbortSignal);
  if(url.endsWith('/.well-known/jwks.json')){assert.equal(opt.headers.Cookie,undefined);return jwksFail?json({},503):json({keys:[jwk]});}
  if(url.includes('/get-session?')){
   assert.equal(url,base+'/get-session?disableCookieCache=true');assert.equal(opt.method,'GET');
   assert.equal(opt.headers.Cookie,upstream+'='+cookie);assert.equal(opt.headers.Origin,origin);
   assert.equal(opt.headers.Authorization,undefined);assert.equal(opt.cache,'no-store');
   if(revoked)return json(null);
   return json({user:{id:sessionUser,emailVerified:verified,banned:ban,email:'never-forward@example.invalid'},session:{id:'session_fake',userId:sessionUser,expiresAt:new Date(now+600000).toISOString(),token:'opaque-secret-never-returned'}},200,missingJwt?{}:{'set-auth-jwt':jwt({sub:sessionUser})});
  }
  if(url.endsWith('/sign-in/email')||url.endsWith('/sign-in/email-otp')){
   const payload=JSON.parse(opt.body);assert.ok(!Object.hasOwn(payload,'callbackURL'));assert.equal(opt.headers.Cookie,undefined);
   const headers=new Headers({'Content-Type':'application/json'});headers.append('Set-Cookie',upstream+'='+cookie+'; Domain=neon.tech; Path=/; HttpOnly; Secure');headers.append('Set-Cookie','other_cookie=never_forward; Secure');
   return new Response(JSON.stringify({token:'opaque-secret-never-returned',user:{email:'not-returned'}}),{status:200,headers});
  }
  if(url.endsWith('/sign-out')){assert.equal(opt.headers.Cookie,upstream+'='+cookie);return json({success:true});}
  if(url.endsWith('/email-otp/send-verification-otp'))return json({success:true});
  throw Error('unexpected endpoint');
 };
 const options={baseUrl:base,allowedOrigin:origin,cookieName:upstream,issuer:base,audience:aud,fetchImpl,clock};
 return {calls,access,fetchImpl,options,auth:createNeonCommercialAuth(options)};
}
test('signed Ed25519 token validates pinned branch, issuer/audience/role/sub and lifetime',async()=>{const f=fixture();const verify=createNeonJwtVerifier(f.options);assert.equal((await verify(f.access)).userId,uid);
 for(const token of [jwt({aud:'wrong'}),jwt({iss:'https://other.invalid'}),jwt({role:'anonymous'}),jwt({exp:Math.floor(now/1000)-1}),jwt({exp:Math.floor(now/1000)+2000}),jwt({sub:'not-uuid'}),jwt({}, {alg:'HS256'}),jwt({}, {crit:['unknown']}),jwt({}, {jku:'https://evil.invalid'}),jwt({}, {},wrongKey)])await assert.rejects(verify(token));
 assert.equal(f.calls.length,1);assert.throws(()=>createNeonJwtVerifier({...f.options,baseUrl:'https://evil.invalid/auth'}));});
test('requires active live session and verified same-user fresh JWT, no cookie-cache token or PII',async()=>{const f=fixture();const p=await f.auth.verifySession({accessToken:f.access,request:req()});assert.deepEqual(p,{verified:true,active:true,userId:uid,expiresAtMs:now+600000,recentAuthVerified:false});
 assert.equal(await f.auth.verifySession({accessToken:f.access,request:req(undefined,{}, {Cookie:'unrelated=x'})}),null);
 assert.equal(await f.auth.verifySession({accessToken:f.access,request:req(undefined,{}, {Cookie:LOCAL_SESSION_COOKIE+'='+cookie+'; '+LOCAL_SESSION_COOKIE+'='+cookie})}),null);
 assert.equal(await f.auth.verifySession({accessToken:f.access,request:req(undefined,{}, {Origin:'https://evil.invalid'})}),null);
 for(const x of [{revoked:true},{sessionUser:other},{verified:false},{ban:true},{missingJwt:true},{jwksFail:true}]){const g=fixture(x);assert.equal(await g.auth.verifySession({accessToken:g.access,request:req()}),null);}
});
test('proxy disabled, strict origin/path/body, no broad proxy or OTP sign-up route',async()=>{const f=fixture(),off=createCommercialAuthProxy();assert.equal((await off(req())).status,503);
 const handle=createCommercialAuthProxy({enabled:true,...f.options,auth:f.auth,limitRequest:async()=>({allowed:true})});
 assert.equal((await handle(req('/api/gramsetu/auth/sign-up/email',{email:'a@example.invalid'}))).status,404);
 assert.equal((await handle(req('/api/gramsetu/auth/signin',{email:'a@example.invalid',password:'fake',callbackURL:'https://evil.invalid'}))).status,400);
 assert.equal((await handle(req('/api/gramsetu/auth/signin',{email:'a@example.invalid',password:'fake'},{Origin:'https://evil.invalid'}))).status,403);
 assert.equal((await handle(req('/api/gramsetu/auth/otp/send',{email:'a@example.invalid'}))).status,503);assert.equal(f.calls.length,0);
});
test('proxy signin scoped cookie only, secure local cookie, uncached session bearer only, signout verified',async()=>{const f=fixture(),h=createCommercialAuthProxy({enabled:true,...f.options,auth:f.auth,limitRequest:async()=>({allowed:true})});
 let r=await h(req('/api/gramsetu/auth/signin',{email:'buyer@example.invalid',password:'fake-password'}));assert.equal(r.status,200);assert.deepEqual(await r.json(),{signedIn:true});assert.equal(r.headers.get('cache-control'),'no-store, private');
 assert.equal(r.headers.get('set-cookie'),LOCAL_SESSION_COOKIE+'='+cookie+'; Path=/; Secure; HttpOnly; SameSite=Strict');
 r=await h(req());assert.deepEqual(await r.json(),{userId:uid,accessToken:f.access,expiresAtMs:now+600000});
 r=await h(req('/api/gramsetu/auth/logout'));assert.deepEqual(await r.json(),{signedOut:true});assert.match(r.headers.get('set-cookie'),/Max-Age=0/);
});
test('explicit OTP existing-only attestation gate, upstream paths fixed and rate subject scoped',async()=>{const f=fixture(),limits=[],h=createCommercialAuthProxy({enabled:true,...f.options,auth:f.auth,otpExistingOnlyVerified:true,limitRequest:async a=>{limits.push(a);return {allowed:true};}});
 assert.equal((await h(req('/api/gramsetu/auth/otp/send',{email:'BUYER@example.invalid'}))).status,200);
 assert.equal((await h(req('/api/gramsetu/auth/otp/signin',{email:'BUYER@example.invalid',otp:'123456'}))).status,200);
 assert.deepEqual(f.calls.map(x=>x[0]),[base+'/email-otp/send-verification-otp',base+'/sign-in/email-otp']);
 assert.equal(limits[1].subject,'buyer@example.invalid');
});
test('rate limit fixed query hashed subject only, failure denied and no raw email',async()=>{const calls=[],limit=createCommercialRateLimiter({hashSecret:'test-only-rate-hash-secret-at-least-32',runCommitted:async(sql,params)=>{calls.push([sql,params]);return {rows:[{value:true}]};}});
 assert.deepEqual(await limit({scope:'buyer_auth',subject:'shared'}),{allowed:true});assert.deepEqual(await limit({scope:'auth_signin_subject',subject:'USER@example.invalid'}),{allowed:true});
 assert.equal(calls[1][0],'SELECT gramsetu_runtime_security.consume($1::text,$2::text) AS value');assert.match(calls[1][1][1],/^[a-f0-9]{64}$/);assert.ok(!JSON.stringify(calls).includes('example.invalid'));
 assert.deepEqual(await limit({scope:'buyer_auth',subject:'untrusted'}),{allowed:false});
 assert.deepEqual(await createCommercialRateLimiter({hashSecret:'test-only-rate-hash-secret-at-least-32',runCommitted:async()=>{throw Error('unavailable');}})({scope:'buyer_auth',subject:'shared'}),{allowed:false});
});
test('private composition default off and requires distinct database roles and verified session',async()=>{const f=fixture();assert.equal((await createCommercialRuntime()(req())).status,503);
 assert.throws(()=>createCommercialRuntime({config:{paymentEnabled:true}}),/requires_same_origin/);
 const rateRunCommitted=async()=>({rows:[{value:true}]}),payCalls=[];
 const config={authProxyEnabled:true,paymentEnabled:true,allowedOrigin:origin,auth:{baseUrl:base,cookieName:upstream,issuer:base,audience:aud},rateLimitHashSecret:'test-only-rate-hash-secret-at-least-32',
 payment:{mode:'test',allowTest:true,keyId:'rzp_test_MOCK',keySecret:'dummy-key-secret-ONLY',webhookSecret:'dummy-webhook-secret-ONLY',accountId:'acc_QA'}};
 assert.throws(()=>createCommercialRuntime({config,rateRunCommitted,paymentRunCommitted:rateRunCommitted,authFetch:f.fetchImpl,providerFetch:async()=>{}}),/separate_db/);
 const handle=createCommercialRuntime({config,rateRunCommitted,paymentRunCommitted:async(sql,params)=>{payCalls.push([sql,params]);return {rows:[{value:{provider:'RAZORPAY',mode:'test',accountId:'acc_QA',allowed:false}}]};},authFetch:f.fetchImpl,providerFetch:async()=>{throw Error('no money');},clock});
 const orderId='33333333-3333-4333-8333-333333333333';
 let r=await handle(req('/api/gramsetu/payment/session',{orderId},{Authorization:'Bearer '+f.access,Cookie:''}));assert.equal(r.status,401);assert.equal(payCalls.length,0);
 r=await handle(req('/api/gramsetu/payment/session',{orderId},{Authorization:'Bearer '+f.access}));assert.equal(r.status,503);assert.equal(payCalls.length,1);assert.match(payCalls[0][0],/gramsetu_payment_runtime.authorize/);
});

test('private intake composition: current session, isolated roles, global and actor rate, immutable receipt only',async()=>{
 const f=fixture(),id='44444444-4444-4444-8444-444444444444',receipt='55555555-5555-4555-8555-555555555555';
 const bytes=Buffer.from([137,80,78,71,13,10,26,10,1,2,3,4]),hash=createHash('sha256').update(bytes).digest('hex');let written=null,stored=0,committed=0,dp=[],rp=[];
 const descriptor={intentId:id,logicalKey:'private-evidence-intake/'+id,mimeType:'image/png',byteCount:bytes.length,sha256:hash,receiptId:null,status:'AWAITING_PRIVATE_UPLOAD'};
 const rateRunCommitted=async(sql,args)=>{rp.push(args);assert.equal(sql,'SELECT gramsetu_runtime_security.consume($1::text,$2::text) AS value');return{rows:[{value:true}]}};
 const intakeRunCommitted=async(sql,args)=>{dp.push([sql,args]);assert.equal(args[0],uid);assert.equal(args[1],id);if(sql.includes('authorize_upload'))return{rows:[{result:descriptor}]};assert.equal(sql,'SELECT gramsetu_evidence_intake_runtime.commit_upload($1::uuid,$2::uuid,$3::text,$4::text,$5::integer) AS result');assert.deepEqual(args,[uid,id,hash,'image/png',bytes.length]);committed++;descriptor.receiptId=receipt;descriptor.status='PENDING_REVIEW';return{rows:[{result:{intentId:id,receiptId:receipt,status:'PENDING_REVIEW',receivedAt:new Date(now).toISOString()}}]};};
 const storage={putIfAbsent:async(key,data,meta)=>{assert.equal(key,descriptor.logicalKey);assert.equal(meta.private,true);stored++;written=Buffer.from(data);return{status:'STORED'}},getBytes:async()=>written};
 const config={authProxyEnabled:true,privateEvidenceIntakeVerified:true,allowedOrigin:origin,auth:{baseUrl:base,cookieName:upstream,issuer:base,audience:aud},rateLimitHashSecret:'test-only-rate-hash-secret-at-least-32'};
 assert.throws(()=>createCommercialRuntime({config,rateRunCommitted,intakeRunCommitted:rateRunCommitted,intakeStorage:storage,authFetch:f.fetchImpl,clock}),/separate_role/);
 const handle=createCommercialRuntime({config,rateRunCommitted,intakeRunCommitted,intakeStorage:storage,authFetch:f.fetchImpl,clock});
 const upload=(extra={})=>new Request(origin+'/api/gramsetu/commercial/private-evidence/'+id,{method:'POST',headers:{Origin:origin,'Content-Type':'image/png',Cookie:LOCAL_SESSION_COOKIE+'='+cookie,Authorization:'Bearer '+f.access,...extra},body:bytes});
 assert.equal((await handle(upload({Origin:'https://evil.invalid'}))).status,403);
 assert.equal((await handle(upload({Authorization:'Bearer '+jwt({sub:other})}))).status,403);assert.equal(stored,0);
 const r=await handle(upload());assert.equal(r.status,200);assert.equal((await r.json()).status,'PENDING_REVIEW');assert.equal(stored,1);assert.equal(committed,1);
 assert.deepEqual(rp[0],['private_evidence_ingress','shared']);assert.equal(rp[1][0],'private_evidence_actor');assert.match(rp[1][1],/^[a-f0-9]{64}$/);assert.notEqual(rp[1][1],uid);assert.ok(dp.length>=4);
 assert.equal((await handle(upload())).status,200);assert.equal(stored,1);assert.equal(committed,2);
});
