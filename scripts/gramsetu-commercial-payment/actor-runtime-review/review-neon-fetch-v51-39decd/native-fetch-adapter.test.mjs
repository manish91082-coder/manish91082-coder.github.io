import{test}from'node:test';import assert from'node:assert/strict';import{generateKeyPairSync,sign,createHash,randomUUID}from'node:crypto';import{resolve}from'node:path';import{readFile}from'node:fs/promises';import{pathToFileURL}from'node:url';
import entry,{LOCAL_SCOPE,createLocalClosedArchiveAdapter,createLocalSignedReadAdapter}from'./native-fetch-adapter.mjs';
import{prepareRichTestArtifact}from'./host-binder/rich-reviewed-host-binding.mjs';
const sourceRoot=resolve(process.env.GS_SOURCE_ROOT??'source'),closedRoot=resolve(process.env.GS_CLOSED_ROOT??'closed/gramsetu/marketplace'),origin=LOCAL_SCOPE.origin;
const hash=x=>createHash('sha256').update(x).digest('hex'),b64=x=>Buffer.from(x).toString('base64url'),canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x!==null&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const tech=generateKeyPairSync('ed25519'),ops=generateKeyPairSync('ed25519'),keys={TECH:tech.publicKey,OPS:ops.publicKey},newScope=artifactManifestSha256=>({...LOCAL_SCOPE,artifactManifestSha256,deploymentId:'host_LOCAL-39decd-FETCH'});
function fixture(scope){
 let epoch=1,active=true;
 const now=Date.now(),reviewerSession=randomUUID(),payload={version:'GS_NEON_FETCH_REVIEW_LEASE_V1',mode:'local_test',origin,sourceSha:scope.sourceSha,archiveSha256:scope.archiveSha256,artifactManifestSha256:scope.artifactManifestSha256,deploymentId:scope.deploymentId,issuer:scope.issuer,reviewerSession,epoch,issuedAtMs:now-100,expiresAtMs:now+60000};
 function lease(changes={},key=tech.privateKey){const p={...payload,...changes};const m=Buffer.from('GS-NEON-FETCH-REVIEW-LEASE-v1|'+hash(canonical(p)));return b64(JSON.stringify(p))+'.'+b64(sign(null,m,key))+'.'+b64(sign(null,m,ops.privateKey))}
 const cookie=lease(),request=(path,{method='GET',token=cookie,actorCookie='',headers={},body={},to=origin}={})=>new Request(to+path,{method,headers:{...(token===null?{}:{cookie:'__Host-gs-review='+token+(actorCookie?'; '+actorCookie:'')}),...(method==='POST'?{'origin':origin,'content-type':'application/json','sec-fetch-site':'same-origin'}:{}),...headers},...(method==='POST'?{body:JSON.stringify(body)}:{})});
 return{lease,request,currentLease:async l=>active&&l.epoch===epoch&&l.reviewerSession===reviewerSession,revoke:()=>{active=false;epoch++},scope};
}
test('default Function closed, exact 139 archive bytes behind dual signed local reviewer; no typed route',async()=>{
 const scope=newScope(LOCAL_SCOPE.closedManifestSha256),f=fixture(scope),app=await createLocalClosedArchiveAdapter({closedRoot,scope,reviewerKeys:keys,currentLease:f.currentLease});
 assert.equal((await entry.fetch(f.request('/gramsetu/marketplace/'))).status,503);
 assert.equal((await app.fetch(f.request('/gramsetu/marketplace/',{token:null}))).status,403);
 const m=JSON.parse(await readFile(resolve(closedRoot,'review-manifest.json')));
 for(const [name,digest] of Object.entries({...m.files,'review-manifest.json':LOCAL_SCOPE.closedManifestSha256})){
  const r=await app.fetch(f.request('/gramsetu/marketplace/'+name));assert.equal(r.status,200,name);assert.equal(hash(Buffer.from(await r.arrayBuffer())),digest,name);
 }
 assert.equal((await app.fetch(f.request('/gramsetu/marketplace/rich-city-build.js'))).status,200);
 assert.equal((await app.fetch(f.request('/api/gramsetu/auth/session',{method:'POST'}))).status,403);
 for(const req of [f.request('/gramsetu/marketplace/index.html?x=1'),f.request('/gramsetu/marketplace/no-such.js'),f.request('/gramsetu/marketplace/',{to:'https://foreign.invalid'}),f.request('/gramsetu/marketplace/',{headers:{'x-forwarded-host':'foreign.invalid'}}),f.request('/gramsetu/marketplace/',{headers:{cookie:'__Host-gs-review='+f.lease()+'; __Host-gs-review='+f.lease()}}),f.request('/gramsetu/marketplace/',{token:f.lease({expiresAtMs:Date.now()-1})}),f.request('/gramsetu/marketplace/',{token:f.lease({epoch:2})}),f.request('/gramsetu/marketplace/',{token:f.lease({issuer:'https://other.invalid'})})])assert.equal((await app.fetch(req)).status,403);
 f.revoke();assert.equal((await app.fetch(f.request('/gramsetu/marketplace/'))).status,403);
});
test('exact 39decd V5.1 reviewed artifact auth + fixed local modeled read, role/session/lease/revoke denials',async()=>{
 const raw=JSON.stringify({version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha:LOCAL_SCOPE.sourceSha,audience:'full_synthetic',reviewSha256:hash('local fixture typed read'),routes:{guest:[],private:['list_my_city_commercial_orders'],operations:[],auth:['session','signin','logout'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}});
 const artifact=await prepareRichTestArtifact({sourceRoot,origin,routeManifestJson:raw,readClosedAsset:n=>readFile(resolve(closedRoot,n))});
 const scope=newScope(artifact.manifestSha256),f=fixture(scope);const {commercialApprovalMessage}=await import(pathToFileURL(resolve(sourceRoot,'scripts/gramsetu-commercial-payment/reviewed-host-binding.mjs')).href);
 const reviewers={TEST_TECH:{reviewerId:'local.tech.review',key:tech.publicKey},TEST_OPERATIONS:{reviewerId:'local.ops.review',key:ops.publicKey}};
 const hostScope={version:'GS_RICH_TEST_HOST_APPROVAL_V1',sourceSha:scope.sourceSha,origin,deploymentId:scope.deploymentId,mode:'test',closedManifestSha256:LOCAL_SCOPE.closedManifestSha256,artifactManifestSha256:scope.artifactManifestSha256,routeManifestSha256:hash(raw),paymentApprovalSha256:null,createdAtMs:Date.now()-100,expiresAtMs:Date.now()+60000,evidence:{artifactReview:hash('local exact assets'),hostIsolation:hash('local fixture isolation'),cookieDisposalQa:hash('local fixture cookies')}};
 const hostApprovals=Object.entries(reviewers).map(([role,r],i)=>{const a={role,reviewerId:r.reviewerId,approvedAtMs:Date.now()};return{...a,signature:b64(sign(null,commercialApprovalMessage(hostScope,a),i?ops.privateKey:tech.privateKey))}});
 const provider=generateKeyPairSync('ed25519'),issuer=new URL(LOCAL_SCOPE.issuer).origin,actor=randomUUID(),other=randomUUID(),order=randomUUID();
 const tokens=new Map(),actorTokens=new Map([['owner@example.invalid',actor],['other@example.invalid',other]]);let calls=0,verified=true,current=true;
 const jwt=a=>{const now=Math.floor(Date.now()/1000),s=b64(JSON.stringify({alg:'EdDSA',kid:'local',typ:'JWT'}))+'.'+b64(JSON.stringify({iss:issuer,aud:issuer,sub:a,role:'authenticated',iat:now,exp:now+90}));return s+'.'+b64(sign(null,Buffer.from(s),provider.privateKey))};
 const authFetch=async(url,o)=>{calls++;assert.equal(o.redirect,'error');assert.equal(o.cache,'no-store');const base=LOCAL_SCOPE.issuer,cookie='__Secure-neon-auth.session_token';
  if(url===base+'/.well-known/jwks.json')return Response.json({keys:[{...provider.publicKey.export({format:'jwk'}),kid:'local',alg:'EdDSA',use:'sig'}]});
  if(url===base+'/sign-in/email'){const a=actorTokens.get(JSON.parse(o.body).email);if(!a)return Response.json({}, {status:401});const token='local_'+randomUUID();tokens.set(token,{a,sid:randomUUID()});return Response.json({success:true},{headers:{'set-cookie':cookie+'='+token+'; Secure; HttpOnly'}})}
  if(url===base+'/get-session?disableCookieCache=true'){const v=tokens.get(o.headers.Cookie?.slice(cookie.length+1));if(!v)return Response.json({}, {status:401});return Response.json({user:{id:v.a,emailVerified:verified},session:{id:v.sid,userId:v.a,expiresAt:new Date(Date.now()+60000).toISOString()}},{headers:{'set-auth-jwt':jwt(v.a)}})}
  if(url===base+'/sign-out'){tokens.delete(o.headers.Cookie?.slice(cookie.length+1));return Response.json({success:true})}
  throw Error('unapproved network')
 };
 const app=await createLocalSignedReadAdapter({sourceRoot,closedRoot,routeManifestJson:raw,hostScope,hostApprovals,hostReviewers:reviewers,verifyCurrentApproval:async()=>current,scope,reviewerKeys:keys,currentLease:f.currentLease,authFetch,actor,rows:[{order_id:order,status:'DELIVERED'}]});
 const root=await app.fetch(f.request('/gramsetu/marketplace/'));assert.equal(root.status,200);assert.equal(hash(Buffer.from(await root.arrayBuffer())),artifact.manifest.files['index.html']);
 const anon=await app.fetch(f.request('/api/gramsetu/auth/session',{method:'POST'}));assert.equal(anon.status,401);
 async function login(email){const r=await app.fetch(f.request('/api/gramsetu/auth/signin',{method:'POST',body:{email,password:'only_synthetic'}}));assert.equal(r.status,200);assert.match(r.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Strict/);return r.headers.get('set-cookie').split(';')[0]}
 const ownerCookie=await login('owner@example.invalid'),otherCookie=await login('other@example.invalid');
 const session=await app.fetch(f.request('/api/gramsetu/auth/session',{method:'POST',actorCookie:ownerCookie}));assert.equal(session.status,200);assert.deepEqual(Object.keys(await session.json()).sort(),['expiresAtMs','userId']);
 const read=(actorCookie,a=actor,body={p_limit:10},path='/api/gramsetu/rpc/private/list_my_city_commercial_orders',extra={})=>app.fetch(f.request(path,{method:'POST',actorCookie,body,headers:{'x-gramsetu-expected-actor':a,...extra}}));
 const r=await read(ownerCookie);assert.equal(r.status,200);assert.deepEqual(await r.json(),[{order_id:order,status:'DELIVERED'}]);
 assert.equal((await read(otherCookie,other)).status,403);assert.equal((await read(ownerCookie,other)).status,403);assert.equal((await read(ownerCookie,actor,{p_limit:21})).status,403);assert.equal((await read(ownerCookie,actor,{p_limit:2,p_customer:other})).status,403);
 const before=calls;assert.equal((await read(ownerCookie,actor,{p_limit:2},'/api/gramsetu/rpc/private/submit_my_city_commercial_pickup')).status,403);assert.equal(calls,before);
 assert.equal((await read(ownerCookie,actor,{p_limit:2},'/api/gramsetu/rpc/private/list_my_city_commercial_orders',{origin:'https://foreign.invalid'})).status,403);
 verified=false;assert.equal((await read(ownerCookie)).status,403);verified=true;
 assert.equal((await app.fetch(f.request('/api/gramsetu/auth/logout',{method:'POST',actorCookie:ownerCookie}))).status,200);assert.equal((await read(ownerCookie)).status,403);
 current=false;assert.equal((await app.fetch(f.request('/gramsetu/marketplace/'))).status,403);
});
