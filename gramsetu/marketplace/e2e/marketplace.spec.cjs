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
    if (["index.html", "styles.css", "experience.css", "app.js", "experience.js", "catalogue-v0.5.json", "image-review-manifest.json", "legacy-hosted-image-manifest.json", "manifest.webmanifest", "icon.svg", "sw.js"].includes(file)) {
      responses.set(file, response.status());
    }
  });

  await openApp(page);
  await page.waitForLoadState("networkidle");

  const health = await page.evaluate(async () => {
    const files = ["./index.html", "./styles.css", "./experience.css", "./app.js", "./experience.js", "./catalogue-v0.5.json", "./image-review-manifest.json", "./legacy-hosted-image-manifest.json", "./manifest.webmanifest", "./icon.svg", "./sw.js"];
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
    const imageReviewResponse = await fetch("./image-review-manifest.json", { cache: "no-store" });
    const imageReview = await imageReviewResponse.json();
    const legacyResponse = await fetch("./legacy-hosted-image-manifest.json", { cache: "no-store" });
    const legacy = await legacyResponse.json();
    return {
      assets,
      catalogue: {
        records: catalogue.records?.length,
        categories: catalogue.categories?.length,
        districts: catalogue.district_directory?.length,
        uniqueIds: new Set((catalogue.records || []).map(row => row.id)).size
      },
      manifest: { status: manifestResponse.status, name: manifest.name },
      imageReview: { status: imageReviewResponse.status, count: imageReview.assets?.length, allRightsPending: (imageReview.assets || []).every(asset => asset.rights_status === "PENDING_REVIEW"), humanApproved: imageReview.human_approved_count, productionEligible: imageReview.production_eligible_count },
      legacyImages: { status: legacyResponse.status, count: legacy.assets?.length, uniqueSkus: new Set((legacy.assets || []).map(asset => asset.sku)).size, catalogueMatches: legacy.summary?.exact_matches_to_marketplace_catalogue, unmatched: legacy.summary?.unmatched_legacy_skus, allFilesHosted: legacy.assets?.every(asset => !!asset.github_repo_path) },
      serviceWorkerSupported: "serviceWorker" in navigator
    };
  });

  for (const asset of health.assets) {
    expect(asset.status, asset.file + " should return HTTP 200").toBe(200);
  }
  expect(health.catalogue).toEqual({ records: 1197, categories: 16, districts: 55, uniqueIds: 1197 });
  expect(health.manifest.status).toBe(200);
  expect(health.manifest.name).toContain("GramSetu");
  expect(health.imageReview).toEqual({ status: 200, count: 28, allRightsPending: true, humanApproved: 0, productionEligible: 0 });
  expect(health.legacyImages).toEqual({ status: 200, count: 584, uniqueSkus: 584, catalogueMatches: 579, unmatched: 5, allFilesHosted: true });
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
  expect(responses.get("experience.js")).toBe(200);
  expect(responses.get("experience.css")).toBe(200);
  expect(responses.get("image-review-manifest.json")).toBe(200);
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
    await expect(page.locator("#gs-workspace-experience")).toBeVisible();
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


const WORKSPACE_PAGES = {
  customer: ["overview", "orders", "wishlist", "addresses", "support"],
  producer: ["overview", "profile", "application", "products", "orders", "settlements", "verification"],
  seller: ["overview", "products", "add-product", "inventory", "orders", "service-area", "billing"],
  partner: ["overview", "tasks", "coverage", "deliveries", "settlement", "training"],
  franchise: ["overview", "territories", "application", "operations", "billing", "training"],
  ops: ["overview", "verification", "catalogue", "legacy-images", "media-review", "orders", "logistics", "finance", "partners", "ai", "audit", "system"]
};

test("every role tab opens a populated product-style screen", async ({ page }) => {
  await openApp(page);

  for (const [role, tabs] of Object.entries(WORKSPACE_PAGES)) {
    for (const tab of tabs) {
      await page.evaluate(value => { location.hash = "#/workspace/" + value.role + "/" + value.tab; }, { role, tab });
      const screen = page.locator("#gs-workspace-experience");
      await expect(screen, role + "/" + tab).toBeVisible();
      await expect(screen.locator(".gs-page-head h2").first()).not.toBeEmpty();
      await expect(screen.locator("[data-gs-render-error]"), role + "/" + tab + " must not fall back to a render-error panel").toHaveCount(0);
      await expect(screen.locator(".gs-experience-banner")).toContainText("डेमो मोड");
      const text = await screen.innerText();
      expect(text.length, role + "/" + tab + " should not render a blank placeholder").toBeGreaterThan(120);
    }
  }
});

test("operations image review shows 28 SKU-matched previews with rights warnings", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/ops/media-review"; });
  await expect(page.locator("#gs-workspace-experience")).toBeVisible();
  await expect(page.locator("#gs-workspace-experience")).toContainText("PENDING_REVIEW");
  const cards = page.locator("[data-gs-image-card]");
  await expect(cards).toHaveCount(28);
  await expect(page.locator(".gs-image-warning")).toContainText("Human approval");
  for (let i = 0; i < 28; i++) {
    await cards.nth(i).scrollIntoViewIfNeeded();
    await expect(cards.nth(i).locator("img")).toHaveJSProperty("complete", true);
    await expect.poll(() => cards.nth(i).locator("img").evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  }
  const imageState = await page.locator("[data-gs-image-card] img").evaluateAll(images => ({
    count: images.length,
    loaded: images.filter(img => img.complete && img.naturalWidth > 0).length
  }));
  expect(imageState.count).toBe(28);
  expect(imageState.loaded).toBe(28);
});

