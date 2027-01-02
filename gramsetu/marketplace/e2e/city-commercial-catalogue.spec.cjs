const {test,expect}=require("@playwright/test");
const {createHash}=require("node:crypto");
const sha=x=>createHash("sha256").update(x).digest("hex");
const id=n=>String(n).repeat(8)+"-"+String(n).repeat(4)+"-4"+String(n).repeat(3)+"-8"+String(n).repeat(3)+"-"+String(n).repeat(12);
const TERMS="QA synthetic supply terms only";
const FIX=process.env.GS_CATALOGUE_ACTUAL_FIXTURE?JSON.parse(process.env.GS_CATALOGUE_ACTUAL_FIXTURE):null;
async function mount(page,config){
 await page.goto("/gramsetu/marketplace/");
 await page.evaluate(async c=>{
  const mod=await import("/gramsetu/marketplace/city-commercial-catalogue.js");
  const target=document.createElement("main");target.id="catalogue-qa";document.body.append(target);
  window.qa={user:c.user,calls:[],c};
  mod.configureCityCommercialCatalogue({enabled:c.enabled,getSession:async()=>({user:{id:qa.user}}),
   callRpc:async(name,args={})=>{
    qa.calls.push({name,args});
    if(c.actual){const response=await fetch("/qa/rpc",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({actor:qa.user,name,args})});if(!response.ok)throw Error("RPC failed");return response.json();}
    if(name==="read_my_city_commercial_catalogue_context")return c.context;
    if(name==="list_my_city_commercial_catalogue_work")return c.rows||[];
    if(name==="read_my_city_commercial_catalogue_permissions")return c.permissionsByDraft?.[args.p_draft]??c.permissions;
    if(name==="read_city_commercial_catalogue_review_evidence")return c.meta;
    if(name==="confirm_city_commercial_catalogue_producer" && c.unknownProducerConfirmation){
     await new Promise(resolve=>{qa.releaseConfirmation=resolve;});
     throw Error("Synthetic producer acknowledgement lost");
    }
    if(name==="publish_city_commercial_catalogue"&&c.publication){
     if(args.p_draft===c.publication.firstDraft)throw Error("Synthetic acknowledgement lost");
     if(!c.holdPublication)Object.assign(c.rows.find(row=>row.draft_id===args.p_draft),{
      sku_id:c.publication.sku,listing_id:c.publication.listing
     });
     return {sku_id:c.publication.sku,listing_id:c.publication.listing,sale_ready:false};
    }
    throw Error("not approved");
   },loadApprovedSupplyTerms:async()=>{
    qa.termsReads=(qa.termsReads??0)+1;
    if(qa.holdTerms){
     qa.holdTerms=false;
     await new Promise(resolve=>{qa.releaseTerms=resolve;});
    }
    return qa.c.terms;
   },
   loadReviewedEvidence:c.evidence?async()=>({...c.evidence,mediaBytes:Uint8Array.from(atob(c.evidence.mediaBase64),x=>x.charCodeAt(0))}):undefined});
  await mod.renderCityCommercialCatalogue("/catalogue/commercial",target);
 },config);
 return page.locator("#catalogue-qa");
}
async function fill(panel){
 await panel.locator("[name=site]").selectOption({index:1});await panel.locator("[name=source]").selectOption({index:1});
 await panel.locator("[name=family]").selectOption({index:1});await panel.locator("[name=activity]").selectOption("MADE");
 await panel.locator("[name=name]").fill("QA art browser");await panel.locator("[name=variant]").fill("blue");
 await panel.locator("[name=materials]").fill("QA cotton");await panel.locator("[name=quantity]").fill("1");await panel.locator("[name=price]").fill("25.00");
 await panel.locator("[name=confirm]").check();
}
test("default disabled and unscoped context no author form even forged DOM source",async({page})=>{
 const base={user:id(1),context:{policy:{policy_id:id(2)},seller_sites:[],sources:[],families:[]},rows:[]};
 let p=await mount(page,{...base,enabled:false});await expect(p.locator("[data-city-commercial-catalogue]")).toHaveCount(0);
 p=await mount(page,{...base,enabled:true});await expect(p.locator("form")).toHaveCount(0);
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith("submit_")))).toEqual([]);
});
test("wrong supply terms and missing reviewer evidence cannot confirm",async({page})=>{
 const row={draft_id:id(3),policy_id:id(2),product_name:"QA",variant_name:"blue",producer_name:"P",seller_name:"S",pack_quantity:1,pack_unit:"piece",price_minor:2500,supply_terms_sha256:sha(TERMS),manifest_id:id(4)};
 let p=await mount(page,{user:id(1),enabled:true,context:{policy:null,seller_sites:[],sources:[],families:[]},rows:[row],permissions:{draft_id:row.draft_id,can_producer_confirm:true},terms:"altered"});
 await p.getByRole("button",{name:"स्वीकृत आपूर्ति शर्तें पढ़ें"}).click();await expect(p.getByText(/स्वीकृत शर्तें नहीं मिलीं/)).toBeVisible();
 await expect(p.getByRole("button",{name:"उत्पादक पुष्टि दर्ज करें"})).toHaveCount(0);
 p=await mount(page,{user:id(1),enabled:true,context:{policy:null,seller_sites:[],sources:[],families:[]},rows:[{...row,producer_confirmed:true}],permissions:{draft_id:row.draft_id,can_review:true},meta:{draft_id:row.draft_id,manifest_id:row.manifest_id}});
 await p.getByRole("button",{name:"वास्तविक प्रमाण खोलें"}).click();await expect(p.getByText(/वास्तविक प्रमाण सत्यापित नहीं हुए/)).toBeVisible();
 await expect(p.getByRole("button",{name:"स्वतंत्र समीक्षा दर्ज करें"})).toHaveCount(0);
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name==="review_city_commercial_catalogue"))).toEqual([]);
});
test("producer keeps keyboard focus while opening and retrying approved supply terms",async({page})=>{
 const row={draft_id:id(3),policy_id:id(2),product_name:"QA",variant_name:"blue",producer_name:"P",seller_name:"S",pack_quantity:1,pack_unit:"piece",price_minor:2500,supply_terms_sha256:sha(TERMS)};
 const p=await mount(page,{user:id(1),enabled:true,context:{policy:null,seller_sites:[],sources:[],families:[]},rows:[row],permissions:{draft_id:row.draft_id,can_producer_confirm:true},terms:"altered"});
 const open=p.getByRole("button",{name:"स्वीकृत आपूर्ति शर्तें पढ़ें"});
 const confirm=p.getByRole("button",{name:"उत्पादक पुष्टि दर्ज करें"});
 await page.evaluate(()=>{qa.holdTerms=true;});
 await open.press("Enter");
 await page.waitForFunction(()=>Boolean(qa.releaseTerms));
 try{
  await expect(open).toBeFocused({timeout:2000});
  await expect(open).toHaveAttribute("aria-disabled","true");
  await page.keyboard.press("Enter");
  expect(await page.evaluate(()=>qa.termsReads)).toBe(1);
  await expect(confirm).toHaveCount(0);
 }finally{await page.evaluate(()=>qa.releaseTerms());}
 await expect(p.getByText(/स्वीकृत शर्तें नहीं मिलीं/)).toBeVisible();
 await expect(open).toBeFocused();
 await expect(open).toBeEnabled();
 await page.evaluate(terms=>{qa.c.terms=terms;},TERMS);
 await page.keyboard.press("Enter");
 await expect(p.getByText(TERMS,{exact:true})).toBeVisible();
 await expect(open).toBeFocused();
 await expect(confirm).toHaveCount(1);
 await expect(p.getByRole("checkbox")).not.toBeChecked();
 await page.keyboard.press("Enter");
 expect(await page.evaluate(()=>qa.termsReads)).toBe(2);
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name==="confirm_city_commercial_catalogue_producer"))).toHaveLength(0);
});
test("producer can reach status refresh after an uncertain keyboard confirmation",async({page})=>{
 const row={draft_id:id(3),policy_id:id(2),product_name:"QA",variant_name:"blue",producer_name:"P",seller_name:"S",pack_quantity:1,pack_unit:"piece",price_minor:2500,supply_terms_sha256:sha(TERMS)};
 const p=await mount(page,{user:id(1),enabled:true,context:{policy:null,seller_sites:[],sources:[],families:[]},rows:[row],permissions:{draft_id:row.draft_id,can_producer_confirm:true},terms:TERMS,unknownProducerConfirmation:true});
 await p.getByRole("button",{name:"स्वीकृत आपूर्ति शर्तें पढ़ें"}).press("Enter");
 await p.getByRole("checkbox").check();
 const status=p.getByRole("status").first();
 const refresh=p.getByRole("button",{name:"स्थिति फिर जाँचें"});
 await p.getByRole("button",{name:"उत्पादक पुष्टि दर्ज करें"}).press("Enter");
 await page.waitForFunction(()=>Boolean(qa.releaseConfirmation));
 try{
  await expect(status).toBeFocused({timeout:2000});
  await expect(refresh).toBeDisabled();
  await page.keyboard.press("Enter");
  expect(await page.evaluate(()=>qa.calls.filter(x=>x.name==="confirm_city_commercial_catalogue_producer"))).toHaveLength(1);
 }finally{await page.evaluate(()=>qa.releaseConfirmation());}
 await expect(status).toContainText("काम की पुष्टि नहीं मिली।");
 await expect(refresh).toBeFocused();
 await expect(p.getByRole("button",{name:"उत्पादक पुष्टि दर्ज करें"})).toHaveCount(0);
 await page.keyboard.press("Enter");
 await expect(p.getByRole("button",{name:"स्वीकृत आपूर्ति शर्तें पढ़ें"})).toBeVisible();
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name==="confirm_city_commercial_catalogue_producer"))).toHaveLength(1);
});
test("actual disposable SQL browser author→producer→verifier→Ops, no commerce",async({page,request})=>{
 test.skip(!FIX,"explicit local disposable SQL bridge only");
 const base={enabled:true,actual:true,terms:FIX.terms,evidence:FIX.evidence};
 let p=await mount(page,{...base,user:FIX.seller});await fill(p);await p.getByRole("button",{name:"उत्पाद प्रारूप भेजें"}).click();
 await expect(p.getByText(/उत्पादक की पुष्टि बाकी/)).toBeVisible();
 p=await mount(page,{...base,user:FIX.other});await expect(p.getByText("QA art browser",{exact:false})).toHaveCount(0);
 p=await mount(page,{...base,user:FIX.producer});await p.getByRole("button",{name:"स्वीकृत आपूर्ति शर्तें पढ़ें"}).click();
 await expect(p.getByText(FIX.terms,{exact:true})).toBeVisible();await p.locator("form input[type=checkbox]").check();await p.getByRole("button",{name:"उत्पादक पुष्टि दर्ज करें"}).click();await expect(p.getByText(/उत्पादक की पुष्टि दर्ज/)).toBeVisible();
 // Explicit test-only upload service fixture registration, not a user UI grant.
 const r=await request.post("/qa/provision-evidence");expect(r.ok()).toBe(true);
 p=await mount(page,{...base,user:FIX.verifier});await p.getByRole("button",{name:"वास्तविक प्रमाण खोलें"}).click();
 await expect(p.getByText(FIX.evidence.originText,{exact:true})).toBeVisible();await expect(p.getByAltText("जाँचा वास्तविक उत्पाद चित्र")).toBeVisible();
 await p.locator("form input[type=checkbox]").check();await p.getByRole("button",{name:"स्वतंत्र समीक्षा दर्ज करें"}).click();await expect(p.getByText(/स्वतंत्र जाँच पूरी/)).toBeVisible();
 p=await mount(page,{...base,user:FIX.ops});await p.locator("form input[type=checkbox]").check();await p.getByRole("button",{name:"संचालन सूची मंज़ूर करें"}).click();await expect(p.getByText(/सूची तैयार है/)).toBeVisible();
});

