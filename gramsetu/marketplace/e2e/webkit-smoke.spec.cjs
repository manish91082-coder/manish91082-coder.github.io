const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;

const WORKSPACES = [
  ["customer", ["overview", "orders", "cart", "wishlist", "addresses", "support"]],
  ["producer", ["overview", "profile", "application", "products", "orders", "settlements", "verification"]],
  ["seller", ["overview", "application", "products", "add-product", "inventory", "orders", "service-area", "billing"]],
  ["partner", ["overview", "application", "delivery-application", "tasks", "coverage", "deliveries", "settlement", "training"]],
  ["franchise", ["overview", "territories", "application", "operations", "billing", "training"]],
  ["ops", ["overview", "verification", "catalogue", "legacy-images", "orders", "logistics", "finance", "partners", "ai", "audit", "media-review", "system"]]
];

async function openApp(page) {
  await page.goto("./");
  await expect(page.locator(".site-header")).toBeVisible();
  await expect(page.locator("#app-main")).toBeVisible();
  await expect(page.locator(".hero h1")).toBeVisible();
  await expect.poll(() => page.locator(".product-card").count(), { timeout:30000 }).toBeGreaterThan(0);
}

test("WebKit public route and registration smoke: all public route families render", async ({ page }) => {
  await openApp(page);
  const routes = [
    ["home", "#/"],
    ["village-origin", "#/browse/village-origin"],
    ["local-food", "#/browse/local-food"],
    ["arts-crafts", "#/browse/arts-crafts"],
    ["search", "#/search?q=ujjain"],
    ["district-directory", "#/districts"],
    ["district-detail", "#/district?name=Ujjain"],
    ["product-detail", "#/product/MP-0001"],
    ["producer-directory", "#/producers"],
    ["seller-directory", "#/sellers"],
    ["producer-profile-not-published", "#/producer/demo-producer-reference"],
    ["seller-profile-not-published", "#/seller/demo-seller-reference"],
    ["verification", "#/verification"],
    ["franchise", "#/franchise"],
    ["join", "#/join"],
    ["workspaces", "#/workspaces"],
    ["AI", "#/ai"],
    ["help", "#/help"],
    ["about", "#/about"],
    ["policies", "#/policies"]
  ];
  for (const [name, hash] of routes) {
    await page.evaluate(value => { location.hash = value; }, hash);
    await expect(page.locator("#app-main h1").first(), name).toBeVisible();
    await expect(page.locator("#app-main"), name).not.toBeEmpty();
  }

  for (const type of ["producer", "seller", "partner", "delivery", "franchise"]) {
    await page.evaluate(value => { location.hash = "#/apply/" + value; }, type);
    const formRoot = page.locator("#gs-registration-public-root");
    await expect(formRoot, type).toBeVisible();
    await expect(formRoot.locator("form[data-gs-registration]"), type).toHaveAttribute("data-gs-registration", type);
    await expect(formRoot.locator("[data-gs-reg-step-panel]"), type).toHaveCount(5);
    await expect(formRoot.locator("[data-gs-reg-next]"), type).toBeVisible();
  }
});

test("WebKit renders all 47 workspace tabs with one valid host and no overflow", async ({ page }, testInfo) => {
  await openApp(page);
  expect(WORKSPACES.reduce((sum, [, tabs]) => sum + tabs.length, 0)).toBe(47);
  for (const [role, tabs] of WORKSPACES) {
    for (const tab of tabs) {
      await page.evaluate(({ role, tab }) => {
        location.hash = "#/workspace/" + role + "/" + tab;
      }, { role, tab });
      const host = page.locator("#gs-workspace-experience");
      await expect(host).toHaveAttribute("data-gs-role", role);
      await expect(host).toHaveAttribute("data-gs-tab", tab);
      await expect(host.locator("[data-gs-render-error]")).toHaveCount(0);
      await expect(page.locator(".workspace-side nav a.active")).toHaveAttribute("href", "#/workspace/" + role + "/" + tab);
      const audit = await host.evaluate(root => ({
        hosts:document.querySelectorAll("#gs-workspace-experience").length,
        duplicateIds:Array.from(root.querySelectorAll("[id]")).map(node=>node.id)
          .filter((id,index,all)=>all.indexOf(id)!==index),
        overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth
      }));
      expect(audit.hosts, role + "/" + tab).toBe(1);
      expect(audit.duplicateIds, role + "/" + tab).toEqual([]);
      if (testInfo.project.name === "mobile-webkit") {
        expect(audit.overflow, role + "/" + tab + " horizontal overflow").toBeLessThanOrEqual(1);
      }
    }
  }
});

test("WebKit primary entry screens pass focused WCAG 2.1 A/AA Axe scans", async ({ page }) => {
  await openApp(page);
  const routes = [
    "#/",
    "#/join",
    "#/apply/producer",
    "#/apply/seller",
    "#/apply/partner",
    "#/apply/delivery",
    "#/apply/franchise",
    "#/producers",
    "#/sellers",
    "#/workspace/producer/profile",
    "#/workspace/seller/overview",
    "#/workspace/customer/cart",
    "#/workspace/producer/application",
    "#/workspace/seller/products",
    "#/workspace/partner/tasks",
    "#/workspace/franchise/territories",
    "#/workspace/ops/system",
    "#/product/MP-0001"
  ];
  const violations = [];
  for (const hash of routes) {
    await page.evaluate(value => { location.hash = value; }, hash);
    await expect(page.locator("#app-main")).toBeVisible();
    const result = await new AxeBuilder({page})
      .withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"])
      .analyze();
    violations.push(...result.violations.map(item=>({
      route:hash,id:item.id,impact:item.impact,
      targets:item.nodes.slice(0,10).map(node=>node.target)
    })));
  }
  expect(violations, JSON.stringify(violations,null,2)).toEqual([]);
});
