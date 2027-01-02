/* Two real local Chromium tabs; no hosted network or real account activity. */
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const root=path.join(__dirname,'..'),origin='https://gs-rich-two-tab.invalid',base=origin+'/gramsetu/marketplace/';
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.webmanifest':'application/manifest+json'};
const orderId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ticketId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab';
const receiptRoute='/workspace/customer/receipts';
const supportRoute='/workspace/customer/support';
const receiptId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaac';
const receiptMarker='QA-RECEIPT-'+receiptId;
const supportMarker='QA A historical support message';
const aftercareMethods=[
 'list_my_city_commercial_customer_receipt_orders','read_my_city_commercial_customer_receipt',
 'list_my_city_commercial_support','read_my_city_commercial_support_case',
];

async function verifyHistoricalAftercare({ctx, account, api, errors, holdReceiptRead}){
 const receiptPage=await ctx.newPage();
 const supportPage=await ctx.newPage();
 for(const page of [receiptPage,supportPage])page.on('pageerror',error=>errors.push(error.message));
 const panel=page=>page.locator('[data-rich-city-panel]');
 const receipt=panel(receiptPage).locator('pre').filter({hasText:receiptMarker});
 const support=supportPage.getByText(supportMarker,{exact:true});
 const openReceipt=async()=>{
  await receiptPage.bringToFront();
  await receiptPage.getByRole('button',{name:'पावती खोलें'}).click();
  await receipt.waitFor({state:'visible'});
 };
 const privateReads=()=>api.filter(([url])=>url.startsWith('/api/gramsetu/aftercare/private/')).length;
 const signOut=async()=>{
  await account.bringToFront();
  await account.getByRole('button',{name:'साइन आउट करें'}).click();
  await account.getByLabel('पासवर्ड',{exact:true}).waitFor();
 };
 const signIn=async who=>{
  await account.bringToFront();
  await account.getByLabel('ईमेल',{exact:true}).fill('fixture-'+who+'@example.invalid');
  await account.getByLabel('पासवर्ड',{exact:true}).fill('dummy');
  await account.getByRole('button',{name:'साइन इन'}).click();
  await account.getByText('आप अपने खाते में हैं।').waitFor();
 };

 await receiptPage.goto(base+'#'+receiptRoute);
 await openReceipt();
 await supportPage.bringToFront();
 await supportPage.goto(base+'#'+supportRoute);
 await support.waitFor({state:'visible'});
 await openReceipt();
 const delayed = holdReceiptRead();
 const downloads = [];
 receiptPage.on('download', download => downloads.push(download.suggestedFilename()));
 try {
  const requestSent=receiptPage.waitForRequest(request=>new URL(request.url()).pathname.endsWith('/read_my_city_commercial_customer_receipt'));
  await receiptPage.getByRole('button',{name:'पावती डाउनलोड करें (TXT)'}).click();
  await Promise.all([delayed.started, requestSent]);
  await signOut();
  await receipt.waitFor({state:'detached'});
  await support.waitFor({state:'detached'});
 } finally {
  delayed.release();
 }
 await delayed.finished;
 const signedOutReads=privateReads();
 for(const page of [receiptPage,supportPage]){
  await page.bringToFront();
  await page.reload();
  await page.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();
 }
 assert.equal(privateReads(),signedOutReads);

 await signIn('b');
 await receiptPage.bringToFront();
 await receiptPage.reload();
 await receiptPage.getByText('अभी कोई सत्यापित प्राप्त भुगतान नहीं है।').waitFor();
 assert.equal(await receipt.count(),0);
 assert.equal(await receiptPage.getByRole('button',{name:'पावती खोलें'}).count(),0);
 await supportPage.bringToFront();
 await supportPage.reload();
 await supportPage.getByText('सर्वर से वर्तमान शिकायतें जाँची गईं।').waitFor();
 assert.equal(await support.count(),0);
 assert.equal(await panel(supportPage).locator('article,form').count(),0);

 await signOut();
 await signIn('a');
 await receiptPage.bringToFront();
 await receiptPage.reload();
 assert.equal(await receipt.count(),0);
 await openReceipt();
 await supportPage.bringToFront();
 await supportPage.reload();
 await support.waitFor({state:'visible'});
 for(const page of [receiptPage,supportPage]){
  const stored=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));
  assert(![orderId,ticketId,receiptMarker,supportMarker].some(marker=>stored.includes(marker)));
 }
 assert(api.some(([url,actor,expected])=>url.endsWith('/read_my_city_commercial_customer_receipt')&&actor===A&&expected===A));
 assert(api.some(([url,actor,expected])=>url.endsWith('/list_my_city_commercial_support')&&actor===B&&expected===B));
 assert(!api.some(([url,actor])=>url.startsWith('/api/gramsetu/aftercare/private/read_')&&actor!==A));
 assert.deepEqual(downloads, []);
 assert(api.filter(([url])=>url.startsWith('/api/')&&!url.startsWith('/api/gramsetu/auth/'))
  .every(([url])=>/\/(list|read)_my_city_commercial_/u.test(url)));
 console.log('PASS receipt and complaint clear across tabs; late receipt download denied; owner reads recover without writes');
}

