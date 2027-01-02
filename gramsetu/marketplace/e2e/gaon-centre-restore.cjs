const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { expect } = require("@playwright/test");
const { submitReceiptLookup } = require("./gaon-receipt-lookup.cjs");

const base = new URL(process.env.GRAMSETU_BROWSER_FRONTEND);
const gateway = new URL(process.env.GRAMSETU_BROWSER_POSTGREST);
for (const url of [base, gateway]) {
  assert.equal(url.protocol, "http:");
  assert.equal(url.hostname, "127.0.0.1");
  assert.ok(url.port && !url.username && !url.password && !url.search && !url.hash);
}
assert.equal(base.pathname, "/gramsetu/marketplace/");
assert.equal(gateway.pathname, "/");
const fixture = JSON.parse(process.env.GRAMSETU_GAON_BROWSER_FIXTURE);
const token = process.env.GRAMSETU_GAON_BROWSER_TOKEN;
const endpoints = new Set([
  "read_my_gaon_saathi_workspace_roles",
  "read_gaon_saathi_sandbox_lifecycle",
  "list_my_gaon_saathi_alternate_pickup_quotes",
  "read_my_gaon_test_pickup_waitlist",
  "set_my_gaon_test_pickup_waitlist",
  "read_my_gaon_saathi_checkout",
  "create_my_gaon_saathi_replacement_draft",
  "read_my_gaon_saathi_sandbox_order_options",
  "read_my_gaon_saathi_sandbox_order_quote",
  "replace_my_gaon_saathi_pickup_centre"
]);

