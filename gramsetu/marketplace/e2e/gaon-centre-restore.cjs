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
const fixture = JSON.parse(process.env.GRAMSETU_GAON_BROWSER_FIXTURE);
const token = process.env.GRAMSETU_GAON_BROWSER_TOKEN;
const endpoints = new Set([
  "read_gaon_saathi_sandbox_lifecycle",
  "list_my_gaon_saathi_alternate_pickup_quotes",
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
    let move;
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base.origin) return route.abort();
      const prefix = base.pathname + "__gaon_lifecycle_fixture__/";
      if (!url.pathname.startsWith(prefix)) return route.continue();
      const endpoint = url.pathname.slice(prefix.length);
      if (endpoint === "session") return route.fulfill({json:{user_id:fixture.owner,role:"buyer"}});
      assert.ok(endpoints.has(endpoint));
      const args = route.request().postDataJSON();
      if (args.p_order_id) assert.equal(args.p_order_id,
        endpoint === "read_gaon_saathi_sandbox_lifecycle" && move ? move.order : fixture.order);
      if (args.p_checkout_id) assert.equal(args.p_checkout_id,fixture.checkout);
      if (args.p_order_draft_id) assert.equal(args.p_order_draft_id,fixture.draft);
      const response = await fetch(new URL("rpc/" + endpoint,gateway),{
        method:"POST",headers:{"Content-Profile":"marketplace","Content-Type":"application/json",Authorization:"Bearer "+token},
        body:JSON.stringify(args),redirect:"error",signal:AbortSignal.timeout(10000)
      });
      const body = await response.text();
      if (endpoint === "replace_my_gaon_saathi_pickup_centre" && response.ok) {
        assert.equal(move,undefined);
        move = {args,order:JSON.parse(body)};
      }
      return route.fulfill({status:response.status,contentType:"application/json",body});
    });
    await page.goto(new URL("?gs_gaon_lifecycle=fixture#/workspace/customer/orders",base).href);
    const panel = page.locator("[data-gs-gaon-lifecycle-fixture]");
    await panel.getByLabel("परीक्षण ऑर्डर कोड").fill(fixture.order);
    await panel.getByRole("button",{name:"स्थिति देखें"}).click();
    await panel.getByRole("button",{name:"दूसरे केंद्र के विकल्प देखें"}).click();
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
