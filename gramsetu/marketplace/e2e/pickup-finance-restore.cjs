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
assert.ok(finance && operations && order);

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
