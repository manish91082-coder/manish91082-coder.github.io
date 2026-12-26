const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { expect } = require("@playwright/test");

const base = new URL(process.env.GRAMSETU_BROWSER_FRONTEND);
const gateway = new URL(process.env.GRAMSETU_BROWSER_POSTGREST);
for (const endpoint of [base,gateway]) {
  assert.equal(endpoint.protocol,"http:");
  assert.equal(endpoint.hostname,"127.0.0.1");
  assert.ok(endpoint.port && !endpoint.username && !endpoint.password && !endpoint.search && !endpoint.hash);
}
assert.equal(base.pathname,"/gramsetu/marketplace/");
assert.equal(gateway.pathname,"/");
const fixture = JSON.parse(process.env.GRAMSETU_CITY_DRAFT_SITE_FIXTURE);
const roster = ["list_my_listing_draft_sites","list_listing_draft_queue"];
const queue = ["list_franchise_p0_intake_queue"];
const listing = "[data-gs-listing-queue-fixture]";
const admissions = "[data-p0-intake-queue]";
let savedRequests=[];

async function open(context,view,actor,namespace,allowed,{
  loseFirstSave = false
} = {}) {
  const page = await context.newPage();
  await page.route("**/*",async route=>{
    const url=new URL(route.request().url());
    if (url.origin!==base.origin) return route.abort();
    const prefix=base.pathname+namespace+"/";
    if (!url.pathname.startsWith(prefix)) return route.continue();
    const name=url.pathname.slice(prefix.length);
    const current=typeof actor==="function" ? actor() : actor;
    if (name==="session") return route.fulfill({json:{user_id:current.id,role:"synthetic"}});
    assert.ok(allowed.includes(name),name);
    const payload=route.request().postDataJSON();
    const response=await fetch(new URL("rpc/"+name,gateway),{
      method:"POST",headers:{"Content-Profile":"marketplace","Content-Type":"application/json",Authorization:"Bearer "+current.token},
      body:JSON.stringify(payload),redirect:"error",signal:AbortSignal.timeout(10000)
    });
    const body=await response.text();
    if (name==="save_listing_draft_revision" && payload.p_expected_revision===0) {
      savedRequests.push(payload);
      if (loseFirstSave && savedRequests.length===1 && response.ok) return route.fulfill({status:503,json:{code:"SIMULATED_LOST_RESPONSE"}});
    }
    return route.fulfill({status:response.status,contentType:"application/json",body});
  });
  const url=new URL(base);
  url.search=namespace==="__listing_queue_fixture__" ? "gs_listing_queue=fixture" : "gs_p0_city=fixture";
  url.hash="/workspace/"+view;
  await page.goto(url.href);
  return page;
}

