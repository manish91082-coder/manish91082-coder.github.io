const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { expect } = require("@playwright/test");

const base = new URL(process.env.GRAMSETU_BROWSER_FRONTEND);
const gateway = new URL(process.env.GRAMSETU_BROWSER_POSTGREST);
for (const url of [base,gateway]) {
  assert.equal(url.protocol,"http:");
  assert.equal(url.hostname,"127.0.0.1");
  assert.ok(url.port && !url.username && !url.password && !url.search && !url.hash);
}
assert.equal(base.pathname,"/gramsetu/marketplace/");
assert.equal(gateway.pathname,"/");
const fixture = JSON.parse(process.env.GRAMSETU_RENTAL_BROWSER_FIXTURE);
const indiaInput = epoch => new Date(epoch+330*60*1000).toISOString().slice(0,19);

async function open(context, actor, role, routeName) {
  const page = await context.newPage();
  const allowed = role === "operator" ? ["offer_gaon_saathi_rental"] :
    ["read_my_gaon_saathi_draft","book_my_gaon_saathi_rental"];
  allowed.push("read_my_gaon_saathi_rental","record_gaon_saathi_rental_inspection");
  await page.route("**/*",async route => {
    const url = new URL(route.request().url());
    if (url.origin !== base.origin) return route.abort();
    const prefix = base.pathname + "__assisted_intake_fixture__/";
    if (!url.pathname.startsWith(prefix)) return route.continue();
    const name = url.pathname.slice(prefix.length);
    if (name === "session") return route.fulfill({json:{user_id:actor.id,role}});
    assert.ok(allowed.includes(name));
    const args = route.request().postDataJSON();
    assert.equal(args.p_request_id ?? args.p_draft_id,fixture.request);
    const response = await fetch(new URL("rpc/" + name,gateway),{
      method:"POST",headers:{"Content-Profile":"marketplace","Content-Type":"application/json",Authorization:"Bearer "+actor.token},
      body:JSON.stringify(args),redirect:"error",signal:AbortSignal.timeout(10000)
    });
    return route.fulfill({status:response.status,contentType:"application/json",body:await response.text()});
  });
  await page.goto(new URL("?gs_assisted_intake=fixture#" + routeName,base).href);
  return page.locator("[data-gs-assisted-intake-fixture]");
}

async function run() {
  const executablePath = process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(executablePath ? {executablePath} : {});
  try {
    const context = await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844}});
    const operator = await open(context,fixture.operator,"operator","/workspace/partner/tasks");
    const buyer = await open(context,fixture.buyer,"customer","/workspace/customer/support");
    async function showOperator() {
      await operator.getByLabel("ग्राहक का मसौदा कोड").fill(fixture.request);
      await operator.getByRole("button",{name:"उपकरण का किराया खोलें"}).press("Enter");
    }
    async function showBuyer() {
      await buyer.getByLabel("अपना मसौदा कोड").fill(fixture.request);
      await buyer.getByRole("button",{name:"अपना मसौदा खोलें"}).press("Enter");
    }
    await showOperator();
    const rent = operator.locator("[data-gs-rental]");
    await rent.getByLabel("उपकरण चुनें").selectOption(fixture.unit);
    const starts = Date.now()+22_000;
    await rent.getByLabel("लेने का समय · भारत").fill(indiaInput(starts));
    await rent.getByLabel("लौटाने का समय · भारत").fill(indiaInput(starts+120_000));
    await rent.getByLabel("किराया (₹)",{exact:true}).fill("40");
    await rent.getByLabel("अलग जमा (₹)").fill("120");
    await rent.getByRole("button",{name:"किराये का भाव दर्ज करें"}).press("Enter");
    await expect(operator.getByRole("status")).toContainText("किराये का भाव दर्ज हुआ");
    await showBuyer();
    const review = buyer.locator("[data-gs-rental]");
    await expect(review.getByText(/GS-CART-1.*strap.*किराया ₹40.00.*जमा ₹120.00.*कुल ₹160.00/)).toBeVisible();
    const agreed = review.getByLabel("मैंने उपकरण, हिस्से, समय, किराया और जमा देख लिया है।");
    await expect(agreed).not.toBeChecked();
    await agreed.check();
    await review.getByRole("button",{name:"परीक्षण किराया बुक करें"}).press("Enter");
    await expect(buyer.getByRole("status")).toContainText("परीक्षण किराया बुक हुआ");
    const receipt = await review.locator("[data-rental-status]").innerText();
    const booking = receipt.match(/[0-9a-f-]{36}/)?.[0];
    assert.ok(booking);
    const delay = Math.max(0,starts-Date.now()+50);
    await new Promise(resolve => setTimeout(resolve,delay));
    await showOperator();

    async function check(panel, message) {
      const form = panel.locator("[data-rental-inspection]");
      await form.getByLabel("उपकरण और हिस्सों की स्थिति").selectOption("OK");
      await form.getByLabel("जाँच का विवरण").fill(message);
      await form.getByRole("button",{name:"मेरी जाँच दर्ज करें"}).press("Enter");
      await expect(panel.getByText(message,{exact:false})).toBeVisible();
    }
    await check(rent,"Synthetic operator checked cart and strap out");
    await showBuyer();
    await check(review,"Synthetic buyer checked cart and strap out");
    await expect(review.locator("[data-rental-status]")).toContainText("दोनों पक्षों ने सुपुर्दगी की पुष्टि की");
    await showOperator();
    await check(rent,"Synthetic operator checked cart and strap in");
    await showBuyer();
    await check(review,"Synthetic buyer checked cart and strap in");
    await expect(review.locator("[data-rental-status]")).toContainText("दोनों पक्षों ने वापसी की पुष्टि की");
    await buyer.page().reload();
    await showBuyer();
    await expect(review.locator("[data-rental-status]")).toContainText(booking);
    await expect(review.locator("[data-rental-checks] li")).toHaveCount(4);
    console.log("PASS: restored Chromium books one identified rental asset and records both parties' handover and return checks");
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
