// Actual UI component, fixed synthetic author/producer/Ops only. Missing verified
// artifact loader keeps reviewer UI closed; native independent review separate.
const assert=require('node:assert/strict'),{chromium}=require('playwright'),{expect}=require('@playwright/test'),{randomUUID,createHash}=require('node:crypto');
const base=new URL(process.env.GRAMSETU_BASE_URL||'http://invalid.invalid');assert(base.protocol==='http:'&&base.hostname==='127.0.0.1'&&base.port&&base.pathname==='/'&&!base.username&&!base.password&&!base.search&&!base.hash);
const f=JSON.parse(process.env.GS_CATALOGUE_PUBLICATION_FIXTURE||'null'),id=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const TERMS='synthetic catalogue QA terms',digest=createHash('sha256').update(TERMS).digest('hex');
assert(f&&Object.keys(f).sort().join(',')==='actor,draft,family,location,manifest,phase,policy,source'&&[f.actor,f.family,f.location,f.policy,f.source].every(x=>id.test(x))&&['AUTHOR','DENY','CONSENT','REVIEW_CLOSED','PUBLISH'].includes(f.phase));
assert(f.phase==='AUTHOR'?f.draft===null:id.test(f.draft));
const root='/gramsetu/marketplace/',endpoint='/qa/catalogue-publication-rpc';
const C='read_my_city_commercial_catalogue_context',L='list_my_city_commercial_catalogue_work',PER='read_my_city_commercial_catalogue_permissions',E='read_city_commercial_catalogue_review_evidence',S='submit_city_commercial_catalogue_draft',A='confirm_city_commercial_catalogue_producer',P='publish_city_commercial_catalogue';
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
  try{
   let draft=f.draft;const calls=[];
   await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());if(u.origin!==base.origin||u.search||u.hash)return route.abort('blockedbyclient');
    if(req.method()==='GET'&&[root,root+'city-commercial-catalogue.js'].includes(u.pathname))return route.continue();
    if(req.method()!=='POST'||u.pathname!==endpoint)return route.abort('blockedbyclient');
    const body=req.postDataJSON();assert.deepEqual(Object.keys(body).sort(),['args','name']);const a=body.args;
    if(body.name===C)assert.deepEqual(a,{p_category:'ART',p_search:a.p_search==='QA commercial art'?'QA commercial art':'',p_limit:30});
    else if(body.name===L)assert.deepEqual(a,{p_limit:30});
    else if(body.name===PER)assert.deepEqual(a,{p_draft:draft});
    else if(body.name===E){assert.equal(f.phase,'REVIEW_CLOSED');assert.deepEqual(a,{p_draft:draft,p_manifest:f.manifest});}
    else if(body.name===S){assert.equal(f.phase,'AUTHOR');assert.equal(draft,null);assert(id.test(a.p_draft));draft=a.p_draft;assert.deepEqual(a,{p_draft:draft,p_policy:f.policy,p_location:f.location,p_family:f.family,p_producer_site:f.source,p_name:'QA woven item',p_variant:'blue',p_quantity:1,p_unit:'piece',p_materials:'QA cotton',p_activity:'MADE',p_price_minor:2500,p_confirmed:true});}
    else if(body.name===A){assert(['CONSENT','DENY'].includes(f.phase)&&id.test(a.p_request));assert.deepEqual(a,{p_draft:draft,p_terms_sha256:digest,p_request:a.p_request,p_confirmed:true});}
    else {assert.equal(body.name,P);assert.equal(f.phase,'PUBLISH');assert(id.test(a.p_request));assert.deepEqual(a,{p_draft:draft,p_request:a.p_request,p_confirmed:true});}
    calls.push(body.name);return route.continue();
   });
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));const boot=await page.goto(new URL(root,base).href);assert(boot.ok());assert(boot.headers()['content-security-policy'].includes("default-src 'none'"));
   const initial=await page.evaluate(async({root,endpoint,f,TERMS,digest})=>{
    const mod=await import(root+'city-commercial-catalogue.js'),target=document.createElement('main');document.body.append(target);const results=[];
    mod.configureCityCommercialCatalogue({enabled:true,getSession:async()=>({user:{id:f.actor}}),
      callRpc:async(name,args)=>{const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name,args}),cache:'no-store',redirect:'error'});if(!r.ok)throw Error('denied');const data=await r.json();results.push({name,data});return data;},
      loadApprovedSupplyTerms:async binding=>{if(f.phase!=='CONSENT'||binding.policyId!==f.policy||binding.termsSha256!==digest)throw Error('terms scope');return TERMS;}});
    window.catalogueResults=results;await mod.renderCityCommercialCatalogue('/catalogue/commercial',target);return results;
   },{root,endpoint,f,TERMS,digest});
   assert.deepEqual(initial.slice(0,2).map(x=>x.name),[C,L]);const rows=initial[1].data;assert(Array.isArray(rows));
   const panel=page.locator('[data-city-commercial-catalogue]'),card=panel.locator('[data-work] article');
   if(f.phase==='DENY'){
    assert.deepEqual(rows,[]);await expect(card).toHaveCount(0);await expect(panel.locator('form')).toHaveCount(0);
    const args={p_draft:f.draft,p_terms_sha256:digest,p_request:randomUUID(),p_confirmed:true};
    const reply=await page.evaluate(async({endpoint,A,args})=>{const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:A,args}),cache:'no-store',redirect:'error'});return {status:r.status,body:await r.json()};},{endpoint,A,args});assert.deepEqual(reply,{status:403,body:{code:'42501'}});
   }else if(f.phase==='AUTHOR'){
    assert.deepEqual(rows,[]);await panel.locator('[name=site]').selectOption(f.location);await panel.locator('[name=source]').selectOption(f.source);await panel.locator('[name=family_search]').fill('QA commercial art');
    const search=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===endpoint&&r.request().postDataJSON().args?.p_search==='QA commercial art');
    await panel.getByRole('button',{name:'परिवार खोजें'}).click();await search;await panel.locator('[name=family]').selectOption(f.family);await panel.locator('[name=activity]').selectOption('MADE');
    for(const [name,value] of Object.entries({name:'QA woven item',variant:'blue',materials:'QA cotton',quantity:'1',price:'25.00'}))await panel.locator('[name='+name+']').fill(value);
    const submit=panel.getByRole('button',{name:'उत्पाद प्रारूप भेजें'});await submit.click();assert(!calls.includes(S));await panel.locator('[name=confirm]').check();await submit.click();
    await expect(card.getByText('उत्पादक की पुष्टि बाकी।')).toBeVisible();await expect(card.getByText('QA woven item · blue')).toBeVisible();
    const all=await page.evaluate(()=>window.catalogueResults);assert.equal(all.find(x=>x.name===S).data,draft);assert.equal(all.filter(x=>x.name===S).length,1);assert.equal(all.filter(x=>x.name===L).at(-1).data[0].draft_id,draft);
   }else{
    assert.equal(rows.length,1);assert.equal(rows[0].draft_id,f.draft);assert.equal(rows[0].sale_ready,false);assert.equal(rows[0].product_name,'QA woven item');
    if(f.phase==='CONSENT'){
     await card.getByRole('button',{name:'स्वीकृत आपूर्ति शर्तें पढ़ें'}).click();await expect(card.getByText(TERMS,{exact:true})).toBeVisible();const confirm=card.getByRole('button',{name:'उत्पादक पुष्टि दर्ज करें'});await confirm.click();assert(!calls.includes(A));await card.getByRole('checkbox').check();await confirm.click();await expect(card.getByText('उत्पादक की पुष्टि दर्ज। प्रमाण की स्वतंत्र जाँच बाकी।')).toBeVisible();
     const all=await page.evaluate(()=>window.catalogueResults);assert.equal(all.find(x=>x.name===A).data,f.draft);assert.equal(all.filter(x=>x.name===A).length,1);assert.equal(all.filter(x=>x.name===L).at(-1).data[0].producer_confirmed,true);
    }else if(f.phase==='REVIEW_CLOSED'){
     await card.getByRole('button',{name:'वास्तविक प्रमाण खोलें'}).click();await expect(card.getByText('वास्तविक प्रमाण सत्यापित नहीं हुए। समीक्षा बंद है।')).toBeVisible();
     await expect(card.getByRole('button',{name:'स्वतंत्र समीक्षा दर्ज करें'})).toHaveCount(0);await expect(card.getByAltText('जाँचा वास्तविक उत्पाद चित्र')).toHaveCount(0);
    }else{
     assert.equal(rows[0].reviewed,true);const approve=card.getByRole('button',{name:'संचालन सूची मंज़ूर करें'});await approve.click();assert(!calls.includes(P));await card.getByRole('checkbox').check();await approve.click();
     await expect(card.getByText('सूची तैयार है। स्टॉक, मार्ग, ऑफ़र और बिक्री की अलग मंज़ूरी बाकी।')).toBeVisible();
     const all=await page.evaluate(()=>window.catalogueResults);const result=all.find(x=>x.name===P).data;assert(id.test(result.sku_id)&&id.test(result.listing_id)&&id.test(result.source_link_id)&&result.sale_ready===false);
     const read=all.filter(x=>x.name===L).at(-1).data[0];assert.equal(read.draft_id,f.draft);assert.equal(read.listing_id,result.listing_id);assert.equal(read.sale_ready,false);assert.equal(all.filter(x=>x.name===P).length,1);
    }
   }
   assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.deepEqual(errors,[]);
   console.log('PASS catalogue publication component phase '+f.phase+' (synthetic fixed actor, no commerce or real rights)');
  }finally{await context.close();}
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
