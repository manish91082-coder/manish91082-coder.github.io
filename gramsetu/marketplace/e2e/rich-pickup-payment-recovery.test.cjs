/* Current original rich shell and existing reviewed synthetic local payment group.
 * All endpoints intercepted; no real provider, account, credentials or payments. */
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),origin='https://gs-payment-recovery.invalid',base=origin+'/gramsetu/marketplace/',sourceSha=process.env.GS_EXPECTED_SOURCE_SHA||'fb52d76fb79eba6496941f4769e8f3e21df8e4dc',U='11111111-1111-4111-8111-111111111111',Other='22222222-2222-4222-8222-222222222222',O='55555555-5555-4555-8555-555555555555',foreign='77777777-7777-4777-8777-777777777777',pg='order_LOCALPAYTEST1',pid='pay_LOCALPAYTEST1',sig='ab'.repeat(32);
if(process.env.GS_EXPECTED_SOURCE_SHA){assert.match(sourceSha,/^[a-f0-9]{40}$/);assert.equal(require('node:child_process').execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),sourceSha)}
const hash=x=>createHash('sha256').update(x).digest('hex'),mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.webmanifest':'application/manifest+json'};
const row={order_id:O,order_number:'QA payment order',order_status:'SELLER_ACCEPTED',payment_status:'NOT_STARTED',amount_minor:3000,currency:'INR',quantity:1,product_name:'QA exact payment item',seller_name:'QA seller',pickup_site_name:'QA site',pickup_site_active:true,seller_of_record_id:Other,sale_model:'INDEPENDENT_SELLER_ONLINE',opens_at:'2026-12-22T10:00:00Z',closes_at:'2026-12-22T12:00:00Z',mode:'test',proof_reissue_possible:false};
const ticketId='55555555-5555-4555-8555-555555555556';
const supportMessage='QA existing post-capture return support';
const refundLabel='GS-REF-ABCDEF012345';
const supportPath='/workspace/customer/support',refundPath='/workspace/customer/refund-status';
const supportMethods=['list_my_city_commercial_support','read_my_city_commercial_support_case'];
async function run(browser,width,mode){
 const aftercare=mode==='lost-confirm-reload';
 const payment=mode==='null'?[]:mode==='status-only'?['status']:['session','checkout','status'],routes={guest:[],private:['list_my_city_commercial_orders'],operations:[],auth:['session','signin','logout'],payment,packet:[],aftercare:aftercare?supportMethods:[],refundStatus:aftercare?['owner-list','owner-read']:[]},routeManifestJson=JSON.stringify({version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:hash('local review'),routes,offerArtifacts:{}}),build={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson,routeManifestSha256:hash(routeManifestJson)},approval={version:'GS_RICH_LOCAL_TEST_PAYMENT_UI_V1',mode:'test',sourceSha,origin,routeManifestSha256:build.routeManifestSha256,reviewSha256:hash('independent local test payment')};
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),page=await ctx.newPage();let actor=U,state=mode==='status-only'?{order_status:'PAYMENT_PENDING',payment_status:'PENDING'}:{},statusKind='PENDING',statusReplyOverride=null,holdStart=null,holdCallback=null;const counts={start:0,callback:0,checkout:0,status:0},errors=[],unexpected=[];
 const refundHandle=hash('refund fixture '+O),aftercareCalls=[];
 let refundRecorded=false,holdOrders=null,failOrders=false;
 if(mode==='closed-centre'||mode==='status-only')state.pickup_site_active=false;
 if(mode==='legacy-centre')state.pickup_site_active=undefined;
 page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url());if(u.origin!==origin){unexpected.push(u.origin);return r.abort();}const json=(v,status=200)=>r.fulfill({status,contentType:'application/json; charset=utf-8',body:JSON.stringify(v)});
  if(u.pathname==='/api/gramsetu/auth/session')return actor?json({userId:actor,expiresAtMs:Date.now()+60000}):json({error:'authentication_required'},401);
  if(u.pathname==='/api/gramsetu/rpc/private/list_my_city_commercial_orders'){assert.equal(req.headers()['x-gramsetu-expected-actor'],actor);
   if(holdOrders){const h=holdOrders;holdOrders=null;h.seen();await h.wait;}
   if(failOrders)return json({error:'unavailable'},503);
   const orderStatus=mode==='lost-confirm-reload'&&counts.checkout===1&&counts.status===0
    ?{order_status:'PAYMENT_PENDING',payment_status:'PENDING'}:state;
   return json({value:actor===U?[{...row,...orderStatus}]:[]});}
  if(u.pathname.startsWith('/api/gramsetu/payment/')||u.pathname==='/api/gramsetu/local-test/payment-callback'){
   const a=req.postDataJSON(),h=req.headers();assert.equal(h['x-gramsetu-expected-actor'],U);assert.equal(actor,U);
   if(u.pathname.endsWith('/session')){counts.start++;assert.equal(counts.start,1);assert.deepEqual(a,{orderId:O});state={order_status:'PAYMENT_PENDING',payment_status:'PENDING'};if(holdStart){const h=holdStart;holdStart=null;h.seen();await h.wait;}
    if(mode==='lost-start')return json({error:'payment_creation_review_required'},503);
    return json({orderId:mode==='wrong-prepared'?foreign:O,checkout:{keyId:mode==='array-key'?['rzp_test_LOCALPAYTEST']:'rzp_test_LOCALPAYTEST',providerOrderId:mode==='array-provider'?[pg]:pg,amountMinor:mode==='wrong-amount'?3001:3000,currency:'INR',mode:'test'}});
   }
   if(u.pathname.endsWith('/payment-callback')){counts.callback++;assert.equal(counts.callback,1);assert.deepEqual(a,{providerOrderId:pg,amountMinor:3000});if(holdCallback){const h=holdCallback;holdCallback=null;h.seen();await h.wait;}
    return json({providerOrderId:mode==='wrong-callback'?'order_LOCALOTHER':pg,providerPaymentId:mode==='array-payment'?[pid]:pid,signature:mode==='array-signature'?[sig]:sig});
   }
   if(u.pathname.endsWith('/checkout')){counts.checkout++;assert.equal(counts.checkout,1);assert.deepEqual(a,{orderId:O,providerPaymentId:pid,providerOrderId:pg,signature:sig});state={order_status:'PACKED',payment_status:'CAPTURED'};statusKind='CAPTURED';if(mode==='lost-confirm'||mode==='lost-confirm-reload')return json({error:'payment_unavailable'},503);return json(mode==='wrong-confirm'?{orderId:foreign,status:'CAPTURED',amountMinor:3000,currency:'INR'}:{orderId:O,status:'CAPTURED',amountMinor:3000,currency:'INR'});}
   if(u.pathname.endsWith('/status')){counts.status++;assert.deepEqual(a,{orderId:O});if(statusKind==='UNAVAILABLE')return json({error:'not_found'},404);return json(statusReplyOverride??{orderId:O,status:statusKind,amountMinor:3000,currency:'INR'});}
  }
  if(aftercare&&(u.pathname.startsWith('/api/gramsetu/aftercare/private/')||u.pathname.startsWith('/api/gramsetu/refund-status/'))){
   assert.equal(req.method(),'POST');
   assert.equal(req.headers()['x-gramsetu-expected-actor'],actor);
   const method=u.pathname.split('/').at(-1),args=req.postDataJSON();
   aftercareCalls.push([actor,method]);
   const date='2026-12-21T01:00:00.000Z';
   if(method===supportMethods[0]){
    return json({value:actor===U?[{ticket_id:ticketId,category:'PRODUCT',mode:'test',created_at:date,ticket_status:'OPEN',revision:0,is_owner:true,is_assigned_support:false}]:[]});
   }
   if(method===supportMethods[1]){
    assert.equal(actor,U);assert.equal(args.p_ticket_id,ticketId);
    return json({value:{ticket_id:ticketId,revision:0,history:[{revision:0,action:'OPEN',message:supportMessage,actor_role:'CUSTOMER',created_at:date,status:'OPEN'}]}});
   }
   const refund={handle:refundHandle,orderLabel:refundLabel,state:refundRecorded?'REFUNDED':'REVIEW',amountMinor:2500,recordedRefundMinor:refundRecorded?2500:0,currency:'INR',kind:'RETURN',canonicalRecorded:refundRecorded};
   if(u.pathname==='/api/gramsetu/refund-status/owner/list'){
    assert.deepEqual(args,{offset:0});return json({rows:actor===U?[refund]:[],nextOffset:null});
   }
   if(u.pathname==='/api/gramsetu/refund-status/owner/read'){
    assert.equal(actor,U);assert.deepEqual(args,{offset:0,handle:refundHandle});return json(refund);
   }
  }
  if(u.pathname.startsWith('/api/')){unexpected.push(u.pathname);return r.fulfill({status:403,body:''});}
  const relative=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';
  if(relative==='rich-city-build.js'){let code=fs.readFileSync(path.join(root,relative),'utf8').replace(/^export const RICH_CITY_BUILD=null;$/m,'export const RICH_CITY_BUILD='+JSON.stringify(build)+';');if(mode!=='null')code=code.replace(/^export const RICH_CITY_LOCAL_TEST_PAYMENT_UI_BUILD=null;$/m,'export const RICH_CITY_LOCAL_TEST_PAYMENT_UI_BUILD='+JSON.stringify(approval)+';');if(aftercare){
    const review={mode:'test',sourceSha,routeManifestSha256:build.routeManifestSha256,uiReviewSha256:hash('independent aftercare read')};
    code=code.replace(/^export const RICH_CITY_AFTERCARE_UI_BUILD=null;$/m,'export const RICH_CITY_AFTERCARE_UI_BUILD='+JSON.stringify({...review,version:'GS_RICH_AFTERCARE_UI_V1',groups:['buyerSupportRead']})+';');
    code=code.replace(/^export const RICH_CITY_REFUND_UI_BUILD=null;$/m,'export const RICH_CITY_REFUND_UI_BUILD='+JSON.stringify({...review,version:'GS_RICH_REFUND_UI_V1',roles:['owner']})+';');
   }
   return r.fulfill({contentType:'text/javascript',body:code});}
  const f=path.join(root,relative==='index.html'?'rich-city-index.html':relative);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
 });
 await page.goto(base+'#/workspace/customer/orders');const card=page.locator('[data-commercial-order="'+O+'"]');await card.waitFor();const pay=card.getByRole('button',{name:'सुरक्षित भुगतान खोलें'}),read=card.getByRole('button',{name:'सिर्फ भुगतान की सर्वर स्थिति जाँचें'}),box=card.locator('[data-city-payment-state]');await box.waitFor();
 const noStart=async()=>{assert.equal(await pay.count(),0);assert.equal(counts.start,mode==='status-only'||mode==='null'?0:1);};
 async function statusRead(text,timeout=10000){const n=counts.status;const got=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/gramsetu/payment/status');await Promise.all([got,read.click()]);await box.getByText(text).waitFor({timeout});await page.waitForFunction(()=>[...document.querySelectorAll('[data-city-payment-state] button')].some(b=>b.textContent==='सिर्फ भुगतान की सर्वर स्थिति जाँचें'&&!b.disabled));assert.equal(counts.status,n+1);}

 if(mode==='closed-centre'||mode==='legacy-centre'){
  assert.equal(await pay.count(),0);
  assert.equal(counts.start,0);
  await box.getByText(/भुगतान बंद/).waitFor({timeout:2500});
 }else if(mode==='switch-before-pay'){
  let seen,release;
  const pending=new Promise(resolve=>seen=resolve),wait=new Promise(resolve=>release=resolve);
  holdOrders={seen,wait};
  await pay.press('Enter');await pending;
  await pay.press('Enter');
  actor=Other;
  await page.evaluate(()=>window.dispatchEvent(new StorageEvent('storage',{key:'gramsetu-rich-account-session-v1'})));
  release();
  await page.getByText('अभी कोई ऑर्डर नहीं मिला।').waitFor();
  assert.equal(counts.start,0);
  assert.equal(await card.count(),0);
 }else if(mode==='changed-before-pay'){
  failOrders=true;
  await pay.press('Enter');
  await box.getByText(/भुगतान शुरू नहीं किया/).waitFor({timeout:4000});
  const refresh=page.getByRole('button',{name:'स्थिति फिर जाँचें',exact:true});
  assert(await refresh.evaluate(b=>document.activeElement===b));
  assert.equal(counts.start,0);
  failOrders=false;
  await refresh.press('Enter');await pay.waitFor();
  for(const patch of [{pickup_site_active:false},{pickup_site_active:undefined},{payment_status:'PENDING',order_status:'PAYMENT_PENDING'},
    {order_status:'SELLER_REJECTED'},{amount_minor:3500},{quantity:2},{seller_of_record_id:U},{pickup_site_name:'Other'},
    {sale_model:'FRANCHISE_RETAIL_OWNED'},{opens_at:'2026-12-22T10:00:00.000001Z'},{closes_at:'2026-12-22T13:00:00Z'}]){
   state=patch;
   await pay.press('Enter');
   await pay.waitFor({state:'detached',timeout:3000});
   await box.getByText(/भुगतान शुरू नहीं किया/).waitFor({timeout:3000});
   assert.equal(counts.start,0,Object.keys(patch)[0]);
   assert.equal(await page.locator('dialog').count(),0);
   state={};
   await page.reload();
   await pay.waitFor();
  }
 }else if(mode==='null'){await card.getByText('भुगतान सेवा अभी सक्रिय नहीं है।').waitFor();await noStart();assert.equal(await read.count(),0);}
 else if(mode==='status-only'){
  for(const payment_status of [['CAPTURED'],'constructor']){
   state={order_status:'PAYMENT_PENDING',payment_status};
   await page.reload();
   await card.getByText('भुगतान: जाँच आवश्यक',{exact:true}).waitFor({timeout:4000});
   await noStart();
  }
  state={order_status:'PAYMENT_PENDING',payment_status:'PENDING',pickup_site_active:false};
  await page.reload();await read.waitFor();
  for(const status of [['CAPTURED'],['REFUNDED'],['PENDING']]){
   statusReplyOverride={orderId:O,status,amountMinor:3000,currency:'INR'};
   await statusRead(/पक्की पुष्टि नहीं मिली/,3000);
   await noStart();
  }
  statusReplyOverride=null;
  await noStart();statusKind='UNAVAILABLE';await statusRead(/पक्की पुष्टि नहीं मिली/);await noStart();statusKind='PENDING';await statusRead(/सर्वर पुष्टि: पुष्टि बाकी/);await noStart();assert.equal(counts.checkout,0);
 }else if(mode==='expired-session'){
  let seen,release;const seenP=new Promise(r=>seen=r),wait=new Promise(r=>release=r);holdStart={seen,wait};await pay.click();await seenP;actor=null;await page.evaluate(()=>window.dispatchEvent(new StorageEvent('storage',{key:'gramsetu-rich-account-session-v1'})));release();await page.waitForFunction(()=>!document.querySelector('[data-commercial-order]'));assert.equal(await page.locator('dialog').count(),0);assert.equal(counts.callback,0);assert.equal(counts.checkout,0);assert.equal(counts.start,1);
 }else{
  await pay.click();await pay.waitFor({state:"detached"});
  if(['lost-start','wrong-prepared','wrong-amount','array-key','array-provider'].includes(mode)){
   await box.getByText(/भुगतान की स्थिति अभी स्पष्ट नहीं है/).waitFor();assert.equal(await page.locator('dialog').count(),0);assert.equal(counts.callback,0);assert.equal(counts.checkout,0);
  }else if(mode==='dismiss'){
   await page.getByRole('button',{name:'वापस जाएँ'}).click();await box.getByText(/भुगतान विंडो बंद हुई/).waitFor();assert.equal(counts.callback,0);assert.equal(counts.checkout,0);
  }else if(mode==='late-callback'){
   let seen,release;const seenP=new Promise(r=>seen=r),wait=new Promise(r=>release=r);holdCallback={seen,wait};await page.getByRole('button',{name:'काल्पनिक भुगतान पुष्टि करें'}).click();await seenP;actor=Other;await page.evaluate(()=>window.dispatchEvent(new StorageEvent('storage',{key:'gramsetu-rich-account-session-v1'})));release();await page.getByText('अभी कोई ऑर्डर नहीं मिला।').waitFor();assert.equal(await card.count(),0);assert.equal(counts.checkout,0);
  }else{
   const confirm=page.getByRole('button',{name:'काल्पनिक भुगतान पुष्टि करें'});await confirm.waitFor();await confirm.evaluate(b=>{b.click();b.click();});await page.locator('dialog').waitFor({state:"detached"});
   if(mode==='known'){await page.getByText('भुगतान की सर्वर पुष्टि: सर्वर ने प्राप्त बताया। दोबारा भुगतान न करें।',{exact:true}).first().waitFor();assert.equal(counts.checkout,1);}
   else{await box.getByText(/भुगतान की स्थिति अभी स्पष्ट नहीं है/).waitFor();assert.equal(counts.checkout,['wrong-callback','array-payment','array-signature'].includes(mode)?0:1);}
  }
  if(mode==='lost-confirm-reload'){
   // Lose the response after capture and reload before requesting any status.
   assert.equal(counts.status,0);
   await page.reload();
   await card.getByText('भुगतान: पुष्टि बाकी',{exact:true}).waitFor();
   await noStart();
   assert.deepEqual(counts,{start:1,callback:1,checkout:1,status:0});

   actor=Other;
   await page.reload();
   await page.getByText('अभी कोई ऑर्डर नहीं मिला।',{exact:true}).waitFor();
   assert.equal(await card.count(),0);
   assert.equal(counts.status,0);

   actor=U;
   await page.reload();
   await card.getByText('भुगतान: पुष्टि बाकी',{exact:true}).waitFor();
   await noStart();
   await statusRead(/सर्वर ने प्राप्त बताया। दोबारा भुगतान न करें/);
   assert.deepEqual(counts,{start:1,callback:1,checkout:1,status:1});

   await page.reload();
   await card.getByText('भुगतान: प्राप्त',{exact:true}).waitFor();
   await noStart();
   assert.equal(counts.checkout,1);

   await page.goto(base+'#'+supportPath);
   await page.getByText(supportMessage,{exact:true}).waitFor();
   assert.equal(await page.locator('[data-support-intake], [data-rich-city-panel] form').count(),0);
   await page.goto(base+'#'+refundPath);
   await page.getByRole('heading',{name:refundLabel}).waitFor();
   await page.getByText('स्वतंत्र समीक्षा बाकी',{exact:true}).waitFor();
   const openRefund=page.getByRole('button',{name:'अभी की स्थिति खोलें'});
   assert.equal(await page.locator('[data-rich-city-panel] form').count(),0);
   // Independent reconciliation updates the fixture, not through a buyer mutation.
   refundRecorded=true;
   await openRefund.click();
   await page.getByRole('heading',{name:'ताज़ा सर्वर पुष्टि'}).waitFor();
   await page.getByText('लेखे में दर्ज धनवापसी: ₹25.00',{exact:true}).waitFor();
   assert.equal(await page.getByText(refundHandle,{exact:true}).count(),0);
   await page.reload();
   await page.getByText('लेखे में दर्ज धनवापसी: ₹25.00',{exact:true}).waitFor();
   assert.equal(await page.getByRole('heading',{name:'ताज़ा सर्वर पुष्टि'}).count(),0);

   actor=Other;
   await page.reload();
   await page.getByText('इस पेज पर कोई अधिकृत रिकॉर्ड नहीं।',{exact:true}).waitFor();
   assert.equal(await openRefund.count(),0);
   await page.goto(base+'#'+supportPath);
   await page.getByText('सर्वर से वर्तमान शिकायतें जाँची गईं।',{exact:true}).waitFor();
   assert.equal(await page.getByText(supportMessage,{exact:true}).count(),0);
   assert.equal(aftercareCalls.filter(([who,method])=>who===Other&&(method==='read'||method===supportMethods[1])).length,0);
   assert.equal(aftercareCalls.filter(([,method])=>method==='read').length,1);
   assert.deepEqual(counts,{start:1,callback:1,checkout:1,status:1});
   assert.equal(await page.evaluate(ids=>ids.some(id=>JSON.stringify([localStorage,sessionStorage]).includes(id)),[ticketId,refundHandle]),false);
   console.log('PASS recovered capture and same-fixture support/refund read-only handoff',width);
  }else if(mode!=='late-callback'){

   await noStart();assert.equal(counts.start,1);
   if(mode==='known'){
    statusReplyOverride={orderId:O,status:'PENDING',amountMinor:3000,currency:'INR'};
    await statusRead(/नई स्थिति पहले सत्यापित भुगतान से नहीं मिलती/);
    await box.getByText(/सर्वर ने प्राप्त बताया.*दोबारा भुगतान न करें/).waitFor();
    await noStart();
    statusReplyOverride={orderId:O,status:'PARTIALLY_REFUNDED',amountMinor:3000,currency:'INR'};
    await statusRead(/आंशिक धनवापसी सर्वर पर दर्ज/);
    statusReplyOverride={orderId:O,status:'CAPTURED',amountMinor:3000,currency:'INR'};
    await statusRead(/नई स्थिति पहले सत्यापित भुगतान से नहीं मिलती/);
    await box.getByText(/आंशिक धनवापसी सर्वर पर दर्ज/).waitFor();
    await noStart();
    statusReplyOverride=null;
   }
   // Foreign/mismatched canonical readback is never a new payment permission.
   statusReplyOverride={orderId:foreign,status:'CAPTURED',amountMinor:3000,currency:'INR'};await statusRead(/पक्की पुष्टि नहीं मिली/);await noStart();
   statusReplyOverride={orderId:O,status:'CAPTURED',amountMinor:3001,currency:'INR'};await statusRead(/पक्की पुष्टि नहीं मिली/);await noStart();statusReplyOverride=null;
   statusKind='UNAVAILABLE';await statusRead(/पक्की पुष्टि नहीं मिली/);await noStart();
   statusKind=mode==='known'?'PARTIALLY_REFUNDED':state.payment_status==='CAPTURED'?'CAPTURED':'REVIEW';await statusRead(/भुगतान की सर्वर पुष्टि:/);await noStart();
   await page.reload();await card.waitFor();assert.equal(await pay.count(),0);assert.equal(counts.start,1);assert.equal(counts.checkout,['known','lost-confirm','wrong-confirm'].includes(mode)?1:0);
  }
 }
 assert.equal(await page.evaluate(refs=>refs.some(x=>JSON.stringify([localStorage,sessionStorage]).includes(x)),[pg,pid,sig]),false);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await ctx.close();console.log('PASS current rich payment no blind replay',width,mode,JSON.stringify(counts));
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{const selected=process.argv.slice(2),modes=['switch-before-pay','closed-centre','legacy-centre','changed-before-pay','null','status-only','lost-start','wrong-prepared','wrong-amount','array-key','array-provider','dismiss','wrong-callback','array-payment','array-signature','late-callback','expired-session','lost-confirm','lost-confirm-reload','wrong-confirm','known'];
assert(selected.every(mode=>modes.includes(mode)));
for(const width of [1440,390])for(const mode of selected.length?modes.filter(mode=>selected.includes(mode)):modes)await run(b,width,mode);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1)});
