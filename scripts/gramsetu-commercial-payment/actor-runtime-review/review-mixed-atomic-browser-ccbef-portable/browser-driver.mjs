/** Actual local HTTPS rich-shell review derivative -> typed Fetch -> native SQL.
 * Independent synthetic provider/issuer only. No remote network. */
import assert from 'node:assert/strict';
import {createServer as createHttps} from 'node:https';import {createServer as createProxy} from 'node:http';import {connect as tcpConnect} from 'node:net';
import {createHash,generateKeyPairSync,sign,randomUUID} from 'node:crypto';import {createInterface} from 'node:readline';import {readFile} from 'node:fs/promises';import {resolve,extname} from 'node:path';import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';
import {createLocalMixedAtomicHandler} from './mixed-atomic-http.mjs';
const rl=createInterface({input:process.stdin})[Symbol.asyncIterator](),next=async()=>JSON.parse((await rl.next()).value),send=v=>process.stdout.write(JSON.stringify(v)+'\n'),c=await next();
const source='ccbef46f28315c0eec73a9c640e77781ff9c5298',origin='https://gs-mixed-atomic.invalid',base=origin+'/gramsetu/marketplace/',root=resolve(process.env.GS_SOURCE_ROOT),closed=resolve(process.env.GS_CLOSED_ROOT),hash=x=>createHash('sha256').update(x).digest('hex'),require=createRequire(resolve(root,'gramsetu/marketplace/e2e/package.json')),{chromium}=require('playwright');
const rawManifest=await readFile(resolve(closed,'review-manifest.json'));assert.equal(hash(rawManifest),'30d559e0a9fb780142e922dd046021737f5f72f54ee3e9431f6f665702d52915');
const manifest=JSON.parse(rawManifest);assert.equal(manifest.source_sha,source);assert.equal(manifest.production_ready,false);assert.equal(manifest.deployable,false);assert.equal(Object.keys(manifest.files).length,145);
const overlayRaw=await readFile(new URL('./OVERLAY-PINS.json',import.meta.url)),overlay=JSON.parse(overlayRaw),overlaySha=hash(overlayRaw);assert.equal(overlay.baseSource,source);assert.equal(overlay.baseManifest,hash(rawManifest));assert.equal(overlay.productionReady,false);
for(const [k,v]of Object.entries(overlay.baseFiles))assert.equal(hash(await readFile(resolve(closed,k))),v);
const files={};for(const[k,v]of Object.entries(overlay.reviewOnlyFiles)){files[k]=await readFile(new URL('./'+k,import.meta.url));assert.equal(hash(files[k]),v)}
assert.match(files['rich-city-build.review.js'].toString(),/export const RICH_CITY_MIXED_ATOMIC_TEST_UI_BUILD=null;/);
const provider=generateKeyPairSync('ed25519'),uiKey=generateKeyPairSync('ed25519'),tokens=new Map(),issuerBase='https://ep-mixed-atomic-local.neonauth.us-east-1.aws.neon.tech/gramsetu/auth',issuer=new URL(issuerBase).origin,cookieName='__Secure-neon-auth.session_token';
const b64=x=>Buffer.from(x).toString('base64url');
function jwt(a){const now=Math.floor(Date.now()/1000),s=b64(JSON.stringify({alg:'EdDSA',kid:'local',typ:'JWT'}))+'.'+b64(JSON.stringify({iss:issuer,aud:issuer,sub:a,role:'authenticated',iat:now-1,exp:now+90}));return s+'.'+b64(sign(null,Buffer.from(s),provider.privateKey));}
const authFetch=async(url,o)=>{assert.equal(o.redirect,'error');assert.equal(o.cache,'no-store');
 if(url===issuerBase+'/.well-known/jwks.json')return Response.json({keys:[{...provider.publicKey.export({format:'jwk'}),kid:'local',alg:'EdDSA',use:'sig'}]});
 if(url===issuerBase+'/sign-in/email'){const a=JSON.parse(o.body).email==='owner@example.invalid'?c.owner:JSON.parse(o.body).email==='other@example.invalid'?c.other:null;if(!a)return Response.json({}, {status:401});const v='local_'+randomUUID();tokens.set(v,{a,sid:randomUUID()});return Response.json({success:true},{headers:{'set-cookie':cookieName+'='+v+'; Secure; HttpOnly'}})}
 if(url===issuerBase+'/get-session?disableCookieCache=true'){const v=tokens.get(o.headers.Cookie?.slice(cookieName.length+1));if(!v)return Response.json({}, {status:401});return Response.json({user:{id:v.a,emailVerified:true},session:{id:v.sid,userId:v.a,expiresAt:new Date(Date.now()+90000).toISOString()}},{headers:{'set-auth-jwt':jwt(v.a)}})}
 if(url===issuerBase+'/sign-out'){tokens.delete(o.headers.Cookie?.slice(cookieName.length+1));return Response.json({success:true})}throw Error('unapproved synthetic auth route');
};
const mod=n=>import(pathToFileURL(resolve(root,'scripts/gramsetu-commercial-payment',n)).href);
const {createNeonCommercialAuth}=await mod('neon-auth.mjs'),{createCommercialAuthProxy}=await mod('auth-proxy.mjs');
const cfg={baseUrl:issuerBase,issuer,audience:issuer,allowedOrigin:origin,cookieName,fetchImpl:authFetch},auth=createNeonCommercialAuth(cfg),proxy=createCommercialAuthProxy({...cfg,enabled:true,auth,limitRequest:async()=>({allowed:true})});
const routes={guest:[],private:[],operations:[],auth:['session','signin','logout'],payment:[],packet:[],aftercare:[],refundStatus:[]},raw=JSON.stringify({version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha:source,audience:'full_synthetic',reviewSha256:hash('independent synthetic mixed fixture'),routes,offerArtifacts:{}}),build={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha:source,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:hash(raw)};
const a={mode:'test',origin,sourceSha:source,routeManifestSha256:build.routeManifestSha256,overlaySha,reviewSha256:hash('independent review of exact controlled mixed fixture'),owner:c.owner,other:c.other,groupRequest:c.groupRequest,pickup:c.pickup,home:c.home,validUntilMs:Date.now()+270000};
const approval={version:'GS_RICH_MIXED_ATOMIC_TEST_V1',mode:'test',origin,sourceSha:source,routeManifestSha256:build.routeManifestSha256,reviewSha256:a.reviewSha256,overlaySha,publicKey:uiKey.publicKey.export({format:'jwk'}).x};
const json=(v,status=200)=>Response.json(v,{status}),req=(route,cookie,actor,body={})=>new Request(origin+route,{method:'POST',headers:{origin,'sec-fetch-site':'same-origin','content-type':'application/json','x-gramsetu-expected-actor':actor,cookie},body:JSON.stringify(body)});
let pending=Promise.resolve(),submits=0,reads=0,errors=[],unexpected=[];
function bridge(kind,args){const work=pending.then(async()=>{send({kind,...args});const v=await next();if(v.error)throw Error('native denied');return v.value});pending=work.catch(()=>{});return work}
const nativePort={admit:x=>bridge('admit',x),quote:x=>bridge('quote',x),submit:x=>{submits++;return bridge('submit',x)},read:x=>{reads++;return bridge('read',x)}};
const handler=createLocalMixedAtomicHandler({enabled:true,admission:a,privateKey:uiKey.privateKey,publicKey:uiKey.publicKey,auth,nativePort,loseAck:true});
assert.equal((await createLocalMixedAtomicHandler()()).status,503);
async function login(who){const r=await proxy(new Request(origin+'/api/gramsetu/auth/signin',{method:'POST',headers:{origin,'sec-fetch-site':'same-origin','content-type':'application/json'},body:JSON.stringify({email:who===c.owner?'owner@example.invalid':'other@example.invalid',password:'only_synthetic_local'})}));assert.equal(r.status,200);const cookie=r.headers.get('set-cookie').split(';')[0];const s=await auth.currentSession(req('/api/gramsetu/auth/session',cookie,who));assert(s&&s.userId===who);return {cookie,sid:s.sessionId};}
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.webmanifest':'application/manifest+json'};
async function dispatch(request){
 const u=new URL(request.url);assert.equal(u.origin,origin);
 if(u.pathname.startsWith('/api/gramsetu/auth/')){const v=await proxy(request);if(u.pathname.endsWith('/session')&&v.ok){const q=await v.json();return json({userId:q.userId,expiresAtMs:q.expiresAtMs});}return v}
 if(u.pathname.startsWith('/api/gramsetu/local-test/mixed-atomic/'))return handler(request);
 if(u.pathname.startsWith('/api/')){unexpected.push(u.pathname);return json({error:'denied'},403)}
 if(request.method!=='GET'||!u.pathname.startsWith('/gramsetu/marketplace/'))return new Response('',{status:404});
 const name=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';
 let bytes;
 if(name==='rich-city-shell.js')bytes=files['rich-city-shell.review.js'];
 else if(name==='rich-city-build.js')bytes=files['rich-city-build.review.js'].toString().replace(/^export const RICH_CITY_BUILD=null;$/m,'export const RICH_CITY_BUILD='+JSON.stringify(build)+';').replace(/^export const RICH_CITY_MIXED_ATOMIC_TEST_UI_BUILD=null;$/m,'export const RICH_CITY_MIXED_ATOMIC_TEST_UI_BUILD='+JSON.stringify(approval)+';');
 else if(name==='rich-mixed-bag-review.mjs'||name==='rich-mixed-atomic-test.mjs')bytes=files[name];
 else{if(!Object.hasOwn(manifest.files,name))return new Response('',{status:404});bytes=await readFile(resolve(closed,name));assert.equal(hash(bytes),manifest.files[name]);}
 return new Response(bytes,{headers:{'content-type':mime[extname(name)]||'application/octet-stream'}});
}
let browser,ctx,httpsServer,proxyServer;const sockets=new Set();const listen=s=>new Promise((res,rej)=>{s.once('error',rej);s.listen(0,'127.0.0.1',res)});
async function start(){
 const {createRichNodeHttpsIngress}=await mod('actor-runtime-review/review-rich-node-ingress/node-ingress.mjs');
 httpsServer=createHttps({key:await readFile(process.env.GS_LOCAL_TLS_KEY),cert:await readFile(process.env.GS_LOCAL_TLS_CERT)},createRichNodeHttpsIngress({enabled:true,origin,dispatch:async request=>{try{return await dispatch(request)}catch(e){errors.push(String(e.message));return json({error:'unavailable'},503)}}}));
 httpsServer.on('tlsClientError',(_e,s)=>s.destroy());await listen(httpsServer);proxyServer=createProxy((_q,r)=>{r.statusCode=403;r.end('closed')});
 proxyServer.on('connect',(request,client,head)=>{let target=null;const close=()=>{if(target&&!target.destroyed)target.destroy();if(!client.destroyed)client.destroy()};sockets.add(client);client.on('error',close);client.on('close',()=>{sockets.delete(client);if(target&&!target.destroyed)target.destroy()});client.setTimeout(30000,close);if(request.url!==new URL(origin).host+':443'){client.end('HTTP/1.1 403 Forbidden\r\n\r\n');return}
 target=tcpConnect(httpsServer.address().port,'127.0.0.1');sockets.add(target);target.on('error',close);target.on('close',()=>{sockets.delete(target);if(!client.destroyed)client.destroy()});target.setTimeout(30000,close);target.on('connect',()=>{if(client.destroyed){target.destroy();return}client.write('HTTP/1.1 200 Connection Established\r\n\r\n');if(head.length)target.write(head);client.pipe(target);target.pipe(client)})});
 proxyServer.on('clientError',(_e,s)=>s.destroy());await listen(proxyServer);
}
async function newContext(login,width){const x=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});const [name,value]=login.cookie.split('=');await x.addCookies([{name,value,url:origin,secure:true,httpOnly:true,sameSite:'Strict'}]);return x}
try{
 await start();const spki=(await readFile(process.env.GS_LOCAL_TLS_SPKI,'utf8')).trim();assert.match(spki,/^[A-Za-z0-9+/]{43}=$/);browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE,proxy:{server:'http://127.0.0.1:'+proxyServer.address().port},args:['--ignore-certificate-errors-spki-list='+spki,'--disable-background-networking']});
 const first=await login(c.owner);ctx=await newContext(first,1440);let page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'#/workspace/customer/cart');const section=page.locator('[data-rich-mixed-atomic-test]');await section.getByRole('button',{name:'केंद्र और घर का अलग दाम जाँचें'}).click();
 await section.locator('[data-mixed-atomic-line="HOME"]').waitFor();assert.match(await section.innerText(),/कुल टेस्ट भाव ₹62\.00/);assert.match(await section.innerText(),/कुल अलग शुल्क ₹7\.00/);
 const submit=section.getByRole('button',{name:'दोनों अलग टेस्ट ऑर्डर एक साथ दर्ज करें'});assert.equal(await submit.isDisabled(),true);await section.locator('[data-mixed-atomic-line="PICKUP"] input').check();assert.equal(await submit.isDisabled(),true);await section.locator('[data-mixed-atomic-line="HOME"] input').check();await submit.click();
 await section.locator('[data-mixed-atomic-unknown-id]').waitFor();assert.equal(await section.locator('[data-mixed-atomic-unknown-id]').getAttribute('data-mixed-atomic-unknown-id'),c.groupRequest);assert.equal(await submit.count(),0);assert.equal(submits,1);
 await ctx.close();const fresh=await login(c.owner);assert.notEqual(first.sid,fresh.sid);
 ctx=await newContext(fresh,390);page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'#/workspace/customer/orders');const read=page.locator('[data-rich-mixed-atomic-test]');await read.getByLabel('पहले भेजे मिश्रित थैले की पहचान').fill(c.groupRequest);await read.getByRole('button',{name:'सिर्फ सर्वर पर मिश्रित थैला जाँचें'}).click();await read.locator('[data-mixed-atomic-receipt]').waitFor();assert.match(await read.innerText(),/₹62\.00/);assert.match(await read.innerText(),/कोई भुगतान शुरू नहीं किया गया/);assert.equal(submits,1);await ctx.close();
 const other=await login(c.other);ctx=await newContext(other,390);page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'#/workspace/customer/orders');const foreign=page.locator('[data-rich-mixed-atomic-test]');await foreign.getByLabel('पहले भेजे मिश्रित थैले की पहचान').fill(c.groupRequest);await foreign.getByRole('button',{name:'सिर्फ सर्वर पर मिश्रित थैला जाँचें'}).click();await foreign.getByText('यह रिकॉर्ड नहीं मिला। ऑर्डर फिर न भेजें; मदद लें।',{exact:true}).waitFor();assert.equal(await foreign.locator('[data-mixed-atomic-receipt]').count(),0);assert.equal(submits,1);assert(reads>=2);await ctx.close();ctx=null;
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);send({kind:'result',submits,readSuccess:true,foreignDenied:true});
}catch(e){console.error('mixed browser failure',e.message);process.exitCode=1}finally{if(ctx)await ctx.close();if(browser)await browser.close();for(const s of sockets)s.destroy();if(proxyServer)await new Promise(r=>proxyServer.close(r));if(httpsServer)await new Promise(r=>httpsServer.close(r));}
