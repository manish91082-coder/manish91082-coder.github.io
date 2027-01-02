// Exact rich shell with intercepted TEST transport only.
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const origin='https://gs-buy-again.invalid',base=origin+'/gramsetu/marketplace/';
const sourceSha=require('node:child_process').execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const id=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111';
const nativeGate=process.env.GRAMSETU_BUY_AGAIN_NATIVE_GATE ? new URL(process.env.GRAMSETU_BUY_AGAIN_NATIVE_GATE) : null;
const fixture=nativeGate ? JSON.parse(process.env.GRAMSETU_BUY_AGAIN_NATIVE_FIXTURE) : null;
if(nativeGate)assert(nativeGate.protocol==='http:'&&nativeGate.hostname==='127.0.0.1'&&nativeGate.port&&nativeGate.pathname==='/'&&!nativeGate.username&&!nativeGate.password&&!nativeGate.search&&!nativeGate.hash);
const BUYER=fixture?.buyer??id(1),OTHER=fixture?.other??id(2),ORDER=fixture?.order??id(3),SCOPE=fixture?.scope??id(4),
 SLOT=fixture?.slot??id(5),SELLER=id(6),OLD_SLOT=fixture?.old_slot??id(7);
const review='read_my_city_test_buy_again_offer';
const terms=fixture?.terms??'जाँची हुई नई परीक्षण खरीद और वापसी शर्तें';
const digest=value=>createHash('sha256').update(value).digest('hex');
const termsSha=digest(terms);
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp'};

