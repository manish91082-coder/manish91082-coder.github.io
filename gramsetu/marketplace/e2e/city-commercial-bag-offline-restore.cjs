const {expect}=require("@playwright/test"),{chromium}=require("playwright"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {createHash}=require("node:crypto");
const sha=x=>createHash("sha256").update(x).digest("hex");
const id=n=>String(n).repeat(8)+"-"+String(n).repeat(4)+"-4"+String(n).repeat(3)+"-8"+String(n).repeat(3)+"-"+String(n).repeat(12);
const U=id(1),OTHER=id(2),S1=id(3),S2=id(4),L1=id(5),L2=id(6),MER1=id(7),MER2=id(8),SITE=id(9),ALTERNATE=id(0);
const TERMS="QA approved terms only";
const offer=(scope,name,model,fee)=>({id:scope,revision:1,mode:"test",sale_model:model,product_name:name,public_name:"QA seller "+name,location_name:"QA counter",max_quantity:5,unit_price_minor:2500,tax_per_unit_minor:0,pickup_fee_minor:fee});
const offers=[offer(S1,"QA woven","INDEPENDENT_SELLER_ONLINE",500),offer(S2,"QA retail","FRANCHISE_RETAIL_OWNED",0)];
async function boot(page,options={}){
 await page.goto("https://offline-q05.invalid/gramsetu/marketplace/");
 await page.evaluate(async ({offers,TERMS,U,OTHER,S1,S2,L1,L2,MER1,MER2,SITE,ALTERNATE,options})=>{
  const mod=await import("/gramsetu/marketplace/city-commercial-bag.js"),target=document.createElement("main");target.id="bag-qa";document.body.append(target);
  const state=window.qa={user:U,calls:[],mod,target,options,receipt:null,submitted:null};
  const config={enabled:options.enabled!==false,mode:"test",getSession:async()=>({user:{id:state.user}}),loadApprovedOfferTerms:async()=>options.badTerms?"wrong":TERMS,
   callRpc:async(name,args={})=>{
    state.calls.push({name,args:JSON.parse(JSON.stringify(args))});
    if(name==="list_my_city_commercial_pickup_slots"){
     const first={slot_id:args.p_scope===S1?L1:L2,opens_at:"2026-12-24T12:00:00Z",closes_at:"2026-12-24T13:00:00Z"};
     const other={slot_id:ALTERNATE,opens_at:"2026-12-24T14:00:00Z",closes_at:"2026-12-24T15:00:00Z"};
     const stateForItem=args.p_scope===S1?state.slotResponse:null;
     if(stateForItem==="failed")throw Error("slot read failed");
     if(stateForItem==="empty")return [];
     if(stateForItem==="removed")return [other];
     if(stateForItem==="microMoved")return [{...first,closes_at:"2026-12-24T13:00:00.000001Z"},other];
     if(stateForItem==="moved")return [{...first,closes_at:"2026-12-24T13:30:00Z"},other];
     if(stateForItem==="invalid")return [first,{...first,closes_at:"2026-12-24T13:30:00Z"}];
     if(stateForItem==="reversed")return [{...first,closes_at:"2026-12-24T11:30:00Z"}];
     if(stateForItem==="impossibleDay")return [{...first,opens_at:"2026-02-30T12:00:00Z",closes_at:"2026-02-30T13:00:00Z"}];
     if(stateForItem==="overHour")return [{...first,opens_at:"2026-12-23T24:00:00Z"}];
     return [first,other];
    }
    if(name==="read_my_city_commercial_pickup_quote"){
     if(state.unavailableScope===args.p_scope)return null;
     if(state.holdQuote){
      state.holdQuote=false;
      await new Promise(resolve=>{state.releaseQuote=resolve;});
     }
     const o=offers.find(x=>x.id===args.p_scope),seller=o.id===S1?MER1:MER2;return {offer_scope_id:o.id,pickup_slot_id:state.badQuote?ALTERNATE:args.p_slot,quantity:args.p_quantity,mode:"test",sale_model:o.sale_model,
      seller_id:seller,seller_of_record_id:seller,stock_owner_id:seller,invoice_issuer_id:seller,refund_owner_id:seller,sku_id:o.id,pickup_location_id:SITE,
      terms_sha256:options.sha,revision:1,currency:"INR",unit_price_minor:o.unit_price_minor,subtotal_minor:o.unit_price_minor*args.p_quantity,tax_minor:0,pickup_fee_minor:o.pickup_fee_minor,total_minor:o.unit_price_minor*args.p_quantity+o.pickup_fee_minor,
      product_name:o.product_name,seller_name:o.public_name,pickup_site_name:state.centre??"QA counter",
      opens_at:state.opens??(args.p_slot===ALTERNATE?"2026-12-24T14:00:00":"2026-12-24T17:30:00+05:30"),
      closes_at:state.closes??(args.p_slot===ALTERNATE?"2026-12-24T15:00:00":"2026-12-24T18:30:00+05:30")};
    }
    if(name==="submit_my_city_commercial_pickup_batch"){
     if(state.options.unknownFirst&&!state.submitted){state.submitted=args;throw Error("unknown");}
     const rows=args.p_entries.map((e,i)=>({order_id:i===0?"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",entry_request_id:e.request_id,offer_scope_id:e.offer_scope_id,seller_id:e.reviewed_quote.seller_id,pickup_slot_id:e.pickup_slot_id,total_minor:e.reviewed_quote.total_minor,pickup_fee_minor:e.reviewed_quote.pickup_fee_minor,separate_payment_obligation:true}));
     const result={batch_id:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",batch_request_id:args.p_batch_request_id,order_count:rows.length,total_minor:rows.reduce((n,x)=>n+x.total_minor,0),total_pickup_fee_minor:rows.reduce((n,x)=>n+x.pickup_fee_minor,0),currency:"INR",mode:"test",payment_model:"SEPARATE_CANONICAL_ORDER_PAYMENTS",orders:rows};
     state.receipt=state.options.badReceipt?{...result,total_minor:1}:result;return state.receipt;
    }
    if(name==="read_my_city_commercial_pickup_batch")return state.receipt;
    if(name==="list_my_city_commercial_orders"&&state.options.bagStatus){
     if(state.holdOrders)await new Promise(resolve=>{state.releaseOrders=resolve;});
     if(state.failOrders)throw Error("order list unavailable");
     return state.orderRows ?? [];
    }
    if(name==="list_my_city_commercial_orders")return state.user===U&&state.options.packed&&state.receipt?state.receipt.orders.map(x=>({order_id:x.order_id,mode:"test",order_status:"PACKED",payment_status:"CAPTURED"})):[];
    throw Error("unexpected RPC");
   }};
  mod.configureCityCommercialBag(config);
  state.offers=offers;
  if(options.enabled!==false){for(const o of offers)await mod.addCityCommercialOfferToBag(o);}
  state.mount=mod.mountCityCommercialBag("/workspace/customer/cart",target);
 },{offers,TERMS,U,OTHER,S1,S2,L1,L2,MER1,MER2,SITE,ALTERNATE,options:{...options,sha:sha(TERMS)}});
 return page.locator("#bag-qa");
}
async function review(p){
 for(const card of await p.locator("[data-commercial-bag-entry]").all()){
  await card.getByRole("button",{name:"केंद्र के समय जाँचें"}).click();
  await card.locator("select").selectOption({index:1});
 }
 await p.getByRole("button",{name:"सभी दाम और शर्तें जाँचें"}).click();
}


async function preSubmitReviewFeedback(page) {
 const panel=await boot(page,{badTerms:true});
 const cards=panel.locator('[data-commercial-bag-entry]');
 const first=cards.first();
 const second=cards.last();
 const prices=panel.getByRole('button',{name:'सभी दाम और शर्तें जाँचें'});
 const status=panel.getByRole('status');
 await expect(cards).toHaveCount(2);
 await first.getByRole('button',{name:'केंद्र के समय जाँचें'}).click();
 await first.locator('select').selectOption(L1);
 await prices.click();
 await expect(status).toHaveText('QA retail के लिए पहले लेने का समय चुनें।',{timeout:5000});
 await expect(first.locator('select')).toHaveValue(L1);
 assert.equal(await page.evaluate(()=>qa.calls.filter(call=>call.name==='read_my_city_commercial_pickup_quote').length),0);
 await second.getByRole('button',{name:'केंद्र के समय जाँचें'}).click();
 await second.locator('select').selectOption(L2);
 await page.evaluate(()=>{qa.badQuote=true;});
 await prices.click();
 await expect(status).toHaveText('QA woven के ताज़ा दाम और समय की पुष्टि नहीं मिली। फिर जाँचें। पैक उपलब्ध न हो तो उसे थैले से हटाकर बाकी सामान की खरीद जारी रखें।');
 await expect(panel.locator('[data-commercial-batch-reviewed]')).toHaveCount(0);
 await expect(second.locator('select')).toHaveValue(L2);
 await page.evaluate(()=>{qa.badQuote=false;});
 await prices.click();
 await expect(status).toHaveText('QA woven की खरीद शर्तें सत्यापित नहीं हुईं। दाम और शर्तें फिर जाँचें।');
 await expect(panel.locator('[data-commercial-batch-reviewed]')).toHaveCount(0);
 await expect(first.locator('select')).toHaveValue(L1);
 await page.evaluate(()=>{qa.options.badTerms=false;});
 await prices.click();
 await expect(panel.locator('[data-commercial-batch-reviewed] input')).not.toBeChecked();
 assert.equal(await page.evaluate(()=>qa.calls.filter(call=>call.name.startsWith('submit_')).length),0);
 console.log('PASS missing pickup time, quote mismatch and unverified terms keep the bag and require fresh consent');
}

async function unavailableAfterBatchReview(page) {
 const panel=await boot(page);
 const cards=panel.locator('[data-commercial-bag-entry]');
 await expect(cards).toHaveCount(2);
 const second=cards.last();
 await second.getByRole('spinbutton').fill('2');
 await second.getByRole('spinbutton').press('Tab');
 await review(panel);
 const consent=panel.getByRole('checkbox');
 const confirm=panel.getByRole('button',{name:'सभी ऑर्डर एक साथ पुष्टि करें'});
 await consent.check();
 await page.evaluate(scope=>{qa.calls.length=0;qa.unavailableScope=scope;},S2);
 await confirm.press('Enter');
 const status=panel.getByRole('status');
 await expect(status).toContainText('QA retail · QA seller QA retail');
 await expect(status).toBeFocused();
 await expect(confirm).toHaveCount(0);
 await expect(cards).toHaveCount(2);
 await expect(cards.first().locator('select')).toHaveValue(L1);
 await expect(second.locator('select')).toHaveValue(L2);
 await expect(second.getByRole('spinbutton')).toHaveValue('2');
 const quotes=await page.evaluate(()=>qa.calls.filter(call=>call.name==='read_my_city_commercial_pickup_quote').map(call=>call.args.p_scope));
 assert.deepEqual(quotes,[S1,S2]);
 await second.getByRole('button',{name:'थैले से हटाएँ'}).click();
 await panel.getByRole('button',{name:'सभी दाम और शर्तें जाँचें'}).click();
 await expect(consent).not.toBeChecked();
 assert.equal(await page.evaluate(()=>qa.calls.filter(call=>call.name.startsWith('submit_')).length),0);
 console.log('PASS unavailable second seller after review retains both selections, focuses affected offer, and requires fresh consent without a write');
}

async function quotePickupBinding(page) {
 const panel=await boot(page);
 const cards=panel.locator('[data-commercial-bag-entry]');
 await expect(cards).toHaveCount(2);
 for(const item of await cards.all()){
  await item.getByRole('button',{name:'केंद्र के समय जाँचें'}).click();
  await item.locator('select').selectOption({index:1});
 }
 const prices=panel.getByRole('button',{name:'सभी दाम और शर्तें जाँचें'});
 for(const patch of [{centre:' '},{centre:'QA wrong counter'},{closes:'invalid'},{opens:'2026-12-24T12:00:00.000001'},{closes:'2026-12-24T18:30:00.000001+05:30'},{closes:'2026-12-24T13:30:00Z'}]){
  await page.evaluate(changes=>{Object.assign(qa,{centre:null,opens:null,closes:null},changes);},patch);
  await prices.click();
  await expect(panel.getByRole('status')).toHaveText('QA woven के लिए चुने हुए केंद्र और समय की पुष्टि नहीं मिली। केंद्र का समय और दाम फिर जाँचें।',{timeout:5000});
  await expect(panel.locator('[data-commercial-batch-reviewed]')).toHaveCount(0);
  await expect(cards.first().locator('select')).toHaveValue(L1);
  await expect(cards.last().locator('select')).toHaveValue(L2);
 }
 await page.evaluate(()=>{qa.centre=null;qa.opens='2026-12-24T12:00:00.000000';qa.closes='2026-12-24T18:30:00.000+05:30';});
 await prices.click();
 const accepted=panel.locator('[data-commercial-batch-reviewed]');
 await expect(accepted.getByText(/केंद्र: QA counter/)).toHaveCount(2);
 await expect(accepted.locator('input')).not.toBeChecked();
 assert.equal(await page.evaluate(()=>qa.calls.filter(call=>call.name.startsWith('submit_')).length),0);
 console.log('PASS exact quote centre and comparable timestamps, missing/changed data requires fresh review');
}

async function refreshPickupSlots(page) {
 const panel=await boot(page);
 const cards=panel.locator('[data-commercial-bag-entry]');
 const first=cards.first();
 const second=cards.last();
 const status=panel.getByRole('status');
 const refresh=first.getByRole('button',{name:'केंद्र के समय जाँचें'});
 const chooser=first.locator('select');
 const state=response=>page.evaluate(value=>{qa.slotResponse=value;},response);
 await expect(cards).toHaveCount(2);
 await first.locator('input').fill('2');
 await first.locator('input').dispatchEvent('change');
 await refresh.click();
 await chooser.selectOption(L1);
 await second.getByRole('button',{name:'केंद्र के समय जाँचें'}).click();
 await second.locator('select').selectOption(L2);
 await refresh.focus();
 await page.keyboard.press('Enter');
 await expect(status).toHaveText('QA woven का चुना समय अभी उपलब्ध है।',{timeout:5000});
 await expect(chooser).toHaveValue(L1);
 await expect(refresh).toBeFocused();
 for(const response of ['microMoved','moved','removed']){
  await state(response);
  await refresh.click();
  await expect(status).toHaveText('QA woven का चुना समय बदल गया है। उपलब्ध समय फिर चुनें।');
  await expect(chooser).toHaveValue('');
  await chooser.selectOption(response==='removed'?ALTERNATE:L1);
 }
 for(const response of ['impossibleDay','overHour','failed','invalid','reversed','empty']){
  await state(response);
  await refresh.focus();
  await page.keyboard.press('Enter');
  await expect(status).toHaveText(response==='empty'
   ?'QA woven के लिए अभी केंद्र का समय उपलब्ध नहीं है।'
   :'QA woven के समय की पुष्टि नहीं मिली। केंद्र के समय फिर जाँचें।');
  await expect(chooser.locator('option')).toHaveCount(1);
  await expect(chooser).toHaveValue('');
  await expect(refresh).toBeFocused();
  await expect(first.locator('input')).toHaveValue('2');
  await expect(second.locator('select')).toHaveValue(L2);
  await state(null);
  await refresh.click();
  await chooser.selectOption(L1);
 }
 await state('failed');
 await refresh.click();
 await expect(chooser).toHaveValue('');
 await panel.getByRole('button',{name:'सभी दाम और शर्तें जाँचें'}).click();
 await expect(status).toHaveText('QA woven के लिए पहले लेने का समय चुनें।');
 assert.equal(await page.evaluate(()=>qa.calls.filter(call=>call.name.startsWith('submit_')||call.name==='read_my_city_commercial_pickup_quote').length),0);
 console.log('PASS malformed-calendar, failed, empty, moved and removed pickup times block stale checkout and preserve the rest of the bag');
}

async function reAddChangedOffer(page) {
 const panel=await boot(page);
 const woven=panel.locator('[data-commercial-bag-entry]').first();
 const retail=panel.locator('[data-commercial-bag-entry]').last();
 const add=changes=>page.evaluate(changes=>qa.mod.addCityCommercialOfferToBag({...qa.offers[0],...changes}),changes);
 for(const [card,slot] of [[woven,L1],[retail,L2]]){
  await card.getByRole('button',{name:'केंद्र के समय जाँचें'}).click();
  await card.locator('select').selectOption(slot);
 }
 assert.equal(await add({}),3);
 await expect(woven.locator('input')).toHaveValue('2');
 await expect(woven.locator('select')).toHaveValue(L1);
 assert.equal(await add({revision:2,unit_price_minor:2900}),4);
 await expect(woven.locator('input')).toHaveValue('3');
 await expect(woven.locator('select')).toHaveValue('');
 await expect(woven.locator('select option')).toHaveCount(1);
 await expect(retail.locator('select')).toHaveValue(L2);
 await woven.getByRole('button',{name:'केंद्र के समय जाँचें'}).click();
 await woven.locator('select').selectOption(L1);
 assert.equal(await add({revision:2,unit_price_minor:2900,location_name:'QA changed counter'}),5);
 await expect(woven.locator('input')).toHaveValue('4');
 await expect(woven.locator('select')).toHaveValue('');
 await expect(woven.locator('select option')).toHaveCount(1);
 await expect(retail.locator('input')).toHaveValue('1');
 await expect(retail.locator('select')).toHaveValue(L2);
 await panel.getByRole('button',{name:'सभी दाम और शर्तें जाँचें'}).click();
 await expect(panel.getByRole('status')).toContainText('QA woven के लिए पहले लेने का समय चुनें।');
 assert.equal(await page.evaluate(()=>qa.calls.filter(call=>call.name.startsWith('submit_')||call.name==='read_my_city_commercial_pickup_quote').length),0);
 console.log('PASS re-adding a changed offer clears only its stale slot and retains sibling quantity and time');
}

async function leaveDuringRecheck(page) {
 const panel=await boot(page);
 await review(panel);
 const confirmation=panel.locator('[data-commercial-batch-reviewed] input');
 const confirm=panel.getByRole('button',{name:'सभी ऑर्डर एक साथ पुष्टि करें'});
 await confirmation.check();
 await page.evaluate(()=>{qa.holdQuote=true;});
 await confirm.click();
 await page.waitForFunction(()=>Boolean(qa.releaseQuote));
 await page.evaluate(async ()=>{
  qa.mount.dispose();
  qa.releaseQuote();
  await new Promise(resolve=>setTimeout(resolve,0));
 });
 assert.equal(await page.evaluate(()=>qa.calls.filter(call=>call.name.startsWith('submit_')).length),0);
 await page.evaluate(()=>{qa.mount=qa.mod.mountCityCommercialBag('/workspace/customer/cart',qa.target);});

 const first=panel.locator('[data-commercial-bag-entry]').first();
 await first.locator('input').fill('2');
 await first.locator('input').dispatchEvent('change');
 await first.locator('select').selectOption(ALTERNATE);
 const checkPrices=panel.getByRole('button',{name:'सभी दाम और शर्तें जाँचें'});
 await page.evaluate(()=>{qa.releaseQuote=null;qa.holdQuote=true;});
 await checkPrices.click();
 await page.waitForFunction(()=>Boolean(qa.releaseQuote));
 await expect(first.locator('input')).toBeDisabled();
 await expect(first.locator('select')).toBeDisabled();
 await page.evaluate(()=>qa.releaseQuote());
 await expect(confirmation).not.toBeChecked();
 await confirmation.check();
 await confirm.click();
 await expect(panel.locator('[data-commercial-batch-receipt]')).toBeVisible();
 const writes=await page.evaluate(()=>qa.calls.filter(call=>call.name.startsWith('submit_')));
 assert.equal(writes.length,1);
 assert.equal(writes[0].args.p_entries[0].quantity,2);
 assert.equal(writes[0].args.p_entries[0].pickup_slot_id,ALTERNATE);
}

async function partialApprovalReadback(page) {
 const panel=await boot(page,{bagStatus:true});
 await review(panel);
 await panel.locator('[data-commercial-batch-reviewed] input').check();
 await panel.getByRole('button',{name:'सभी ऑर्डर एक साथ पुष्टि करें'}).click();
 const receipt=panel.locator('[data-commercial-batch-receipt]');
 await expect(receipt.getByText(/दर्ज करते समय कुल.*55/)).toBeVisible({timeout:3000});
 const refresh=receipt.getByRole('button',{name:'विक्रेताओं की स्थिति फिर देखें'});
 await page.evaluate(()=>{
  qa.holdOrders=true;
  qa.orderRows=qa.receipt.orders.map((item,index)=>({
   order_id:item.order_id,seller_of_record_id:item.seller_id,amount_minor:item.total_minor,
   mode:'test',currency:'INR',order_status:index?'SELLER_REJECTED':'SELLER_ACCEPTED',payment_status:'NOT_STARTED'
  }));
 });
 await refresh.press('Enter');
 await page.waitForFunction(()=>Boolean(qa.releaseOrders));
 await expect(refresh).toBeFocused();
 await refresh.press('Enter');
 await page.evaluate(()=>{qa.holdOrders=false;qa.releaseOrders();});
 const approved=receipt.getByText(/विक्रेता से स्वीकृत ऑर्डर की राशि.*30/);
 await expect(approved).toBeVisible();
 await expect(receipt.getByText(/मना किए गए ऑर्डर की मूल राशि.*25.*देय नहीं/)).toBeVisible();
 await expect(receipt.getByRole('button',{name:/भुगतान/})).toHaveCount(0);
 assert.equal(await page.evaluate(()=>qa.calls.filter(x=>x.name==='list_my_city_commercial_orders').length),1);
 await page.evaluate(()=>{qa.orderRows[0].amount_minor=2999;});
 await refresh.press('Enter');
 await expect(receipt.getByText('विक्रेताओं की वर्तमान स्थिति सत्यापित नहीं हुई। मेरे ऑर्डर में दोबारा जाँचें।')).toBeVisible();
 await expect(approved).toHaveCount(0);
 await page.evaluate(()=>{qa.orderRows[0].amount_minor=3000;qa.missingOrder=qa.orderRows.pop();});
 await refresh.press('Enter');
 await expect(receipt.getByText('विक्रेताओं की वर्तमान स्थिति सत्यापित नहीं हुई। मेरे ऑर्डर में दोबारा जाँचें।')).toBeVisible();
 await page.evaluate(()=>{qa.orderRows.push(qa.missingOrder);qa.orderRows[0].payment_status='CAPTURED';});
 await refresh.press('Enter');
 await expect(receipt.getByText('विक्रेताओं की वर्तमान स्थिति सत्यापित नहीं हुई। मेरे ऑर्डर में दोबारा जाँचें।')).toBeVisible();
 for(const next of ['PACKED','DELIVERED']){
  await page.evaluate(next=>{qa.orderRows[0].order_status=next;},next);
  await refresh.press('Enter');
  await expect(receipt.getByText('1 ऑर्डर का भुगतान दर्ज है। उसकी अलग स्थिति और रसीद मेरे ऑर्डर में देखें।',{exact:true})).toBeVisible();
  await expect(receipt.getByText(/दर्ज करते समय कुल.*55/)).toBeVisible();
  await expect(receipt.getByText(/मना किए गए ऑर्डर की मूल राशि.*25.*देय नहीं/)).toBeVisible();
  await expect(approved).toHaveCount(0);
  await expect(receipt.getByRole('button',{name:/भुगतान/})).toHaveCount(0);
 }
 await page.evaluate(()=>{qa.orderRows[0].order_status='SELLER_ACCEPTED';qa.orderRows[0].payment_status='NOT_STARTED';qa.failOrders=true;});
 await refresh.press('Enter');
 await expect(receipt.getByText('विक्रेताओं की वर्तमान स्थिति सत्यापित नहीं हुई। मेरे ऑर्डर में दोबारा जाँचें।')).toBeVisible();
 await page.evaluate(()=>{qa.failOrders=false;});
 await refresh.press('Enter');
 await expect(approved).toBeVisible();
 assert.equal(await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith('submit_')).length),1);
 await page.evaluate(()=>{qa.holdOrders=true;qa.releaseOrders=null;});
 await refresh.press('Enter');
 await page.waitForFunction(()=>Boolean(qa.releaseOrders));
 await page.evaluate(actor=>{qa.user=actor;window.dispatchEvent(new Event('gramsetu:staging-session-changed'));qa.releaseOrders();},OTHER);
 await expect(receipt).toHaveCount(0);
 await expect(approved).toHaveCount(0);
 console.log('PASS partial approval original and accepted totals, denied/missing readback, exact read and session change');
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const width of [390,1440]){let c=await b.newContext({viewport:{width,height:900},serviceWorkers:'block'});try{await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='https://offline-q05.invalid'||r.request().method()!=='GET')return r.abort();if(u.pathname==='/gramsetu/marketplace/')return r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="hi"><body></body></html>'});const localModule=['city-commercial-bag.js','city-commercial-public-disclosure.js'].find(name=>u.pathname==='/gramsetu/marketplace/'+name);if(localModule)return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(__dirname,'..',localModule),'utf8')});return r.abort();});let page=await c.newPage(),p=await boot(page,{unknownFirst:true});await expect(p.locator('[data-commercial-bag-entry]')).toHaveCount(2);const first=p.locator('[data-commercial-bag-entry]').first();await first.locator('input').fill('2');await first.locator('input').dispatchEvent('change');await review(p);await expect(p.locator('[data-commercial-batch-reviewed]')).toHaveCount(1);await p.locator('[data-commercial-batch-reviewed] input').check();const before=await page.evaluate(()=>qa.calls.length);await c.setOffline(true);await expect(p.getByRole('status')).toContainText('नेटवर्क नहीं है');await expect(p.locator('[data-commercial-batch-reviewed]')).toHaveCount(0);await expect(p.locator('[data-commercial-bag-entry]')).toHaveCount(0);assert.equal(await page.evaluate(()=>qa.calls.length),before);await c.setOffline(false);await expect(p.getByRole('status')).toContainText('नेटवर्क लौटा');assert.equal(await page.evaluate(()=>qa.calls.length),before);await expect(p.locator('[data-commercial-bag-entry]')).toHaveCount(0);await p.getByRole('button',{name:'सुरक्षित थैला फिर खोलें'}).click();await expect(first.locator('input')).toHaveValue('2');await p.getByRole('button',{name:'सभी दाम और शर्तें जाँचें'}).click();await expect(p.locator('[data-commercial-batch-reviewed]')).toHaveCount(1);assert.equal(await p.locator('[data-commercial-batch-reviewed] input').isChecked(),false);await p.locator('[data-commercial-batch-reviewed] input').check();await p.getByRole('button',{name:'सभी ऑर्डर एक साथ पुष्टि करें'}).click();await expect(p.getByRole('button',{name:'सर्वर से खरीदारी जाँचें'})).toBeVisible();assert.equal(await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith('submit_')).length),1);await c.setOffline(true);await expect(p.getByRole('button',{name:'सर्वर से खरीदारी जाँचें'})).toHaveCount(0);assert.equal(await page.evaluate(()=>qa.calls.filter(x=>x.name==='read_my_city_commercial_pickup_batch').length),0);await c.setOffline(false);await expect(p.getByRole('status')).toContainText('नेटवर्क लौटा');await expect(p.getByRole('button',{name:'वही अनुरोध फिर भेजें'})).toHaveCount(0);await p.getByRole('button',{name:'सुरक्षित थैला फिर खोलें'}).click();await p.getByRole('button',{name:'सर्वर से खरीदारी जाँचें'}).click();await expect(p.getByRole('button',{name:'वही अनुरोध फिर भेजें'})).toBeVisible();await c.setOffline(true);await expect(p.getByRole('button',{name:'वही अनुरोध फिर भेजें'})).toHaveCount(0);await c.setOffline(false);await p.getByRole('button',{name:'सुरक्षित थैला फिर खोलें'}).click();await expect(p.getByRole('button',{name:'वही अनुरोध फिर भेजें'})).toHaveCount(0);await p.getByRole('button',{name:'सर्वर से खरीदारी जाँचें'}).click();await p.getByRole('button',{name:'वही अनुरोध फिर भेजें'}).click();await expect(p.locator('[data-commercial-batch-receipt]')).toHaveCount(1);const writes=await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith('submit_')).map(x=>x.args));assert.equal(writes.length,2);assert.deepEqual(writes[0],writes[1]);
 // Account change during known outage clears all previous bag and receipt state.
 p=await boot(page);await expect(p.locator('[data-commercial-bag-entry]')).toHaveCount(2);await c.setOffline(true);await page.evaluate(({OTHER})=>{qa.user=OTHER;window.dispatchEvent(new Event('gramsetu:staging-session-changed'));},{OTHER});await expect(p.locator('[data-commercial-bag-entry]')).toHaveCount(0);await c.setOffline(false);await p.getByRole('button',{name:'सुरक्षित थैला फिर खोलें'}).click();await expect(p.locator('[data-commercial-bag-entry]')).toHaveCount(0);p=await boot(page);await expect(p.locator('[data-commercial-bag-entry]')).toHaveCount(2);await c.setOffline(true);await expect(p.locator('[data-commercial-bag-entry]')).toHaveCount(0);await page.evaluate(()=>{qa.user=null;});await c.setOffline(false);await p.getByRole('button',{name:'सुरक्षित थैला फिर खोलें'}).click();await expect(p.getByRole('status')).toContainText('पुराना थैला हटा दिया गया');assert.equal(await page.evaluate(()=>qa.mod.cityCommercialBagCount()),0);assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);await leaveDuringRecheck(page);await preSubmitReviewFeedback(page);await unavailableAfterBatchReview(page);await refreshPickupSlots(page);await reAddChangedOffer(page);await quotePickupBinding(page);await partialApprovalReadback(page);console.log('PASS '+width+' dropped unmounted confirmation, current quantity and slot, Q05 real offline/reconnect, retained quantity+slot draft, fresh consent, explicit readback, same-id replay, revoked retry after reconnect, account clear, no persistence');}finally{await c.close();}}}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1});
