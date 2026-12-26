// Home aftercare actual component against existing disposable synthetic order only.
const assert=require('node:assert/strict'),{chromium}=require('playwright'),{expect}=require('@playwright/test'),{randomUUID}=require('node:crypto');
const base=new URL(process.env.GRAMSETU_BASE_URL||'http://invalid.invalid');assert(base.protocol==='http:'&&base.hostname==='127.0.0.1'&&base.port&&base.pathname==='/'&&!base.username&&!base.password&&!base.search&&!base.hash);
const f=JSON.parse(process.env.GS_HOME_RETURN_FIXTURE||'null'),id=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const roles={BUYER:'BUYER',DENY:'BUYER',SELLER:'SELLER',CENTER:'CENTER',PACKET_DENY:'SELLER',READ:'BUYER'};
assert(f&&Object.keys(f).sort().join(',')==='actor,order,packet,phase,ret'&&[f.actor,f.order].every(x=>id.test(x))&&Object.hasOwn(roles,f.phase));
const root='/gramsetu/marketplace/',endpoint='/qa/home-return-rpc',LIST='list_my_city_commercial_home_return_work',REQUEST='request_my_city_commercial_home_return',APPLY='apply_my_city_commercial_home_return_packet';
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:f.phase==='CENTER'?{width:390,height:844}:{width:1280,height:900},serviceWorkers:'block'});
  try{
   const calls=[];let ret=f.ret;
   await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());if(u.origin!==base.origin||u.search||u.hash)return route.abort('blockedbyclient');
    if(req.method()==='GET'&&[root,root+'city-commercial-home-returns.js'].includes(u.pathname))return route.continue();
    if(req.method()!=='POST'||u.pathname!==endpoint)return route.abort('blockedbyclient');
    const body=req.postDataJSON();assert.deepEqual(Object.keys(body).sort(),['args','name']);const a=body.args;
    if(body.name===LIST)assert.deepEqual(a,{p_role:roles[f.phase],p_limit:20});
    else if(body.name===REQUEST){assert(['BUYER','DENY'].includes(f.phase)&&id.test(a.p_return));assert.deepEqual(a,{p_order:f.order,p_return:a.p_return,p_quantity:1,p_reason:'WRONG_ITEM',p_confirmed:true});ret=a.p_return;}
    else{assert.equal(body.name,APPLY);assert(['SELLER','CENTER','PACKET_DENY'].includes(f.phase)&&id.test(f.packet));assert.deepEqual(a,{p_packet_id:f.packet,p_confirmed:true});}
    calls.push(body.name);return route.continue();
   });
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));const boot=await page.goto(new URL(root,base).href);assert(boot.ok());assert(boot.headers()['content-security-policy'].includes("default-src 'none'"));
   await page.evaluate(async({root,endpoint,f})=>{
    const mod=await import(root+'city-commercial-home-returns.js'),panel=document.createElement('main');document.body.append(panel);const results=[];
    window.homeReturnResults=results;
    const role=f.phase==='CENTER'?'franchise':['SELLER','PACKET_DENY'].includes(f.phase)?'seller':'customer';
    window.homeReturn=mod.mountCityCommercialHomeReturns(panel,role,role==='customer'?'orders':'returns',{enabled:true,homeTestEnabled:true,homeAftercareTestEnabled:true,mode:'test',getSession:async()=>({user_id:f.actor}),
     callRpc:async(name,args)=>{const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name,args}),cache:'no-store',redirect:'error'});if(!r.ok)throw Error('denied');const data=await r.json();results.push({name,data});return data;}});
   },{root,endpoint,f});
   await expect(page.getByText('वर्तमान रिकॉर्ड सर्वर से सत्यापित हैं।',{exact:true})).toBeVisible();
   const first=await page.evaluate(()=>window.homeReturnResults[0].data);assert.equal(first.actorId,f.actor);assert.equal(first.role,roles[f.phase]);assert.equal(first.mode,'test');
   const row=first.rows.find(x=>x.orderId===f.order),card=page.locator('article').filter({has:page.getByText(f.order,{exact:true})});
   if(['DENY','PACKET_DENY'].includes(f.phase)){
    assert.equal(row,undefined);await expect(card).toHaveCount(0);
    const payload=f.phase==='DENY'?{name:REQUEST,args:{p_order:f.order,p_return:randomUUID(),p_quantity:1,p_reason:'WRONG_ITEM',p_confirmed:true}}:{name:APPLY,args:{p_packet_id:f.packet,p_confirmed:true}};
    const reply=await page.evaluate(async({endpoint,payload})=>{const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload),cache:'no-store',redirect:'error'});return {status:r.status,body:await r.json()};},{endpoint,payload});
    assert.deepEqual(reply,{status:403,body:{code:'42501'}});
   }else{
    assert(row&&row.testOnly===true&&row.orderQuantity===1);await expect(card).toHaveCount(1);
    if(f.phase==='READ'){
     assert.equal(row.returnId,f.ret);assert.equal(row.returnStatus,'RECEIVED');assert.equal(row.refundStatus,'REVIEW_REQUIRED');assert.equal(row.refundAmountMinor,null);await expect(card.getByText('केंद्र पर प्राप्त, अलग सुरक्षित भंडार में',{exact:true})).toBeVisible();await expect(card.locator('form')).toHaveCount(0);
    }else{
     const form=card.locator('form');let label;
     if(f.phase==='BUYER'){
      assert.equal(row.action,'REQUEST_RETURN');assert.equal(row.returnId,null);assert.equal(row.packet,null);
      await form.getByRole('combobox').selectOption('WRONG_ITEM');label='वापसी अनुरोध भेजें';
     }else{
      assert.equal(row.returnId,f.ret);assert.equal(row.action,'APPLY_PACKET');assert.deepEqual(Object.keys(row.packet).sort(),['amountMinor','condition','operation','packetId','quantity','reviewedAt','validUntil']);assert.equal(row.packet.packetId,f.packet);assert.equal(row.packet.quantity,1);assert.equal(row.packet.amountMinor,null);
      assert.equal(row.packet.operation,f.phase==='SELLER'?'SELLER_REVIEW':'CENTER_RECEIPT');assert.equal(row.packet.condition,f.phase==='SELLER'?null:'WRONG_ITEM');await expect(form.locator('input:not([type=checkbox])')).toHaveCount(0);
      label=f.phase==='SELLER'?'वापसी की समीक्षा दर्ज करें':'केंद्र पर सही मात्रा की वास्तविक प्राप्ति दर्ज करें';
     }
     const b=form.getByRole('button',{name:label,exact:true});await b.click();assert.deepEqual(calls,[LIST]);await form.getByRole('checkbox').check();await b.click();
     await expect(page.getByText('सर्वर ने नया वापसी रिकॉर्ड सत्यापित किया। कोई वास्तविक पैसा नहीं भेजा गया।',{exact:true})).toBeVisible();
     const expected={BUYER:'REQUESTED',SELLER:'APPROVED',CENTER:'RECEIVED'}[f.phase];
     const all=await page.evaluate(()=>window.homeReturnResults);assert.deepEqual(all.map(x=>x.name),[LIST,f.phase==='BUYER'?REQUEST:APPLY,LIST]);const out=all[1].data;
     if(f.phase==='BUYER')assert.equal(out,ret);
     else assert.deepEqual(out,{packetId:f.packet,returnId:f.ret,operation:f.phase==='SELLER'?'SELLER_REVIEW':'CENTER_RECEIPT',status:f.phase==='SELLER'?'RETURN_REVIEWED':'RETURN_RECEIVED_QUARANTINE',refundId:null,testOnly:true});
     const updated=all[2].data.rows.find(x=>x.orderId===f.order);assert.equal(updated.returnId,ret);assert.equal(updated.returnStatus,expected);assert.equal(updated.refundStatus,'REVIEW_REQUIRED');assert.equal(updated.refundAmountMinor,null);assert.equal(updated.packet,null);await expect(b).toHaveCount(0);
    }
   }
   assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.deepEqual(errors,[]);await page.evaluate(()=>window.homeReturn.dispose());console.log('PASS home return component '+f.phase+' (synthetic, no actual funds or provider)');
  }finally{await context.close();}
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
