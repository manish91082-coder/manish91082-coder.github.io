// Actual rich shell, intercepted TEST routes only.
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const origin='https://gs-stock-interest.invalid',base=origin+'/gramsetu/marketplace/';
const sourceSha=require('node:child_process').execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const id=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111';
const nativeGate=process.env.GRAMSETU_STOCK_INTEREST_NATIVE_GATE ? new URL(process.env.GRAMSETU_STOCK_INTEREST_NATIVE_GATE) : null;
const fixture=nativeGate ? JSON.parse(process.env.GRAMSETU_STOCK_INTEREST_NATIVE_FIXTURE) : null;
if(nativeGate)assert(nativeGate.protocol==='http:'&&nativeGate.hostname==='127.0.0.1'&&nativeGate.port&&nativeGate.pathname==='/'&&!nativeGate.username&&!nativeGate.password&&!nativeGate.search&&!nativeGate.hash);
const BUYER=fixture?.buyer??id(1),OTHER=fixture?.other??id(2),CURSOR=id(3),SCOPE=fixture?.scope??id(4),PIN='456001';
const notice='GRAMSETU-CITY-TEST-COMMERCIAL-STOCK-INTEREST-1.0';
const list='list_my_city_test_commercial_stock_interest',review='review_my_city_test_commercial_stock_interest';
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp'};

