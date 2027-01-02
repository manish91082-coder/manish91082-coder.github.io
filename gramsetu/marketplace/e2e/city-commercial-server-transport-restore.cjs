/** TEST-only route contract, intercepted local assets and mock HttpOnly cookie.
 * No Neon Data API, Auth service, production, payment or external access. */
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),origin='https://gs-server-rpc.invalid',wrong='https://wrong-gs-server-rpc.invalid',base=origin+'/gramsetu/marketplace/';
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',marker='TEST_ONLY_HTTPONLY';
const build={enabled:true,mode:'test',sourceSha:'a'.repeat(40),origin,authMode:'same_origin',authUrl:origin+'/api/gramsetu/auth',rpcMode:'same_origin_server',enrollment:'managed',paymentEnabled:false};
const mime=f=>/\.m?js$/.test(f)?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.svg')?'image/svg+xml':'text/html; charset=utf-8';
async function checkoutScriptBoundary(browser,viewport){
 const approvedScript='https://checkout.razorpay.com/v1/checkout.js';
 const syntheticPrivate='LOCAL_CHECKOUT_PRIVATE_MARKER';
 const checkout={mode:'test',currency:'INR',amountMinor:3000,providerOrderId:'order_LOCALFIXTURE',keyId:'rzp_test_LOCALFIXTURE'};
 const page=await browser.newPage({viewport,serviceWorkers:'block'}),outbound=[];
 const context=page.context();
 await context.addCookies([{name:marker,value:syntheticPrivate,url:origin,httpOnly:true,secure:true,sameSite:'Strict'}]);
 const testBuild={enabled:true,mode:'test',sourceSha:build.sourceSha,origin,authMode:'same_origin',
  authUrl:origin+'/api/gramsetu/auth',anonymousAuthUrl:'https://qa-auth.neon.tech/qa/auth',
  dataApiUrl:'https://qa-data.neon.tech/qa/rest/v1',enrollment:'managed',paymentEnabled:true};
 let config=testBuild;
 await page.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin!==origin){
   outbound.push(request.url());
   assert.equal(request.url(),approvedScript);
   assert.equal(request.method(),'GET');
   const headers=await request.allHeaders();
   for(const name of ['referer','cookie','authorization','x-gramsetu-expected-actor'])assert.equal(headers[name],undefined);
   assert.equal(request.postData(),null);
   return route.fulfill({contentType:'text/javascript',body:
    'window.Razorpay=class{constructor(options){window.checkoutOptions=options;}open(){window.checkoutOptions.modal.ondismiss();}}'});
  }
  if(url.pathname==='/gramsetu/marketplace/')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Checkout boundary fixture</title>'});
  if(url.pathname.endsWith('/city-commercial-build.js'))return route.fulfill({contentType:'text/javascript',body:'export const CITY_COMMERCIAL_BUILD = '+JSON.stringify(config)+';'});
  assert.equal(url.pathname,'/gramsetu/marketplace/city-commercial-transport.js');
  return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(root,'city-commercial-transport.js'))});
 });
 const openPage=()=>page.goto(base+'?fixture='+syntheticPrivate);
 const call=options=>page.evaluate(async value=>(await import('./city-commercial-transport.js')).commercialConfig().openPaymentCheckout(value),options);
 try{
  config={...build,paymentEnabled:true};
  await openPage();
  assert.equal(await page.evaluate(async()=> (await import('./city-commercial-transport.js')).commercialConfig()),null);
  assert.deepEqual(outbound,[]);
  config=testBuild;
  await openPage();
  for(const wrong of [{mode:'live'},{currency:'USD'},{keyId:'rzp_live_LOCALFIXTURE'},{providerOrderId:'https://another.invalid/order'},{amountMinor:99},{amountMinor:3000.5}]){
   await assert.rejects(call({...checkout,...wrong}),/COMMERCIAL_PAYMENT_DISABLED/);
  }
  assert.deepEqual(outbound,[]);
  assert.equal(await call({...checkout,checkoutUrl:'https://another.invalid/',email:syntheticPrivate,contact:syntheticPrivate,authToken:syntheticPrivate}),null);
  assert.deepEqual(outbound,[approvedScript]);
  const passed=await page.evaluate(()=>{
   const options=window.checkoutOptions;
   return {keys:Object.keys(options).sort(),key:options.key,order_id:options.order_id,amount:options.amount,currency:options.currency,name:options.name,
    stored:JSON.stringify([localStorage,sessionStorage])};
  });
  assert.deepEqual(passed.keys,['amount','currency','handler','key','modal','name','order_id']);
  assert.equal(passed.key,checkout.keyId);
  assert.equal(passed.order_id,checkout.providerOrderId);
  assert.equal(passed.amount,checkout.amountMinor);
  assert.equal(passed.currency,'INR');
  assert.equal(passed.name,'GramSetu');
  assert(![syntheticPrivate,checkout.providerOrderId,checkout.keyId].some(value=>passed.stored.includes(value)));
  console.log('PASS reviewed checkout script fixed URL, no outbound referrer or auth, minimal SDK fields, fail closed before loading; width',viewport.width);
 }finally{await page.close();}
}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{
for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
 const page=await browser.newPage({viewport,serviceWorkers:'block'}),api=[],outbound=[],errs=[];let config=build,badSession='',badRpc='',race=false;
 page.on('pageerror',e=>errs.push(e.message));
 await page.route('**/*',async rt=>{
  const req=rt.request(),u=new URL(req.url()),h=await req.allHeaders(),j=(v,status=200,headers={})=>rt.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(v)});
  if(![origin,wrong].includes(u.origin)){outbound.push(req.url());return rt.abort();}
  if(u.pathname.startsWith('/api/')){
   api.push({path:u.pathname,method:req.method(),actor:h['x-gramsetu-expected-actor']??null,cookie:h.cookie??null,origin:h.origin??null});
   assert.equal(u.origin,origin);assert.equal(req.method(),'POST');assert.equal(h.authorization,undefined);assert.equal(h.origin,origin);
   const cookie=(h.cookie||'').match(new RegExp('(?:^|; )'+marker+'=(A|B)(?:;|$)'))?.[1],actor=cookie==='A'?A:cookie==='B'?B:null,args=req.postDataJSON();
   assert.equal(Array.isArray(args),false);assert.ok(args&&typeof args==='object');
   if(u.pathname==='/api/gramsetu/auth/signin')return j({signedIn:true},200,{'set-cookie':marker+'=A; Path=/; HttpOnly; Secure; SameSite=Strict'});
   if(u.pathname==='/api/gramsetu/auth/logout')return j({signedOut:true},200,{'set-cookie':marker+'=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict'});
   if(u.pathname==='/api/gramsetu/auth/session'){
    if(badSession==='public')return j({code:'CONTROLLED_TEST_ACCOUNT_REQUIRED'},401);
    if(badSession==='error')return j({code:'SERVICE_UNAVAILABLE'},503);
    if(badSession==='forbidden')return j({code:'FORBIDDEN'},403);
    if(!actor)return j({code:'AUTH_REQUIRED'},401);
    if(badSession==='token')return j({userId:actor,expiresAtMs:Date.now()+60000,accessToken:'DO_NOT_EXPOSE'});
    if(badSession==='expired')return j({userId:actor,expiresAtMs:Date.now()-1000});
    return j({userId:actor,expiresAtMs:Date.now()+60000});
   }
   const m=/^\/api\/gramsetu\/rpc\/(guest|private)\/([a-z_]+)$/.exec(u.pathname);assert.ok(m);
   if(m[1]==='guest'){assert.equal(h['x-gramsetu-expected-actor'],undefined);assert.ok(['list_city_commercial_pickup_offers','list_city_commercial_pickup_collection_offers'].includes(m[2]));assert.ok(['456001','456003'].includes(args.p_pin));}
   else {assert.ok(actor);assert.equal(h['x-gramsetu-expected-actor'],actor);assert.ok(['list_my_city_commercial_orders','list_my_city_commercial_operations_work','read_my_city_commercial_enrollments'].includes(m[2]));if(m[2]==='list_my_city_commercial_operations_work')assert.equal(args.p_operation,'ACCEPT');}
   if(badRpc==='envelope')return j({unexpected:[]});
   if(badRpc==='oversize')return j({value:'X'.repeat(70000)});
   if(badRpc==='redirect')return rt.fulfill({status:302,headers:{location:wrong+'/secret'}});
   if(badRpc==='deny')return j({code:'FORBIDDEN'},403);
   if(race&&m[1]==='private'){race=false;return j({value:['old actor record']},200,{'set-cookie':marker+'=B; Path=/; HttpOnly; Secure; SameSite=Strict'});}
   if(badSession==='public'&&m[1]==='guest'&&args.p_pin==='456001'){
    const demo={id:A,mode:'test',sale_model:'INDEPENDENT_SELLER_ONLINE',category_class:'MP_ART_HANDLOOM',product_name:'QA synthetic review product',public_name:'QA synthetic seller',district:'Ujjain',village:'QA synthetic village',activity_claim:'MADE',net_quantity:1,quantity_unit:'piece',unit_price_minor:2500,tax_per_unit_minor:0,pickup_fee_minor:500,max_quantity:1,location_name:'QA synthetic site'};
    return j({value:m[2]==='list_city_commercial_pickup_collection_offers'?{offers:[demo],limited:false}:[demo]});
   }
   if(m[2]==='list_city_commercial_pickup_collection_offers')return j({value:{offers:[],limited:false}});
   if(m[2]==='list_my_city_commercial_operations_work')return j({value:{mode:'test',operation:'ACCEPT',actor_id:actor,rows:[]}});
   return j({value:[]});
  }
  const f=u.pathname.split('/').pop()||'city-commercial-index.html';assert.notEqual(f,'neon-browser-sdk-0.10.3.mjs');
  if(f==='city-commercial-build.js')return rt.fulfill({contentType:'text/javascript',body:'export const CITY_COMMERCIAL_BUILD='+JSON.stringify(config)+';'});
  if(!/^[A-Za-z0-9_.-]+$/.test(f))return rt.abort();const p=path.join(root,f);return fs.existsSync(p)?rt.fulfill({contentType:mime(f),body:fs.readFileSync(p)}):rt.fulfill({status:404});
 });
 await page.goto(base);await page.getByRole('heading',{name:'सेतु मार्केट',exact:true}).waitFor();
 await page.getByText(/उज्जैन 456001 · नियंत्रित ऑर्डर परीक्षण/).waitFor();
 await page.getByLabel('अपना पिन कोड').fill('४५६००३');await page.getByRole('button',{name:'सामान खोजें',exact:true}).click();await page.getByText(/अभी इस पिन कोड में खरीदने योग्य सामान नहीं दिखा/).waitFor();
 assert.equal(api.filter(v=>v.path.includes('/rpc/guest/')).length,1);assert.equal(await page.locator('[data-offer]').count(),0);
 await page.evaluate(async()=>{window.t=await import('/gramsetu/marketplace/city-commercial-transport.js');});
 const rejected=(op)=>page.evaluate(async source=>{try{await (0,eval)(source)();return false;}catch(e){return e.message;}},op);
 // Illegal RPC/name/body and no authorized-session private call never reach API.
 const before=api.length;
 for(const source of [
  "()=>t.callRpc('list_city_commercial_pickup_offers/../../private')",
  "()=>t.callRpc('read_city_commercial_enrollment_policy',{p_role:'BUYER'})",
  "()=>t.callRpc('list_my_city_commercial_orders')",
  "()=>t.callRpc('list_city_commercial_pickup_offers',null)",
  "()=>t.callRpc('list_city_commercial_pickup_offers',[])",
  "()=>t.callRpc('list_city_commercial_pickup_offers',{p_pin:'456001',url:'https://wrong.invalid'})",
  "()=>t.callRpc('list_city_commercial_pickup_offers',{p_pin:'X'.repeat(20000)})",
  "()=>t.callRpc('list_city_commercial_pickup_offers',JSON.parse('{\\\"p_x\\\":{\\\"__proto__\\\":{}}}'))",
  "()=>t.callRpc('list_my_city_commercial_operations_work',{p_operation:'PACK',p_limit:20})",
 ])assert.match(await rejected(source),/^COMMERCIAL_/);
 assert.equal(api.length,before);
 // Guest is explicit and remains guest even if independent session endpoint is failing.
 badSession='error';assert.deepEqual(await page.evaluate(()=>t.callRpc('list_city_commercial_pickup_offers',{p_pin:'456003',p_limit:12})),[]);
 assert.match(await rejected("()=>t.getSession()"),/^COMMERCIAL_/);badSession='';
 await page.getByRole('link',{name:'साइन इन / मेरा खाता'}).click();await page.getByLabel('ईमेल',{exact:true}).fill('qa@example.invalid');await page.getByLabel('पासवर्ड',{exact:true}).fill('fixture-only-password');await page.getByRole('button',{name:'साइन इन',exact:true}).click();await page.getByText('आप अपने खाते में हैं।').waitFor();
 const contexts=await page.context().cookies();assert.ok(contexts.some(c=>c.name===marker&&c.httpOnly&&c.secure));
 assert.equal(await page.evaluate(()=>document.cookie.includes('TEST_ONLY_HTTPONLY')),false);
 assert.deepEqual(await page.evaluate(()=>t.getSession()),{user:{id:A}});
 assert.deepEqual(await page.evaluate(()=>t.callRpc('list_my_city_commercial_orders')),[]);
 assert.ok(api.some(v=>v.path.endsWith('/private/list_my_city_commercial_orders')&&v.actor===A&&v.cookie));
 await page.getByRole('link',{name:'कार्य डैशबोर्ड',exact:true}).last().click();await page.getByRole('link',{name:'विक्रेता का काम'}).click();await page.getByText(/सर्वर के वर्तमान रिकॉर्ड दिख रहे हैं/).waitFor();
 assert.equal(await page.getByText('पैकिंग दर्ज करें',{exact:true}).count(),0);assert.equal(await page.getByText(/पैकिंग और सामान सौंपने का काम अभी बंद/).count(),1);
 await page.evaluate(()=>location.hash='/join');await page.getByRole('heading',{name:'यह रास्ता इस टेस्ट में अभी उपलब्ध नहीं है',exact:true}).waitFor();assert.equal(await page.locator('form').count(),0);
 // Account changes: stale displayed actor does not send any private RPC;
 // a fresh explicitly observed actor may use only its own route.
 await page.evaluate(()=>t.getSession());await page.context().addCookies([{name:marker,value:'B',url:origin,httpOnly:true,secure:true,sameSite:'Strict'}]);
 const privateCount=()=>api.filter(v=>v.path.includes('/rpc/private/')).length;let prior=privateCount();
 assert.match(await rejected("()=>t.callRpc('list_my_city_commercial_orders')"),/SESSION_CHANGED/);assert.equal(privateCount(),prior);
 assert.deepEqual(await page.evaluate(()=>t.getSession()),{user:{id:B}});assert.deepEqual(await page.evaluate(()=>t.callRpc('list_my_city_commercial_orders')),[]);
 // In-flight actor swap: response of A is withheld after post-call recheck.
 await page.context().addCookies([{name:marker,value:'A',url:origin,httpOnly:true,secure:true,sameSite:'Strict'}]);await page.evaluate(()=>t.getSession());race=true;assert.match(await rejected("()=>t.callRpc('list_my_city_commercial_orders')"),/SESSION_CHANGED/);
 // No stale auth cache; failure does not fall back to guest or private.
 await page.evaluate(()=>t.getSession());prior=privateCount();badSession='forbidden';assert.match(await rejected("()=>t.callRpc('list_my_city_commercial_orders')"),/^COMMERCIAL_/);assert.equal(privateCount(),prior);badSession='';
 for(const problem of ['token','expired']){badSession=problem;assert.match(await rejected("()=>t.getSession()"),/SESSION_INVALID/);assert.match(await rejected("()=>t.callRpc('list_my_city_commercial_orders')"),/LOGIN_REQUIRED/);assert.equal(privateCount(),prior);}badSession='';
 for(const problem of ['envelope','oversize','redirect','deny']){badRpc=problem;assert.match(await rejected("()=>t.callRpc('list_city_commercial_pickup_offers',{p_pin:'456001',p_limit:12})"),/COMMERCIAL_|fetch|Fetch/i);}badRpc='';
 // Sign out before future requests, no private access after logout.
 await page.evaluate(()=>t.signOut());assert.equal(await page.evaluate(()=>t.getSession()),null);
 prior=privateCount();assert.match(await rejected("()=>t.callRpc('list_my_city_commercial_orders')"),/LOGIN_REQUIRED/);assert.equal(privateCount(),prior);
 assert.equal(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('DO_NOT_EXPOSE')),false);
 // Audience check is UX-only; no guest auth or private route attempts.
 badSession='public';await page.goto(base);await page.getByText(/उज्जैन 456001 · केवल देखने का परीक्षण/).waitFor();assert.equal(await page.getByRole('link',{name:'साइन इन / मेरा खाता'}).count(),0);
 const guestStart=api.length;await page.getByLabel('अपना पिन कोड').fill('४५६००१');await page.getByRole('button',{name:'सामान खोजें'}).click();await page.getByText('QA synthetic review product',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'थैले में जोड़ें'}).count(),0);assert.equal(await page.getByText('केवल देखने के लिए · खरीद उपलब्ध नहीं',{exact:true}).count(),1);
 for(const hash of ['#/account','#/workspace/customer/cart','#/workspace/customer/orders','#/join','#/workspaces','#/workspace/seller/orders']){await page.goto(base+hash);await page.getByRole('heading',{name:'यह सुविधा अभी बंद है'}).waitFor();assert.equal(await page.locator('input[type=password],button[type=submit]').count(),0);}
 assert.deepEqual(api.slice(guestStart).map(v=>v.path),['/api/gramsetu/rpc/guest/list_city_commercial_pickup_offers']);
 // Unknown audience renders no test/location claims or catalogue until verified.
 badSession='error';await page.goto(base);await page.getByRole('heading',{name:'सेवा की स्थिति अभी सत्यापित नहीं हुई'}).waitFor();assert.equal(await page.getByText(/उज्जैन 456001/).count(),0);assert.equal(await page.getByLabel('अपना पिन कोड').count(),0);assert.equal(await page.getByRole('link',{name:'साइन इन / मेरा खाता'}).count(),0);const unknownStart=api.length;
 await page.goto(base+'#/account');await page.getByRole('heading',{name:'सेवा की स्थिति अभी सत्यापित नहीं हुई'}).waitFor();assert.equal(await page.locator('input[type=password]').count(),0);assert.equal(api.length,unknownStart);
 badSession='';await page.goto(base);await page.getByText(/उज्जैन 456001 · नियंत्रित ऑर्डर परीक्षण/).waitFor();assert.equal(await page.getByRole('link',{name:'साइन इन / मेरा खाता'}).count(),1);
 // Wrong hostname and unsupported explicit mode/feature: build closed plus no API.
 const beforeBad=api.length;await page.goto(wrong+'/gramsetu/marketplace/');await page.getByRole('alert').getByText(/सत्यापित hostname/).waitFor();
 for(const bad of [{mode:'live'},{rpcMode:'unknown'},{paymentEnabled:true},{batchBagEnabled:true},{enrollment:'email_verified'},{authUrl:wrong+'/api/gramsetu/auth'}]){config={...build,...bad};await page.goto(base);await page.getByRole('alert').getByText(/सत्यापित hostname/).waitFor();}
 assert.equal(api.length,beforeBad);assert.deepEqual(outbound,[]);assert.deepEqual(errs,[]);
 await page.close();console.log('PASS server checkout cookie-only routes, malformed request/response denial, actor changes, feature/origin isolation; width',viewport.width);
 await checkoutScriptBoundary(browser,viewport);
}
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});

