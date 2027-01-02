const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const {expect}=require("@playwright/test");
const base=new URL(process.env.GRAMSETU_BROWSER_FRONTEND),gateway=new URL(process.env.GRAMSETU_BROWSER_POSTGREST);
for(const endpoint of [base,gateway]){
 assert.equal(endpoint.protocol,"http:");assert.equal(endpoint.hostname,"127.0.0.1");
 assert.ok(endpoint.port&&!endpoint.username&&!endpoint.password&&!endpoint.search&&!endpoint.hash);
}
assert.equal(base.pathname,"/gramsetu/marketplace/");assert.equal(gateway.pathname,"/");
const fixture=JSON.parse(process.env.GRAMSETU_CITY_EVIDENCE_FIXTURE);
const allowed=new Set(["list_city_p0_test_variant_evidence_queue","submit_city_p0_test_variant_evidence","review_city_p0_test_variant_evidence","publish_city_p0_test_variant","revoke_city_p0_test_variant_evidence"]);
const evidence={origin_ref:"QA-ORIGIN-TEST",specification_ref:"QA-BROWSER-REF2",compliance_ref:"QA-COMPLIANCE-TEST",media_ref:"QA-MEDIA-TEST",rights_ref:"QA-RIGHTS-TEST",handling_ref:"QA-HANDLING-TEST"};
let lost=false,saves=[];
async function run(){
 const exe=process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE;
 const browser=await chromium.launch(exe?{executablePath:exe,args:["--no-sandbox"]}:{});
 try{
  const context=await browser.newContext({serviceWorkers:"block",viewport:process.env.GRAMSETU_VARIANT_DESKTOP?{width:1365,height:900}:{width:390,height:844}});
  async function open(view,actor){
   const page=await context.newPage();
   await page.route("**/*",async route=>{
    const url=new URL(route.request().url());if(url.origin!==base.origin)return route.abort();
    const prefix=base.pathname+"__city_variant_evidence_fixture__/";
    if(!url.pathname.startsWith(prefix))return route.continue();
    const name=url.pathname.slice(prefix.length),who=typeof actor==="function"?actor():actor;
    if(name==="session")return route.fulfill({json:{user_id:who?.id || null}});
    if(view==="ops/media-review") {
      assert.ok(who);
      assert.equal(name,"list_city_p0_test_variant_evidence_queue");
      assert.deepEqual(route.request().postDataJSON(),{p_limit:20});
    }
    assert.ok(allowed.has(name),name);
    const args=route.request().postDataJSON();
    const r=await fetch(new URL("rpc/"+name,gateway),{method:"POST",headers:{"Content-Profile":"marketplace","Content-Type":"application/json",Authorization:"Bearer "+who.token},body:JSON.stringify(args),redirect:"error",signal:AbortSignal.timeout(10000)});
    const body=await r.text();
    if(name==="submit_city_p0_test_variant_evidence"&&r.ok){saves.push(args);if(!lost){lost=true;return route.abort("failed");}}
    return route.fulfill({status:r.status,contentType:"application/json",body});
   });
   const u=new URL(base);u.search="gs_city_variant_evidence=fixture";u.hash="/workspace/"+view;
   await page.goto(u.href);return page;
  }
  const panel=p=>p.locator("[data-gs-city-variant-evidence-fixture]");
  const row=p=>panel(p).locator("[data-evidence-rows] section").filter({hasText:fixture.listing});
  let sellerActor=fixture.seller;
  const seller=await open("seller/products",()=>sellerActor),sellerRow=row(seller);
  await expect(sellerRow).toContainText("प्रारूप");
  for(const [key,value] of Object.entries(evidence)){
   if(key==="specification_ref"){await expect(sellerRow.locator(`input[name="${key}"]`)).toHaveValue(value);continue;}
   await sellerRow.locator(`input[name="${key}"]`).fill(value);
  }
  await sellerRow.locator('input[name="price"]').fill("125.50");
  await sellerRow.getByRole("button",{name:"परीक्षण साक्ष्य जमा करें"}).click();
  assert.equal(saves.length,0);
  await sellerRow.getByRole("checkbox").check();
  await sellerRow.getByRole("button",{name:"परीक्षण साक्ष्य जमा करें"}).click();
  await expect(panel(seller).getByRole("status")).toContainText("सर्वर पुष्टि बाकी");
  await sellerRow.getByRole("button",{name:"परीक्षण साक्ष्य जमा करें"}).click();
  await expect(sellerRow).toContainText("साक्ष्य समीक्षा बाकी");
  assert.equal(saves.length,2);assert.deepEqual(saves[0],saves[1]);
  await expect(sellerRow.getByRole("button",{name:"परीक्षण साक्ष्य मंज़ूर करें"})).toHaveCount(0);
  const reviewer=await open("ops/verification",fixture.reviewer),reviewRow=row(reviewer);
  await expect(reviewRow).toContainText("₹125.50");
  let viewer=fixture.reviewer;
  const mediaPage=await open("ops/media-review",()=>viewer);
  const media=panel(mediaPage),cards=media.locator("[data-evidence-rows] section");
  const expectedRefs=[evidence.media_ref,evidence.rights_ref];
  for(const width of [390,1365]){
    viewer=fixture.reviewer;
    await mediaPage.setViewportSize({width,height:900});
    const [res]=await Promise.all([
      mediaPage.waitForResponse(r=>r.url().endsWith("/list_city_p0_test_variant_evidence_queue") && r.request().method()==="POST"),
      mediaPage.reload()
    ]);
    assert.equal(res.status(),200);
    assert.equal(new URL(mediaPage.url()).hash,"#/workspace/ops/media-review");
    assert.equal(await mediaPage.evaluate(()=>innerWidth),width);
    const rows=(await res.json()).filter(r=>r.listing_id===fixture.listing);
    assert.equal(rows.length,1);
    const [item]=rows;
    assert.deepEqual([item.can_review,item.status,item.evidence.media_ref,item.evidence.rights_ref],[true,"SUBMITTED",...expectedRefs]);
    const card=cards.filter({has:mediaPage.getByRole("heading",{name:item.variant_name,exact:true})});
    await expect(card.locator("dd")).toHaveText(expectedRefs);
    await expect(media.getByRole("button")).toHaveCount(1);
    await expect(media.locator("input,form,a,img")).toHaveCount(0);
    for(const [next,message] of [[fixture.other,"कोई लंबित चित्र समीक्षा नहीं मिली"],[null,"अधिकृत परीक्षण कतार नहीं खुली"]]){
      viewer=next;
      await mediaPage.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
      await expect(media.getByRole("status")).toContainText(message);
      await expect(cards).toHaveCount(0);
      for(const ref of expectedRefs) await expect(media).not.toContainText(ref);
    }
    console.log("OPS_MEDIA_REVIEW_READBACK "+width);
  }
  await mediaPage.close();
  await reviewRow.getByRole("checkbox").check();
  await reviewRow.getByRole("button",{name:"परीक्षण साक्ष्य मंज़ूर करें"}).click();
  await expect(reviewRow).toContainText("अलग संचालन मंज़ूरी बाकी");
  await expect(reviewRow.getByRole("button",{name:"परीक्षण लिस्टिंग मंज़ूर करें"})).toHaveCount(0);
  const ops=await open("ops/verification",fixture.ops),opsRow=row(ops);
  await expect(opsRow.getByRole("button",{name:"परीक्षण लिस्टिंग मंज़ूर करें"})).toBeVisible();
  await opsRow.getByRole("checkbox").check();
  await opsRow.getByRole("button",{name:"परीक्षण लिस्टिंग मंज़ूर करें"}).click();
  await expect(opsRow).toContainText("केवल परीक्षण लिस्टिंग स्वीकृत");
  await seller.reload();
  await expect(sellerRow).toContainText("केवल परीक्षण लिस्टिंग स्वीकृत");
  sellerActor=fixture.other;
  await seller.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(panel(seller).getByRole("status")).toContainText("कोई पात्र");
  await expect(sellerRow).toHaveCount(0);
  await reviewer.reload();
  await expect(reviewRow.getByRole("button",{name:"परीक्षण लिस्टिंग रोकें"})).toBeVisible();
  await reviewRow.getByRole("checkbox").check();
  await reviewRow.getByRole("button",{name:"परीक्षण लिस्टिंग रोकें"}).click();
  await expect(reviewRow).toContainText("निलंबित");
  console.log("PASS City evidence UI: explicit seller price and six QA refs, exact lost-response retry, independent verifier and Operations, account denial, evidence revocation.");
  await context.close();
 }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
