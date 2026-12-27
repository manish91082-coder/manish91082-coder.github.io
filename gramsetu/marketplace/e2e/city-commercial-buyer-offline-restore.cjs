const {chromium}=require('playwright');
const {createServer}=require('node:http');
const {readFileSync}=require('node:fs');
const {createHash}=require('node:crypto');
const assert=require('node:assert/strict');
const p=require('node:path').join(__dirname,'../city-commercial-buyer.js');
const server=createServer((req,res)=>{const assets={'/buyer.js':p,'/city-commercial-public-disclosure.js':require('node:path').join(__dirname,'../city-commercial-public-disclosure.js')};if(Object.hasOwn(assets,req.url)){res.setHeader('content-type','text/javascript');res.end(readFileSync(assets[req.url]));}else if(req.url==='/'){res.setHeader('content-type','text/html');res.end('<!doctype html><html lang="hi"><main id="target"></main></html>');}else{res.writeHead(404);res.end();}});
const U='11111111-1111-4111-8111-111111111111', Other='22222222-2222-4222-8222-222222222222',S='33333333-3333-4333-8333-333333333333',SL='44444444-4444-4444-8444-444444444444',O='55555555-5555-4555-8555-555555555555',L='66666666-6666-4666-8666-666666666666',SL2='77777777-7777-4777-8777-777777777777';
const T='QA केवल काल्पनिक शर्तें: वापसी का परीक्षण।',H=createHash('sha256').update(T).digest('hex');
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
try{for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
 const page=await browser.newPage({viewport});await page.goto('http://127.0.0.1:'+server.address().port);
 await page.evaluate(async({U,Other,S,SL,SL2,O,L,T,H})=>{
  const m=await import('/buyer.js'),target=document.querySelector('#target');
  const qs={offer_scope_id:S,pickup_site_name:'केंद्र',pickup_slot_id:SL,quantity:1,revision:1,mode:'test',terms_sha256:H,currency:'INR',unit_price_minor:2500,subtotal_minor:2500,tax_minor:0,pickup_fee_minor:500,total_minor:3000,sale_model:'INDEPENDENT_SELLER_ONLINE',seller_of_record_id:S,stock_owner_id:S,invoice_issuer_id:S,refund_owner_id:S,opens_at:'2026-12-23T17:00:00',closes_at:'2026-12-23T19:00:00'};
  const state=window.qa={user:U,calls:[],wrong:true,rows:[],m,target,holdQuote:false,holdTerms:false};
  const config={enabled:true,mode:'test',getSession:async()=>state.user?{user:{id:state.user}}:null,loadApprovedOfferTerms:async()=>{if(state.holdTerms){state.holdTerms=false;await new Promise(r=>{state.releaseTerms=r;});}return state.wrong?'wrong':T;},callRpc:async(name,args)=>{state.calls.push({name,args});switch(name){
  case 'list_city_commercial_pickup_offers':{const card={id:S,mode:'test',sale_model:'INDEPENDENT_SELLER_ONLINE',product_name:'कपड़ा',public_name:'कारीगर',district:'उज्जैन',village:'गाँव',net_quantity:1,quantity_unit:'piece',unit_price_minor:2500,tax_per_unit_minor:0,pickup_fee_minor:500,max_quantity:2,location_name:'केंद्र'};return [card,{...card,id:L,mode:'live',product_name:'गलत मोड'}];}
  case 'list_my_city_commercial_pickup_slots':return [{slot_id:SL,opens_at:qs.opens_at,closes_at:qs.closes_at},{slot_id:SL2,opens_at:'2026-12-23T19:00:00',closes_at:'2026-12-23T21:00:00'}].filter(x=>!state.staleSlot||x.slot_id!==SL);
  case 'read_my_city_commercial_pickup_quote':if(state.holdQuote){state.holdQuote=false;await new Promise(r=>{state.releaseQuote=r;});}return {...qs,pickup_slot_id:args.p_slot,quantity:args.p_quantity,subtotal_minor:2500*args.p_quantity,total_minor:2500*args.p_quantity+500,opens_at:args.p_slot===SL2?'2026-12-23T19:00:00':qs.opens_at,closes_at:args.p_slot===SL2?'2026-12-23T21:00:00':qs.closes_at};
  case 'submit_my_city_commercial_pickup':state.rows=[{order_id:O,order_number:'QA-order',order_status:'PACKED',payment_status:'CAPTURED',amount_minor:3000,currency:'INR',quantity:1,product_name:'कपड़ा',seller_name:'कारीगर',pickup_site_name:'केंद्र',mode:'test',seller_of_record_id:qs.seller_of_record_id,sale_model:qs.sale_model,opens_at:qs.opens_at,closes_at:qs.closes_at,pickup_site_active:true,proof_reissue_possible:true}];if(state.lostOnce){state.lostOnce=false;throw Error('QA response lost after commit');}return O;
  case 'list_my_city_commercial_orders':return state.user===U?state.rows:[];
  default:throw Error('unexpected '+name);}}};
  state.config=config;m.configureCityCommercialBuyer({...config,enabled:false});m.mountCityCommercialBuyer('/',target);if(target.childNodes.length)throw Error('default off failed');
  m.configureCityCommercialBuyer(config);state.panel=m.mountCityCommercialBuyer('/',target);
 },{U,Other,S,SL,SL2,O,L,T,H});
 await page.getByLabel('अपना पिन कोड').fill('456001');await page.getByRole('button',{name:'सामान खोजें'}).click();
 await page.getByText('कपड़ा',{exact:true}).waitFor();assert.equal(await page.getByText('गलत मोड').count(),0);
 await page.getByRole('button',{name:'थैले में जोड़ें'}).click();await page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}).click();
 await page.getByText('खरीद शर्तों का सत्यापन नहीं हुआ। ऑर्डर बंद है।').waitFor();
 assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);
 await page.evaluate(()=>{qa.wrong=false;qa.holdQuote=true;});const qty=page.getByLabel('पैक की संख्या'),slot=page.getByLabel('केंद्र पर लेने का समय'),quote=page.getByRole('button',{name:'कुल दाम और शर्तें देखें'});
 await quote.click();await page.waitForFunction(()=>typeof qa.releaseQuote==='function');await qty.fill('2');await page.evaluate(()=>qa.releaseQuote());await page.getByText('मात्रा या समय बदला है। कुल दाम और शर्तें फिर देखें।').waitFor({timeout:5000});assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);
 await page.evaluate(()=>{qa.holdTerms=true;});await quote.click();await page.waitForFunction(()=>typeof qa.releaseTerms==='function');await slot.selectOption(SL2);await slot.selectOption(SL);await page.evaluate(()=>qa.releaseTerms());await page.getByText('मात्रा या समय बदला है। कुल दाम और शर्तें फिर देखें।').waitFor({timeout:5000});assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);
 await qty.fill('1');await quote.click();await page.getByText(T).waitFor();assert.equal(await page.getByText('कपड़ा · 1 पैक · 1 piece प्रति पैक',{exact:true}).count(),1);
 // A new failed recheck cannot leave previously verified consent clickable.
 await page.evaluate(()=>qa.wrong=true);await quote.click();await page.getByText('खरीद शर्तों का सत्यापन नहीं हुआ। ऑर्डर बंद है।').waitFor();assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).length),0);
 // Late private terms response after actor invalidation must not restore stale consent.
 await page.evaluate(()=>{qa.wrong=false;qa.holdTerms=true;delete qa.releaseTerms;});await quote.click();await page.waitForFunction(()=>typeof qa.releaseTerms==='function');await page.evaluate(({Other})=>{qa.user=Other;window.dispatchEvent(new Event('gramsetu:staging-session-changed'));qa.releaseTerms();},{Other});await page.getByLabel('अपना पिन कोड').waitFor();assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);assert.equal(await page.getByText(T).count(),0);
 await page.evaluate(({U})=>{qa.user=U;window.dispatchEvent(new Event('gramsetu:staging-session-changed'));},{U});await page.getByLabel('अपना पिन कोड').fill('456001');await page.getByRole('button',{name:'सामान खोजें'}).click();await page.getByRole('button',{name:'थैले में जोड़ें'}).click();
 await page.evaluate(()=>qa.wrong=false);await page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}).click();await page.getByText(T).waitFor();
 // Reviewed quote alone is NOT a submitted request. Navigation cannot
 // turn an unchecked quote into the retry action.
 await page.evaluate(()=>qa.panel.navigate('/workspace/customer/orders'));await page.getByText('अभी कोई ऑर्डर नहीं मिला।').waitFor();assert.equal(await page.getByRole('button',{name:'पिछला वही अनुरोध फिर भेजें'}).count(),0);assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).length),0);
 await page.evaluate(()=>qa.panel.navigate('/workspace/customer/cart'));await page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}).waitFor();assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);await page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}).click();await page.getByText(T).waitFor();assert.equal(await page.getByRole('checkbox').isChecked(),false);
 // Hiding to an unrelated route must also discard unchecked consent, not bag.
 await page.evaluate(()=>{qa.panel.hide();qa.panel.navigate('/workspace/customer/cart');});await page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}).waitFor();assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);await page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}).click();await page.getByText(T).waitFor();assert.equal(await page.getByRole('checkbox').isChecked(),false);
 await page.getByRole('button',{name:'ऑर्डर भेजें'}).click();await page.getByText('पहले अपनी पुष्टि करें।').waitFor();
 assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).length),0);
 // Actual Chromium offline event; mock RPC intentionally still callable, so zero dispatch proves UI guard.
 const beforeOffline=await page.evaluate(()=>qa.calls.length);await page.context().setOffline(true);await page.getByText('नेटवर्क नहीं है।',{exact:false}).waitFor();assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);
 assert.equal(await page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}).count(),0);assert.equal(await page.getByLabel('पैक की संख्या',{exact:true}).count(),0);assert.equal(await page.evaluate(()=>qa.calls.length),beforeOffline);await page.context().setOffline(false);await page.getByText('नेटवर्क लौटा।',{exact:false}).waitFor();assert.equal(await page.evaluate(()=>qa.calls.length),beforeOffline);assert.equal(await page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}).count(),0);assert.equal(await page.getByLabel('पैक की संख्या',{exact:true}).count(),0);await page.getByRole('button',{name:'सुरक्षित थैला फिर खोलें'}).click();await page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}).waitFor();assert.equal(await page.getByLabel('पैक की संख्या',{exact:true}).inputValue(),'1');assert.equal(await page.evaluate(()=>qa.calls.length),beforeOffline);assert.equal(await page.getByLabel('केंद्र पर लेने का समय').inputValue(),SL);assert.equal(await quote.isDisabled(),true);await page.getByText('पहले केंद्र के उपलब्ध समय की नई जाँच करें।',{exact:true}).waitFor();await page.getByRole('button',{name:'केंद्र के समय फिर जाँचें'}).click();await page.getByText('अपनी मात्रा और समय चुनें।',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>qa.calls.length),beforeOffline+1);assert.equal(await page.evaluate(()=>qa.calls.at(-1).name),'list_my_city_commercial_pickup_slots');assert.equal(await slot.inputValue(),SL);await quote.click();await page.getByText(T).waitFor();assert.equal(await page.getByRole('checkbox').isChecked(),false);
 await page.getByRole('checkbox').check();await page.evaluate(()=>qa.lostOnce=true);await page.getByRole('button',{name:'ऑर्डर भेजें'}).click();await page.getByText('ऑर्डर की स्थिति अभी स्पष्ट नहीं है। वही अनुरोध दोबारा न भेजें; पहले उसकी अलग सर्वर पुष्टि जाँचें।').waitFor();assert.equal(await page.getByLabel('पैक की संख्या',{exact:true}).isDisabled(),true);assert.equal(await page.locator('[data-city-commercial-buyer] select').isDisabled(),true);assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).isDisabled(),true);assert.equal(await page.getByRole('checkbox').isDisabled(),true);assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).length),1);await page.evaluate(()=>qa.panel.navigate('/workspace/customer/orders'));await page.getByText('पैक तैयार · QA-order').waitFor();await page.getByText('अलग सर्वर पुष्टि अभी स्वीकृत नहीं है। ऑर्डर दोबारा न भेजें; मदद लें।').waitFor();assert.equal(await page.getByRole('button',{name:'पिछला वही अनुरोध फिर भेजें'}).count(),0);assert.equal(await page.getByRole('button',{name:'सिर्फ अनुरोध की सर्वर पुष्टि जाँचें'}).count(),0);assert.equal(await page.getByRole('button',{name:'केंद्र पर देने का एकबारगी प्रमाण दिखाएँ'}).count(),0);const unknownRequest=await page.evaluate(()=>qa.calls.find(c=>c.name.startsWith('submit_')).args.p_request_id);assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).length),1);
 // Fresh independent fixture scenario after explicit disposal/reset, not retry:
 // normal known-result submit retains original proof-hash/privacy assertions.
 await page.evaluate(()=>{qa.panel.dispose();qa.rows=[];qa.calls=[];qa.panel=qa.m.mountCityCommercialBuyer('/',qa.target);});
 await page.getByLabel('अपना पिन कोड').fill('456001');await page.getByRole('button',{name:'सामान खोजें'}).click();await page.getByRole('button',{name:'थैले में जोड़ें'}).click();await page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}).click();await page.getByText(T).waitFor();await page.getByRole('checkbox').check();await page.getByRole('button',{name:'ऑर्डर भेजें'}).click();await page.getByRole('button',{name:'केंद्र पर देने का एकबारगी प्रमाण दिखाएँ'}).waitFor();const submitted=await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).map(c=>c.args));assert.equal(submitted.length,1);assert.notEqual(submitted[0].p_request_id,unknownRequest);
 await page.getByRole('button',{name:'केंद्र पर देने का एकबारगी प्रमाण दिखाएँ'}).click();const proof=await page.locator('[data-commercial-proof]').textContent();assert.match(proof,/^[a-f0-9]{64}$/);
 assert.equal(await page.evaluate(()=>qa.calls.find(c=>c.name.startsWith('submit_')).args.p_proof_sha256),createHash('sha256').update(proof).digest('hex'));
 assert.equal(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage,qa.calls]).includes(''+qa.target.querySelector('[data-commercial-proof]').textContent)),false);
 await page.evaluate(()=>qa.panel.navigate('/workspace/customer/orders'));await page.getByText('पैक तैयार · QA-order').waitFor();
 const beforeOrdersOutage=await page.evaluate(()=>qa.calls.length);await page.context().setOffline(true);await page.getByText('नेटवर्क नहीं है।',{exact:false}).waitFor();assert.equal(await page.locator('[data-commercial-order],[data-commercial-proof]').count(),0);assert.equal(await page.getByText('पैक तैयार · QA-order').count(),0);assert.equal(await page.getByText('QA-order',{exact:false}).count(),0);await page.context().setOffline(false);await page.getByRole('button',{name:'सुरक्षित थैला फिर खोलें'}).click();await page.getByRole('button',{name:'मेरे ऑर्डर जाँचें'}).waitFor();assert.equal(await page.locator('[data-commercial-order],[data-commercial-proof]').count(),0);assert.equal(await page.evaluate(()=>qa.calls.length),beforeOrdersOutage);await page.getByRole('button',{name:'मेरे ऑर्डर जाँचें'}).click();await page.getByText('पैक तैयार · QA-order').waitFor();assert.equal(await page.locator('[data-commercial-order]').count(),1);assert.equal(await page.locator('[data-commercial-proof]').count(),0);assert.equal(await page.getByRole('button',{name:'केंद्र पर देने का एकबारगी प्रमाण दिखाएँ'}).count(),0);
 await page.evaluate(({Other})=>{qa.user=Other;window.dispatchEvent(new Event('gramsetu:staging-session-changed'));},{Other});await page.getByText('अभी कोई ऑर्डर नहीं मिला।').waitFor();assert.equal(await page.getByRole('button',{name:'पिछला वही अनुरोध फिर भेजें'}).count(),0);await page.evaluate(()=>qa.panel.navigate('/'));await page.getByLabel('अपना पिन कोड').waitFor();
 assert.equal(await page.locator('[data-commercial-proof]').count(),0);assert.equal(await page.getByText('पैक तैयार · QA-order').count(),0);
 await page.getByLabel('अपना पिन कोड').fill('456001');await page.getByRole('button',{name:'सामान खोजें'}).click();await page.getByRole('button',{name:'थैले में जोड़ें'}).click();await page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}).waitFor();await page.context().setOffline(true);await page.getByText('नेटवर्क नहीं है।',{exact:false}).waitFor();await page.evaluate(()=>{qa.user=null;});await page.context().setOffline(false);await page.getByRole('button',{name:'सुरक्षित थैला फिर खोलें'}).click();await page.getByText('खाते की अनुमति नहीं मिली। पुराना थैला हटा दिया गया।').waitFor();assert.equal(await page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}).count(),0);
 // A disappeared saved slot may not silently select a different slot.
 await page.evaluate(({U})=>{qa.user=U;window.dispatchEvent(new Event('gramsetu:staging-session-changed'));},{U});await page.getByLabel('अपना पिन कोड').fill('456001');await page.getByRole('button',{name:'सामान खोजें'}).click();await page.getByRole('button',{name:'थैले में जोड़ें'}).click();await quote.waitFor();await page.waitForFunction(()=>!document.querySelector('[data-city-commercial-buyer] button[aria-busy="true"]'));assert.equal(await slot.inputValue(),SL);
 const beforeStale=await page.evaluate(()=>qa.calls.length);await page.context().setOffline(true);await page.getByText('नेटवर्क नहीं है।',{exact:false}).waitFor();await page.evaluate(()=>qa.staleSlot=true);await page.context().setOffline(false);await page.getByRole('button',{name:'सुरक्षित थैला फिर खोलें'}).click();await quote.waitFor();assert.equal(await quote.isDisabled(),true);assert.equal(await page.evaluate(()=>qa.calls.length),beforeStale);await page.getByRole('button',{name:'केंद्र के समय फिर जाँचें'}).click();await page.getByText('पहले उपलब्ध केंद्र का समय चुनें।',{exact:true}).waitFor();assert.equal(await slot.inputValue(),'');assert.equal(await quote.isDisabled(),true);assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);assert.equal(await page.evaluate(()=>qa.calls.length),beforeStale+1);await slot.selectOption(SL2);await quote.click();await page.getByText(T,{exact:true}).waitFor();assert.equal(await page.getByRole('checkbox').isChecked(),false);assert.equal(await page.evaluate(()=>qa.calls.length),beforeStale+2);assert.equal(await page.evaluate(()=>qa.calls.at(-1).args.p_slot),SL2);
 // A declined, unpaid order is historical. Only the accepted order remains payable.
 await page.evaluate(({O,L})=>{
  const prior=qa.rows[0];
  qa.rows=[
   {...prior,order_id:O,order_number:'QA-accepted',order_status:'SELLER_ACCEPTED',payment_status:'NOT_STARTED'},
   {...prior,order_id:L,order_number:'QA-declined',amount_minor:2500,order_status:'SELLER_REJECTED',payment_status:'NOT_STARTED',pickup_site_active:true}
  ];
  qa.calls=[];
  qa.panel.dispose();
  qa.starts=0;qa.opens=0;
  const delay=async phase=>{
   if(qa.phase!==phase)return;
   qa.phase=null;
   await new Promise(resolve=>{qa.resume=resolve;});
  };
  qa.m.configureCityCommercialBuyer({...qa.config,
   getSession:async()=>{await delay('session');return qa.config.getSession();},
   callRpc:async(name,args)=>{await delay('orders');return qa.config.callRpc(name,args);},
   readPaymentStatus:async()=>({orderId:O,status:'PENDING',amountMinor:3000,currency:'INR'}),
   startPayment:async()=>{qa.starts++;await delay('started');return {orderId:O,checkout:{
    keyId:'rzp_test_LOCAL',providerOrderId:'order_LOCALTEST',amountMinor:3000,currency:'INR',mode:'test'}};},
   openPaymentCheckout:async()=>{qa.opens++;return null;},
   confirmPaymentCheckout:()=>{throw Error('unexpected confirm');}});
  qa.panel=qa.m.mountCityCommercialBuyer('/workspace/customer/orders',qa.target);
 },{O,L});
 const declined=page.locator('[data-commercial-order="'+L+'"]');
 const accepted=page.locator('[data-commercial-order="'+O+'"]');
 await declined.getByText(/मूल राशि.*25/).waitFor({timeout:3000});
 const declineGuidance=declined.locator('[data-commercial-pickup-next]');
 await declined.getByText('इस ऑर्डर के लिए कोई भुगतान देय नहीं है।').waitFor();
 await declined.getByText(/^बुकिंग में दर्ज केंद्र:/).waitFor();
 await declineGuidance.getByText('विक्रेता ने यह ऑर्डर स्वीकार नहीं किया। इस ऑर्डर के लिए केंद्र न जाएँ।',{exact:true}).waitFor();
 assert.equal(await declined.locator('time,[data-commercial-proof],[data-commercial-cancel]').count(),0);
 assert.equal(await accepted.locator('[data-commercial-pickup-next]').count(),0);
 const start='सुरक्षित भुगतान खोलें';
 assert.equal(await declined.getByRole('button',{name:start}).count(),0);
 await accepted.getByRole('button',{name:start}).waitFor();
 const refreshOrders=page.getByRole('button',{name:'स्थिति फिर जाँचें'});
 const oldGuidance=await declineGuidance.elementHandle();
 await refreshOrders.press('Enter');
 await oldGuidance.waitForElementState('hidden');
 await declineGuidance.getByText(/केंद्र न जाएँ/).waitFor();
 assert.deepEqual(await page.evaluate(()=>qa.calls.map(call=>call.name)),['list_my_city_commercial_orders','list_my_city_commercial_orders']);
 console.log('PASS declined unpaid order remains visibly non-payable next to an eligible accepted order',viewport.width);
  const hideAndReturn=event=>page.evaluate(event=>{
   if(event==='pagehide'){
    window.dispatchEvent(new Event('pagehide'));window.dispatchEvent(new Event('pageshow'));
   }else{
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));
   }
  },event);
 const pay=accepted.getByRole('button',{name:start});
 const delayedClick=async(phase,event)=>{
  await page.evaluate(phase=>{qa.phase=phase;qa.resume=null;},phase);
  await pay.press('Enter');
  await page.waitForFunction(()=>!!qa.resume,null,{timeout:3000});
  await hideAndReturn(event);
  await page.evaluate(()=>qa.resume());
  await page.waitForFunction(()=>!document.querySelector('[data-city-commercial-buyer] [aria-disabled=true]'),null,{timeout:3000});
 };
 for(const phase of ['orders','session'])for(const event of ['pagehide','visibilitychange']){
  await delayedClick(phase,event);
  assert.deepEqual(await page.evaluate(()=>[qa.starts,qa.opens]),[0,0],phase+' '+event);
  assert.equal(await pay.count(),1);
 }
 const beforeStart=await page.evaluate(()=>qa.calls.length);
 await delayedClick('started','pagehide');
 assert.deepEqual(await page.evaluate(()=>[qa.starts,qa.opens,qa.calls.length]),[1,0,beforeStart+1]);
 assert.equal(await pay.count(),0);
 await accepted.getByRole('button',{name:'सिर्फ भुगतान की सर्वर स्थिति जाँचें'}).press('Enter');
 await accepted.getByText(/सर्वर पुष्टि: पुष्टि बाकी/).waitFor({timeout:3000});
 assert.deepEqual(await page.evaluate(()=>[qa.starts,qa.opens]),[1,0]);
 console.log('PASS hidden delayed order/session cancels start, hidden after dispatch readback only',viewport.width);
 // The fresh buyer mount obtains a batch from its existing order list.
 const receiptLabel='मूल खरीदारी विवरण देखें';
 assert.equal(await page.getByRole('button',{name:receiptLabel}).count(),0);
 await page.reload();
 await page.evaluate(async ({U,O,L,Other})=>{
  const app=await import('/buyer.js');
  const fixture={batch_id:Other,order_count:2,total_minor:5500,total_pickup_fee_minor:500,currency:'INR',
   mode:'test',payment_model:'SEPARATE_CANONICAL_ORDER_PAYMENTS',
   orders:[
    {order_id:O,total_minor:3000,pickup_fee_minor:500,separate_payment_obligation:true},
    {order_id:L,total_minor:2500,pickup_fee_minor:0,separate_payment_obligation:true}
   ]};
  const qa=window.qa={actor:U,calls:[],response:fixture,hold:false};
  const order={order_id:O,order_number:'fresh receipt',order_status:'SELLER_ACCEPTED',payment_status:'NOT_STARTED',
   amount_minor:3000,currency:'INR',quantity:1,product_name:'कपड़ा',seller_name:'कारीगर',pickup_site_name:'केंद्र',mode:'test'};
  app.configureCityCommercialBuyer({enabled:true,mode:'test',getSession:async()=>({user:{id:qa.actor}}),
   callRpc:async name=>{if(name!=='list_my_city_commercial_orders')throw Error('unexpected write');return qa.actor===U?[order]:[];},
   readTestBatchReceipt:async orderId=>{
    qa.calls.push(orderId);
    if(qa.hold)await new Promise(resolve=>{qa.release=resolve;});
    if(qa.fail)throw Error('fixture unavailable');
    return qa.response;
   }});
  qa.panel=app.mountCityCommercialBuyer('/workspace/customer/orders',document.querySelector('#target'));
 },{U,O,L,Other});
 const receiptAction=page.getByRole('button',{name:receiptLabel});
 const totals=page.getByText(/दर्ज करते समय कुल.*55/);
 await receiptAction.waitFor({timeout:3000});
 assert.deepEqual(await page.evaluate(()=>qa.calls),[]);
 await page.evaluate(()=>{qa.hold=true;});
 await receiptAction.press('Enter');
 await page.waitForFunction(()=>Boolean(qa.release));
 assert.equal(await receiptAction.evaluate(el=>el===document.activeElement),true);
 await receiptAction.press('Enter');
 await page.evaluate(()=>{qa.hold=false;qa.release();});
 await totals.waitFor();
 assert.deepEqual(await page.evaluate(()=>qa.calls),[O]);
 assert.equal(await page.getByText(/मूल केंद्र शुल्क.*5/).count(),1);
 assert.equal(await page.getByRole('button',{name:'सुरक्षित भुगतान खोलें'}).count(),0);
 await page.evaluate(()=>{qa.validResponse=qa.response;qa.response={...qa.response,total_minor:9999};});
 await receiptAction.press('Enter');
 const unavailable=page.getByText('मूल खरीदारी का विवरण सत्यापित नहीं हुआ। फिर जाँचें।');
 await unavailable.waitFor();
 assert.equal(await totals.count(),0);
 await page.evaluate(()=>{qa.response={...qa.validResponse,orders:qa.validResponse.orders.map((x,i)=>i===0?{...x,order_id:qa.validResponse.batch_id}:x)};});
 await receiptAction.press('Enter');
 await unavailable.waitFor();
 // UUID regex coercion must not let an array count the same order twice.
 for(const kind of ['duplicate-array','batch-array','other-array','duplicate-string']){
  await page.evaluate(kind=>{
   const copy=structuredClone(qa.validResponse);
   if(kind==='batch-array')copy.batch_id=[copy.batch_id];
   else if(kind==='other-array')copy.orders[1].order_id=[copy.orders[1].order_id];
   else{
    copy.orders[1]={...copy.orders[0]};
    if(kind==='duplicate-array')copy.orders[1].order_id=[copy.orders[0].order_id];
    copy.total_minor=6000;
    copy.total_pickup_fee_minor=1000;
   }
   qa.response=copy;
  },kind);
  const reads=await page.evaluate(()=>qa.calls.length);
  await receiptAction.press('Enter');
  await page.waitForFunction(n=>qa.calls.length===n+1&&!document.querySelector('[data-test-batch-receipt] [aria-disabled=true]'),reads);
  assert.equal(await page.getByText(/दर्ज करते समय कुल/).count(),0,kind);
  assert.equal(await unavailable.count(),1,kind);
 }
 console.log('PASS malformed batch and duplicate receipt identifiers denied',viewport.width);
 await page.evaluate(()=>{qa.response=qa.validResponse;});
 await receiptAction.press('Enter');
 await totals.waitFor();
 await page.getByRole('button',{name:'स्थिति फिर जाँचें'}).press('Enter');
 await receiptAction.waitFor();
 assert.equal(await totals.count(),0);
 await page.evaluate(()=>{qa.hold=true;qa.release=null;});
 await receiptAction.press('Enter');
 await page.waitForFunction(()=>Boolean(qa.release));
 await page.evaluate(actor=>{qa.actor=actor;window.dispatchEvent(new Event('gramsetu:staging-session-changed'));qa.release();},Other);
 await page.getByText('अभी कोई ऑर्डर नहीं मिला।').waitFor();
 assert.equal(await totals.count(),0);
 assert.equal(await receiptAction.count(),0);
 assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
 console.log('PASS opt-in buyer batch receipt refresh, amount checks, keyboard read deduplication and session switch',viewport.width);
 await page.evaluate(()=>qa.panel.dispose());assert.equal(await page.locator('[data-city-commercial-buyer]').count(),0);
 await page.close(); console.log('PASS commercial buyer mock browser',viewport.width);
}}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exit(1)});
