/* Actual Chromium deterministic delayed native-like slot response. No host,
 * provider, auth secret or real record. Uses unchanged exact buyer module or
 * explicitly specified isolated proposed module for before/after. */
const {chromium}=require(process.env.GS_PLAYWRIGHT_MODULE||'playwright');
const {createServer}=require('node:http'),{readFileSync}=require('node:fs'),{createHash}=require('node:crypto'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(process.env.GS_QUOTE_EXACT_MARKET||path.join(__dirname,'..'));
const buyer=path.resolve(process.env.GS_QUOTE_BUYER_OVERLAY||path.join(root,'city-commercial-buyer.js'));
const U='11111111-1111-4111-8111-111111111111',Other='22222222-2222-4222-8222-222222222222',S='33333333-3333-4333-8333-333333333333',SL='44444444-4444-4444-8444-444444444444';
const T='QA only synthetic purchase returns terms',H=createHash('sha256').update(T).digest('hex');
const server=createServer((req,res)=>{const assets={'/buyer.js':buyer,'/city-commercial-public-disclosure.js':path.join(root,'city-commercial-public-disclosure.js')};if(Object.hasOwn(assets,req.url)){res.setHeader('content-type','text/javascript');res.end(readFileSync(assets[req.url]));}else if(req.url==='/'){res.setHeader('content-type','text/html');res.end('<!doctype html><html lang="hi"><main id="target"></main></html>');}else{res.writeHead(404);res.end();}});
const stats=page=>page.evaluate(()=>({slots:qa.slots,quotes:qa.quotes,submits:qa.submits}));
async function run(browser,width,mode){
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.evaluate(async({U,Other,S,SL,T,H,mode})=>{
  const m=await import('/buyer.js'),state=window.qa={user:U,slots:0,quotes:0,submits:0,release:null,mode};
  const q={offer_scope_id:S,pickup_site_name:'केंद्र',pickup_slot_id:SL,quantity:1,revision:1,mode:'test',terms_sha256:H,currency:'INR',unit_price_minor:2500,subtotal_minor:2500,tax_minor:0,pickup_fee_minor:500,total_minor:3000,sale_model:'INDEPENDENT_SELLER_ONLINE',seller_of_record_id:S,stock_owner_id:S,invoice_issuer_id:S,refund_owner_id:S,opens_at:'2026-12-23T17:00:00',closes_at:'2026-12-23T19:00:00'};
  const card={id:S,mode:'test',sale_model:'INDEPENDENT_SELLER_ONLINE',product_name:'कपड़ा',public_name:'कारीगर',district:'उज्जैन',village:'गाँव',net_quantity:1,quantity_unit:'piece',unit_price_minor:2500,tax_per_unit_minor:0,pickup_fee_minor:500,max_quantity:2,location_name:'केंद्र'};
  const config={enabled:true,mode:'test',getSession:async()=>state.user?{user:{id:state.user}}:null,loadApprovedOfferTerms:async()=>T,callRpc:async(name,args)=>{
   if(name==='list_city_commercial_pickup_offers')return[card];
   if(name==='list_my_city_commercial_pickup_slots'){state.slots++;if(state.slots===1){await new Promise(r=>state.release=r);if(state.mode==='failure')throw Error('synthetic unavailable');if(state.mode==='empty')return[];}return[{slot_id:SL,opens_at:q.opens_at,closes_at:q.closes_at}];}
   if(name==='read_my_city_commercial_pickup_quote'){state.quotes++;if(args.p_slot!==SL||args.p_scope!==S||args.p_quantity!==1)throw Error('unsafe quote');return q;}
   if(name==='submit_my_city_commercial_pickup'){state.submits++;throw Error('not authorized in fixture');}
   throw Error('unexpected route '+name);
  }};
  m.configureCityCommercialBuyer(config);state.panel=m.mountCityCommercialBuyer('/',document.querySelector('#target'));
 },{U,Other,S,SL,T,H,mode});
 await page.getByLabel('अपना पिन कोड').fill('456001');await page.getByRole('button',{name:'सामान खोजें'}).click();await page.getByText('कपड़ा',{exact:true}).waitFor();
 await page.getByRole('button',{name:'थैले में जोड़ें'}).click();await page.waitForFunction(()=>typeof qa.release==='function');
 const quote=page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}),slot=page.getByLabel('केंद्र पर लेने का समय');
 await quote.waitFor();assert.equal(await quote.isDisabled(),true,'quote action must be disabled during delayed slot load');
 assert.equal(await slot.isDisabled(),true,'slot picker must be disabled before current choices arrive');
 assert.equal(await quote.getAttribute('aria-busy'),'true');await page.getByText('केंद्र का समय या दाम जाँच रहे हैं। पूरी जाँच के बाद ही आगे बढ़ें।',{exact:true}).waitFor();
 const box=await quote.boundingBox();assert(box);await page.mouse.click(box.x+box.width/2,box.y+box.height/2);await slot.focus();await page.keyboard.press('Tab');assert.equal(await quote.evaluate(n=>document.activeElement===n),false);
 assert.deepEqual(await stats(page),{slots:1,quotes:0,submits:0});
 if(mode==='switch'){await page.evaluate(Other=>{qa.user=Other;window.dispatchEvent(new Event('gramsetu:staging-session-changed'));},Other);await page.evaluate(()=>qa.release());await page.getByLabel('अपना पिन कोड').waitFor();assert.equal(await quote.count(),0);assert.deepEqual(await stats(page),{slots:1,quotes:0,submits:0});}
 else{
  await page.evaluate(()=>qa.release());
  await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(x=>x.textContent==='कुल दाम और शर्तें देखें'&&x.getAttribute('aria-busy')==='false'));
  if(mode!=='success'){assert.equal(await slot.isDisabled(),true);assert.equal(await quote.isDisabled(),true);await page.getByText('पहले केंद्र के उपलब्ध समय की नई जाँच करें।',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'केंद्र के समय फिर जाँचें'}).isEnabled(),true);await page.getByRole('button',{name:'केंद्र के समय फिर जाँचें'}).click();}
  await quote.click();assert.equal(await slot.isEnabled(),true);await page.getByText(T,{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),1);assert.deepEqual(await stats(page),{slots:mode==='success'?1:2,quotes:1,submits:0});
 }
 assert.deepEqual(errors,[]);console.log('PASS actual Chromium delayed slot lifecycle',width,mode,await stats(page));
 }finally{await page.evaluate(()=>qa.release?.()).catch(()=>{});await ctx.close()}
}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of[1440,390])for(const mode of['success','empty','failure','switch'])await run(b,w,mode)}finally{await b.close();await new Promise(r=>server.close(r))}})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
