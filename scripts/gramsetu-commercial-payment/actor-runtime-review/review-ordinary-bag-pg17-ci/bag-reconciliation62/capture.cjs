// Actual rich shell and buyer controls. Synthetic intercepted V8 only, no provider.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.resolve(process.env.GS_REPO_ROOT,'gramsetu/marketplace'),origin='https://gs-ordinary-bag.invalid',base=origin+'/gramsetu/marketplace/';
const uid=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111',A=uid(1),B=uid(2);
const sha=x=>createHash('sha256').update(x).digest('hex');
const sourceSha=require('node:child_process').execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
assert.equal(sourceSha,'9e9154f456a36f338940633a6b57fbb6ff5c2c4c');
const terms='Synthetic pickup conditions',privacy='Synthetic privacy notice',termsSha=sha(terms),privacySha=sha(privacy),pv='GRAMSETU-REGISTRATION-PRIVACY-1.0';
const policy={role:'BUYER',policy_id:uid(3),terms_version:'T1',privacy_version:pv,terms_sha256:termsSha,privacy_sha256:privacySha};
const offers=[1,2].map(i=>({id:uid(i+10),revision:1,mode:'test',sale_model:'INDEPENDENT_SELLER_ONLINE',category_class:'MP_ART_HANDLOOM',
 product_name:'QA product '+i,sku_code:'QA-ART-0'+i,public_name:'QA seller '+i,district:'Ujjain',village:'QA village',activity_claim:'MADE',
 net_quantity:1,quantity_unit:'piece',unit_price_minor:2500,tax_per_unit_minor:0,pickup_fee_minor:i===1?500:0,max_quantity:1,location_name:'QA site'}));
const operations=['read_city_commercial_enrollment_policy','read_my_city_commercial_enrollments','read_my_city_commercial_actor_activations','submit_city_commercial_enrollment','activate_my_city_commercial_buyer'];
const receiptRoutes=['list_my_city_commercial_customer_receipt_orders','read_my_city_commercial_customer_receipt'];
const routes={guest:['list_city_commercial_pickup_offers'],private:['list_my_city_commercial_pickup_slots','read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup','list_my_city_commercial_orders','submit_my_city_commercial_pickup_batch','read_my_city_commercial_pickup_batch'],operations,auth:['session'],payment:[],packet:[],aftercare:receiptRoutes,refundStatus:[]};
const manifestJson=JSON.stringify({version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'b'.repeat(64),routes,
 offerArtifacts:Object.fromEntries(offers.map(o=>[o.id,{revision:1,sha256:termsSha}]))});
const routeManifestSha256=sha(manifestJson),build={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:manifestJson,routeManifestSha256};
const textManifest=JSON.stringify({version:'GS_OPS_APPROVED_TEXTS_V1',sourceSha,origin,mode:'test',reviewSha256:'c'.repeat(64),
 enrollmentArtifacts:{[policy.policy_id]:{role:'BUYER',termsVersion:'T1',privacyVersion:pv,termsSha,privacySha}},documentArtifacts:{}});