async function main() {
  const executablePath = process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  try {
    const context = await browser.newContext({serviceWorkers:"block",viewport:{width:1365,height:900}});
    const page = await context.newPage();
    let move, lifecycleRequests=0;
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base.origin) return route.abort();
      const prefix = base.pathname + "__gaon_lifecycle_fixture__/";
      if (!url.pathname.startsWith(prefix)) return route.continue();
      const action = url.pathname.slice(prefix.length);
      const endpoint = action === "session" ? "read_my_gaon_saathi_workspace_roles" : action;
      assert.ok(endpoints.has(endpoint));
      if (fixture.phase === "original-counter-read") {
        assert.ok(["read_my_gaon_saathi_workspace_roles","read_gaon_saathi_sandbox_lifecycle"].includes(endpoint));
      }
      const args = route.request().postDataJSON();
      if (endpoint === "read_gaon_saathi_sandbox_lifecycle") lifecycleRequests++;
      if (args.p_order_id) assert.equal(args.p_order_id,
        endpoint === "read_gaon_saathi_sandbox_lifecycle" && move ? move.order : fixture.order);
      if (args.p_checkout_id) assert.equal(args.p_checkout_id,fixture.checkout);
      if (args.p_order_draft_id) assert.equal(args.p_order_draft_id,fixture.draft);
      const response = await fetch(new URL("rpc/" + endpoint,gateway),{
        method:"POST",headers:{"Content-Profile":"marketplace","Content-Type":"application/json",Authorization:"Bearer "+token},
        body:JSON.stringify(args),redirect:"error",signal:AbortSignal.timeout(10000)
      });
      const body = await response.text();
      if (action === "session" && response.ok) {
        return route.fulfill({json:{user_id:fixture.owner,roles:JSON.parse(body)}});
      }
      if (endpoint === "replace_my_gaon_saathi_pickup_centre" && response.ok) {
        assert.equal(move,undefined);
        move = {args,order:JSON.parse(body)};
      }
      return route.fulfill({status:response.status,contentType:"application/json",body});
    });
    const query = fixture.phase === "waitlist" ? "?gs_gaon_lifecycle=fixture&gs_gaon_waitlist=fixture" : "?gs_gaon_lifecycle=fixture";
    const panel = page.locator("[data-gs-gaon-lifecycle-fixture]");
    if (fixture.phase === "original-counter-read") {
      for (const width of [390,1365]) {
        await page.setViewportSize({width,height:900});
        await page.goto(new URL(query+"#/workspace/partner/deliveries",base).href);
        await page.reload();
        assert.equal(new URL(page.url()).hash,"#/workspace/partner/deliveries");
        assert.equal(await page.evaluate(()=>innerWidth),width);
        const input=panel.getByLabel("परीक्षण ऑर्डर कोड");
        await input.fill(fixture.order);
        const [response]=await Promise.all([
          page.waitForResponse(r=>r.url().endsWith("/read_gaon_saathi_sandbox_lifecycle") && r.request().method()==="POST"),
          panel.getByRole("button",{name:"स्थिति देखें"}).press("Enter")
        ]);
        assert.deepEqual(response.request().postDataJSON(),{p_order_id:fixture.order,p_workspace_role:"counter"});
        assert.equal(response.status(),200);
        const row=await response.json();
        assert.equal(row.order_id,fixture.order);
        assert.equal(row.order_status,"CANCELLED");
        assert.deepEqual(row.actions,[]);
        assert.ok(!Object.hasOwn(row,"replacement_order_id"));
        assert.equal(row.product_name,fixture.product);
        assert.equal(row.pickup_location,fixture.site);
        const value=label=>panel.locator("dt").filter({hasText:new RegExp("^"+label+"$")}).locator("+ dd");
        await expect(value("ऑर्डर")).toHaveText("बुकिंग रद्द");
        await expect(value("सामान")).toHaveText(fixture.product);
        await expect(value("केंद्र")).toHaveText(fixture.site);
        await expect(panel.locator("[data-gs-lifecycle-action]")).toBeHidden();
        await expect(panel.getByRole("button",{name:"नई बुकिंग देखें"})).toHaveCount(0);
        console.log("PARTNER_DELIVERIES_CANCELLED "+width);
      }
      return;
    }
    for (const workspace of ["seller/orders", "partner/deliveries"]) {
      await page.goto(new URL(`${query}#/workspace/${workspace}`,base).href);
      await expect(panel.getByRole("status")).toContainText("सही परीक्षण भूमिका");
      await expect(panel.getByLabel("परीक्षण ऑर्डर कोड")).toBeHidden();
    }
    await page.goto(new URL(`${query}#/workspace/customer/orders`,base).href);
    if (fixture.phase === "received") {
      const openReceipt = async () => {
        await submitReceiptLookup(page,panel,fixture.order,()=>lifecycleRequests);
        await expect(panel).toContainText("वापसी केंद्र पर दर्ज");
        const total = new Intl.NumberFormat("hi-IN",{style:"currency",currency:"INR"}).format(fixture.captured/100);
        await expect(panel.locator("dt",{hasText:"कुल रकम"}).locator("+ dd")).toHaveText(total);
      };
      await openReceipt();
      let catalogueReads = 0;
      page.on("request", request => {
        if (new URL(request.url()).pathname === base.pathname + "catalogue-v0.5.json") catalogueReads++;
      });
      await page.reload();
      await openReceipt();
      assert.equal(catalogueReads,1,"reload should fetch the shared catalogue once");
      return;
    }
    await panel.getByLabel("परीक्षण ऑर्डर कोड").fill(fixture.order);
    await panel.getByRole("button",{name:"स्थिति देखें"}).click();
    await panel.getByRole("button",{name:"दूसरे केंद्र के विकल्प देखें"}).click();
    if (fixture.phase === "waitlist") {
      await expect(panel).toContainText("Synthetic alternate village centre");
      const wait = page.getByRole("region",{name:"पसंदीदा समय की परीक्षण प्रतीक्षा सूची"});
      const read = wait.getByRole("button",{name:"प्रतीक्षा सूची की स्थिति देखें"});
      await read.click();
      await wait.getByLabel("किस समय का इंतज़ार करें").selectOption(fixture.preferred);
      await wait.getByRole("button",{name:"प्रतीक्षा सूची में रखें"}).press("Enter");
      await expect(wait.getByRole("status")).toContainText("पसंदीदा समय अभी नहीं खुला है");
      await page.reload();
      await panel.getByLabel("परीक्षण ऑर्डर कोड").fill(fixture.order);
      await panel.getByRole("button",{name:"स्थिति देखें"}).click();
      await page.clock.install();
      const response = page.waitForResponse(url => url.url().endsWith("read_my_gaon_test_pickup_waitlist"));
      await read.click();
      await expect(wait.getByLabel("किस समय का इंतज़ार करें")).toHaveValue(fixture.preferred);
      const waitState = await (await response).json();
      await page.route("**/read_my_gaon_test_pickup_waitlist",route=>route.fulfill({json:{...waitState,status:"AVAILABLE",
        options:[],preferred:{...waitState.preferred,available:true}}}),{times:1});
      await page.clock.fastForward(31000);
      await expect(wait.getByRole("status")).toContainText("पसंदीदा समय अब उपलब्ध है");
      await wait.getByRole("button",{name:"प्रतीक्षा सूची से हटाएँ"}).click();
      await expect(wait.getByRole("status")).toContainText("अभी कोई समय प्रतीक्षा सूची में नहीं है");
      assert.equal(move,undefined);
      console.log("PASS: Gaon Saathi shows an eligible alternate centre and keeps the requested time separate through waitlist reload and removal");
      return;
    }
    await panel.getByLabel("नए केंद्र का पुष्ट चेकआउट कोड").fill(fixture.checkout);
    await panel.getByRole("button",{name:"नए केंद्र की अंतिम समीक्षा खोलें"}).click();
    await panel.getByRole("button",{name:"परीक्षण ऑर्डर के विकल्प देखें"}).click();
    await panel.getByLabel("लेने का समय चुनें").selectOption(fixture.slot);
    await panel.getByRole("button",{name:"अंतिम रकम देखें"}).click();
    await expect(panel.getByRole("heading",{name:"परीक्षण ऑर्डर की अंतिम समीक्षा"})).toBeFocused();
    assert.equal(move,undefined);
    await panel.getByLabel("मैंने समय और पूरी रकम की जाँच की है।").check();
    await panel.getByRole("button",{name:"नए केंद्र पर बुकिंग की पुष्टि करें"}).press("Enter");
    await expect(panel.getByRole("status")).toContainText("परीक्षण बुकिंग नए केंद्र पर दर्ज हुई");
    assert.ok(move?.order && move.order !== fixture.order);
    await expect(panel.getByLabel("परीक्षण ऑर्डर कोड")).toHaveValue(move.order);
    console.log(JSON.stringify(move));
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
