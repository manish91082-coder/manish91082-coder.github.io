// Real DOM + disposable DB RPC adapter; no backend exposed outside loopback.
const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const { readFile }=require('node:fs/promises');

async function mountReceiptPage(page,url,actor){
 await page.goto(url);
 await page.evaluate(async actor=>{
  const module=await import('/city-commercial-customer-receipts.js');
  window.currentActor=actor;
  const config={enabled:true,customerReceiptsEnabled:true,mode:'test',
   getSession:async()=>({user:{id:window.currentActor}}),
   async callRpc(name,args){
    const response=await fetch('/rpc/'+name,{method:'POST',headers:{'Content-Type':'application/json','X-Test-Actor':window.currentActor},body:JSON.stringify(args)});
    if(!response.ok)throw Error('Receipt request failed');
    return response.json();
   }
  };
  module.mountCityCommercialCustomerReceipts(document.querySelector('main'),'customer','orders',config);
 },actor);
}

const receiptCard=(page,orderNumber)=>page.locator('article').filter({hasText:orderNumber});
async function downloadReceipt(page,card){
 const [download]=await Promise.all([
  page.waitForEvent('download',{timeout:6000}),
  card.getByRole('button',{name:'पावती डाउनलोड करें (TXT)'}).click()
 ]);
 return {name:download.suggestedFilename(),content:await readFile(await download.path(),'utf8')};
}

