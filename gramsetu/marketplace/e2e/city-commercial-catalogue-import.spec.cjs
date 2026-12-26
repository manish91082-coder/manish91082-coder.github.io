const {test,expect}=require("@playwright/test");
const id=n=>String(n).repeat(8)+"-"+String(n).repeat(4)+"-4"+String(n).repeat(3)+"-8"+String(n).repeat(3)+"-"+String(n).repeat(12);
const U=id(1),OTHER=id(2),POL=id(3),SITE=id(4),SOURCE=id(5),FAMILY=id(6);
const H="name\tvariant\tquantity\tunit\tmaterials\tprice_inr\n";
async function boot(page,opts={}){
 await page.goto("/gramsetu/marketplace/");
 await page.evaluate(async({U,OTHER,POL,SITE,SOURCE,FAMILY,opts})=>{
  const m=await import("/gramsetu/marketplace/city-commercial-catalogue-import.js"),target=document.createElement("main");target.id="import-qa";document.body.append(target);
  const q=window.qa={user:opts.denied?OTHER:U,rows:[],writes:[],fail:!!opts.fail};
  m.configureCityCommercialCatalogueImport({enabled:opts.enabled!==false,getSession:async()=>({user:{id:q.user}}),callRpc:async(name,args)=>{
   if(name==="read_my_city_commercial_catalogue_context")return {policy:{policy_id:POL},seller_sites:q.user===U?[{location_id:SITE,location_name:"QA site"}]:[],sources:q.user===U?[{location_id:SITE,producer_site_id:SOURCE,public_name:"QA producer",site_name:"QA village",activity_types:["MADE"]}]:[],families:[{family_id:FAMILY,family_name:"QA family"}]};
   if(name==="list_my_city_commercial_catalogue_work")return q.user===U?q.rows:[];
   if(name==="submit_city_commercial_catalogue_draft"&&q.user===U){q.writes.push(args);q.rows.push({draft_id:args.p_draft,product_name:args.p_name,variant_name:args.p_variant});if(q.fail)throw Error("unknown");return args.p_draft;}throw Error("denied");
  }});await m.mountCityCommercialCatalogueImport("/workspace/seller/catalogue",target);
 },{U,OTHER,POL,SITE,SOURCE,FAMILY,opts});
 return page.locator("#import-qa");
}
async function fill(p,text){await p.locator("[name=site]").selectOption(SITE);await p.locator("[name=source]").selectOption(SOURCE);await p.locator("[name=family]").selectOption(FAMILY);await p.locator("[name=activity]").selectOption("MADE");await p.locator("textarea").fill(H+text);await p.getByRole("button",{name:"केवल पूर्वावलोकन"}).click();}
test("default off and role denial",async({page})=>{let p=await boot(page,{enabled:false});await expect(p.locator("form")).toHaveCount(0);p=await boot(page,{denied:true});await expect(p.locator("form")).toBeHidden();});
test("per-row validation, duplicate, invalid spreadsheet formula, explicit draft-only commit",async({page})=>{
 const p=await boot(page);await fill(p,"QA craft\tblue\t2\tpiece\twood\t30.25\nQA duplicate\tred\t1\tpiece\tclay\t20\nQA duplicate\tred\t1\tpiece\tclay\t25\n=SUM()\tred\t1\tpiece\twood\t50");
 await expect(p.getByText(/दोहराए गए/)).toHaveCount(2);await expect(p.getByText(/छह कॉलम और मान्य/)).toHaveCount(1);await expect(p.getByRole("button",{name:"यह प्रारूप भेजें"})).toHaveCount(1);
 await p.getByRole("button",{name:"यह प्रारूप भेजें"}).click();expect(await page.evaluate(()=>qa.writes.length)).toBe(0);await p.locator("input[type=checkbox]").check();await p.getByRole("button",{name:"यह प्रारूप भेजें"}).click();await expect(p.getByText(/प्रारूप दर्ज। उत्पादक/)).toBeVisible();
 expect(await page.evaluate(()=>qa.writes[0].p_price_minor)).toBe(3025);
});
test("uncertain receipt reconciles same row without duplicate; account changes clear local input",async({page})=>{
 const p=await boot(page,{fail:true});await fill(p,"QA craft\tblue\t2\tpiece\twood\t30.25");await p.locator("input[type=checkbox]").check();await p.getByRole("button",{name:"यह प्रारूप भेजें"}).click();await expect(p.getByText(/पुष्टि नहीं मिली/)).toBeVisible();await p.getByRole("button",{name:"यह प्रारूप भेजें"}).click();await expect(p.getByText(/समान प्रारूप पहले दर्ज/)).toBeVisible();expect(await page.evaluate(()=>qa.writes.length)).toBe(1);
 await page.evaluate(OTHER=>{qa.user=OTHER;window.dispatchEvent(new Event("gramsetu:staging-session-changed"));},OTHER);await expect(p.locator("form")).toBeHidden();await expect(p.getByText(/QA craft/)).toHaveCount(0);await expect(p.locator("textarea")).toHaveValue(H);
});
test("actual disposable bridge: two confirmed rows and unauthorized other account",async({page},info)=>{
 test.skip(!process.env.GS_CATALOGUE_ACTUAL_FIXTURE||info.project.name!=="desktop-chromium","disposable actual bridge only");
 const f=JSON.parse(process.env.GS_CATALOGUE_ACTUAL_FIXTURE);
 const qaOrigin=new URL(process.env.GRAMSETU_BASE_URL||"http://invalid.invalid");
 expect(qaOrigin.protocol).toBe("http:");expect(qaOrigin.hostname).toBe("127.0.0.1");expect(qaOrigin.port).not.toBe("");expect(qaOrigin.pathname).toBe("/");
 await page.route("**/*",route=>new URL(route.request().url()).origin===qaOrigin.origin?route.continue():route.abort("blockedbyclient"));
 const bootResponse=await page.goto("/gramsetu/marketplace/");expect(bootResponse.headers()["content-security-policy"]).toContain("default-src 'none'");
 expect(bootResponse.headers()["content-security-policy"]).toContain("script-src 'self'");expect(bootResponse.headers()["content-security-policy"]).toContain("connect-src 'self'");
 await page.evaluate(async f=>{
  const m=await import("/gramsetu/marketplace/city-commercial-catalogue-import.js"),target=document.createElement("main");target.id="actual-import";document.body.append(target);
  window.qa={user:f.seller};m.configureCityCommercialCatalogueImport({enabled:true,getSession:async()=>({user:{id:qa.user}}),callRpc:async(name,args)=>{const r=await fetch("/qa/rpc",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({actor:qa.user,name,args})});if(!r.ok)throw Error("denied");return r.json();}});
  await m.mountCityCommercialCatalogueImport("/workspace/seller/catalogue",target);
 },f);
 const p=page.locator("#actual-import");
 await p.locator("[name=site]").selectOption({index:1});await p.locator("[name=source]").selectOption({index:1});await p.locator("[name=family]").selectOption({label:"QA art family"});await p.locator("[name=activity]").selectOption("MADE");
 await p.locator("textarea").fill(H+"QA actual one\tblue\t2\tpiece\twood\t30.25\nQA actual two\tred\t1\tset\tclay\t50");await p.getByRole("button",{name:"केवल पूर्वावलोकन"}).click();
 await p.locator("article").nth(0).locator("input").check();await p.locator("article").nth(0).getByRole("button").click();await expect(p.locator("article").nth(0).getByText(/प्रारूप दर्ज/)).toBeVisible();
 await p.locator("article").nth(1).locator("input").check();await p.locator("article").nth(1).getByRole("button").click();await expect(p.locator("article").nth(1).getByText(/प्रारूप दर्ज/)).toBeVisible();
 const foreignRead=page.waitForResponse(r=>{try{return new URL(r.url()).pathname==="/qa/rpc"&&r.request().method()==="POST"&&r.request().postDataJSON().actor===f.other&&r.request().postDataJSON().name==="read_my_city_commercial_catalogue_context";}catch{return false;}});
 await page.evaluate(f=>{qa.user=f.other;window.dispatchEvent(new Event("gramsetu:staging-session-changed"));},f);
 const denied=await foreignRead;expect(denied.status()).toBe(200);const deniedContext=await denied.json();expect(deniedContext.seller_sites).toEqual([]);expect(deniedContext.sources).toEqual([]);expect(deniedContext.families).toEqual([]);await expect(p.locator("form")).toBeHidden();
});
