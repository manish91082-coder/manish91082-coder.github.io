// Exact 0236 safe signed scope count projection, synthetic intercepted browser.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),origin='https://gs-rich-health.invalid',base=origin+'/gramsetu/marketplace/',uid=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111',O=uid(1),F=uid(2),X=uid(3),sha=x=>createHash('sha256').update(x).digest('hex'),sourceSha='a'.repeat(40);
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
async function run(browser,width){
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});let actor=O,gate=false,badDigest=false,revoked=false,zero=false,invalid=false,stale=false,paymentReview=false,pendingPaymentCount=2,held=null;const calls=[];
 await ctx.route('**/*',async r=>{const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();const json=(v,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(v)});if(u.pathname.startsWith('/api/')){const h=await q.allHeaders();assert.equal(h.authorization,undefined);if(u.pathname==='/api/gramsetu/auth/session')return actor?json({userId:actor,expiresAtMs:Date.now()+60000}):json({error:'authentication_required'},401);assert.equal(u.pathname,'/api/gramsetu/ops-health/read');assert.equal(q.method(),'POST');assert.deepEqual(q.postDataJSON(),{p_mode:'test',p_role:'OPERATIONS_ADMIN',p_limit:30});calls.push(actor);if(revoked||actor!==O||h['x-gramsetu-expected-actor']!==actor)return json({error:'ops_health_unavailable'},403);
 const counts=zero?[]:paymentReview?[
  {code:'PROVIDER_CAPTURE_SUSPENSE',priority:1,count:1},
  {code:'PROVIDER_INTENT_REVIEW',priority:1,count:1},
  {code:'PROVIDER_PAYMENT_OPEN_OVERDUE',priority:2,count:pendingPaymentCount},
 ]:[{code:'EXPIRED_STOCK_HOLD',priority:1,count:1},{code:'FULFILMENT_OVERDUE',priority:2,count:2}];
 const value={testOnly:true,scope:'SIGNED_PICKUP_ONLY',readOnly:true,
  asOf:new Date(Date.now()-(stale?120000:0)).toISOString(),
  totalSignals:counts.reduce((n,row)=>n+row.count,0),counts,truncated:false};if(invalid)value.items=[{orderId:'FORBIDDEN_RAW'}];if(held){const h=held;held=null;h.seen();await h.wait;try{return await json(value);}catch{return;}}return json(value);}
 const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';if(rel==='rich-city-build.js'){const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'b'.repeat(64),routes:{guest:[],private:[],operations:[],auth:['session'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}},raw=JSON.stringify(m),digest=sha(raw),config={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:digest},health=JSON.stringify({version:'GS_OPS_HEALTH_ROUTE_V1',mode:'test',origin,sourceSha,routeManifestSha256:digest,hostReviewSha256:'e'.repeat(64),aclSha256:'b36a442a5848c254ffed2525574116b73bfd0c180d74b0420e32f06cb37e644a',route:'/api/gramsetu/ops-health/read'}),approval=gate?{version:'GS_RICH_OPS_HEALTH_UI_V1',manifestJson:health,manifestSha256:badDigest?'f'.repeat(64):sha(health)}:null;return r.fulfill({contentType:'text/javascript',body:'export const RICH_CITY_BUILD='+JSON.stringify(config)+';export const RICH_CITY_OPS_UI_BUILD=null;export const RICH_CITY_CATALOGUE_STOCK_BUILD=null;export const RICH_CITY_PACKET_UI_BUILD=null;export const RICH_CITY_AFTERCARE_UI_BUILD=null;export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD=null;export const RICH_CITY_OPS_HEALTH_UI_BUILD='+JSON.stringify(approval)+';'});}
 const f=path.join(root,rel==='index.html'?'rich-city-index.html':rel);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});});
 const p=await ctx.newPage(),panel=p.locator('[data-rich-city-panel]'),errors=[];p.on('pageerror',e=>errors.push(e.message));const fail=p.getByText('आवंटित संचालन स्थिति की वर्तमान पुष्टि नहीं मिली। इसे शून्य संकेत या सुरक्षित स्थिति न समझें।'),refresh=p.getByRole('button',{name:'सर्वर जाँच फिर देखें'});
 await p.goto(base+'#/workspace/ops/overview');await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(calls.length,0);gate=true;badDigest=true;await p.reload();await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(calls.length,0);badDigest=false;await p.reload();await p.getByRole('heading',{name:'पहले जाँचें'}).waitFor();await p.getByText('समय पूरा हुआ स्टॉक होल्ड · 1').waitFor();await p.getByText('सामान सौंपने की तय अवधि पूरी · 2').waitFor();assert.equal(await panel.locator('input,form').count(),0);
 const beforePaymentReview=calls.length;
 paymentReview=true;
 let enterRefresh,releaseRefresh;
 const refreshing=new Promise(resolve=>{enterRefresh=resolve;});
 held={seen:enterRefresh,wait:new Promise(resolve=>{releaseRefresh=resolve;})};
 try{
  await refresh.press('Enter');
  await refreshing;
  assert.equal(await refresh.getAttribute('aria-disabled'),'true');
  assert(await refresh.evaluate(button=>document.activeElement===button));
  assert.equal(await panel.locator('article').count(),0);
  await refresh.press('Enter');
  assert.equal(calls.length,beforePaymentReview+1);
 }finally{releaseRefresh();}
 const urgent=panel.getByRole('article').filter({has:p.getByRole('heading',{name:'पहले जाँचें',exact:true})});
 const today=panel.getByRole('article').filter({has:p.getByRole('heading',{name:'आज जाँचें',exact:true})});
 await urgent.getByText('अनिश्चित भुगतान की स्वतंत्र जाँच · 1',{exact:true}).waitFor();
 await urgent.getByText('भुगतान की स्वतंत्र जाँच जरूरी · 1',{exact:true}).waitFor();
 await today.getByText('भुगतान लंबित · 2',{exact:true}).waitFor();
 assert.equal(calls.length,beforePaymentReview+1);
 assert.deepEqual(await panel.getByRole('button').allTextContents(),['सर्वर जाँच फिर देखें']);
 assert.equal(await panel.locator('input,form,a').count(),0);
 assert.equal(await panel.getByText('समय पूरा हुआ स्टॉक होल्ड · 1',{exact:true}).count(),0);

 // A stale response must not imply that a verified capture cleared the queue.
 pendingPaymentCount=1;
 assert(await refresh.evaluate(button=>document.activeElement===button));
 assert.equal(await refresh.getAttribute('aria-disabled'),null);
 stale=true;
 await refresh.press('Enter');
 await fail.waitFor();
 assert.equal(await panel.locator('article').count(),0);
 assert(await refresh.evaluate(button=>document.activeElement===button));
 assert.equal(await refresh.getAttribute('aria-disabled'),null);
 stale=false;
 await refresh.click();
 await today.getByText('भुगतान लंबित · 1',{exact:true}).waitFor();
 await urgent.getByText('अनिश्चित भुगतान की स्वतंत्र जाँच · 1',{exact:true}).waitFor();
 await urgent.getByText('भुगतान की स्वतंत्र जाँच जरूरी · 1',{exact:true}).waitFor();
 assert.equal(await today.getByText('भुगतान लंबित · 2',{exact:true}).count(),0);
 assert.equal(calls.length,beforePaymentReview+3);
 assert.deepEqual(await panel.getByRole('button').allTextContents(),['सर्वर जाँच फिर देखें']);
 paymentReview=false;
 zero=true;await refresh.click();await p.getByText('इस स्वीकृत सीमित पिकअप प्रोफ़ाइल की तय श्रेणियों में इस पढ़ने के समय कोई संकेत नहीं मिला। यह पूरे सिस्टम की सुरक्षा पुष्टि नहीं।').waitFor();zero=false;invalid=true;await refresh.click();await fail.waitFor();assert.equal(await panel.locator('article').count(),0);assert(!(await panel.innerText()).includes('FORBIDDEN_RAW'));invalid=false;
 stale=true;await refresh.click();await fail.waitFor();assert.equal(await panel.locator('article').count(),0);stale=false;
 revoked=true;await refresh.click();await fail.waitFor();assert.equal(await panel.locator('article').count(),0);revoked=false;
 let seen,release;held={seen:()=>seen(),wait:new Promise(r=>release=r)};const pending=new Promise(r=>seen=r);await refresh.click();await pending;actor=F;await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));assert.equal(await panel.locator('article').count(),0);release();await p.reload();await fail.waitFor();assert.equal(await panel.locator('article').count(),0);
 actor=null;await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));await p.reload();await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();actor=X;await p.reload();await fail.waitFor();const count=calls.length;for(const path of ['/workspace/ops/orders','/workspace/ops/logistics','/workspace/ops/overview/extra']){await p.goto(base+'#'+path);await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();}assert.equal(calls.length,count);assert.deepEqual(errors,[]);await ctx.close();console.log('PASS V16 signed pickup only Ops safe counts/priority/asOf, zero not global, stale/foreign/revoked/held response deny, one keyboard refresh with retained focus',width);
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [1440,390])await run(b,w);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});