async function run(context) {
  const reviewer = await open(context,"ops/verification",fixture.reviewer,"__franchise_pickup_fixture__",queue);
  const row = page=>page.locator(admissions+" li").filter({hasText:fixture.intake});
  await expect(row(reviewer)).toContainText("प्रारूप केंद्र की अलग मंज़ूरी बाकी");
  await expect(row(reviewer).getByRole("button",{name:"परीक्षण प्रारूप केंद्र मंज़ूर करें"})).toHaveCount(0);
  const operations=await open(context,"ops/verification",fixture.ops,"__franchise_pickup_fixture__",
    [...queue,"approve_city_p0_test_seller_draft_site"]);
  const approve=row(operations).getByRole("button",{name:"परीक्षण प्रारूप केंद्र मंज़ूर करें"});
  await expect(approve).toBeVisible();
  await approve.click();
  await expect(approve).toBeVisible();
  await row(operations).getByLabel("मैंने परीक्षण केंद्र और अलग Reviewer की भूमिका जाँची है। केवल लिस्टिंग का प्रारूप बनाने की अनुमति दें।").check();
  await approve.press("Enter");
  await expect(row(operations)).toContainText("परीक्षण लिस्टिंग प्रारूप केंद्र स्वीकृत");
  await operations.reload();
  await expect(row(operations)).toContainText("परीक्षण लिस्टिंग प्रारूप केंद्र स्वीकृत");
  await expect(approve).toHaveCount(0);
  let sellerActor=fixture.seller;
  const seller=await open(context,"seller/products",()=>sellerActor,"__listing_queue_fixture__",
    [...roster,"search_city_p0_listing_families","save_listing_draft_revision","read_listing_correction_revision"],{loseFirstSave:true});
  const sellerPanel=seller.locator(listing+'[data-gs-listing-queue-fixture="AUTHOR"]');
  const create=sellerPanel.locator("[data-gs-new-listing-draft]");
  await expect(create).toBeVisible();
  const location=await sellerPanel.getByLabel("सौंपा गया केंद्र").inputValue();
  await create.getByLabel("उत्पाद का नाम या जिला").fill(fixture.search);
  await create.getByRole("button",{name:"उत्पाद संदर्भ खोजें"}).click();
  await expect(create.getByLabel("उत्पाद संदर्भ चुनें").locator("option")).toHaveCount(2);
  await create.getByLabel("उत्पाद संदर्भ चुनें").selectOption(fixture.family);
  await create.getByLabel("उत्पाद और प्रकार का विवरण (जैसे पैक, साइज़)").fill("दो काल्पनिक प्रकार; आकार की पुष्टि बाकी");
  await create.getByRole("button",{name:"नया ड्राफ़्ट समीक्षा को भेजें"}).click();
  await expect(create.locator("[data-gs-new-listing-status]")).toContainText("सबूत का संदर्भ");
  assert.equal(savedRequests.length,0);
  await create.getByLabel("सबूत का संदर्भ कोड").fill("QA-BROWSER-REF1");
  await create.getByRole("button",{name:"नया ड्राफ़्ट समीक्षा को भेजें"}).click();
  await expect(create.locator("[data-gs-new-listing-status]")).toContainText("सहेजने की पुष्टि नहीं हुई");
  await create.getByRole("button",{name:"नया ड्राफ़्ट समीक्षा को भेजें"}).click();
  await expect(sellerPanel.getByRole("status")).toContainText("नया प्रारूप समीक्षा के लिए भेजा गया");
  assert.equal(savedRequests.length,2);
  assert.deepEqual(savedRequests[0],savedRequests[1]);
  const draft=savedRequests[0].p_draft;
  await expect(sellerPanel.getByRole("listitem").filter({hasText:draft})).toContainText("संस्करण 1 · समीक्षा बाकी");
  const reviewPage=await open(context,"ops/verification",fixture.reviewer,"__listing_queue_fixture__",
    [...roster,"read_listing_review_revision","review_listing_draft_revision"]);
  const reviewerPanel=reviewPage.locator(listing+'[data-gs-listing-queue-fixture="REVIEWER"]');
  await expect(reviewerPanel.getByLabel("सौंपा गया केंद्र")).toHaveValue(location);
  await reviewerPanel.getByRole("button",{name:"कतार देखें"}).click();
  await reviewerPanel.getByRole("listitem").filter({hasText:draft}).getByRole("button",{name:"संस्करण खोलें"}).click();
  const reviewForm=reviewerPanel.locator("[data-gs-listing-review]");
  await expect(reviewForm).toContainText("QA-BROWSER-REF1");
  await reviewForm.getByLabel("समीक्षा निर्णय").selectOption("NEEDS_INFORMATION");
  await reviewForm.getByLabel("समीक्षा टिप्पणी").fill("दो आकार लिखें");
  await reviewForm.getByRole("button",{name:"परीक्षण समीक्षा सहेजें"}).click();
  await expect(reviewerPanel.getByRole("status")).toContainText("परीक्षण समीक्षा दर्ज हुई");
  await seller.reload();
  await sellerPanel.getByRole("button",{name:"कतार देखें"}).click();
  await sellerPanel.getByRole("listitem").filter({hasText:draft}).getByRole("button",{name:"संस्करण खोलें"}).click();
  const correction=sellerPanel.locator("[data-gs-listing-correction]");
  await expect(correction).toContainText("दो आकार लिखें");
  await correction.getByLabel("उत्पाद का विवरण").fill("प्रकार A 20 cm; प्रकार B 40 cm");
  await correction.getByLabel("सबूत का संदर्भ कोड").fill("QA-BROWSER-REF2");
  await correction.getByRole("button",{name:"समीक्षा के लिए भेजें"}).click();
  await expect(sellerPanel.getByRole("status")).toContainText("नया संस्करण समीक्षा के लिए भेजा गया");
  await reviewerPanel.getByRole("button",{name:"कतार देखें"}).click();
  await reviewerPanel.getByRole("listitem").filter({hasText:draft}).getByRole("button",{name:"संस्करण खोलें"}).click();
  await expect(reviewForm).toContainText("प्रकार A 20 cm; प्रकार B 40 cm");
  await reviewForm.getByLabel("समीक्षा निर्णय").selectOption("REVIEWED");
  await reviewForm.getByRole("button",{name:"परीक्षण समीक्षा सहेजें"}).click();
  await expect(reviewerPanel.getByRole("listitem").filter({hasText:draft})).toHaveCount(0);
  sellerActor=fixture.other;
  await seller.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(sellerPanel.getByRole("status")).toContainText("कोई केंद्र नहीं");
  await expect(sellerPanel.getByRole("listitem")).toHaveCount(0);
  await expect(create).toBeHidden();
  sellerActor=fixture.seller;
  await seller.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await sellerPanel.getByRole("button",{name:"कतार देखें"}).click();
  await expect(sellerPanel.getByRole("listitem").filter({hasText:draft})).toContainText("संस्करण 2 · समीक्षा दर्ज");
  console.log("PASS: actual Ops site decision/role roster, canonical reference search, initial draft lost-response replay, independent correction/review, shared-browser isolation");
}

async function main(){
  const executablePath=process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE;
  const browser=await chromium.launch(executablePath ? {executablePath} : {});
  try {
    await run(await browser.newContext({serviceWorkers:"block",viewport:process.env.GRAMSETU_TEST_DESKTOP==="1"
      ? {width:1365,height:900} : {width:390,height:844}}));
  } finally {await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
