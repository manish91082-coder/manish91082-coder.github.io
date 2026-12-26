// Fixed synthetic actor, actual component on disposable SQL fixture only.
const assert=require('node:assert/strict'),{chromium}=require('playwright'),{expect}=require('@playwright/test'),{randomUUID}=require('node:crypto');
const base=new URL(process.env.GRAMSETU_BASE_URL||'http://invalid.invalid');
assert(base.protocol==='http:'&&base.hostname==='127.0.0.1'&&base.port&&base.pathname==='/'&&!base.username&&!base.password&&!base.search&&!base.hash);
const f=JSON.parse(process.env.GS_SUPPORT_FIXTURE||'null'),id=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
assert(f&&Object.keys(f).sort().join(',')==='actor,conflicted,order,other_order,phase,staff,ticket'&&[f.actor,f.order,f.other_order].every(x=>id.test(x))&&['OPEN','DENY','ASSIGN','RESOLVE','ESCALATE'].includes(f.phase));
assert(f.phase==='OPEN'?f.ticket===null:id.test(f.ticket));assert.notEqual(f.order,f.other_order);
const root='/gramsetu/marketplace/',endpoint='/qa/support-rpc',LIST='list_my_city_commercial_support',ORDERS='list_my_city_commercial_orders',READ='read_my_city_commercial_support_case',ASSIGNEES='list_city_commercial_support_assignees',OPEN='open_my_city_commercial_support',ACT='act_my_city_commercial_support',message='QA synthetic order concern';
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
  try{
   let ticket=f.ticket;const calls=[];
   await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());if(u.origin!==base.origin||u.search||u.hash)return route.abort('blockedbyclient');
    // Explicit current dependency; retain local-only origin, no query and exact path guard.
    if(req.method()==='GET'&&[root,root+'city-commercial-support.js',root+'local-hindi-speech.js'].includes(u.pathname))return route.continue();
    if(req.method()!=='POST'||u.pathname!==endpoint)return route.abort('blockedbyclient');
    const body=req.postDataJSON();assert.deepEqual(Object.keys(body).sort(),['args','name']);const a=body.args;
    if(body.name===LIST)assert.deepEqual(a,{p_limit:30});
    else if(body.name===ORDERS)assert.deepEqual(a,{p_limit:50});
    else if([READ,ASSIGNEES].includes(body.name)){assert(id.test(a.p_ticket_id));if(ticket===null&&f.phase==='OPEN'&&body.name===READ)ticket=a.p_ticket_id;assert.deepEqual(a,{p_ticket_id:ticket});}
    else if(body.name===OPEN){assert(['OPEN','DENY'].includes(f.phase)&&id.test(a.p_request_id));assert.deepEqual(a,{p_order_id:f.order,p_category:'PRODUCT',p_message:message,p_confirmed:true,p_request_id:a.p_request_id});}
    else{assert.equal(body.name,ACT);assert(id.test(a.p_request_id));const [rev,note,staff]={ASSIGN:[0,null,f.staff],RESOLVE:[4,'QA reviewed issue',null],ESCALATE:[5,'QA independent recheck',null]}[f.phase];assert.deepEqual(a,{p_ticket_id:f.ticket,p_request_id:a.p_request_id,p_expected_revision:rev,p_action:f.phase,p_message:note,p_assignee_id:staff,p_confirmed:true});}
    calls.push(body.name);return route.continue();
   });
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const boot=await page.goto(new URL(root,base).href);assert(boot.ok());assert(boot.headers()['content-security-policy'].includes("default-src 'none'"));
   await page.evaluate(async({root,endpoint,f})=>{
    const mod=await import(root+'city-commercial-support.js'),target=document.createElement('main');document.body.append(target);const results=[];
    mod.configureCityCommercialSupport({enabled:true,mode:'test',getSession:async()=>({user:{id:f.actor}}),
     callRpc:async(name,args)=>{const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name,args}),cache:'no-store',redirect:'error'});if(!r.ok)throw Error('denied');const data=await r.json();results.push({name,data});return data;}});
    window.supportResults=results;window.support=mod.mountCityCommercialSupport(f.phase==='ASSIGN'?'/workspace/operations/support':f.phase==='RESOLVE'?'/workspace/support':'/workspace/customer/support',target);
   },{root,endpoint,f});
   const panel=page.locator('[data-city-commercial-support]'),card=panel.locator('[data-commercial-support-ticket]');
   await expect(panel.getByText('सर्वर से वर्तमान शिकायतें जाँची गईं।',{exact:true})).toBeVisible();
   const initial=await page.evaluate(()=>window.supportResults),rows=initial.find(x=>x.name===LIST).data;
   if(f.phase==='OPEN'||f.phase==='DENY'){
    assert.deepEqual(rows,[]);await expect(card).toHaveCount(0);
    const form=panel.locator('[data-support-intake]');await expect(form).toHaveCount(1);const orders=initial.find(x=>x.name===ORDERS).data;
    assert.equal(orders.length,1);assert.equal(orders[0].order_id,f.phase==='OPEN'?f.order:f.other_order);
    if(f.phase==='DENY'){
     await expect(form.locator('option[value="'+f.order+'"]')).toHaveCount(0);
     const direct=body=>page.evaluate(async({endpoint,body})=>{const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),cache:'no-store',redirect:'error'});return {status:r.status,body:await r.json()};},{endpoint,body});
     assert.deepEqual(await direct({name:READ,args:{p_ticket_id:f.ticket}}),{status:200,body:null});
     assert.deepEqual(await direct({name:OPEN,args:{p_request_id:randomUUID(),p_order_id:f.order,p_category:'PRODUCT',p_message:message,p_confirmed:true}}),{status:403,body:{code:'42501'}});
    }else{
     await form.locator('[name=order]').selectOption(f.order);await form.locator('[name=category]').selectOption('PRODUCT');await form.locator('[name=message]').fill(message);
     const submit=form.getByRole('button',{name:'शिकायत भेजें'});await submit.click();assert(!calls.includes(OPEN));await form.locator('[name=confirm]').check();await submit.click();
     await expect(card.getByRole('heading',{name:'सामान / गुणवत्ता · खुला'})).toBeVisible();await expect(card.getByText(message,{exact:true})).toBeVisible();
     const all=await page.evaluate(()=>window.supportResults),created=all.find(x=>x.name===OPEN).data;assert(id.test(created));assert.equal(created,ticket);assert.equal(all.filter(x=>x.name===OPEN).length,1);
    }
   }else{
    assert.equal(rows.length,1);assert.equal(rows[0].ticket_id,f.ticket);await expect(card).toHaveCount(1);
    if(f.phase==='ASSIGN'){
     assert.equal(rows[0].can_assign,true);assert.equal(rows[0].order_id,null);assert(!initial.some(x=>x.name===READ));await expect(card.getByText(message,{exact:true})).toHaveCount(0);
     const personnel=initial.find(x=>x.name===ASSIGNEES).data;assert(personnel.some(x=>x.assignee_id===f.staff));assert(!personnel.some(x=>x.assignee_id===f.conflicted));
     const form=card.locator('form');await form.locator('select').selectOption(f.staff);const b=form.getByRole('button',{name:'अधिकारी तय करें'});await b.click();assert(!calls.includes(ACT));await form.getByRole('checkbox').check();await b.click();
     // Assigned case may remain in minimal Ops list, but must not expose details.
     await expect(panel.getByText('सर्वर पर स्थिति दर्ज और दोबारा जाँची गई।',{exact:true})).toBeVisible();
    }else{
     assert.equal(rows[0][f.phase==='RESOLVE'?'is_assigned_support':'is_owner'],true);await expect(card.getByText(message,{exact:true})).toBeVisible();
     const label=f.phase==='RESOLVE'?'समाधान दर्ज':'स्वतंत्र दोबारा जाँच';const form=card.locator('form').filter({has:page.getByRole('button',{name:label,exact:true})});
     await form.locator('textarea').fill(f.phase==='RESOLVE'?'QA reviewed issue':'QA independent recheck');const b=form.getByRole('button',{name:label,exact:true});await b.click();assert(!calls.includes(ACT));await form.getByRole('checkbox').check();await b.click();
     await expect(card.getByRole('heading',{name:f.phase==='RESOLVE'?'सामान / गुणवत्ता · समाधान दर्ज':'सामान / गुणवत्ता · खुला'})).toBeVisible();
     await expect(card.getByText(f.phase==='RESOLVE'?'QA reviewed issue':'QA independent recheck',{exact:true})).toBeVisible();
    }
    const all=await page.evaluate(()=>window.supportResults),answer=all.find(x=>x.name===ACT).data;assert.deepEqual(answer,{ticket_id:f.ticket,revision:{ASSIGN:1,RESOLVE:5,ESCALATE:6}[f.phase],status:{ASSIGN:'ASSIGNED',RESOLVE:'RESOLVED',ESCALATE:'OPEN'}[f.phase]});assert.equal(all.filter(x=>x.name===ACT).length,1);
   }
   assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.deepEqual(errors,[]);await page.evaluate(()=>window.support.dispose());
   console.log('PASS support component phase '+f.phase+' (synthetic fixed actor, no finance or outbound messages)');
  }finally{await context.close();}
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
