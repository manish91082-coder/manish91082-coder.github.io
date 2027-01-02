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
const actor=c.actor,other=c.other,outsider=randomUUID();let opens=0,disposed=0,queries=0,revoked=false,hostCurrent=true,verified=true,expired=false,forged=false,rotateOnConfirm=false,sessionReads=0,dropCommitAck=false;
const sql=async(sql,args=[])=>{send({kind:'sql',sql,args,...(sql==='COMMIT'&&dropCommitAck?{dropAck:true}:{})});queries++;const r=await next();if(r.error)throw Object.assign(Error('native denied'),{code:r.error});return{rows:r.value===null&&!sql.startsWith('SELECT')?[]:[{value:r.value}]}};
const connect=async()=>{opens++;return{query:sql,dispose:async()=>{disposed++;send({kind:'dispose'});await next()}}};
const raw=JSON.stringify({version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha:LOCAL_SCOPE.sourceSha,audience:'full_synthetic',reviewSha256:hash('native isolated read-only review'),routes:{guest:[],private:['list_my_city_commercial_orders','read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup'],operations:[],auth:['session','signin','logout'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}});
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
 const quoteArgs={p_scope:c.args.p_scope,p_slot:c.args.p_slot,p_quantity:1};
 const q=await read(a,actor,quoteArgs,'/api/gramsetu/rpc/private/read_my_city_commercial_pickup_quote');assert.equal(q.status,200);const freshQuote=await q.json();assert.deepEqual(freshQuote,c.args.p_reviewed_quote);assert.equal(freshQuote.total_minor,3000);
 const route='/api/gramsetu/rpc/private/submit_my_city_commercial_pickup',submit=(cookie,who=actor,args=c.args)=>read(cookie,who,args,route),before=opens;
 for(const r of [await submit(a,other),await submit(a,actor,{...c.args,p_confirmed:false}),await submit(a,actor,{...c.args,p_caller:other}),await submit(o,outsider)])assert.equal(r.status,403);
 assert.equal(opens,before);
 verified=false;assert.equal((await submit(a)).status,403);verified=true;expired=true;assert.equal((await submit(a)).status,403);expired=false;forged=true;assert.equal((await submit(a)).status,403);forged=false;assert.equal(opens,before);
 const altered={...freshQuote,unit_price_minor:freshQuote.unit_price_minor+1,subtotal_minor:freshQuote.subtotal_minor+1,total_minor:freshQuote.total_minor+1};
 assert.equal((await submit(a,actor,{...c.args,p_reviewed_quote:altered})).status,403);assert.equal(opens,before+1);
 rotateOnConfirm=true;sessionReads=0;assert.equal((await submit(a)).status,403);rotateOnConfirm=false;assert.equal(opens,before+2);
 send({kind:'probe_start'});assert.equal((await next()).ready,true);
 // Actual canonical mutation commits its nested request savepoint, then the
 // local transport deliberately loses the commit acknowledgement. The caller
 // must not retry; fresh signed owner read resolves the committed outcome.
 dropCommitAck=true;const unknown=await submit(a);dropCommitAck=false;assert.equal(unknown.status,503);assert.deepEqual(await unknown.json(),{code:'OUTCOME_UNKNOWN_READBACK_REQUIRED'});
 const recovered=await login('owner@example.invalid'),known=await read(recovered);assert.equal(known.status,200);const observed=await known.json();assert.equal(observed.length,1);const probeOrder=observed[0].order_id;assert.equal(observed[0].amount_minor,3000);
 const probeOther=await read(b,other);assert.equal(probeOther.status,200);assert.deepEqual(await probeOther.json(),[]);
 send({kind:'probe_rollback',order:probeOrder});assert.equal((await next()).ready,true);
 console.error('PASS lost commit acknowledgement UNKNOWN; independent fresh owner readback, foreign empty, no submit retry; disposable probe restored');
 // Independent new disposable scenario after verified rollback: normal
 // canonical mutation once, deliberate exact replay after known success.
 const good=await submit(a);assert.equal(good.status,200);const order=await good.json();assert.match(order,/^[a-f0-9-]{36}$/);const replay=await submit(a);assert.equal(replay.status,200);assert.equal(await replay.json(),order);
 const final=await read(a);assert.equal(final.status,200);const rows=await final.json();assert.equal(rows.length,1);assert.equal(rows[0].order_id,order);assert.equal(rows[0].amount_minor,3000);
 const otherFinal=await read(b,other);assert.equal(otherFinal.status,200);assert.deepEqual(await otherFinal.json(),[]);
 const noMore=opens;
 hostCurrent=false;assert.equal((await submit(a)).status,403);hostCurrent=true;revoked=true;assert.equal((await submit(a)).status,403);assert.equal(opens,noMore);
 assert.equal(opens,disposed);
 send({kind:'result',value:order,opens,disposed,queries});console.error('PASS actual canonical buyer-confirmed order once / replay identity / wrong-actor and false confirmation / changed quote / session-rotation rollback / owner read / revoked denial');
}catch(e){for(const line of String(e.stack).split('\n').filter(x=>x.startsWith('    at')).slice(0,6))console.error(line);send({kind:'failure'});process.exitCode=1}
