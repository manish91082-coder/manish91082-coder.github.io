import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const root=new URL('../../../../gramsetu/marketplace/',import.meta.url);
const require=createRequire(new URL('e2e/package.json',root));const {chromium}=require('playwright');
const source=await readFile(new URL('city-commercial-home.js',root));assert.equal(createHash('sha256').update(source).digest('hex'),'357eb183d89cb316b0e5fb038869a44be89ca6f70b3073ef3e3d0f1ca603a389');
const proc=spawn('python3',['-u',fileURLToPath(new URL('./native-home-ui.py',import.meta.url))],{env:process.env,stdio:['pipe','pipe','inherit']});
const iter=createInterface({input:proc.stdout})[Symbol.asyncIterator]();
const line=async()=>{const v=await iter.next();assert(!v.done,'native service ended');return JSON.parse(v.value)};
delete process.env.DEBUG;delete process.env.PWDEBUG;
const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
const origin='https://gramsetu-home-fixture.invalid';
const closed=process.env.GS_CLOSED_ROOT,hash=x=>createHash('sha256').update(x).digest('hex');
const rawManifest=await readFile(join(closed,'review-manifest.json'));assert.equal(hash(rawManifest),'c606473add93df2f2aadab5b4532fd7748be33d4941828164271ee7cda7922aa');
const inventory=JSON.parse(rawManifest),baseAssets=new Map();
for(const [name,digest] of Object.entries(inventory.files)){const b=await readFile(join(closed,name));assert.equal(hash(b),digest);baseAssets.set(name,b)}
const patches=new Map();for(const n of ['rich-city-shell.js','rich-city-build.js','rich-home-buyer-write-test.mjs','rich-home-staff-write-test.mjs','rich-home-cod-test.mjs'])patches.set(n,await readFile(new URL(n,root)));
const patchHash=hash(Buffer.concat([...patches.values()]));
const manifest={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha:'6eb3f10a0b12686c86c6b6815a8db04aa4592bb6',audience:'full_synthetic',reviewSha256:patchHash,routes:{guest:[],private:[],operations:[],auth:['session','signin','logout'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}};
const routeManifestJson=JSON.stringify(manifest),cfg={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha:manifest.sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson,routeManifestSha256:hash(routeManifestJson)};
const kp=generateKeyPairSync('ed25519'),publicKey=Buffer.from(kp.publicKey.export({format:'jwk'}).x,'base64url').toString('base64');
const approval={version:'GS_RICH_HOME_BUYER_WRITE_TEST_V1',mode:'test',sourceSha:manifest.sourceSha,routeManifestSha256:cfg.routeManifestSha256,origin,reviewSha256:patchHash,publicKey};
const staffApproval={...approval,version:'GS_RICH_HOME_STAFF_WRITE_TEST_V1'};
const codApproval={...approval,version:'GS_RICH_HOME_COD_TEST_V1'};
const richPath='/gramsetu/marketplace/',contentType=n=>n.endsWith('.html')?'text/html; charset=utf-8':n.endsWith('.js')||n.endsWith('.mjs')?'text/javascript; charset=utf-8':n.endsWith('.css')?'text/css':n.endsWith('.json')?'application/json':n.endsWith('.svg')?'image/svg+xml':'application/octet-stream';

const html=`<!doctype html><html lang="hi"><meta charset="utf-8"><main id="panel"></main><script type="module">
import {mountCityCommercialHome} from '/city-commercial-home.js';
let mounted,syntheticProof=null;
const session=async()=>fetch('/fixture/session').then(r=>r.json());
const callRpc=async(name,args)=>{const r=await fetch('/fixture/native',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,args})});if(!r.ok)throw Error('fixture denied');return r.json()};
window.mountHome=(role,tab)=>{mounted?.dispose();mounted=mountCityCommercialHome(document.querySelector('#panel'),role,tab,{enabled:true,homeTestEnabled:true,mode:'test',getSession:session,callRpc,rememberHomeProof:(actor,order,raw)=>{syntheticProof={actor,order,raw}},readHomeProof:()=>null});};
window.takeSyntheticProof=()=>{const p=syntheticProof;syntheticProof=null;return p};
</script></html>`;
let page=null,done=false,count=0,order=null,raw=null,roles={},busy=false,phase='START';
const steps=[];
try {
 let frame=await line();
 while(frame.stage){
  const stage=frame.stage,actor=stage.actor,role=stage.role,action=stage.action;count++;phase=action;steps.push(action);
  if(stage.order){order??=stage.order;assert.equal(order,stage.order);}
  if(roles[role])assert.equal(roles[role],actor);else roles[role]=actor;
  page=await browser.newPage({viewport:{width:role==='BUYER'?1440:390,height:900},serviceWorkers:'block'});
  const calls=[],errors=[];let cap=null;const verifyClosed=action==='CHECKOUT'||action==='COD_INTENT';let writeEnabled=!verifyClosed;const codStage=action.startsWith('COD_'),buyerStage=action==='CHECKOUT',viewPath=role==='BUYER'?'/workspace/customer/orders':role==='SELLER'?'/workspace/seller/orders':role==='COURIER'?'/workspace/delivery/deliveries':role==='DEPOT'?'/workspace/franchise/operations':'/workspace/finance/settlements';page.on('pageerror',e=>{errors.push('PAGE_ERROR');console.error('PAGE_ERROR',e.name,String(e.message).slice(0,200))});
  const method={ACCEPT:'accept_city_commercial_home_order',PACK:'pack_city_commercial_home',OFFER:'offer_city_commercial_home_dispatch',RECEIVE:'accept_city_commercial_home_custody',HANDOVER:'handover_city_commercial_home'};
  await page.route('**/*',async route=>{
   const q=route.request(),u=new URL(q.url());if(u.origin!==origin)return route.abort();
   const json=x=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(x)});
   {
    assert.equal(stage.runtime,patchHash);assert.equal(stage.manifest,cfg.routeManifestSha256);
    if(u.pathname.startsWith(richPath)&&q.method()==='GET'){
     const n=u.pathname.slice(richPath.length)||'index.html';let b=patches.get(n)||baseAssets.get(n);if(!b)return route.fulfill({status:404});
     if(n==='rich-city-build.js')b=Buffer.from(b.toString().replace('export const RICH_CITY_BUILD=null;','export const RICH_CITY_BUILD='+JSON.stringify(cfg)+';').replace('export const RICH_CITY_HOME_BUYER_WRITE_UI_BUILD=null;','export const RICH_CITY_HOME_BUYER_WRITE_UI_BUILD='+JSON.stringify(writeEnabled&&buyerStage?approval:null)+';').replace('export const RICH_CITY_HOME_STAFF_WRITE_UI_BUILD=null;','export const RICH_CITY_HOME_STAFF_WRITE_UI_BUILD='+JSON.stringify(writeEnabled&&!buyerStage&&!codStage?staffApproval:null)+';').replace('export const RICH_CITY_HOME_COD_TEST_UI_BUILD=null;','export const RICH_CITY_HOME_COD_TEST_UI_BUILD='+JSON.stringify(writeEnabled&&codStage?codApproval:null)+';'));
     return route.fulfill({contentType:contentType(n),body:b});
    }
    if(u.pathname==='/api/gramsetu/auth/session'&&q.method()==='POST')return json({userId:actor,expiresAtMs:Date.now()+120000});
    if(u.pathname.startsWith('/api/gramsetu/local-test/home-'+(codStage?'cod':buyerStage?'buyer':'staff')+'/')&&q.method()==='POST'){
     const op=u.pathname.split('/').at(-1),body=q.postDataJSON();console.log('HOME request '+op);assert.equal(q.headers()['x-gramsetu-expected-actor'],actor);
     if(op==='AUTHORIZE'){
      assert(writeEnabled);assert.deepEqual(body,{path:viewPath});
      const payload=JSON.stringify(codStage?{version:'GS_HOME_COD_CAP_V1',mode:'test',actor,session:stage.session,profile:stage.profile,role,path:body.path,sourceSha:manifest.sourceSha,routeManifestSha256:cfg.routeManifestSha256,origin,order:stage.order,operation:stage.operation,expiresAtMs:Date.now()+110000}:{version:buyerStage?'GS_HOME_BUYER_WRITE_CAP_V1':'GS_HOME_STAFF_WRITE_CAP_V1',mode:'test',actor,session:stage.session,profile:stage.profile,role,path:body.path,sourceSha:manifest.sourceSha,routeManifestSha256:cfg.routeManifestSha256,origin,scope:stage.scope,contract:stage.contract,slot:stage.slot,address:stage.address,...(!buyerStage?{order:stage.order,action}:{}),expiresAtMs:Date.now()+110000});
      cap={payload,signature:sign(null,Buffer.from(payload),kp.privateKey).toString('base64')};return json(cap);
     }
     assert.deepEqual(body.cap,cap);assert(Date.now()<JSON.parse(cap.payload).expiresAtMs);
     const name=codStage?(['READ','APPLY'].includes(op)?op:null):{WORK:'list_my_city_commercial_home_work',ADDRESSES:'list_my_city_commercial_home_address_reviews',OPTIONS:'list_my_city_commercial_home_checkout_options',QUOTE:'read_my_city_commercial_home_quote',SUBMIT:'submit_my_city_commercial_home_checkout',ACCEPT:'accept_city_commercial_home_order',PACK:'pack_city_commercial_home',OFFER:'offer_city_commercial_home_dispatch',RECEIVE:'accept_city_commercial_home_custody',DESTINATION:'read_my_city_commercial_home_destination',HANDOVER:'handover_city_commercial_home'}[op];
     assert(name&&!busy);busy=true;try{calls.push(name);proc.stdin.write(JSON.stringify({actor,name,args:body.args})+'\n');const v=await line();assert(Object.hasOwn(v,'value'));return await json(v.value);}finally{busy=false;}
    }
    return route.fulfill({status:403});
   }
  });
  await page.goto(origin+richPath+'#'+viewPath);
  const selector=codStage?'[data-rich-home-cod-test=true]':buyerStage?'[data-rich-home-buyer-write-test=true]':'[data-rich-home-staff-write-test=true]';
  if(verifyClosed){await page.waitForFunction(()=>!!window.__gsRichCityShell,{timeout:20000});await page.getByRole('heading').first().waitFor({timeout:20000});
   assert.equal(await page.locator(selector).count(),0);assert.equal(cap,null);assert.equal(calls.length,0);await page.waitForLoadState('networkidle');writeEnabled=true;await page.reload({waitUntil:'domcontentloaded'});}

  const panel=page.locator(selector);await panel.waitFor({timeout:20000});
  if(codStage){
   const label={INTENT:'नकद विकल्प की टेस्ट पुष्टि',PACK:'टेस्ट पैक दर्ज करें',OFFER:'टेस्ट पैक सौंपने की पेशकश',CUSTODY:'टेस्ट पैक प्राप्ति दर्ज करें',COLLECT_HANDOVER:'टेस्ट नकद और सामान सौंपना दर्ज करें',DEPOSIT:'टेस्ट जमा दर्ज करें',COUNT:'स्वतंत्र टेस्ट गिनती दर्ज करें',FINANCE:'स्वतंत्र टेस्ट वित्तीय मिलान दर्ज करें',RECEIPT:'टेस्ट नकद पावती'}[stage.operation];
   await panel.getByRole('heading',{name:label,exact:true}).waitFor({timeout:20000});
   if(stage.operation==='FINANCE')assert.match(await panel.textContent(),/टेस्ट प्राप्ति ₹32.00 · जमा ₹(31|32).00 · गिनती ₹(31|32).00/);
   if(stage.operation==='RECEIPT'){assert.match(await panel.textContent(),/₹32.00/);assert.equal(calls.filter(x=>x==='APPLY').length,0);}
   else{
    const btn=panel.getByRole('button',{name:label,exact:true}),form=btn.locator('xpath=ancestor::form');
    await btn.click();assert.equal(calls.filter(x=>x==='APPLY').length,0);
    if(stage.operation==='COLLECT_HANDOVER'){assert(/^[0-9a-f]{64}$/.test(raw));await form.locator('[name=proof]').fill(raw);}
    await form.getByRole('checkbox').check();await btn.click();await panel.getByText(/टेस्ट कार्रवाई सर्वर पर दर्ज हुई/).waitFor({timeout:20000});assert.equal(calls.filter(x=>x==='APPLY').length,1);assert.equal(await form.count(),0);if(stage.operation==='COLLECT_HANDOVER')raw=null;
   }
   assert.deepEqual(errors,[]);if(raw)assert.equal(await page.evaluate(secret=>[localStorage,sessionStorage].some(s=>Object.values(s).some(v=>v.includes(secret))),raw),false);
   console.log('PASS actual scoped HOME COD rich dashboard '+stage.operation);await page.close();page=null;frame=await line();continue;
  }
  await page.getByText('वर्तमान रिकॉर्ड सर्वर से सत्यापित हैं।',{exact:true}).waitFor();
  assert.match(await panel.textContent(),/यह वास्तविक डिलीवरी या भुगतान सेवा नहीं है/);
  if(action==='CHECKOUT'){
   assert.equal(await page.getByRole('button',{name:'सही कुल भाव देखें'}).count(),1);
   await page.getByRole('button',{name:'सही कुल भाव देखें'}).click();
   await page.getByText('कुल टेस्ट भाव',{exact:true}).waitFor();
   assert.match(await panel.textContent(),/32/);
   const b=page.getByRole('button',{name:'टेस्ट ऑर्डर दर्ज करें'});await b.click();
   assert.equal(calls.filter(x=>x==='submit_my_city_commercial_home_checkout').length,0);
   await page.getByLabel(/मैं इस पते, समय, मात्रा और कुल भाव/).check();
   await b.click();await page.getByText(/टेस्ट ऑर्डर सर्वर पर दर्ज हुआ/).waitFor();
   await page.getByRole('button',{name:'अपना एक बार उपयोग वाला प्रमाण देखें'}).click();
   const p=await panel.evaluate(el=>({raw:[...el.querySelectorAll('p')].map(x=>x.textContent.trim()).find(x=>/^[a-f0-9]{64}$/.test(x)),order:[...el.querySelectorAll('dd')].map(x=>x.textContent.trim()).find(x=>/^[0-9a-f-]{36}$/.test(x))}));
   assert(p&&/^[a-f0-9]{64}$/.test(p.raw)&&/^[a-f0-9-]{36}$/.test(p.order));
   order=p.order;raw=p.raw;await page.getByRole('button',{name:'अपना एक बार उपयोग वाला प्रमाण देखें'}).click();await page.waitForFunction(secret=>!document.querySelector('[data-rich-home-buyer-write-test=true]')?.textContent.includes(secret),raw);
   console.log('PASS actual candidate rich shell buyer HOME ordinary route with independently signed capability and scoped native lane');
   proc.stdin.write(JSON.stringify({actor,name:'fixture-proof-handover',args:{order,raw}})+'\n');
   assert((await line()).value.testOnly);assert.equal(calls.filter(x=>x==='submit_my_city_commercial_home_checkout').length,1);
  }else{
   const label={ACCEPT:'ऑर्डर स्वीकार करें',PACK:'सीलबंद पैक दर्ज करें',OFFER:'कूरियर को माल सौंपने की पेशकश',RECEIVE:'माल की प्राप्ति दर्ज करें',HANDOVER:'ग्राहक को माल सौंपना दर्ज करें'}[action];
   const button=panel.getByRole('button',{name:label,exact:true});await button.waitFor();
   const form=button.locator('xpath=ancestor::form');const control=n=>form.locator('[name="'+n+'"]');
   if(stage.fields.p_evidence)await control('evidence').fill(stage.fields.p_evidence);
   if(['PACK','RECEIVE'].includes(action)){
    await control('quantity').fill('2');await control('seal').fill(stage.fields.p_seal);
    await form.getByRole('checkbox').check();const before=calls.length;await button.click();
    await page.getByText('मात्रा/सील ठीक नहीं। सामान स्वीकार न करें।',{exact:true}).waitFor();assert.equal(calls.length,before);
    await control('quantity').fill('1');
   }
   if(action==='HANDOVER'){
    await control('proof').evaluate((el,secret)=>{el.value=secret;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));},raw);await form.getByRole('checkbox').check();const before=calls.length;await button.click();
    assert.equal(calls.length,before);
    await form.getByRole('button',{name:'नियुक्त गंतव्य जाँचें'}).click();
    await page.getByText(/456001। निजी पता अलग अधिकृत प्रक्रिया/).waitFor();
   }
   await form.getByRole('checkbox').check();await button.click();
   await page.getByText('कार्रवाई सर्वर पर दर्ज हुई।',{exact:true}).waitFor();
   assert.equal(calls.filter(x=>x===method[action]).length,1);
   if(action==='HANDOVER'){assert.equal(await control('proof').count(),0);raw=null;}
  }
  assert.deepEqual(errors,[]);if(raw)assert.equal(await page.evaluate(secret=>[localStorage,sessionStorage].some(s=>Object.values(s).some(v=>v.includes(secret))),raw),false);
  console.log('PASS actual signed HOME rich dashboard explicit '+action+' and actual canonical scoped native readback');
  await page.close();page=null;frame=await line();
 }
 assert(frame.done&&frame.rolledBack&&count===14&&new Set(Object.values(roles)).size===5);
 assert.deepEqual(steps,['CHECKOUT','ACCEPT','COD_INTENT','COD_PACK','COD_OFFER','COD_CUSTODY','COD_COLLECT_HANDOVER','COD_RECEIPT','COD_DEPOSIT','COD_COUNT','COD_FINANCE','COD_DEPOSIT','COD_COUNT','COD_FINANCE']);assert.equal(raw,null);
 proc.stdin.end();const code=proc.exitCode!==null?proc.exitCode:await new Promise(r=>proc.once('exit',r));assert.equal(code,0);done=true;
 console.log('PASS actual signed HOME buyer/accept and same-order complete synthetic COD rich stages, exact native online regression after rollback');
}catch(e){console.error('FAIL controlled HOME browser phase '+phase,e.name,String(e.message).split('Call log:')[0].slice(0,400));process.exitCode=1;}finally{raw=null;try{await page?.close();await browser.close()}catch{process.exitCode=1}if(!done)proc.kill()}
