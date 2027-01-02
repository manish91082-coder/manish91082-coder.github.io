const assert = require("node:assert/strict");
const AxeBuilder = require("@axe-core/playwright").default;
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

const read = "list_sandbox_pickup_finance_review";
const history = "list_sandbox_pickup_finance_review_events";
const prefix = base.pathname + "__pickup_finance_fixture__/";
const finance = process.env.GRAMSETU_BROWSER_FINANCE_TOKEN;
const operations = process.env.GRAMSETU_BROWSER_OPERATIONS_TOKEN;
const order = process.env.GRAMSETU_BROWSER_REVIEWED_ORDER;
const matched = JSON.parse(process.env.GRAMSETU_BROWSER_MATCHED_ORDERS);
const money = new Intl.NumberFormat("hi-IN", {style:"currency",currency:"INR"});
const amount = minor => money.format(minor/100);
assert.ok(finance && operations && order);

async function verifyBuyerOrders(context) {
  const city = matched.CITY_FRANCHISE;
  const village = matched.GAON_SAATHI;
  const page = await context.newPage();
  let active = "city";
  try {
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base.origin) return route.abort();
      const endpoint = url.pathname.slice(base.pathname.length);
      const [namespace,rpc] = endpoint.split("/");
      const cityScope = namespace === "__franchise_pickup_fixture__";
      if (!cityScope && namespace !== "__gaon_lifecycle_fixture__") return route.continue();
      assert.equal(cityScope ? "city" : "village",active);
      const scope = cityScope ? city : village;
      if (rpc === "session") return route.fulfill({json:{user_id:scope.buyer,role:"buyer"}});
      const allowed = cityScope
        ? ["list_my_franchise_sandbox_pickup_orders","read_my_franchise_sandbox_return"]
        : ["read_gaon_saathi_sandbox_lifecycle"];
      assert.ok(allowed.includes(rpc), "Buyer acceptance only reads restored fixture orders");
      const args = route.request().postDataJSON();
      if (rpc !== "list_my_franchise_sandbox_pickup_orders") assert.equal(args.p_order_id,scope.id);
      if (!cityScope) assert.equal(args.p_workspace_role,"buyer");
      const response = await fetch(new URL("rpc/" + rpc,gateway), {
        method:"POST",
        headers:{"Content-Profile":"marketplace","Content-Type":"application/json",Authorization:"Bearer " + scope.token},
        body:JSON.stringify(args),redirect:"error",signal:AbortSignal.timeout(10000)
      });
      return route.fulfill({status:response.status,contentType:"application/json",body:await response.text()});
    });

    await page.goto(new URL("?gs_franchise_pickup=fixture#/workspace/customer/orders",base).href);
    const cityPanel = page.locator("[data-gs-franchise-orders-fixture]");
    const cityOrder = cityPanel.locator("[data-order-list] > section").filter({
      has: page.getByText(city.id,{exact:true})
    });
    await expect(cityOrder).toContainText("वापसी का अनुरोध दर्ज");
    await expect(cityOrder.locator("dt",{hasText:"कुल रकम"}).locator("+ dd")).toHaveText(amount(city.captured));
    await cityOrder.getByRole("button",{name:"वापसी देखें"}).press("Enter");
    await expect(cityOrder).toContainText("केंद्र पर वापसी दर्ज");

    active = "village";
    await page.goto(new URL("?gs_gaon_lifecycle=fixture#/workspace/customer/orders",base).href);
    await page.waitForLoadState("networkidle");
    const villagePanel = page.locator("[data-gs-gaon-lifecycle-fixture]");
    const lookup = villagePanel.getByLabel("परीक्षण ऑर्डर कोड");
    await lookup.fill(village.id);
    await expect(lookup).toHaveValue(village.id);
    await villagePanel.getByRole("button",{name:"स्थिति देखें"}).click();
    await expect(villagePanel).toContainText("वापसी केंद्र पर दर्ज");
    await expect(villagePanel.locator("dt",{hasText:"कुल रकम"}).locator("+ dd")).toHaveText(amount(village.captured));
  } finally {
    await page.close();
  }
}

