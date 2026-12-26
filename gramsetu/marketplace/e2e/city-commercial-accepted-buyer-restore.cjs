// Actual read-only component on isolated native SQL fixture only.
// Fresh context per invocation; actor fixed by the local runner, not a login.
const assert=require('node:assert/strict'),{chromium}=require('playwright'),{expect}=require('@playwright/test');
const base=new URL(process.env.GRAMSETU_BASE_URL||'http://invalid.invalid');
assert(base.protocol==='http:'&&base.hostname==='127.0.0.1'&&base.port&&base.pathname==='/'&&!base.username&&!base.password&&!base.search&&!base.hash);
const fixture=JSON.parse(process.env.GS_ACCEPTED_BUYER_FIXTURE||'null'),id=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
assert(fixture&&Object.keys(fixture).sort().join(',')==='actor,order,owner'&&id.test(fixture.actor)&&id.test(fixture.order)&&typeof fixture.owner==='boolean');
const root='/gramsetu/marketplace/',endpoint='/qa/accepted-buyer-orders';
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
    assert.deepEqual(req.postDataJSON(),{name:'list_my_city_commercial_orders',args:{p_limit:20}});
    calls.push(req.postDataJSON());return route.continue();
   });
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const boot=await page.goto(new URL(root,base).href);
   assert(boot.ok());assert(boot.headers()['content-security-policy'].includes("default-src 'none'"));
   assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
   const reply=page.waitForResponse(r=>new URL(r.url()).pathname===endpoint&&r.request().method()==='POST');
   await page.evaluate(async({actor,endpoint})=>{
    const module=await import('/gramsetu/marketplace/city-commercial-buyer.js'),target=document.createElement('main');document.body.append(target);
    module.configureCityCommercialBuyer({enabled:true,mode:'test',getSession:async()=>({user:{id:actor}}),
      callRpc:async(name,args)=>{const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name,args}),cache:'no-store',redirect:'error'});if(!r.ok)throw Error('read denied');return r.json();}});
    window.acceptedRead=module.mountCityCommercialBuyer('/workspace/customer/orders',target);
   },{actor:fixture.actor,endpoint});
   const response=await reply;assert.equal(response.status(),200);
   const rows=await response.json();assert(Array.isArray(rows));
   const card=page.locator('[data-commercial-order="'+fixture.order+'"]');
   if(fixture.owner){
    assert.equal(rows.length,1);assert.equal(rows[0].order_id,fixture.order);assert.equal(rows[0].order_status,'SELLER_ACCEPTED');assert.equal(rows[0].payment_status,'NOT_STARTED');assert.equal(rows[0].amount_minor,3000);assert.equal(rows[0].mode,'test');
    assert.equal(rows[0].proof_reissue_possible,false);
    await expect(card).toHaveCount(1);await expect(card.getByText(/विक्रेता ने स्वीकार किया/)).toBeVisible();await expect(card.getByText(/भुगतान: अभी शुरू नहीं/)).toBeVisible();
    await expect(card.getByText('भुगतान सेवा अभी सक्रिय नहीं है।')).toBeVisible();
   }else{
    assert.deepEqual(rows,[]);await expect(page.getByText('अभी कोई ऑर्डर नहीं मिला।')).toBeVisible();await expect(card).toHaveCount(0);
   }
   await expect(page.getByRole('button',{name:'सुरक्षित भुगतान खोलें'})).toHaveCount(0);
   await expect(page.locator('[data-commercial-proof]')).toHaveCount(0);
   assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.deepEqual(errors,[]);assert.equal(calls.length,1);
   await page.evaluate(()=>window.acceptedRead.dispose());
   console.log(fixture.owner?'PASS actual native same-order seller accepted owner read in fresh buyer browser, no payment':'PASS actual native distinct outsider fresh browser receives empty owner-order list');
  }finally{await context.close();}
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
