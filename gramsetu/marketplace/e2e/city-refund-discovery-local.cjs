// Local exact 0222 projection contract. No actual payment or financial writes.
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),{createServer}=require('http'),assert=require('node:assert/strict');const dir=path.resolve(__dirname,'..'),A='00000001-1111-4111-8111-111111111111',F='00000002-1111-4111-8111-111111111111';const row=(handle,label,state)=>({handle,orderLabel:label,state,amountMinor:2500,recordedRefundMinor:state==='REFUNDED'?2500:0,currency:'INR',kind:'RETURN',canonicalRecorded:state==='REFUNDED'});const owner=row('a'.repeat(64),'GS-REF-123456789ABC','WORKING'),finance=row('b'.repeat(64),'GS-REF-ABCDEF012345','REFUNDED');const server=createServer((q,r)=>{if(q.url==='/'){r.setHeader('content-type','text/html');r.end('<!doctype html><html><body></body></html>');}else if(q.url==='/city-commercial-refund-discovery.mjs'){r.setHeader('content-type','text/javascript');r.end(fs.readFileSync(path.join(dir,q.url.slice(1))));}else r.writeHead(404).end();});
async function run(browser,width,base){const p=await browser.newPage({viewport:{width,height:800}});await p.goto(base);await p.evaluate(async({A,F,owner,finance})=>{const m=await import('/city-commercial-refund-discovery.mjs');let panel,handle;window.qa={actor:A,calls:[],invalid:false,wrong:false,denied:false};window.mount=(role)=>{handle?.dispose();panel=document.createElement('main');document.body.replaceChildren(panel);const expected=qa.actor;handle=m.mountCityRefundDiscovery(panel,{mode:'test',role,expectedActor:expected,getSession:async()=>({user:{id:qa.actor}}),listRefundStatus:async args=>{qa.calls.push(['list',role,args]);if(qa.holdList)await new Promise(resolve=>{qa.releaseList=resolve;});if(qa.failOffset===args.offset)throw Error('synthetic list unavailable');const correct=(role==='OWNER'&&expected===A)||(role==='FINANCE_STATUS'&&expected===F);if(!correct)throw Error('denied');const data=role==='OWNER'?owner:finance;return {rows:args.offset===0?[qa.invalid?{...data,refundId:'prohibited'}:data]:[],nextOffset:args.offset===0?20:null};},readRefundStatus:async args=>{qa.calls.push(['read',role,args]);const data=role==='OWNER'?owner:finance;if(qa.denied||args.handle!==data.handle)throw Error('denied');return qa.wrong?{...data,orderLabel:'GS-REF-000000000000'}:{...data,...qa.readOverride};}});};},{A,F,owner,finance});await p.evaluate(()=>mount('OWNER'));await p.getByRole('heading',{name:owner.orderLabel}).waitFor();assert(!(await p.locator('main').innerText()).includes(owner.handle));assert.equal(await p.locator('input,form').count(),0);await p.getByRole('button',{name:'अभी की स्थिति खोलें'}).click();await p.getByRole('heading',{name:'ताज़ा सर्वर पुष्टि'}).waitFor();
 const open=p.getByRole('button',{name:'अभी की स्थिति खोलें'});
 const refresh=p.getByRole('button',{name:'स्थिति फिर जाँचें'});
 const countLists=()=>p.evaluate(()=>qa.calls.filter(x=>x[0]==='list').length);
 const countBeforeRefresh=await countLists();
 await p.evaluate(()=>{qa.holdList=true;});
 await refresh.press('Enter');
 await p.waitForFunction(()=>typeof qa.releaseList==='function');
 assert.equal(await refresh.evaluate(button=>document.activeElement===button),true);
 await p.keyboard.press('Enter');
 await p.keyboard.press('Space');
 assert.equal(await countLists(),countBeforeRefresh+1);
 await p.evaluate(()=>{qa.holdList=false;qa.releaseList();});
 await p.getByRole('heading',{name:owner.orderLabel}).waitFor();
 assert.equal(await refresh.evaluate(button=>document.activeElement===button),true);

 for(const changes of [{amountMinor:2600,recordedRefundMinor:2600},{kind:'CANCELLATION'}]){
  await p.evaluate(override=>{qa.readOverride=override;},{state:'REFUNDED',canonicalRecorded:true,recordedRefundMinor:2500,...changes});
  await open.press('Enter');
  await p.getByText('धनवापसी की राशि या मामले का प्रकार बदल गया है। ताज़ा सूची फिर जाँचें।',{exact:true}).waitFor();
  assert.equal(await p.locator('article').count(),0);
  assert.equal(await refresh.evaluate(button=>button===document.activeElement),true);
  await refresh.press('Enter');
  await p.getByRole('heading',{name:owner.orderLabel}).waitFor();
 }
 await p.evaluate(()=>{qa.readOverride={state:'REFUNDED',canonicalRecorded:true,recordedRefundMinor:2500};});
 await open.click();
 await p.getByText('लेखे में दर्ज धनवापसी: ₹25.00',{exact:true}).waitFor();
 await p.evaluate(()=>{qa.readOverride=undefined;});
 await p.evaluate(()=>{qa.holdList=true;qa.failOffset=20;delete qa.releaseList;});
 await p.getByRole('button',{name:'और रिकॉर्ड देखें'}).press('Enter');
 await p.waitForFunction(()=>typeof qa.releaseList==='function');
 assert.equal(await refresh.evaluate(button=>button===document.activeElement),true);
 const pendingCount=await countLists();
 await p.keyboard.press('Enter');
 assert.equal(await countLists(),pendingCount);
 await p.evaluate(()=>{qa.holdList=false;qa.releaseList();});
 await p.getByText('अधिकृत धनवापसी रिकॉर्ड सत्यापित नहीं हुआ। नए सत्र से फिर जाँचें।').waitFor();
 assert.equal(await p.locator('article').count(),0);
 assert.equal(await refresh.evaluate(button=>button===document.activeElement),true);
 await p.evaluate(()=>{delete qa.failOffset;});
 await p.keyboard.press('Enter');
 await p.getByText('इस पेज पर कोई अधिकृत रिकॉर्ड नहीं।').waitFor();
 assert.deepEqual(await p.evaluate(()=>qa.calls.filter(x=>x[0]==='list').slice(-2).map(x=>x[2].offset)),[20,20]);
 await p.getByRole('button',{name:'पिछला पेज'}).press('Enter');
 await p.getByRole('heading',{name:owner.orderLabel}).waitFor();
 assert.equal(await refresh.evaluate(button=>button===document.activeElement),true);
 console.log('PASS keyboard pagination keeps focus and retries the same refund page after a failed read',width);
 await p.evaluate(()=>{qa.denied=true;});await open.press('Enter');await p.getByText('अधिकृत धनवापसी रिकॉर्ड सत्यापित नहीं हुआ। नए सत्र से फिर जाँचें।').waitFor();assert.equal(await p.locator('article').count(),0);assert.equal(await refresh.evaluate(button=>button===document.activeElement),true);await p.evaluate(()=>{qa.denied=false;qa.invalid=true;mount('OWNER');});await p.getByText('अधिकृत धनवापसी रिकॉर्ड सत्यापित नहीं हुआ। नए सत्र से फिर जाँचें।').waitFor();await p.evaluate(F=>{qa.invalid=false;qa.actor=F;mount('FINANCE_STATUS');},F);await p.getByRole('heading',{name:finance.orderLabel}).waitFor();await p.getByText('सर्वर के लेखे में धनवापसी सत्यापित').waitFor();assert(!(await p.locator('main').innerText()).includes(finance.handle));await p.evaluate(A=>{qa.actor=A;},A);await p.getByRole('button',{name:'अभी की स्थिति खोलें'}).click();await p.getByText('अधिकृत धनवापसी रिकॉर्ड सत्यापित नहीं हुआ। नए सत्र से फिर जाँचें।').waitFor();assert.equal(await p.locator('article').count(),0);assert((await p.evaluate(()=>qa.calls)).every(x=>Object.keys(x[2]).sort().join(',')===(x[0]==='list'?'offset':'handle,offset')));await p.close();console.log('PASS 0222 opaque owner/Finance status, paging, malformed/revoked/foreign deny and no mutation',width);}
(async()=>{await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [1440,390])await run(b,w,'http://127.0.0.1:'+server.address().port);}finally{await b.close();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
