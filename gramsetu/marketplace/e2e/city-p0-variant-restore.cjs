const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const {expect}=require("@playwright/test");
const base=new URL(process.env.GRAMSETU_BROWSER_FRONTEND),gateway=new URL(process.env.GRAMSETU_BROWSER_POSTGREST);
for(const endpoint of [base,gateway]){
  assert.equal(endpoint.protocol,"http:");assert.equal(endpoint.hostname,"127.0.0.1");
  assert.ok(endpoint.port&&!endpoint.username&&!endpoint.password&&!endpoint.search&&!endpoint.hash);
}
assert.equal(base.pathname,"/gramsetu/marketplace/");
assert.equal(gateway.pathname,"/");
const fixture=JSON.parse(process.env.GRAMSETU_CITY_VARIANT_FIXTURE);
const methods=new Set(["list_city_p0_test_reviewed_variant_queue","materialize_city_p0_test_variant_draft"]);
let actor=fixture.ops,lost=false,saves=[];
async function run(){
  const executable=process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE;
  const browser=await chromium.launch(executable?{executablePath:executable,args:["--no-sandbox"]}:{});
  try{
    const context=await browser.newContext({serviceWorkers:"block",viewport:process.env.GRAMSETU_VARIANT_DESKTOP?{width:1365,height:900}:{width:390,height:844}});
    const page=await context.newPage();
    await page.route("**/*",async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==base.origin)return route.abort();
      const prefix=base.pathname+"__city_variant_fixture__/";
      if(!url.pathname.startsWith(prefix))return route.continue();
      const name=url.pathname.slice(prefix.length);
      if(name==="session")return route.fulfill({json:{user_id:actor.id}});
      assert.ok(methods.has(name),name);
      const args=route.request().postDataJSON();
      const response=await fetch(new URL("rpc/"+name,gateway),{method:"POST",headers:{"Content-Profile":"marketplace","Content-Type":"application/json",Authorization:"Bearer "+actor.token},body:JSON.stringify(args),redirect:"error",signal:AbortSignal.timeout(10000)});
      const body=await response.text();
      if(name==="materialize_city_p0_test_variant_draft"&&response.ok){
        saves.push(args);
        if(!lost){lost=true;return route.abort("failed");}
      }
      return route.fulfill({status:response.status,contentType:"application/json",body});
    });
    const url=new URL(base);url.search="gs_city_variant=fixture";url.hash="/workspace/ops/verification";
    await page.goto(url.href);
    const panel=page.locator("[data-gs-city-variant-fixture]"),form=panel.locator("form");
    await expect(panel.getByRole("status")).toContainText("परीक्षण कतार खुली");
    await form.getByLabel("समीक्षित प्रारूप").selectOption(fixture.draft);
    await expect(panel.locator("[data-variant-spec]")).toContainText("प्रकार A 20 cm; प्रकार B 40 cm");
    await form.getByLabel("समीक्षित विवरण में लिखा प्रकार").fill("अज्ञात प्रकार");
    await form.getByRole("checkbox").check();
    await form.getByRole("button",{name:"परीक्षण SKU प्रारूप बनाएं"}).click();
    await expect(panel.getByRole("status")).toContainText("सही प्रकार");
    assert.equal(saves.length,0);
    await form.getByLabel("समीक्षित विवरण में लिखा प्रकार").fill("प्रकार A");
    await form.getByRole("checkbox").uncheck();
    await form.getByRole("button",{name:"परीक्षण SKU प्रारूप बनाएं"}).click();
    assert.equal(saves.length,0);
    await form.getByRole("checkbox").check();
    await form.getByRole("button",{name:"परीक्षण SKU प्रारूप बनाएं"}).click();
    await expect(panel.getByRole("status")).toContainText("सर्वर पुष्टि बाकी");
    await form.getByRole("button",{name:"परीक्षण SKU प्रारूप बनाएं"}).click();
    await expect(panel.getByRole("status")).toContainText("प्रारूप सहेजा गया");
    assert.equal(saves.length,2);assert.deepEqual(saves[0],saves[1]);
    await expect(panel.locator("[data-variant-existing] li")).toHaveCount(1);
    await form.getByLabel("समीक्षित विवरण में लिखा प्रकार").fill("प्रकार B");
    await form.getByLabel("पैक मात्रा").fill("2");
    await form.getByLabel("इकाई",{exact:true}).selectOption("set");
    await form.getByRole("checkbox").check();
    await form.getByRole("button",{name:"परीक्षण SKU प्रारूप बनाएं"}).click();
    await expect(panel.getByRole("status")).toContainText("प्रारूप सहेजा गया");
    await expect(panel.locator("[data-variant-existing] li")).toHaveCount(2);
    await page.reload();
    await expect(panel.getByRole("status")).toContainText("परीक्षण कतार खुली");
    await form.getByLabel("समीक्षित प्रारूप").selectOption(fixture.draft);
    await expect(panel.locator("[data-variant-existing] li")).toHaveCount(2);
    actor=fixture.reviewer;
    await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(panel.getByRole("status")).toContainText("कोई पात्र");
    await expect(panel.locator("[data-variant-existing] li")).toHaveCount(0);
    actor=fixture.other;
    await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(panel.getByRole("status")).toContainText("कतार नहीं खुली");
    await expect(form).toBeHidden();
    await context.close();
    console.log("PASS City variant UI: reviewed draft selection, explicit confirmation and lost-response exact replay, two canonical draft variants, account switch denial.");
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
