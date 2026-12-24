// Fixed actor exact reviewed synthetic settlement packet: no payout, provider or bank login.
const assert=require('node:assert/strict'),{chromium}=require('playwright'),{expect}=require('@playwright/test');
const base=new URL(process.env.GRAMSETU_BASE_URL||'http://invalid.invalid');assert(base.protocol==='http:'&&base.hostname==='127.0.0.1'&&base.port&&base.pathname==='/'&&!base.username&&!base.password&&!base.search&&!base.hash);
const f=JSON.parse(process.env.GS_SETTLEMENT_FIXTURE||'null'),id=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
assert(f&&Object.keys(f).sort().join(',')==='actor,batch,net,order,packet,phase'&&[f.actor,f.order,f.packet].every(x=>id.test(x))&&['DENY','FINANCE','OPS','READ'].includes(f.phase)&&f.net===2882);
const root='/gramsetu/marketplace/',endpoint='/qa/settlement-rpc',LIST='list_my_city_commercial_settlement_packets',PREP='prepare_my_city_commercial_settlement_packet',CONF='confirm_my_city_commercial_settlement_packet';
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:f.phase==='OPS'?{width:390,height:844}:{width:1280,height:900},serviceWorkers:'block'});
  try{
   const calls=[];
   await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());if(u.origin!==base.origin||u.search||u.hash)return route.abort('blockedbyclient');
    if(req.method()==='GET'&&[root,root+'city-commercial-finance.js'].includes(u.pathname))return route.continue();
    if(req.method()!=='POST'||u.pathname!==endpoint)return route.abort('blockedbyclient');
    const body=req.postDataJSON();assert.deepEqual(Object.keys(body).sort(),['args','name']);
    if(body.name===LIST)assert.deepEqual(body.args,{p_mode:'test',p_limit:30});
    else {assert(f.phase==='DENY'?[PREP,CONF].includes(body.name):body.name===(f.phase==='FINANCE'?PREP:CONF));assert.deepEqual(body.args,{p_packet_id:f.packet,p_mode:'test',p_confirmed:true});}
    calls.push(body.name);return route.continue();
   });
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const boot=await page.goto(new URL(root,base).href);assert(boot.ok());assert(boot.headers()['content-security-policy'].includes("default-src 'none'"));
   await page.evaluate(async({root,endpoint,f})=>{
    const mod=await import(root+'city-commercial-finance.js'),panel=document.createElement('main');document.body.append(panel);const results=[];
    window.financeResults=results;
    window.finance=mod.mountCityCommercialFinance(panel,f.phase==='OPS'?'operations':'finance','settlements',{enabled:true,mode:'test',getSession:async()=>({user:{id:f.actor}}),
      callRpc:async(name,args)=>{const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name,args}),cache:'no-store',redirect:'error'});if(!r.ok)throw Error('denied');const data=await r.json();results.push({name,data});return data;}});
   },{root,endpoint,f});
   const card=page.locator('[data-settlement-packet="'+f.packet+'"]');
   if(f.phase==='DENY'){
    await expect(page.getByText('लेखा रिकॉर्ड नहीं खुला। अनुमति और कनेक्शन जाँचें।',{exact:true})).toBeVisible();await expect(card).toHaveCount(0);
    const direct=name=>page.evaluate(async({endpoint,name,f})=>{const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name,args:{p_packet_id:f.packet,p_mode:'test',p_confirmed:true}}),cache:'no-store',redirect:'error'});return {status:r.status,body:await r.json()};},{endpoint,name,f});
    assert.deepEqual(await direct(PREP),{status:403,body:{code:'42501'}});assert.deepEqual(await direct(CONF),{status:403,body:{code:'42501'}});assert.deepEqual(calls,[LIST,PREP,CONF]);
   }else{
    await expect(page.getByText('सर्वर के वर्तमान वित्त रिकॉर्ड दिख रहे हैं।',{exact:true})).toBeVisible();
    const initial=await page.evaluate(()=>window.financeResults[0].data);assert.equal(initial.actorId,f.actor);assert.equal(initial.mode,'test');const row=initial.rows.find(x=>x.packetId===f.packet);assert(row&&row.orderCount===1&&row.netMinor===f.net&&row.bankCreditMinor===f.net&&row.payoutStatus==='NOT_PAID_BY_THIS_SYSTEM');
    await expect(card).toHaveCount(1);await expect(card.getByText('बैंक/विक्रेता को भुगतान: इस प्रणाली ने जारी नहीं किया।',{exact:true})).toBeVisible();
    const validateBatch=b=>{assert(b&&b.payoutStatus==='NOT_PAID_BY_THIS_SYSTEM'&&b.bankCreditMinor===f.net&&b.providerNetMinor===f.net&&b.grossAfterRefundsMinor===3000&&b.providerFeeMinor===100&&b.providerFeeTaxMinor===18);assert.equal(b.lines.length,1);const line=b.lines[0];assert.equal(line.orderId,f.order);assert.equal(line.capturedMinor,3000);assert.equal(line.refundedMinor,0);assert.equal(line.providerFeeMinor,100);assert.equal(line.providerFeeTaxMinor,18);for(const k of ['providerReportSha256','bankStatementSha256','bankStatementLineSha256','utrBindingSha256'])assert(!Object.hasOwn(b,k));};
    if(f.phase==='READ'){
     assert.equal(row.state,'REVIEWED_STATEMENT_MATCH');assert.equal(row.batchId,f.batch);validateBatch(row.batch);
     await expect(card.getByText('दोनों समीक्षा पूरी — लेखा मिलान दर्ज',{exact:true})).toBeVisible();await expect(card.locator('form')).toHaveCount(0);await card.getByText('ऑर्डर-वार लेखा देनदारी',{exact:true}).click();await expect(card.getByText(f.order,{exact:true})).toBeVisible();
    }else{
     const finance=f.phase==='FINANCE';assert.equal(row.role,finance?'FINANCE':'OPERATIONS_ADMIN');assert.equal(row.state,finance?'READY_FOR_FINANCE':'READY_FOR_OPS');if(finance)assert.equal(row.batch,null);else{assert.equal(row.batchId,f.batch);validateBatch(row.batch);}
     const form=card.locator('form');await expect(form.locator('input:not([type=checkbox])')).toHaveCount(0);
     const button=form.getByRole('button',{name:finance?'लेखा समीक्षा दर्ज करें':'स्वतंत्र लेखा पुष्टि करें'});await button.click();assert.deepEqual(calls,[LIST]);await form.getByRole('checkbox').check();await button.click();
     await expect(page.getByText('सर्वर ने नया लेखा रिकॉर्ड मिलाया। पैसा जारी नहीं हुआ।',{exact:true})).toBeVisible();
     const all=await page.evaluate(()=>window.financeResults);assert.deepEqual(all.map(x=>x.name),[LIST,finance?PREP:CONF,LIST]);const out=all[1].data;assert(id.test(out));if(!finance)assert.equal(out,f.batch);
     const updated=all[2].data.rows.find(x=>x.packetId===f.packet);assert.equal(updated.batchId,out);assert.equal(updated.state,finance?'AWAITING_INDEPENDENT_REVIEW':'REVIEWED_STATEMENT_MATCH');validateBatch(updated.batch);await expect(button).toHaveCount(0);
    }
   }
   assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.deepEqual(errors,[]);await page.evaluate(()=>window.finance.dispose());console.log('PASS settlement component '+f.phase+' exact synthetic statement, no payout/provider');
  }finally{await context.close();}
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
