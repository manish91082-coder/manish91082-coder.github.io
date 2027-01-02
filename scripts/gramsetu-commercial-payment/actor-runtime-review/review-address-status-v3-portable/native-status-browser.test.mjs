import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {createPendingAddressHandler} from './pending-address-handler.mjs';
import {createPendingAddressStatusHandler} from './pending-address-status-handler.mjs';
assert(process.env.GS_REVIEW_PLAYWRIGHT_ROOT,'explicit Playwright dependency root required');const req=createRequire(process.env.GS_REVIEW_PLAYWRIGHT_ROOT+'/package.json'),{chromium}=req('playwright');
const H=x=>createHash('sha256').update(x).digest('hex');
const native=spawn('python3',[fileURLToPath(new URL('./native-address-status-bridge.py',import.meta.url))],{stdio:['pipe','pipe','inherit'],env:process.env});
const pending=new Map();let serial=0,readyResolve,readyReject;const ready=new Promise((a,b)=>{readyResolve=a;readyReject=b;});
const lines=createInterface({input:native.stdout});let childExit=new Promise(resolve=>native.on('exit',(code)=>{readyReject(Error('native bridge exited '+code));for(const x of pending.values())x.reject(Error('native bridge closed'));pending.clear();resolve(code);}));
lines.on('line',line=>{if(line.startsWith('PASS ')){console.log(line);return;}let m;try{m=JSON.parse(line);}catch{readyReject(Error('unexpected bridge output'));return;}if(m.kind==='ready'){readyResolve(m);return;}const p=pending.get(m.id);if(!p)return;pending.delete(m.id);if(m.ok)p.resolve(m.value);else p.reject(Error('native TEST denied '+m.code));});
const rpc=(op,args={})=>new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});native.stdin.write(JSON.stringify({id,op,...args})+'\n');});
const fixture=await ready;const A=fixture.actor,B=fixture.other,P=fixture.profileId,profileSha256=fixture.profileSha256,origin='https://pending-address.example.invalid',build={mode:'test',origin,sourceSha:'c'.repeat(40),routeManifestSha256:'d'.repeat(64)},key=Buffer.from(fixture.encKey,'hex'),review='e'.repeat(64);
const inspect=()=>rpc('inspect');
const manifestJson=JSON.stringify({version:'GS_PENDING_ADDRESS_ROUTE_V1',mode:'test',origin,sourceSha:build.sourceSha,routeManifestSha256:build.routeManifestSha256,hostReviewSha256:review,admitRoute:'/api/gramsetu/test-pending-address/admit',actRoute:'/api/gramsetu/test-pending-address/act'});
const approval={version:'GS_PENDING_ADDRESS_UI_V1',manifestJson,manifestSha256:H(manifestJson)};
let actor=A,session='synthetic-session-A',admitted=true,readAdmitted=true,hold=null,unknownOnce=false,unknownBefore=false,calls=[],lastActionBody=null;
const opts={enabled:true,origin,profileId:P,profileSha256,routeReviewSha256:review,expectedRouteReviewSha256:review,cryptoConfig:{key,keyId:fixture.encKeyId,keySha256:fixture.encKeySha256,proofKeySha256:fixture.proofKeySha256},currentSession:async()=>({userId:actor,sessionId:session,expiresAtMs:Date.now()+30000}),readScope:async({actor:u,sessionSha256})=>admitted?rpc('scope',{actor:u,sessionSha256}):null,limitRequest:async()=>true,applyAtomic:async(v,{signal})=>{
 if(hold)await hold.promise;
 if(signal.aborted||v.actor!==actor||v.sessionSha256!==H(session)||!admitted)throw Error('scope closed');
 if(unknownBefore){unknownBefore=false;throw Error('synthetic unknown before native write');}
 const out=await rpc('act',{value:v});
 if(unknownOnce){unknownOnce=false;throw Error('synthetic response lost');}
 return out;
}};
const handler=createPendingAddressHandler(opts),disabled=createPendingAddressHandler(),ui=await readFile(new URL('./pending-address-ui.mjs',import.meta.url),'utf8'),statusUI=await readFile(new URL('./pending-address-status-ui.mjs',import.meta.url),'utf8');
const statusHandler=createPendingAddressStatusHandler({enabled:true,origin,profileId:P,profileSha256,routeReviewSha256:review,expectedRouteReviewSha256:review,currentSession:opts.currentSession,limitRequest:opts.limitRequest,readScope:async({actor:u,sessionSha256})=>readAdmitted?rpc('status_scope',{actor:u,sessionSha256}):null,readStatus:async({signal,...value})=>rpc('status',{value})});
const statusJson=JSON.stringify({version:'GS_PENDING_ADDRESS_STATUS_ROUTE_V1',mode:'test',origin,sourceSha:build.sourceSha,routeManifestSha256:build.routeManifestSha256,hostReviewSha256:review,route:'/api/gramsetu/test-pending-address/status'}),statusApproval={version:'GS_PENDING_ADDRESS_STATUS_UI_V1',manifestJson:statusJson,manifestSha256:H(statusJson)};
assert.equal((await disabled(new Request(origin))).status,503);
const direct=(path,headers,body)=>(path==='status'?statusHandler:handler)(new Request(origin+'/api/gramsetu/test-pending-address/'+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,'X-GramSetu-Expected-Actor':A,...headers},body}));
assert.equal((await direct('admit',{Origin:'https://foreign.invalid'},'{}')).status,403);
assert.equal((await direct('admit',{'X-GramSetu-Expected-Actor':B},'{}')).status,403);
assert.equal((await direct('admit',{Authorization:'Bearer fake'},'{}')).status,403);
assert.equal((await direct('admit',{},'{"extra":true}')).status,403);
assert.equal((await inspect()).revisions,0);
const browser=await chromium.launch({executablePath:process.env.GS_TEST_CHROMIUM,args:['--no-sandbox']});
try{
 for(const width of [1440,390,320]){
  const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});const page=await ctx.newPage();let pageErrors=[];
  page.on('pageerror',e=>pageErrors.push(e.message));
  await ctx.route(origin+'/**',async route=>{
   try{
    const u=new URL(route.request().url());
    if(u.pathname==='/status-ui.mjs'){await route.fulfill({status:200,contentType:'text/javascript',body:statusUI});return;}
    if(u.pathname==='/ui.mjs'){await route.fulfill({status:200,contentType:'text/javascript',body:ui});return;}
    if(u.pathname==='/'){
     await route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><html lang="hi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:12px;font:16px sans-serif}main{max-width:700px}label,input,button{max-width:100%;box-sizing:border-box}input:not([type=checkbox]){display:block;width:min(100%,360px)}button{min-height:44px}label{overflow-wrap:anywhere}</style><main id="app"></main><script type="module">window.ui=await import("/ui.mjs");window.statusUI=await import("/status-ui.mjs");window.ready=true</script>'});return;
    }
    if(u.pathname.startsWith('/api/gramsetu/test-pending-address/')){
     calls.push(u.pathname);const r=route.request(),headers=await r.allHeaders();
     if(u.pathname.endsWith('/act'))lastActionBody=r.postData();
     const result=await (u.pathname.endsWith('/status')?statusHandler:handler)(new Request(r.url(),{method:r.method(),headers,body:r.postDataBuffer()}));
     await route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:Buffer.from(await result.arrayBuffer())});return;
    }
    await route.abort();
   }catch{try{await route.abort();}catch{}}
  });
  await page.goto(origin+'/');await page.waitForFunction(()=>window.ready);
  const mount=async(cap='good')=>{await page.evaluate(async ({build,approval,statusApproval,A,cap})=>{
   window.mount?.dispose();window.actor=A;window.current=true;
   const getSession=async()=>({user:{id:window.actor}});let client=null,statusClient=null;try{client=await window.ui.createPendingAddressClient({build,approval:cap==='null'?null:cap==='tamper'?{...approval,manifestSha256:'0'.repeat(64)}:approval,actor:A,getSession});}catch{}
   try{statusClient=await window.statusUI.createPendingStatusClient({build,approval:cap==='status-tamper'?{...statusApproval,manifestSha256:'0'.repeat(64)}:statusApproval,actor:A,getSession});}catch{}
   window.mount=window.statusUI.mountPendingAddressLifecycle(document.querySelector('#app'),{client,statusClient,isCurrent:()=>window.current&&window.actor===A});
  },{build,approval,statusApproval,A,cap});};
  const waitList=()=>page.getByText(/अपने लंबित और वापस लिए गए रिकॉर्ड जाँचे गए/).waitFor();
  const newDraft=()=>page.getByRole('button',{name:'नया काल्पनिक पता',exact:true}).click();
  const readyList=async()=>{await mount();await waitList();};
  const n=calls.length,base=(await inspect()).revisions;
  for(const cap of ['null','tamper','status-tamper']){await mount(cap);assert.equal(await page.getByLabel('प्राप्तकर्ता का काल्पनिक नाम').count(),0);assert.equal(calls.length,n);}
  readAdmitted=false;await mount();await page.getByText(/वर्तमान रिकॉर्ड की स्थिति नहीं मिली/).waitFor();assert.equal(await page.getByLabel('प्राप्तकर्ता का काल्पनिक नाम').isVisible(),false);assert.equal((await inspect()).revisions,base);
  readAdmitted=true;await readyList();await newDraft();
  async function fill(suffix){await page.getByLabel('प्राप्तकर्ता का काल्पनिक नाम').fill('QA TEST RECIPIENT '+suffix);await page.getByLabel('काल्पनिक घर या सड़क').fill('QA TEST ROAD '+suffix);await page.getByLabel('काल्पनिक मोहल्ला').fill('QA TEST AREA '+suffix);}
  const consent=()=>page.getByRole('checkbox',{name:'मैं यह काल्पनिक पता स्वतंत्र जाँच के लिए भेजने की पुष्टि करता/करती हूँ।'}).check();
  const revoke=async()=>{await page.getByRole('checkbox',{name:'मैं सिर्फ़ इस लंबित काल्पनिक पते को वापस लेने की पुष्टि करता/करती हूँ।'}).check();await page.getByRole('button',{name:'लंबित पता वापस लें'}).click();await page.getByText('लंबित पता वापस ले लिया गया। पुराना जाँचा पता नहीं बदला।').waitFor();};
  await fill('A');await page.getByRole('button',{name:'पता जाँच के लिए भेजें',exact:true}).click();assert.equal((await inspect()).revisions,base);
  await consent();await page.getByRole('button',{name:'पता जाँच के लिए भेजें',exact:true}).focus();await page.keyboard.press('Enter');await page.getByText(/संस्करण 1 स्वतंत्र जाँच/).waitFor();assert.equal((await inspect()).revisions,base+1);
  const first=JSON.parse(lastActionBody),replay=lastActionBody;
  assert.equal((await direct('act',{},replay)).status,200);assert.equal((await inspect()).revisions,base+1);
  assert.equal((await direct('act',{},JSON.stringify({...first,fields:{...first.fields,line:'QA TEST ROAD CHANGED'}}))).status,409);
  assert.equal((await direct('act',{},JSON.stringify({...first,draftId:randomUUID(),requestId:randomUUID()}))).status,409);assert.equal((await inspect()).revisions,base+1);
  assert.equal(await page.getByRole('button',{name:'नया काल्पनिक पता',exact:true}).isVisible(),false);
  await fill('B');await consent();await page.getByRole('button',{name:'नया संस्करण जाँच के लिए भेजें'}).click();await page.getByText(/संस्करण 2 स्वतंत्र जाँच/).waitFor();await revoke();assert.equal((await inspect()).revisions,base+3);
  const old=await (await direct('status',{},JSON.stringify({operation:'LOOKUP',draftId:first.draftId,requestId:first.requestId}))).json();assert.equal(old.outcome,'COMMITTED');assert.equal(old.record.revision,1);assert.equal(old.current.revision,3);assert.equal(old.current.status,'REVOKED_PENDING_DRAFT');
  assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length,document.documentElement.scrollWidth,document.documentElement.clientWidth]),[0,0,width,width]);
  await readyList();await newDraft();await fill('C');await ctx.setOffline(true);await page.getByText(/इंटरनेट बंद है/).waitFor();assert.equal(await page.getByLabel('प्राप्तकर्ता का काल्पनिक नाम').inputValue(),'');assert.equal(await page.getByRole('button',{name:'पता जाँच के लिए भेजें',exact:true}).isEnabled(),false);await ctx.setOffline(false);await page.getByText(/फिर ऑनलाइन हैं/).waitFor();
  await fill('D');await consent();unknownOnce=true;await page.getByRole('button',{name:'पता जाँच के लिए भेजें',exact:true}).click();await page.getByText(/नतीजा अभी स्पष्ट नहीं है/).waitFor();assert.equal((await inspect()).revisions,base+4);assert.equal(await page.getByRole('button',{name:'नया काल्पनिक पता',exact:true}).isVisible(),false);
  const uncertain=JSON.parse(lastActionBody);let beforeCalls=calls.length;await page.getByRole('button',{name:'इस अनुरोध का नतीजा फिर जाँचें'}).click();await page.getByText(/संस्करण 1 स्वतंत्र जाँच/).waitFor();assert.equal((await inspect()).revisions,base+4);assert.deepEqual(calls.slice(beforeCalls),['/api/gramsetu/test-pending-address/status']);
  // Re-login same owner with separately signed new session, reload metadata only.
  session='synthetic-session-A2';await page.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));await page.getByText(/खाता या सत्र बदल गया/).waitFor();await page.reload();await page.waitForFunction(()=>window.ready);await readyList();
  assert.equal(await page.getByRole('button',{name:'नया काल्पनिक पता',exact:true}).isVisible(),false);await page.getByRole('button',{name:'इस लंबित पते का नया संस्करण या वापसी'}).click();assert.equal(await page.getByLabel('प्राप्तकर्ता का काल्पनिक नाम').inputValue(),'');await revoke();assert.equal((await inspect()).revisions,base+5);
  // Foreign owner exact lookup returns unknown indistinguishable from absent; no raw metadata.
  actor=B;session='synthetic-session-B';let foreign=await (await direct('status',{'X-GramSetu-Expected-Actor':B},JSON.stringify({operation:'LOOKUP',draftId:uncertain.draftId,requestId:uncertain.requestId}))).json();assert.deepEqual(foreign,{operation:'LOOKUP',outcome:'UNKNOWN_NOT_PROVEN',record:null,current:null,testOnly:true,homeBookingEnabled:false});
  const fl=await (await direct('status',{'X-GramSetu-Expected-Actor':B},JSON.stringify({operation:'LIST',offset:0}))).json();assert.deepEqual(fl.rows,[]);
  actor=A;session='synthetic-session-A';await readyList();await newDraft();await fill('E');await consent();let release;hold={promise:new Promise(r=>release=r)};const callsBefore=calls.length;await page.getByRole('button',{name:'पता जाँच के लिए भेजें',exact:true}).click();for(let i=0;i<100&&calls.length===callsBefore;i++)await new Promise(r=>setTimeout(r,10));assert(calls.length>callsBefore);actor=B;session='synthetic-session-B';await page.evaluate(B=>{window.actor=B;window.dispatchEvent(new Event('gramsetu:staging-session-changed'));},B);release();hold=null;await page.getByText(/खाता या सत्र बदल गया/).waitFor();assert.equal(await page.getByLabel('प्राप्तकर्ता का काल्पनिक नाम').isVisible(),false);await page.waitForTimeout(100);assert.equal((await inspect()).revisions,base+5);
  // Ambiguous response BEFORE any write, exact status absence cannot prove rejection; remain blocked.
  actor=A;session='synthetic-session-A';await readyList();await newDraft();await fill('F');await consent();unknownBefore=true;await page.getByRole('button',{name:'पता जाँच के लिए भेजें',exact:true}).click();await page.getByText(/नतीजा अभी स्पष्ट नहीं है/).waitFor();beforeCalls=calls.length;await page.getByRole('button',{name:'इस अनुरोध का नतीजा फिर जाँचें'}).click();await page.getByText(/नतीजे का पक्का रिकॉर्ड नहीं मिला/).waitFor();assert.deepEqual(calls.slice(beforeCalls),['/api/gramsetu/test-pending-address/status']);assert.equal(await page.getByRole('button',{name:'नया काल्पनिक पता',exact:true}).isVisible(),false);assert.equal((await inspect()).revisions,base+5);
  assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);assert.deepEqual(pageErrors,[]);
  await ctx.close();console.log('PASS actual Chromium '+width+' native status lookup resolves committed unknown; missing stays locked; fresh session reload owner-only metadata/edit/revoke, duplicate root denied, cross-actor/actor switch; no storage/booking/payment');
 }
 assert.equal(await rpc('negatives'),true);console.log('PASS actual status lane forged/altered/expired proof, invalid offset, seller, revoked session/profile/identity, raw table and writer denies');
}finally{await browser.close();const final=await rpc('close');native.stdin.end();assert.equal(await childExit,0);assert.equal(final.canonicalUnchanged,true);assert.equal(final.raw,0);assert.equal(final.revisions,15);assert.equal(final.encrypted,9);assert.equal(final.revoked,6);console.log('PASS actual joined browser→typed HTTP→AES→signed native encrypted pending address rows; 15 revisions, 9 encrypted, 6 revokes, canonical invariants and rollback');}
