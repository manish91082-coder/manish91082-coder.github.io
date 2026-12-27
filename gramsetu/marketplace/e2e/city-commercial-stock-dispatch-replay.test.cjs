// Browser regression for the legacy dispatch form. No database or provider.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');

const origin='https://gs-custody-test.invalid';
const moduleSource=fs.readFileSync(path.join(__dirname,'../city-commercial-stock.js'),'utf8');
async function run(browser,width){
 const page=await browser.newPage({viewport:{width,height:850}});
 try{
  await page.route('**/*',route=>{
   const file=new URL(route.request().url()).pathname;
   if(file==='/city-commercial-stock.js')return route.fulfill({body:moduleSource,contentType:'text/javascript'});
   return route.fulfill({body:'<!doctype html><html lang="hi"><main></main></html>',contentType:'text/html'});
  });
  await page.goto(origin);
  await page.evaluate(async()=>{
   const {mountCityCommercialStock}=await import('/city-commercial-stock.js');
   const actor='00000001-1111-4111-8111-111111111111';
   const lot='00000002-1111-4111-8111-111111111111';
   const route='00000003-1111-4111-8111-111111111111';
   const work={route_id:route,source_lot_id:lot,transfer_id:null,lot_code:'QA-LOT',product_name:'QA product',owner_name:'QA owner',source_site:'QA origin',destination_site:'QA counter',quantity:3,status:'DISPATCH_READY'};
   window.qa={reads:0,writes:[],publishHistory:false,acknowledgeDispatch:false,overrideHistoryQuantity:null,hideWork:false};
   const config={enabled:true,mode:'test',getSession:async()=>({user:{id:actor}}),callRpc:async(name,args)=>{
    if(name==='list_my_city_commercial_stock_dashboard'){
     qa.reads++;
     const history=qa.publishHistory?[{transfer_id:qa.writes.at(-1).p_transfer_id,product_name:work.product_name,owner_name:work.owner_name,source_site:work.source_site,destination_site:work.destination_site,dispatched_quantity:qa.overrideHistoryQuantity??qa.writes.at(-1).p_quantity,received_quantity:0,missing_quantity:0,status:'IN_TRANSIT'}]:[];
     return {mode:'test',actor_id:actor,lots:[],dispatch:qa.hideWork?[]:[work],receive:[],history};
    }
    if(name!=='dispatch_city_inventory_custody')throw Error('Unexpected call');
    qa.writes.push(args);
    if(qa.writes.length===1)await new Promise(resolve=>{qa.finishFirstWrite=resolve;});
    if(qa.acknowledgeDispatch)return {transfer_id:args.p_transfer_id,status:'DISPATCHED',quantity:args.p_quantity};
    throw Error('Synthetic response lost');
   }};
   window.remount=()=>{
    qa.mount?.dispose();
    qa.mount=mountCityCommercialStock(document.querySelector('main'),'seller','inventory',config);
   };
   remount();
  });
  const card=page.locator('[data-commercial-stock-section=dispatch] article');
  const quantity=card.locator('[name=quantity]'), evidence=card.locator('[name=evidence]');
  const submit=card.getByRole('button',{name:'माल भेजना दर्ज करें'});
  const send=()=>submit.click();
  const confirm=()=>card.locator('[name=confirmed]').check();
  const uncertain=card.getByText(/सर्वर की पुष्टि नहीं मिली/);
  const refreshButton=page.getByRole('button',{name:'स्टॉक फिर देखें'});
  const refresh=()=>refreshButton.click();
  await quantity.fill('1');await evidence.fill('a'.repeat(64));await confirm();
  await submit.focus();await page.keyboard.press('Enter');
  await page.waitForFunction(()=>Boolean(qa.finishFirstWrite));
  assert.equal(await refreshButton.evaluate(el=>el===document.activeElement),true);
  assert.equal(await refreshButton.getAttribute('aria-disabled'),'true');
  assert.equal(await refreshButton.getAttribute('aria-busy'),'true');
  await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(()=>[qa.writes.length,qa.reads]),[1,1]);
  await page.evaluate(()=>qa.finishFirstWrite());
  await uncertain.waitFor();
  assert.equal(await refreshButton.evaluate(el=>el===document.activeElement),true);
  assert.equal(await refreshButton.getAttribute('aria-disabled'),null);
  assert.equal(await quantity.getAttribute('readonly'),'', 'an uncertain dispatch must lock the original quantity');
  await refresh();await uncertain.waitFor();
  await page.evaluate(()=>remount());await uncertain.waitFor();
  assert.equal(await quantity.inputValue(),'1');
  assert.equal(await evidence.inputValue(),'a'.repeat(64));

  await quantity.evaluate(input=>{
   input.value='2';
   input.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await confirm();await send();
  assert.equal(await page.evaluate(()=>qa.writes.length),1);

  await quantity.evaluate(input=>{input.value='1';});
  await confirm();await send();await uncertain.waitFor();
  const calls=await page.evaluate(()=>qa.writes);
  assert.equal(calls.length,2);
  assert.deepEqual(calls[1],calls[0]);

  await page.evaluate(()=>{qa.publishHistory=true;});
  await refresh();
  await page.locator('[data-commercial-stock-history]').waitFor();
  assert.equal(await quantity.getAttribute('readonly'),null);
  assert.equal(await quantity.inputValue(),'');
  assert.equal(await page.evaluate(()=>qa.writes.length),2);
  console.log('PASS legacy stock dispatch uncertainty locks payload, preserves ID on refresh/remount, and resolves on matching history',width);
  await page.evaluate(()=>{qa.publishHistory=false;qa.acknowledgeDispatch=true;});
  await quantity.fill('2');await evidence.fill('b'.repeat(64));await confirm();await send();
  await page.getByText('माल भेजने की पुष्टि मिली। दर्ज मात्रा का मिलान अभी बाकी है। स्टॉक फिर देखें।',{exact:true}).waitFor();
  const assertReadOnly=async()=>{
   assert.equal(await quantity.inputValue(),'2');
   assert.equal(await quantity.getAttribute('readonly'),'');
   assert.equal(await evidence.inputValue(),'b'.repeat(64));
   assert.equal(await submit.isEnabled(),false);
  };
  await assertReadOnly();
  assert.equal(await page.getByText('आवाजाही सर्वर पर दर्ज हुई। नया रिकॉर्ड ऊपर है।',{exact:true}).count(),0);
  await page.evaluate(()=>remount());
  await card.getByText('माल भेजने की पुष्टि मिली। दर्ज मात्रा का मिलान बाकी है। स्टॉक फिर देखें।',{exact:true}).waitFor();
  await assertReadOnly();
  const awaiting='माल भेजने की पुष्टि मिली। दर्ज मात्रा का मिलान अभी बाकी है। स्टॉक फिर देखें।';
  await page.evaluate(()=>{qa.hideWork=true;});
  await refresh();
  await card.waitFor({state:'detached'});
  await page.getByRole('status').getByText(awaiting,{exact:true}).waitFor();
  assert.equal(await page.locator('[data-commercial-stock-history]').count(),0);
  assert.equal(await page.evaluate(()=>qa.writes.length),3);
  await page.evaluate(()=>{qa.hideWork=false;qa.publishHistory=true;qa.overrideHistoryQuantity=1;});
  await refresh();
  await page.locator('[data-commercial-stock-history]').waitFor();
  await assertReadOnly();
  await page.evaluate(()=>{qa.overrideHistoryQuantity=null;});
  await refresh();
  await page.waitForFunction(()=>document.querySelector('[name=quantity]')?.readOnly===false);
  assert.equal(await quantity.inputValue(),'');
  assert.equal(await page.getByText(awaiting,{exact:true}).count(),0);
  assert.equal(await page.evaluate(()=>qa.writes.length),3);
  console.log('PASS acknowledged stock dispatch remains read-only until the exact quantity appears in history',width);
 }finally{await page.close();}
}
async function runReceive(browser,width){
 const page=await browser.newPage({viewport:{width,height:850}});
 try{
  await page.route('**/*',route=>{
   const file=new URL(route.request().url()).pathname;
   if(file==='/city-commercial-stock.js')return route.fulfill({body:moduleSource,contentType:'text/javascript'});
   return route.fulfill({body:'<!doctype html><html lang="hi"><main></main></html>',contentType:'text/html'});
  });
  await page.goto(origin);
  await page.evaluate(async()=>{
   const {mountCityCommercialStock}=await import('/city-commercial-stock.js');
   const actor='00000001-1111-4111-8111-111111111111';
   const other='00000002-1111-4111-8111-111111111111';
   const work={route_id:'00000003-1111-4111-8111-111111111111',source_lot_id:null,transfer_id:'00000004-1111-4111-8111-111111111111',lot_code:'QA-RECEIPT',product_name:'QA receipt product',owner_name:'QA owner',source_site:'QA origin',destination_site:'QA counter',quantity:3,status:'RECEIPT_REQUIRED'};
   window.qa={actor,other,reads:0,writes:[],workQuantity:3,transferId:work.transfer_id,historyQuantity:null,acknowledge:false};
   const config={enabled:true,mode:'test',getSession:async()=>({user:{id:qa.actor}}),callRpc:async(name,args)=>{
    if(name==='list_my_city_commercial_stock_dashboard'){
     qa.reads++;
     const history=qa.actor===actor&&qa.historyQuantity!==null?[{transfer_id:qa.transferId,product_name:work.product_name,owner_name:work.owner_name,source_site:work.source_site,destination_site:work.destination_site,dispatched_quantity:3,received_quantity:qa.historyQuantity,missing_quantity:3-qa.historyQuantity,status:'SHORT_QUARANTINE'}]:[];
     return {mode:'test',actor_id:qa.actor,lots:[],dispatch:[],receive:qa.actor===actor?[{...work,transfer_id:qa.transferId,quantity:qa.workQuantity}]:[],history};
    }
    if(name!=='receive_city_inventory_custody'||qa.actor!==actor)throw Error('Unexpected call');
    qa.writes.push(args);
    if(!qa.acknowledge)throw Error('Synthetic receipt response lost');
    return {transfer_id:args.p_transfer_id,status:'SHORT_QUARANTINE',received_quantity:args.p_received_quantity,missing_quantity:3-args.p_received_quantity};
   }};
   window.remount=()=>{
    qa.mount?.dispose();
    qa.mount=mountCityCommercialStock(document.querySelector('main'),'franchise','operations',config);
   };
   remount();
  });
  const card=page.locator('[data-commercial-stock-section=receive] article');
  const quantity=card.locator('[name=quantity]'), evidence=card.locator('[name=evidence]');
  const condition=card.locator('[name=condition]'), confirm=card.locator('[name=confirmed]');
  const submit=card.getByRole('button',{name:'माल प्राप्त करना दर्ज करें'});
  const refresh=page.getByRole('button',{name:'स्टॉक फिर देखें'});
  await quantity.fill('2');await evidence.fill('a'.repeat(64));await condition.selectOption('NOT_INTACT');await confirm.check();
  await submit.press('Enter');
  await card.getByText(/सर्वर की पुष्टि नहीं मिली/).waitFor();
  assert.equal(await quantity.getAttribute('readonly'),'', 'an uncertain receipt must lock the original quantity');
  assert.equal(await submit.isDisabled(),true);
  await page.evaluate(()=>remount());
  await card.getByText(/यही मात्रा, हालत और प्रमाण फिर पक्का करें/).waitFor();
  assert.equal(await quantity.inputValue(),'2');
  assert.equal(await evidence.inputValue(),'a'.repeat(64));
  assert.equal(await condition.inputValue(),'NOT_INTACT');
  assert.equal(await condition.isDisabled(),true);
  assert.equal(await confirm.isChecked(),false);
  await quantity.evaluate(input=>{input.value='1';input.dispatchEvent(new Event('input',{bubbles:true}));});
  await confirm.check();await submit.click();
  assert.equal(await page.evaluate(()=>qa.writes.length),1);
  assert.equal(await quantity.inputValue(),'2');
  await page.evaluate(()=>{qa.workQuantity=4;});
  await refresh.click();
  await card.getByText(/भेजी गई मात्रा या मार्ग बदल गया है/).waitFor();
  assert.equal(await submit.isDisabled(),true);
  await page.evaluate(()=>{qa.workQuantity=3;qa.actor=qa.other;});
  await refresh.click();await card.waitFor({state:'detached'});
  assert.equal(await page.getByText(/पुरानी प्राप्ति की पुष्टि/).count(),0);
  await page.evaluate(()=>{qa.actor='00000001-1111-4111-8111-111111111111';});
  await refresh.click();await card.getByText(/यही मात्रा, हालत और प्रमाण फिर पक्का करें/).waitFor();
  await page.evaluate(()=>{qa.acknowledge=true;});
  await confirm.check();await submit.click();
  await card.getByText(/प्राप्ति की पुष्टि मिली/).waitFor();
  const writes=await page.evaluate(()=>qa.writes);
  assert.equal(writes.length,2);
  assert.deepEqual(writes[1],writes[0]);
  assert.equal(await submit.isDisabled(),true);
  await page.evaluate(()=>{qa.historyQuantity=1;});
  await refresh.click();
  await card.getByText(/दर्ज प्राप्ति का विवरण पिछले अनुरोध से मेल नहीं खाता/).waitFor();
  assert.equal(await submit.isDisabled(),true);
  await page.evaluate(()=>{qa.historyQuantity=2;});
  await refresh.click();await card.waitFor({state:'detached'});
  await page.evaluate(()=>{qa.historyQuantity=null;remount();});
  await page.getByText('इस खाते में आवाजाही का कोई अधिकृत रिकॉर्ड नहीं मिला।',{exact:true}).waitFor();
  assert.equal(await card.count(),0);
  assert.equal(await page.evaluate(()=>qa.writes.length),2);

  await page.evaluate(()=>{qa.transferId='00000005-1111-4111-8111-111111111111';qa.acknowledge=false;});
  await refresh.click();await card.waitFor();
  await quantity.fill('1');await evidence.fill('b'.repeat(64));await condition.selectOption('NOT_INTACT');await confirm.check();
  await submit.press('Enter');
  await card.getByText(/सर्वर की पुष्टि नहीं मिली/).waitFor();
  await page.evaluate(()=>{qa.historyQuantity=1;});
  await refresh.click();await card.waitFor({state:'detached'});
  await page.locator('[data-commercial-stock-history]').waitFor();
  assert.equal(await page.getByText(/आवाजाही सर्वर पर दर्ज हुई/).count(),0);
  assert.equal(await page.getByText(/प्राप्ति की पुष्टि मिली/).count(),0);
  assert.equal(await page.evaluate(()=>qa.writes.length),3);
  console.log('PASS matching history settles an uncertain receipt without a second write or a false acknowledgement',width);
  console.log('PASS uncertain stock receipt freezes exact original evidence, requires fresh queue, scopes retry and suppresses stale work after reconciliation',width);
 }finally{await page.close();}
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE,headless:true});
 try{for(const width of [1440,390]){await run(browser,width);await runReceive(browser,width);}}
 finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