async function run(browser,width){
 const ctx=await browser.newContext({viewport:{width,height:860},serviceWorkers:'block'});
 const calls=[],errors=[];
 let actor=BUYER,admit=false,price=3100,revision=2,unavailable=false,hold=null,packSize=250,maxQuantity=2;
 const opens=new Date(Date.now()+180000).toISOString(),closes=new Date(Date.now()+1200000).toISOString();
 const offer=()=>({id:SCOPE,revision,mode:'test',sale_model:'INDEPENDENT_SELLER_ONLINE',category_class:'MP_ART_HANDLOOM',
  unit_price_minor:price,tax_per_unit_minor:0,pickup_fee_minor:500,max_quantity:maxQuantity,product_name:'परीक्षण बुना पैक',
  sku_code:'TEST-SKU',public_name:'जाँचा गया परीक्षण विक्रेता',net_quantity:packSize,quantity_unit:'g',location_name:'उज्जैन केंद्र'});
 const config=()=>{
  const manifest={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'b'.repeat(64),
   routes:{guest:['list_city_commercial_pickup_offers'],private:['list_my_city_commercial_orders','list_my_city_commercial_pickup_slots',
    'read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup'],
    operations:admit?[review]:[],auth:['session'],payment:[],packet:[],aftercare:[],refundStatus:[]},
   offerArtifacts:{[SCOPE]:{revision:fixture?.revision??3,sha256:termsSha}}};
  const raw=JSON.stringify(manifest);
  return fs.readFileSync(path.join(root,'rich-city-build.js'),'utf8').replace('export const RICH_CITY_BUILD=null;','export const RICH_CITY_BUILD='+JSON.stringify({
    enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',
    routeManifestJson:raw,routeManifestSha256:digest(raw),
  })+';');
 };
 await ctx.route('**/*',async route=>{
  const q=route.request(),u=new URL(q.url());
  if(u.origin!==origin)return route.abort();
  const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  try{
   if(u.pathname.startsWith('/api/')){
    if(u.pathname==='/api/gramsetu/auth/session')return json({userId:actor,expiresAtMs:Date.now()+60000});
    const headers=await q.allHeaders(),name=u.pathname.split('/').at(-1),args=q.postDataJSON();
    assert.equal(headers['x-gramsetu-expected-actor'],actor);
    assert.equal(headers.authorization,undefined);
    calls.push({name,actor,args});
    if(nativeGate){
     const routed=name===review?'/api/gramsetu/ops/private/':'/api/gramsetu/rpc/private/';
     assert.equal(u.pathname,routed+name);
     assert([review,'list_my_city_commercial_orders','list_my_city_commercial_pickup_slots','read_my_city_commercial_pickup_quote'].includes(name));
     const response=await route.fetch({
      url:new URL(name,nativeGate).href,method:'POST',maxRedirects:0,
      headers:{'Content-Type':'application/json','X-Fixture-Actor':actor},postData:JSON.stringify(args),
     });
     return route.fulfill({response});
    }
    if(name==='list_my_city_commercial_orders'){
     return json({value:actor===BUYER?[{order_id:ORDER,order_number:'QA-OLD-ORDER',product_name:'परीक्षण बुना पैक',
      seller_name:'परीक्षण विक्रेता',quantity:1,amount_minor:3000,currency:'INR',mode:'test',pickup_site_name:'उज्जैन केंद्र',
      order_status:'DELIVERED',payment_status:'CAPTURED',pickup_site_active:true,pickup_slot_id:OLD_SLOT}]:[]});
    }
    assert.equal(actor,BUYER);
    if(name===review){
     assert.equal(u.pathname,'/api/gramsetu/ops/private/'+review);
     assert.deepEqual(args,{p_order:ORDER});
     const value={actor_id:actor,order_id:ORDER,mode:'test',status:unavailable?'UNAVAILABLE':'AVAILABLE',offer:unavailable?null:offer()};
     if(hold){const pending=hold;hold=null;pending.seen();await pending.wait;}
     return json({value});
    }
    if(name==='list_my_city_commercial_pickup_slots'){
     assert.deepEqual(args,{p_scope:SCOPE});
     return json({value:[{slot_id:SLOT,opens_at:opens,closes_at:closes,remaining_capacity:1}]});
    }
    if(name==='read_my_city_commercial_pickup_quote'){
     assert.deepEqual(args,{p_scope:SCOPE,p_slot:SLOT,p_quantity:1});
     return json({value:{offer_scope_id:SCOPE,pickup_slot_id:SLOT,revision:3,mode:'test',quantity:1,terms_sha256:termsSha,currency:'INR',
      unit_price_minor:3400,subtotal_minor:3400,tax_minor:0,pickup_fee_minor:500,total_minor:3900,
      seller_of_record_id:SELLER,stock_owner_id:SELLER,invoice_issuer_id:SELLER,refund_owner_id:SELLER,
      sale_model:'INDEPENDENT_SELLER_ONLINE',pickup_site_name:'उज्जैन केंद्र',opens_at:opens,closes_at:closes}});
    }
    throw Error('Unexpected test RPC '+name);
   }
   const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';
   if(rel==='rich-city-build.js')return route.fulfill({contentType:'text/javascript',body:config()});
   if(rel==='commercial-artifacts/'+termsSha+'.txt'){
    calls.push({name:'offer-terms'});
    return route.fulfill({contentType:'text/plain',body:terms});
   }
   const file=path.join(root,rel==='index.html'?'rich-city-index.html':rel);
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
   return route.fulfill({contentType:mime[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
  }catch(error){errors.push(error.message);return route.abort();}
 });
 const page=await ctx.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(10000);
 const open=async route=>{await page.goto(base+'#'+route);await page.reload();};
 const orders='/workspace/customer/orders',cart='/workspace/customer/cart';
 const order=page.locator('[data-commercial-order="'+ORDER+'"]');
 const buy=order.getByRole('button',{name:'फिर खरीदें',exact:true});
 const add=order.getByRole('button',{name:'एक पैक थैले में जोड़ें',exact:true});
 if(nativeGate){
  admit=true;
  await open(orders);
  await buy.click();
  await order.getByText(/₹31\.00/).waitFor();
  await add.click();
  await page.waitForURL('**#'+cart);
  const buyer=page.locator('[data-city-commercial-buyer]');
  const slots=buyer.getByLabel('केंद्र पर लेने का समय');
  await slots.locator('option[value="'+SLOT+'"]').waitFor({state:'attached'});
  assert.equal(await slots.inputValue(),'');
  assert.equal(await slots.locator('option[value="'+OLD_SLOT+'"]').count(),0);
  await slots.selectOption(SLOT);
  await buyer.getByRole('button',{name:'कुल दाम और शर्तें देखें',exact:true}).click();
  await buyer.getByText(terms,{exact:true}).waitFor();
  assert.equal(calls.filter(call=>call.name==='offer-terms').length,1);
  assert.deepEqual(calls.find(call=>call.name==='read_my_city_commercial_pickup_quote').args,
   {p_scope:SCOPE,p_slot:SLOT,p_quantity:1});

  actor=OTHER;
  await open(orders);
  await buyer.getByText(/कोई ऑर्डर नहीं/).waitFor();
  assert.equal(await buy.count(),0);
  assert.equal(calls.filter(call=>call.name===review).length,2);
  assert(calls.filter(call=>call.name===review).every(call=>call.actor===BUYER));
  assert.equal(calls.some(call=>call.name==='submit_my_city_commercial_pickup'),false);
  assert.deepEqual(errors,[]);
  await ctx.close();
  console.log('PASS native PostgreSQL buy-again through Hindi browser, current price/slot/terms, no checkout and account isolation',width);
  return;
 }
 await open(orders);
 await order.waitFor();
 assert.equal(await buy.count(),0);
 assert.equal(calls.some(call=>call.name===review),false);

 admit=true;
 unavailable=true;
 await open(orders);
 await buy.click();
 await order.getByText(/सत्यापित ऑफ़र इस पिकअप केंद्र पर अभी उपलब्ध नहीं/).waitFor();
 assert.equal(await add.count(),0);
 unavailable=false;
 await buy.click();
 await order.getByText(/₹31\.00/).waitFor();
 assert(page.url().endsWith('#'+orders));
 assert.equal(calls.some(call=>call.name==='list_my_city_commercial_pickup_slots'),false);

 price=3400;
 revision=3;
 packSize=300;
 maxQuantity=1;
 await add.focus();
 await page.keyboard.press('Enter');
 const changed=order.getByText(/ऑफ़र बदल गया है/);
 await changed.waitFor();
 assert.equal(await changed.evaluate(element=>document.activeElement===element),true);
 await order.getByText(/₹34\.00/).waitFor();
 await order.getByText(/300 g प्रति पैक/).waitFor();
 await order.getByText('इस जाँच में अधिकतम 1 पैक।',{exact:true}).waitFor();
 assert(page.url().endsWith('#'+orders));
 assert.equal(calls.some(call=>call.name==='list_my_city_commercial_pickup_slots'),false);
 await page.keyboard.press('Tab');
 assert.equal(await add.evaluate(element=>document.activeElement===element),true);
 await page.keyboard.press('Enter');
 await page.waitForURL('**#'+cart);
 const buyer=page.locator('[data-city-commercial-buyer]');
 const slots=buyer.getByLabel('केंद्र पर लेने का समय');
 await slots.locator('option[value="'+SLOT+'"]').waitFor({state:'attached'});
 assert.equal(await slots.inputValue(),'');
 assert.equal(await slots.locator('option[value="'+OLD_SLOT+'"]').count(),0);
 assert.equal(calls.some(call=>call.name==='read_my_city_commercial_pickup_quote'),false);
 await slots.selectOption(SLOT);
 await buyer.getByRole('button',{name:'कुल दाम और शर्तें देखें',exact:true}).click();
 await buyer.getByText(terms,{exact:true}).waitFor();
 assert.equal(calls.filter(call=>call.name==='offer-terms').length,1);
 assert.equal(calls.some(call=>call.name==='submit_my_city_commercial_pickup'),false);

 await open(orders);
 let seen,release;
 const started=new Promise(resolve=>{seen=resolve;});
 const wait=new Promise(resolve=>{release=resolve;});
 hold={seen,wait};
 await buy.click();
 await started;
 actor=OTHER;
 release();
 await open(orders);
 await buyer.getByText(/कोई ऑर्डर नहीं/).waitFor();
 assert.equal(await add.count(),0);
 assert.equal(calls.filter(call=>call.name==='list_my_city_commercial_pickup_slots').length,1);
 assert.deepEqual(errors,[]);
 await ctx.close();
 console.log('PASS buy-again protected route, offer change re-review, fresh slot and terms, no order and account disposal',width);
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
 try{for(const width of nativeGate?[390]:[390,1440])await run(browser,width);}
 finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
