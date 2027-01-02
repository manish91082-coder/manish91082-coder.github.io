import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {currentBatchStatus} from './batch-current-status.mjs';
const root=new URL('../../../../gramsetu/marketplace/',import.meta.url);
const require=createRequire(new URL('e2e/package.json',root));
const {chromium}=require('playwright');
const hash=x=>createHash('sha256').update(x).digest('hex');
const source={};
for(const [f,d] of [['city-commercial-buyer.js','ca76e03df8c4f76da47098cc20b34d5f4915faff0255ed2fd0f0dd222a2dbdec'],['city-commercial-public-disclosure.js','6dbea96afb43af2c123bded81b71c74654fce20f6668a4045ed1799245965f33']]){
 const b=await readFile(new URL(f,root));assert.equal(hash(b),d);source[f]=b;
}
source['batch-current-status.mjs']=await readFile(new URL('./batch-current-status.mjs',import.meta.url));
const fixture=JSON.parse(await readFile(process.argv[2],'utf8'));
const before=currentBatchStatus(fixture.original,fixture.before),after=currentBatchStatus(fixture.original,fixture.after);
assert.equal(before.remainingMinor,6000);assert.equal(before.approvedMinor,3000);assert.equal(before.pendingMinor,3000);assert.equal(after.originalMinor,6000);assert.equal(after.remainingMinor,3000);assert.equal(after.approvedMinor,3000);assert.equal(after.declinedMinor,3000);assert.equal(after.paymentAuthority,false);
for(const bad of [fixture.after.slice(0,1),[...fixture.after,fixture.after[0]],fixture.after.map(x=>({...x,amount_minor:x.amount_minor+1})),fixture.after.map(x=>({...x,seller_of_record_id:'b'.repeat(8)+'-bbbb-bbbb-bbbb-bbbbbbbbbbbb'})),fixture.after.map(x=>({...x,payment_status:'CAPTURED'}))])assert.throws(()=>currentBatchStatus(fixture.original,bad),/E05_CURRENT_STATUS_UNAVAILABLE/);
assert.throws(()=>currentBatchStatus({...fixture.original,total_minor:1},fixture.after),/E05_CURRENT_STATUS_UNAVAILABLE/);
assert.throws(()=>currentBatchStatus(null,[]),/E05_CURRENT_STATUS_UNAVAILABLE/);
console.log('PASS typed narrow projection of actual canonical rows; original ₹60, post-decline remaining ₹30, seven missing/duplicate/price/seller/payment/receipt denials');
const origin='https://gramsetu-fixture.invalid';
const html=`<!doctype html><html lang="hi"><meta charset="utf-8"><main id="app"></main><aside id="batch"></aside><script type="module">
import {configureCityCommercialBuyer,mountCityCommercialBuyer} from '/city-commercial-buyer.js';
import {currentBatchStatus,renderCurrentBatchStatus} from '/batch-current-status.mjs';
const read=async(url,options={})=>{const r=await fetch(url,options);if(!r.ok)throw Error('fixture deny');return r.json()};
const getSession=()=>read('/fixture/session');
const rpc=(name,args)=>read('/fixture/read',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,args})});
configureCityCommercialBuyer({enabled:true,mode:'test',getSession,callRpc:rpc,
 startPayment:()=>{throw Error('payment disabled in controlled review')},openPaymentCheckout:()=>{throw Error('payment disabled')},confirmPaymentCheckout:()=>{throw Error('payment disabled')}});
mountCityCommercialBuyer('/workspace/customer/orders',document.getElementById('app'));
let generation=0;
window.loadSummary=async()=>{const g=++generation,target=document.getElementById('batch');target.replaceChildren();
 try{const first=await getSession();const current=await read('/fixture/recovered');const last=await getSession();
  if(g!==generation||first?.user?.id!==last?.user?.id)return;
  renderCurrentBatchStatus(target,currentBatchStatus(current.receipt,current.orders));
 }catch{if(g===generation)renderCurrentBatchStatus(target,null)}};
window.addEventListener('gramsetu:staging-session-changed',window.loadSummary);window.loadSummary();
</script></html>`;
const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});
  const errors=[],calls=[];page.on('pageerror',e=>errors.push(e.message));
  let actor=fixture.buyer,stage='before';
  await page.route('**/*',async route=>{
   const r=route.request(),u=new URL(r.url());if(u.origin!==origin)return route.abort();
   const json=x=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(x)});
   if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:html});
   if(source[u.pathname.slice(1)])return route.fulfill({contentType:'text/javascript',body:source[u.pathname.slice(1)]});
   if(u.pathname==='/fixture/session')return json({user:{id:actor}});
   if(u.pathname==='/fixture/recovered'){calls.push('recovered');return json(actor===fixture.buyer?{receipt:fixture.original,orders:fixture[stage]}:fixture.denied[actor]||{receipt:null,orders:[]});}
   if(u.pathname==='/fixture/read'&&r.method()==='POST'){
    const body=r.postDataJSON();calls.push(body.name);
    assert.deepEqual(body,{name:'list_my_city_commercial_orders',args:{p_limit:20}});
    return json(actor===fixture.buyer?fixture[stage]:fixture.denied[actor]?.orders||[]);
   }
   return route.fulfill({status:404});
  });
  await page.goto(origin+'/');
  const accepted=page.locator('[data-commercial-order="'+fixture.accepted+'"]');
  const declined=page.locator('[data-commercial-order="'+fixture.declined+'"]');
  await accepted.getByText(/विक्रेता ने स्वीकार किया/).waitFor();
  await declined.getByText(/विक्रेता की मंज़ूरी बाकी/).waitFor();
  await page.locator('[data-batch-status=remaining]').getByText(/60/).waitFor();
  assert.equal(await accepted.getByRole('button',{name:'सुरक्षित भुगतान खोलें'}).count(),1);
  assert.equal(await declined.getByRole('button',{name:'सुरक्षित भुगतान खोलें'}).count(),0);
  stage='after';
  await page.reload();
  await accepted.getByText(/विक्रेता ने स्वीकार किया/).waitFor();
  await declined.getByText(/विक्रेता ने मना किया/).waitFor();
  await page.locator('[data-batch-status=remaining]').getByText(/30/).waitFor();
  assert.match(await page.locator('[data-batch-status=original]').textContent(),/60/);
  assert.match(await page.locator('[data-batch-status=declined]').textContent(),/30.*देय नहीं/);
  assert.equal(await accepted.getByRole('button',{name:'सुरक्षित भुगतान खोलें'}).count(),1);
  assert.equal(await declined.getByRole('button',{name:'सुरक्षित भुगतान खोलें'}).count(),0);
  for(const foreign of Object.keys(fixture.denied)){
   actor=foreign;await page.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));
   await page.locator('[data-batch-status=unavailable]').waitFor();
   await page.getByText('अभी कोई ऑर्डर नहीं मिला।').waitFor();
   assert.equal(await page.locator('[data-commercial-order]').count(),0);
   assert.equal(await page.getByRole('button',{name:'सुरक्षित भुगतान खोलें'}).count(),0);
  }
  actor=fixture.buyer;await page.reload();await declined.getByText(/विक्रेता ने मना किया/).waitFor();await page.locator('[data-batch-status=remaining]').getByText(/30/).waitFor();
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert.deepEqual(errors,[]);assert(calls.every(x=>['recovered','list_my_city_commercial_orders'].includes(x)));
  await page.close();console.log('PASS exact buyer browser module + detached current batch evaluator; reload after native decline, pending→declined, accepted payment affordance only, foreign buyer/sellers denied, fresh reload '+width);
 }
}finally{await browser.close()}
