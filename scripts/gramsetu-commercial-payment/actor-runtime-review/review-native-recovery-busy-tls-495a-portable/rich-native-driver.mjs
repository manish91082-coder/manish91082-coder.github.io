/** Detached local exact-current browser + actual canonical PGlite fixture.
 * No actual host/provider/merchant credential or network. */
import assert from 'node:assert/strict';
import {createServer as createHttps} from 'node:https';
import {createServer as createProxy} from 'node:http';
import {connect as tcpConnect} from 'node:net';
import {createHash,generateKeyPairSync,sign,verify,randomUUID} from 'node:crypto';
import {createInterface} from 'node:readline';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import entry,{RECOVERY_SCOPE,createLocalRequestRecovery} from './native-request-recovery-current.mjs';
const lineInput=createInterface({input:process.stdin}),rl=lineInput[Symbol.asyncIterator](),next=async()=>JSON.parse((await rl.next()).value),send=x=>process.stdout.write(JSON.stringify(x)+'\n');
const c=await next(),root=resolve(process.env.GS_SOURCE_ROOT),market=resolve(root,'gramsetu/marketplace'),require=createRequire(resolve(market,'e2e/package.json')),{chromium}=require('playwright');
const origin=RECOVERY_SCOPE.origin,sourceSha=RECOVERY_SCOPE.sourceSha,base=origin+'/gramsetu/marketplace/',route=RECOVERY_SCOPE.route,owner=c.owner,other=c.other;
const hash=x=>createHash('sha256').update(x).digest('hex'),b64=x=>Buffer.from(x).toString('base64url'),canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x!==null&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const exact=(v,k)=>v&&Object.keys(v).sort().join('|')===[...k].sort().join('|'),delay=ms=>new Promise(r=>setTimeout(r,ms));
const sourcePins=new Map((await readFile(new URL('./exact-marketplace-source.sha256',import.meta.url),'utf8')).trim().split('\n').map(l=>[l.slice(66).replace(/^\.\//,''),l.slice(0,64)]));
const closedRoot=resolve(process.env.GS_CLOSED_ROOT),manifestRaw=await readFile(resolve(closedRoot,'review-manifest.json'));assert.equal(hash(manifestRaw),'579fa71f322de678d8e91db960f4c3a2c03b230aeaf0e0e2022d437f93ad8d03');const closedManifest=JSON.parse(manifestRaw);assert.equal(closedManifest.source_sha,sourceSha);assert.equal(closedManifest.production_ready,false);assert.equal(closedManifest.deployable,false);assert.equal(Object.keys(closedManifest.files).length,145);
for(const [name,h] of Object.entries(closedManifest.source_files))assert.equal(sourcePins.get(name),h,'closed archive must match exact source '+name);
async function sourceFile(name){assert(Object.hasOwn(closedManifest.files,name),'asset not in exact closed manifest '+name);const bytes=await readFile(resolve(closedRoot,name));assert.equal(hash(bytes),closedManifest.files[name]);if(name==='city-commercial-buyer.js'&&process.env.GS_RECOVERY_FIX_BUYER_OVERLAY){const patched=await readFile(process.env.GS_RECOVERY_FIX_BUYER_OVERLAY);assert.equal(hash(patched),'59b76629c2115275274787767efdd859e3a6287d73826f652961ff0319432e3a');return patched;}return bytes;}
const tech=generateKeyPairSync('ed25519'),ops=generateKeyPairSync('ed25519'),provider=generateKeyPairSync('ed25519'),reviewerSession=randomUUID(),now=Date.now(),p={version:'GS_PICKUP_REQUEST_REVIEW_V1',mode:'local_test',...RECOVERY_SCOPE,profileSha:c.profileSha,reviewerSession,epoch:1,issuedAtMs:now-100,expiresAtMs:now+240000},leaseMessage=Buffer.from('GS-PICKUP-REQUEST-REVIEW-v1|'+hash(canonical(p))),lease=b64(JSON.stringify(p))+'.'+b64(sign(null,leaseMessage,tech.privateKey))+'.'+b64(sign(null,leaseMessage,ops.privateKey));
let revoked=false,rotate=false,rotateCount=0,expired=false,verified=true,paymentRevoked=false;
const tokens=new Map(),issuer=new URL(RECOVERY_SCOPE.issuer).origin,cookieName='__Secure-neon-auth.session_token';
const jwt=a=>{const n=Math.floor(Date.now()/1000),s=b64(JSON.stringify({alg:'EdDSA',kid:'local',typ:'JWT'}))+'.'+b64(JSON.stringify({iss:issuer,aud:issuer,sub:a,role:'authenticated',iat:n-1,exp:expired?n-1:n+90}));return s+'.'+b64(sign(null,Buffer.from(s),provider.privateKey))};
const authFetch=async(url,o)=>{assert.equal(o.redirect,'error');assert.equal(o.cache,'no-store');const b=RECOVERY_SCOPE.issuer;
 if(url===b+'/.well-known/jwks.json')return Response.json({keys:[{...provider.publicKey.export({format:'jwk'}),kid:'local',alg:'EdDSA',use:'sig'}]});
 if(url===b+'/sign-in/email'){const email=JSON.parse(o.body).email,a=email==='owner@example.invalid'?owner:email==='other@example.invalid'?other:null;if(!a)return Response.json({}, {status:401});const token='local_'+randomUUID(),sid=randomUUID();tokens.set(token,{a,sid});return Response.json({success:true},{headers:{'set-cookie':cookieName+'='+token+'; Secure; HttpOnly'}});}
 if(url===b+'/get-session?disableCookieCache=true'){const v=tokens.get(o.headers.Cookie?.slice(cookieName.length+1));if(!v)return Response.json({}, {status:401});const id=rotate&&++rotateCount>=2?randomUUID():v.sid;return Response.json({user:{id:v.a,emailVerified:verified},session:{id,userId:v.a,expiresAt:new Date(Date.now()+90000).toISOString()}},{headers:{'set-auth-jwt':jwt(v.a)}});}
 if(url===b+'/sign-out'){tokens.delete(o.headers.Cookie?.slice(cookieName.length+1));return Response.json({success:true});}throw Error('unapproved auth path');
};
const mod=async name=>import(pathToFileURL(resolve(root,'scripts/gramsetu-commercial-payment',name)).href);
const {createNeonCommercialAuth}=await mod('neon-auth.mjs'),{createCommercialAuthProxy}=await mod('auth-proxy.mjs'),{createCommercialPaymentHandler}=await mod('runtime.mjs'),{createCommercialPostgresLedgerPort}=await mod('postgres-port.mjs');
const cfg={baseUrl:RECOVERY_SCOPE.issuer,issuer,audience:issuer,allowedOrigin:origin,cookieName,fetchImpl:authFetch},auth=createNeonCommercialAuth(cfg),proxy=createCommercialAuthProxy({...cfg,enabled:true,auth,limitRequest:async()=>({allowed:true})});
const currentLease=async l=>!revoked&&l.epoch===1&&l.reviewerSession===reviewerSession;
let pendingBridge=Promise.resolve();function bridge(msg){const task=pendingBridge.then(async()=>{send(msg);const v=await next();if(v.error)throw Object.assign(Error('native denied'),{code:v.error});return v.value;});pendingBridge=task.catch(()=>{});return task}
const recover=await createLocalRequestRecovery({sourceRoot:root,profile:c.profile,profileSha:c.profileSha,proofKey:Buffer.from(c.recoveryKey,'hex'),reviewerKeys:{TECH:tech.publicKey,OPS:ops.publicKey},currentLease,authFetch,connect:async()=>({query:async(sql,args=[])=>({rows:[{value:await bridge({kind:'recovery-sql',sql,args})}]}),dispose:()=>bridge({kind:'recovery-dispose'})})});
const store=createCommercialPostgresLedgerPort({runCommitted:async(sql,args)=>({rows:[{value:await bridge({kind:'payment-sql',sql,args})}]})});
let providerPosts=0,paymentStarts=0,submitCalls=0,recoveryCalls=0,orderId,requestId,wrongAmount=false,errors=[],unexpected=[],bodyReads=0;
const handler=createCommercialPaymentHandler({enabled:true,config:{mode:'test',allowTest:true,keyId:'rzp_test_LOCALV58QA',keySecret:'only-local-fixture-secret-not-provider',webhookSecret:'only-local-fixture-webhook-not-provider',accountId:c.account},store,allowedOrigin:origin,principalMode:'same_origin_server',currentSession:auth.currentSession,limitRequest:async()=>({allowed:true}),authorizeBuyer:async({userId,sessionSha256,orderId,operation})=>paymentRevoked?null:bridge({kind:'payment-proof',actor:userId,sid:sessionSha256,order:orderId,op:operation}),fetchImpl:async(url,opts)=>{assert.equal(opts.method,'POST');assert.equal(new URL(url).pathname,'/v1/orders');assert.equal(++providerPosts,1);const a=JSON.parse(opts.body);assert.equal(a.amount,3000);return Response.json({entity:'order',id:'order_LOCALV58QA',status:'created',amount:a.amount,amount_due:a.amount,amount_paid:0,currency:'INR',receipt:a.receipt,partial_payment:false});}});
const routes={guest:['list_city_commercial_pickup_offers'],private:['list_my_city_commercial_pickup_slots','read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup','list_my_city_commercial_orders'],operations:[],auth:['session','signin','logout'],payment:['session','checkout','status'],packet:[],aftercare:[],refundStatus:[]};
const T='pickup offer and returns',H=hash(T);assert.equal(H,c.quote.terms_sha256);
const raw=JSON.stringify({version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:hash('current local typed browser review'),routes,offerArtifacts:{[c.scope]:{revision:c.offer.revision,sha256:H}}}),build={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:hash(raw)};
const uiTech=generateKeyPairSync('ed25519'),uiOps=generateKeyPairSync('ed25519'),uiP={version:'GS_RICH_PICKUP_REQUEST_RECOVERY_UI_V1',mode:'test',origin,sourceSha,routeManifestSha256:build.routeManifestSha256,reviewSha256:hash('local separate exact request readback admission'),actor:owner,route,issuedAtMs:now-100,expiresAtMs:now+240000,reviewerKeys:{TECH:uiTech.publicKey.export({format:'jwk'}).x,OPS:uiOps.publicKey.export({format:'jwk'}).x}},m=Buffer.from('GS-RICH-PICKUP-RECOVERY-UI-v1|'+hash(canonical(uiP))),ui={...uiP,signatures:{TECH:b64(sign(null,m,uiTech.privateKey)),OPS:b64(sign(null,m,uiOps.privateKey))}},payUi={version:'GS_RICH_LOCAL_TEST_PAYMENT_UI_V1',mode:'test',sourceSha,origin,routeManifestSha256:build.routeManifestSha256,reviewSha256:hash('local typed actual payment test review')};
const json=(v,status=200)=>Response.json(v,{status}),req=(path,cookie,actor,body={})=>new Request(origin+path,{method:'POST',headers:{origin,'sec-fetch-site':'same-origin','content-type':'application/json','x-gramsetu-expected-actor':actor,cookie:'__Host-gs-recovery='+lease+'; '+cookie},body:JSON.stringify(body)});
async function login(who){const r=await proxy(new Request(origin+'/api/gramsetu/auth/signin',{method:'POST',headers:{origin,'sec-fetch-site':'same-origin','content-type':'application/json'},body:JSON.stringify({email:who===owner?'owner@example.invalid':'other@example.invalid',password:'only_synthetic'})}));assert.equal(r.status,200);const cookie=r.headers.get('set-cookie').split(';')[0];const s=await auth.currentSession(req('/api/gramsetu/auth/session',cookie,who));assert.equal(s.userId,who);return{cookie,sid:hash(s.sessionId),who}}
async function principal(request){const s=await auth.currentSession(request);assert(s&&s.userId===request.headers.get('x-gramsetu-expected-actor')&&[owner,other].includes(s.userId));return s}
async function api(request){
 const u=new URL(request.url),path=u.pathname;if(request.method!=='POST'||u.origin!==origin||u.search)return json({error:'denied'},403);
 if(path.startsWith('/api/gramsetu/auth/')){
 const v=await proxy(request);if(path.endsWith('/session')&&v.ok){const q=await v.json();return json({userId:q.userId,expiresAtMs:q.expiresAtMs});}return v;
 }
 if(path===route){recoveryCalls++;const v=await recover.fetch(request);console.error('LOCAL_RECOVERY_BROWSER_TRACE',JSON.stringify({status:v.status,originMatches:request.headers.get('origin')===origin,fetchSite:request.headers.get('sec-fetch-site'),expectedActorPresent:!!request.headers.get('x-gramsetu-expected-actor'),cookiePresent:!!request.headers.get('cookie'),contentType:request.headers.get('content-type'),hasForwarded:request.headers.has('forwarded'),hostMatches:!request.headers.has('host')||request.headers.get('host')===new URL(request.url).host}));return v}
 if(path.startsWith('/api/gramsetu/payment/')){
  if(path.endsWith('/checkout')||path.endsWith('/webhook'))return json({error:'not_found'},404);
  const r=await handler(request);
  if(path.endsWith('/session')){paymentStarts++;assert.equal(paymentStarts,1);assert.equal(r.status,200);assert.equal((await r.json()).checkout.amountMinor,3000);return json({error:'payment_unavailable'},503);}
  if(wrongAmount&&r.ok){wrongAmount=false;const v=await r.json();assert.equal(v.amountMinor,3000);return json({...v,amountMinor:3001});}
  return r;
 }
 const a=await request.json();if(path==='/api/gramsetu/rpc/guest/list_city_commercial_pickup_offers'){assert.equal(a.p_pin,'456001');return json({value:[c.offer]})}
 if(path.startsWith('/api/gramsetu/rpc/private/')){
  let s;try{s=await principal(request)}catch{return json({error:'authentication_required'},401)}
  const name=path.split('/').at(-1),sid=hash(s.sessionId);
  if(name==='list_my_city_commercial_pickup_slots'){assert.equal(a.p_scope,c.scope);return json({value:[{slot_id:c.slot,opens_at:c.quote.opens_at,closes_at:c.quote.closes_at}]})}
  if(!['read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup','list_my_city_commercial_orders'].includes(name))return json({error:'denied'},403);
  try{
   const v=await bridge({kind:'core',name,args:a,actor:s.userId,sid});
   if(name==='submit_my_city_commercial_pickup'){submitCalls++;assert.equal(submitCalls,1);requestId=a.p_request_id;orderId=v;assert.match(orderId,/^[a-f0-9-]{36}$/);return json({code:'OUTCOME_UNKNOWN_READBACK_REQUIRED'},503);}
   const fresh=await principal(request);assert.equal(fresh.sessionId,s.sessionId);return json({value:v});
  }catch{return json({error:'denied'},403);}
 }
 unexpected.push(path);return json({error:'denied'},403);
}
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.webmanifest':'application/manifest+json'};
let browser,ctx,httpsServer,proxyServer;const tunnelSockets=new Set();
const listenLocal=s=>new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',resolve)});
async function dispatchLocal(request){
 const u=new URL(request.url);assert.equal(u.origin,origin);
 if(u.pathname.startsWith('/api/'))return api(request);
 if(request.method!=='GET')return json({error:'denied'},403);
 if(u.pathname==='/gramsetu/marketplace/commercial-artifacts/'+H+'.txt')return new Response(T,{headers:{'content-type':'text/plain; charset=utf-8'}});
 if(!u.pathname.startsWith('/gramsetu/marketplace/'))return new Response('',{status:404});
 const name=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';if(!Object.hasOwn(closedManifest.files,name))return new Response('',{status:404});
 let bytes=await sourceFile(name);
 if(name==='rich-city-build.js'){const src=bytes.toString();assert(src.includes('RICH_CITY_BUILD=null;')&&src.includes('RICH_CITY_PICKUP_REQUEST_RECOVERY_UI_BUILD=null;')&&src.includes('RICH_CITY_LOCAL_TEST_PAYMENT_UI_BUILD=null;'));bytes=src.replace(/^export const RICH_CITY_BUILD=null;$/m,'export const RICH_CITY_BUILD='+JSON.stringify(build)+';').replace(/^export const RICH_CITY_PICKUP_REQUEST_RECOVERY_UI_BUILD=null;$/m,'export const RICH_CITY_PICKUP_REQUEST_RECOVERY_UI_BUILD='+JSON.stringify(ui)+';').replace(/^export const RICH_CITY_LOCAL_TEST_PAYMENT_UI_BUILD=null;$/m,'export const RICH_CITY_LOCAL_TEST_PAYMENT_UI_BUILD='+JSON.stringify(payUi)+';')}
 return new Response(bytes,{headers:{'content-type':mime[extname(name)]||'application/octet-stream'}});
}
async function startLoopback(){
 // Exact existing reviewed HTTPS ingress; no forged request metadata.
 const {createRichNodeHttpsIngress}=await mod('actor-runtime-review/review-rich-node-ingress/node-ingress.mjs');
 httpsServer=createHttps({key:await readFile(process.env.GS_LOCAL_TLS_KEY),cert:await readFile(process.env.GS_LOCAL_TLS_CERT)},createRichNodeHttpsIngress({enabled:true,origin,dispatch:async req=>{try{return await dispatchLocal(req)}catch(e){errors.push(String(e.message));return json({error:'unavailable'},503)}}}));
 httpsServer.on('tlsClientError',(_e,s)=>s.destroy());await listenLocal(httpsServer);
 proxyServer=createProxy((_q,r)=>{r.statusCode=403;r.end('closed')});
 proxyServer.on('connect',(req,client,head)=>{
  let target=null;const close=()=>{if(target&&!target.destroyed)target.destroy();if(!client.destroyed)client.destroy()};
  tunnelSockets.add(client);client.on('error',close);client.on('close',()=>{tunnelSockets.delete(client);if(target&&!target.destroyed)target.destroy()});client.setTimeout(30000,close);
  // Only exact local test authority; never connect to an external DNS name.
  if(req.url!==new URL(origin).host+':443'){client.end('HTTP/1.1 403 Forbidden\r\n\r\n');return}
  target=tcpConnect(httpsServer.address().port,'127.0.0.1');tunnelSockets.add(target);target.on('error',close);target.on('close',()=>{tunnelSockets.delete(target);if(!client.destroyed)client.destroy()});target.setTimeout(30000,close);
  target.on('connect',()=>{if(client.destroyed){target.destroy();return}client.write('HTTP/1.1 200 Connection Established\r\n\r\n');if(head.length)target.write(head);client.pipe(target);target.pipe(client)});
 });
 proxyServer.on('clientError',(_e,s)=>s.destroy());await listenLocal(proxyServer);
}
async function newContext(loginResult,width=1440){
 const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});const [name,value]=loginResult.cookie.split('=');
 await cx.addCookies([{name,value,url:origin,secure:true,httpOnly:true,sameSite:'Strict'},{name:'__Host-gs-recovery',value:lease,url:origin,secure:true,httpOnly:true,sameSite:'Strict'}]);return cx;
}
try{
 assert.equal((await entry.fetch(req(route,'',owner,{requestId:randomUUID()}))).status,503);
 await startLoopback();const spki=(await readFile(process.env.GS_LOCAL_TLS_SPKI,'utf8')).trim();assert(/^[A-Za-z0-9+/]{43}=$/.test(spki));browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE,proxy:{server:'http://127.0.0.1:'+proxyServer.address().port},args:['--ignore-certificate-errors-spki-list='+spki,'--disable-background-networking']});const first=await login(owner);ctx=await newContext(first);let page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'#/commercial-city');await page.getByLabel('अपना पिन कोड').fill('456001');await page.getByRole('button',{name:'सामान खोजें'}).click();await page.getByText(c.offer.product_name,{exact:true}).waitFor();await page.getByRole('button',{name:'थैले में जोड़ें'}).click();await page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}).click();await page.getByText(T).waitFor();await page.getByRole('checkbox').check();await page.getByRole('button',{name:'ऑर्डर भेजें'}).click();
 await page.getByText('ऑर्डर की स्थिति अभी स्पष्ट नहीं है। वही अनुरोध दोबारा न भेजें; पहले उसकी अलग सर्वर पुष्टि जाँचें।').waitFor();assert.equal(submitCalls,1);assert.equal(await page.locator('[data-pickup-unknown-request]').textContent(),'अनुरोध पहचान · '+requestId);assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).isDisabled(),true);
 await ctx.close();const fresh=await login(owner);assert.notEqual(fresh.sid,first.sid);await bridge({kind:'admit',actor:owner,sid:fresh.sid,request:requestId});const pre=await recover.fetch(req(route,fresh.cookie,owner,{requestId}));console.error('LOCAL_RECOVERY_DIRECT_TRACE',pre.status);assert.equal(pre.status,200);const preValue=await pre.json();assert.equal(preValue.status,'FOUND');assert.equal(preValue.orderId,orderId);
 ctx=await newContext(fresh,390);page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'#/workspace/customer/orders');const manual=page.getByLabel('पहले भेजे अनुरोध की पहचान');await manual.waitFor();await manual.fill(requestId);await page.getByRole('button',{name:'सिर्फ अनुरोध की सर्वर पुष्टि जाँचें'}).click();await page.locator('[data-pickup-recovered-order]').waitFor();assert.equal(await page.locator('[data-pickup-recovered-order]').textContent(),'ऑर्डर पहचान · '+orderId);assert.equal(await page.locator('[data-commercial-proof]').count(),0);assert.equal(submitCalls,1);
 const outsider=await login(other);await bridge({kind:'admit',actor:other,sid:outsider.sid,request:requestId});const foreign=await recover.fetch(req(route,outsider.cookie,other,{requestId}));assert.equal(foreign.status,200);assert.deepEqual(await foreign.json(),{status:'NO_MATCH',requestId,retryAllowed:false});assert.equal((await recover.fetch(req(route,fresh.cookie,other,{requestId}))).status,403);
 rotate=true;rotateCount=0;assert.equal((await recover.fetch(req(route,fresh.cookie,owner,{requestId}))).status,403);rotate=false;
 await bridge({kind:'revoke',actor:owner,sid:fresh.sid,request:requestId});assert.equal((await recover.fetch(req(route,fresh.cookie,owner,{requestId}))).status,403);
 await bridge({kind:'accept',order:orderId});await page.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();const card=page.locator('[data-commercial-order="'+orderId+'"]'),pay=card.getByRole('button',{name:'सुरक्षित भुगतान खोलें'}),read=card.getByRole('button',{name:'सिर्फ भुगतान की सर्वर स्थिति जाँचें'}),box=card.locator('[data-city-payment-state]');await pay.waitFor();await pay.click();await box.getByText(/भुगतान की स्थिति अभी स्पष्ट नहीं है/).waitFor();assert.equal(await pay.count(),0);assert.equal(paymentStarts,1);
 async function readStatus(text){const got=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/gramsetu/payment/status');await Promise.all([got,read.click()]);await box.getByText(text).waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('[data-city-payment-state] button')].some(b=>b.textContent==='सिर्फ भुगतान की सर्वर स्थिति जाँचें'&&!b.disabled))}
 await readStatus(/सर्वर पुष्टि: पुष्टि बाकी/);wrongAmount=true;await readStatus(/पक्की पुष्टि नहीं मिली/);assert.equal(await pay.count(),0);
 const denied=await handler(req('/api/gramsetu/payment/status',outsider.cookie,other,{orderId}));assert([401,404].includes(denied.status));rotate=true;rotateCount=0;assert([401,404,503].includes((await handler(req('/api/gramsetu/payment/status',fresh.cookie,owner,{orderId}))).status));rotate=false;paymentRevoked=true;assert.equal((await handler(req('/api/gramsetu/payment/status',fresh.cookie,owner,{orderId}))).status,404);paymentRevoked=false;
 await bridge({kind:'capture',order:orderId});await readStatus(/सर्वर पुष्टि: सर्वर ने प्राप्त बताया/);assert.equal(await pay.count(),0);assert.equal(paymentStarts,1);assert.equal(providerPosts,1);assert.equal(submitCalls,1);
 await page.reload();await card.waitFor();await card.getByText('भुगतान: प्राप्त').waitFor();assert.equal(await pay.count(),0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);send({kind:'result',submitCalls,paymentStarts,recoveryCalls});console.error('PASS current original rich browser exact source + local signed fresh sessions: one canonical order unknown ack, request-only readback; one canonical payment claim and verified synthetic capture, status-only after lost acknowledgement; foreign/amount/session/revocation denial');
}catch(e){console.error(String(e.stack).split('\n').slice(0,5).join('\n'));console.error('bounded route errors',JSON.stringify(errors));send({kind:'failure'});process.exitCode=1}
finally{if(ctx)await ctx.close();if(browser)await browser.close();for(const s of tunnelSockets)s.destroy();if(proxyServer)proxyServer.close();if(httpsServer)httpsServer.close();lineInput.close();process.stdin.pause();}