async function verifyAudit(context,width) {
  const page = await context.newPage();
  let token = finance;
  try {
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base.origin) return route.abort();
      if (!url.pathname.startsWith(prefix)) return route.continue();
      assert.equal(url.pathname, prefix + history);
      assert.equal(route.request().method(),"POST");
      const args = route.request().postDataJSON();
      assert.deepEqual(args,{p_order_id:order,p_limit:10});
      const result = await fetch(new URL("rpc/" + history,gateway), {
        method:"POST",redirect:"error",signal:AbortSignal.timeout(10000),
        headers:{"Content-Profile":"marketplace","Content-Type":"application/json",
          ...(token ? {Authorization:"Bearer " + token} : {})},body:JSON.stringify(args)
      });
      return route.fulfill({status:result.status,contentType:"application/json",body:await result.text()});
    });
    await page.goto(new URL("?gs_pickup_finance=fixture#/workspace/ops/audit",base).href);
    const panel=page.locator('[data-gs-pickup-finance="audit"]');
    async function lookup(){
      await panel.getByLabel("परीक्षण ऑर्डर कोड").fill(order);
      const [result]=await Promise.all([
        page.waitForResponse(r=>new URL(r.url()).pathname===prefix+history && r.request().method()==="POST"),
        panel.getByRole("button",{name:"दर्ज घटनाएँ देखें"}).press("Enter")
      ]);
      return result;
    }
    await expect(panel.getByRole("heading",{name:"पिकअप मिलान की समीक्षा का इतिहास"})).toBeVisible();
    await page.reload();
    assert.equal(new URL(page.url()).hash,"#/workspace/ops/audit");
    assert.equal(await page.evaluate(()=>innerWidth),width);
    const response=await lookup();
    assert.equal(response.status(),200);
    const events=await response.json();
    assert.deepEqual(events.map(r=>r.action),["VERIFY_MATCH","ACKNOWLEDGE_MISMATCH"]);
    assert.equal(events[0].acknowledgement_id,events[1].event_id);
    const format=new Intl.DateTimeFormat("hi-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"});
    await expect(panel.getByRole("listitem")).toHaveText(events.map((r,i)=>
      ["सुधरा मिलान जाँचा गया","अंतर देखा गया"][i]+" · "+format.format(new Date(r.recorded_at))));
    await expect(panel.getByRole("button")).toHaveCount(1);
    for(const [next,code] of [[operations,403],[null,401]]){
      token=next;
      await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
      await expect(panel.getByLabel("परीक्षण ऑर्डर कोड")).toHaveValue("");
      await expect(panel.getByRole("listitem")).toHaveCount(0);
      assert.equal((await lookup()).status(),code);
      await expect(panel.getByRole("status")).toHaveText("इस इतिहास के लिए फ़ाइनेंस खाते से साइन इन करें।");
      await expect(panel.getByRole("listitem")).toHaveCount(0);
    }
    console.log("OPS_AUDIT_REVIEW_HISTORY "+width);
  } finally { await page.close(); }
}