(async()=>{const url=process.env.GS_RECEIPT_TEST_URL, f=JSON.parse(process.env.GS_RECEIPT_TEST_FIXTURE);const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE,args:['--no-sandbox']});
try{for(const width of [360,1280]){
 const options={viewport:{width,height:800},acceptDownloads:true};
 const ctx=await browser.newContext(options),page=await ctx.newPage();
 await mountReceiptPage(page,url,f.buyer);
 await page.getByText(/सामान लेने या डिलीवरी की ताज़ा स्थिति मेरे ऑर्डर में देखें/).waitFor();
 const card=receiptCard(page,f.order_number);await card.getByRole('button',{name:'पावती खोलें'}).click();await card.getByText('यह टैक्स इनवॉइस नहीं है।',{exact:false}).waitFor();
 assert(await card.locator('pre').textContent().then(s=>s.includes('QA-RECEIPT-')&&s.includes('मूल प्राप्त भुगतान')&&s.includes('ऑर्डर में दर्ज कर राशि')));
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
 const original=await card.locator('pre').textContent();
 const refresh=page.getByRole('button',{name:'पावती सूची फिर देखें'});
 let listReads=0,failList=true,duplicateList=false,failDetail=false,detailVariant=null;
 let sawList,finishList;
 const listStarted=new Promise(resolve=>{sawList=resolve;});
 const listReleased=new Promise(resolve=>{finishList=resolve;});
 await page.route('**/rpc/list_my_city_commercial_customer_receipt_orders',async route=>{
  listReads++;
  if(duplicateList){
   duplicateList=false;
   const response=await route.fetch();
   assert(response.ok());
   const rows=await response.json();
   const row=rows.find(item=>item.orderNumber===f.order_number);
   assert(row);
   const lowerOrderId=row.orderId.toLowerCase();
   const upperOrderId=row.orderId.toUpperCase();
   assert.notEqual(lowerOrderId,upperOrderId);
   const otherRows=rows.filter(item=>item!==row);
   return route.fulfill({response,json:[...otherRows,{...row,orderId:lowerOrderId},{...row,orderId:upperOrderId,orderNumber:'QA-CONFLICT'}]});
  }
  if(!failList)return route.continue();
  failList=false;sawList();
  await listReleased;
  return route.fulfill({status:503,json:{error:'synthetic unavailable'}});
 });
 let detailGate=null, detailReads=0;
 await page.route('**/rpc/read_my_city_commercial_customer_receipt',async route=>{
  detailReads++;
  if(detailGate){
   const gate=detailGate;
   detailGate=null;
   gate.started();
   await gate.released;
  }
  if(failDetail){
   failDetail=false;
   return route.fulfill({status:503,json:{error:'synthetic unavailable'}});
  }
  if(!detailVariant)return route.continue();
  const variant=detailVariant;
  detailVariant=null;
  if(variant==='unavailable')return route.fulfill({json:null});
  const response=await route.fetch();
  assert(response.ok());
  const original=await response.json();
  const value=variant==='reordered'
   ?Object.fromEntries(Object.entries(original).reverse())
   :variant==='missingOffset'
    ?{...original,capturedAt:original.capturedAt.replace(/(?:Z|[+-]\d{2}:\d{2})$/,'')}
    :{...original,taxMinor:original.taxMinor+100,captureMinor:original.captureMinor+100};
  return route.fulfill({response,json:value});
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
 const open=card.getByRole('button',{name:'पावती खोलें'});
 let detailStarted,releaseDetail;
 const pendingDetail=new Promise(resolve=>{detailStarted=resolve;});
 detailGate={started:detailStarted,released:new Promise(resolve=>{releaseDetail=resolve;})};
 const readsBeforeOpen=detailReads;
 try{
  await open.press('Enter');
  await pendingDetail;
  await page.getByRole('status').filter({hasText:/^सर्वर से पावती खुल रही है…$/}).waitFor({timeout:3000});
  assert(await open.evaluate(button=>button===document.activeElement));
  await open.press('Enter');
  assert.equal(detailReads,readsBeforeOpen+1);
 }finally{releaseDetail();}
 await page.getByRole('status').filter({hasText:/^मूल भुगतान पावती खुल गई।$/}).waitFor({timeout:3000});
 await card.locator('pre').waitFor();
 assert(await open.evaluate(button=>button===document.activeElement));
 assert.equal(await card.locator('pre').textContent(),original);
 assert.equal(listReads,3);
 console.log('PASS receipt refresh and detail failures, explicit retry, exact original amount and keyboard focus',width);
 detailVariant='unavailable';
 await open.press('Enter');
 await page.getByRole('status').filter({hasText:/^उपयुक्त पावती नीति\/सत्यापन अभी उपलब्ध नहीं।$/}).waitFor();
 assert.equal(await card.locator('pre').count(),0);
 assert.equal(await card.getByRole('button',{name:'पावती डाउनलोड करें (TXT)'}).count(),0);
 assert(await open.evaluate(button=>button===document.activeElement));
 detailVariant='missingOffset';
 await card.getByRole('button',{name:'पावती खोलें'}).press('Enter');
 await unavailable.waitFor();
 assert.equal(await page.locator('pre').count(),0);
 assert.equal(await page.getByRole('button',{name:'पावती डाउनलोड करें (TXT)'}).count(),0);
 await refresh.press('Enter');
 await card.getByRole('button',{name:'पावती खोलें'}).press('Enter');
 await card.locator('pre').waitFor();
 assert.equal(await card.locator('pre').textContent(),original);
 console.log('PASS receipt missing time-zone offset stays hidden and valid retry restores original',width);
 detailVariant='reordered';
 const save=card.getByRole('button',{name:'पावती डाउनलोड करें (TXT)'});
 let downloadStarted,releaseDownload;
 const pendingDownload=new Promise(resolve=>{downloadStarted=resolve;});
 detailGate={started:downloadStarted,released:new Promise(resolve=>{releaseDownload=resolve;})};
 const readsBeforeDownload=detailReads;
 const receiptStatus=page.getByRole('status').filter({hasText:/पावती/});
 let completedDownload,pendingDownloadMessage;
 try{
  await save.press('Enter');
  await pendingDownload;
  pendingDownloadMessage=await receiptStatus.textContent();
  assert.equal(await save.getAttribute('aria-disabled'),'true');
  assert(await save.evaluate(button=>button===document.activeElement));
  await save.press('Enter');
  assert.equal(detailReads,readsBeforeDownload+1);
  completedDownload=page.waitForEvent('download',{timeout:6000});
 }finally{releaseDownload();}
 const downloaded=await completedDownload;
 assert.equal(pendingDownloadMessage,'डाउनलोड से पहले सर्वर से पावती सत्यापित हो रही है…');
 const download={name:downloaded.suggestedFilename(),content:await readFile(await downloaded.path(),'utf8')};
 await page.getByRole('status').filter({hasText:/^मूल भुगतान पावती डाउनलोड हुई।$/}).waitFor();
 assert.equal(await save.getAttribute('aria-disabled'),null);
 assert(await save.evaluate(button=>button===document.activeElement));
 const documentNumber=original.split('\n').find(line=>line.startsWith('पावती: ')).slice('पावती: '.length);
 assert.match(documentNumber,/^QA-RECEIPT-/);
 assert.deepEqual(download,{name:documentNumber+'.txt',content:original});
 let unexpectedDownloads=0;
 page.on('download',()=>{unexpectedDownloads++;});
 detailVariant='changed';
 await card.getByRole('button',{name:'पावती डाउनलोड करें (TXT)'}).press('Enter');
 await unavailable.waitFor();
 assert.equal(await page.locator('pre').count(),0);
 assert.equal(unexpectedDownloads,0);
 assert(await refresh.evaluate(button=>button===document.activeElement));
 await refresh.press('Enter');
 await card.getByRole('button',{name:'पावती खोलें'}).press('Enter');
 await card.locator('pre').waitFor();
 assert.equal(await card.locator('pre').textContent(),original);
 console.log('PASS reordered receipt revalidation downloads identical bytes and changed payment is denied',width);

 duplicateList=true;
 await refresh.press('Enter');
 await unavailable.waitFor();
 assert.equal(await page.locator('article,pre').count(),0);
 assert.equal(await page.getByRole('button',{name:/पावती खोलें|पावती डाउनलोड करें/}).count(),0);
 assert.equal(unexpectedDownloads,0);
 await refresh.press('Enter');
 await card.getByRole('button',{name:'पावती खोलें'}).press('Enter');
 await card.locator('pre').waitFor();
 assert.equal(await card.locator('pre').textContent(),original);
 console.log('PASS ambiguous mixed-case order UUID clears receipts and clean retry restores original',width);

 await page.evaluate(actor=>window.currentActor=actor,f.other);
 await card.getByRole('button',{name:'पावती डाउनलोड करें (TXT)'}).click();
 await unavailable.waitFor();
 assert.equal(await page.locator('pre').count(),0);
 await refresh.click();
 await page.getByText('अभी कोई सत्यापित प्राप्त भुगतान नहीं है।').waitFor();
 assert.equal(await page.locator('article').count(),0);
 assert.equal(unexpectedDownloads,0);
 await ctx.close();

 const foreignContext=await browser.newContext(options);
 try{
  const foreignPage=await foreignContext.newPage();
  await mountReceiptPage(foreignPage,url,f.other);
  await foreignPage.getByText('अभी कोई सत्यापित प्राप्त भुगतान नहीं है।').waitFor();
  assert.equal(await foreignPage.locator('article,pre').count(),0);
  assert.equal(await foreignPage.getByRole('button',{name:/पावती खोलें|पावती डाउनलोड करें/}).count(),0);
 }finally{await foreignContext.close();}

 const ownerContext=await browser.newContext(options);
 try{
  const ownerPage=await ownerContext.newPage();
  await mountReceiptPage(ownerPage,url,f.buyer);
  const reopened=receiptCard(ownerPage,f.order_number);
  await reopened.getByRole('button',{name:'पावती खोलें'}).click();
  await reopened.locator('pre').waitFor();
  assert.equal(await reopened.locator('pre').textContent(),original);
  assert.deepEqual(await downloadReceipt(ownerPage,reopened),download);
 }finally{await ownerContext.close();}
 console.log('PASS fresh owner and foreign contexts, exact original receipt and byte-identical TXT',width);
}
 console.log('PASS actual owner-only receipt browser at 360/1280, TXT download, account switch denial and no spill');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
