// Exact 0236 safe signed scope count projection, synthetic intercepted browser.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),origin='https://gs-rich-work.invalid',base=origin+'/gramsetu/marketplace/',uid=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111',O=uid(1),F=uid(2),X=uid(3),sha=x=>createHash('sha256').update(x).digest('hex'),sourceSha='a'.repeat(40);
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
async function run(browser,width){
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});let actor=O,gate=false,badDigest=false,one=false,revoked=false,zero=false,invalid=false,stale=false,held=null;const calls=[];
 await ctx.route('**/*',async r=>{const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();const json=(v,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(v)});if(u.pathname.startsWith('/api/')){const h=await q.allHeaders();assert.equal(h.authorization,undefined);if(u.pathname==='/api/gramsetu/auth/session')return actor?json({userId:actor,expiresAtMs:Date.now()+60000}):json({error:'authentication_required'},401);const match=/^\/api\/gramsetu\/ops-work\/(orders|logistics)$/.exec(u.pathname);assert(match);const action=match[1];assert.equal(q.method(),'POST');assert.deepEqual(q.postDataJSON(),{p_limit:20});calls.push(actor);if(revoked||actor!==O||h['x-gramsetu-expected-actor']!==actor)return json({error:'ops_health_unavailable'},403);
 const row={workRef:'GS-OPS-ABCDEF0123456789ABCDEF01',orderState:'DELIVERED',...(action==='logistics'?{reservationState:'CONSUMED',lotState:'AVAILABLE',sellerAccepted:true,packedRecorded:true,handoverRecorded:true}:{})},value={testOnly:true,scope:'SIGNED_PICKUP_ONLY',readOnly:true,asOf:new Date(Date.now()-(stale?120000:0)).toISOString(),totalOrders:zero?0:1,rows:zero?[]:[row],truncated:false};if(invalid&&!zero)value.rows[0].orderId='FORBIDDEN_RAW';if(held){const h=held;held=null;h.seen();await h.wait;try{return h.fail?await json({error:'temporarily_unavailable'},503):await json(value);}catch{return;}}return json(value);}
 const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';if(rel==='rich-city-build.js'){const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'b'.repeat(64),routes:{guest:[],private:[],operations:[],auth:['session'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}},raw=JSON.stringify(m),digest=sha(raw),config={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:digest},health=JSON.stringify({version:'GS_OPS_WORK_ROUTE_V1',mode:'test',origin,sourceSha,routeManifestSha256:digest,hostReviewSha256:'e'.repeat(64),aclSha256:'d1d56ddb9697b4c2326adf3edff3a68797a669b40f54947e8368056f836e46b3',actions:one?['orders']:['orders','logistics']}),approval=gate?{version:'GS_RICH_OPS_WORK_UI_V1',manifestJson:health,manifestSha256:badDigest?'f'.repeat(64):sha(health)}:null;return r.fulfill({contentType:'text/javascript',body:'export const RICH_CITY_BUILD='+JSON.stringify(config)+';export const RICH_CITY_OPS_UI_BUILD=null;export const RICH_CITY_CATALOGUE_STOCK_BUILD=null;export const RICH_CITY_PACKET_UI_BUILD=null;export const RICH_CITY_AFTERCARE_UI_BUILD=null;export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD=null;export const RICH_CITY_OPS_WORK_UI_BUILD='+JSON.stringify(approval)+';'});}
 const f=path.join(root,rel==='index.html'?'rich-city-index.html':rel);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});});
 const p=await ctx.newPage(),panel=p.locator('[data-rich-city-panel]'),errors=[];p.on('pageerror',e=>errors.push(e.message));const fail=p.getByText('आवंटित रिकॉर्ड की वर्तमान पुष्टि नहीं मिली। इसे खाली या सुरक्षित स्थिति न मानें।'),refresh=p.getByRole('button',{name:'सर्वर स्थिति फिर देखें'});
 const toLogistics=panel.getByRole('link',{name:'पिकअप परिवहन की स्थिति देखें'});
 const toOrders=panel.getByRole('link',{name:'आवंटित पिकअप ऑर्डर देखें'});
 const workRow=panel.getByRole('heading',{name:'GS-OPS-ABCDEF0123456789ABCDEF01'});
 async function keyboardRetry(action){
  await workRow.waitFor();
  const before=calls.length;
  let seen,release;
  const pending=new Promise(resolve=>seen=resolve);
  held={seen,wait:new Promise(resolve=>release=resolve),fail:true};
  try{
   await refresh.focus();await p.keyboard.press('Enter');await pending;
   assert.equal(await refresh.getAttribute('aria-disabled'),'true');
   assert(await refresh.evaluate(el=>el===document.activeElement));
   assert.equal(await panel.locator('article').count(),0);
   await p.keyboard.press('Space');await p.keyboard.press('Enter');
   assert.equal(calls.length,before+1);
  }finally{release();}
  await fail.waitFor();
  assert.equal(await panel.locator('article').count(),0);
  assert.equal(await refresh.getAttribute('aria-disabled'),null);
  assert(await refresh.evaluate(el=>el===document.activeElement));
  await p.keyboard.press('Space');
  await workRow.waitFor();
  assert.equal(calls.length,before+2);
  assert(await refresh.evaluate(el=>el===document.activeElement));
  console.log('PASS Ops keyboard slow read, scoped failure and explicit retry',action,width);
 }
 await p.goto(base+'#/workspace/ops/orders');await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(calls.length,0);gate=true;badDigest=true;await p.reload();await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(calls.length,0);badDigest=false;one=true;await p.reload();await p.getByRole('heading',{name:'GS-OPS-ABCDEF0123456789ABCDEF01'}).waitFor();assert.equal(await panel.getByText('आरक्षण',{exact:true}).count(),0);assert.equal(await toLogistics.count(),0);await p.goto(base+'#/workspace/ops/logistics');await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();one=false;await p.reload();await p.getByRole('heading',{name:'GS-OPS-ABCDEF0123456789ABCDEF01'}).waitFor();await p.getByText('सामान सौंपने का प्रमाण',{exact:true}).waitFor();assert.equal(await panel.locator('input,form').count(),0);
 assert.equal(await toOrders.getAttribute('href'),'#/workspace/ops/orders');
 await toOrders.click();await toLogistics.waitFor();assert.equal(await panel.getByText('आरक्षण',{exact:true}).count(),0);
 await keyboardRetry('orders');
 assert.equal(await toLogistics.getAttribute('href'),'#/workspace/ops/logistics');
 await toLogistics.click();await p.getByText('सामान सौंपने का प्रमाण',{exact:true}).waitFor();
 await keyboardRetry('logistics');
 zero=true;await refresh.click();await p.getByText('इस स्वीकृत सीमित प्रोफ़ाइल में इस समय कोई आवंटित रिकॉर्ड नहीं मिला।').waitFor();assert.equal(await toOrders.count(),0);zero=false;invalid=true;await refresh.click();await fail.waitFor();assert.equal(await panel.locator('article').count(),0);assert(!(await panel.innerText()).includes('FORBIDDEN_RAW'));invalid=false;
 stale=true;await refresh.click();await fail.waitFor();assert.equal(await panel.locator('article').count(),0);stale=false;

 revoked=true;await refresh.click();await fail.waitFor();assert.equal(await panel.locator('article').count(),0);assert.equal(await toOrders.count(),0);revoked=false;
 let seen,release;held={seen:()=>seen(),wait:new Promise(r=>release=r)};const pending=new Promise(r=>seen=r);await refresh.click();await pending;actor=F;await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));assert.equal(await panel.locator('article').count(),0);release();await p.reload();await fail.waitFor();assert.equal(await panel.locator('article').count(),0);
 actor=null;await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));await p.reload();await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();actor=X;await p.reload();await fail.waitFor();const count=calls.length;for(const path of ['/workspace/ops/orders/extra','/workspace/ops/logistics/extra','/workspace/ops/overview']){await p.goto(base+'#'+path);await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();}assert.equal(calls.length,count);assert.deepEqual(errors,[]);await ctx.close();console.log('PASS V20 signed pickup only Ops distinct order/logistics safe row, fresh scoped navigation, zero not global, stale/foreign/revoked/held response deny',width);
}
async function checkCalendar(browser,width){
 const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});
 try{
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origin)return route.abort();
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<main></main>'});
   if(url.pathname==='/rich-ops-work.mjs')return route.fulfill({contentType:'text/javascript',path:path.join(root,'rich-ops-work.mjs')});
   return route.abort();
  });
  await page.goto(origin);
  await page.clock.setFixedTime(new Date('2026-03-02T12:00:00.000Z'));
  await page.evaluate(async()=>{
   const {mountOpsWork}=await import('/rich-ops-work.mjs');
   window.qaAsOf='2026-03-02T12:00:00.000Z';
   mountOpsWork(document.querySelector('main'),{action:'orders',isCurrent:()=>true,reader:async()=>({
    testOnly:true,scope:'SIGNED_PICKUP_ONLY',readOnly:true,asOf:window.qaAsOf,totalOrders:1,
    rows:[{workRef:'GS-OPS-ABCDEF0123456789ABCDEF01',orderState:'DELIVERED'}],truncated:false
   })});
  });
  const row=page.getByRole('heading',{name:'GS-OPS-ABCDEF0123456789ABCDEF01'});
  const refresh=page.getByRole('button',{name:'सर्वर स्थिति फिर देखें'});
  await row.waitFor();
  await page.evaluate(()=>{window.qaAsOf='2026-02-30T12:00:00.000Z';});
  await refresh.click();
  await page.getByRole('status').filter({hasText:/आवंटित रिकॉर्ड की वर्तमान पुष्टि नहीं मिली/}).waitFor({timeout:2500});
  assert.equal(await row.count(),0);
  await page.evaluate(()=>{window.qaAsOf='2026-03-02T12:00:00.000Z';});
  await refresh.click();await row.waitFor();
  console.log('PASS malformed UTC calendar rejected and exact current refresh recovered',width);
 }finally{await page.close();}
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [1440,390]){await checkCalendar(b,w);await run(b,w);}}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});
