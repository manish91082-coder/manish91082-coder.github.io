const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;

const DIVISIONS = [
  ["village-origin", "गाँव में उगा, बना या पैक हुआ"],
  ["local-food", "मध्य प्रदेश के खास स्थानीय स्वाद"],
  ["arts-crafts", "कला, हस्तशिल्प और हैंडलूम"]
];

const ROLES = ["customer", "producer", "seller", "partner", "franchise", "ops"];

async function openApp(page) {
  await page.goto("./");
  await expect(page.locator(".site-header")).toBeVisible();
  await expect(page.locator("#app-main")).toBeVisible();
  await expect(page.locator(".hero h1")).toBeVisible();
  await page.waitForFunction(() => {
    const main = document.querySelector("#app-main");
    return !!main && main.innerText.length > 150;
  });
}

test("public shell, stylesheet, app, catalogue, manifest and service worker load", async ({ page }) => {
  const responses = new Map();
  page.on("response", response => {
    const pathname = new URL(response.url()).pathname;
    const file = pathname.split("/").pop();
    if (["index.html", "styles.css", "app.js", "catalogue-v0.5.json", "manifest.webmanifest", "icon.svg", "sw.js"].includes(file)) {
      responses.set(file, response.status());
    }
  });

  await openApp(page);
  await page.waitForLoadState("networkidle");

  const health = await page.evaluate(async () => {
    const files = ["./index.html", "./styles.css", "./app.js", "./catalogue-v0.5.json", "./manifest.webmanifest", "./icon.svg", "./sw.js"];
    const assets = await Promise.all(files.map(async file => {
      try {
        const response = await fetch(file, { cache: "no-store" });
        return { file, status: response.status, contentType: response.headers.get("content-type") || "" };
      } catch (error) {
        return { file, status: 0, error: String(error) };
      }
    }));
    const catalogueResponse = await fetch("./catalogue-v0.5.json", { cache: "no-store" });
    const catalogue = await catalogueResponse.json();
    const manifestResponse = await fetch("./manifest.webmanifest", { cache: "no-store" });
    const manifest = await manifestResponse.json();
    return {
      assets,
      catalogue: {
        records: catalogue.records?.length,
        categories: catalogue.categories?.length,
        districts: catalogue.district_directory?.length,
        uniqueIds: new Set((catalogue.records || []).map(row => row.id)).size
      },
      manifest: { status: manifestResponse.status, name: manifest.name },
      serviceWorkerSupported: "serviceWorker" in navigator
    };
  });

  for (const asset of health.assets) {
    expect(asset.status, asset.file + " should return HTTP 200").toBe(200);
  }
  expect(health.catalogue).toEqual({ records: 1197, categories: 16, districts: 55, uniqueIds: 1197 });
  expect(health.manifest.status).toBe(200);
  expect(health.manifest.name).toContain("GramSetu");
  expect(health.serviceWorkerSupported).toBeTruthy();

  await page.waitForFunction(async () => {
    const registrations = await navigator.serviceWorker.getRegistrations();
    return registrations.some(reg => reg.scope.endsWith("/gramsetu/marketplace/"));
  }, undefined, { timeout: 15000 }).catch(() => {});
  const scopedRegistration = await page.evaluate(async () => {
    const registrations = await navigator.serviceWorker.getRegistrations();
    return registrations.some(reg => reg.scope.endsWith("/gramsetu/marketplace/"));
  });
  expect(scopedRegistration, "service worker should be scoped to the marketplace subpath").toBeTruthy();

  expect(responses.get("app.js")).toBe(200);
  expect(responses.get("styles.css")).toBe(200);
  expect(responses.get("catalogue-v0.5.json")).toBe(200);
});

test("58-route browser acceptance: three divisions and all 55 district detail routes", async ({ page }) => {
  await openApp(page);

  for (const [division, heading] of DIVISIONS) {
    await page.evaluate(id => { location.hash = "#/browse/" + id; }, division);
    await expect(page.locator(".page-shell h1").first(), division).toContainText(heading);
  }

  const districts = await page.evaluate(async () => {
    const response = await fetch("./catalogue-v0.5.json");
    const data = await response.json();
    return data.district_directory.map(item => typeof item === "string" ? item : item.district);
  });
  expect(districts).toHaveLength(55);
  expect(new Set(districts).size).toBe(55);

  for (const district of districts) {
    await page.evaluate(name => {
      location.hash = "#/district?name=" + encodeURIComponent(name);
    }, district);
    await expect(page.locator(".region-theme-card b").first(), district).toContainText(district);
    await expect(page.locator(".page-shell h1").first()).toContainText(district);
  }
});

test("all six role workspaces render without pretending to authenticate", async ({ page }) => {
  await openApp(page);

  for (const role of ROLES) {
    await page.evaluate(id => { location.hash = "#/workspace/" + id; }, role);
    await expect(page.locator(".workspace-banner h2"), role).toBeVisible();
    await expect(page.locator(".workspace-profile small")).toContainText("login जुड़ा नहीं");
    await expect(page.locator(".workspace-content")).toBeVisible();
  }
});

test("producer, partner and franchise forms remain local demo previews", async ({ page }) => {
  await openApp(page);

  for (const type of ["producer", "partner", "franchise"]) {
    await page.evaluate(kind => { location.hash = "#/apply/" + kind; }, type);
    const form = page.locator('form[data-demo-form="' + type + '"]');
    await expect(form).toBeVisible();

    const requiredSelects = form.locator("select[required]");
    const count = await requiredSelects.count();
    for (let index = 0; index < count; index++) {
      await requiredSelects.nth(index).selectOption({ index: 1 });
    }

    const submit = form.locator(".form-actions button:not([type=reset])").first();
    await submit.click();
    await expect(form.locator(".demo-result")).toBeVisible();
    await expect(form.locator(".demo-result")).toContainText("कोई जानकारी server पर नहीं भेजी गई");
  }
});

test("desktop keyboard search works and mobile viewport has no horizontal overflow", async ({ page }, testInfo) => {
  await openApp(page);

  if (testInfo.project.name === "mobile-chromium") {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, "mobile layout should not overflow horizontally").toBeLessThanOrEqual(1);
  } else {
    await page.keyboard.press("/");
    await expect(page.locator("#global-search")).toBeFocused();
  }
});

test("AI assistance, help, policy and verification pages render", async ({ page }) => {
  await openApp(page);

  for (const route of ["ai", "help", "verification", "about", "policies", "workspaces", "producers", "franchise", "districts"]) {
    await page.evaluate(value => { location.hash = "#/" + value; }, route);
    await expect(page.locator("#app-main .page-shell h1").first(), route).toBeVisible();
  }
});

test("accessibility audit evidence is captured for the home page and key application screens", async ({ page }, testInfo) => {
  await openApp(page);

  const reports = [];
  for (const route of ["/", "/#/apply/producer", "/#/workspace/customer"]) {
    await page.evaluate(value => { location.hash = value === "/" ? "#/" : value.slice(1); }, route);
    await expect(page.locator("#app-main .page-shell, #app-main .hero").first()).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    reports.push({
      route,
      violations: results.violations.map(item => ({
        id: item.id,
        impact: item.impact,
        description: item.description,
        help: item.help,
        nodes: item.nodes.length
      }))
    });
  }

  await testInfo.attach("axe-accessibility-audit.json", {
    body: JSON.stringify(reports, null, 2),
    contentType: "application/json"
  });
  expect(reports).toHaveLength(3);
});