async function verify(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: 800 }, serviceWorkers: "block" });
  try {
    const page = await context.newPage();
    let token = null;
    const results = [];
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base.origin) return route.abort();
      if (!url.pathname.startsWith(prefix)) return route.continue();
      const rpc = url.pathname.slice(prefix.length);
      assert.ok([read, history].includes(rpc));
      assert.equal(route.request().method(), "POST");
      const args = route.request().postDataJSON();
      if (rpc === history) assert.deepEqual(args, { p_order_id: order, p_limit: 10 });
      const result = [rpc, null, args.p_direction ?? null];
      results.push(result);
      const response = await fetch(new URL("rpc/" + rpc, gateway), {
        method: "POST",
        headers: {
          "Content-Profile": "marketplace", "Content-Type": "application/json",
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
        body: JSON.stringify(args),
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      });
      result[1] = response.status;
      return route.fulfill({ status: response.status, contentType: "application/json", body: await response.text() });
    });

    await page.goto(new URL("?gs_pickup_finance=fixture#/workspace/ops/finance", base).href);
    const panel = page.locator("[data-gs-pickup-finance]");
    const entries = panel.locator("[data-pickup-finance-entries]");
    const status = panel.locator(":scope > [role=status]");
    const rows = entries.locator("section");
    const city = page.getByRole("heading", { name: "शहर फ़्रेंचाइज़ी", exact: true });
    const village = page.getByRole("heading", { name: "गाँव साथी", exact: true });
    await expect(status).toContainText("फ़ाइनेंस की अनुमति चाहिए");
    await expect(rows).toHaveCount(0);

    token = finance;
    await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(rows).toHaveCount(3);
    await expect(city.first()).toBeVisible();
    await expect(village).toBeVisible();
    await expect(entries.getByText("हिसाब मिला", { exact: true })).toHaveCount(2);
    for (const [direction,scope] of Object.entries(matched)) {
      const matchingOrder = rows.filter({has:page.getByText(scope.id,{exact:true})});
      await expect(matchingOrder).toContainText("हिसाब मिला");
      const title = direction === "CITY_FRANCHISE" ? "शहर फ़्रेंचाइज़ी" : "गाँव साथी";
      await expect(matchingOrder.getByRole("heading",{name:title,exact:true})).toBeVisible();
      for (const [label,minor] of [
        ["दर्ज भुगतान",scope.captured],["लौटाई रकम",scope.refunded],
        ["खाते में शेष रकम",scope.net],["स्टेटमेंट की रकम",scope.statement]
      ]) {
        await expect(matchingOrder.locator("dt",{hasText:label}).locator("+ dd")).toHaveText(amount(minor));
      }
    }
    const reviewed = rows.filter({ has: page.getByText(order, { exact: true }) });
    const label = name => reviewed.locator("dt", { hasText: name }).locator("+ dd");
    await expect(label("खाते में शेष रकम")).not.toHaveText("दर्ज नहीं");
    assert.equal(await label("खाते में शेष रकम").textContent(), await label("स्टेटमेंट की रकम").textContent());

    const review = reviewed.getByRole("button", { name: "मिलान समीक्षा देखें" });
    await review.focus();
    await expect(review).toBeFocused();
    await review.press("Enter");
    await expect(reviewed.getByRole("listitem")).toHaveCount(2);
    await expect(reviewed.getByRole("listitem").nth(0)).toContainText("सुधरा मिलान जाँचा गया");
    await expect(reviewed.getByRole("listitem").nth(1)).toContainText("अंतर देखा गया");
    const audit = await new AxeBuilder({ page }).include("[data-gs-pickup-finance]")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    assert.deepEqual(audit.violations.map(item => item.id), [], "Finance review accessibility");

    await panel.getByLabel("ऑर्डर की दिशा").selectOption("GAON_SAATHI");
    await expect(rows).toHaveCount(1);
    await expect(city).toHaveCount(0);
    await expect(village).toBeVisible();
    const direction = results.at(-1)[2];
    assert.equal(direction, "GAON_SAATHI");

    token = operations;
    await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(status).toContainText("फ़ाइनेंस की अनुमति चाहिए");
    await expect(rows).toHaveCount(0);
    await expect(entries.getByText(order, { exact: true })).toHaveCount(0);
    // The shell can remount the panel during initial catalogue loading.
    const firstNonAnonymousDenial = results.findIndex(([rpc, code, scope]) =>
      rpc !== read || code !== 401 || scope !== null
    );
    assert.ok(firstNonAnonymousDenial > 0, "anonymous access must be denied before the Finance session");
    assert.deepEqual(results.slice(firstNonAnonymousDenial), [
      [read, 200, null], [history, 200, null], [read, 200, "GAON_SAATHI"], [read, 403, null],
    ]);
    console.log("PASS: " + width + "px restored Finance panel renders both directions and verified review history, filters scope, and clears on Operations denial");
    await verifyBuyerOrders(context);
    await verifyAudit(context,width);
    console.log("PASS: " + width + "px real buyer workspaces recover the same city and village returns matched in Finance");
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE });
  try {
    for (const width of [1365, 390]) await verify(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
