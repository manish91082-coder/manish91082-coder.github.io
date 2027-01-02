import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {createInterface} from 'node:readline';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import entry,{LOCAL_SCOPE,createLocalClosedArchiveAdapter,createLocalSignedReadAdapter} from './native-fetch-adapter.mjs';
import {prepareRichTestArtifact} from './host-binder/rich-reviewed-host-binding.mjs';
const input=createInterface({input:process.stdin})[Symbol.asyncIterator](),next=async()=>JSON.parse((await input.next()).value),send=x=>process.stdout.write(JSON.stringify(x)+'\n');
const c=await next(),sourceRoot=resolve(process.env.GS_SOURCE_ROOT),closedRoot=resolve(process.env.GS_CLOSED_ROOT),origin=LOCAL_SCOPE.origin;
const hash=x=>createHash('sha256').update(x).digest('hex'),b64=x=>Buffer.from(x).toString('base64url'),canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x!==null&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const tech=generateKeyPairSync('ed25519'),ops=generateKeyPairSync('ed25519'),leaseKeys={TECH:tech.publicKey,OPS:ops.publicKey},hostTech=generateKeyPairSync('ed25519'),hostOps=generateKeyPairSync('ed25519');
const actor=c.actor,other=c.other,outsider=randomUUID();let opens=0,disposed=0,queries=0,revoked=false,hostCurrent=true,verified=true,expired=false,forged=false,rotateOnConfirm=false,sessionReads=0;
const sql=async(sql,args=[])=>{send({kind:'sql',sql,args});queries++;const r=await next();if(r.error)throw Object.assign(Error('native denied'),{code:r.error});return{rows:r.value===null&&!sql.startsWith('SELECT')?[]:[{value:r.value}]}};
const connect=async()=>{opens++;return{query:sql,dispose:async()=>{disposed++;send({kind:'dispose'});await next()}}};
const raw=JSON.stringify({version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha:LOCAL_SCOPE.sourceSha,audience:'full_synthetic',reviewSha256:hash('native isolated read-only review'),routes:{guest:[],private:['list_my_city_commercial_orders'],operations:[],auth:['session','signin','logout'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}});
const artifact=await prepareRichTestArtifact({sourceRoot,origin,routeManifestJson:raw,readClosedAsset:n=>readFile(resolve(closedRoot,n))});
const scope={...LOCAL_SCOPE,artifactManifestSha256:artifact.manifestSha256,deploymentId:c.profile.deployment_id};
const now=Date.now(),reviewerSession=randomUUID(),payload={version:'GS_NEON_FETCH_REVIEW_LEASE_V1',mode:'local_test',origin,sourceSha:scope.sourceSha,archiveSha256:scope.archiveSha256,artifactManifestSha256:scope.artifactManifestSha256,deploymentId:scope.deploymentId,issuer:scope.issuer,reviewerSession,epoch:1,issuedAtMs:now-100,expiresAtMs:now+240000};
function lease(changes={},key=tech.privateKey){const p={...payload,...changes},m=Buffer.from('GS-NEON-FETCH-REVIEW-LEASE-v1|'+hash(canonical(p)));return b64(JSON.stringify(p))+'.'+b64(sign(null,m,key))+'.'+b64(sign(null,m,ops.privateKey))}
const req=(path,{method='GET',token=lease(),actorCookie='',headers={},body={},to=origin}={})=>new Request(to+path,{method,headers:{...(token===null?{}:{cookie:'__Host-gs-review='+token+(actorCookie?'; '+actorCookie:'')}),...(method==='POST'?{'origin':origin,'content-type':'application/json','sec-fetch-site':'same-origin'}:{}),...headers},...(method==='POST'?{body:JSON.stringify(body)}:{})});
const currentLease=async l=>!revoked&&l.epoch===1&&l.reviewerSession===reviewerSession;
const {commercialApprovalMessage}=await import(pathToFileURL(resolve(sourceRoot,'scripts/gramsetu-commercial-payment/reviewed-host-binding.mjs')).href);
const reviewers={TEST_TECH:{reviewerId:'local.host.tech',key:hostTech.publicKey},TEST_OPERATIONS:{reviewerId:'local.host.ops',key:hostOps.publicKey}};
const hostScope={version:'GS_RICH_TEST_HOST_APPROVAL_V1',sourceSha:scope.sourceSha,origin,deploymentId:scope.deploymentId,mode:'test',closedManifestSha256:LOCAL_SCOPE.closedManifestSha256,artifactManifestSha256:scope.artifactManifestSha256,routeManifestSha256:hash(raw),paymentApprovalSha256:null,createdAtMs:now-100,expiresAtMs:now+240000,evidence:{artifactReview:hash('local exact assets'),hostIsolation:hash('local fixture isolation'),cookieDisposalQa:hash('local fixture cookies')}};
const hostApprovals=Object.entries(reviewers).map(([role,r],i)=>{const a={role,reviewerId:r.reviewerId,approvedAtMs:now};return{...a,signature:b64(sign(null,commercialApprovalMessage(hostScope,a),i?hostOps.privateKey:hostTech.privateKey))}});
const provider=generateKeyPairSync('ed25519'),badProvider=generateKeyPairSync('ed25519'),issuer=new URL(LOCAL_SCOPE.issuer).origin,tokens=new Map(),actorTokens=new Map([['owner@example.invalid',actor],['other@example.invalid',other],['outsider@example.invalid',outsider]]);
const jwt=a=>{const n=Math.floor(Date.now()/1000),s=b64(JSON.stringify({alg:'EdDSA',kid:'local',typ:'JWT'}))+'.'+b64(JSON.stringify({iss:issuer,aud:issuer,sub:a,role:'authenticated',iat:n-1,exp:expired?n-1:n+90}));return s+'.'+b64(sign(null,Buffer.from(s),forged?badProvider.privateKey:provider.privateKey))};
const authFetch=async(url,o)=>{assert.equal(o.redirect,'error');assert.equal(o.cache,'no-store');const base=LOCAL_SCOPE.issuer,cookie='__Secure-neon-auth.session_token';
 if(url===base+'/.well-known/jwks.json')return Response.json({keys:[{...provider.publicKey.export({format:'jwk'}),kid:'local',alg:'EdDSA',use:'sig'}]});
 if(url===base+'/sign-in/email'){const a=actorTokens.get(JSON.parse(o.body).email);if(!a)return Response.json({}, {status:401});const token='local_'+randomUUID();tokens.set(token,{a,sid:randomUUID()});return Response.json({success:true},{headers:{'set-cookie':cookie+'='+token+'; Secure; HttpOnly'}})}
 if(url===base+'/get-session?disableCookieCache=true'){const v=tokens.get(o.headers.Cookie?.slice(cookie.length+1));if(!v)return Response.json({}, {status:401});let id=v.sid;if(rotateOnConfirm&&++sessionReads>=3)id=randomUUID();return Response.json({user:{id:v.a,emailVerified:verified},session:{id,userId:v.a,expiresAt:new Date(Date.now()+60000).toISOString()}},{headers:{'set-auth-jwt':jwt(v.a)}})}
 if(url===base+'/sign-out'){tokens.delete(o.headers.Cookie?.slice(cookie.length+1));return Response.json({success:true})}
 throw Error('unapproved network')
};
try{
 const app=await createLocalSignedReadAdapter({sourceRoot,closedRoot,routeManifestJson:raw,hostScope,hostApprovals,hostReviewers:reviewers,verifyCurrentApproval:async()=>hostCurrent,scope,reviewerKeys:leaseKeys,currentLease,authFetch,profile:c.profile,profileSha:c.profileSha,proofKeys:Object.fromEntries(Object.entries(c.keys).map(([k,v])=>[k,Buffer.from(v,'hex')])),connect});
 assert.equal((await entry.fetch(req('/gramsetu/marketplace/'))).status,503);
 const rawManifest=JSON.parse(await readFile(resolve(closedRoot,'review-manifest.json')));
 const closedScope={...scope,artifactManifestSha256:LOCAL_SCOPE.closedManifestSha256};const closed=await createLocalClosedArchiveAdapter({closedRoot,scope:closedScope,reviewerKeys:leaseKeys,currentLease});
 // Exact current candidate reviewed asset bytes, only temporary RICH_CITY_BUILD changed.
 const asset=await app.fetch(req('/gramsetu/marketplace/'));assert.equal(asset.status,200);assert.equal(hash(Buffer.from(await asset.arrayBuffer())),rawManifest.files['index.html']);
 assert.equal((await app.fetch(req('/gramsetu/marketplace/',{token:null}))).status,403);
 const build=await app.fetch(req('/gramsetu/marketplace/rich-city-build.js'));assert.equal(build.status,200);assert.equal((await build.text()).match(/^export const RICH_CITY_[A-Z_]+=null;$/gm)?.length,30);
 const anon=await app.fetch(req('/api/gramsetu/auth/session',{method:'POST'}));assert.equal(anon.status,401);
 async function login(email){const r=await app.fetch(req('/api/gramsetu/auth/signin',{method:'POST',body:{email,password:'only_synthetic'}}));assert.equal(r.status,200);assert.match(r.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Strict/);return r.headers.get('set-cookie').split(';')[0]}
 const a=await login('owner@example.invalid'),b=await login('other@example.invalid'),o=await login('outsider@example.invalid');
 const session=await app.fetch(req('/api/gramsetu/auth/session',{method:'POST',actorCookie:a}));assert.equal(session.status,200);assert.deepEqual(Object.keys(await session.json()).sort(),['expiresAtMs','userId']);
 const read=(actorCookie,who=actor,body={p_limit:20},path='/api/gramsetu/rpc/private/list_my_city_commercial_orders',extra={})=>app.fetch(req(path,{method:'POST',actorCookie,body,headers:{'x-gramsetu-expected-actor':who,...extra}}));
 const r=await read(a);assert.equal(r.status,200);const rows=await r.json();assert.equal(rows.length,1);assert.equal(rows[0].order_id,c.order);assert.equal(rows[0].amount_minor,3000);assert.equal(rows[0].mode,'test');assert.equal(opens,1);assert.equal(disposed,1);
 const foreign=await read(b,other);assert.equal(foreign.status,200);assert.deepEqual(await foreign.json(),[]);assert.equal(opens,2);assert.equal(disposed,2);
 const before=queries;assert.equal((await read(o,outsider)).status,403);assert.equal((await read(a,other)).status,403);assert.equal((await read(a,actor,{p_limit:21})).status,403);assert.equal((await read(a,actor,{p_limit:2,p_customer:other})).status,403);assert.equal((await read(a,actor,{},'/api/gramsetu/rpc/private/submit_my_city_commercial_pickup')).status,403);assert.equal((await read(a,actor,{p_limit:2},'/api/gramsetu/rpc/private/list_my_city_commercial_orders',{origin:'https://foreign.invalid'})).status,403);
 verified=false;assert.equal((await read(a)).status,403);verified=true;expired=true;assert.equal((await read(a)).status,403);expired=false;forged=true;assert.equal((await read(a)).status,403);forged=false;
 assert.equal(queries,before);rotateOnConfirm=true;sessionReads=0;assert.equal((await read(a)).status,403);rotateOnConfirm=false;assert.equal(opens,3);assert.equal(disposed,3);
 assert.equal((await app.fetch(req('/api/gramsetu/auth/logout',{method:'POST',actorCookie:a}))).status,200);assert.equal((await read(a)).status,403);
 hostCurrent=false;assert.equal((await app.fetch(req('/gramsetu/marketplace/'))).status,403);hostCurrent=true;revoked=true;assert.equal((await read(b,other)).status,403);
 send({kind:'result',value:rows,opens,disposed,queries});console.error('PASS actual canonical native owner order and scoped empty other, wrong actor/foreign/expired/forged/revoked/session rotation denied, no generic write');
}catch(e){for(const line of String(e.stack).split('\n').filter(x=>x.startsWith('    at')).slice(0,6))console.error(line);send({kind:'failure'});process.exitCode=1}
