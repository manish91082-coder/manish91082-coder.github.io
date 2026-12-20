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
const fixture = JSON.parse(process.env.GRAMSETU_FRANCHISE_HANDOFF_FIXTURE);

async function open(context,namespace,routeName,token,handlers) {
  const page = await context.newPage();
  await page.route("**/*",async route => {
    const url = new URL(route.request().url());
    if (url.origin !== base.origin) return route.abort();
    const prefix = base.pathname + "__" + namespace + "_fixture__/";
    if (!url.pathname.startsWith(prefix)) return route.continue();
    const endpoint = url.pathname.slice(prefix.length);
    const handler = handlers[endpoint];
    assert.ok(Object.hasOwn(handlers,endpoint));
    const args = route.request().postDataJSON();
    if (endpoint === "session") return route.fulfill({json:{user_id:fixture.buyerId,role:"buyer"}});
    handler(args);
    const response = await fetch(new URL("rpc/" + endpoint,gateway),{
      method:"POST",headers:{"Content-Profile":"marketplace","Content-Type":"application/json",Authorization:"Bearer "+token},
      body:JSON.stringify(args),redirect:"error",signal:AbortSignal.timeout(10000)
    });
    return route.fulfill({status:response.status,contentType:"application/json",body:await response.text()});
  });
  await page.goto(new URL("?gs_" + namespace + "=fixture#" + routeName,base).href);
  return page;
}

async function main() {
  const executablePath = process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(executablePath ? {executablePath} : {});
  try {
    const context = await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844}});
    const operator = await open(context,"listing_queue","/workspace/ops/verification",fixture.operatorToken,{
      list_my_listing_draft_sites: args => assert.equal(args.p_capability,"REVIEWER"),
      approve_franchise_reviewed_listing: args => assert.deepEqual(args,fixture.approval)
    });
    const link = operator.locator("[data-gs-franchise-listing-handoff]");
    await link.getByLabel("समीक्षित ड्राफ़्ट कोड").fill(fixture.approval.p_draft_id);
    await link.getByLabel("समीक्षित संस्करण").fill(String(fixture.approval.p_revision));
    await link.getByLabel("मौजूदा ऑफ़र कोड").fill(fixture.approval.p_listing_id);
    await link.getByLabel("जाँचे गए SKU का कोड").fill(fixture.approval.p_reviewed_sku_id);
    await link.getByLabel("पिकअप केंद्र की मंज़ूरी का कोड").fill(fixture.approval.p_pickup_approval_id);
    const approvedTerms = link.getByLabel("मैंने समीक्षा, SKU और केंद्र की मंज़ूरी मिलाई है।");
    await expect(approvedTerms).not.toBeChecked();
    await approvedTerms.check();
    await link.getByRole("button",{name:"परीक्षण लिस्टिंग जोड़ें"}).press("Enter");
    await expect(link.getByText(new RegExp(fixture.handoff))).toBeVisible();

    let selectedIndex = null;
    const buyer = await open(context,"franchise_pickup","/workspace/customer/cart",fixture.buyerToken,{
      session: () => {},
      list_my_reviewed_franchise_pickups: args => assert.deepEqual(args,{p_handoff_id:fixture.handoff,p_quantity:fixture.quantity}),
      read_my_reviewed_franchise_pickup: args => {
        assert.equal(args.p_handoff_id,fixture.handoff);
        assert.equal(args.p_quantity,fixture.quantity);
        selectedIndex = args.p_slot_id;
      },
      submit_my_reviewed_franchise_pickup: args => {
        assert.equal(args.p_handoff_id,fixture.handoff);
        assert.equal(args.p_reviewed_quote.pickup_slot_id,selectedIndex);
        assert.equal(args.p_reviewed_quote.listing_id,fixture.approval.p_listing_id);
        assert.equal(args.p_reviewed_quote.product_sku_id,fixture.approval.p_reviewed_sku_id);
        assert.equal(args.p_reviewed_quote.grand_total,fixture.grandTotal);
        assert.equal(args.p_confirmed,true);
      }
    });
    const panel = buyer.locator("[data-gs-franchise-pickup-fixture]");
    await panel.getByLabel("स्वीकृत लिस्टिंग का कोड").fill(fixture.handoff);
    await panel.getByRole("button",{name:"केंद्र और समय देखें"}).press("Enter");
    const options = panel.getByLabel("सामान, केंद्र और समय");
    await expect(options.getByRole("option").filter({hasText:fixture.item}).first()).toBeAttached();
    await options.selectOption({index:fixture.slotIndex + 1});
    await panel.getByRole("button",{name:"पूरी रकम देखें"}).press("Enter");
    await expect(panel.getByRole("heading",{name:"परीक्षण ऑर्डर की समीक्षा"})).toBeFocused();
    assert.equal(selectedIndex,fixture.slot);
    await expect(panel.getByText(fixture.pickupSite,{exact:true})).toBeVisible();
    const terms = panel.getByLabel("मैंने केंद्र, समय और पूरी रकम देख ली है।");
    await expect(terms).not.toBeChecked();
    await terms.check();
    await panel.getByRole("button",{name:"परीक्षण ऑर्डर दर्ज करें"}).press("Enter");
    await expect(panel.getByRole("status")).toContainText("परीक्षण ऑर्डर दर्ज हुआ");
    console.log("PASS: restored Chromium follows the independently reviewed maker SKU to its exact city pickup order");
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
