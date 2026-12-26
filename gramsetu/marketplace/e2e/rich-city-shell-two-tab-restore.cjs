/* Two real local Chromium tabs; no hosted network or real account activity. */
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const root=path.join(__dirname,'..'),origin='https://gs-rich-two-tab.invalid',base=origin+'/gramsetu/marketplace/';
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.webmanifest':'application/manifest+json'};
async function run(browser,width){
 const {APPROVED_SYNTHETIC_CHECKOUT_ROUTES:routes}=await import(pathToFileURL(path.join(root,'route-inventory.mjs')).href);
 const sourceSha='a'.repeat(40),routeManifestJson=JSON.stringify({version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V3',mode:'test',origin,sourceSha,audience:'controlled_review',reviewSha256:'b'.repeat(64),routes:{...routes,operations:[]},offerArtifacts:{}});
 const config={enabled:true,mode:'test',sourceSha,origin,authUrl:origin+'/api/gramsetu/auth',rpcMode:'same_origin_village_city_v3',routeManifestJson,routeManifestSha256:createHash('sha256').update(routeManifestJson).digest('hex')};
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});let actor=A,api=[],errors=[];
 await ctx.route('**/*',async r=>{
  const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();
  const json=(v,status=200,headers={})=>r.fulfill({status,contentType:'application/json',headers,body:JSON.stringify(v)});
  if(u.pathname.startsWith('/api/')){
   const h=await q.allHeaders();assert.equal(h.authorization,undefined);api.push([u.pathname,actor,h['x-gramsetu-expected-actor']||null]);
   if(u.pathname==='/api/gramsetu/auth/session')return actor?json({userId:actor,expiresAtMs:Date.now()+60000}):json({error:'authentication_required'},401);
   if(u.pathname==='/api/gramsetu/auth/logout'){actor=null;await new Promise(resolve=>setTimeout(resolve,250));return json({signedOut:true},200,{'set-cookie':'mocksession=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0'});}
   if(u.pathname==='/api/gramsetu/auth/signin'){actor=B;return json({signedIn:true},200,{'set-cookie':'mocksession=fixture-B; Path=/; HttpOnly; Secure; SameSite=Strict'});}
   if(u.pathname==='/api/gramsetu/rpc/private/list_my_city_commercial_orders'){
    if(!actor||h['x-gramsetu-expected-actor']!==actor)return json({code:'AUTH_REQUIRED'},401);
    return json({value:[{order_id:actor===A?'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa':'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',mode:'test',order_status:'PACKED',amount_minor:3000,currency:'INR',product_name:actor===A?'QA ACCOUNT A PRIVATE ORDER':'QA ACCOUNT B PRIVATE ORDER',seller_name:'QA seller',quantity:1,order_number:actor===A?'TEST-A':'TEST-B',pickup_site_name:'QA counter',payment_status:'CAPTURED'}]});
   }
   throw Error('unexpected '+u.pathname);
  }
  const relative=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';
  if(relative==='rich-city-build.js')return r.fulfill({contentType:'text/javascript',body:'export const RICH_CITY_BUILD='+JSON.stringify(config)+';export const RICH_CITY_OPS_UI_BUILD=null;export const RICH_CITY_CATALOGUE_STOCK_BUILD=null;export const RICH_CITY_PACKET_UI_BUILD=null;export const RICH_CITY_AFTERCARE_UI_BUILD=null;export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD=null;'});
  const f=path.join(root,relative==='index.html'?'rich-city-index.html':relative);
  if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});
  return r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
 });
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
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [1440,390])await run(b,w);}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
