import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
const root=new URL('../../../../gramsetu/marketplace/',import.meta.url);
const require=createRequire(new URL('e2e/package.json',root));const {chromium}=require('playwright');
const sha=x=>createHash('sha256').update(x).digest('hex');
const sources={};
for(const [f,h] of [['city-commercial-refund-discovery.mjs','ba09a126ee145908e9333854a6bc6f22fd60c7167ebfa4865ad448f1d2145633'],['city-commercial-customer-receipts.js','24ed22d143e3153307196d8ede74458804327e7fbdc49a2a715d000072c5bab0'],['city-commercial-aftercare.js','9809b279307d8aa4b76ca3573a666ea9787107785b9691b7ea80f183a800d323']]){
 const b=await readFile(new URL(f,root));assert.equal(sha(b),h);sources[f]=b;
}
const proc=spawn('python3',['-u',fileURLToPath(new URL('./native-aftercare-extra.py',import.meta.url))],{env:{...process.env,GS_LOCAL_ARCHIVE_SHA256:'dad6e4cf0a06512df3bdbb61bd6c8c4c1d050d54a70bd27f2348d9452a7d811d'},stdio:['pipe','pipe','inherit']});
const iterator=createInterface({input:proc.stdout})[Symbol.asyncIterator]();
const line=async()=>{const item=await iterator.next();assert(!item.done,'native process ended');return JSON.parse(item.value)};
let r=await line();assert(r.ready);let stage=r.stage,count=0;const rotated=new Set(),captured={};
const origin='https://gramsetu-aftercare-fixture.invalid';
let page=null,currentActor=null,mode='native',archive=null,browser=null,completed=false;
const record=(s,v)=>{
 if(s.name==='list_my_city_commercial_return_work'&&v?.rows){
  const op=s.args.p_operation;
  if(op==='BUYER'){if(v.rows.length)captured.buyerQueue={actor:s.actor,value:v};else captured.foreignQueue={actor:s.actor,value:v};}
  if(op==='REVIEW')captured.sellerQueue={actor:s.actor,value:v};
  if(op==='RECEIVE')captured.centerQueue={actor:s.actor,value:v};
 }
 if(s.name==='list_my_city_commercial_customer_receipt_orders'&&v?.length)captured.receiptList={actor:s.actor,value:v};
 if(s.name==='read_my_city_commercial_customer_receipt'&&v?.orderId){captured.receipt={actor:s.actor,value:v};}
};
async function dispatch(expected=null){
 assert(stage);const s=stage;
 if(expected){assert.equal(s.actor,expected.actor);assert.equal(s.name,expected.name);assert.deepEqual(s.args,expected.args)}
 if(s.rotateSession)rotated.add(s.actor);
 const sessionSha=sha((rotated.has(s.actor)?'new-local-session-':'local-session-')+s.actor);
 const {actor,name,lane,args}=s;proc.stdin.write(JSON.stringify({actor,name,lane,args,sessionSha})+'\n');
 r=await line();assert(!r.error,r.error);count=r.count;stage=r.stage;record(s,r.value);
 if(count%20===0)console.log('PASS native stage',count,name);
 return r.value;
}
const html=`<!doctype html><html lang="hi"><meta charset=utf-8><main id=panel></main><script type=module>
import {mountCityRefundDiscovery} from '/city-commercial-refund-discovery.mjs';
import {mountCityCommercialAftercare} from '/city-commercial-aftercare.js';
import {mountCityCommercialCustomerReceipts} from '/city-commercial-customer-receipts.js';
let mounted;
const req=async(name,args)=>{const r=await fetch('/fixture/native',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,args})});if(!r.ok)throw Error('fixture denied');return r.json()};
const session=async()=>{const r=await fetch('/fixture/session');return r.json()};
window.mountRefund=(role,actor)=>{mounted?.dispose();mounted=mountCityRefundDiscovery(document.querySelector('#panel'),{mode:'test',role,expectedActor:actor,getSession:session,listRefundStatus:args=>req(role==='OWNER'?'owner-list':'finance-list',args),readRefundStatus:args=>req(role==='OWNER'?'owner-read':'finance-read',args)});};
window.mountQueue=(role,tab)=>{mounted?.dispose();mounted=mountCityCommercialAftercare(document.querySelector('#panel'),role,tab,{enabled:true,mode:'test',richAftercareReadOnly:true,getSession:session,callRpc:req});};
window.mountReceipt=()=>{mounted?.dispose();mounted=mountCityCommercialCustomerReceipts(document.querySelector('#panel'),'customer','orders',{enabled:true,mode:'test',customerReceiptsEnabled:true,getSession:session,callRpc:req});};
</script></html>`;
async function open(width){
 const p=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});await p.route('**/*',async route=>{
  const q=route.request(),u=new URL(q.url());if(u.origin!==origin)return route.abort();
  const json=(x,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(x)});
  if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:html});
  if(sources[u.pathname.slice(1)])return route.fulfill({contentType:'text/javascript',body:sources[u.pathname.slice(1)]});
  if(u.pathname==='/fixture/session')return json({user:{id:currentActor}});
  if(u.pathname==='/fixture/native'&&q.method()==='POST'){
   const {name,args}=q.postDataJSON();
   if(mode==='native'){const v=await dispatch({actor:currentActor,name,args});return json(v);}
   if(mode==='archive'&&archive&&archive.actor===currentActor&&name===archive.name&&JSON.stringify(args)===JSON.stringify(archive.args))return json(archive.value);
   if(mode==='receipt'&&captured.receipt?.actor===currentActor){
    if(name==='list_my_city_commercial_customer_receipt_orders'){assert.deepEqual(args,{p_limit:20});return json(captured.receiptList.value)}
    if(name==='read_my_city_commercial_customer_receipt'){assert.deepEqual(args,{p_order:captured.receipt.value.orderId});return json(captured.receipt.value)}
   }
   return json(null,403);
  }
  return json(null,404);
 });
 await p.goto(origin+'/');await p.waitForFunction(()=>typeof window.mountRefund==='function');return p;
}
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
 page=await open(1440);let financeSeen=false,ownerSeen=false;
 while(stage){
  if(stage.name==='finance-list'&&stage.lane==='refundStatus'&&!financeSeen){
   financeSeen=true;currentActor=stage.actor;mode='native';
   await page.evaluate(actor=>window.mountRefund('FINANCE_STATUS',actor),currentActor);
   await page.getByText('सर्वर के लेखे में धनवापसी सत्यापित',{exact:true}).waitFor();
   assert(stage.name==='finance-read');await page.getByRole('button',{name:'अभी की स्थिति खोलें'}).click();
   await page.getByText('ताज़ा सर्वर पुष्टि').waitFor();
   assert.match(await page.locator('#panel').textContent(),/25/);
   console.log('PASS actual Finance refund-discovery browser list/read drives live native typed 0231 calls');
  }else if(stage.name==='finance-list'&&stage.lane==='refundStatus'&&financeSeen&&stage.actor===currentActor){
   await page.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();
   await page.getByText('इस पेज पर कोई अधिकृत रिकॉर्ड नहीं।').waitFor();
   console.log('PASS exact Finance browser refresh after native scope revoke clears record');
  }else if(stage.ui==='mount'){
   ownerSeen=true;mode='native';currentActor=stage.actor;
   await page.evaluate(actor=>window.mountRefund('OWNER',actor),currentActor);
   await page.getByText('सर्वर के लेखे में धनवापसी सत्यापित',{exact:true}).waitFor();
   assert(stage.ui==='click');await page.getByRole('button',{name:'अभी की स्थिति खोलें'}).click();
   await page.getByText('ताज़ा सर्वर पुष्टि').waitFor();assert.match(await page.locator('#panel').textContent(),/25/);
   console.log('PASS actual owner refund browser list/read after native session rotation');
  }else await dispatch();
 }
 assert(financeSeen&&ownerSeen);proc.stdin.write('{"close":true}\n');r=await line();assert(r.rolledBack&&count===103);
 proc.stdin.end();const exitCode=proc.exitCode!==null?proc.exitCode:await new Promise(resolve=>proc.once('exit',resolve));assert.equal(exitCode,0);completed=true;
 // Re-render exact always-read-only queue and receipt modules using captured
 // same-native-transaction authorized payloads. No artificial order statuses.
 for(const width of [1440,390]){
  if(width!==1440){await page.close();page=await open(width)}
  mode='archive';
  for(const [key,role,tab,op] of [['buyerQueue','customer','orders','BUYER'],['sellerQueue','seller','orders','REVIEW'],['centerQueue','franchise','operations','RECEIVE']]){
   const snapshot=captured[key];assert(snapshot&&snapshot.value.rows.length);currentActor=snapshot.actor;
   archive={...snapshot,name:'list_my_city_commercial_return_work',args:{p_operation:op,p_limit:20}};
   await page.evaluate(({role,tab})=>window.mountQueue(role,tab),{role,tab});
   await page.locator('#panel h4').first().waitFor();
   assert.match(await page.locator('#panel').textContent(),new RegExp(op==='BUYER'?'वापसी का मामला बंद':op==='REVIEW'?'वापसी का अनुरोध दर्ज है':'वापसी स्वीकार, सामान लेना बाकी'));
   assert.equal(await page.getByRole('button',{name:/वापसी मंज़ूर करें|वापस मिला सामान अलग दर्ज करें|वापसी का अनुरोध भेजें/}).count(),0);
  }
  currentActor=captured.foreignQueue.actor;archive={...captured.foreignQueue,name:'list_my_city_commercial_return_work',args:{p_operation:'BUYER',p_limit:20}};
  await page.evaluate(()=>window.mountQueue('customer','orders'));await page.getByText(/अभी कोई अधिकृत वापसी रिकॉर्ड नहीं मिला/).waitFor();
  assert.equal(await page.locator('#panel h4').count(),0);
  currentActor=captured.receipt.actor;mode='receipt';await page.evaluate(()=>window.mountReceipt());
  await page.getByRole('button',{name:'पावती खोलें'}).click();await page.locator('#panel pre').waitFor();assert.match(await page.locator('#panel pre').textContent(),/30/);
  assert.match(await page.locator('#panel').textContent(),/टैक्स इनवॉइस नहीं/);
  currentActor=captured.foreignQueue.actor;await page.evaluate(()=>window.mountReceipt());await page.getByText(/पावती सत्यापित नहीं हुई/).waitFor();
  assert.equal(await page.locator('#panel pre').count(),0);
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  console.log('PASS exact current aftercare role queue displays & owner immutable original receipt, foreign cleared, width '+width);
 }
}finally{await page?.close();await browser?.close();if(!completed)proc.kill();}
