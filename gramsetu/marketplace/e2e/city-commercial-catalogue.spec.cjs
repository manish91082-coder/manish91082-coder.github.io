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
    if(name==="read_my_city_commercial_catalogue_permissions")return c.permissions;
    if(name==="read_city_commercial_catalogue_review_evidence")return c.meta;
    throw Error("not approved");
   },loadApprovedSupplyTerms:async()=>c.terms,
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
