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
const fixturePath = base.pathname + "__pickup_operations_fixture__/read_sandbox_pickup_operations_health";
const operations = process.env.GRAMSETU_BROWSER_OPERATIONS_TOKEN;
const finance = process.env.GRAMSETU_BROWSER_FINANCE_TOKEN;
assert.ok(operations && finance);

async function verify(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: 800 }, serviceWorkers: "block" });
  try {
    const page = await context.newPage();
    let token = null;
    const statuses = [];
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base.origin) return route.abort();
      if (url.pathname !== fixturePath) return route.continue();

      assert.equal(route.request().method(), "POST");
      assert.deepEqual(route.request().postDataJSON(), {});
      const response = await fetch(new URL("rpc/read_sandbox_pickup_operations_health", gateway), {
        method: "POST",
        headers: {
          "Content-Profile": "marketplace", "Content-Type": "application/json",
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
        body: "{}",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      });
      statuses.push(response.status);
      return route.fulfill({
        status: response.status, contentType: "application/json", body: await response.text(),
      });
    });

    await page.goto(new URL("?gs_pickup_operations=fixture#/workspace/ops/overview", base).href);
    const panel = page.locator("[data-gs-pickup-operations]");
    const card = name => panel.locator("section").filter({ has: page.getByRole("heading", { name, exact: true }) });
    const value = (section, label) => section.locator("dt", { hasText: label }).locator("+ dd");
    const city = card("शहर फ़्रेंचाइज़ी");
    const village = card("गाँव साथी");
    await expect(panel.getByRole("status")).toContainText("संचालन की अनुमति चाहिए");
    await expect(city).toHaveCount(0);
    await expect(village).toHaveCount(0);
    token = operations;
    await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));

    await expect(value(city, "आरक्षण का समय बीता")).toHaveText("1");
    await expect(value(city, "समय बीता, भुगतान समीक्षा बाकी")).toHaveText("1");
    await expect(value(city, "समय बीता, बिना भुगतान")).toHaveText("0");
    await expect(value(village, "समय बीता, भुगतान समीक्षा बाकी")).toHaveText("0");

    const audit = await new AxeBuilder({page}).include("[data-gs-pickup-operations]")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    assert.deepEqual(audit.violations.map(item => item.id), [], "Operations summary accessibility");
    const refresh = panel.getByRole("button", { name: "स्थिति फिर देखें" });
    await refresh.focus();
    await expect(refresh).toBeFocused();
    await refresh.press("Enter");
    await expect(value(city, "समय बीता, भुगतान समीक्षा बाकी")).toHaveText("1");

    token = finance;
    await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(panel.getByRole("status")).toContainText("संचालन की अनुमति चाहिए");
    await expect(city).toHaveCount(0);
    await expect(village).toHaveCount(0);
    assert.deepEqual(statuses, [401, 200, 200, 403]);
    console.log(`PASS: ${width}px browser renders restored Operations hold counts with keyboard and scoped Axe checks, then clears them on Finance denial`);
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
