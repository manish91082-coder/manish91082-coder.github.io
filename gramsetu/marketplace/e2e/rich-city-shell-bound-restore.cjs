/* All network intercepted; exact detached source and synthetic responses only. */
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const root=path.join(__dirname,'..'),origin='https://gs-rich-test.invalid',base=origin+'/gramsetu/marketplace/';
const actor='11111111-1111-4111-8111-111111111111',offer={id:'22222222-2222-4222-8222-222222222222',revision:1,mode:'test',sale_model:'INDEPENDENT_SELLER_ONLINE',category_class:'MP_ART_HANDLOOM',product_name:'QA synthetic review product',public_name:'QA synthetic seller',district:'Ujjain',village:'QA synthetic village',activity_claim:'MADE',net_quantity:1,quantity_unit:'piece',unit_price_minor:2500,tax_per_unit_minor:0,pickup_fee_minor:500,max_quantity:1,location_name:'QA synthetic site'};
const buildConfig=async()=>{
 const {APPROVED_SYNTHETIC_CHECKOUT_ROUTES:routes}=await import(pathToFileURL(path.join(root,'route-inventory.mjs')).href);
 const sourceSha='a'.repeat(40),routeManifestJson=JSON.stringify({version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V3',mode:'test',origin,sourceSha,audience:'controlled_review',reviewSha256:'b'.repeat(64),routes:{...routes,operations:[]},offerArtifacts:{}});
 return {enabled:true,mode:'test',sourceSha,origin,authUrl:origin+'/api/gramsetu/auth',rpcMode:'same_origin_village_city_v3',routeManifestJson,routeManifestSha256:createHash('sha256').update(routeManifestJson).digest('hex')};
};
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.webmanifest':'application/manifest+json'};
async function run(browser,width,audience,{short=false}={}){
 const build=await buildConfig();if(audience==='invalid')build.routeManifestSha256='0'.repeat(64);
 const ctx=await browser.newContext({viewport:{width,height:short?420:900},reducedMotion:'reduce',serviceWorkers:'block'}),p=await ctx.newPage();let signed=false,heldSession=null;const errors=[],api=[],out=[];
 p.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.origin!==origin){out.push(u.origin);return route.abort();}
  const json=(v,status=200,headers={})=>route.fulfill({status,contentType:'application/json',headers,body:JSON.stringify(v)});
  if(u.pathname.startsWith('/api/')){
   const h=await req.allHeaders();api.push({path:u.pathname,body:req.postDataJSON(),cookie:h.cookie||null});assert.equal(h.authorization,undefined);if(u.pathname.includes('/rpc/guest/'))assert.equal(h.cookie,undefined);
   if(u.pathname==='/api/gramsetu/auth/session'){if(heldSession){const held=heldSession;heldSession=null;held.seen();await held.wait;}return audience==='public'?json({code:'CONTROLLED_TEST_ACCOUNT_REQUIRED'},401):audience==='unknown'?json({code:'SERVICE_UNAVAILABLE'},503):signed?json({userId:actor,expiresAtMs:Date.now()+60000}):json({error:'authentication_required'},401);}
   if(u.pathname==='/api/gramsetu/auth/signin'){assert.equal(audience,'protected');signed=true;return json({signedIn:true},200,{'set-cookie':'mocksession=fixture; Path=/; HttpOnly; Secure; SameSite=Strict'});}
   if(u.pathname==='/api/gramsetu/auth/logout'){signed=false;return json({signedOut:true},200,{'set-cookie':'mocksession=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict'});}
   if(u.pathname==='/api/gramsetu/rpc/guest/list_city_commercial_pickup_offers')return json({value:req.postDataJSON().p_pin==='456001'?[offer]:[]});
   if(u.pathname==='/api/gramsetu/rpc/guest/list_city_commercial_pickup_collection_offers')return json({value:{offers:[],limited:false}});
   if(u.pathname==='/api/gramsetu/rpc/private/list_my_city_commercial_orders'){assert.equal(signed,true);assert.equal(req.headers()['x-gramsetu-expected-actor'],actor);return json({value:[]});}
   if(u.pathname==='/api/gramsetu/rpc/private/list_my_city_commercial_operations_work'){assert.equal(signed,true);assert.equal(req.headers()['x-gramsetu-expected-actor'],actor);return json({value:{mode:'test',operation:'ACCEPT',actor_id:actor,rows:[]}});}
   throw Error('unexpected API '+u.pathname);
  }
  const relative=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';
  if(relative==='rich-city-build.js')return route.fulfill({contentType:'text/javascript',body:'export const RICH_CITY_BUILD='+JSON.stringify(build)+';export const RICH_CITY_OPS_UI_BUILD=null;export const RICH_CITY_CATALOGUE_STOCK_BUILD=null;export const RICH_CITY_PACKET_UI_BUILD=null;export const RICH_CITY_AFTERCARE_UI_BUILD=null;export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD=null;'});
  const f=path.join(root,relative==='index.html'?'rich-city-index.html':relative);
  if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return route.fulfill({status:404,body:''});
  return route.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
 });
 await p.goto(base+'?gs_backend=staging#/');
 await p.locator('[data-home-hero]').waitFor();await p.getByText('संदर्भ और वर्तमान उपलब्धता अलग हैं',{exact:true}).waitFor();
 await p.waitForFunction(()=>document.querySelectorAll('.division-card').length===3 && document.body.textContent.includes('921'));
 assert.equal(new URL(p.url()).search,'');assert.equal(await p.locator('.desktop-task-shortcuts a').count(),4);assert.equal(await p.locator('.mobile-bottom-nav a').count(),4);assert.equal(await p.locator('.hero-actions a').count()>=4,true);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 if(short){
  const mobile=p.locator('.mobile-bottom-nav');
  const paths=p.locator('[data-home-hero] .hero-actions a');
  assert.equal(await paths.count(),4);
  for(const links of [paths,mobile.locator('a')]){
   assert.equal(new Set(await links.evaluateAll(nodes=>nodes.map(x=>x.hash))).size,4);
  }
  assert.equal(await mobile.evaluate(el=>getComputedStyle(el).position),'fixed');
  await p.goto(base+'#/commercial-city');
  await p.getByLabel('अपना पिन कोड').fill('456001');
  await p.getByRole('button',{name:'सामान खोजें'}).click();
  const listen=p.getByRole('button',{name:/पैक का भाव सुनें/});
  await listen.waitFor();
  await p.evaluate(()=>{
   for(const node of document.querySelectorAll('.mobile-bottom-nav a, [data-commercial-offers] button')){
    node.style.setProperty('font-size',parseFloat(getComputedStyle(node).fontSize)*2+'px','important');
   }
  });
  await p.locator('[name=pin]').focus();
  let focused=false;
  for(let i=0;i<30;i++){
   await p.keyboard.press('Tab');
   if(!await listen.evaluate(el=>el===document.activeElement))continue;
   const visible=await listen.evaluate(el=>{
    const box=el.getBoundingClientRect();
    const bottomBar=document.querySelector('.mobile-bottom-nav').getBoundingClientRect();
    const hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
    return box.top>=0&&box.bottom<=bottomBar.top+1&&el.contains(hit);
   });
   assert.equal(visible,true,'Price readout focus is obscured');
   focused=true;
   break;
  }
  assert.equal(focused,true,'Tab never reached price readout');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  assert.equal(api.some(call=>call.path.includes('/rpc/private/')||call.path.endsWith('/signin')),false);
  assert.deepEqual(errors,[]);
  await ctx.close();
  console.log('PASS short mobile home routes, fixed shortcuts and enlarged-text keyboard focus',width);
  return;
 }
 const shorts=p.locator(width<760?'.mobile-bottom-nav':'.desktop-task-shortcuts'),focusedMain=()=>p.waitForFunction(()=>document.activeElement===document.querySelector('#app-main h1'));
 const skip=p.getByRole('link',{name:'मुख्य सामग्री पर जाएँ',exact:true});
 const homeHash=new URL(p.url()).hash;
 await skip.press('Enter');
 await p.waitForFunction(()=>document.activeElement===document.querySelector('#app-main'));
 assert.equal(new URL(p.url()).hash,homeHash);
 assert.equal(await shorts.getByRole('link',{name:'शुरुआत',exact:true}).getAttribute('aria-current'),'page');
 await p.getByRole('link',{name:'आसान मोड खोलें',exact:true}).press('Enter');const easy=p.locator('[data-easy-mode]');await easy.getByRole('heading',{name:'सामान लो'}).waitFor();assert.equal(await easy.getByRole('heading',{name:'सामान लो'}).evaluate(n=>n===document.activeElement),true);
 await easy.getByRole('link',{name:'अगला काम'}).press('Enter');await easy.getByRole('heading',{name:'अपना सामान बेचो'}).waitFor();assert.equal(await easy.getByRole('heading',{name:'अपना सामान बेचो'}).evaluate(n=>n===document.activeElement),true);
 await easy.getByRole('link',{name:'पिछला काम'}).press('Enter');await easy.getByRole('heading',{name:'सामान लो'}).waitFor();await easy.getByRole('link',{name:'यह काम खोलें'}).press('Enter');await p.locator('.product-card').first().waitFor();await p.waitForFunction(()=>document.activeElement===document.querySelector('#app-main h1'),null,{timeout:5000});await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.querySelector('#app-main').contains(document.activeElement)),true);
 await shorts.getByRole('link',{name:'मेरा ऑर्डर'}).press('Enter');await p.locator('[data-rich-city-panel] h1').waitFor();await focusedMain();await shorts.getByRole('link',{name:'मेरा थैला'}).press('Enter');await p.locator('[data-rich-city-panel] h1').waitFor();await focusedMain();await shorts.getByRole('link',{name:'मदद'}).press('Enter');await p.locator('#app-main h1').waitFor();await focusedMain();await shorts.getByRole('link',{name:'शुरुआत'}).press('Enter');await p.locator('[data-home-hero] h1').waitFor();await focusedMain();
 if(audience==='protected'){let seen,release;const observed=new Promise(r=>seen=r),wait=new Promise(r=>release=r);heldSession={seen,wait};await p.evaluate(()=>window.dispatchEvent(new StorageEvent('storage',{key:'gramsetu-rich-account-session-v1'})));await shorts.getByRole('link',{name:'मेरा ऑर्डर'}).press('Enter');await observed;await p.waitForFunction(()=>document.activeElement===document.querySelector('#app-main')&&!document.querySelector('#app-main h1'));await p.keyboard.press('Shift+Tab');const moved=await p.evaluate(()=>{const n=document.activeElement;n.dataset.qaFocusKept='yes';return n!==document.querySelector('#app-main');});assert.equal(moved,true);release();await p.locator('[data-rich-city-panel] h1').waitFor();assert.equal(await p.evaluate(()=>document.activeElement.dataset.qaFocusKept),'yes');await shorts.getByRole('link',{name:'शुरुआत'}).press('Enter');await p.locator('[data-home-hero] h1').waitFor();await focusedMain();}
 await p.goto(base+'#/browse/village-origin');await p.locator('.product-card').first().waitFor();assert.equal(await p.locator('[data-rich-city-discovery-note]').count(),1);
 await p.goto(base+'#/browse/village-origin?q='+encodeURIComponent('आगर मालवा संतरा'));await p.locator('.product-card[data-product-id="MP-0001"]').waitFor();await p.getByText('गाँव के उत्पादों की खोज · उत्पत्ति की पुष्टि बाकी',{exact:true}).waitFor();
 await p.goto(base+'#/search?q='+encodeURIComponent('आगर मालवा संतरा'));await p.locator('.product-card[data-product-id="MP-0001"]').waitFor();
 await p.goto(base+'#/search?q=MP-0001');await p.locator('.product-card[data-product-id="MP-0001"]').waitFor();
 for(const [id,kind] of [['CRAFT-0018','exact'],['CRAFT-0001','concept']]){await p.goto(base+'#/product/'+id);await p.locator('.product-detail-hero').waitFor();const photo=p.locator('.product-detail-art .gs-product-photo');
 if(audience==='protected'){await photo.waitFor();await p.getByText(kind==='exact'?/विक्रेता\/अधिकार पुष्टि बाकी · बिक्री के लिए स्वीकृत नहीं/:/AI-निर्मित अवधारणा/).first().waitFor();}
 else{await p.getByText('संदर्भ चित्र की प्रकाशन अनुमति बाकी · अभी उपलब्ध नहीं',{exact:true}).first().waitFor();assert.equal(await photo.count(),0);}}
 await p.goto(base+'#/browse/local-food');await p.locator('.product-card').first().waitFor();
 await p.goto(base+'#/browse/arts-crafts');await p.locator('.product-card').first().waitFor();
 await p.goto(base+'#/search?q='+encodeURIComponent('रतलामी सेव'));await p.locator('h1').waitFor();await p.locator('.product-card').first().waitFor();
 const href=await p.locator('.product-card a').first().getAttribute('href');await p.goto(base+href);await p.locator('.product-detail-hero').waitFor();assert.equal(await p.locator('[data-gs-action="cart-add-reference"],[data-gs-action="xj-start"]').count(),0);
 await p.goto(base+'#/workspaces');await p.getByRole('heading',{name:'GramSetu के कार्य क्षेत्र'}).waitFor();assert.ok(await p.locator('[data-rich-city-panel] a').count()>=47);
 for(const hash of ['#/apply/producer','#/workspace/distributor/overview','#/workspace/delivery/deliveries','#/workspace/franchise/operations','#/workspace/ops/overview','#/gaon-saathi']){await p.goto(base+hash);await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(await p.locator('#gs-workspace-experience,#gs-registration-public-root,input[type=password]').count(),0);}
 await p.goto(base+'#/commercial-city');
 if(audience==='unknown'||audience==='invalid'){await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(await p.getByLabel('अपना पिन कोड').count(),0);}
 else{await p.getByLabel('अपना पिन कोड').fill('४५६००१');await p.getByRole('button',{name:'सामान खोजें'}).click();await p.getByText(offer.product_name,{exact:true}).waitFor();assert.equal(await p.getByRole('button',{name:'थैले में जोड़ें'}).count(),0);if(audience==='protected')await p.getByText(/खरीद के लिए अधिकृत खाते में साइन इन करें/).waitFor();}
 await p.goto(base+'#/account');
 if(audience==='protected'){
  await p.getByLabel('ईमेल',{exact:true}).fill('fixture@example.invalid');await p.getByLabel('पासवर्ड',{exact:true}).fill('test-only');await p.getByRole('button',{name:'साइन इन'}).click();await p.getByText('आप अपने खाते में हैं।').waitFor();
  await p.goto(base+'#/commercial-city');await p.getByLabel('अपना पिन कोड').fill('४५६००१');await p.getByRole('button',{name:'सामान खोजें'}).click();await p.getByText(offer.product_name,{exact:true}).waitFor();assert.equal(await p.getByRole('button',{name:'थैले में जोड़ें'}).count(),1);assert.equal(api.filter(x=>x.path.includes('/rpc/guest/')).at(-1).cookie,null);
  const beforeSuffix=api.length;await p.goto(base+'#/workspace/seller/orders/arbitrary');await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(api.slice(beforeSuffix).some(x=>x.path.includes('/rpc/private/')),false);
  await p.goto(base+'#/workspace/customer/orders');await p.getByText('अभी कोई ऑर्डर नहीं मिला।').waitFor();assert.ok(api.some(x=>x.path.endsWith('/private/list_my_city_commercial_orders')));
  await p.goto(base+'#/account');await p.getByRole('button',{name:'साइन आउट करें'}).click();await p.getByLabel('पासवर्ड',{exact:true}).waitFor();
 }else{await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(await p.locator('input[type=password]').count(),0);assert.equal(api.some(x=>x.path.includes('/private/')||x.path.endsWith('/signin')),false);}
 if(audience==='invalid')assert.equal(api.length,0);assert.deepEqual(errors,[]);await ctx.close();console.log('PASS rich shell discovery + 47 links + controlled auth route gates',width,audience);
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [1440,390])for(const a of ['protected','public','unknown','invalid'])await run(b,w,a);await run(b,320,'protected',{short:true});}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
