import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
const root=new URL('../../../../gramsetu/marketplace/',import.meta.url);
const require=createRequire(new URL('e2e/package.json',root));const {chromium}=require('playwright');
const source=await readFile(new URL('city-commercial-center-cash.js',root));
assert.equal(createHash('sha256').update(source).digest('hex'),'7dceda8d7ee75b0777b44f9ee110743b41d069d868963c88349709db95321b33');
const proc=spawn('python3',['-u',fileURLToPath(new URL('./native-center-cash-ui.py',import.meta.url))],{env:process.env,stdio:['pipe','pipe','inherit']});
const iter=createInterface({input:proc.stdout})[Symbol.asyncIterator]();
const line=async()=>{const v=await iter.next();assert(!v.done,'native service ended');return JSON.parse(v.value)};
const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
const origin='https://gramsetu-center-cash-fixture.invalid';
const html=`<!doctype html><html lang="hi"><meta charset="utf-8"><main id="panel"></main><script type="module">
import {mountCityCommercialCenterCash} from '/city-commercial-center-cash.js';
let mounted;
const session=async()=>fetch('/fixture/session').then(r=>r.json());
const callRpc=async(name,args)=>{const r=await fetch('/fixture/native',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,args})});if(!r.ok)throw Error('fixture denied');return r.json()};
window.mountCash=(role,tab)=>{mounted?.dispose();mounted=mountCityCommercialCenterCash(document.querySelector('#panel'),role,tab,{enabled:true,centerCashTestEnabled:true,mode:'test',getSession:session,callRpc});};
</script></html>`;
let page=null,done=false,count=0,order=null,roles={},mismatch=0,matched=0,receipt=false,busy=false;
try{
 let frame=await line();
 while(frame.stage){
  const stage=frame.stage;count++;order??=stage.order;assert.equal(stage.order,order);assert.equal(stage.amountMinor,3000);
  const actor=stage.actor,role=stage.role;const width=role==='BUYER'?1440:390;
  if(roles[role])assert.equal(roles[role],actor);else roles[role]=actor;
  assert(['BUYER','COLLECTED','COUNTED','FINANCE'].includes(role));
  page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});
  const calls=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const q=route.request(),u=new URL(q.url());if(u.origin!==origin)return route.abort();
   const json=x=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(x)});
   if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:html});
   if(u.pathname==='/city-commercial-center-cash.js')return route.fulfill({contentType:'text/javascript',body:source});
   if(u.pathname==='/fixture/session')return json({user:{id:actor}});
   if(u.pathname==='/fixture/native'&&q.method()==='POST'){
    assert(!busy);busy=true;
    try{
     const {name,args}=q.postDataJSON();calls.push(name);
     // Exact fixture-only stages and native actor. No arbitrary method or role.
     assert(name==='list_my_city_commercial_center_cash_work'||name===(stage.method==='receipt'?'read_my_city_commercial_center_cash_liability_receipt':stage.method));
     proc.stdin.write(JSON.stringify({actor,name,args})+'\n');const v=await line();assert(Object.hasOwn(v,'value'));return await json(v.value);
    }finally{busy=false;}
   }
   return route.fulfill({status:404});
  });
  await page.goto(origin+'/');await page.waitForFunction(()=>typeof window.mountCash==='function');
  const path={BUYER:['customer','orders'],COLLECTED:['franchise','cash-collection'],COUNTED:['partner','cash-count'],FINANCE:['finance','cash-review']}[role];
  await page.evaluate(path=>window.mountCash(...path),path);
  await page.getByText(/देय टेस्ट राशि/).waitFor();
  assert.match(await page.locator('#panel').textContent(),/30/);
  assert.match(await page.locator('#panel').textContent(),/यह वास्तविक नकद या भुगतान सेवा नहीं है/);
  if(stage.method==='receipt'){
   await page.getByRole('button',{name:'टेस्ट नकद पावती देखें'}).click();
   await page.getByText(/टेस्ट पावती QA-CENTER-CASH-/).waitFor();
   assert.match(await page.locator('#panel').textContent(),/असली भुगतान या टैक्स इनवॉइस नहीं/);
   receipt=true;assert.deepEqual(calls,['list_my_city_commercial_center_cash_work','read_my_city_commercial_center_cash_liability_receipt']);
  }else{
   const mismatchStage=stage.observedMinor===2900;
   if(mismatchStage){mismatch++;await page.getByRole('alert').getByText(/राशि में अंतर/).waitFor();}
   else if(role!=='BUYER')matched++;
   const form=page.locator('#panel form');await form.waitFor();
   const button=form.getByRole('button');
   await button.click();assert.equal(calls.length,1); // explicit consent absent, no native mutation
   await form.locator('input[type=checkbox]').check();await button.click();
   // Wait for actual post-action readback; form clearing alone is insufficient.
   await page.getByText('टेस्ट रिकॉर्ड सर्वर पर दर्ज हुआ।').waitFor();
   assert.equal(await page.locator('#panel form').count(),0);
   assert.deepEqual(calls,['list_my_city_commercial_center_cash_work',stage.method,'list_my_city_commercial_center_cash_work']);
   if(mismatchStage&&role==='FINANCE')await page.getByText(/राशि में अंतर — माल जारी न करें/).waitFor();
  }
  assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  await page.close();page=null;
  console.log('PASS exact controlled component explicit role '+role+' stage '+stage.method+(stage.observedMinor===2900?' mismatch':''));
  frame=await line();
 }
 assert(frame.done&&frame.rolledBack&&count===8&&mismatch===3&&matched===3&&receipt);
 assert.equal(new Set(Object.values(roles)).size,4);
 proc.stdin.end();const code=proc.exitCode!==null?proc.exitCode:await new Promise(r=>proc.once('exit',r));assert.equal(code,0);done=true;
 console.log('PASS same native stock/order TEST center cash UI: explicit buyer choice, mismatch freeze, independent collector/count/Finance match, final buyer test receipt, no real provider/cash; rollback');
}finally{await page?.close();await browser.close();if(!done)proc.kill()}
