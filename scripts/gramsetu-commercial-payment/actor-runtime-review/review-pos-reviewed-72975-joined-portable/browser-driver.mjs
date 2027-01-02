/** Actual local HTTPS rich-shell review derivative -> typed Fetch -> native SQL.
 * Independent synthetic provider/issuer only. No remote network. */
import assert from 'node:assert/strict';
import {createServer as createHttps} from 'node:https';import {createServer as createProxy} from 'node:http';import {connect as tcpConnect} from 'node:net';
import {createHash,generateKeyPairSync,sign,randomUUID} from 'node:crypto';import {createInterface} from 'node:readline';import {readFile} from 'node:fs/promises';import {resolve,extname} from 'node:path';import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';
import {createLocalPosReviewedHandler} from './pos-reviewed-http.mjs';
const rl=createInterface({input:process.stdin})[Symbol.asyncIterator](),next=async()=>JSON.parse((await rl.next()).value),send=v=>process.stdout.write(JSON.stringify(v)+'\n'),c=await next();
const source='72975fa90604c6e550518d8f64f4971e88adb976',origin='https://gs-pos-reviewed.invalid',base=origin+'/gramsetu/marketplace/',root=resolve(process.env.GS_SOURCE_ROOT),closed=resolve(process.env.GS_CLOSED_ROOT),hash=x=>createHash('sha256').update(x).digest('hex'),require=createRequire(resolve(root,'gramsetu/marketplace/e2e/package.json')),{chromium}=require('playwright');
const rawManifest=await readFile(resolve(closed,'review-manifest.json'));assert.equal(hash(rawManifest),'23d9880cd9bf99dfc9dc12f34a92b9ec9db5a9bd5c8d2b3c3b83b117b5e09241');
const manifest=JSON.parse(rawManifest);assert.equal(manifest.source_sha,source);assert.equal(manifest.production_ready,false);assert.equal(manifest.deployable,false);assert.equal(Object.keys(manifest.files).length,150);
const overlayRaw=await readFile(new URL('./OVERLAY-PINS.json',import.meta.url)),overlay=JSON.parse(overlayRaw),overlaySha=hash(overlayRaw);assert.equal(overlay.baseSource,source);assert.equal(overlay.baseManifest,hash(rawManifest));assert.equal(overlay.productionReady,false);
for(const [k,v]of Object.entries(overlay.baseFiles))assert.equal(hash(await readFile(resolve(closed,k))),v);
const files={};for(const[k,v]of Object.entries(overlay.reviewOnlyFiles)){files[k]=await readFile(new URL('./'+k,import.meta.url));assert.equal(hash(files[k]),v)}
assert.match(files['rich-city-build.review.js'].toString(),/export const RICH_CITY_POS_REVIEW_UI_BUILD=null;/);
const provider=generateKeyPairSync('ed25519'),uiKey=generateKeyPairSync('ed25519'),tokens=new Map(),issuerBase='https://ep-pos-review-local.neonauth.us-east-1.aws.neon.tech/gramsetu/auth',issuer=new URL(issuerBase).origin,cookieName='__Secure-neon-auth.session_token';
const b64=x=>Buffer.from(x).toString('base64url');
function jwt(a){const now=Math.floor(Date.now()/1000),s=b64(JSON.stringify({alg:'EdDSA',kid:'local',typ:'JWT'}))+'.'+b64(JSON.stringify({iss:issuer,aud:issuer,sub:a,role:'authenticated',iat:now-1,exp:now+90}));return s+'.'+b64(sign(null,Buffer.from(s),provider.privateKey));}
const authFetch=async(url,o)=>{assert.equal(o.redirect,'error');assert.equal(o.cache,'no-store');
 if(url===issuerBase+'/.well-known/jwks.json')return Response.json({keys:[{...provider.publicKey.export({format:'jwk'}),kid:'local',alg:'EdDSA',use:'sig'}]});
 if(url===issuerBase+'/sign-in/email'){const a=JSON.parse(o.body).email==='ops@example.invalid'?c.ops:JSON.parse(o.body).email==='operator@example.invalid'?c.operator:JSON.parse(o.body).email==='other@example.invalid'?c.other:null;if(!a)return Response.json({}, {status:401});const v='local_'+randomUUID();tokens.set(v,{a,sid:randomUUID()});return Response.json({success:true},{headers:{'set-cookie':cookieName+'='+v+'; Secure; HttpOnly'}})}
 if(url===issuerBase+'/get-session?disableCookieCache=true'){const v=tokens.get(o.headers.Cookie?.slice(cookieName.length+1));if(!v)return Response.json({}, {status:401});return Response.json({user:{id:v.a,emailVerified:true},session:{id:v.sid,userId:v.a,expiresAt:new Date(Date.now()+90000).toISOString()}},{headers:{'set-auth-jwt':jwt(v.a)}})}
 if(url===issuerBase+'/sign-out'){tokens.delete(o.headers.Cookie?.slice(cookieName.length+1));return Response.json({success:true})}throw Error('unapproved synthetic auth route');
};
const mod=n=>import(pathToFileURL(resolve(root,'scripts/gramsetu-commercial-payment',n)).href);
const {createNeonCommercialAuth}=await mod('neon-auth.mjs'),{createCommercialAuthProxy}=await mod('auth-proxy.mjs');
const cfg={baseUrl:issuerBase,issuer,audience:issuer,allowedOrigin:origin,cookieName,fetchImpl:authFetch},auth=createNeonCommercialAuth(cfg),proxy=createCommercialAuthProxy({...cfg,enabled:true,auth,limitRequest:async()=>({allowed:true})});
const routes={guest:[],private:[],operations:[],auth:['session','signin','logout'],payment:[],packet:[],aftercare:[],refundStatus:[]},raw=JSON.stringify({version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha:source,audience:'full_synthetic',reviewSha256:hash('independent synthetic mixed fixture'),routes,offerArtifacts:{}}),build={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha:source,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:hash(raw)};
const a={mode:'test',origin,sourceSha:source,routeManifestSha256:build.routeManifestSha256,reviewSha256:hash('independent POS review '+overlaySha),ops:c.ops,operator:c.operator,other:c.other,packetId:c.packetId,allotmentId:c.allotmentId,validUntilMs:c.validUntilMs};
const approval={version:'GS_POS_REVIEW_UI_V1',mode:'test',origin,sourceSha:source,routeManifestSha256:build.routeManifestSha256,reviewSha256:a.reviewSha256,publicKey:Buffer.from(uiKey.publicKey.export({format:'jwk'}).x,'base64url').toString('hex')};
const json=(v,status=200)=>Response.json(v,{status}),req=(route,cookie,actor,body={})=>new Request(origin+route,{method:'POST',headers:{origin,'sec-fetch-site':'same-origin','content-type':'application/json','x-gramsetu-expected-actor':actor,cookie},body:JSON.stringify(body)});
let pending=Promise.resolve(),closes=0,reads=0,errors=[],unexpected=[];
function bridge(kind,args){const work=pending.then(async()=>{send({kind,...args});const v=await next();if(v.error)throw Error('native denied');return v.value});pending=work.catch(()=>{});return work}
const nativePort={admit:x=>bridge('admit',x),list:x=>{reads++;return bridge('list',x)},close:x=>{closes++;return bridge('close',x)}};
const handler=createLocalPosReviewedHandler({enabled:true,a,key:uiKey.privateKey,publicKey:uiKey.publicKey,auth,nativePort});
assert.equal((await createLocalPosReviewedHandler()()).status,503);
async function login(who){const r=await proxy(new Request(origin+'/api/gramsetu/auth/signin',{method:'POST',headers:{origin,'sec-fetch-site':'same-origin','content-type':'application/json'},body:JSON.stringify({email:who===c.ops?'ops@example.invalid':who===c.operator?'operator@example.invalid':'other@example.invalid',password:'only_synthetic_local'})}));assert.equal(r.status,200);const cookie=r.headers.get('set-cookie').split(';')[0];const s=await auth.currentSession(req('/api/gramsetu/auth/session',cookie,who));assert(s&&s.userId===who);return {cookie,sid:s.sessionId};}
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.webmanifest':'application/manifest+json'};
async function dispatch(request){
 const u=new URL(request.url);assert.equal(u.origin,origin);
 if(u.pathname.startsWith('/api/gramsetu/auth/')){const v=await proxy(request);if(u.pathname.endsWith('/session')&&v.ok){const q=await v.json();return json({userId:q.userId,expiresAtMs:q.expiresAtMs});}return v}
 if(u.pathname.startsWith('/api/gramsetu/local-test/pos-reviewed/'))return handler(request);
 if(u.pathname.startsWith('/api/')){unexpected.push(u.pathname);return json({error:'denied'},403)}
 if(request.method!=='GET'||!u.pathname.startsWith('/gramsetu/marketplace/'))return new Response('',{status:404});
 const name=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';
 let bytes;
 if(name==='rich-city-shell.js')bytes=files['rich-city-shell.review.js'];
 else if(name==='rich-city-build.js')bytes=files['rich-city-build.review.js'].toString().replace(/^export const RICH_CITY_BUILD=null;$/m,'export const RICH_CITY_BUILD='+JSON.stringify(build)+';').replace(/^export const RICH_CITY_POS_REVIEW_UI_BUILD=null;$/m,'export const RICH_CITY_POS_REVIEW_UI_BUILD='+JSON.stringify(approval)+';');
 else if(name==='rich-pos-reviewed-client.mjs')bytes=files[name];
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
 const op=await login(c.operator);ctx=await newContext(op,1440);let p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base+'#/workspace/franchise/operations');let section=p.locator('[data-rich-pos-reviewed]');await section.getByText('वर्तमान जाँचा टेस्ट रिकॉर्ड सत्यापित है।').waitFor();assert.equal(await section.getByRole('button',{name:'एक बार टेस्ट मिलान दर्ज करें'}).count(),0);await ctx.close();
 const other=await login(c.other);ctx=await newContext(other,390);p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base+'#/workspace/franchise/operations');section=p.locator('[data-rich-pos-reviewed]');await section.getByText('कोई अधिकृत टेस्ट रिकॉर्ड नहीं।').waitFor();assert.equal(await section.getByRole('button',{name:'एक बार टेस्ट मिलान दर्ज करें'}).count(),0);await ctx.close();
 const first=await login(c.ops);ctx=await newContext(first,1440);p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base+'#/workspace/ops/verification');section=p.locator('[data-rich-pos-reviewed]');await section.getByText('समीक्षित बचे पैक: 1').waitFor();assert.equal(await section.locator('input:not([type=checkbox])').count(),0);await section.getByRole('checkbox').check();await section.getByRole('button',{name:'एक बार टेस्ट मिलान दर्ज करें'}).click();await section.getByText('नतीजा अज्ञात',{exact:false}).waitFor();assert.equal(closes,1);assert.equal(await section.getByRole('button',{name:'टेस्ट POS फिर देखें'}).isDisabled(),true);assert.equal(await section.getByRole('button',{name:'एक बार टेस्ट मिलान दर्ज करें'}).count(),0);await ctx.close();
 const fresh=await login(c.ops);assert.notEqual(fresh.sid,first.sid);ctx=await newContext(fresh,390);p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base+'#/workspace/ops/verification');section=p.locator('[data-rich-pos-reviewed]');await section.getByText('टेस्ट मिलान बंद',{exact:true}).waitFor();assert.equal(await section.getByRole('button',{name:'एक बार टेस्ट मिलान दर्ज करें'}).count(),0);assert.equal(closes,1);await ctx.close();ctx=null;
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);send({kind:'result',closes,reads,freshRead:true,foreignDenied:true});
}catch(e){console.error('reviewed POS browser failure',e.message);process.exitCode=1}finally{if(ctx)await ctx.close();if(browser)await browser.close();for(const s of sockets)s.destroy();if(proxyServer)await new Promise(r=>proxyServer.close(r));if(httpsServer)await new Promise(r=>httpsServer.close(r));}
