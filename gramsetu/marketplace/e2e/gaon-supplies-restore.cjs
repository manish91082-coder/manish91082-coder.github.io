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

const fixture = JSON.parse(process.env.GRAMSETU_GAON_SUPPLIES_FIXTURE);
const endpoints = new Set([
  "read_my_gaon_saathi_workspace_roles", "my_gaon_saathi_request_eligibility",
  "start_my_gaon_saathi_draft", "prepare_gaon_saathi_draft", "read_my_gaon_saathi_draft",
  "consent_to_my_gaon_saathi_draft", "list_my_gaon_saathi_checkout_offers",
  "prepare_my_gaon_saathi_checkout", "read_my_gaon_saathi_checkout",
  "confirm_my_gaon_saathi_checkout", "create_my_gaon_saathi_order_draft",
  "read_my_gaon_saathi_order_handoff", "read_my_gaon_saathi_sandbox_order_options",
  "read_my_gaon_saathi_sandbox_order_quote", "submit_my_gaon_saathi_sandbox_order",
  "read_gaon_saathi_sandbox_lifecycle"
]);

async function open(browser, actor, path) {
  const context = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 844 } });
  await context.addInitScript(district => localStorage.setItem("gs-district", district), fixture.district);
  const page = await context.newPage();
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== base.origin) return route.abort();
    const prefix = ["__assisted_intake_fixture__/", "__gaon_lifecycle_fixture__/"]
      .map(namespace => base.pathname + namespace).find(value => url.pathname.startsWith(value));
    if (!prefix) return route.continue();
    const action = url.pathname.slice(prefix.length);
    const endpoint = action === "session" ? "read_my_gaon_saathi_workspace_roles" : action;
    assert.ok(endpoints.has(endpoint));
    const response = await fetch(new URL("rpc/" + endpoint, gateway), {
      method: "POST",
      headers: { "Content-Profile": "marketplace", "Content-Type": "application/json", Authorization: "Bearer " + actor.token },
      body: JSON.stringify(route.request().postDataJSON()), redirect: "error", signal: AbortSignal.timeout(10000)
    });
    const body = await response.text();
    if (action === "session" && response.ok) return route.fulfill({ json: { user_id: actor.id, roles: JSON.parse(body) } });
    return route.fulfill({ status: response.status, contentType: "application/json", body });
  });
  await page.goto(new URL("?gs_assisted_intake=fixture&gs_gaon_lifecycle=fixture#" + path, base).href);
  return { page, panel: page.locator("[data-gs-assisted-intake-fixture]") };
}

async function selectSupplies(panel) {
  await panel.getByLabel("अनुरोध श्रेणी").selectOption("supplies");
  await panel.getByLabel("सामान या मरम्मत").selectOption("school-notebooks");
}

async function submitOrder(browser) {
  const buyer = await open(browser, fixture.buyer, "/workspace/customer/support");
  const checkout = buyer.panel.locator("[data-gs-assisted-checkout]");
  const orderPanel = checkout.locator("[data-gs-sandbox-order]");
  async function restoreDraft() {
    await buyer.panel.getByLabel("अपना मसौदा कोड").fill(fixture.draft);
    await buyer.panel.getByRole("button", { name: "अपना मसौदा खोलें" }).click();
    await checkout.getByRole("button", { name: "पुष्ट शर्तें खोलें" }).click();
    await orderPanel.getByRole("button", { name: "परीक्षण ऑर्डर के विकल्प देखें" }).click();
  }
  await restoreDraft();
  const slots = orderPanel.getByLabel("लेने का समय चुनें");
  await expect(slots.locator(`option[value="${fixture.releasedSlot}"]`)).toHaveCount(1);
  await expect(slots.locator(`option[value="${fixture.protectedSlot}"]`)).toHaveCount(0);
  await slots.selectOption(fixture.slot);
  await orderPanel.getByRole("button", { name: "अंतिम रकम देखें" }).click();
  const review = orderPanel.locator("[data-gs-sandbox-quote]");
  await expect(review.getByRole("heading")).toBeFocused();
  await expect(review.getByRole("checkbox")).not.toBeChecked();
  await review.getByRole("checkbox").check();
  await review.getByRole("button", { name: "परीक्षण ऑर्डर दर्ज करें" }).click();
  const result = orderPanel.locator("[data-gs-sandbox-order-result]");
  await expect(result).toHaveText(/^परीक्षण ऑर्डर कोड: [0-9a-f-]{36}$/);
  const receipt = await result.textContent();
  const order = receipt.slice(-36);
  await buyer.page.reload();
  await restoreDraft();
  await expect(result).toHaveText(receipt);

  const orders = await open(browser, fixture.buyer, "/workspace/customer/orders");
  const panel = orders.page.locator("[data-gs-gaon-lifecycle-fixture]");
  await panel.getByLabel("परीक्षण ऑर्डर कोड").fill(order);
  await panel.getByRole("button", { name: "स्थिति देखें" }).click();
  await expect(panel.getByRole("heading", { name: "ऑर्डर की स्थिति" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "परीक्षण भुगतान शुरू करें" })).toBeVisible();
  return order;
}

