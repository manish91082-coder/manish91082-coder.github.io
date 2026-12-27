/** Exact commercial app composition; controlled mocked approved catalogue and accounts. */
const {chromium}=require('playwright');
const {expect}=require('@playwright/test');
const {readFileSync,existsSync}=require('node:fs');const path=require('node:path'),assert=require('node:assert/strict');
const id=n=>String(n).repeat(8)+'-'+String(n).repeat(4)+'-4'+String(n).repeat(3)+'-8'+String(n).repeat(3)+'-'+String(n).repeat(12);
const root=path.join(__dirname,'..'),fallback=process.env.GRAMSETU_COMMERCIAL_BASE||root;
const origin='https://gs-bag-app.invalid',base=origin+'/gramsetu/marketplace/',U=id(1),OTHER=id(2),S1=id(3),S2=id(4),asset=id(5),brokenAsset=id(6);
const reviewedPhoto=(scope,assetId)=>({scope_id:scope,asset_id:assetId,sha256:"a".repeat(64),width:800,height:600,mime_type:"image/png"});
const config={enabled:true,mode:'test',sourceSha:'a'.repeat(40),origin,authMode:'same_origin',authUrl:origin+'/api/gramsetu/auth',anonymousAuthUrl:'https://example.neonauth.neon.tech/qa/auth',dataApiUrl:'https://example.apirest.neon.tech/qa/rest/v1',enrollment:'managed',paymentEnabled:false,batchBagEnabled:true,publicMediaEnabled:true};
const product=(scope,name,model)=>({id:scope,mode:'test',sale_model:model,product_name:name,public_name:'QA seller',max_quantity:4,unit_price_minor:2500,tax_per_unit_minor:0,pickup_fee_minor:100,district:'उज्जैन',village:'QA',net_quantity:1,quantity_unit:'पैक',location_name:'QA center',category_class:'VILLAGE_NONFOOD'});
const offers=[{...product(S1,'QA woven','INDEPENDENT_SELLER_ONLINE'),net_quantity:250,quantity_unit:'ग्राम',max_quantity:1},{...product(S2,'QA craft','FRANCHISE_RETAIL_OWNED'),unit_price_minor:4300}];
const mime=f=>f.endsWith('.js')||f.endsWith('.mjs')?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.svg')?'image/svg+xml':'text/html; charset=utf-8';
async function run(b,width){const page=await b.newPage({viewport:{width,height:900},serviceWorkers:'block'});let user=U,calls=[],errors=[],showBrokenPhoto=false,brokenPhotoReads=0;page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async r=>{const req=r.request(),u=new URL(req.url());const json=(v,s=200)=>r.fulfill({status:s,contentType:'application/json',headers:{'access-control-allow-origin':origin,'access-control-allow-headers':'*','access-control-allow-methods':'POST, OPTIONS'},body:JSON.stringify(v)});
 if(u.hostname==='example.apirest.neon.tech'){if(req.method()==='OPTIONS')return json({});assert.equal(req.headers().authorization,'Bearer fixture-only');const name=u.pathname.split('/').pop();calls.push(name);
 if(name==='list_city_commercial_pickup_offers')return json(offers);
 if(name==='list_city_commercial_offer_media'){assert.deepEqual(req.postDataJSON(),{p_scope_ids:[S1,S2],p_mode:'test'});const media=[reviewedPhoto(S1,asset)];
  if(showBrokenPhoto)media.push(reviewedPhoto(S2,brokenAsset));
  return json(media);}
 if(name==='list_my_city_commercial_orders')return json([]);
 if(name==='list_my_city_commercial_return_work')return json({mode:'test',operation:'BUYER',actor_id:user,rows:[]});
 throw Error('unexpected RPC '+name);}
 if(u.origin!==origin)return r.abort();
 if(u.pathname==='/api/gramsetu/auth/session')return json({userId:user,accessToken:'fixture-only',expiresAtMs:Date.now()+60000});
 if(u.pathname==='/api/gramsetu/media/'+asset)return r.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9oQAAAAASUVORK5CYII=','base64')});
 if(u.pathname==='/api/gramsetu/media/'+brokenAsset){
  brokenPhotoReads++;
  return r.fulfill({status:200,contentType:'image/png',body:'undecodable PNG bytes'});
 }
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
 const secondOfferDetails=await withoutPhoto.innerText();
 const addFirst=withPhoto.getByRole('button',{name:'थैले में जोड़ें'});
 await addFirst.press('Enter');
 const first=page.locator('[data-commercial-bag-entry="'+S1+'"]');
 await first.waitFor();
 await first.getByText('पैक का माप: 250 ग्राम',{exact:true}).waitFor({timeout:5000});
 assert.equal(await first.getByRole('spinbutton').inputValue(),'1');
 assert.equal(await page.locator('[data-commercial-bag-entry]').count(),1);
 assert.equal(await page.getByRole('heading',{name:'मेरा थैला',level:1}).evaluate(el=>el===document.activeElement),true);
 await page.getByText('थैले में जोड़े गए पैक। ऑर्डर की पुष्टि से पहले स्टॉक आरक्षित नहीं होता।',{exact:true}).waitFor();
 assert.equal(calls.some(x=>/^(submit_|read_my_city_commercial_pickup_quote|list_my_city_commercial_pickup_slots)/.test(x)),false);
 const quantity=first.getByRole('spinbutton');
 const firstLimit='इस सामान का सिर्फ़ 1 पैक चुन सकते हैं।';
 await expect(first.getByText(firstLimit,{exact:true})).toBeVisible();
 await expect(quantity).toHaveAccessibleDescription(firstLimit);
 for(const invalid of ['2','0','0.5']){
  await quantity.fill(invalid);
  await quantity.press('Tab');
  assert.equal(await quantity.inputValue(),'1');
  await page.getByRole('status').filter({hasText:'QA woven। इस सामान का सिर्फ़ 1 पैक चुन सकते हैं। पिछली संख्या रखी गई है।'}).waitFor({timeout:4000});
 }

 showBrokenPhoto=true;
 await page.getByRole('link',{name:'और सामान जोड़ें'}).click();
 await search();
 await withoutPhoto.scrollIntoViewIfNeeded();
 await withoutPhoto.getByText(unavailable,{exact:true}).waitFor();
 assert.equal(brokenPhotoReads,1);
 assert.equal(await withoutPhoto.locator('img').count(),0);
 assert.equal(await withoutPhoto.innerText(),secondOfferDetails);
 await withPhoto.scrollIntoViewIfNeeded();
 await page.waitForFunction(scope=>{
  const img=document.querySelector('[data-offer="'+scope+'"] img');
  return img?.complete && img.naturalWidth>0;
 },S1);
 assert.equal(await photo.getAttribute('src'),'/api/gramsetu/media/'+asset);
 assert.equal(await withPhoto.getByText(unavailable,{exact:true}).count(),0);
 assert.equal(calls.some(x=>x.startsWith('submit_')),false);
 await addFirst.press('Enter');
 await page.getByRole('status').filter({hasText:'यह पैक थैले में नहीं जुड़ा। थैले की मात्रा या अपने खाते की स्थिति जाँचें।'}).waitFor({timeout:5000});
 assert.equal(await addFirst.evaluate(el=>el===document.activeElement),true);
 assert.equal(new URL(page.url()).hash,'#/commercial-city');
 await withoutPhoto.getByRole('button',{name:'थैले में जोड़ें'}).press('Enter');
 await page.waitForFunction(()=>document.querySelectorAll('[data-commercial-bag-entry]').length===2);
 assert.equal(await first.getByRole('spinbutton').inputValue(),'1');
 const recoveredOffer=page.locator('[data-commercial-bag-entry="'+S2+'"]');
 assert.equal(await recoveredOffer.getByRole('spinbutton').inputValue(),'1');
 const secondLimit='इस सामान के 1 से 4 तक पैक चुनें।';
 await expect(recoveredOffer.getByText(secondLimit,{exact:true})).toBeVisible();
 await expect(recoveredOffer.getByRole('spinbutton')).toHaveAccessibleDescription(secondLimit);
 await expect(quantity).toHaveAccessibleDescription(firstLimit);
 assert.match(await recoveredOffer.innerText(),/QA craft/);
 assert.match(await recoveredOffer.innerText(),/₹43(?:\.00)?/);
 assert.equal(await page.getByRole('link',{name:'मेरा थैला (2)',exact:true}).count(),1);assert.equal(await page.locator('a[href="#/workspace/customer/cart"]').filter({hasText:'मेरा थैला (2)'}).count(),2);
 const bagDetails=()=>page.locator('[data-commercial-bag-entry]').evaluateAll(entries=>entries.map(entry=>({
  id:entry.dataset.commercialBagEntry,
  details:entry.textContent,
  quantity:entry.querySelector('input[type=number]').value
 })));
 const bagSnapshot=await bagDetails(), bagUrl=page.url(), callsBeforeToggle=[...calls];
 const checkoutActions=()=>page.locator('#app-main button, #app-main a').evaluateAll(actions=>
  actions.map(action=>[action.textContent,action.getAttribute('href'),action.matches(':disabled')]));
 const bagActions=await checkoutActions();
 const easy=page.getByRole('button',{name:'आसान हिंदी',exact:true});
 for(const enabled of [true,false]){
  await easy.press('Space');
  assert.equal(await easy.getAttribute('aria-pressed'),String(enabled));
  assert.equal(await page.getByRole('region',{name:'आसान हिंदी में मदद'}).count(),Number(enabled));
  assert.equal(page.url(),bagUrl);
  assert.deepEqual(await bagDetails(),bagSnapshot);
  assert.deepEqual(await checkoutActions(),bagActions);
  assert.deepEqual(calls,callsBeforeToggle);
 }
 user=OTHER;await page.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));await page.getByText('थैला खाली है।').waitFor();assert.equal(await page.locator('[data-commercial-bag-entry]').count(),0);
 assert.equal(calls.filter(x=>x.startsWith('submit_')).length,0);assert.deepEqual(errors,[]);await page.close();console.log('PASS exact offer-to-bag pack/quantity, keyboard focus, declined add, exact-SKU media decode fallback, shared Easy Mode bag, no stock mutation and private account switch',width);}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const width of [1440,390])await run(b,width);}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
