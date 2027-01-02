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
const fixture = JSON.parse(process.env.GRAMSETU_BROWSER_CUSTODY);
const supportRpcs = new Set(["support_triage_queue", "support_notification_simulation_review_queue",
  "read_assigned_return_custody_context"]);
const operationsRpcs = new Set(["list_return_custody_exceptions", "list_return_custody_support_assignees",
  "read_closed_return_custody_reconciliation"]);

async function verify(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: 840 }, serviceWorkers: "block" });
  try {
    let actor = fixture.phase === "assigned" ? fixture.support : fixture.operations;
    const page = await context.newPage();
    const results = [];
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base.origin) return route.abort();
      if (!url.pathname.startsWith(base.pathname)) return route.continue();
      const path = url.pathname.slice(base.pathname.length).split("/");
      const [space, method] = path;
      if (!["__support_triage_fixture__", "__return_custody_fixture__"].includes(space)) return route.continue();
      assert.equal(path.length, 2);
      assert.equal(route.request().method(), "POST");
      if (space === "__support_triage_fixture__" && method === "session") {
        return route.fulfill({ json: actor ? { user_id: actor.user, role: actor.role } : {} });
      }
      assert.ok((space === "__support_triage_fixture__" ? supportRpcs : operationsRpcs).has(method));
      const response = await fetch(new URL("rpc/" + method, gateway), {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
        headers: {
          "Content-Profile": "marketplace", "Content-Type": "application/json",
          ...(actor ? { Authorization: "Bearer " + actor.token } : {}),
        },
        body: route.request().postData(),
      });
      const body = await response.json();
      results.push([method, response.status]);
      if (method === "read_assigned_return_custody_context") {
        assert.deepEqual(body, [{
          ticket_id: fixture.ticket, ...fixture.quantities, recorded_at: body[0]?.recorded_at,
        }]);
        assert.ok(Number.isFinite(Date.parse(body[0].recorded_at)));
      }
      return route.fulfill({ status: response.status, json: body });
    });

    const sessionChanged = () => page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    if (fixture.phase === "assigned") {
      await page.goto(new URL("?gs_support_triage=fixture#/workspace/ops/orders", base).href);
      const panel = page.locator("[data-gs-support-triage-fixture]");
      const ticket = panel.locator('[data-ticket-id="' + fixture.ticket + '"]');
      const show = ticket.getByRole("button", { name: "वापसी की मात्रा देखें" });
      await show.press("Enter");
      const detail = ticket.locator("[data-gs-custody-detail]");
      await expect(detail).toContainText("मिली 0");
      await expect(detail).toContainText("कम " + fixture.quantities.missing_quantity);
      await expect(detail).not.toContainText(fixture.returnId);
      actor = null;
      await sessionChanged();
      await expect(panel.locator("[data-gs-support-status]")).toHaveText("यह कतार केवल अधिकृत सहायता खाते के लिए है।");
      await expect(ticket).toHaveCount(0);
      assert.deepEqual(results.filter(([name]) => name === "read_assigned_return_custody_context"),
        [["read_assigned_return_custody_context", 200]]);
    } else {
      await page.goto(new URL("?gs_return_custody=fixture#/workspace/ops/orders", base).href);
      await page.waitForLoadState("networkidle");
      const panel = page.locator("[data-gs-return-custody-fixture]");
      const form = panel.locator("[data-gs-custody-closed-search]");
      const detail = form.locator("[aria-live]");
      const lookup = async () => {
        await panel.getByText("बंद मामलों का हिसाब देखें", { exact: true }).press("Enter");
        const input = form.getByLabel("सहायता टिकट आईडी");
        await input.fill(fixture.ticket);
        await input.press("Enter");
      };
      await lookup();
      await expect(detail).toContainText(fixture.returnId);
      await expect(detail).toContainText("स्टॉक समायोजन " + -fixture.quantities.missing_quantity);
      await expect(detail).toContainText("हिसाब मिला।");
      actor = fixture.support;
      await sessionChanged();
      await expect(detail).not.toBeVisible();
      await lookup();
      await expect(detail).toContainText("बंद मामलों का हिसाब देखने की अनुमति नहीं है");
      await expect(detail).not.toContainText(fixture.returnId);
      assert.deepEqual(results.filter(([name]) => name === "read_closed_return_custody_reconciliation"),
        [["read_closed_return_custody_reconciliation", 200], ["read_closed_return_custody_reconciliation", 403]]);
    }
    console.log("PASS: " + width + "px restored custody " + fixture.phase + " is shown only to the authorized role");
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