async function main() {
  const executablePath = process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  try {
    if (fixture.draft) {
      console.log(await submitOrder(browser));
      return;
    }
    const operator = await open(browser, fixture.operator, "/workspace/partner/tasks");
    await selectSupplies(operator.panel);
    await operator.panel.getByRole("button", { name: "केंद्र की पात्रता जाँचें" }).click();
    await expect(operator.panel.locator("[data-gs-approval-result]")).toContainText(fixture.approval);

    const buyer = await open(browser, fixture.buyer, "/workspace/customer/support");
    await selectSupplies(buyer.panel);
    await buyer.panel.getByLabel("केंद्र अनुमति कोड").fill(fixture.approval);
    await buyer.panel.getByRole("button", { name: "अपना परीक्षण मसौदा शुरू करें" }).click();
    const lookup = buyer.panel.getByLabel("अपना मसौदा कोड");
    const openDraft = buyer.panel.getByRole("button", { name: "अपना मसौदा खोलें" });
    await expect(lookup).toHaveValue(/^[0-9a-f-]{36}$/);
    const draft = await lookup.inputValue();
    await openDraft.click();
    await expect(buyer.panel.getByRole("status")).toContainText("तैयारी बाकी");

    await operator.panel.getByLabel("ग्राहक का मसौदा कोड").fill(draft);
    await operator.panel.getByLabel("मात्रा · मरम्मत या किराये के लिए खाली छोड़ें").fill("2");
    await operator.panel.getByRole("button", { name: "ग्राहक की समीक्षा के लिए रखें" }).click();
    await expect(operator.panel.getByRole("status")).toContainText("ग्राहक की समीक्षा के लिए तैयार");
    await openDraft.click();
    const review = buyer.panel.locator("[data-gs-intake-review]");
    await expect(review).toContainText("2 इकाई");
    await expect(review.getByRole("checkbox")).not.toBeChecked();
    await review.getByRole("checkbox").check();
    await review.getByRole("button", { name: "मेरी सहमति दर्ज करें" }).click();

    const checkout = buyer.panel.locator("[data-gs-assisted-checkout]");
    await checkout.getByRole("button", { name: "स्वीकृत सामान देखें" }).click();
    await checkout.getByLabel("स्वीकृत प्रस्ताव चुनें").selectOption(fixture.offer);
    await checkout.getByRole("button", { name: "खरीद की शर्तें देखें" }).click();
    const terms = checkout.locator("[data-gs-checkout-terms]");
    await expect(terms.getByRole("checkbox")).not.toBeChecked();
    await terms.getByRole("checkbox").check();
    await terms.getByRole("button", { name: "इन शर्तों की पुष्टि करें" }).click();
    await checkout.getByRole("button", { name: "निजी ऑर्डर मसौदा बनाएँ" }).click();
    const draftResult = checkout.locator("[data-gs-order-draft-result]");
    await expect(draftResult).toContainText("निजी ऑर्डर मसौदा कोड");
    const savedDraft = await draftResult.textContent();

    await buyer.page.reload();
    await lookup.fill(draft);
    await openDraft.click();
    await checkout.getByRole("button", { name: "पुष्ट शर्तें खोलें" }).click();
    await expect(draftResult).toHaveText(savedDraft);

    const other = await open(browser, fixture.operator, "/workspace/customer/support");
    await other.panel.getByLabel("अपना मसौदा कोड").fill(draft);
    await other.panel.getByRole("button", { name: "अपना मसौदा खोलें" }).click();
    await expect(other.panel.getByRole("status")).toContainText("इस खाते में यह मसौदा नहीं मिला");
    await expect(other.panel.locator("[data-gs-assisted-checkout]")).toBeHidden();
    console.log(draft);
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
