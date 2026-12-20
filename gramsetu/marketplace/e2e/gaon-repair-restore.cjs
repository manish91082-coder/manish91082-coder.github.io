const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { expect } = require("@playwright/test");

const base = new URL(process.env.GRAMSETU_BROWSER_FRONTEND);
const gateway = new URL(process.env.GRAMSETU_BROWSER_POSTGREST);
for (const url of [base, gateway]) {
  assert.equal(url.protocol, "http:");
  assert.equal(url.hostname, "127.0.0.1");
  assert.ok(url.port && !url.username && !url.password && !url.search && !url.hash);
}
assert.equal(base.pathname, "/gramsetu/marketplace/");
assert.equal(gateway.pathname, "/");
const fixture = JSON.parse(process.env.GRAMSETU_REPAIR_BROWSER_FIXTURE);

async function open(context, actor, role, routeName) {
  const page = await context.newPage();
  const allowed = role === "operator"
    ? ["read_my_gaon_saathi_repair_quote","offer_gaon_saathi_repair_quote"]
    : ["read_my_gaon_saathi_draft","read_my_gaon_saathi_repair_quote","accept_my_gaon_saathi_repair_quote",
       "read_my_gaon_saathi_repair_booking","book_my_gaon_saathi_repair"];
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== base.origin) return route.abort();
    const prefix = base.pathname + "__assisted_intake_fixture__/";
    if (!url.pathname.startsWith(prefix)) return route.continue();
    const endpoint = url.pathname.slice(prefix.length);
    if (endpoint === "session") return route.fulfill({json:{user_id:actor.id,role}});
    assert.ok(allowed.includes(endpoint));
    const args = route.request().postDataJSON();
    assert.equal(args.p_request_id ?? args.p_draft_id,fixture.request);
    const response = await fetch(new URL("rpc/" + endpoint,gateway),{
      method:"POST",headers:{"Content-Profile":"marketplace","Content-Type":"application/json",Authorization:"Bearer "+actor.token},
      body:JSON.stringify(args),redirect:"error",signal:AbortSignal.timeout(10000)
    });
    return route.fulfill({status:response.status,contentType:"application/json",body:await response.text()});
  });
  await page.goto(new URL("?gs_assisted_intake=fixture#" + routeName,base).href);
  return page.locator("[data-gs-assisted-intake-fixture]");
}

async function main() {
  const executablePath = process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(executablePath ? {executablePath} : {});
  try {
    const context = await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844}});
    const partner = await open(context,fixture.operator,"operator","/workspace/partner/tasks");
    await partner.getByLabel("ग्राहक का मसौदा कोड").fill(fixture.request);
    await partner.getByRole("button",{name:"मरम्मत का भाव खोलें"}).press("Enter");
    const offer = partner.locator("[data-gs-repair-offer]");
    await offer.getByLabel("कुल रकम (₹)",{exact:true}).fill("325");
    await offer.getByLabel("कुल में शामिल निरीक्षण शुल्क (₹)",{exact:true}).fill("50");
    await offer.getByLabel("सेवा की तारीख").fill(fixture.service);
    await offer.getByLabel("भाव मान्य है इस तारीख तक").fill(fixture.valid);
    await offer.getByLabel("मरम्मत का काम").fill("Synthetic repaired brake and housing");
    await offer.getByLabel("बदले भाव की वजह").fill("Synthetic tested seal replacement");
    await offer.getByRole("button",{name:"लिखित भाव दर्ज करें"}).press("Enter");
    await expect(partner.getByRole("status")).toContainText("लिखित भाव दर्ज हुआ");

    const buyer = await open(context,fixture.buyer,"customer","/workspace/customer/support");
    await buyer.getByLabel("अपना मसौदा कोड").fill(fixture.request);
    await buyer.getByRole("button",{name:"अपना मसौदा खोलें"}).press("Enter");
    const repair = buyer.locator("[data-gs-repair]");
    await expect(repair.getByRole("heading")).toBeFocused();
    await expect(repair.getByText("₹325.00",{exact:true})).toBeVisible();
    await expect(repair.getByText("₹300.00",{exact:true})).toHaveCount(2);
    await expect(repair.getByText("Synthetic tested seal replacement")).toBeVisible();
    await expect(repair.getByLabel(/मैंने इस भाव/)).not.toBeChecked();
    await repair.getByLabel(/मैंने इस भाव/).check();
    await repair.getByRole("button",{name:"इस भाव को मंज़ूरी दें"}).press("Enter");
    await expect(buyer.getByRole("status")).toContainText("भाव की मंज़ूरी दर्ज हुई");
    await expect(repair.getByRole("button",{name:"इस भाव को मंज़ूरी दें"})).toBeHidden();
    await repair.getByRole("button",{name:"मरम्मत का समय देखें"}).press("Enter");
    const booking = repair.locator("[data-gs-repair-booking]");
    await expect(booking.getByRole("heading")).toBeFocused();
    await expect(booking.getByText("मंज़ूर कुल ₹325.00।")).toBeVisible();
    await booking.getByLabel("केंद्र और समय चुनें").selectOption({index:1});
    await expect(booking.getByLabel(/मैंने केंद्र/)).not.toBeChecked();
    await booking.getByLabel(/मैंने केंद्र/).check();
    await booking.getByLabel("केंद्र और समय चुनें").selectOption({index:2});
    await expect(booking.getByLabel(/मैंने केंद्र/)).not.toBeChecked();
    await booking.getByLabel(/मैंने केंद्र/).check();
    await booking.getByRole("button",{name:"मरम्मत का समय पक्का करें"}).press("Enter");
    await expect(buyer.getByRole("status")).toContainText("मरम्मत का समय पक्का हुआ");
    const reference = await booking.locator("[data-gs-repair-receipt]").innerText();
    assert.match(reference,/बुकिंग कोड [0-9a-f-]{36}/);
    await buyer.page().reload();
    await buyer.getByLabel("अपना मसौदा कोड").fill(fixture.request);
    await buyer.getByRole("button",{name:"अपना मसौदा खोलें"}).press("Enter");
    await repair.getByRole("button",{name:"मरम्मत का समय देखें"}).press("Enter");
    await expect(booking.locator("[data-gs-repair-receipt]")).toHaveText(reference);
    console.log("PASS: restored Chromium repair quote, revised consent, separate booking and reload through PostgREST");
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
