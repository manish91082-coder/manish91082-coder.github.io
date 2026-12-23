/** Private intercepted browser, no data/provider/auth external requests. */
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.GRAMSETU_COMMERCIAL_BASE||path.join(__dirname,'..'),origin='https://gs-collection.invalid',base=origin+'/gramsetu/marketplace/',actor='11111111-1111-4111-8111-111111111111';
const cfg={enabled:true,mode:'test',sourceSha:'a'.repeat(40),origin,authMode:'same_origin',authUrl:origin+'/api/gramsetu/auth',anonymousAuthUrl:'https://example.neonauth.neon.tech/qa/auth',dataApiUrl:'https://example.apirest.neon.tech/qa/rest/v1',enrollment:'managed',paymentEnabled:false};
const offer={id:'22222222-2222-4222-8222-222222222222',revision:1,mode:'test',sale_model:'INDEPENDENT_SELLER_ONLINE',category_class:'VILLAGE_NONFOOD',unit_price_minor:2500,tax_per_unit_minor:0,pickup_fee_minor:500,max_quantity:1,product_name:'परीक्षण उत्पाद',public_name:'परीक्षण विक्रेता',district:'उज्जैन',village:'परीक्षण ग्राम',net_quantity:1,quantity_unit:'piece',activity_claim:'PACKED',location_name:'परीक्षण केंद्र'};
const mime=f=>/\.m?js$/.test(f)?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.svg')?'image/svg+xml':'text/html; charset=utf-8';
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{
 for(const width of [1440,390]){
 const page=await b.newPage({viewport:{width,height:844},serviceWorkers:'block'}),rpc=[],errors=[];let user=actor;
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
 const req=route.request(),u=new URL(req.url()),json=(v,status=200)=>route.fulfill({json:v,status,headers:{'access-control-allow-origin':origin,'access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'}});
 if(u.hostname==='example.apirest.neon.tech'){if(req.method()==='OPTIONS')return json({});const n=u.pathname.split('/').pop(),a=req.postDataJSON();rpc.push([n,a]);if(n==='list_city_commercial_pickup_collection_offers'){assert.equal(a.p_mode,'test');return json(a.p_collection==='VILLAGE_ORIGIN'?{offers:[offer],limited:false}:{offers:[],limited:true});}throw Error('unexpected RPC '+n);}
 if(u.origin!==origin)return route.abort();if(u.pathname==='/api/gramsetu/auth/session')return user?json({userId:user,accessToken:'fixture-only',expiresAtMs:Date.now()+60000}):json(null,401);
 const f=u.pathname.split('/').pop()||'city-commercial-index.html';if(f==='city-commercial-build.js')return route.fulfill({contentType:'text/javascript',body:'export const CITY_COMMERCIAL_BUILD='+JSON.stringify(cfg)});
 if(!/^[a-zA-Z0-9_.-]+$/.test(f))return route.abort();const p=path.join(root,f);return fs.existsSync(p)?route.fulfill({contentType:mime(f),body:fs.readFileSync(p)}):route.fulfill({status:404});
 });
 await page.goto(base);await page.getByLabel('अपना पिन कोड').fill('456001');
 await page.getByRole('link',{name:/गाँव के उत्पाद/}).click();await page.getByRole('heading',{name:'गाँव के उत्पाद',exact:true}).waitFor();
 assert.equal(await page.getByLabel('अपना पिन कोड').inputValue(),'456001');assert.equal(await page.locator('.main-nav a[aria-current=page]').getAttribute('href'),'#/browse/village-origin');assert.deepEqual(rpc,[]);
 await page.getByRole('button',{name:'सामान खोजें',exact:true}).click();await page.getByText(/गतिविधि: पैक किया/).waitFor();assert.equal(await page.locator('[data-offer]').count(),1);assert.equal(rpc[0][1].p_collection,'VILLAGE_ORIGIN');
 await page.getByRole('link',{name:/कला और हैंडलूम/}).click();await page.getByRole('heading',{name:'कला और हैंडलूम',exact:true}).waitFor();assert.equal(await page.getByLabel('अपना पिन कोड').inputValue(),'456001');assert.equal(await page.locator('[data-offer]').count(),0);assert.equal(rpc.length,1);
 await page.getByRole('button',{name:'सामान खोजें',exact:true}).click();await page.getByText(/सीमित जाँच में इस संग्रह/).waitFor();assert.equal(rpc[1][1].p_collection,'MP_ART_HANDLOOM');
 await page.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));assert.equal(await page.getByLabel('अपना पिन कोड').inputValue(),'');assert.deepEqual(errors,[]);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);await page.close();console.log('PASS explicit collection search, PIN preserved across selection and reset across session, exact category and truthful partial result',width);
 }
 }finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
