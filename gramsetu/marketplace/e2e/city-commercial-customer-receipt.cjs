// Real DOM + disposable DB RPC adapter; no backend exposed outside loopback.
const { chromium }=require('playwright');const assert=require('node:assert/strict');
(async()=>{const url=process.env.GS_RECEIPT_TEST_URL, f=JSON.parse(process.env.GS_RECEIPT_TEST_FIXTURE);const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE,args:['--no-sandbox']});
try{for(const width of [360,1280]){const ctx=await browser.newContext({viewport:{width,height:800},acceptDownloads:true});const page=await ctx.newPage();await page.goto(url);
await page.evaluate(async f=>{const m=await import('/city-commercial-customer-receipts.js');window.currentActor=f.buyer;
 const cfg={enabled:true,customerReceiptsEnabled:true,mode:'test',getSession:async()=>({user:{id:window.currentActor}}),callRpc:async(name,args)=>{const r=await fetch('/rpc/'+name,{method:'POST',headers:{'Content-Type':'application/json','X-Test-Actor':window.currentActor},body:JSON.stringify(args)});if(!r.ok)throw Error('rpc');return r.json();}};
 window.demo=m.mountCityCommercialCustomerReceipts(document.querySelector('main'),'customer','orders',cfg);},f);
 await page.getByText(/सामान लेने या डिलीवरी की ताज़ा स्थिति मेरे ऑर्डर में देखें/).waitFor();
 const card=page.locator('article').filter({hasText:f.order_number});await card.getByRole('button',{name:'पावती खोलें'}).click();await card.getByText('यह टैक्स इनवॉइस नहीं है।',{exact:false}).waitFor();
 assert(await card.locator('pre').textContent().then(s=>s.includes('QA-RECEIPT-')&&s.includes('मूल प्राप्त भुगतान')&&s.includes('ऑर्डर में दर्ज कर राशि')));
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
 const original=await card.locator('pre').textContent();
 const refresh=page.getByRole('button',{name:'पावती सूची फिर देखें'});
 let listReads=0,failList=true,failDetail=false;
 let sawList,finishList;
 const listStarted=new Promise(resolve=>{sawList=resolve;});
 const listReleased=new Promise(resolve=>{finishList=resolve;});
 await page.route('**/rpc/list_my_city_commercial_customer_receipt_orders',async route=>{
  listReads++;
  if(!failList)return route.continue();
  failList=false;sawList();
  await listReleased;
  return route.fulfill({status:503,json:{error:'synthetic unavailable'}});
 });
 await page.route('**/rpc/read_my_city_commercial_customer_receipt',async route=>{
  if(!failDetail)return route.continue();
  failDetail=false;
  return route.fulfill({status:503,json:{error:'synthetic unavailable'}});
 });
 const unavailable=page.getByText('पावती सत्यापित नहीं हुई।',{exact:false});
 try{
  await refresh.press('Enter');await listStarted;
  assert.equal(await refresh.getAttribute('aria-disabled'),'true');
  assert(await refresh.evaluate(button=>button===document.activeElement));
  assert.equal(await page.locator('pre').count(),0);
  await refresh.press('Enter');
  assert.equal(listReads,1);
 }finally{finishList();}
 await unavailable.waitFor();
 assert(await refresh.evaluate(button=>button===document.activeElement));
 assert.equal(await page.getByText('अभी कोई सत्यापित प्राप्त भुगतान नहीं है।',{exact:true}).count(),0);
 await refresh.press('Enter');
 failDetail=true;
 await card.getByRole('button',{name:'पावती खोलें'}).press('Enter');
 await unavailable.waitFor();
 assert(await refresh.evaluate(button=>button===document.activeElement));
 assert.equal(await page.getByRole('button',{name:'पावती डाउनलोड करें (TXT)'}).count(),0);
 await refresh.press('Enter');
 await card.getByRole('button',{name:'पावती खोलें'}).press('Enter');
 await card.locator('pre').waitFor();
 assert.equal(await card.locator('pre').textContent(),original);
 assert.equal(listReads,3);
 console.log('PASS receipt refresh and detail failures, explicit retry, exact original amount and keyboard focus',width);
 const [download]=await Promise.all([page.waitForEvent('download'),card.getByRole('button',{name:'पावती डाउनलोड करें (TXT)'}).click()]);assert(download.suggestedFilename().startsWith('QA-RECEIPT-')&&download.suggestedFilename().endsWith('.txt'));
 await page.evaluate(actor=>window.currentActor=actor,f.other);await card.getByRole('button',{name:'पावती डाउनलोड करें (TXT)'}).click();await page.getByText('पावती सत्यापित नहीं हुई।',{exact:false}).waitFor();assert.equal(await page.locator('pre').count(),0);
 await page.getByRole('button',{name:'पावती सूची फिर देखें'}).click();await page.getByText('अभी कोई सत्यापित प्राप्त भुगतान नहीं है।').waitFor();assert.equal(await page.locator('article').count(),0);await ctx.close();}
 console.log('PASS actual owner-only receipt browser at 360/1280, TXT download, account switch denial and no spill');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
