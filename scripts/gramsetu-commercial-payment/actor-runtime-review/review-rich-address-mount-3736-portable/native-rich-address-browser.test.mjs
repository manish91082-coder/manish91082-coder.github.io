import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {join,extname,isAbsolute} from 'node:path';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {createPendingAddressHandler} from './pending-address-handler.mjs';
import {createPendingAddressStatusHandler} from './pending-address-status-handler.mjs';
assert(process.env.GS_REVIEW_PLAYWRIGHT_ROOT,'explicit Playwright dependency root required');const req=createRequire(process.env.GS_REVIEW_PLAYWRIGHT_ROOT+'/package.json'),{chromium}=req('playwright');
const H=x=>createHash('sha256').update(x).digest('hex');
const native=spawn('python3',[fileURLToPath(new URL('./native-rich-address-bridge.py',import.meta.url))],{stdio:['pipe','pipe','inherit'],env:process.env});
const pending=new Map();let serial=0,readyResolve,readyReject;const ready=new Promise((a,b)=>{readyResolve=a;readyReject=b;});
const lines=createInterface({input:native.stdout});let childExit=new Promise(resolve=>native.on('exit',(code)=>{readyReject(Error('native bridge exited '+code));for(const x of pending.values())x.reject(Error('native bridge closed'));pending.clear();resolve(code);}));
lines.on('line',line=>{if(line.startsWith('PASS ')){console.log(line);return;}let m;try{m=JSON.parse(line);}catch{readyReject(Error('unexpected bridge output'));return;}if(m.kind==='ready'){readyResolve(m);return;}const p=pending.get(m.id);if(!p)return;pending.delete(m.id);if(m.ok)p.resolve(m.value);else p.reject(Error('native TEST denied '+m.code));});
const rpc=(op,args={})=>new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});native.stdin.write(JSON.stringify({id,op,...args})+'\n');});
const fixture=await ready;const A=fixture.actor,B=fixture.other,X=fixture.seller,P=fixture.profileId,profileSha256=fixture.profileSha256,origin='https://pending-address.example.invalid',baseURL=origin+'/gramsetu/marketplace/',pins=JSON.parse(await readFile(new URL('./RICH-SOURCE-PINS.json',import.meta.url),'utf8')),sourceSha=pins.sourceCommit,key=Buffer.from(fixture.encKey,'hex'),review='e'.repeat(64);
assert(process.env.GS_RICH_SHELL_ROOT&&isAbsolute(process.env.GS_RICH_SHELL_ROOT));const richRoot=join(process.env.GS_RICH_SHELL_ROOT,'gramsetu/marketplace');
const overlayNames=['rich-city-shell.js','rich-city-build.js','rich-saved-addresses.mjs','rich-pending-address-write.mjs','rich-pending-address-status.mjs'],overlays=new Map();for(const name of overlayNames)overlays.set(name,await readFile(new URL('./'+name,import.meta.url)));const overlayReview=H(Buffer.concat([...overlays.values()]));
const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:overlayReview,routes:{guest:[],private:[],operations:[],auth:['session'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}},raw=JSON.stringify(m),build={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:H(raw)};
const inspect=()=>rpc('inspect');
const manifestJson=JSON.stringify({version:'GS_PENDING_ADDRESS_ROUTE_V1',mode:'test',origin,sourceSha:build.sourceSha,routeManifestSha256:build.routeManifestSha256,hostReviewSha256:review,admitRoute:'/api/gramsetu/test-pending-address/admit',actRoute:'/api/gramsetu/test-pending-address/act'});
const approval={version:'GS_PENDING_ADDRESS_UI_V1',manifestJson,manifestSha256:H(manifestJson)};
let actor=A,session='synthetic-session-A',mode='closed',admitted=true,readAdmitted=true,hold=null,unknownOnce=false,unknownBefore=false,calls=[],lastActionBody=null;
const opts={enabled:true,origin,profileId:P,profileSha256,routeReviewSha256:review,expectedRouteReviewSha256:review,cryptoConfig:{key,keyId:fixture.encKeyId,keySha256:fixture.encKeySha256,proofKeySha256:fixture.proofKeySha256},currentSession:async()=>({userId:actor,sessionId:session,expiresAtMs:Date.now()+30000}),readScope:async({actor:u,sessionSha256})=>admitted?rpc('scope',{actor:u,sessionSha256}):null,limitRequest:async()=>true,applyAtomic:async(v,{signal})=>{
 if(hold)await hold.promise;
 if(signal.aborted||v.actor!==actor||v.sessionSha256!==H(session)||!admitted)throw Error('scope closed');
 if(unknownBefore){unknownBefore=false;throw Error('synthetic unknown before native write');}
 const out=await rpc('act',{value:v});
 if(unknownOnce){unknownOnce=false;throw Error('synthetic response lost');}
 return out;
}};
const handler=createPendingAddressHandler(opts),disabled=createPendingAddressHandler();
const statusHandler=createPendingAddressStatusHandler({enabled:true,origin,profileId:P,profileSha256,routeReviewSha256:review,expectedRouteReviewSha256:review,currentSession:opts.currentSession,limitRequest:opts.limitRequest,readScope:async({actor:u,sessionSha256})=>readAdmitted?rpc('status_scope',{actor:u,sessionSha256}):null,readStatus:async({signal,...value})=>rpc('status',{value})});
const statusJson=JSON.stringify({version:'GS_PENDING_ADDRESS_STATUS_ROUTE_V1',mode:'test',origin,sourceSha:build.sourceSha,routeManifestSha256:build.routeManifestSha256,hostReviewSha256:review,route:'/api/gramsetu/test-pending-address/status'}),statusApproval={version:'GS_PENDING_ADDRESS_STATUS_UI_V1',manifestJson:statusJson,manifestSha256:H(statusJson)};
assert.equal((await disabled(new Request(origin))).status,503);
const direct=(path,headers,body)=>(path==='status'?statusHandler:handler)(new Request(origin+'/api/gramsetu/test-pending-address/'+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,'X-GramSetu-Expected-Actor':A,...headers},body}));
assert.equal((await direct('admit',{Origin:'https://foreign.invalid'},'{}')).status,403);
assert.equal((await direct('admit',{'X-GramSetu-Expected-Actor':B},'{}')).status,403);
assert.equal((await direct('admit',{Authorization:'Bearer fake'},'{}')).status,403);
assert.equal((await direct('admit',{},'{"extra":true}')).status,403);
assert.equal((await inspect()).revisions,0);
const summaryJson=JSON.stringify({version:'GS_SAVED_ADDRESS_ROUTE_V1',mode:'test',origin,sourceSha,routeManifestSha256:build.routeManifestSha256,hostReviewSha256:review,aclSha256:'424ae7f48436918ac3ace0f4c02968d503b40748588580f3832e09a9940bf236',route:'/api/gramsetu/saved-addresses/list'}),summaryApproval={version:'GS_RICH_SAVED_ADDRESS_UI_V1',manifestJson:summaryJson,manifestSha256:H(summaryJson)};
const browser=await chromium.launch({executablePath:process.env.GS_TEST_CHROMIUM,args:['--no-sandbox']});
try{
 for(const width of [1440,390,320]){
  const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});const page=await ctx.newPage();let pageErrors=[],unexpectedAPI=[];
  page.on('pageerror',e=>pageErrors.push(e.message));
  await ctx.route('**/*',async route=>{
   try{
    const q=route.request(),u=new URL(q.url());if(u.origin!==origin)return route.abort();
    if(u.pathname==='/api/gramsetu/auth/session')return route.fulfill({status:actor?200:401,contentType:'application/json',body:JSON.stringify(actor?{userId:actor,expiresAtMs:Date.now()+60000}:{error:'authentication_required'})});
    if(u.pathname==='/api/gramsetu/saved-addresses/list'){
     const h=await q.allHeaders(),body=q.postDataJSON();calls.push(u.pathname);
     if(actor===X||!actor||h['x-gramsetu-expected-actor']!==actor||q.method()!=='POST'||Object.keys(body).join(',')!=='offset')return route.fulfill({status:403,contentType:'application/json',body:'{"error":"saved_address_unavailable"}'});
     const v=await rpc('summary',{actor,sessionSha256:H(session),offset:body.offset});return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(v)});
    }
    if(u.pathname.startsWith('/api/gramsetu/test-pending-address/')){
     calls.push(u.pathname);const headers=await q.allHeaders();if(u.pathname.endsWith('/act'))lastActionBody=q.postData();
     const result=await (u.pathname.endsWith('/status')?statusHandler:handler)(new Request(q.url(),{method:q.method(),headers,body:q.postDataBuffer()}));
     await route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:Buffer.from(await result.arrayBuffer())});return;
    }
    if(u.pathname.startsWith('/api/')){unexpectedAPI.push(u.pathname);throw Error('unapproved API '+u.pathname);}
    if(!u.pathname.startsWith('/gramsetu/marketplace/'))return route.fulfill({status:404,body:''});
    let rel=decodeURIComponent(u.pathname.slice('/gramsetu/marketplace/'.length))||'rich-city-index.html';
    if(rel==='index.html')rel='rich-city-index.html';
    let data=overlays.get(rel);
    if(rel==='rich-city-build.js'){
     let source=data.toString();assert(source.includes('export const RICH_CITY_BUILD=null;'));
     if(mode!=='closed'){
      source=source.replace('export const RICH_CITY_BUILD=null;','export const RICH_CITY_BUILD='+JSON.stringify(build)+';');
      if(mode!=='pending-only')source=source.replace('export const RICH_CITY_SAVED_ADDRESS_UI_BUILD=null;','export const RICH_CITY_SAVED_ADDRESS_UI_BUILD='+JSON.stringify(summaryApproval)+';');
      if(mode!=='summary-only'){
       source=source.replace('export const RICH_CITY_PENDING_ADDRESS_WRITE_UI_BUILD=null;','export const RICH_CITY_PENDING_ADDRESS_WRITE_UI_BUILD='+JSON.stringify(approval)+';');
       source=source.replace('export const RICH_CITY_PENDING_ADDRESS_STATUS_UI_BUILD=null;','export const RICH_CITY_PENDING_ADDRESS_STATUS_UI_BUILD='+JSON.stringify(mode==='bad-status'?{...statusApproval,manifestSha256:'0'.repeat(64)}:statusApproval)+';');
      }
     }data=Buffer.from(source);
    }
    if(!data){const digest=pins.files[rel];if(!digest)return route.fulfill({status:404,body:''});data=await readFile(join(richRoot,rel));assert.equal(H(data),digest,'current rich source drift '+rel);}
    const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
    await route.fulfill({status:200,contentType:mime[extname(rel)]||'application/octet-stream',body:data});
   }catch(e){if(String(e.message).startsWith('current rich source drift'))pageErrors.push(e.message);try{await route.abort();}catch{}}
  });
  const panel=page.locator('[data-rich-city-panel]'),draft=page.locator('[data-rich-pending-address]'),confirmed=page.locator('[data-rich-confirmed-addresses]');
  const addressURL=baseURL+'#/workspace/customer/addresses';
  const go=async(m)=>{mode=m;if(page.url()===addressURL)await page.reload();else await page.goto(addressURL);};
  const waitBlocked=()=>page.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();
  const waitSummary=()=>confirmed.getByRole('heading',{name:'दर्ज किया गया जिला: Ujjain · पिन: 456001'}).waitFor();
  const waitList=()=>draft.getByText(/अपने लंबित और वापस लिए गए रिकॉर्ड जाँचे गए/).waitFor();
  const readyList=async()=>{await go('good');await waitSummary();await waitList();};
  const newDraft=()=>draft.getByRole('button',{name:'नया काल्पनिक पता',exact:true}).click();
  const n=calls.length,base=(await inspect()).revisions;
  await go('closed');await waitBlocked();assert.equal(calls.length,n);assert.equal(await draft.count(),0);
  await go('pending-only');await waitBlocked();assert.equal(calls.length,n);assert.equal(await draft.count(),0);
  await go('summary-only');await waitSummary();assert.equal(await draft.count(),0);
  assert.equal(calls.slice(n).filter(x=>x.includes('test-pending-address')).length,0);
  await go('bad-status');await waitSummary();assert.equal(await draft.count(),0);
  assert.equal(calls.slice(n).filter(x=>x.includes('test-pending-address')).length,0);
  readAdmitted=false;await go('good');await waitSummary();await draft.getByText(/वर्तमान रिकॉर्ड की स्थिति नहीं मिली/).waitFor();assert.equal(await draft.getByLabel('प्राप्तकर्ता का काल्पनिक नाम').isVisible(),false);assert.equal((await inspect()).revisions,base);
  readAdmitted=true;await readyList();await newDraft();
  async function fill(suffix){await page.getByLabel('प्राप्तकर्ता का काल्पनिक नाम').fill('QA TEST RECIPIENT '+suffix);await page.getByLabel('काल्पनिक घर या सड़क').fill('QA TEST ROAD '+suffix);await page.getByLabel('काल्पनिक मोहल्ला').fill('QA TEST AREA '+suffix);}
  const consent=()=>page.getByRole('checkbox',{name:'मैं यह काल्पनिक पता स्वतंत्र जाँच के लिए भेजने की पुष्टि करता/करती हूँ।'}).check();
  const revoke=async()=>{await page.getByRole('checkbox',{name:'मैं सिर्फ़ इस लंबित काल्पनिक पते को वापस लेने की पुष्टि करता/करती हूँ।'}).check();await page.getByRole('button',{name:'लंबित पता वापस लें'}).click();await page.getByText('लंबित पता वापस ले लिया गया। पुराना जाँचा पता नहीं बदला।').waitFor();};
  await fill('A');await draft.getByRole('button',{name:'पता जाँच के लिए भेजें',exact:true}).click();assert.equal((await inspect()).revisions,base);
  await consent();await page.getByRole('button',{name:'पता जाँच के लिए भेजें',exact:true}).focus();await page.keyboard.press('Enter');await draft.getByText(/संस्करण 1 स्वतंत्र जाँच/).waitFor();assert.equal((await inspect()).revisions,base+1);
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
  session='synthetic-session-A2';await page.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));await readyList();
  assert.equal(await page.getByRole('button',{name:'नया काल्पनिक पता',exact:true}).isVisible(),false);await page.getByRole('button',{name:'इस लंबित पते का नया संस्करण या वापसी'}).click();assert.equal(await page.getByLabel('प्राप्तकर्ता का काल्पनिक नाम').inputValue(),'');await revoke();assert.equal((await inspect()).revisions,base+5);
  // Foreign owner exact lookup returns unknown indistinguishable from absent; no raw metadata.
  actor=B;session='synthetic-session-B';let foreign=await (await direct('status',{'X-GramSetu-Expected-Actor':B},JSON.stringify({operation:'LOOKUP',draftId:uncertain.draftId,requestId:uncertain.requestId}))).json();assert.deepEqual(foreign,{operation:'LOOKUP',outcome:'UNKNOWN_NOT_PROVEN',record:null,current:null,testOnly:true,homeBookingEnabled:false});
  const fl=await (await direct('status',{'X-GramSetu-Expected-Actor':B},JSON.stringify({operation:'LIST',offset:0}))).json();assert.deepEqual(fl.rows,[]);
  actor=A;session='synthetic-session-A';await readyList();await newDraft();await fill('E');await consent();let release;hold={promise:new Promise(r=>release=r)};const callsBefore=calls.length;await page.getByRole('button',{name:'पता जाँच के लिए भेजें',exact:true}).click();for(let i=0;i<100&&calls.length===callsBefore;i++)await new Promise(r=>setTimeout(r,10));assert(calls.length>callsBefore);actor=B;session='synthetic-session-B';await page.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));release();hold=null;await confirmed.getByText('इस सीमित जाँचे रिकॉर्ड में कोई पता समीक्षा नहीं मिली।').waitFor();assert.equal(await confirmed.getByRole('heading',{name:'दर्ज किया गया जिला: Ujjain · पिन: 456001'}).count(),0);assert.equal(await draft.getByLabel('प्राप्तकर्ता का काल्पनिक नाम').isVisible(),false);await page.waitForTimeout(100);assert.equal((await inspect()).revisions,base+5);
  // Ambiguous response BEFORE any write, exact status absence cannot prove rejection; remain blocked.
  actor=A;session='synthetic-session-A';await readyList();await newDraft();await fill('F');await consent();unknownBefore=true;await page.getByRole('button',{name:'पता जाँच के लिए भेजें',exact:true}).click();await page.getByText(/नतीजा अभी स्पष्ट नहीं है/).waitFor();beforeCalls=calls.length;await page.getByRole('button',{name:'इस अनुरोध का नतीजा फिर जाँचें'}).click();await page.getByText(/नतीजे का पक्का रिकॉर्ड नहीं मिला/).waitFor();assert.deepEqual(calls.slice(beforeCalls),['/api/gramsetu/test-pending-address/status']);assert.equal(await page.getByRole('button',{name:'नया काल्पनिक पता',exact:true}).isVisible(),false);assert.equal((await inspect()).revisions,base+5);
  assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);assert.deepEqual(pageErrors,[]);assert.deepEqual(unexpectedAPI,[]);
  actor=X;session='synthetic-session-X';await go('good');await confirmed.getByText('अधिकृत पता समीक्षा की वर्तमान पुष्टि नहीं मिली।').waitFor();await draft.getByText('अलग वर्तमान अनुमति नहीं मिली।').waitFor();assert.equal(await draft.getByLabel('प्राप्तकर्ता का काल्पनिक नाम').isVisible(),false);assert.equal((await inspect()).revisions,base+5);
  const beforeExtra=calls.length;await page.goto(baseURL+'#/workspace/customer/addresses/extra');await waitBlocked();assert.equal(calls.filter(x=>x.includes('test-pending-address')).length,calls.slice(0,beforeExtra).filter(x=>x.includes('test-pending-address')).length);actor=A;session='synthetic-session-A';
  await ctx.close();console.log('PASS actual rich-shell Chromium '+width+' native status lookup resolves committed unknown; missing stays locked; fresh session reload owner-only metadata/edit/revoke, duplicate root denied, cross-actor/actor switch; no storage/booking/payment');
 }
 assert.equal(await rpc('negatives'),true);console.log('PASS actual status lane forged/altered/expired proof, invalid offset, seller, revoked session/profile/identity, raw table and writer denies');
}finally{await browser.close();const final=await rpc('close');native.stdin.end();assert.equal(await childExit,0);assert.equal(final.canonicalUnchanged,true);assert.equal(final.raw,0);assert.equal(final.revisions,15);assert.equal(final.encrypted,9);assert.equal(final.revoked,6);console.log('PASS actual joined rich-shell owner confirmed summary + pending status→typed HTTP→AES→signed native encrypted pending address rows; 15 revisions, 9 encrypted, 6 revokes, canonical invariants and rollback');}
