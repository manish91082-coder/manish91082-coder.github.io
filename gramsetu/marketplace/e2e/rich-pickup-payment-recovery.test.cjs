/* Current original rich shell and existing reviewed synthetic local payment group.
 * All endpoints intercepted; no real provider, account, credentials or payments. */
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),origin='https://gs-payment-recovery.invalid',base=origin+'/gramsetu/marketplace/',sourceSha=process.env.GS_EXPECTED_SOURCE_SHA||'fb52d76fb79eba6496941f4769e8f3e21df8e4dc',U='11111111-1111-4111-8111-111111111111',Other='22222222-2222-4222-8222-222222222222',O='55555555-5555-4555-8555-555555555555',foreign='77777777-7777-4777-8777-777777777777',pg='order_LOCALPAYTEST1',pid='pay_LOCALPAYTEST1',sig='ab'.repeat(32);
if(process.env.GS_EXPECTED_SOURCE_SHA){assert.match(sourceSha,/^[a-f0-9]{40}$/);assert.equal(require('node:child_process').execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),sourceSha)}
const hash=x=>createHash('sha256').update(x).digest('hex'),mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.webmanifest':'application/manifest+json'};
const row={order_id:O,order_number:'QA payment order',order_status:'SELLER_ACCEPTED',payment_status:'NOT_STARTED',amount_minor:3000,currency:'INR',quantity:1,product_name:'QA exact payment item',seller_name:'QA seller',pickup_site_name:'QA site',mode:'test',proof_reissue_possible:false};
async function run(browser,width,mode){
 const payment=mode==='null'?[]:mode==='status-only'?['status']:['session','checkout','status'],routes={guest:[],private:['list_my_city_commercial_orders'],operations:[],auth:['session','signin','logout'],payment,packet:[],aftercare:[],refundStatus:[]},routeManifestJson=JSON.stringify({version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:hash('local review'),routes,offerArtifacts:{}}),build={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson,routeManifestSha256:hash(routeManifestJson)},approval={version:'GS_RICH_LOCAL_TEST_PAYMENT_UI_V1',mode:'test',sourceSha,origin,routeManifestSha256:build.routeManifestSha256,reviewSha256:hash('independent local test payment')};
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),page=await ctx.newPage();let actor=U,state=mode==='status-only'?{order_status:'PAYMENT_PENDING',payment_status:'PENDING'}:{},statusKind='PENDING',statusReplyOverride=null,holdStart=null,holdCallback=null;const counts={start:0,callback:0,checkout:0,status:0},errors=[],unexpected=[];
 page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url());if(u.origin!==origin){unexpected.push(u.origin);return r.abort();}const json=(v,status=200)=>r.fulfill({status,contentType:'application/json; charset=utf-8',body:JSON.stringify(v)});
  if(u.pathname==='/api/gramsetu/auth/session')return actor?json({userId:actor,expiresAtMs:Date.now()+60000}):json({error:'authentication_required'},401);
  if(u.pathname==='/api/gramsetu/rpc/private/list_my_city_commercial_orders'){assert.equal(req.headers()['x-gramsetu-expected-actor'],actor);return json({value:actor===U?[{...row,...state}]:[]});}
  if(u.pathname.startsWith('/api/gramsetu/payment/')||u.pathname==='/api/gramsetu/local-test/payment-callback'){
   const a=req.postDataJSON(),h=req.headers();assert.equal(h['x-gramsetu-expected-actor'],U);assert.equal(actor,U);
   if(u.pathname.endsWith('/session')){counts.start++;assert.equal(counts.start,1);assert.deepEqual(a,{orderId:O});state={order_status:'PAYMENT_PENDING',payment_status:'PENDING'};if(holdStart){const h=holdStart;holdStart=null;h.seen();await h.wait;}
    if(mode==='lost-start')return json({error:'payment_creation_review_required'},503);
    return json({orderId:mode==='wrong-prepared'?foreign:O,checkout:{keyId:'rzp_test_LOCALPAYTEST',providerOrderId:pg,amountMinor:mode==='wrong-amount'?3001:3000,currency:'INR',mode:'test'}});
   }
   if(u.pathname.endsWith('/payment-callback')){counts.callback++;assert.equal(counts.callback,1);assert.deepEqual(a,{providerOrderId:pg,amountMinor:3000});if(holdCallback){const h=holdCallback;holdCallback=null;h.seen();await h.wait;}
    return json({providerOrderId:mode==='wrong-callback'?'order_LOCALOTHER':pg,providerPaymentId:pid,signature:sig});
   }
   if(u.pathname.endsWith('/checkout')){counts.checkout++;assert.equal(counts.checkout,1);assert.deepEqual(a,{orderId:O,providerPaymentId:pid,providerOrderId:pg,signature:sig});state={order_status:'PACKED',payment_status:'CAPTURED'};statusKind='CAPTURED';if(mode==='lost-confirm')return json({error:'payment_unavailable'},503);return json(mode==='wrong-confirm'?{orderId:foreign,status:'CAPTURED',amountMinor:3000,currency:'INR'}:{orderId:O,status:'CAPTURED',amountMinor:3000,currency:'INR'});}
   if(u.pathname.endsWith('/status')){counts.status++;assert.deepEqual(a,{orderId:O});if(statusKind==='UNAVAILABLE')return json({error:'not_found'},404);return json(statusReplyOverride??{orderId:O,status:statusKind,amountMinor:3000,currency:'INR'});}
  }
  if(u.pathname.startsWith('/api/')){unexpected.push(u.pathname);return r.fulfill({status:403,body:''});}
  const relative=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';
  if(relative==='rich-city-build.js'){let code=fs.readFileSync(path.join(root,relative),'utf8').replace(/^export const RICH_CITY_BUILD=null;$/m,'export const RICH_CITY_BUILD='+JSON.stringify(build)+';');if(mode!=='null')code=code.replace(/^export const RICH_CITY_LOCAL_TEST_PAYMENT_UI_BUILD=null;$/m,'export const RICH_CITY_LOCAL_TEST_PAYMENT_UI_BUILD='+JSON.stringify(approval)+';');return r.fulfill({contentType:'text/javascript',body:code});}
  const f=path.join(root,relative==='index.html'?'rich-city-index.html':relative);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
 });
 await page.goto(base+'#/workspace/customer/orders');const card=page.locator('[data-commercial-order="'+O+'"]');await card.waitFor();const pay=card.getByRole('button',{name:'सुरक्षित भुगतान खोलें'}),read=card.getByRole('button',{name:'सिर्फ भुगतान की सर्वर स्थिति जाँचें'}),box=card.locator('[data-city-payment-state]');await box.waitFor();
 const noStart=async()=>{assert.equal(await pay.count(),0);assert.equal(counts.start,mode==='status-only'||mode==='null'?0:1);};
 async function statusRead(text){const n=counts.status;const got=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/gramsetu/payment/status');await Promise.all([got,read.click()]);await box.getByText(text).waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('[data-city-payment-state] button')].some(b=>b.textContent==='सिर्फ भुगतान की सर्वर स्थिति जाँचें'&&!b.disabled));assert.equal(counts.status,n+1);}

 if(mode==='null'){await card.getByText('भुगतान सेवा अभी सक्रिय नहीं है।').waitFor();await noStart();assert.equal(await read.count(),0);}
 else if(mode==='status-only'){
  await noStart();statusKind='UNAVAILABLE';await statusRead(/पक्की पुष्टि नहीं मिली/);await noStart();statusKind='PENDING';await statusRead(/सर्वर पुष्टि: पुष्टि बाकी/);await noStart();assert.equal(counts.checkout,0);
 }else if(mode==='expired-session'){
  let seen,release;const seenP=new Promise(r=>seen=r),wait=new Promise(r=>release=r);holdStart={seen,wait};await pay.click();await seenP;actor=null;await page.evaluate(()=>window.dispatchEvent(new StorageEvent('storage',{key:'gramsetu-rich-account-session-v1'})));release();await page.waitForFunction(()=>!document.querySelector('[data-commercial-order]'));assert.equal(await page.locator('dialog').count(),0);assert.equal(counts.callback,0);assert.equal(counts.checkout,0);assert.equal(counts.start,1);
 }else{
  await pay.click();await pay.waitFor({state:"detached"});
  if(['lost-start','wrong-prepared','wrong-amount'].includes(mode)){
   await box.getByText(/भुगतान की स्थिति अभी स्पष्ट नहीं है/).waitFor();assert.equal(await page.locator('dialog').count(),0);assert.equal(counts.callback,0);assert.equal(counts.checkout,0);
  }else if(mode==='dismiss'){
   await page.getByRole('button',{name:'वापस जाएँ'}).click();await box.getByText(/भुगतान विंडो बंद हुई/).waitFor();assert.equal(counts.callback,0);assert.equal(counts.checkout,0);
  }else if(mode==='late-callback'){
   let seen,release;const seenP=new Promise(r=>seen=r),wait=new Promise(r=>release=r);holdCallback={seen,wait};await page.getByRole('button',{name:'काल्पनिक भुगतान पुष्टि करें'}).click();await seenP;actor=Other;await page.evaluate(()=>window.dispatchEvent(new StorageEvent('storage',{key:'gramsetu-rich-account-session-v1'})));release();await page.getByText('अभी कोई ऑर्डर नहीं मिला।').waitFor();assert.equal(await card.count(),0);assert.equal(counts.checkout,0);
  }else{
   const confirm=page.getByRole('button',{name:'काल्पनिक भुगतान पुष्टि करें'});await confirm.waitFor();await confirm.evaluate(b=>{b.click();b.click();});await page.locator('dialog').waitFor({state:"detached"});
   if(mode==='known'){await page.getByText('भुगतान की सर्वर पुष्टि: सर्वर ने प्राप्त बताया। दोबारा भुगतान न करें।',{exact:true}).first().waitFor();assert.equal(counts.checkout,1);}
   else{await box.getByText(/भुगतान की स्थिति अभी स्पष्ट नहीं है/).waitFor();assert.equal(counts.checkout,mode==='wrong-callback'?0:1);}
  }
  if(mode!=='late-callback'){
   await noStart();assert.equal(counts.start,1);
   // Foreign/mismatched canonical readback is never a new payment permission.
   statusReplyOverride={orderId:foreign,status:'CAPTURED',amountMinor:3000,currency:'INR'};await statusRead(/पक्की पुष्टि नहीं मिली/);await noStart();
   statusReplyOverride={orderId:O,status:'CAPTURED',amountMinor:3001,currency:'INR'};await statusRead(/पक्की पुष्टि नहीं मिली/);await noStart();statusReplyOverride=null;
   statusKind='UNAVAILABLE';await statusRead(/पक्की पुष्टि नहीं मिली/);await noStart();
   statusKind=state.payment_status==='CAPTURED'?'CAPTURED':'REVIEW';await statusRead(/भुगतान की सर्वर पुष्टि:/);await noStart();
   await page.reload();await card.waitFor();assert.equal(await pay.count(),0);assert.equal(counts.start,1);assert.equal(counts.checkout,['known','lost-confirm','wrong-confirm'].includes(mode)?1:0);
  }
 }
 assert.equal(await page.evaluate(refs=>refs.some(x=>JSON.stringify([localStorage,sessionStorage]).includes(x)),[pg,pid,sig]),false);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await ctx.close();console.log('PASS current rich payment no blind replay',width,mode,JSON.stringify(counts));
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const width of [1440,390])for(const mode of ['null','status-only','lost-start','wrong-prepared','wrong-amount','dismiss','wrong-callback','late-callback','expired-session','lost-confirm','wrong-confirm','known'])await run(b,width,mode);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1)});
