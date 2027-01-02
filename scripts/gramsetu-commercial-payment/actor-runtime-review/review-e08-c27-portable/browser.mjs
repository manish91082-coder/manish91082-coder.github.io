import assert from 'node:assert/strict';
import {readFile,realpath,stat} from 'node:fs/promises';
import {createHash,randomUUID,generateKeyPairSync,sign} from 'node:crypto';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';import {createInterface} from 'node:readline';import {fileURLToPath} from 'node:url';import {basename,dirname,isAbsolute} from 'node:path';
import {createSyntheticManagedSession} from './managed-synthetic-session.mjs';
import {createCenterCashTypedHandler,approvalMessage,validateActivation} from './typed-http.mjs';
const modulePath=process.env.GS_PLAYWRIGHT_MODULE;assert(modulePath&&isAbsolute(modulePath),'explicit GS_PLAYWRIGHT_MODULE required: absolute reviewed playwright/package.json');
const manifest=await realpath(modulePath);assert.equal(basename(manifest),'package.json');const manifestData=JSON.parse(await readFile(manifest,'utf8'));assert.equal(manifestData.name,'playwright');assert.equal(manifestData.version,'1.56.1');
const require=createRequire(manifest);assert.equal(await realpath(require.resolve('playwright/package.json')),manifest);const {chromium}=require(dirname(manifest));
const executable=process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE;assert(executable&&isAbsolute(executable),'explicit reviewed Chromium executable required');assert((await stat(await realpath(executable))).isFile());
const P=new URL('./source/gramsetu/marketplace/',import.meta.url);
const proc=spawn('python3',['-u',fileURLToPath(new URL('./source/scripts/gramsetu-commercial-payment/actor-runtime-review/review-0254-browser/native.py',import.meta.url))],{env:process.env,stdio:['pipe','pipe','inherit']});
const iter=createInterface({input:proc.stdout})[Symbol.asyncIterator]();const line=async()=>{const x=await iter.next();assert(!x.done,'native ended');return JSON.parse(x.value)};const send=async x=>{proc.stdin.write(JSON.stringify(x)+'\n');return line()};
const browser=await chromium.launch({headless:true,executablePath:executable});
const origin='https://gramsetu-center-cash-fixture.invalid',sourceSha='c27ff918b2b34c17dae3c031d73fb3840ea9b86b',profileSha='7'.repeat(64);
const routeManifestJson=JSON.stringify({version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V4',mode:'test',origin,sourceSha,audience:'controlled_review',reviewSha256:'9'.repeat(64),routes:{guest:[],private:[],operations:[],auth:['session'],payment:[]},offerArtifacts:{}});
const cfg={enabled:true,rpcMode:'same_origin_village_city_v4',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson,routeManifestSha256:createHash('sha256').update(routeManifestJson).digest('hex')};
const html=`<!doctype html><html lang="hi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><main id="panel"></main><script type="module">
import {mountCityCommercialCenterCash} from '/center-cash-reviewed-ui.js';import {createTypedCashRichBinding} from '/typed-rich-binding.mjs';
let mounted;const b=await createTypedCashRichBinding({config:${JSON.stringify(cfg)},origin:location.origin,onClearPrivate:()=>{mounted?.dispose();document.querySelector('#panel').replaceChildren();}});
window.mountCash=async(role,tab)=>{mounted?.dispose();const v=await b.bind();if(v.config.centerCashTestEnabled!==true)throw Error('cash closed');mounted=mountCityCommercialCenterCash(document.querySelector('#panel'),role,tab,v.config);};
</script></html>`;
const files=new Map([...await Promise.all(['rich-shell-binding-v4.mjs','village-city-browser-bridge-v4.mjs','route-inventory.mjs','route-arg-shapes.mjs','ops-route-arg-shapes-0212.mjs'].map(async n=>['/'+n,await readFile(new URL(n,P))])),...await Promise.all(['center-cash-reviewed-ui.js','typed-rich-binding.mjs'].map(async n=>['/'+n,await readFile(new URL(n,import.meta.url))]))]);
let activation,reviewers,binding,done=false,count=0;
const expected={sourceSha,origin,deploymentId:'detached-c27-e08-typed',profileSha};
try{
 let frame=await line();
 while(frame.stage){
  const stage=frame.stage,{actor,role}=stage;count++;const calls=[];let commitLoss=role==='BUYER'&&stage.method!=='receipt',managed=createSyntheticManagedSession(actor,origin),busy=false;
  if(!activation){const now=Date.now();const scope={mode:'test',sourceSha,origin,deploymentId:expected.deploymentId,profileSha,...stage.scope,amountMinor:3000,issuedAt:now-1000,expiresAt:now+240000,shiftId:randomUUID(),reviewSha256:'8'.repeat(64)};reviewers={};const approvals=[];for(const r of ['TECH','OPERATIONS']){const k=generateKeyPairSync('ed25519'),reviewerId=randomUUID();reviewers[r]={reviewerId,publicKey:k.publicKey.export({type:'spki',format:'pem'})};approvals.push({role:r,reviewerId,signature:sign(null,approvalMessage(scope,r),k.privateKey).toString('base64url')});}activation={scope,approvals};binding=validateActivation({activation,expected,reviewers}).binding;}
  assert.equal((await send({op:'admit',binding,scope:activation.scope})).admitted,true);
  // Fixture-only transport to actual native SQL in the enclosing rollback
  // transaction. BEGIN/COMMIT in this adapter are no-ops; independently
  // committed/reopened database evidence is executed in a separate variant.
  const pool={connect:async()=>{let op;return {query:async(sql,args)=>{if(sql==='BEGIN'||sql==='ROLLBACK'||sql.startsWith('SELECT pg_catalog.set_config'))return {};if(sql==='COMMIT'){if(commitLoss&&op==='CHOOSE'){commitLoss=false;throw Error('synthetic acknowledgement loss');}return{};}assert.match(sql,/^SELECT gramsetu_e08_cash_review.dispatch\(/);op=args[2];const q=await send({op:'dispatch',args});return {rows:[{value:q.value}]};},release(){}}}};
  const handler=()=>createCenterCashTypedHandler({activation,expected,reviewers,authConfig:managed.authConfig,pool});
  const page=await browser.newPage({viewport:{width:role==='BUYER'?1440:390,height:900},serviceWorkers:'block'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const json=(route,x,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(x)});
  await page.route('**/*',async route=>{const q=route.request(),u=new URL(q.url());if(u.origin!==origin)return route.abort();if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:html});if(files.has(u.pathname))return route.fulfill({contentType:'text/javascript',body:files.get(u.pathname)});if(u.pathname==='/api/gramsetu/auth/session'){const s=await managed.verify();assert(s?.active&&s.userId===actor);return json(route,{userId:actor,expiresAtMs:s.expiresAtMs});}if(u.pathname.startsWith('/api/gramsetu/test/center-cash/')){assert(!busy);busy=true;try{const name=u.pathname.split('/').at(-1);calls.push(name);const headers=await q.allHeaders();assert.equal(headers['x-gramsetu-expected-actor'],actor);const trustedHeaders=new Headers(headers);trustedHeaders.set('origin',origin);trustedHeaders.set('cookie',managed.requestCookie);const r=await handler().handle(new Request(q.url(),{method:q.method(),headers:trustedHeaders,body:q.postData()}));const response=await r.text();console.log('typed route '+name+' HTTP '+r.status);return route.fulfill({status:r.status,contentType:'application/json',body:response});}finally{busy=false;}}return route.fulfill({status:404});});
  const path={BUYER:['customer','orders'],COLLECTED:['franchise','cash-collection'],COUNTED:['partner','cash-count'],FINANCE:['finance','cash-review']}[role];const mount=async()=>{await page.waitForFunction(()=>typeof window.mountCash==='function');await page.evaluate(path=>window.mountCash(...path),path)};
  await page.goto(origin+'/');await mount();await page.getByText(/देय टेस्ट राशि/).waitFor();assert.match(await page.locator('#panel').textContent(),/30/);
  if(stage.method==='receipt'){await page.getByRole('button',{name:'टेस्ट नकद पावती देखें'}).click();await page.getByText(/टेस्ट पावती QA-CENTER-CASH-/).waitFor();assert.deepEqual(calls,['authorize','list','receipt']);}
  else{
   if(stage.observedMinor===2900)await page.getByRole('alert').getByText(/राशि में अंतर/).waitFor();
   const form=page.locator('#panel form');await form.waitFor();await form.getByRole('button').click();assert.equal(calls.length,2);await form.locator('input[type=checkbox]').check();await form.getByRole('button').click();
   if(role==='BUYER'){
    await page.getByText(/पुष्टि अज्ञात है। फिर भुगतान/).waitFor();assert.equal(await page.locator('#panel form').count(),0);
    managed.logout();assert.equal(await managed.verify(),null);managed=createSyntheticManagedSession(actor,origin);await page.reload();await mount();await page.getByRole('button',{name:'सिर्फ सर्वर पुष्टि जाँचें'}).waitFor();assert.equal(await page.locator('#panel form').count(),0);
    await page.getByRole('button',{name:'सिर्फ सर्वर पुष्टि जाँचें'}).click();await page.getByText(/सर्वर पुष्टि मिल गई/).waitFor();assert.equal(calls.filter(x=>x==='choose').length,1);assert.equal(calls.filter(x=>x==='readback').length,1);
   }else await page.getByText('टेस्ट रिकॉर्ड सर्वर पर दर्ज हुआ।').waitFor();
   assert.equal(await page.locator('#panel form').count(),0);
   if(role==='FINANCE'&&stage.observedMinor===2900)await page.getByText(/राशि में अंतर — माल जारी न करें/).waitFor();
  }
  assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  proc.stdin.write(JSON.stringify({op:'done'})+'\n');await page.close();console.log('PASS exact c27 rich typed TEST browser '+role+' '+stage.method+(stage.observedMinor===2900?' mismatch':''));
  frame=await line();
 }
 assert(frame.done&&frame.rolledBack&&count===8);proc.stdin.end();assert.equal(proc.exitCode??await new Promise(r=>proc.once('exit',r)),0);done=true;
 console.log('PASS 8 native-backed typed browser stages, explicit UNKNOWN reload & new same actor managed session/readback, no repeat mutation, native ledger/receipt rollback.');
}finally{await browser.close();if(!done)proc.kill()}
