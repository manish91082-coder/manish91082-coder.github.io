/** Exact commercial app composition; controlled mocked approved catalogue and accounts. */
const {chromium}=require('playwright');
const {readFileSync,existsSync}=require('node:fs');const path=require('node:path'),assert=require('node:assert/strict');
const id=n=>String(n).repeat(8)+'-'+String(n).repeat(4)+'-4'+String(n).repeat(3)+'-8'+String(n).repeat(3)+'-'+String(n).repeat(12);
const root=path.join(__dirname,'..'),fallback=process.env.GRAMSETU_COMMERCIAL_BASE||root;
const origin='https://gs-bag-app.invalid',base=origin+'/gramsetu/marketplace/',U=id(1),OTHER=id(2),S1=id(3),S2=id(4),asset=id(5);
const config={enabled:true,mode:'test',sourceSha:'a'.repeat(40),origin,authMode:'same_origin',authUrl:origin+'/api/gramsetu/auth',anonymousAuthUrl:'https://example.neonauth.neon.tech/qa/auth',dataApiUrl:'https://example.apirest.neon.tech/qa/rest/v1',enrollment:'managed',paymentEnabled:false,batchBagEnabled:true,publicMediaEnabled:true};
const product=(scope,name,model)=>({id:scope,mode:'test',sale_model:model,product_name:name,public_name:'QA seller',max_quantity:4,unit_price_minor:2500,tax_per_unit_minor:0,pickup_fee_minor:100,district:'उज्जैन',village:'QA',net_quantity:1,quantity_unit:'पैक',location_name:'QA center',category_class:'VILLAGE_NONFOOD'});
const offers=[product(S1,'QA woven','INDEPENDENT_SELLER_ONLINE'),product(S2,'QA craft','FRANCHISE_RETAIL_OWNED')];
const mime=f=>f.endsWith('.js')||f.endsWith('.mjs')?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.svg')?'image/svg+xml':'text/html; charset=utf-8';
async function run(b,width){const page=await b.newPage({viewport:{width,height:900},serviceWorkers:'block'});let user=U,calls=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async r=>{const req=r.request(),u=new URL(req.url());const json=(v,s=200)=>r.fulfill({status:s,contentType:'application/json',headers:{'access-control-allow-origin':origin,'access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'},body:JSON.stringify(v)});
 if(u.hostname==='example.apirest.neon.tech'){if(req.method()==='OPTIONS')return json({});assert.equal(req.headers().authorization,'Bearer fixture-only');const name=u.pathname.split('/').pop();calls.push(name);
 if(name==='list_city_commercial_pickup_offers')return json(offers);
 if(name==='list_city_commercial_offer_media'){assert.deepEqual(req.postDataJSON(),{p_scope_ids:[S1,S2],p_mode:'test'});return json([{scope_id:S1,asset_id:asset,sha256:'a'.repeat(64),width:800,height:600,mime_type:'image/png'}]);}
 if(name==='list_my_city_commercial_orders')return json([]);
 if(name==='list_my_city_commercial_return_work')return json({mode:'test',operation:'BUYER',actor_id:user,rows:[]});
 throw Error('unexpected RPC '+name);}
 if(u.origin!==origin)return r.abort();
 if(u.pathname==='/api/gramsetu/auth/session')return json({userId:user,accessToken:'fixture-only',expiresAtMs:Date.now()+60000});
 if(u.pathname==='/api/gramsetu/media/'+asset)return r.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9oQAAAAASUVORK5CYII=','base64')});
 const f=u.pathname.split('/').pop()||'city-commercial-index.html';
 if(f==='city-commercial-build.js')return r.fulfill({contentType:'text/javascript',body:'export const CITY_COMMERCIAL_BUILD='+JSON.stringify(config)+';'});
 if(f==='neon-browser-sdk-0.10.3.mjs')return r.fulfill({contentType:'text/javascript',body:'export function createClient(){return {rpc:async()=>({data:[],error:null})}}'});
 if(!/^[A-Za-z0-9_.-]+$/.test(f))return r.abort();const file=[path.join(root,f),path.join(fallback,f)].find(existsSync);return file?r.fulfill({contentType:mime(f),body:readFileSync(file)}):r.fulfill({status:404});});
 const search=async()=>{await page.getByLabel('अपना पिन कोड').fill('456001');await page.getByRole('button',{name:'सामान खोजें'}).click();await page.locator('[data-offer]').first().waitFor();};
 await page.goto(base);await search();
 const withPhoto=page.locator('[data-offer="'+S1+'"]');
 const withoutPhoto=page.locator('[data-offer="'+S2+'"]');
 const unavailable='इस उत्पाद की सत्यापित तस्वीर अभी उपलब्ध नहीं है।';
 const photo=withPhoto.getByRole('img',{name:'QA woven',exact:true});
 await photo.waitFor();
 assert.equal(await photo.getAttribute('src'),'/api/gramsetu/media/'+asset);
 assert.equal(await withPhoto.getByText(unavailable,{exact:true}).count(),0);
 await withoutPhoto.getByText(unavailable,{exact:true}).waitFor();
 assert.equal(await withoutPhoto.locator('img').count(),0);
 await page.locator('[data-offer="'+S1+'"]').getByRole('button',{name:'थैले में जोड़ें'}).click();await page.locator('[data-commercial-bag-entry]').first().waitFor();assert.equal(await page.locator('[data-commercial-bag-entry]').count(),1);
 await page.goto(base+'#/commercial-city');await search();await page.locator('[data-offer="'+S2+'"]').getByRole('button',{name:'थैले में जोड़ें'}).click();await page.waitForFunction(()=>document.querySelectorAll('[data-commercial-bag-entry]').length===2);
 assert.equal(await page.getByRole('link',{name:'मेरा थैला (2)',exact:true}).count(),1);assert.equal(await page.locator('a[href="#/workspace/customer/cart"]').filter({hasText:'मेरा थैला (2)'}).count(),2);
 user=OTHER;await page.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));await page.getByText('थैला खाली है।').waitFor();assert.equal(await page.locator('[data-commercial-bag-entry]').count(),0);
 assert.equal(calls.filter(x=>x.startsWith('submit_')).length,0);assert.deepEqual(errors,[]);await page.close();console.log('PASS exact app multi-item bag, approved media reference, private account switch',width);}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const width of [1440,390])await run(b,width);}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
