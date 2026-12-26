/** Private intercepted browser, no data/provider/auth external requests. */
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.GRAMSETU_COMMERCIAL_BASE||path.join(__dirname,'..'),origin='https://gs-collection.invalid',base=origin+'/gramsetu/marketplace/',actor='11111111-1111-4111-8111-111111111111';
const cfg={enabled:true,mode:'test',sourceSha:'a'.repeat(40),origin,authMode:'same_origin',authUrl:origin+'/api/gramsetu/auth',anonymousAuthUrl:'https://example.neonauth.neon.tech/qa/auth',dataApiUrl:'https://example.apirest.neon.tech/qa/rest/v1',enrollment:'managed',paymentEnabled:false};
const offer={id:'22222222-2222-4222-8222-222222222222',revision:1,mode:'test',sale_model:'INDEPENDENT_SELLER_ONLINE',category_class:'VILLAGE_NONFOOD',unit_price_minor:2500,tax_per_unit_minor:0,pickup_fee_minor:500,max_quantity:1,product_name:'परीक्षण उत्पाद',public_name:'परीक्षण विक्रेता',district:'उज्जैन',village:'परीक्षण ग्राम',net_quantity:1,quantity_unit:'piece',activity_claim:'PACKED',location_name:'परीक्षण केंद्र'};
const alternate={...offer,id:'33333333-3333-4333-8333-333333333333',location_name:'दूसरा परीक्षण केंद्र'};
const mime=f=>/\.m?js$/.test(f)?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.svg')?'image/svg+xml':'text/html; charset=utf-8';
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{
 for(const width of [1440,390]){
 const page=await b.newPage({viewport:{width,height:844},serviceWorkers:'block'}),rpc=[],errors=[];let user=actor,authCalls=0,samePinCentres=null;
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
 const req=route.request(),u=new URL(req.url()),json=(v,status=200)=>route.fulfill({json:v,status,headers:{'access-control-allow-origin':origin,'access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'}});
 if(u.hostname==='example.apirest.neon.tech'){if(req.method()==='OPTIONS')return json({});const n=u.pathname.split('/').pop(),a=req.postDataJSON();rpc.push([n,a]);if(n==='list_city_commercial_pickup_collection_offers'){assert.equal(a.p_mode,'test');assert.match(a.p_pin,/^[1-9][0-9]{5}$/);if(a.p_pin!=='456001')return json({offers:[],limited:false});if(samePinCentres)return json({offers:samePinCentres,limited:false});return json(a.p_collection==='VILLAGE_ORIGIN'?{offers:[offer],limited:false}:{offers:[],limited:true});}if(n==='list_city_commercial_pickup_offers'){assert.match(a.p_pin,/^[1-9][0-9]{5}$/);return json(a.p_pin==='456001'?[offer]:[]);}throw Error('unexpected RPC '+n);}
 if(u.origin!==origin)return route.abort();if(u.pathname==='/api/gramsetu/auth/session'){authCalls++;return user?json({userId:user,accessToken:'fixture-only',expiresAtMs:Date.now()+60000}):json(null,401);}
 const f=u.pathname.split('/').pop()||'city-commercial-index.html';if(f==='city-commercial-build.js')return route.fulfill({contentType:'text/javascript',body:'export const CITY_COMMERCIAL_BUILD='+JSON.stringify(cfg)});
 if(!/^[a-zA-Z0-9_.-]+$/.test(f))return route.abort();const p=path.join(root,f);return fs.existsSync(p)?route.fulfill({contentType:mime(f),body:fs.readFileSync(p)}):route.fulfill({status:404});
 });
 await page.goto(base);const pin=page.getByLabel('अपना पिन कोड'),search=page.getByRole('button',{name:'सामान खोजें',exact:true});
 await pin.fill('४५६००१');assert.equal(await pin.inputValue(),'456001');
 await search.click();await page.getByText(/गतिविधि: पैक किया/).waitFor();assert.equal(await page.locator('[data-offer]').count(),1);assert.deepEqual(rpc[0],['list_city_commercial_pickup_offers',{p_pin:'456001',p_limit:12}]);
 const invalid=['','०५६००१','४५६००','४५६००१७','45600x','٤٥٦٠٠١','४५६ ००१','456001foo'];
 for(const raw of invalid){const rpcBefore=rpc.length,authBefore=authCalls;await pin.fill(raw);await search.click();await page.getByText('कृपया सही 6 अंकों का पिन कोड डालें।',{exact:true}).waitFor();assert.equal(await page.locator('[data-offer]').count(),0);assert.equal(rpc.length,rpcBefore);assert.equal(authCalls,authBefore);}
 // Programmatic submit without an input event must still normalize and validate.
 await pin.evaluate(el=>{el.value='४५६००३';el.form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));});
 await page.getByText(/अभी इस पिन कोड में खरीदने योग्य सामान नहीं दिखा/).waitFor();assert.deepEqual(rpc[1],['list_city_commercial_pickup_offers',{p_pin:'456003',p_limit:12}]);assert.equal(await page.locator('[data-offer]').count(),0);
 await pin.fill('45६0०1');assert.equal(await pin.inputValue(),'456001');
 await page.getByRole('link',{name:/गाँव के उत्पाद/}).click();await page.getByRole('heading',{name:'गाँव के उत्पाद',exact:true}).waitFor();
 assert.equal(await pin.inputValue(),'456001');assert.equal(await page.locator('.main-nav a[aria-current=page]').getAttribute('href'),'#/browse/village-origin');assert.equal(rpc.length,2);
 await search.click();await page.getByText(/गतिविधि: पैक किया/).waitFor();assert.equal(await page.locator('[data-offer]').count(),1);assert.equal(rpc[2][1].p_collection,'VILLAGE_ORIGIN');assert.equal(rpc[2][1].p_pin,'456001');
 await pin.fill('४५६००३');await search.click();await page.getByText(/अभी इस पिन कोड में इस संग्रह का खरीदने योग्य सामान नहीं है/).waitFor();assert.equal(await page.locator('[data-offer]').count(),0);assert.equal(rpc[3][1].p_pin,'456003');
 await pin.fill('456001');await page.getByRole('link',{name:/कला और हैंडलूम/}).click();await page.getByRole('heading',{name:'कला और हैंडलूम',exact:true}).waitFor();assert.equal(await pin.inputValue(),'456001');assert.equal(await page.locator('[data-offer]').count(),0);assert.equal(rpc.length,4);
 await search.click();await page.getByText(/सीमित जाँच में इस संग्रह/).waitFor();assert.equal(rpc[4][1].p_collection,'MP_ART_HANDLOOM');assert.equal(rpc[4][1].p_pin,'456001');
 await page.getByRole('link',{name:/गाँव के उत्पाद/}).click();
 await page.getByRole('heading',{name:'गाँव के उत्पाद',exact:true}).waitFor();
 samePinCentres=[offer,alternate];
 await search.click();
 const first=page.locator('[data-offer="'+offer.id+'"]');
 const second=page.locator('[data-offer="'+alternate.id+'"]');
 await first.getByText('लेने का केंद्र: '+offer.location_name,{exact:true}).waitFor();
 await second.getByText('लेने का केंद्र: '+alternate.location_name,{exact:true}).waitFor();
 assert.equal(await page.getByRole('heading',{name:offer.product_name,exact:true}).count(),2);
 samePinCentres=[alternate];
 await search.click();
 await first.waitFor({state:'detached'});
 await second.getByText('लेने का केंद्र: '+alternate.location_name,{exact:true}).waitFor();
 assert.equal(await page.locator('[data-offer]').count(),1);
 await page.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));assert.equal(await page.getByLabel('अपना पिन कोड').inputValue(),'');assert.deepEqual(errors,[]);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);await page.close();console.log('PASS Hindi/mixed PIN normalized in home and collections; invalid PIN no RPC/session; 456003 truthful no stock; PIN preserved/reset; exact category and separate same-PIN centres',width);
 }
 }finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
