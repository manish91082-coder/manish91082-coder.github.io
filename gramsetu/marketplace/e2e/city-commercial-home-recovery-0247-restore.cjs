// Actual Chromium rendering with controlled fixture queue. Native projection tested separately.
const {chromium}=require('playwright'),{expect}=require('@playwright/test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','city-commercial-home.js'),'utf8'),origin='https://home-recovery-review.invalid';
const A='11111111-1111-4111-8111-111111111111',O='22222222-2222-4222-8222-222222222222',Z='33333333-3333-4333-8333-333333333333',proof='a'.repeat(64);
const current=new Date(),past=new Date(+current-1000).toISOString(),future=new Date(+current+600000).toISOString();
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
 try{
  for(const width of [390,1440]){
   const c=await b.newContext({viewport:{width,height:850},serviceWorkers:'block'});
   try{
    await c.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin||r.request().method()!=='GET'||u.search||u.hash)return r.abort('blockedbyclient');if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="hi"><body><main></main></body></html>'});if(u.pathname==='/city-commercial-home.js')return r.fulfill({contentType:'text/javascript',body:source});return r.abort('blockedbyclient');});
    const p=await c.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(origin+'/');
    const mount=async(role,action,recovery,foreign=false,enabled=true)=>{
     await p.evaluate(async({role,action,recovery,foreign,enabled,A,O,Z,proof,past,future})=>{
      if(window.fix?.component)window.fix.component.dispose();const mod=await import('/city-commercial-home.js'),panel=document.querySelector('main');
      const r=role==='customer'?'BUYER':role==='seller'?'SELLER':'COURIER',row={order_id:O,product_name:'QA synthetic handloom',quantity:1,total_minor:3000,order_status:'PACKED',payment_status:'CAPTURED',action,eligible_until:future,opens_at:past,closes_at:future};if(recovery!==null)row.recovery_status=recovery;
      const data={reads:0,proofReads:0,methods:[]};
      data.component=mod.mountCityCommercialHome(panel,role,role==='delivery'?'deliveries':'orders',{enabled:true,homeTestEnabled:enabled,mode:'test',getSession:async()=>({user_id:A}),readHomeProof:()=>{data.proofReads++;return proof;},callRpc:async(name,args)=>{data.methods.push(name);if(name==='list_my_city_commercial_home_work'){data.reads++;return {mode:'test',role:r,actor_id:foreign?Z:A,rows:[row]};}if(name==='list_my_city_commercial_home_address_reviews')return [];if(name==='list_my_city_commercial_home_checkout_options')return {mode:'test',role:r,actor_id:A,rows:[]};throw Error('unexpected mutation or destination read');}});
      window.fix=data;
     },{role,action,recovery,foreign,enabled,A,O,Z,proof,past,future});
    };
    const ready=()=>expect(p.getByText('वर्तमान रिकॉर्ड सर्वर से सत्यापित हैं।',{exact:true})).toBeVisible();
    const failed=()=>expect(p.getByText('रिकॉर्ड सत्यापित नहीं हुआ। खाता और कनेक्शन फिर जाँचें।',{exact:true})).toBeVisible();
    const handover=()=>p.getByRole('button',{name:'ग्राहक को माल सौंपना दर्ज करें'});
    const proofBtn=()=>p.getByRole('button',{name:'अपना एक बार उपयोग वाला प्रमाण देखें'});
    await mount('delivery','HANDOVER',null);await ready();await expect(handover()).toBeVisible();await expect(p.getByRole('button',{name:'नियुक्त गंतव्य जाँचें'})).toBeVisible();
    await mount('customer','NONE',null);await ready();await expect(proofBtn()).toBeVisible();await proofBtn().click();await expect(p.getByText(proof,{exact:true})).toBeVisible();
    for(const held of ['FAILED_HELD','RETURN_OFFERED_HELD','RETURNED_TO_SOURCE_HELD'])for(const role of ['customer','seller','delivery']){
     await mount(role,'NONE',held);await ready();await expect(p.getByText('स्वतंत्र संचालन समीक्षा बाकी है। अभी डिलीवरी का प्रमाण न दें, नया शुल्क या भुगतान नहीं जोड़ा गया है।',{exact:true})).toBeVisible();
     await expect(handover()).toHaveCount(0);await expect(proofBtn()).toHaveCount(0);await expect(p.getByRole('button',{name:'नियुक्त गंतव्य जाँचें'})).toHaveCount(0);await expect(p.locator('input[type=password]')).toHaveCount(0);await expect(p.getByText(proof,{exact:true})).toHaveCount(0);
     assert.equal(await p.evaluate(()=>window.fix.proofReads),0);assert((await p.evaluate(()=>window.fix.methods)).every(n=>n.startsWith('list_')));
    }
    for(const [action,recovery,foreign] of [['HANDOVER','FAILED_HELD',false],['NONE','UNKNOWN_HELD',false],['NONE','FAILED_HELD',true]]){
     await mount('delivery',action,recovery,foreign);await failed();await expect(handover()).toHaveCount(0);await expect(p.getByRole('button',{name:'नियुक्त गंतव्य जाँचें'})).toHaveCount(0);
    }
    await p.evaluate(async({A,O,Z,past,future})=>{
     window.fix.component.dispose();
     const {mountCityCommercialHome}=await import('/city-commercial-home.js');
     const panel=document.querySelector('main');
     let actor=A, holdRead=true;
     const state=window.sessionQA={reads:[],writes:[],switchTo(next){
      actor=next;
      window.dispatchEvent(new Event('gramsetu:staging-session-changed'));
     }};
     state.component=mountCityCommercialHome(panel,'seller','orders',{
      enabled:true,homeTestEnabled:true,mode:'test',getSession:async()=>({user_id:actor}),
      callRpc:async name=>{
       const requestActor=actor;
       if(name==='accept_city_commercial_home_order'){
        state.writes.push(requestActor);
        await new Promise(resolve=>{state.releaseWrite=resolve;});
        return O;
       }
       if(name!=='list_my_city_commercial_home_work')throw Error('Unexpected request');
       state.reads.push(requestActor);
       if(holdRead){
        holdRead=false;
        await new Promise(resolve=>{state.releaseRead=resolve;});
       }
       const product=requestActor===A?'QA खाते का पहला ऑर्डर':'QA खाते का दूसरा ऑर्डर';
       return {mode:'test',role:'SELLER',actor_id:requestActor,rows:[{
        order_id:O,product_name:product,quantity:1,total_minor:3000,order_status:'ORDER_CREATED',
        payment_status:'NO_PAYMENT',action:'ACCEPT',eligible_until:future,opens_at:past,closes_at:future
       }]};
      }
     });
     window.fix=state;
    },{A,O,Z,past,future});
    await p.waitForFunction(()=>window.sessionQA.releaseRead);
    await p.evaluate(({A,Z})=>{
     sessionQA.switchTo(Z);sessionQA.switchTo(A);sessionQA.switchTo(Z);sessionQA.releaseRead();
    },{A,Z});
    await expect(p.getByRole('heading',{name:'QA खाते का दूसरा ऑर्डर'})).toBeVisible();
    await expect(p.getByRole('heading',{name:'QA खाते का पहला ऑर्डर'})).toHaveCount(0);
    assert.deepEqual(await p.evaluate(()=>sessionQA.reads),[A,Z]);
    await p.getByRole('checkbox').check();
    await p.getByRole('button',{name:'ऑर्डर स्वीकार करें'}).click();
    await p.waitForFunction(()=>window.sessionQA.releaseWrite);
    await p.evaluate(first=>{sessionQA.switchTo(first);sessionQA.releaseWrite();},A);
    await expect(p.getByRole('heading',{name:'QA खाते का पहला ऑर्डर'})).toBeVisible();
    await ready();
    await expect(p.getByRole('heading',{name:'QA खाते का दूसरा ऑर्डर'})).toHaveCount(0);
    assert.deepEqual(await p.evaluate(()=>sessionQA.reads),[A,Z,A]);
    assert.deepEqual(await p.evaluate(()=>sessionQA.writes),[Z]);
    console.log('PASS coalesced account-change refresh after held read and held seller acceptance '+width);
    await p.evaluate(async({A,O,Z,past,future})=>{
     window.fix.component.dispose();
     const {mountCityCommercialHome}=await import('/city-commercial-home.js');
     const state=window.quoteQA={writes:[],reads:[]};
     const address=(id,district)=>({review_id:id,district,pincode:'456001',confirmed:true,review_current:true});
     state.component=mountCityCommercialHome(document.querySelector('main'),'customer','orders',{
      enabled:true,homeTestEnabled:true,mode:'test',getSession:async()=>({user_id:A}),
      callRpc:async(name,args)=>{
       const response=rows=>({mode:'test',role:'BUYER',actor_id:A,rows});
       if(name==='list_my_city_commercial_home_work')return response([]);
       if(name==='list_my_city_commercial_home_address_reviews')return [address(A,'QA पहला पता'),address(Z,'QA दूसरा पता')];
       if(name==='list_my_city_commercial_home_checkout_options')return response([{
        scope_id:O,slot_id:O,contract_id:O,product_name:'QA pack',seller_name:'QA seller',pincode:'456001',
        max_quantity:3,unit_price_minor:100,tax_per_unit_minor:0,delivery_fee_minor:20,opens_at:past,closes_at:future
       }]);
       if(name==='read_my_city_commercial_home_quote'){
        state.reads.push([args.p_address_review_id,args.p_quantity]);
        await new Promise(resolve=>{state.release=resolve;});
        return {
         home_quote_scope_id:O,slot_id:O,address_review_id:args.p_address_review_id,quantity:args.p_quantity,
         currency:'INR',status:'REVIEW_ONLY_NOT_BOOKABLE',home_delivery_active:false,reserved:false,
         home_terms_sha256:'a'.repeat(64),product_name:'QA pack',seller_name:'QA seller',delivery_pin:'456001',
         unit_price_minor:100,subtotal_minor:100*args.p_quantity,tax_minor:0,delivery_fee_minor:20,
         total_minor:100*args.p_quantity+20,opens_at:past,closes_at:future,review_until:future
        };
       }
       if(name==='submit_my_city_commercial_home_checkout'){
        state.writes.push([args.p_address_review,args.p_quantity,args.p_confirmed]);return O;
       }
       throw Error('Unexpected request');
      }
     });
     window.fix=state;
    },{A,O,Z,past,future});
    const quote=p.getByRole('button',{name:'सही कुल भाव देखें'});
    const checkout=p.getByRole('button',{name:'टेस्ट ऑर्डर दर्ज करें'});
    const quantity=p.getByLabel('पैक की संख्या');
    const address=p.getByLabel('अपना जाँचा पता');
    const waitQuote=reads=>p.waitForFunction(count=>window.quoteQA.reads.length===count,reads);
    await quote.click();await waitQuote(1);
    await quantity.fill('2');
    await p.evaluate(()=>window.quoteQA.release());
    await expect(quote).toBeEnabled();await expect(checkout).toHaveCount(0);

    await quote.click();await waitQuote(2);
    await address.selectOption(Z);
    await p.evaluate(()=>window.quoteQA.release());
    await expect(quote).toBeEnabled();await expect(checkout).toHaveCount(0);
    assert.deepEqual(await p.evaluate(()=>window.quoteQA.writes),[]);

    await quote.click();await waitQuote(3);
    await p.evaluate(()=>window.quoteQA.release());
    await expect(checkout).toBeVisible();
    await expect(p.getByText('QA दूसरा पता · 456001',{exact:true}).last()).toBeVisible();
    await p.getByRole('checkbox').check();
    await checkout.click();
    await expect(p.getByText(/टेस्ट ऑर्डर सर्वर पर दर्ज हुआ/)).toBeVisible();
    assert.deepEqual(await p.evaluate(()=>window.quoteQA.writes),[[Z,2,true]]);
    console.log('PASS stale quantity and address quotes discarded; fresh quote submits once '+width);
    await mount('delivery','NONE','FAILED_HELD',false,false);await expect(p.locator('main')).toBeEmpty();assert.equal(await p.evaluate(()=>window.fix.reads),0);
    assert.deepEqual(errors,[]);assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0);
    console.log('PASS actual Chromium controlled recovery projection '+width+': three held states/three roles, proof hidden, no mutation/destination, invalid/foreign/default-off, successful prior nonheld controls unchanged');
   }finally{await c.close();}
  }
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exit(1)});