test("incomplete publication cannot clear an unresolved Ops acknowledgement",async({page})=>{
 const firstDraft=id(3),secondDraft=id(4),sku=id(5),listing=id(6);
 const rows=[{draft_id:firstDraft,product_name:"QA first publication"},
             {draft_id:secondDraft,product_name:"QA second publication"}].map(row=>({
  ...row,variant_name:"blue", producer_name:"QA producer",seller_name:"QA seller",
  pack_quantity:1,pack_unit:"piece",price_minor:2500,producer_confirmed:true,reviewed:true,
  sku_id:null,listing_id:null,sale_ready:false
 }));
 const permissionsByDraft=Object.fromEntries(rows.map(row=>[row.draft_id,{draft_id:row.draft_id,can_publish:true}]));
 const panel=await mount(page,{user:id(1),enabled:true,context:{policy:null,seller_sites:[],sources:[],families:[]},
  rows,permissionsByDraft,publication:{firstDraft,sku,listing}});
 const card=name=>panel.locator("article").filter({has:page.getByRole("heading",{name})});
 const first=card(/QA first publication/),second=card(/QA second publication/);
 const publish=name=>name.getByRole("button",{name:"संचालन सूची मंज़ूर करें"});
 const refresh=panel.getByRole("button",{name:"स्थिति फिर जाँचें"});
 const writes=()=>page.evaluate(()=>qa.calls.filter(({name})=>name==="publish_city_commercial_catalogue"));
 await first.getByRole("checkbox").check();
 await publish(first).click();
 await expect(panel.getByRole("status")).toHaveText(/काम की पुष्टि नहीं मिली/);
 expect(await writes()).toHaveLength(1);
 await page.evaluate(value=>{qa.c.rows[0].listing_id=value;},listing);
 await refresh.click();
 await expect(first.getByText(/सूची की पूर्ण पुष्टि नहीं मिली/)).toBeVisible({timeout:3000});
 await expect(first.getByText(/सूची तैयार है/)).toHaveCount(0);
 await second.getByRole("checkbox").check();
 await publish(second).click();
 await expect(panel.getByRole("status")).toHaveText(/पिछले काम का परिणाम स्पष्ट नहीं/);
 expect(await writes()).toHaveLength(1);
 await page.evaluate(value=>{qa.c.rows[0].sku_id=value;},sku);
 await refresh.click();
 await expect(first.getByText(/सूची तैयार है.*बिक्री की अलग मंज़ूरी बाकी/)).toBeVisible();
 await page.evaluate(()=>{qa.c.holdPublication=true;});
 await second.getByRole("checkbox").check();
 await publish(second).click();
 await expect(panel.getByRole("status")).toHaveText(/अपने खाते की स्थिति सर्वर से जाँची गई/);
 await second.getByRole("checkbox").check();
 await publish(second).click();
 await expect(panel.getByRole("status")).toHaveText(/ताज़ा सूची फिर जाँचें/);
 expect(await writes()).toHaveLength(2);
 await page.evaluate(({other,sku})=>Object.assign(qa.c.rows[1],{listing_id:other,sku_id:sku}),{other:id(7),sku});
 await refresh.click();
 await expect(second.getByText(/सूची की पूर्ण पुष्टि नहीं मिली/)).toBeVisible();
 await page.evaluate(value=>{qa.c.rows[1].listing_id=value;},listing);
 await refresh.click();
 await expect(second.getByText(/सूची तैयार है.*बिक्री की अलग मंज़ूरी बाकी/)).toBeVisible();
 const final=await writes();
 expect(final.map(({args})=>args.p_draft)).toEqual([firstDraft,secondDraft]);
});
