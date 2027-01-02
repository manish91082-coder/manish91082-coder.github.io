const {chromium}=require('playwright');
const {createServer}=require('node:http');
const {readFileSync}=require('node:fs');
const {createHash}=require('node:crypto');
const assert=require('node:assert/strict');
const p=require('node:path').join(__dirname,'../city-commercial-buyer.js');
const server=createServer((req,res)=>{const assets={'/buyer.js':p,'/city-commercial-public-disclosure.js':require('node:path').join(__dirname,'../city-commercial-public-disclosure.js'),'/local-hindi-speech.js':require('node:path').join(__dirname,'../local-hindi-speech.js')};if(Object.hasOwn(assets,req.url)){res.setHeader('content-type','text/javascript');res.end(readFileSync(assets[req.url]));}else if(req.url==='/'){res.setHeader('content-type','text/html');res.end('<!doctype html><html lang="hi"><main id="target"></main></html>');}else{res.writeHead(404);res.end();}});
const U='11111111-1111-4111-8111-111111111111', Other='22222222-2222-4222-8222-222222222222',S='33333333-3333-4333-8333-333333333333',SL='44444444-4444-4444-8444-444444444444',O='55555555-5555-4555-8555-555555555555',L='66666666-6666-4666-8666-666666666666',SL2='77777777-7777-4777-8777-777777777777';
const T='QA केवल काल्पनिक शर्तें: वापसी का परीक्षण।',H=createHash('sha256').update(T).digest('hex');
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
try{for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
 const page=await browser.newPage({viewport});
 await page.addInitScript(()=>{
  const remote={lang:'hi-IN',localService:false};
  const local={lang:'hi-IN',localService:true};
  const english={lang:'en-IN',localService:true};
  window.qaSpeech={voices:[remote,english],read:[],cancelled:0};
  window.SpeechSynthesisUtterance=class {constructor(text){this.text=text;}};
  Object.defineProperty(window,'speechSynthesis',{value:{
   getVoices:()=>window.qaSpeech.voices,
   cancel:()=>window.qaSpeech.cancelled++,
   speak:utterance=>{window.qaSpeech.read.push(utterance);},
  }});
  window.enableQaHindi=()=>{window.qaSpeech.voices=[remote,english,local];};
 });
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.evaluate(async({U,Other,S,SL,SL2,O,L,T,H})=>{
  const m=await import('/buyer.js'),target=document.querySelector('#target');
  const qs={offer_scope_id:S,sku_code:'QA-CITY-CLOTH',pickup_slot_id:SL,quantity:1,revision:1,mode:'test',terms_sha256:H,currency:'INR',unit_price_minor:2500,subtotal_minor:2500,tax_minor:0,pickup_fee_minor:500,total_minor:3000,sale_model:'INDEPENDENT_SELLER_ONLINE',seller_of_record_id:S,stock_owner_id:S,invoice_issuer_id:S,refund_owner_id:S,opens_at:'2026-12-23T17:00:00',closes_at:'2026-12-23T19:00:00'};
  const state=window.qa={user:U,calls:[],wrong:true,rows:[],m,target,holdQuote:false,holdTerms:false,price:2500,taxPerPack:0,quoteCenter:'सर्वर से जाँचा केंद्र'};
  const config={enabled:true,mode:'test',getSession:async()=>{
  if(state.holdSession){state.holdSession=false;await new Promise(resolve=>{state.releaseSession=resolve;});}
  return state.user?{user:{id:state.user}}:null;
 },loadApprovedOfferTerms:async()=>{state.termsReads=(state.termsReads??0)+1;if(state.holdTerms){state.holdTerms=false;await new Promise(r=>{state.releaseTerms=r;});}return state.wrong?'wrong':T;},callRpc:async(name,args)=>{state.calls.push({name,args});switch(name){
  case 'list_city_commercial_pickup_offers':{const card={id:S,sku_code:'QA-CITY-CLOTH',mode:'test',sale_model:'INDEPENDENT_SELLER_ONLINE',product_name:state.foodScenario?'काल्पनिक खाद्य पैक':'कपड़ा',public_name:'कारीगर',district:'उज्जैन',village:'गाँव',net_quantity:state.measuredPack?250:1,quantity_unit:state.measuredPack?'ग्राम':'piece',unit_price_minor:2500,tax_per_unit_minor:0,pickup_fee_minor:500,max_quantity:2,location_name:'केंद्र'};return [card,{...card,id:L,mode:'live',product_name:'गलत मोड'},...(state.comparisonOffers??[]).map(offer=>({...card,...offer}))];}
  case 'list_city_commercial_offer_media':return state.media??[];
  case 'list_my_city_commercial_pickup_slots':
   if(state.holdSlots){state.holdSlots=false;await new Promise(resolve=>{state.releaseSlots=resolve;});}
   if(state.failSlots)throw Error('Synthetic pickup time read unavailable');
   if(state.conflictingSlotIds)return [
    {slot_id:SL,opens_at:qs.opens_at+'Z',closes_at:qs.closes_at+'Z'},
    {slot_id:[SL],opens_at:'2026-12-23T19:00:00Z',closes_at:'2026-12-23T21:00:00Z'}
   ];
   if(state.invalidSlots)return [{slot_id:SL,opens_at:'invalid',closes_at:qs.closes_at}];
   return state.noSlots?[]:[{slot_id:SL,opens_at:state.slotOpensOverride??qs.opens_at+'Z',closes_at:qs.closes_at+'Z'},{slot_id:SL2,opens_at:'2026-12-23T19:00:00',closes_at:'2026-12-23T21:00:00'}];
  case 'read_my_city_commercial_pickup_quote':if(state.quoteUnavailable)throw Error('commercial_pickup_offer_unavailable');if(state.holdQuote){state.holdQuote=false;await new Promise(r=>{state.releaseQuote=r;});}return {...qs,terms_sha256:state.badRef?[H]:H,...(state.foodScenario&&state.foodWarning?{food_label_present_hi:'दूध',food_label_may_contact_hi:'मूंगफली'}:{}),pickup_slot_id:args.p_slot,quantity:args.p_quantity,unit_price_minor:state.price,subtotal_minor:state.price*args.p_quantity,tax_minor:state.taxPerPack*args.p_quantity,total_minor:(state.price+state.taxPerPack)*args.p_quantity+500,pickup_site_name:state.quoteCenter,pickup_location_id:state.quoteCenterId??L,opens_at:state.quoteOpens??(args.p_slot===SL2?'2026-12-23T19:00:00':qs.opens_at),closes_at:args.p_slot===SL2?'2026-12-23T21:00:00':qs.closes_at};
  case 'submit_my_city_commercial_pickup':state.rows=[{order_id:O,order_number:'QA-order',order_status:'PACKED',payment_status:'CAPTURED',amount_minor:3000,currency:'INR',quantity:1,product_name:'कपड़ा',seller_name:'कारीगर',pickup_site_name:'केंद्र',mode:'test',seller_of_record_id:qs.seller_of_record_id,sale_model:qs.sale_model,opens_at:qs.opens_at,closes_at:qs.closes_at,pickup_site_active:true,proof_reissue_possible:true}];if(state.lostOnce){state.lostOnce=false;throw Error('QA response lost after commit');}return O;
  case 'list_my_city_commercial_orders':{
   if(state.user!==U)return [];
   if(state.holdOrders)await new Promise(resolve=>{state.releaseOrders=resolve;});
   if(state.failOrders)throw Error('Synthetic order list unavailable');
   if(state.staleSlotProjection){const stale=state.staleSlotProjection;state.staleSlotProjection=null;return [stale];}
   if(state.failSlotProjection){state.failSlotProjection=false;throw Error('Synthetic fresh order projection unavailable');}
   return structuredClone(state.rows);
  }
  default:throw Error('unexpected '+name);}}};
  state.config=config;m.configureCityCommercialBuyer({...config,enabled:false});m.mountCityCommercialBuyer('/',target);if(target.childNodes.length)throw Error('default off failed');
  m.configureCityCommercialBuyer(config);state.panel=m.mountCityCommercialBuyer('/',target);
 },{U,Other,S,SL,SL2,O,L,T,H});
 await page.evaluate(()=>qa.panel.navigate('/workspace/customer/orders'));
 await page.getByText('अभी कोई ऑर्डर नहीं मिला।',{exact:true}).waitFor();
 assert.equal(await page.locator('[data-city-commercial-buyer] h2').innerText(),'मेरे परीक्षण ऑर्डर');
 assert.deepEqual(await page.evaluate(()=>qa.calls.map(c=>c.name)),['list_my_city_commercial_orders']);
 await page.evaluate(()=>{qa.panel.navigate('/');});
 const search=async()=>{await page.getByLabel('अपना पिन कोड').fill('456001');await page.getByRole('button',{name:'सामान खोजें'}).click();};
 const offer=page.locator('[data-offer]').filter({has:page.getByRole('heading',{name:'कपड़ा',exact:true})});
 // Reject a malformed terms reference before loading terms, then allow a fresh quote.
 await page.evaluate(()=>{qa.wrong=false;qa.badRef=true;});
 await search();
 await offer.getByRole('button',{name:'थैले में जोड़ें'}).click();
 await page.getByLabel('केंद्र पर लेने का समय').selectOption(SL2);
 {
  const quote=page.getByRole('button',{name:'कुल दाम और शर्तें देखें'});
  await quote.click();
  await page.getByText(/काम की स्थिति अभी स्पष्ट नहीं है/).waitFor();
  assert.equal(await page.evaluate(()=>qa.termsReads??0),0);
  assert.equal(await page.getByRole('checkbox').count(),0);
  assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);
  await page.evaluate(()=>{qa.badRef=false;});
  await quote.click();
  await page.getByRole('checkbox').waitFor();
  assert.equal(await page.getByRole('checkbox').isChecked(),false);
  assert.equal(await page.evaluate(()=>qa.termsReads),1);
  assert.equal(await page.evaluate(()=>qa.calls.filter(c=>!c.name.startsWith('list_')&&!c.name.startsWith('read_')).length),0);
 }
 await page.evaluate(()=>{qa.panel.dispose();qa.calls=[];qa.wrong=true;qa.panel=qa.m.mountCityCommercialBuyer('/',qa.target);});
 console.log('PASS malformed quote terms rejected before loading and valid quote recovers',viewport.width);
 // A food offer can lose its approved warning between quote reads.
 await page.evaluate(()=>{qa.wrong=false;qa.foodScenario=true;qa.foodWarning=true;});
 await search();
 const food=page.locator('[data-offer]').filter({has:page.getByRole('heading',{name:'काल्पनिक खाद्य पैक',exact:true})});
 await food.getByRole('button',{name:'थैले में जोड़ें'}).click();
 {
  const slot=page.getByLabel('केंद्र पर लेने का समय');
  const quote=page.getByRole('button',{name:'कुल दाम और शर्तें देखें'});
  const consent=page.getByRole('checkbox');
  const submit=page.getByRole('button',{name:'ऑर्डर भेजें'});
  const warning=page.getByText('संपर्क में आ सकता है: मूंगफली',{exact:false});
  await slot.selectOption(SL2);await quote.click();await warning.waitFor();
  await consent.check();
  await page.evaluate(()=>{qa.foodWarning=false;qa.panel.navigate('/workspace/customer/cart');});
  await slot.selectOption(SL2);await quote.click();
  await page.getByText('पैक की जाँची एलर्जी जानकारी नहीं मिली। फिर जाँचें।',{exact:true}).waitFor();
  assert.equal(await consent.count(),0);
  assert.equal(await submit.count(),0);
  await page.evaluate(()=>{qa.foodWarning=true;});await quote.click();await warning.waitFor();
  assert.equal(await consent.isChecked(),false);
  assert.equal(await page.evaluate(()=>qa.calls.filter(c=>!c.name.startsWith('list_')&&!c.name.startsWith('read_')).length),0);
 }
 await page.evaluate(()=>{qa.panel.dispose();qa.calls=[];qa.foodScenario=false;qa.foodWarning=false;qa.wrong=true;qa.panel=qa.m.mountCityCommercialBuyer('/',qa.target);});
 console.log('PASS missing food warning blocks same-bag confirmation after navigation',viewport.width);
 const noPhoto=offer.getByText('इस उत्पाद की सत्यापित तस्वीर अभी उपलब्ध नहीं है।',{exact:true});
 const photo=offer.getByRole('img',{name:'कपड़ा',exact:true});
 const mediaRequests=[];
 let revoked=false;
 await page.route('**/api/gramsetu/media/*',route=>{
  mediaRequests.push(new URL(route.request().url()).pathname);
  if(revoked)return route.fulfill({status:404,body:''});
  return route.fulfill({contentType:'image/png',headers:{'cache-control':'no-store'},body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC','base64')});
 });
 await search();
 await noPhoto.waitFor();assert.equal(await photo.count(),0);assert.equal(mediaRequests.length,0);
 const pickupPin=page.getByLabel('अपना पिन कोड');
 await page.evaluate(()=>{qa.holdSession=true;});
 await offer.getByRole('button',{name:'थैले में जोड़ें'}).click();
 await page.waitForFunction(()=>typeof qa.releaseSession==='function');
 await pickupPin.fill('456003');
 await page.evaluate(async()=>{qa.releaseSession();await new Promise(resolve=>setTimeout(resolve,0));});
 assert.equal(await pickupPin.count(),1,'An old PIN offer must not open pickup controls');
 assert.equal(await pickupPin.inputValue(),'456003');
 assert.equal(await page.evaluate(()=>qa.calls.filter(call=>call.name==='list_my_city_commercial_pickup_slots').length),0);
 assert.equal(await page.locator('[data-offer]').count(),0);
 console.log('PASS changing PIN during Add to bag invalidates the old offer',viewport.width);

 await page.evaluate(()=>{
  qa.panel.dispose();
  qa.user=null;
  qa.panel=qa.m.mountCityCommercialBuyer('/',qa.target);
  qa.comparisonOffers=[
   {id:'77777777-7777-4777-8777-777777777777',product_name:'आधा किलो दाल',net_quantity:0.5,quantity_unit:'kg',unit_price_minor:7000,tax_per_unit_minor:250},
   {id:'88888888-8888-4888-8888-888888888888',product_name:'ढाई सौ मिली तेल',net_quantity:250,quantity_unit:'ml',unit_price_minor:8000},
   {id:'99999999-9999-4999-8999-999999999999',product_name:'खुली इकाई',net_quantity:250,quantity_unit:'मिश्रित',unit_price_minor:8000}
  ];
 });
 await search();
 const dal=page.locator('[data-offer]').filter({has:page.getByRole('heading',{name:'आधा किलो दाल',exact:true})});
 const oil=page.locator('[data-offer]').filter({has:page.getByRole('heading',{name:'ढाई सौ मिली तेल',exact:true})});
 const mixed=page.locator('[data-offer]').filter({has:page.getByRole('heading',{name:'खुली इकाई',exact:true})});
 await dal.getByText('0.5 kg · ₹70.00 प्रति पैक',{exact:true}).waitFor();
 await dal.getByText('तुलना का भाव: प्रति 100 ग्राम ₹14.00 (कर और केंद्र शुल्क अलग)',{exact:true}).waitFor({timeout:5000});
 await dal.getByText('कर ₹2.50 प्रति पैक; केंद्र शुल्क ₹5.00',{exact:true}).waitFor();
 await dal.getByText(/^इस जाँच में अधिकतम \d+ पैक। ऑर्डर से पहले केंद्र का समय और स्टॉक फिर जाँचे जाएँगे।$/).waitFor();
 await dal.getByText(/^लेने का केंद्र: /).waitFor();
 const listen=dal.getByRole('button',{name:/पैक का भाव सुनें/});
 await listen.click({timeout:5000});
 await dal.getByRole('status').filter({hasText:/स्थानीय हिंदी आवाज़ उपलब्ध नहीं/}).waitFor();
 assert.deepEqual(await page.evaluate(()=>[qaSpeech.read.length,qaSpeech.cancelled]),[0,0]);
 await dal.getByText('0.5 kg · ₹70.00 प्रति पैक',{exact:true}).waitFor();
 await page.evaluate(()=>enableQaHindi());
 await listen.focus();
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>qaSpeech.read.length===1);
 const firstRead=await page.evaluate(()=>qaSpeech.read[0]);
 assert.equal(firstRead.voice.localService,true);
 assert.match(firstRead.text,/70\.00 रुपये प्रति पैक.*14\.00 रुपये/s);
 assert.match(firstRead.text,/14\.00 रुपये.*कर और केंद्र शुल्क अलग.*2\.50 रुपये प्रति पैक.*5\.00 रुपये/s);
 await page.evaluate(()=>qaSpeech.read[0].onerror({type:'error',error:'synthesis-failed'}));
 await dal.getByRole('status').filter({hasText:/हिंदी में दाम सुनाए नहीं जा सके/}).waitFor();

 await oil.getByText('तुलना का भाव: प्रति 100 मिलीलीटर ₹32.00 (कर और केंद्र शुल्क अलग)',{exact:true}).waitFor();
 await mixed.getByText('250 मिश्रित · ₹80.00 प्रति पैक',{exact:true}).waitFor();
 assert.equal(await mixed.getByText(/तुलना का भाव/).count(),0);
 await page.evaluate(()=>{
  qa.originalOffers=qa.comparisonOffers;
  const row=qa.originalOffers[0];
  qa.comparisonOffers=[row,{...row,unit_price_minor:row.unit_price_minor+1000}];
 });
 await search();
 const offerListUnavailable=page.getByText('सामान की उपलब्धता की पुष्टि नहीं मिली। फिर खोजें।',{exact:true});
 await offerListUnavailable.waitFor({timeout:5000});
 assert.equal(await page.locator('[data-offer]').count(),0);
 await page.evaluate(()=>{
  const row=qa.originalOffers[0];
  qa.comparisonOffers=[row,{...row,id:[row.id],unit_price_minor:row.unit_price_minor+1000}];
 });
 await search();
 await offerListUnavailable.waitFor({timeout:5000});
 assert.equal(await page.locator('[data-offer]').count(),0);
 await page.evaluate(()=>{
  qa.comparisonOffers=Array.from({length:13},(_,index)=>({...qa.originalOffers[0],id:`abcd0123-1111-4111-8111-${String(index).padStart(12,'0')}`}));
 });
 await search();
 await offerListUnavailable.waitFor({timeout:5000});
 assert.equal(await page.locator('[data-offer]').count(),0);
 await page.evaluate(()=>{qa.comparisonOffers=qa.originalOffers;delete qa.originalOffers;});
 await search();
 await dal.getByText('0.5 kg · ₹70.00 प्रति पैक',{exact:true}).waitFor();
 assert.equal(await dal.count(),1);
 console.log('PASS duplicate and oversize offer lists hide conflicting prices and recover on a clean search',viewport.width);
 assert.equal(await page.evaluate(()=>qa.calls.some(c=>c.name.startsWith('submit_'))),false);
 await page.evaluate(user=>{
  qa.user=user;qa.comparisonOffers=[];qa.measuredPack=true;qa.wrong=false;qa.price=3000;qa.taxPerPack=150;
 },U);
 await search();
 await offer.getByText('तुलना का भाव: प्रति 100 ग्राम ₹10.00 (कर और केंद्र शुल्क अलग)',{exact:true}).waitFor();
 await offer.getByRole('button',{name:'थैले में जोड़ें'}).click();
 await page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}).click();
 const measuredQuote=page.getByRole('heading',{name:'आपका पूरा हिसाब',exact:true}).locator('..');
 await measuredQuote.getByText('तुलना का भाव: प्रति 100 ग्राम ₹12.00 (कर और केंद्र शुल्क अलग)',{exact:true}).waitFor();
 assert.deepEqual(await measuredQuote.locator('dl dd').allTextContents(),['₹30.00','1','₹30.00','₹1.50','₹5.00','₹36.50']);
 await measuredQuote.getByRole('button',{name:'कुल हिसाब सुनें',exact:true}).click();
 await page.waitForFunction(()=>qaSpeech.read.length===2);
 const quotedRead=await page.evaluate(()=>qaSpeech.read[1]);
 assert.match(quotedRead.text,/30\.00 रुपये.*12\.00 रुपये.*कर और केंद्र शुल्क अलग.*36\.50 रुपये/s);
 assert.equal(quotedRead.voice.localService,true);

 assert.equal(await measuredQuote.getByRole('checkbox').isChecked(),false);
 assert.equal(await page.evaluate(()=>qa.calls.some(c=>c.name.startsWith('submit_'))),false);
 await page.evaluate(()=>{qa.measuredPack=false;qa.wrong=true;qa.price=2500;qa.taxPerPack=0;});
 console.log('PASS guest comparison, local Hindi price readout, no-voice/error fallback and quote comparison without consent or order',viewport.width);

 await page.evaluate(()=>{
  qa.panel.dispose();
  qa.m.configureCityCommercialBuyer({...qa.config,publicMediaEnabled:true});
  qa.panel=qa.m.mountCityCommercialBuyer('/',qa.target);
 });
 const validMedia={scope_id:S,asset_id:O,sha256:H,width:800,height:600,mime_type:'image/png'};
 for(const metadata of [[null,{...validMedia,scope_id:L}],[validMedia,{...validMedia,asset_id:L}]]){
  await page.evaluate(value=>{qa.media=value;},metadata);
  await search();await noPhoto.waitFor();assert.equal(await photo.count(),0);assert.equal(mediaRequests.length,0);
 }
 await page.evaluate(value=>{qa.media=[null,value];},validMedia);
 await search();await photo.waitFor();
 await page.waitForFunction(()=>document.querySelector('[data-offer] img')?.naturalWidth>0);
 assert.deepEqual(mediaRequests,['/api/gramsetu/media/'+O]);
 assert.equal(await noPhoto.count(),0);
 const snapshotCheckout=async()=>{
  const photoReads=mediaRequests.length;
  await offer.getByRole('button',{name:'थैले में जोड़ें'}).click();
  await page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}).click();
  const terms=page.getByText(T,{exact:true});
  await terms.waitFor();
  const quote=page.getByRole('heading',{name:'आपका पूरा हिसाब',exact:true}).locator('..');
  await quote.getByText('कपड़ा · 1 पैक · 1 piece प्रति पैक',{exact:true}).waitFor();
  await quote.getByText('लेने का केंद्र: सर्वर से जाँचा केंद्र',{exact:true}).waitFor({timeout:6000});
  assert.deepEqual(await quote.locator('dl dt').allTextContents(),['प्रति पैक दाम','पैकों की संख्या','सामान का दाम','कर','केंद्र शुल्क','कुल देने हैं']);
  assert.deepEqual(await quote.locator('dl dd').allTextContents(),['₹25.00','1','₹25.00','₹0.00','₹5.00','₹30.00']);
  await quote.getByText(/₹30(?:[.,]00)?/u).waitFor();
  assert.equal(await quote.getByRole('checkbox').isChecked(),false);
  assert.equal(await page.locator('[data-city-commercial-buyer] img').count(),0);
  assert.equal(mediaRequests.length,photoReads);
  const read=await page.evaluate(()=>qa.calls.filter(c=>c.name==='read_my_city_commercial_pickup_quote').at(-1).args);
  assert.deepEqual(read,{p_scope:S,p_slot:SL,p_quantity:1});
  assert.equal(await page.evaluate(()=>qa.calls.some(c=>c.name.startsWith('submit_'))),false);
  return quote.innerText();
 };
 await page.evaluate(()=>{qa.wrong=false;});
 const before=await snapshotCheckout();
 await page.evaluate(()=>qa.panel.navigate('/'));
 revoked=true;
 await search();await noPhoto.waitFor();
 assert.equal(await photo.count(),0);
 assert.equal(await offer.getByRole('button',{name:'थैले में जोड़ें'}).count(),1);
 assert.equal(await page.getByText('गलत मोड').count(),0);
 assert.equal(await snapshotCheckout(),before);
 console.log('PASS exact-SKU photo withdrawal preserves checkout quote, total, pickup, terms and explicit consent',viewport.width);
 await page.evaluate(()=>{qa.wrong=true;});
 await page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}).click();
 await page.getByText('खरीद शर्तों का सत्यापन नहीं हुआ। ऑर्डर बंद है।').waitFor();
 assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);
 await page.evaluate(()=>{qa.wrong=false;qa.holdQuote=true;});const qty=page.getByRole('spinbutton',{name:'पैक की संख्या',exact:true}),slot=page.getByLabel('केंद्र पर लेने का समय'),quote=page.getByRole('button',{name:'कुल दाम और शर्तें देखें'});
 await quote.click();await page.waitForFunction(()=>typeof qa.releaseQuote==='function');await qty.fill('2');await page.evaluate(()=>qa.releaseQuote());await page.getByText('मात्रा या समय बदला है। कुल दाम और शर्तें फिर देखें।').waitFor({timeout:5000});assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);
 await page.evaluate(()=>{qa.holdTerms=true;});await quote.click();await page.waitForFunction(()=>typeof qa.releaseTerms==='function');await slot.selectOption(SL2);await slot.selectOption(SL);await page.evaluate(()=>qa.releaseTerms());await page.getByText('मात्रा या समय बदला है। कुल दाम और शर्तें फिर देखें।').waitFor({timeout:5000});assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);
 await qty.fill('1');await quote.click();await page.getByText(T).waitFor();assert.equal(await page.getByText('कपड़ा · 1 पैक · 1 piece प्रति पैक',{exact:true}).count(),1);
 const refreshSlotList=page.getByRole('button',{name:'केंद्र के समय फिर जाँचें'});
 const slotReads=()=>page.evaluate(()=>qa.calls.filter(c=>c.name==='list_my_city_commercial_pickup_slots').length);
 const readsBeforeRefresh=await slotReads();
 await page.evaluate(()=>{qa.holdSlots=true;});
 await refreshSlotList.focus();
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>typeof qa.releaseSlots==='function');
 try{
  assert.equal(await refreshSlotList.evaluate(button=>document.activeElement===button),true,'pending slot refresh preserves keyboard focus');
  assert.equal(await refreshSlotList.getAttribute('aria-disabled'),'true');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  assert.equal(await slotReads(),readsBeforeRefresh+1,'pending repeated keyboard activation sends no duplicate read');
 }finally{await page.evaluate(()=>qa.releaseSlots());}
 await page.getByText('अपनी मात्रा और समय चुनें।',{exact:true}).waitFor();
 assert.equal(await refreshSlotList.evaluate(button=>document.activeElement===button),true);
 assert.equal(await refreshSlotList.isEnabled(),true);
 assert.equal(await slot.inputValue(),SL,'a confirmed same window keeps the selected slot');
 console.log('PASS keyboard focus and single read during pickup slot refresh',viewport.width);
 for(const flag of ['failSlots','invalidSlots','conflictingSlotIds']){
  await page.evaluate(flag=>{qa[flag]=true;},flag);
  await refreshSlotList.click();
  await page.getByText('केंद्र के समय की पुष्टि नहीं हुई। कोई ऑर्डर नहीं भेजा गया। फिर जाँचें।',{exact:true}).waitFor({timeout:4000});
  assert.equal(await qty.inputValue(),'1');
  assert.equal(await slot.inputValue(),SL);
  assert.equal(await slot.isDisabled(),true);
  assert.equal(await quote.isDisabled(),true);
  assert.equal(await refreshSlotList.evaluate(button=>document.activeElement===button),true);
  assert.equal(await refreshSlotList.isEnabled(),true);
  assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);
  assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).length),0);
  await page.evaluate(flag=>{delete qa[flag];},flag);
  await refreshSlotList.click();
  await page.getByText('अपनी मात्रा और समय चुनें।',{exact:true}).waitFor();
  assert.equal(await slot.inputValue(),SL);
  assert.equal(await quote.isEnabled(),true);
 }
 console.log('PASS failed or invalid pickup time read preserves selection and never submits an order',viewport.width);
 assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);
 await page.evaluate(()=>{qa.slotOpensOverride='2026-12-23T18:00:00Z';});
 await refreshSlotList.click();
 await page.getByText('अपनी मात्रा और समय चुनें।',{exact:true}).waitFor();
 assert.equal(await slot.inputValue(),'','same identifier with changed hours must be chosen again');
 assert.equal(await slot.getByRole('option',{name:'पुराना समय बदल गया · नया समय चुनें'}).count(),1);
 assert.equal(await qty.inputValue(),'1');
 assert.equal(await quote.isDisabled(),true);
 assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);
 assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).length),0);
 await slot.selectOption(SL);
 await page.evaluate(()=>{qa.quoteOpens='2026-12-23T18:00:00';});
 await quote.click();
 await page.getByText(T).waitFor();
 assert.equal(await page.getByRole('checkbox').isChecked(),false);
 await page.evaluate(()=>{delete qa.slotOpensOverride;delete qa.quoteOpens;});
 await refreshSlotList.click();
 await page.getByText('अपनी मात्रा और समय चुनें।',{exact:true}).waitFor();
 await slot.selectOption(SL);
 console.log('PASS same slot identifier with changed opening time requires new choice and consent',viewport.width);
 for(const invalidTime of ['2026-12-23T18:00:00','missing']){
  await page.evaluate(value=>{qa.quoteOpens=value;},invalidTime);
  await qty.fill('2');await quote.click();
  await page.getByText('केंद्र का समय बदल गया है या उसकी पुष्टि नहीं हुई। समय फिर जाँचें और चुनें।',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);
  assert.equal(await quote.isDisabled(),true);
  const reloadSlots=page.getByRole('button',{name:'केंद्र के समय फिर जाँचें'});
  if(invalidTime==='missing'){
   await page.evaluate(()=>{qa.noSlots=true;});
   await reloadSlots.click();
   await page.getByText('अभी इस केंद्र पर समय उपलब्ध नहीं है।',{exact:true}).waitFor();
   await page.evaluate(()=>{qa.noSlots=false;});
  }
  await reloadSlots.click();
  await page.getByText('अपनी मात्रा और समय चुनें।',{exact:true}).waitFor();
  assert.equal(await qty.inputValue(),'2');
  assert.equal(await slot.inputValue(),'');
  assert.equal(await quote.isDisabled(),true);
  await slot.selectOption(SL);
 }
 await page.evaluate(()=>{delete qa.quoteOpens;});
 await qty.fill('1');await quote.click();await page.getByText(T).waitFor();
 assert.equal(await page.getByRole('checkbox').isChecked(),false);
 assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).length),0);
 console.log('PASS changed or unreadable pickup window requires fresh selection and consent; no order sent',viewport.width);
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
 // A stale single-item quote must be discarded before any submit attempt.
 await qty.fill('2');await slot.selectOption(SL2);await quote.click();await page.getByText(T).waitFor();
 await page.getByRole('checkbox').check();
 await page.evaluate(()=>{qa.price=3000;});
 await page.getByRole('button',{name:'ऑर्डर भेजें'}).click();
 await page.getByText(/पुराने दाम या समय की पुष्टि नहीं हुई/).waitFor();
 assert.equal(await qty.inputValue(),'2');
 assert.equal(await slot.inputValue(),SL2);
 assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);
 assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).length),0);
 // The same checkout recovery must work when the lot is no longer quotable.
 await quote.click();await page.getByText(T).waitFor();
 await page.getByRole('checkbox').check();
 await page.evaluate(()=>{qa.quoteUnavailable=true;});
 await page.getByRole('button',{name:'ऑर्डर भेजें'}).press('Enter');
 const quoteNotice=page.getByText(/पुराने दाम या समय की पुष्टि नहीं हुई/);
 await quoteNotice.waitFor();
 assert.equal(await quoteNotice.evaluate(node=>node===document.activeElement),true);
 assert.equal(await qty.inputValue(),'2');
 assert.equal(await slot.inputValue(),SL2);
 assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);
 assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).length),0);
 console.log('PASS unavailable reviewed quote retains quantity and slot, clears consent and restores keyboard focus without submit',viewport.width);
 // The pickup clock and amount can match even though the confirmed centre changed.
 await page.evaluate(()=>{qa.quoteUnavailable=false;});
 for(const change of [{label:'दूसरा परीक्षण केंद्र'},{id:O}]){
  await quote.click();
  await page.getByText(T).waitFor();
  await page.getByRole('checkbox').check();
  await page.evaluate(change=>{
   if(change.label)qa.quoteCenter=change.label;
   if(change.id)qa.quoteCenterId=change.id;
  },change);
  await page.getByRole('button',{name:'ऑर्डर भेजें'}).press('Enter');
  const centreNotice=page.getByText('लेने के केंद्र की जानकारी बदली है। सामान और मात्रा सुरक्षित हैं। केंद्र का समय फिर जाँचें और चुनें।',{exact:true});
  await centreNotice.waitFor({timeout:4000});
  assert.equal(await centreNotice.evaluate(node=>node===document.activeElement),true);
  assert.equal(await qty.inputValue(),'2');
  assert.equal(await quote.isDisabled(),true);
  assert.equal(await page.getByRole('checkbox').count(),0);
  assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).length),0);
  await page.getByRole('button',{name:'केंद्र के समय फिर जाँचें'}).click();
  await page.getByText('अपनी मात्रा और समय चुनें।',{exact:true}).waitFor();
  assert.equal(await slot.inputValue(),'');
  await slot.selectOption(SL2);
  await quote.click();
  await page.getByText('लेने का केंद्र: '+(change.label??'सर्वर से जाँचा केंद्र'),{exact:true}).waitFor();
  assert.equal(await page.getByRole('checkbox').isChecked(),false);
  await page.evaluate(()=>{qa.quoteCenter='सर्वर से जाँचा केंद्र';delete qa.quoteCenterId;});
 }
 console.log('PASS pickup centre label or identity change requires slot re-selection and fresh consent without an order',viewport.width);
 await page.evaluate(()=>{qa.quoteUnavailable=false;qa.taxPerPack=150;});
 await page.evaluate(()=>{qa.quoteCenter='';});
 await quote.click();
 await page.getByText('लेने के केंद्र की पुष्टि नहीं हुई। कुल दाम और शर्तें फिर देखें।',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).count(),0);
 await page.evaluate(()=>{qa.quoteCenter='सर्वर से जाँचा केंद्र';});
 await quote.click();
 const updated=page.getByRole('heading',{name:'आपका पूरा हिसाब',exact:true}).locator('..');
 await updated.getByText('₹68.00',{exact:true}).waitFor();
 assert.deepEqual(await updated.locator('dl dd').allTextContents(),['₹30.00','2','₹60.00','₹3.00','₹5.00','₹68.00']);
 assert.equal(await page.getByRole('checkbox').isChecked(),false);
 await qty.fill('1');await slot.selectOption(SL);await page.evaluate(()=>{qa.price=2500;qa.taxPerPack=0;});
 await quote.click();await page.getByText(T).waitFor();
 await page.getByRole('checkbox').check();await page.evaluate(()=>qa.lostOnce=true);await page.getByRole('button',{name:'ऑर्डर भेजें'}).click();await page.getByText('ऑर्डर की स्थिति अभी स्पष्ट नहीं है। वही अनुरोध दोबारा न भेजें; पहले उसकी अलग सर्वर पुष्टि जाँचें।').waitFor();assert.equal(await page.getByLabel('पैक की संख्या',{exact:true}).isDisabled(),true);assert.equal(await page.locator('[data-city-commercial-buyer] select').isDisabled(),true);assert.equal(await page.getByRole('button',{name:'ऑर्डर भेजें'}).isDisabled(),true);assert.equal(await page.getByRole('checkbox').isDisabled(),true);assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).length),1);await page.evaluate(()=>qa.panel.navigate('/workspace/customer/orders'));await page.getByText('पैक तैयार · QA-order').waitFor();await page.getByText('अलग सर्वर पुष्टि अभी स्वीकृत नहीं है। ऑर्डर दोबारा न भेजें; मदद लें।').waitFor();assert.equal(await page.getByRole('button',{name:'पिछला वही अनुरोध फिर भेजें'}).count(),0);assert.equal(await page.getByRole('button',{name:'सिर्फ अनुरोध की सर्वर पुष्टि जाँचें'}).count(),0);assert.equal(await page.getByRole('button',{name:'केंद्र पर देने का एकबारगी प्रमाण दिखाएँ'}).count(),0);const unknownRequest=await page.evaluate(()=>qa.calls.find(c=>c.name.startsWith('submit_')).args.p_request_id);assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).length),1);
 // Fresh independent fixture scenario after explicit disposal/reset, not retry:
 // normal known-result submit retains original proof-hash/privacy assertions.
 await page.evaluate(()=>{qa.panel.dispose();qa.rows=[];qa.calls=[];qa.panel=qa.m.mountCityCommercialBuyer('/',qa.target);});
 await page.getByLabel('अपना पिन कोड').fill('456001');await page.getByRole('button',{name:'सामान खोजें'}).click();await page.getByRole('button',{name:'थैले में जोड़ें'}).click();await page.getByRole('button',{name:'कुल दाम और शर्तें देखें'}).click();await page.getByText(T).waitFor();await page.getByRole('checkbox').check();await page.getByRole('button',{name:'ऑर्डर भेजें'}).click();await page.getByRole('button',{name:'केंद्र पर देने का एकबारगी प्रमाण दिखाएँ'}).waitFor();const submitted=await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).map(c=>c.args));assert.equal(submitted.length,1);assert.notEqual(submitted[0].p_request_id,unknownRequest);
 await page.getByRole('button',{name:'केंद्र पर देने का एकबारगी प्रमाण दिखाएँ'}).click();const proof=await page.locator('[data-commercial-proof]').textContent();assert.match(proof,/^[a-f0-9]{64}$/);
 assert.equal(await page.evaluate(()=>qa.calls.find(c=>c.name.startsWith('submit_')).args.p_proof_sha256),createHash('sha256').update(proof).digest('hex'));
 assert.equal(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage,qa.calls]).includes(''+qa.target.querySelector('[data-commercial-proof]').textContent)),false);
 await page.evaluate(()=>qa.panel.navigate('/workspace/customer/orders'));await page.getByText('पैक तैयार · QA-order').waitFor();
 const order=page.locator('[data-commercial-order]');
 const pickup=order.locator('[data-commercial-pickup-next]');
 const orderRefresh=page.getByRole('button',{name:'स्थिति फिर जाँचें',exact:true});
 const reread=()=>orderRefresh.click();
 const listReads=()=>page.evaluate(()=>qa.calls.filter(c=>c.name==='list_my_city_commercial_orders').length);
 const beforeRefresh=await listReads();
 await page.evaluate(()=>{qa.holdOrders=true;qa.failOrders=true;});
 await orderRefresh.focus();
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>typeof qa.releaseOrders==='function');
 try{
  assert.equal(await order.count(),0);
  assert.equal(await orderRefresh.count(),1);
  assert.equal(await orderRefresh.evaluate(button=>document.activeElement===button),true);
  assert.equal(await orderRefresh.getAttribute('aria-disabled'),'true');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  assert.equal(await listReads(),beforeRefresh+1);
 }finally{await page.evaluate(()=>{qa.holdOrders=false;qa.releaseOrders();});}
 await page.getByText('ऑर्डर की ताज़ा स्थिति नहीं मिली। स्थिति फिर जाँचें।',{exact:true}).waitFor({timeout:5000});
 assert.equal(await order.count(),0);
 assert.equal(await orderRefresh.evaluate(button=>document.activeElement===button),true);
 await page.evaluate(()=>{qa.failOrders=false;});
 await page.keyboard.press('Enter');
 await order.getByText('पैक तैयार · QA-order',{exact:true}).waitFor();
 assert.equal(await listReads(),beforeRefresh+2);
 assert.equal(await orderRefresh.evaluate(button=>document.activeElement===button),true);
 console.log('PASS buyer order refresh keeps focus through a delayed failure and explicit retry',viewport.width);
 await page.evaluate(()=>{
  const first=qa.rows[0];
  qa.rows=[first,{...first,order_status:'CANCELLED'}];
 });
 await page.keyboard.press('Enter');
 await page.getByText('ऑर्डर की ताज़ा स्थिति नहीं मिली। स्थिति फिर जाँचें।',{exact:true}).waitFor();
 assert.equal(await order.count(),0);
 assert.equal(await orderRefresh.evaluate(button=>document.activeElement===button),true);
 assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).length),1);
 await page.evaluate(()=>{qa.rows=[qa.rows[0]];});
 await page.keyboard.press('Enter');
 await order.getByText('पैक तैयार · QA-order',{exact:true}).waitFor();
 assert.equal(await order.count(),1);
 console.log('PASS conflicting duplicate order IDs hide history and recover on a unique refresh without a write',viewport.width);
 await page.evaluate(()=>{qa.savedOrders=qa.rows;qa.rows=[{...qa.rows[0],mode:'live'}];});
 await orderRefresh.press('Enter');
 await page.getByText('अभी कोई ऑर्डर नहीं मिला।',{exact:true}).waitFor({timeout:3500});
 assert.equal(await order.count(),0);
 await page.evaluate(()=>{qa.rows=[{...qa.savedOrders[0],mode:null}];});
 await orderRefresh.press('Enter');
 await page.getByText('ऑर्डर की ताज़ा स्थिति नहीं मिली। स्थिति फिर जाँचें।',{exact:true}).waitFor({timeout:3500});
 assert.equal(await order.count(),0);
 await page.evaluate(()=>{
  qa.rows=Array.from({length:21},(_,index)=>({...qa.savedOrders[0],order_id:`abcd0123-1111-4111-8111-${String(index).padStart(12,'0')}`}));
 });
 await orderRefresh.press('Enter');
 await page.getByText('ऑर्डर की ताज़ा स्थिति नहीं मिली। स्थिति फिर जाँचें।',{exact:true}).waitFor({timeout:3500});
 assert.equal(await order.count(),0);
 await page.evaluate(()=>{
  qa.rows=[...qa.savedOrders,{...qa.savedOrders[0],mode:'live',order_id:'abcd0123-1111-4111-8111-999999999999'}];
 });
 await orderRefresh.press('Enter');
 await order.getByText('पैक तैयार · QA-order',{exact:true}).waitFor();
 assert.equal(await order.count(),1);
 assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).length),1);
 await page.evaluate(()=>{qa.rows=qa.savedOrders;delete qa.savedOrders;});
 console.log('PASS order history distinguishes empty mode, malformed mode and oversize response, and recovers on refresh',viewport.width);
 await page.evaluate(()=>{
  Object.assign(qa.rows[0],{opens_at:'2026-12-26T17:00:00+05:30',closes_at:'2026-12-26T19:00:00+05:30'});
 });
 await reread();
 await pickup.getByText(/बुकिंग में दर्ज समय/).waitFor({timeout:6000});
 assert.equal(await pickup.locator('time').count(),2);
 assert.equal(await pickup.locator('time').last().getAttribute('datetime'),'2026-12-26T13:30:00.000Z');
 const labelledWindow=await pickup.locator('time').allTextContents();
 await page.evaluate(()=>{
  Object.assign(qa.rows[0],{opens_at:'2026-12-26T11:30:00',closes_at:'2026-12-26T13:30:00'});
 });
 await reread();
 await pickup.getByText(/बुकिंग में दर्ज समय/).waitFor();
 assert.deepEqual(await pickup.locator('time').allTextContents(),labelledWindow);
 assert.equal(await pickup.locator('time').last().getAttribute('datetime'),'2026-12-26T13:30:00.000Z');
 const pickupWindow=async (starts,ends)=>{
  await page.evaluate(([opens,closes])=>{
   const now=Date.now();
   Object.assign(qa.rows[0],{
    opens_at:new Date(now+opens*60000).toISOString(),
    closes_at:new Date(now+closes*60000).toISOString()
   });
  },[starts,ends]);
  await reread();
 };
 await pickupWindow(-120,-60);
 await pickup.getByText('आपके डिवाइस के समय के अनुसार दर्ज समय बीत चुका है। केंद्र जाने से पहले स्थिति फिर जाँचें।',{exact:true}).waitFor({timeout:5000});
 await pickupWindow(60,120);
 await pickup.getByText('दर्ज समय अभी शुरू नहीं हुआ है। उसी समय के बीच केंद्र जाएँ।',{exact:true}).waitFor();
 await pickupWindow(-60,60);
 await pickup.getByText('दर्ज समय चल रहा है। केंद्र जाने से पहले अपना एकबारगी प्रमाण तैयार रखें।',{exact:true}).waitFor();
 assert.equal(await order.getByRole('button',{name:'केंद्र पर देने का एकबारगी प्रमाण दिखाएँ'}).count(),1);
 assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).length),1);

 // A centre can close after rendering. Recheck the exact paid order before revealing proof.
 const reveal=order.getByRole('button',{name:'केंद्र पर देने का एकबारगी प्रमाण दिखाएँ'});
 // Exact 0155/0206 projection: reissue eligibility did not check an active centre.
 const canonical=await page.evaluate(()=>structuredClone(qa.rows[0]));
 const {pickup_site_active,...legacy}={...canonical,created_at:'2026-12-22T12:00:00Z',eligible_until:'2099-01-01T00:00:00Z'};
 assert.equal(legacy.proof_reissue_possible,true);
 const project=async row=>{
  await page.evaluate(row=>{qa.rows=[row];},row);
  const previous=await order.elementHandle();
  await reread();
  await previous.waitForElementState('hidden',{timeout:4000});
  await order.waitFor();
 };
 await project(legacy);
 if(await reveal.count()){
  await reveal.click();
  await page.waitForFunction(()=>!document.querySelector('[aria-disabled=true]'));
 }
 assert.equal(await order.locator('[data-commercial-proof]').count(),0,'legacy projection must not reveal proof');
 assert.equal(await reveal.count(),0);
 for(const patch of [{pickup_site_active:'true'},{pickup_site_active:null},{quantity:null},{quantity:0},{quantity:'1'},
  {seller_of_record_id:null},{seller_of_record_id:'bad'},{pickup_site_name:' '},{pickup_site_name:null},
  {sale_model:'UNKNOWN'},{opens_at:'invalid'},{closes_at:canonical.opens_at},{amount_minor:0}]){
  await project({...canonical,...patch});
  assert.equal(await reveal.count(),0,Object.keys(patch)[0]);
 }
 for(const key of ['quantity','seller_of_record_id','pickup_site_name','sale_model','opens_at','closes_at']){
  const incomplete={...canonical};delete incomplete[key];await project(incomplete);
  assert.equal(await reveal.count(),0,key);
 }
 await project(canonical);
 for(const patch of [{pickup_site_active:null},{quantity:2},{seller_of_record_id:Other},{pickup_site_name:'दूसरा केंद्र'},
   {amount_minor:3100},{sale_model:'FRANCHISE_RETAIL_OWNED'},{opens_at:'2026-12-25T10:00:00Z'},{closes_at:'2027-01-01T10:00:00Z'}]){
  await page.evaluate(patch=>{qa.staleSlotProjection={...qa.rows[0],...patch};},patch);
  const before=await reveal.elementHandle();
  await reveal.press('Enter');
  await before.waitForElementState('hidden',{timeout:4000});
  await reveal.waitFor();
  assert.equal(await order.locator('[data-commercial-proof]').count(),0,Object.keys(patch)[0]);
 }
 console.log('PASS 0155/0206 missing site, malformed identity and changed fresh pickup row denied',viewport.width);
 const oldReveal=await reveal.elementHandle();
 await page.evaluate(()=>{qa.rows[0].pickup_site_active=true;});
 await reread();
 await oldReveal.waitForElementState('hidden');
 await reveal.waitFor();
 await page.evaluate(()=>{qa.rows[0].pickup_site_active=false;qa.rows[0].proof_reissue_possible=false;});
 await reveal.click();
 await order.getByText(/अभी केंद्र न जाएँ/).waitFor();
 await order.getByText('भुगतान: प्राप्त',{exact:true}).waitFor();
 assert.equal(await reveal.count(),0);
 assert.equal(await order.locator('[data-commercial-proof]').count(),0);
 assert.equal(await pickup.locator('time').count(),0);
 assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).length),1);
 await page.evaluate(()=>{qa.rows[0].pickup_site_active=true;qa.rows[0].proof_reissue_possible=true;});
 await reread();
 await reveal.click();
 await order.locator('[data-commercial-proof]').waitFor();
 assert.equal(await order.locator('[data-commercial-proof]').textContent(),proof);
 const conceal=order.getByRole('button',{name:'प्रमाण छिपाएँ',exact:true});
 const beforeConceal=await listReads();
 await conceal.press('Enter',{timeout:2500});
 assert.equal(await order.locator('[data-commercial-proof]').count(),0);
 assert(await reveal.evaluate(button=>button===document.activeElement));
 assert.equal(await listReads(),beforeConceal);
 await reveal.press('Enter');
 await order.locator('[data-commercial-proof]').waitFor();
 for(const event of ['pagehide','visibilitychange']){
  const hide=()=>page.evaluate(event=>{
   if(event==='pagehide')window.dispatchEvent(new Event(event));
   else{
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event(event));
    delete document.hidden;
   }
  },event);
  await hide();
  assert.equal(await order.locator('[data-commercial-proof]').count(),0);
  await page.evaluate(()=>{qa.holdOrders=true;qa.releaseOrders=null;});
  await reveal.press('Enter');
  await page.waitForFunction(()=>typeof qa.releaseOrders==='function');
  await hide();
  await page.evaluate(()=>{qa.holdOrders=false;qa.releaseOrders();});
  await page.waitForFunction(()=>!document.querySelector('[aria-disabled=true]'));
  assert.equal(await order.locator('[data-commercial-proof]').count(),0);

  await reveal.press('Enter');
  await order.locator('[data-commercial-proof]').waitFor();
 }
 assert.equal(await listReads(),beforeConceal+5);
 console.log('PASS keyboard proof concealment, pagehide and visibilitychange during read, fresh explicit reveal',viewport.width);
 await page.evaluate(()=>{qa.rows[0].pickup_site_active=false;qa.rows[0].proof_reissue_possible=false;});
 await reread();
 await order.getByText(/अभी केंद्र न जाएँ/).waitFor();
 assert.equal(await order.locator('[data-commercial-proof]').count(),0);
 await page.evaluate(()=>{qa.rows[0].pickup_site_active=true;qa.rows[0].proof_reissue_possible=true;});

 for(const broken of [
  ['2026-02-30T10:00:00Z','2026-02-30T11:00:00Z'],
  ['2026-12-26','2026-12-27'],
  ['2026-12-26T13:30:00Z','2026-12-26T11:30:00Z'],
  ['2026-12-26T11:30:00Z','invalid']
 ]){
  await page.evaluate(([opens_at,closes_at])=>{Object.assign(qa.rows[0],{opens_at,closes_at});},broken);
  await reread();
  await pickup.getByText(/दर्ज समय की पुष्टि उपलब्ध नहीं/).waitFor({timeout:4500});
  assert.equal(await pickup.locator('time').count(),0);
  assert.equal(await pickup.getByText(/केंद्र जाएँ/).count(),0);
 }
 console.log('PASS buyer pickup accepts equivalent explicit-offset and canonical UTC times, hides invalid calendar and date-only windows',viewport.width);
 await page.evaluate(()=>{qa.rows[0].order_status='PAYMENT_PENDING';});
 await reread();
 await pickup.getByText(/पैक तैयार होने की पुष्टि/).waitFor();
 assert.equal(await order.getByRole('button',{name:'केंद्र पर देने का एकबारगी प्रमाण दिखाएँ'}).count(),0);
 await page.evaluate(()=>{qa.rows[0].order_status='DELIVERED';});
 await reread();
 await pickup.getByText(/अब केंद्र जाने की ज़रूरत नहीं/).waitFor();
 assert.equal(await order.getByRole('button',{name:'केंद्र पर देने का एकबारगी प्रमाण दिखाएँ'}).count(),0);
 assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.name.startsWith('submit_')).length),1);
 await page.evaluate(({Other})=>{qa.user=Other;window.dispatchEvent(new Event('gramsetu:staging-session-changed'));},{Other});await page.getByText('अभी कोई ऑर्डर नहीं मिला।').waitFor();assert.equal(await page.getByRole('button',{name:'पिछला वही अनुरोध फिर भेजें'}).count(),0);await page.evaluate(()=>qa.panel.navigate('/'));await page.getByLabel('अपना पिन कोड').waitFor();
 assert.equal(await page.locator('[data-commercial-proof]').count(),0);assert.equal(await page.getByText('पैक तैयार · QA-order').count(),0);
 await page.evaluate(()=>qa.panel.dispose());assert.equal(await page.locator('[data-city-commercial-buyer]').count(),0);
 await page.evaluate(({U,S,SL2,O,L,T,H})=>{
  qa.user=U;
  qa.rows=[{order_id:O,order_number:'QA-unpaid',pickup_site_active:true,seller_of_record_id:S,sale_model:'INDEPENDENT_SELLER_ONLINE',order_status:'SELLER_ACCEPTED',payment_status:'NOT_STARTED',amount_minor:3000,currency:'INR',quantity:1,product_name:'कपड़ा',seller_name:'कारीगर',pickup_site_name:'केंद्र',mode:'test',opens_at:'2026-12-27T11:00:00+05:30',closes_at:'2026-12-27T12:00:00+05:30'}];
  qa.slotReads=0;qa.slotWrites=[];qa.paymentCalls=0;qa.slotAvailable=false;qa.commitSlotBeforeLoss=false;qa.slotChanged=false;
  const available={status:'AVAILABLE',orderId:O,packetId:L,requestId:SL2,paymentAllowed:true,terms:T,quote:{offer_scope_id:S,pickup_slot_id:SL2,quantity:1,currency:'INR',unit_price_minor:2500,subtotal_minor:2500,tax_minor:0,pickup_fee_minor:500,total_minor:3000,sale_model:'INDEPENDENT_SELLER_ONLINE',seller_of_record_id:S,stock_owner_id:S,invoice_issuer_id:S,refund_owner_id:S,terms_sha256:H,pickup_site_name:'केंद्र',opens_at:'2026-12-27T14:00:00+05:30',closes_at:'2026-12-27T15:00:00+05:30'}};
  const unexpectedPayment=async()=>{qa.paymentCalls++;throw Error('Unexpected payment action');};
  qa.m.configureCityCommercialBuyer({...qa.config,slotReplacementEnabled:true,
   readSlotReplacement:async input=>{
    qa.slotReads++;
    if(input.orderId!==O)throw Error('Unexpected order');
    if(qa.slotChanged){
     if(qa.failNextSlotProjection){qa.failNextSlotProjection=false;qa.failSlotProjection=true;}
     return {status:'PROFILE_REVIEW_REQUIRED',orderId:O,slotId:SL2,paymentAllowed:false};
    }
    return qa.slotAvailable?{...available,quote:{...available.quote,...qa.slotQuoteOverride}}:{status:'UNAVAILABLE',orderId:O,paymentAllowed:true};
   },
   applySlotReplacement:async input=>{
    qa.slotWrites.push(input);
    qa.slotAvailable=false;
    if(qa.commitSlotBeforeLoss){
     qa.slotChanged=true;
     qa.staleSlotProjection={...qa.rows[0]};
     qa.rows[0]={...qa.rows[0],opens_at:available.quote.opens_at,closes_at:available.quote.closes_at};
    }
    throw Error('Synthetic response lost');
   },
   readPaymentStatus:unexpectedPayment,startPayment:unexpectedPayment,openPaymentCheckout:unexpectedPayment,confirmPaymentCheckout:unexpectedPayment});
  qa.panel=qa.m.mountCityCommercialBuyer('/workspace/customer/orders',qa.target);
 },{U,S,SL2,O,L,T,H});
 const slotPanel=page.locator('[data-city-slot-replacement]');
 const slotOld=slotPanel.getByText(/^अभी का समय:/);
 const pay=order.getByRole('button',{name:'सुरक्षित भुगतान खोलें'});
 await slotPanel.getByText('नया समय उपलब्ध नहीं। पुराना समय सुरक्षित है।',{exact:true}).waitFor();
 const previousTime=await slotOld.textContent();
 await pay.waitFor();
 await page.evaluate(()=>{qa.slotAvailable=true;});
 await reread();
 await slotPanel.getByRole('button',{name:'दूसरा समय देखें'}).press('Enter');
 const newWindow=slotPanel.getByRole('heading',{name:/^नया समय:/});
 await newWindow.waitFor();
 assert(await newWindow.evaluate(el=>el===document.activeElement));
 assert.equal(await slotOld.textContent(),previousTime);
 assert.equal(await pay.count(),0);
 assert.equal(await page.evaluate(()=>qa.slotWrites.length),0);
 const confirmSlot=slotPanel.getByRole('button',{name:'नए समय की पुष्टि करें'});
 await slotPanel.getByRole('checkbox').check();
 await confirmSlot.press('Enter');
 const slotRetry=slotPanel.getByRole('button',{name:'समय की स्थिति फिर जाँचें'});
 await slotRetry.waitFor();
 assert(await slotRetry.evaluate(el=>el===document.activeElement));
 assert.equal(await pay.count(),0);
 await slotRetry.press('Enter');
 await slotPanel.getByText('नया समय उपलब्ध नहीं। पुराना समय सुरक्षित है।',{exact:true}).waitFor();
 assert.equal(await slotOld.textContent(),previousTime);
 await pay.waitFor();
 assert.deepEqual(await page.evaluate(()=>[qa.slotReads,qa.slotWrites.length,qa.slotWrites[0]?.confirmed,qa.paymentCalls]),[3,1,true,0]);
 console.log('PASS Q90 unavailable time retains prior window, and uncertain synthetic response needs explicit readback with focused recovery',viewport.width);
 await page.evaluate(()=>{qa.slotAvailable=true;qa.commitSlotBeforeLoss=true;});
 await reread();
 await slotPanel.getByRole('button',{name:'दूसरा समय देखें'}).press('Enter');
 const offeredTime=(await newWindow.textContent()).replace(/^नया समय:/,'अभी का समय:');
 assert.notEqual(offeredTime,previousTime);
 await slotPanel.getByRole('checkbox').check();
 await confirmSlot.press('Enter');
 await slotRetry.waitFor();
 assert.equal(await slotOld.textContent(),previousTime);
 assert.equal(await pay.count(),0);
 const reviewRequired=slotPanel.getByText(/नया समय सर्वर पर दर्ज है/);
 assert.equal(await reviewRequired.count(),0);
 await slotRetry.press('Enter');
 await reviewRequired.waitFor();
 assert.equal(await slotOld.textContent(),offeredTime);
 assert.equal(await pay.count(),0);
 assert.equal(await slotPanel.getByRole('button',{name:'दूसरा समय देखें'}).count(),0);
 await page.evaluate(()=>{
  qa.panel.dispose();
  qa.panel=qa.m.mountCityCommercialBuyer('/workspace/customer/orders',qa.target);
 });
 await reviewRequired.waitFor();
 assert.equal(await slotOld.textContent(),offeredTime);
 assert.equal(await pay.count(),0);
 assert.deepEqual(await page.evaluate(()=>[qa.slotReads,qa.slotWrites.length,qa.slotWrites[1]?.confirmed,qa.paymentCalls]),[6,2,true,0]);
 console.log('PASS Q90 replacement recorded before synthetic response loss, explicit readback and remount show the new window with payment closed',viewport.width);
 await page.evaluate(()=>{qa.failNextSlotProjection=true;});
 await reread();
 await slotPanel.getByText(/दर्ज समय की पुष्टि अभी नहीं मिली/).waitFor();
 assert.equal(await slotOld.count(),0);
 assert.equal(await pay.count(),0);
 await reread();
 await reviewRequired.waitFor();
 assert.equal(await slotOld.textContent(),offeredTime);
 assert.equal(await pay.count(),0);
 assert.deepEqual(await page.evaluate(()=>[qa.slotReads,qa.slotWrites.length,qa.paymentCalls]),[8,2,0]);
 console.log('PASS Q90 stale first order projection is refreshed, failed fresh read hides time and payment, explicit retry restores verified time',viewport.width);
 const chooseOther=slotPanel.getByRole('button',{name:'दूसरा समय देखें'});
 const unavailable=slotPanel.getByText(/नए समय की सुरक्षित स्थिति उपलब्ध नहीं/);
 await page.evaluate(()=>{
  qa.slotChanged=false;qa.slotAvailable=true;
  qa.slotQuoteOverride={opens_at:'2026-02-30T11:00:00+05:30'};
 });
 await reread();
 await unavailable.waitFor({timeout:3000});
 assert.equal(await chooseOther.count(),0);
 assert.equal(await pay.count(),0);
 await page.evaluate(()=>{qa.slotQuoteOverride={opens_at:'2026-12-27T17:00:00+05:30',closes_at:'2026-12-27T16:00:00+05:30'};});
 await reread();
 await unavailable.waitFor({timeout:3000});
 assert.equal(await chooseOther.count(),0);
 assert.equal(await pay.count(),0);
 await page.evaluate(()=>{qa.slotQuoteOverride=undefined;});
 await reread();
 await chooseOther.waitFor();
 assert.deepEqual(await page.evaluate(()=>[qa.slotWrites.length,qa.paymentCalls]),[2,0]);
 console.log('PASS Q90 rejects impossible and reversed replacement windows and recovers after a verified read',viewport.width);

 await page.evaluate(()=>qa.panel.dispose());
 await page.close(); console.log('PASS commercial buyer mock browser',viewport.width);
}}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exit(1)});