async function run(browser,width,version=3){
 const {APPROVED_SYNTHETIC_CHECKOUT_ROUTES:routes}=await import(pathToFileURL(path.join(root,'route-inventory.mjs')).href);
 const sourceSha='a'.repeat(40),aftercare=version===8;
 const manifestRoutes=aftercare
  ?{guest:[],private:['list_my_city_commercial_orders'],operations:[],auth:routes.auth,payment:[],packet:[],aftercare:aftercareMethods,refundStatus:[]}
  :{...routes,operations:[]};
 const routeManifestJson=JSON.stringify({version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V'+version,mode:'test',origin,sourceSha,audience:aftercare?'full_synthetic':'controlled_review',reviewSha256:'b'.repeat(64),routes:manifestRoutes,offerArtifacts:{}});
 const routeManifestSha256=createHash('sha256').update(routeManifestJson).digest('hex');
 const config={enabled:true,mode:'test',sourceSha,origin,authUrl:origin+'/api/gramsetu/auth',rpcMode:'same_origin_village_city_v'+version,routeManifestJson,routeManifestSha256};
 const aftercareBuild=aftercare?{version:'GS_RICH_AFTERCARE_UI_V1',mode:'test',sourceSha,routeManifestSha256,uiReviewSha256:'c'.repeat(64),groups:['receipt','buyerSupportRead']}:null;
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});let actor=A,api=[],errors=[];
 let pendingReceiptRead;
 const holdReceiptRead=()=>{
  let start, release, finish;
  const started=new Promise(resolve=>{start=resolve;});
  const response=new Promise(resolve=>{release=resolve;});
  const finished=new Promise(resolve=>{finish=resolve;});
  pendingReceiptRead={start,response,finish};
  return {started,release,finished};
 };
 await ctx.route('**/*',async r=>{
  const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();
  const json=(v,status=200,headers={})=>r.fulfill({status,contentType:'application/json',headers,body:JSON.stringify(v)});
  if(u.pathname.startsWith('/api/')){
   const h=await q.allHeaders();assert.equal(h.authorization,undefined);api.push([u.pathname,actor,h['x-gramsetu-expected-actor']||null]);
   if(u.pathname==='/api/gramsetu/auth/session')return actor?json({userId:actor,expiresAtMs:Date.now()+60000}):json({error:'authentication_required'},401);
   if(u.pathname==='/api/gramsetu/auth/logout'){actor=null;await new Promise(resolve=>setTimeout(resolve,250));return json({signedOut:true},200,{'set-cookie':'mocksession=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0'});}
   if(u.pathname==='/api/gramsetu/auth/signin'){actor=q.postDataJSON().email==='fixture-a@example.invalid'?A:B;return json({signedIn:true},200,{'set-cookie':'mocksession=fixture-B; Path=/; HttpOnly; Secure; SameSite=Strict'});}
   if(u.pathname==='/api/gramsetu/rpc/private/list_my_city_commercial_orders'){
    if(!actor||h['x-gramsetu-expected-actor']!==actor)return json({code:'AUTH_REQUIRED'},401);
    return json({value:[{order_id:actor===A?'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa':'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',mode:'test',order_status:'PACKED',amount_minor:3000,currency:'INR',product_name:actor===A?'QA ACCOUNT A PRIVATE ORDER':'QA ACCOUNT B PRIVATE ORDER',seller_name:'QA seller',quantity:1,order_number:actor===A?'TEST-A':'TEST-B',pickup_site_name:'QA counter',payment_status:'CAPTURED'}]});
   }
   if(aftercare&&u.pathname.startsWith('/api/gramsetu/aftercare/private/')){
    const method=u.pathname.split('/').at(-1);
    assert(aftercareMethods.includes(method));
    if(!actor||h['x-gramsetu-expected-actor']!==actor)return json({code:'AUTH_REQUIRED'},401);
    const args=q.postDataJSON(),owner=actor===A;
    const date='2026-12-21T01:00:00.000Z';
    const summary={orderId,orderNumber:'TEST-A',productName:'QA ACCOUNT A PRIVATE ORDER',createdAt:date,mode:'test'};
    if(method===aftercareMethods[0])return json({value:owner?[summary]:[]});
    if(method===aftercareMethods[2])return json({value:owner?[{ticket_id:ticketId,category:'PRODUCT',mode:'test',created_at:date,ticket_status:'OPEN',revision:0,is_owner:true,is_assigned_support:false}]:[]});
    if(!owner)return json({code:'AUTH_REQUIRED'},403);
    if(method===aftercareMethods[1]){
     assert.equal(args.p_order,orderId);
     const {createdAt,...receiptSummary}=summary;
     const reply={value:{...receiptSummary,id:receiptId,taxInvoice:false,testOnly:true,documentNumber:receiptMarker,sku:'QA-SKU',sellerName:'QA seller',journey:'PICKUP',currency:'INR',method:'ONLINE',quantity:1,unitMinor:2500,subtotalMinor:2500,taxMinor:100,fulfilmentMinor:0,captureMinor:2600,capturedAt:date,issuedAt:date}};
     const pending=pendingReceiptRead;
     if(!pending)return json(reply);
     pendingReceiptRead=undefined;
     pending.start();
     try {
      await pending.response;
      return await json(reply);
     } finally {
      pending.finish();
     }
    }
    assert.equal(args.p_ticket_id,ticketId);
    return json({value:{ticket_id:ticketId,revision:0,history:[{revision:0,action:'OPEN',message:supportMarker,actor_role:'CUSTOMER',created_at:date,status:'OPEN'}]}});
   }
   throw Error('unexpected '+u.pathname);
  }
  const relative=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';
  if(relative==='rich-city-build.js')return r.fulfill({contentType:'text/javascript',body:'export const RICH_CITY_BUILD='+JSON.stringify(config)+';export const RICH_CITY_OPS_UI_BUILD=null;export const RICH_CITY_CATALOGUE_STOCK_BUILD=null;export const RICH_CITY_PACKET_UI_BUILD=null;export const RICH_CITY_AFTERCARE_UI_BUILD='+JSON.stringify(aftercareBuild)+';export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD=null;'});
  const f=path.join(root,relative==='index.html'?'rich-city-index.html':relative);
  if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});
  return r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
 });
 if(aftercare){
  const account=await ctx.newPage();
  account.on('pageerror',error=>errors.push(error.message));
  await account.goto(base+'#/account');
  await verifyHistoricalAftercare({ctx,account,api,errors,holdReceiptRead});
  assert.deepEqual(errors,[]);
  await ctx.close();
  return;
 }
 const first=await ctx.newPage();first.on('pageerror',e=>errors.push(e.message));await first.goto(base+'#/workspace/customer/orders');await first.getByText('QA ACCOUNT A PRIVATE ORDER',{exact:true}).waitFor();
 const second=await ctx.newPage();second.on('pageerror',e=>errors.push(e.message));await second.bringToFront();await second.goto(base+'#/account');await second.getByRole('button',{name:'साइन आउट करें'}).waitFor();await second.getByRole('button',{name:'साइन आउट करें'}).click();await second.getByLabel('पासवर्ड',{exact:true}).waitFor();
 // Visibility loss and cross-tab logout have immediately disposed the old DOM.
 assert.equal(await first.getByText('QA ACCOUNT A PRIVATE ORDER',{exact:true}).count(),0);assert.equal(await first.locator('[data-commercial-order],[data-commercial-proof]').count(),0);
 await second.getByLabel('ईमेल',{exact:true}).fill('fixture-b@example.invalid');await second.getByLabel('पासवर्ड',{exact:true}).fill('dummy');await second.getByRole('button',{name:'साइन इन'}).click();await second.getByText('आप अपने खाते में हैं।').waitFor();
 await first.bringToFront();await first.getByText('QA ACCOUNT B PRIVATE ORDER',{exact:true}).waitFor();assert.equal(await first.getByText('QA ACCOUNT A PRIVATE ORDER',{exact:true}).count(),0);
 assert.ok(api.some(x=>x[0].includes('/private/')&&x[1]===B&&x[2]===B));assert.equal(api.some(x=>x[0].includes('/private/')&&x[1]!==x[2]),false);
 const stored=await first.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));
 assert.equal(stored.includes(A),false);assert.equal(stored.includes(B),false);assert.equal(stored.includes('fixture-B'),false);assert.equal(stored.includes('QA ACCOUNT A PRIVATE ORDER'),false);
 assert.deepEqual(errors,[]);await ctx.close();console.log('PASS two-tab logout/account change clears old private DOM before restoring fresh actor',width);
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [1440,390])await run(b,w);for(const w of [1440,390])await run(b,w,8);}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