async function run(browser,width){
 const ctx=await browser.newContext({viewport:{width,height:860},serviceWorkers:'block'});
 const calls=[],writes=[],errors=[];
 let actor=BUYER,routes=[],following=false,closed=false,revision=null,loseResponse=false,mismatch=false;
 let holdList,staleChoice;
 const config=()=>{
  const manifest={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'b'.repeat(64),
   routes:{guest:[],private:['list_my_city_commercial_orders'],operations:routes,auth:['session'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}};
  const raw=JSON.stringify(manifest),digest=createHash('sha256').update(raw).digest('hex');
  return fs.readFileSync(path.join(root,'rich-city-build.js'),'utf8').replace('export const RICH_CITY_BUILD=null;','export const RICH_CITY_BUILD='+JSON.stringify({enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:digest})+';');
 };
 const state=()=>({actor_id:BUYER,pincode:PIN,offer_scope_id:SCOPE,notice_version:notice,revision,following,can_follow:!closed,available_for_sale:false});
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
    if(name==='list_my_city_commercial_orders')return json({value:[]});
    assert.equal(u.pathname,'/api/gramsetu/ops/private/'+name);
    assert(routes.includes(name));
    calls.push({name,actor,args});
    if(nativeGate){
     const response=await route.fetch({
      url:new URL(name,nativeGate).href,method:'POST',maxRedirects:0,
      headers:{'Content-Type':'application/json','X-Fixture-Actor':actor},postData:JSON.stringify(args),
     });
     if(name===review&&response.ok()){
      writes.push(args);
      if(loseResponse){loseResponse=false;return json({error:'unknown'},503);}
     }
     return route.fulfill({response});
    }
    if(name===list){
     if(holdList) await holdList;
     assert.equal(args.p_limit,12);
     assert([null,CURSOR].includes(args.p_after));
     const eligible=actor===BUYER&&args.p_pin===PIN;
     const first=eligible&&args.p_after===null;
     const choices=eligible&&!first&&(!closed||following)?
      [{...(staleChoice||state()),pincode:mismatch?'456002':PIN,product_name:'परीक्षण कपड़ा',pickup_site_name:'उज्जैन परीक्षण केंद्र'}]:[];
     return json({value:{actor_id:actor,pincode:args.p_pin,choices,next_after:first?CURSOR:null}});
    }
    assert.equal(name,review);
    assert.equal(actor,BUYER);
    assert.deepEqual(args,{p_scope:SCOPE,p_follow:!following,p_expected_actor:BUYER,p_notice_version:notice,p_expected_revision:revision});
    writes.push(args);
    following=args.p_follow;
    revision=id(10+writes.length);
    if(loseResponse){loseResponse=false;return json({error:'unknown'},503);}
    return json({value:state()});
   }
   const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';
   if(rel==='rich-city-build.js')return route.fulfill({contentType:'text/javascript',body:config()});
   const file=path.join(root,rel==='index.html'?'rich-city-index.html':rel);
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
   return route.fulfill({contentType:mime[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
  }catch(error){errors.push(error.message);return route.abort();}
 });
 const page=await ctx.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(8000);
 const open=async hash=>{await page.goto(base+'#'+hash);await page.reload();};
 const orders='/workspace/customer/orders';
 const panel=page.locator('[data-city-stock-interest]');
 const pin=panel.getByLabel('पिकअप का पिन कोड');
 const search=panel.getByRole('button',{name:'अनुरोध देखें',exact:true});
 const more=panel.getByRole('button',{name:'अगले विकल्प देखें',exact:true});
 const grant=panel.getByRole('button',{name:'अनुरोध दर्ज करें',exact:true});

 if(nativeGate){
  routes=[list,review];
  await open(orders);
  await pin.fill('४५६००१');
  await search.click();
  await grant.waitFor();
  assert.equal(calls.at(-1).args.p_pin,PIN);
  assert(await grant.isDisabled());
  await panel.getByRole('checkbox').check();
  loseResponse=true;
  await grant.click();
  await panel.getByText(/अनुरोध की पुष्टि नहीं मिली/).waitFor();
  assert.equal(writes.length,1);

  await open(orders);
  await pin.fill(PIN);
  await search.click();
  await panel.getByText('आपका अनुरोध दर्ज है।',{exact:true}).waitFor();
  assert.equal(writes.length,1);
  await pin.fill('456002');
  await search.click();
  await panel.getByText(/अभी कोई अनुरोध विकल्प नहीं है/).waitFor();

  async function changeFixture(name){
   const response=await ctx.request.post(new URL(name,nativeGate).href,{
    headers:{'X-Fixture-Actor':BUYER},data:{},maxRedirects:0,
   });
   assert(response.ok());
  }
  await changeFixture('fixture-stock-available');
  await pin.fill(PIN);
  await search.click();
  await panel.getByText(/इस पिकअप केंद्र पर सामान अभी बिक्री के लिए उपलब्ध है/).waitFor();
  assert.equal(writes.length,1);
  assert.equal(await panel.getByRole('button',{name:/बुकिंग|आरक्षित|भुगतान/}).count(),0);
  await changeFixture('fixture-stock-empty');
  await changeFixture('fixture-close-offer');
  actor=OTHER;
  await open(orders);
  await pin.fill(PIN);
  await search.click();
  await panel.getByText(/अभी कोई अनुरोध विकल्प नहीं है/).waitFor();
  assert.equal(await panel.getByRole('button',{name:'अनुरोध वापस लें',exact:true}).count(),0);

  actor=BUYER;
  await open(orders);
  await pin.fill(PIN);
  await search.click();
  await panel.getByText(/यह ऑफ़र अभी बिक्री के लिए उपलब्ध नहीं है/).waitFor();
  await panel.getByRole('button',{name:'अनुरोध वापस लें',exact:true}).click();
  await panel.getByText('सर्वर पर अनुरोध वापस हुआ।',{exact:true}).waitFor();
  assert.equal(writes.length,2);
  await open(orders);
  await pin.fill(PIN);
  await search.click();
  await panel.getByText(/अभी कोई अनुरोध विकल्प नहीं है/).waitFor();
  assert.deepEqual(errors,[]);
  await ctx.close();
  console.log('PASS native PostgreSQL stock interest through Hindi browser, lost ACK/readback, exact centre stock arrival, isolated account, closed-scope withdrawal',width);
  return;
 }
 await open(orders);
 await page.locator('[data-rich-city-panel]').waitFor();
 assert.equal(await panel.count(),0);
 routes=[list];
 await open(orders);
 await page.locator('[data-rich-city-panel]').waitFor();
 assert.equal(await panel.count(),0);
 assert.equal(calls.length,0);

 routes=[list,review];
 await open(orders);
 await pin.fill('045600');
 await search.click();
 await panel.getByText('सही छह अंकों का पिन कोड डालें।',{exact:true}).waitFor();
 assert.equal(calls.length,0);
 await pin.fill('४५६००१');
 await pin.press('Tab');
 assert(await search.evaluate(button => button === document.activeElement));
 let releaseList;
 holdList = new Promise(resolve => { releaseList = resolve; });
 try {
  await page.keyboard.press('Enter');
  await panel.getByText('सर्वर से अनुरोध देख रहे हैं…',{exact:true}).waitFor();
  assert.equal(await search.getAttribute('aria-disabled'),'true');
  assert(await search.evaluate(button => button === document.activeElement));
  await page.keyboard.press('Enter');
 } finally {
  releaseList();
  holdList = undefined;
 }
 await more.waitFor();
 assert.equal(calls.length,1);
 assert.equal(calls.at(-1).args.p_pin,PIN);
 await page.keyboard.press('Tab');
 assert(await more.evaluate(button => button === document.activeElement));
 await page.keyboard.press('Enter');
 assert(await search.evaluate(button => button === document.activeElement));
 await panel.getByText('उज्जैन परीक्षण केंद्र',{exact:true}).waitFor();
 assert(await grant.isDisabled());
 assert.equal(writes.length,0);
 await panel.getByRole('checkbox').check();
 loseResponse=true;
 await grant.click();
 await panel.getByText(/अनुरोध की पुष्टि नहीं मिली/).waitFor();
 assert(await search.evaluate(button => button === document.activeElement));
 assert.equal(writes.length,1);
 assert.equal(await panel.getByText('सर्वर पर अनुरोध दर्ज हुआ।',{exact:true}).count(),0);
 assert.equal(await grant.count(),0);

 await open(orders);
 await pin.fill(PIN);
 await search.click();
 await more.click();
 await panel.getByText('आपका अनुरोध दर्ज है।',{exact:true}).waitFor();
 assert.equal(writes.length,1);
 closed=true;
 await search.click();
 await more.click();
 await panel.getByRole('button',{name:'अनुरोध वापस लें',exact:true}).click();
 await panel.getByText('सर्वर पर अनुरोध वापस हुआ।',{exact:true}).waitFor();
 assert.equal(writes.length,2);

 closed=false;
 mismatch=true;
 await search.click();
 await more.click();
 await panel.getByText('अनुरोध की स्थिति नहीं मिली। फिर देखें।',{exact:true}).waitFor();
 assert.equal(await grant.count(),0);
 mismatch=false;
 await search.click();
 await more.click();
 await grant.waitFor();
 await pin.fill('456002');
 assert.equal(await grant.count(),0);
 await search.click();
 await panel.getByText(/अभी कोई अनुरोध विकल्प नहीं है/).waitFor();

 actor=OTHER;
 await open(orders);
 await pin.fill(PIN);
 await search.click();
 await panel.getByText(/अभी कोई अनुरोध विकल्प नहीं है/).waitFor();
 assert.equal(calls.at(-1).actor,OTHER);
 assert.equal(await panel.getByText('परीक्षण कपड़ा').count(),0);
 assert.equal(writes.length,2);
 actor=BUYER;
 await open(orders);
 await pin.fill(PIN);
 await search.click();
 await more.click();
 await panel.getByRole('checkbox').check();
 staleChoice=state();
 await grant.click();
 await panel.getByText('सर्वर ने अनुरोध स्वीकार किया, लेकिन नई स्थिति मेल नहीं खाती। फिर देखें।',{exact:true}).waitFor({timeout:3500});
 assert.equal(writes.length,3);
 assert.equal(await grant.count(),0);
 assert.equal(await panel.getByText('सर्वर पर अनुरोध दर्ज हुआ।',{exact:true}).count(),0);
 staleChoice=undefined;
 await search.click();
 await more.click();
 await panel.getByText('आपका अनुरोध दर्ज है।',{exact:true}).waitFor();
 assert.equal(writes.length,3);
 assert.deepEqual(errors,[]);
 console.log('PASS acknowledged stock request with stale list is withheld until clean readback',width);
 await ctx.close();
 console.log('PASS stock-interest Hindi PIN, cursor, confirmation, lost response, withdrawal, scope and account isolation',width);
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
 try{for(const width of nativeGate?[390]:[390,1440])await run(browser,width);}
 finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
