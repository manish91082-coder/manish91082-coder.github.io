const {chromium}=require('playwright');
const {createServer}=require('node:http');
const {readFileSync}=require('node:fs');
const {createHash}=require('node:crypto');
const assert=require('node:assert/strict');
const p=require('node:path').join(__dirname,'../city-commercial-buyer.js');
const server=createServer((req,res)=>{const assets={'/buyer.js':p,'/city-commercial-public-disclosure.js':require('node:path').join(__dirname,'../city-commercial-public-disclosure.js')};if(Object.hasOwn(assets,req.url)){res.setHeader('content-type','text/javascript');res.end(readFileSync(assets[req.url]));}else if(req.url==='/'){res.setHeader('content-type','text/html');res.end('<!doctype html><html lang="hi"><main id="target"></main></html>');}else{res.writeHead(404);res.end();}});
const U='11111111-1111-4111-8111-111111111111', Other='22222222-2222-4222-8222-222222222222',S='33333333-3333-4333-8333-333333333333',SL='44444444-4444-4444-8444-444444444444',O='55555555-5555-4555-8555-555555555555',L='66666666-6666-4666-8666-666666666666';
const T='QA केवल काल्पनिक शर्तें: वापसी का परीक्षण।',H=createHash('sha256').update(T).digest('hex');
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
try{for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
 const page=await browser.newPage({viewport});await page.goto('http://127.0.0.1:'+server.address().port);
 await page.evaluate(async({U,Other,S,SL,O,L,T,H})=>{
  const m=await import('/buyer.js'),target=document.querySelector('#target');
  const qs={offer_scope_id:S,pickup_slot_id:SL,quantity:1,revision:1,mode:'test',terms_sha256:H,currency:'INR',unit_price_minor:2500,subtotal_minor:2500,tax_minor:0,pickup_fee_minor:500,total_minor:3000,sale_model:'INDEPENDENT_SELLER_ONLINE',seller_of_record_id:S,stock_owner_id:S,invoice_issuer_id:S,refund_owner_id:S,opens_at:'2026-12-23T17:00:00',closes_at:'2026-12-23T19:00:00'};
  const state=window.qa={user:U,calls:[],wrong:true,rows:[],m,target};
  const config={enabled:true,mode:'test',getSession:async()=>state.user?{user:{id:state.user}}:null,loadApprovedOfferTerms:async()=>state.wrong?'wrong':T,callRpc:async(name,args)=>{state.calls.push({name,args});switch(name){
  case 'list_city_commercial_pickup_offers':{const card={id:S,mode:'test',sale_model:'INDEPENDENT_SELLER_ONLINE',product_name:'कपड़ा',public_name:'कारीगर',district:'उज्जैन',village:'गाँव',net_quantity:1,quantity_unit:'piece',unit_price_minor:2500,tax_per_unit_minor:0,pickup_fee_minor:500,max_quantity:1,location_name:'केंद्र'};return [card,{...card,id:L,mode:'live',product_name:'गलत मोड'}];}
  case 'list_my_city_commercial_pickup_slots':return [{slot_id:SL,opens_at:qs.opens_at,closes_at:qs.closes_at}];
  case 'read_my_city_commercial_pickup_quote':return qs;
  case 'submit_my_city_commercial_pickup':state.rows=[{order_id:O,order_number:'QA-order',order_status:'PACKED',payment_status:'CAPTURED',amount_minor:3000,currency:'INR',quantity:1,product_name:'कपड़ा',seller_name:'कारीगर',pickup_site_name:'केंद्र',mode:'test',proof_reissue_possible:true}];return O;
  case 'list_my_city_commercial_orders':return state.user===U?state.rows:[];
  default:throw Error('unexpected '+name);}}};
  state.config=config;m.configureCityCommercialBuyer({...config,enabled:false});m.mountCityCommercialBuyer('/',target);if(target.childNodes.length)throw Error('default off failed');
  m.configureCityCommercialBuyer(config);state.panel=m.mountCityCommercialBuyer('/',target);
 },{U,Other,S,SL,O,L,T,H});
 await page.getByLabel('अपना पिन कोड').fill('456001');await page.getByRole('button',{name:'सामान खोजें'}).click();
 await page.getByText('कपड़ा',{exact:true}).waitFor();assert.equal(await page.getByText('गलत मोड').count(),0);
 await page.getByRole('button',{name:'थैले में जोड़ें'}).click();await page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}).click();
 await page.getByText('खरीद शर्तों का सत्यापन नहीं हुआ। ऑर्डर बंद है।').waitFor();
 assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);
 await page.evaluate(()=>qa.wrong=false);await page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}).click();await page.getByText(T).waitFor();
 await page.getByRole('button',{name:'ऑर्डर भेजें'}).click();await page.getByText('पहले अपनी पुष्टि करें।').waitFor();
 assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).length),0);
 await page.getByRole('checkbox').check();await page.getByRole('button',{name:'ऑर्डर भेजें'}).click();
 await page.getByText('पैक तैयार · QA-order').waitFor();
 await page.getByRole('button',{name:'केंद्र पर देने का एकबारगी प्रमाण दिखाएँ'}).click();const proof=await page.locator('[data-commercial-proof]').textContent();assert.match(proof,/^[a-f0-9]{64}$/);
 assert.equal(await page.evaluate(()=>qa.calls.find(c=>c.name.startsWith('submit_')).args.p_proof_sha256),createHash('sha256').update(proof).digest('hex'));
 assert.equal(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage,qa.calls]).includes(''+qa.target.querySelector('[data-commercial-proof]').textContent)),false);
 await page.evaluate(({Other})=>{qa.user=Other;window.dispatchEvent(new Event('gramsetu:staging-session-changed'));},{Other});await page.getByLabel('अपना पिन कोड').waitFor();
 assert.equal(await page.locator('[data-commercial-proof]').count(),0);assert.equal(await page.getByText('पैक तैयार · QA-order').count(),0);
 await page.evaluate(()=>qa.panel.dispose());assert.equal(await page.locator('[data-city-commercial-buyer]').count(),0);
 await page.close(); console.log('PASS commercial buyer mock browser',viewport.width);
}}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exit(1)});