test("dashboard dropdowns have usable defaults and demo forms remain local only", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/producer/application"; });
  await expect(page.locator("#gs-workspace-experience")).toBeVisible();
  const fields = page.locator("#gs-workspace-experience form[data-gs-form] select");
  const count = await fields.count();
  expect(count).toBeGreaterThanOrEqual(4);
  for (let i = 0; i < count; i++) {
    await expect(fields.nth(i)).not.toHaveValue("");
  }
  await expect(page.locator("#gs-district")).toHaveValue("Ujjain");
  await page.locator("#gs-workspace-experience form[data-gs-form] .gs-action-row button:first-child").click();
  await expect(page.locator(".gs-form-result")).toContainText("कोई जानकारी server पर नहीं भेजी गई");
});

test("utility navigation and regional default are present", async ({ page }) => {
  await openApp(page);
  await expect(page.locator(".gs-utility-strip")).toBeVisible();
  await expect(page.locator(".gs-utility-strip")).toContainText("Ujjain");
  await expect(page.locator('.gs-utility-strip a[href="#/workspaces"]')).toBeVisible();
});


test("GramSetu brand logo, approved palette and product photography appear on the real storefront", async ({ page }) => {
  await openApp(page);

  const logos = page.locator(".brand-logo-image");
  await expect(logos).toHaveCount(2);
  await expect(logos.first()).toHaveJSProperty("complete", true);
  await expect.poll(() => logos.first().evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator(".site-header")).not.toContainText("undefined");

  const palette = await page.locator("html").evaluate(node => {
    const s = getComputedStyle(node);
    return {
      blue: s.getPropertyValue("--blue").trim(),
      green: s.getPropertyValue("--green").trim(),
      saffron: s.getPropertyValue("--saffron").trim(),
      ivory: s.getPropertyValue("--ivory").trim()
    };
  });
  expect(palette).toEqual({ blue: "#173F6B", green: "#176B45", saffron: "#E99A32", ivory: "#FFFDF7" });

  await expect(page.locator(".gs-home-photo-stage .gs-photo-stage-tile")).toHaveCount(3);
  for (let i = 0; i < 3; i++) {
    const img = page.locator(".gs-photo-stage-tile img").nth(i);
    await img.scrollIntoViewIfNeeded();
    await expect(img).toHaveJSProperty("complete", true);
    await expect.poll(() => img.evaluate(node => node.naturalWidth)).toBeGreaterThan(0);
  }
  await expect(page.locator(".division-card .gs-division-photo img")).toHaveCount(3);

  for (const division of ["village-origin", "local-food", "arts-crafts"]) {
    await page.evaluate(id => { location.hash = "#/browse/" + id; }, division);
    await expect(page.locator(".page-shell .product-card").first()).toBeVisible();
    await expect(page.locator(".page-shell")).not.toContainText("undefined");
    await expect(page.locator(".product-art.gs-has-legacy-photo .gs-product-photo").first(), division + " should show an exact SKU-matched GitHub preview").toBeVisible();
    const image = page.locator(".product-art.gs-has-legacy-photo .gs-product-photo").first();
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate(node => node.naturalWidth)).toBeGreaterThan(0);
  }
});

test("legacy 584-image Operations library searches, paginates and preserves unmatched SKUs", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/ops/legacy-images"; });
  const screen = page.locator("#gs-workspace-experience");
  await expect(screen).toBeVisible();
  await expect(screen).toContainText("584");
  await expect(screen).toContainText("579");
  await expect(screen).toContainText("5 पुराने");
  await expect(screen.locator("[data-gs-legacy-image-card]")).toHaveCount(48);

  const more = page.locator('#gs-legacy-pagination-portal [data-gs-action="legacy-load-more"]');
  await expect(more).toBeVisible();
  await expect(page.locator("#gs-legacy-pagination-portal")).toHaveCSS("position", "fixed");
  await expect(page.locator("#gs-legacy-pagination-portal")).toHaveJSProperty("tagName", "DIV");
  const hitTest = await more.evaluate(button => {
    const portal = button.parentElement;
    const rect = button.getBoundingClientRect();
    const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return { portalParent: portal.parentElement.tagName, topmostIsButton: top === button || button.contains(top) };
  });
  expect(hitTest).toEqual({ portalParent: "HTML", topmostIsButton: true });
  const tapBox = await more.boundingBox();
  expect(tapBox).not.toBeNull();
  await page.mouse.click(tapBox.x + tapBox.width / 2, tapBox.y + tapBox.height / 2);
  await expect(screen.locator("[data-gs-legacy-image-card]")).toHaveCount(96);

  await screen.locator("[data-gs-legacy-search]").fill("KBR-01-073");
  await expect(screen.locator("[data-gs-legacy-image-card]")).toHaveCount(1);
  await expect(screen.locator("[data-gs-legacy-image-card]")).toContainText("कलाकंद");
  const card = screen.locator("[data-gs-legacy-image-card]").first();
  await card.locator("img").scrollIntoViewIfNeeded();
  await expect.poll(() => card.locator("img").evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  const previewButton = card.locator('[data-gs-action="legacy-image-preview"]');
  const previewBox = await previewButton.boundingBox();
  expect(previewBox).not.toBeNull();
  const previewHit = await previewButton.evaluate(button => {
    const rect = button.getBoundingClientRect();
    const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return top === button || button.contains(top);
  });
  expect(previewHit).toBe(true);
  await page.mouse.click(previewBox.x + previewBox.width / 2, previewBox.y + previewBox.height / 2);
  await expect(page.locator(".gs-modal")).toContainText("Rights");
  await expect(page.locator(".gs-modal")).toContainText("UNKNOWN");
  await expect(page.locator(".gs-modal")).toContainText("Seller photo verified");
});
