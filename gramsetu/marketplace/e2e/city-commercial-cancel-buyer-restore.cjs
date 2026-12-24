// Actual same-order pre-pack cancellation component against rolled-back native SQL.
// Fixed actors are synthetic, not authenticated hosted sessions. No provider.
const assert=require('node:assert/strict'),{chromium}=require('playwright'),{expect}=require('@playwright/test'),{randomUUID}=require('node:crypto');
const base=new URL(process.env.GRAMSETU_BASE_URL||'http://invalid.invalid');
assert(base.protocol==='http:'&&base.hostname==='127.0.0.1'&&base.port&&base.pathname==='/'&&!base.username&&!base.password&&!base.search&&!base.hash);
const f=JSON.parse(process.env.GS_CANCEL_BUYER_FIXTURE||'null'),id=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
assert(f&&Object.keys(f).sort().join(',')==='actor,order,phase'&&id.test(f.actor)&&id.test(f.order)&&['CANCEL','READ','DENY'].includes(f.phase));
const root='/gramsetu/marketplace/',endpoint='/qa/cancel-buyer-orders';
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
  try{
   const calls=[];
   await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin!==base.origin||u.search||u.hash)return route.abort('blockedbyclient');
    if(req.method()==='GET'&&[root,root+'city-commercial-buyer.js',root+'city-commercial-public-disclosure.js'].includes(u.pathname))return route.continue();
    if(req.method()!=='POST'||u.pathname!==endpoint)return route.abort('blockedbyclient');
    const body=req.postDataJSON();assert.deepEqual(Object.keys(body).sort(),['args','name']);
    if(body.name==='list_my_city_commercial_orders')assert.deepEqual(body.args,{p_limit:20});
    else if(body.name==='read_my_city_commercial_cancel')assert.deepEqual(body.args,{p_order:f.order});
    else{assert.equal(body.name,'request_my_city_commercial_cancel');assert(f.phase!=='READ'&&id.test(body.args.p_request));assert.deepEqual(body.args,{p_order:f.order,p_request:body.args.p_request,p_reason:'CHANGED_MIND',p_confirmed:true});}
    calls.push(body);return route.continue();
   });
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const boot=await page.goto(new URL(root,base).href);
   assert(boot.ok());assert(boot.headers()['content-security-policy'].includes("default-src 'none'"));
   assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
   const responseFor=name=>page.waitForResponse(r=>new URL(r.url()).pathname===endpoint&&r.request().method()==='POST'&&r.request().postDataJSON().name===name);
   const first=responseFor('list_my_city_commercial_orders');
   await page.evaluate(async({actor,endpoint})=>{
    const module=await import('/gramsetu/marketplace/city-commercial-buyer.js'),target=document.createElement('main');document.body.append(target);
    module.configureCityCommercialBuyer({enabled:true,mode:'test',getSession:async()=>({user:{id:actor}}),
      callRpc:async(name,args)=>{const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name,args}),cache:'no-store',redirect:'error'});if(!r.ok)throw Error('denied');return r.json();}});
    window.cancelRead=module.mountCityCommercialBuyer('/workspace/customer/orders',target);
   },{actor:f.actor,endpoint});
   const r=await first;assert.equal(r.status(),200);const rows=await r.json();
   const card=page.locator('[data-commercial-order="'+f.order+'"]');
   const direct=body=>page.evaluate(async({endpoint,body})=>{const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),cache:'no-store',redirect:'error'});return {status:r.status(),body:await r.json()};},{endpoint,body});
   const request=(requestId)=>({name:'request_my_city_commercial_cancel',args:{p_order:f.order,p_request:requestId,p_reason:'CHANGED_MIND',p_confirmed:true}});
   if(f.phase==='DENY'){
    assert.deepEqual(rows,[]);await expect(page.getByText('अभी कोई ऑर्डर नहीं मिला।')).toBeVisible();await expect(card).toHaveCount(0);
    assert.deepEqual(await direct(request(randomUUID())),{status:403,body:{code:'42501'}});
    assert.deepEqual(await direct({name:'read_my_city_commercial_cancel',args:{p_order:f.order}}),{status:403,body:{code:'42501'}});
    assert.equal(calls.length,3);
   }else{
    assert.equal(rows.length,1);assert.equal(rows[0].order_id,f.order);assert.equal(rows[0].mode,'test');assert.equal(rows[0].amount_minor,3000);assert.equal(rows[0].payment_status,'NOT_STARTED');
    assert.equal(rows[0].order_status,f.phase==='CANCEL'?'SELLER_ACCEPTED':'CANCELLED');
    if(f.phase==='CANCEL'){
     await expect(card.getByText(/विक्रेता ने स्वीकार किया/)).toBeVisible();
     const box=card.locator('[data-commercial-cancel]');const cancel=box.getByRole('button',{name:'रद्द करने का अनुरोध भेजें'});
     await cancel.click();await expect(page.getByText('पहले रद्द करने की पुष्टि करें।')).toBeVisible();assert.equal(calls.length,1);
     await box.getByRole('checkbox').check();
     const expected=responseFor('request_my_city_commercial_cancel'),read=responseFor('read_my_city_commercial_cancel');
     await cancel.click();
     const done=await expected;assert.equal(done.status(),200);assert.equal(await done.json(),'CANCELLED');
     const status=await read;assert.equal(status.status(),200);const detail=await status.json();
     assert.equal(detail.orderId,f.order);assert.equal(detail.status,'CANCELLED');assert.equal(detail.paymentDisposition,'NO_PROVIDER_INTENT');
     await expect(card.getByText('भुगतान शुरू नहीं हुआ था। रद्द करने की पुष्टि हो गई।')).toBeVisible();
     const sent=calls.find(x=>x.name==='request_my_city_commercial_cancel');assert.deepEqual(await direct(sent),{status:200,body:'CANCELLED'});
     assert.deepEqual(calls.map(x=>x.name),['list_my_city_commercial_orders','request_my_city_commercial_cancel','list_my_city_commercial_orders','read_my_city_commercial_cancel','request_my_city_commercial_cancel']);
    }else{
     await expect(card.getByText('भुगतान शुरू नहीं हुआ था। रद्द करने की पुष्टि हो गई।')).toBeVisible();
     assert.deepEqual(calls.map(x=>x.name),['list_my_city_commercial_orders','read_my_city_commercial_cancel']);
    }
    await expect(card.getByText(/भुगतान: (अभी शुरू नहीं|रद्द)/)).toBeVisible();await expect(card.locator('[data-commercial-cancel]')).toHaveCount(0);
   }
   await expect(page.getByRole('button',{name:'सुरक्षित भुगतान खोलें'})).toHaveCount(0);
   await expect(page.locator('[data-commercial-proof]')).toHaveCount(0);
   assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.deepEqual(errors,[]);
   await page.evaluate(()=>window.cancelRead.dispose());
   console.log('PASS actual native cancellation buyer component phase '+f.phase+' (synthetic, no provider)');
  }finally{await context.close();}
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
