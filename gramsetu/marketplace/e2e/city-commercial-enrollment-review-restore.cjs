// Actual component only with fixed synthetic fixture actor and canonical SQL.
// No managed Auth, private document retrieval, real enrollment or commerce.
const assert=require('node:assert/strict'),{chromium}=require('playwright'),{expect}=require('@playwright/test'),{randomUUID}=require('node:crypto');
const base=new URL(process.env.GRAMSETU_BASE_URL||'http://invalid.invalid');
assert(base.protocol==='http:'&&base.hostname==='127.0.0.1'&&base.port&&base.pathname==='/'&&!base.username&&!base.password&&!base.search&&!base.hash);
const f=JSON.parse(process.env.GS_ENROLLMENT_REVIEW_FIXTURE||'null'),id=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
assert(f&&Object.keys(f).sort().join(',')==='actor,assignment,enrollment,phase'&&[f.actor,f.assignment,f.enrollment].every(x=>id.test(x))&&['ATTEST','BIND_PENDING','ACTIVATE','DENY','REVOKED'].includes(f.phase));
const root='/gramsetu/marketplace/',endpoint='/qa/review-rpc',LIST='list_my_city_commercial_enrollment_review_work',ACT='act_my_city_commercial_enrollment_review';
const stage={ATTEST:['स्वतंत्र पुष्टि दर्ज करें','स्वतंत्र पुष्टि दर्ज, अलग संचालन मंज़ूरी बाकी।','ATTESTED','attested'],BIND_PENDING:['लंबित संस्था दर्ज करें','प्रारंभिक संस्था लंबित; स्थल/पहचान की अलग जाँच।','PENDING_ROLE','pending_bound'],ACTIVATE:['भूमिका क्षमता सत्यापित करें','वर्तमान क्षमता सत्यापित — बिक्री नहीं।','VERIFIED_CAPABILITY','capability_current']};
const denied=['DENY','REVOKED'].includes(f.phase),action=f.phase==='DENY'?'ATTEST':f.phase==='REVOKED'?'ACTIVATE':f.phase;
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
  try{
   const calls=[],responses=[];
   await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin!==base.origin||u.search||u.hash)return route.abort('blockedbyclient');
    if(req.method()==='GET'&&[root,root+'city-commercial-enrollment-review.js'].includes(u.pathname))return route.continue();
    if(req.method()!=='POST'||u.pathname!==endpoint)return route.abort('blockedbyclient');
    const body=req.postDataJSON();assert.deepEqual(Object.keys(body).sort(),['args','name']);
    if(body.name===LIST)assert.deepEqual(body.args,{p_limit:50});
    else{assert.equal(body.name,ACT);assert(id.test(body.args.p_request_id));assert.deepEqual(body.args,{p_assignment:f.assignment,p_request_id:body.args.p_request_id,p_action:action,p_confirmed:true});}
    calls.push(body.name);return route.continue();
   });
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const boot=await page.goto(new URL(root,base).href);assert(boot.ok());assert(boot.headers()['content-security-policy'].includes("default-src 'none'"));
   const result=await page.evaluate(async({f,root,endpoint,LIST,ACT})=>{
    const mod=await import(root+'city-commercial-enrollment-review.js'),target=document.createElement('main');document.body.append(target);
    const results=[];
    mod.configureCityCommercialEnrollmentReview({enabled:true,getSession:async()=>({user:{id:f.actor}}),
      callRpc:async(name,args)=>{const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name,args}),cache:'no-store',redirect:'error'});if(!r.ok)throw Error('denied');const data=await r.json();results.push({name,data});return data;}});
    window.reviewResults=results;
    window.review=await mod.mountCityCommercialEnrollmentReview(['/workspace/verifier/enrollment','/workspace/operations/enrollment'][['ATTEST','DENY'].includes(f.phase)?0:1],target);
    return results;
   },{f,root,endpoint,LIST,ACT});
   assert.equal(result.length,1);assert.equal(result[0].name,LIST);
   const rows=result[0].data;assert(Array.isArray(rows));
   const card=page.locator('[data-city-enrollment-review] article');
   if(denied){
    assert.deepEqual(rows,[]);await expect(card).toHaveCount(0);
    await expect(page.getByText('इस कर्मचारी को कोई वर्तमान अधिकृत आवेदन आवंटित नहीं है।')).toBeVisible();
    const args={p_assignment:f.assignment,p_request_id:randomUUID(),p_action:action,p_confirmed:true};
    const reply=await page.evaluate(async({endpoint,ACT,args})=>{const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:ACT,args}),cache:'no-store',redirect:'error'});return {status:r.status,body:await r.json()};},{endpoint,ACT,args});
    assert.deepEqual(reply,{status:403,body:{code:'42501'}});
    assert.deepEqual(calls,[LIST,ACT]);
   }else{
    assert.equal(rows.length,1);const row=rows[0];assert.equal(row.assignment_id,f.assignment);assert.equal(row.enrollment_id,f.enrollment);assert.equal(row.role,'SELLER');
    for(const k of ['manifest_sha256','private_storage_reference','applicant_id','identity_manifest_sha256','private_review_evidence_sha256'])assert(!Object.hasOwn(row,k));
    assert.equal(row[action==='ATTEST'?'is_reviewer':'is_operations'],true);assert.equal(row[action==='ATTEST'?'can_attest':action==='BIND_PENDING'?'can_bind':'can_activate'],true);
    await expect(card).toHaveCount(1);const [button,readback,expected,flag]=stage[f.phase];const b=card.getByRole('button',{name:button,exact:true});
    await b.click();assert.deepEqual(calls,[LIST]);await card.getByRole('checkbox').check();await b.click();
    await expect(card.getByText(readback,{exact:true})).toBeVisible();await expect(b).toHaveCount(0);
    const all=await page.evaluate(()=>window.reviewResults);assert.deepEqual(all.map(x=>x.name),[LIST,LIST,ACT,LIST,LIST]);
    assert.deepEqual(all[2].data,{assignment_id:f.assignment,enrollment_id:f.enrollment,action,status:expected,sale_ready:false});
    assert.equal(all[4].data[0][flag],true);
    if(f.phase==='BIND_PENDING')await expect(card.getByRole('button',{name:stage.ACTIVATE[0]})).toHaveCount(0);
    assert.deepEqual(calls,[LIST,LIST,ACT,LIST,LIST]);
   }
   assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.deepEqual(errors,[]);
   await page.evaluate(()=>window.review.dispose());
   console.log('PASS enrollment review component phase '+f.phase+' (synthetic fixed actor, no commerce)');
  }finally{await context.close();}
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