const approval={version:'GS_RICH_OPS_UI_BINDING_V1',mode:'test',sourceSha,routeManifestSha256,opsUiReviewSha256:'d'.repeat(64),groups:['applicant'],artifactConfig:{manifestJson:textManifest,manifestSha256:sha(textManifest)}};
const receiptApproval={version:'GS_RICH_AFTERCARE_UI_V1',mode:'test',sourceSha,routeManifestSha256,uiReviewSha256:'e'.repeat(64),groups:['receipt']};
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
async function run(browser,width,scenario){
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),page=await ctx.newPage();
 page.setDefaultTimeout(8000);
 let conflict=false,actor=null,enrolled=false,active=false,submitted=null,captured=false;
 let sent=null,reads=0,batchCalls=0,readEntered,releaseRead;
 const pendingRead=new Promise(resolve=>{readEntered=resolve;});
 const receiptReads=[];
 let armed=false,release,entered;
 const ready=new Promise(resolve=>{entered=resolve;});
 const writes=[],errors=[],entry={role:'BUYER',policy_id:policy.policy_id,enrollment_id:uid(6),policy_current:true};
 const slots=offers.map((_,i)=>({slot_id:uid(30+i),opens_at:'2090-01-01T10:00:00Z',closes_at:'2090-01-01T12:00:00Z'}));
 page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async r=>{
  const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();
  const json=(data,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  const value=v=>json({value:v});
  if(u.pathname.startsWith('/api/')){
   const headers=await q.allHeaders(),name=u.pathname.split('/').at(-1);
   assert.equal(headers.authorization,undefined);
   if(name==='session')return actor?json({userId:actor,expiresAtMs:Date.now()+60000}):json({error:'authentication_required'},401);
   const args=q.postDataJSON();
   if(name==='list_city_commercial_pickup_offers'){assert.equal(args.p_pin,'456001');return value(offers);}
   assert.equal(headers['x-gramsetu-expected-actor'],actor);assert(actor);
   if(u.pathname.includes('/artifacts/text/')){
    assert([termsSha,privacySha].includes(name));return r.fulfill({contentType:'text/plain',body:name===termsSha?terms:privacy});
   }
   if(name===receiptRoutes[0]){
    assert.equal(args.p_limit,20);
    return value(actor===A&&captured?[{orderId:submitted.orders[0].order_id,orderNumber:'QA order 0',productName:offers[0].product_name,createdAt:'2026-12-28T10:00:00Z',mode:'test'}]:[]);
   }
   if(name===receiptRoutes[1]){
    assert.equal(actor,A);assert(captured);assert.equal(args.p_order,submitted.orders[0].order_id);
    receiptReads.push(args.p_order);
    const x=submitted.orders[0],rid=uid(80);
    return value({id:rid,orderId:x.order_id,documentNumber:'QA-RECEIPT-'+rid,orderNumber:'QA order 0',mode:'test',journey:'PICKUP',productName:offers[0].product_name,sku:offers[0].sku_code,sellerName:offers[0].public_name,quantity:1,unitMinor:2500,subtotalMinor:2500,taxMinor:0,fulfilmentMinor:x.pickup_fee_minor,captureMinor:x.total_minor,currency:'INR',capturedAt:'2026-12-28T10:01:00Z',issuedAt:'2026-12-28T10:02:00Z',method:'ONLINE',taxInvoice:false,testOnly:true});
   }
   if(name==='list_my_city_commercial_orders')return value(actor===A&&submitted?
    submitted.orders.map((x,j)=>({order_id:x.order_id,seller_of_record_id:x.seller_id,mode:'test',currency:'INR',
     amount_minor:x.total_minor,order_status:j?'SELLER_REJECTED':'SELLER_ACCEPTED',payment_status:'NOT_STARTED'})):[]);
   assert.equal(actor,A);
   if(name===operations[0])return value(policy);
   if(name===operations[1])return value(enrolled?[entry]:[]);
   if(name===operations[2])return value(active?[{...entry,activation_id:uid(7),capability_current:true}]:[]);
   if(name===operations[3]){assert(!enrolled&&args.p_confirmed&&args.p_role==='BUYER');enrolled=true;writes.push(name);return value(entry.enrollment_id);}
   if(name===operations[4]){assert(enrolled&&!active&&args.p_confirmed&&args.p_enrollment_id===entry.enrollment_id);active=true;writes.push(name);return value(uid(7));}
   assert(active);
   const i=offers.findIndex(o=>o.id===args.p_scope),o=offers[i],seller=uid(i+40);
   if(name===routes.private[0]){assert(o);return value([slots[i]]);}
   if(name===routes.private[1]){
    if(armed){armed=false;await new Promise(resolve=>{release=resolve;entered();});}
    assert.equal(args.p_slot,slots[i].slot_id);assert.equal(args.p_quantity,1);
    return value({offer_scope_id:o.id,pickup_slot_id:args.p_slot,quantity:1,mode:'test',sale_model:o.sale_model,
     seller_id:seller,seller_of_record_id:seller,stock_owner_id:seller,invoice_issuer_id:seller,refund_owner_id:seller,sku_id:o.id,pickup_location_id:uid(32),
     terms_sha256:termsSha,revision:1,currency:'INR',unit_price_minor:2500,subtotal_minor:2500,tax_minor:0,pickup_fee_minor:o.pickup_fee_minor,total_minor:2500+o.pickup_fee_minor,
     product_name:o.product_name,seller_name:o.public_name,pickup_site_name:o.location_name,opens_at:slots[i].opens_at,closes_at:slots[i].closes_at});
   }
   if(name===routes.private[4]){
    batchCalls++;
    assert(!submitted&&args.p_confirmed);
    if(sent)assert.equal(JSON.stringify(args),sent,'explicit retry changed confirmed envelope bytes');
    else sent=JSON.stringify(args);assert.deepEqual(args.p_entries.map(x=>x.offer_scope_id),offers.map(x=>x.id));
    assert.equal(new Set(args.p_entries.map(x=>x.request_id)).size,2);
    for(const x of args.p_entries)assert.match(x.proof_sha256,/^[0-9a-f]{64}$/);
    writes.push(name);
    const orders=args.p_entries.map((x,j)=>({order_id:uid(50+j),entry_request_id:x.request_id,offer_scope_id:x.offer_scope_id,seller_id:x.reviewed_quote.seller_id,pickup_slot_id:x.pickup_slot_id,total_minor:x.reviewed_quote.total_minor,pickup_fee_minor:x.reviewed_quote.pickup_fee_minor,separate_payment_obligation:true}));
    submitted={batch_id:uid(55),batch_request_id:args.p_batch_request_id,order_count:2,total_minor:5500,total_pickup_fee_minor:500,currency:'INR',mode:'test',payment_model:'SEPARATE_CANONICAL_ORDER_PAYMENTS',orders};
    if(scenario==='normal'||batchCalls===2)return value(submitted);
    if(scenario!=='lost-ack')submitted=null;
    return json({error:'fixture_ack_unavailable'},503);
   }
   if(name===routes.private[5]){
    reads++;const batch=JSON.parse(sent).p_batch_request_id;
    assert.deepEqual(args,{p_batch_request_id:batch});
    if(scenario==='lost-ack')return value({status:'PRESENT',batch_request_id:batch,projection:submitted});
    if(scenario==='null')return value(null);
    if(scenario==='in-flight')return value({status:'IN_FLIGHT',batch_request_id:batch});
    if(scenario==='unknown')return value({status:'UNKNOWN',batch_request_id:batch});
    if(scenario.startsWith('late-')){
     await new Promise(resolve=>{releaseRead=resolve;readEntered();});
    }
    return value({status:'ABSENT_AFTER_SERIALIZED_CHECK',serialized:true,
     batch_request_id:scenario==='wrong-id'?uid(94):batch,
     payload_sha256:scenario==='wrong-digest'?'d'.repeat(64):sha(sent)});
   }
   throw Error('Unexpected route '+name);
  }
  const rel=u.pathname.slice('/gramsetu/marketplace/'.length)||'index.html';
  if(rel==='commercial-artifacts/'+termsSha+'.txt')return r.fulfill({contentType:'text/plain',body:terms});
  const file=path.resolve(root,rel==='index.html'?'rich-city-index.html':rel);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return r.fulfill({status:404,body:''});
  let body=fs.readFileSync(file);
  if(rel==='city-commercial-bag.js'&&!process.env.GS_BASELINE)body=fs.readFileSync(path.join(__dirname,'city-commercial-bag.candidate.js'));
  if(rel==='rich-city-build.js')for(const [key,v] of Object.entries({RICH_CITY_BUILD:build,RICH_CITY_OPS_UI_BUILD:approval,RICH_CITY_AFTERCARE_UI_BUILD:receiptApproval})){
   body=Buffer.from(body.toString().replace('export const '+key+'=null;','export const '+key+'='+JSON.stringify(v)+';'));
  }
  if(conflict&&rel==='rich-city-build.js')body=Buffer.from(body.toString().replace(
   'export const RICH_CITY_BATCH_TEST_UI_BUILD=null;','export const RICH_CITY_BATCH_TEST_UI_BUILD={};'));
  return r.fulfill({contentType:mime[path.extname(file)]||'application/octet-stream',body});
 });
 const buyer=page.locator('[data-city-commercial-buyer]'),bag=page.locator('[data-city-commercial-bag]');
 async function search(){
  await page.goto(base+'#/commercial-city');await buyer.getByLabel('अपना पिन कोड').fill('४५६००१');
  await buyer.getByRole('button',{name:'सामान खोजें'}).click();await buyer.getByText(offers[0].product_name,{exact:true}).first().waitFor();
 }
 await search();assert.equal(await buyer.getByText('थैले में जोड़ें').count(),0);assert.deepEqual(writes,[]);
 actor=A;await page.reload();await page.goto(base+'#/apply/buyer');
 const panel=page.locator('[data-city-commercial-enrollment=BUYER]');
 for(const name of ['terms','processing','accuracy','boundary'])await panel.locator('[name='+name+']').check();
 await panel.locator('form button').click();
 await panel.getByRole('button',{name:'खरीदार प्रोफ़ाइल बनाएँ'}).waitFor();
 await panel.getByRole('checkbox').check();await panel.locator('form button').click();
 await panel.getByText(/क्षमता की वर्तमान जाँच पास/).waitFor();
 for(let i=0;i<2;i++){
  await search();await buyer.getByText('थैले में जोड़ें',{exact:true}).nth(i).click();
  await bag.locator('[data-commercial-bag-entry="'+offers[i].id+'"]').waitFor();
 }
 for(let i=0;i<2;i++){
  const card=bag.locator('[data-commercial-bag-entry="'+offers[i].id+'"]');
  await card.getByText('केंद्र के समय जाँचें').click();await card.locator('select').selectOption(slots[i].slot_id);
 }
 await bag.getByText('सभी दाम और शर्तें जाँचें').click();
 const confirm=bag.getByText('सभी ऑर्डर एक साथ पुष्टि करें');
 await confirm.click();assert.equal(submitted,null);await bag.getByRole('checkbox').check();await confirm.click();
 if(scenario!=='normal'){
   const status=bag.getByRole('status');
   const retry=bag.getByRole('button',{name:'वही अनुरोध फिर भेजें',exact:true});
   const check=bag.getByRole('button',{name:'सर्वर से खरीदारी जाँचें',exact:true});
   await check.waitFor();
   assert.equal(await retry.count(),0);
   if(scenario.startsWith('late-')){
    await check.click();
    let timeout;
    try{await Promise.race([pendingRead,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('read never entered')),8000);})]);}
    finally{clearTimeout(timeout);}
    const oldCheck=await check.elementHandle();
    if(scenario==='late-owner')actor=B;
    await page.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));
    const response=page.waitForResponse(r=>r.url().endsWith('/read_my_city_commercial_pickup_batch'));
    releaseRead();await response;
    await oldCheck.waitForElementState('hidden');
    await page.waitForLoadState('networkidle');
    assert.equal(await check.count(),0);
    assert.equal(await retry.count(),0);
    assert.equal(await bag.locator('[data-commercial-batch-receipt]').count(),0);
   }else{
    await check.press('Enter');
    if(scenario==='lost-ack')await bag.locator('[data-commercial-batch-receipt]').waitFor();
    else if(scenario==='rollback'||process.env.GS_BASELINE){
     await retry.waitFor();
     assert(await check.evaluate(e=>e===document.activeElement));
     if(!process.env.GS_BASELINE){
      assert.equal(submitted,null);
      await retry.press('Enter');await bag.locator('[data-commercial-batch-receipt]').waitFor();
     }
    }else{
     await status.getByText(scenario==='in-flight'?/जाँच जारी है/:/स्थिति अभी स्पष्ट नहीं है/).waitFor();
     assert.equal(await retry.count(),0);
     assert.equal(await check.count(),1);
    }
   }
   assert.equal(+Boolean(submitted),Number(scenario==='rollback'||scenario==='lost-ack'));
   assert.equal(batchCalls,scenario==='rollback'?2:1);
   assert.equal(reads,1);
   assert.deepEqual(errors,[]);
   const captured=JSON.parse(sent);
   assert.match(captured.p_batch_request_id,/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
   const record={width,synthetic:true,body:sent,transportSha256:sha(sent),buyer:A};
   fs.writeFileSync(path.join(process.env.GS_CAPTURE_DIR,'capture-'+width+'.json'),JSON.stringify(record)+'\n',{flag:'wx'});
   console.log('PASS',width,'actual browser UUID and original transport SHA; exact explicit retry',batchCalls,reads);
   await ctx.close();return;
 }
 await bag.getByText(/सभी ऑर्डर दर्ज हैं/).waitFor();
 assert.deepEqual(writes,[operations[3],operations[4],routes.private[4]]);
 const receipt=bag.locator('[data-commercial-batch-receipt]');
 await receipt.getByText(/दर्ज करते समय कुल ₹55.00/).waitFor();
 await receipt.getByText('विक्रेताओं की स्थिति फिर देखें').click();
 await receipt.getByText(/स्वीकृत ऑर्डर की राशि: ₹30.00/).waitFor();
 await receipt.getByText(/मना किए गए ऑर्डर की मूल राशि: ₹25.00/).waitFor();
 await page.goto(base+'#/workspace/customer/receipts');
 await page.getByText('अभी कोई सत्यापित प्राप्त भुगतान नहीं है।').waitFor();
 assert.deepEqual(receiptReads,[]);
 // Advance the intercepted TEST response only. No payment dispatch or provider.
 captured=true;
 await page.reload();
 const original=page.getByRole('button',{name:'पावती खोलें',exact:true});
 await original.press('Enter');
 const receiptText=page.locator('pre').filter({hasText:'QA-RECEIPT-'});
 await receiptText.waitFor();
 assert.match(await receiptText.textContent(),/मूल प्राप्त भुगतान:.*30/);
 assert.match(await receiptText.textContent(),/QA order 0/);
 assert.deepEqual(receiptReads,[submitted.orders[0].order_id]);
 const copy=await receiptText.textContent();
 await page.reload();await original.press('Enter');
 assert.equal(await receiptText.textContent(),copy);
 assert.deepEqual(receiptReads,[submitted.orders[0].order_id,submitted.orders[0].order_id]);
 actor=B;await page.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));
 await receiptText.waitFor({state:'detached'});
 await page.getByText('अभी कोई सत्यापित प्राप्त भुगतान नहीं है।').waitFor();
 assert.equal(await original.count(),0);
 await page.goto(base+'#/workspace/customer/cart');

 await bag.getByText('थैला खाली है।').waitFor();assert.equal(await page.locator('[data-commercial-bag-entry]').count(),0);
 await page.reload();
 await bag.getByText('थैला खाली है।').waitFor();assert.equal(await receipt.count(),0);assert.deepEqual(errors,[]);
 conflict=true;
 await page.reload();await search();
 assert.equal(await buyer.getByRole('button',{name:'थैले में जोड़ें'}).count(),0,'no misleading Add when a competing TEST binding excludes ordinary batch');
 await buyer.getByText(/खरीद की पूरी जाँची क्षमता अभी उपलब्ध नहीं/).first().waitFor();
 assert.equal(writes.length,3);assert.deepEqual(errors,[]);
 console.log('PASS ordinary guest discovery through enrollment, bag, captured TEST projection and same-ID synthetic receipt reread; other account cleared',width);
 await ctx.close();
}
(async()=>{const b=await chromium.launch({executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [390,1440])await run(b,w,'rollback');}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
