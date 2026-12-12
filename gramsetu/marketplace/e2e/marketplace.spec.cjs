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

test("five complete registration journeys open with role-specific required fields and honest privacy boundaries", async ({ page }) => {
  const writeRequests = [];
  page.on("request", request => {
    if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) writeRequests.push({ method: request.method(), url: request.url() });
  });
  await openApp(page);
  const expected = {
    producer: ["producer_type", "operating_divisions", "activity_types", "product_categories", "production_capacity", "fssai_status", "photo_rights"],
    seller: ["seller_model", "operating_divisions", "brand_status", "brand_authorisation", "sku_count", "daily_dispatch_capacity", "photo_rights"],
    franchise: ["territory_type", "requested_district", "service_model", "service_capabilities", "premises_status", "team_size", "daily_capacity"],
    partner: ["partner_type", "service_capabilities", "service_districts", "facility_type", "team_size", "cold_chain"],
    delivery: ["vehicle_types", "vehicle_ownership", "vehicle_count", "service_districts", "daily_deliveries", "driving_license_status", "vehicle_rc_status", "vehicle_insurance_status"]
  };
  for (const [type, requiredNames] of Object.entries(expected)) {
    await page.evaluate(kind => { location.hash = "#/apply/" + kind; }, type);
    const form = page.locator("#gs-registration-form");
    await expect(form, type + " application should mount").toBeVisible();
    await expect(form).toHaveAttribute("data-registration-form", type);
    await expect(form.locator("[data-reg-panel]")).toHaveCount(4);
    await expect(form).toContainText("database में जानकारी जमा नहीं करता");
    await expect(form.locator('[name="contact_phone"]')).toHaveAttribute("pattern", "[6-9][0-9]{9}");
    await expect(form.locator('[name="pincode"]')).toHaveAttribute("pattern", "[1-9][0-9]{5}");
    await expect(form.locator('[name="privacy_consent"]')).toBeAttached();
    await expect(form.locator('[name="approval_boundary"]')).toBeAttached();
    if (type === "partner" || type === "delivery") {
      await expect(form.locator('[name="service_districts"]')).toHaveCount(55);
      await expect(form.locator('[data-reg-filter="service_districts"]')).toBeVisible();
      await form.locator('[data-reg-filter="service_districts"]').fill("Ujjain");
      await expect(form.locator('[name="service_districts"][value="Ujjain"]')).toBeVisible();
      await expect(form.locator('[name="service_districts"][value="Bhopal"]')).toBeHidden();
      await form.locator('[data-reg-filter="service_districts"]').clear();
      await expect(form.locator('[name="service_districts"][value="Bhopal"]')).toBeVisible();
    }
    for (const name of requiredNames) {
      await expect(form.locator('[name="' + name + '"]').first(), type + " must capture " + name).toBeAttached();
    }
    await expect(form.locator('[data-reg-panel="0"]')).toBeVisible();
    await expect(form.locator('[data-reg-panel="1"]')).toBeHidden();
  }
  await page.evaluate(() => { location.hash = "#/join"; });
  await expect(page.locator(".join-page-card")).toHaveCount(5);
  for (const route of ["producer", "seller", "franchise", "partner", "delivery"]) {
    await expect(page.locator('.join-page-card a[href="#/apply/' + route + '"]')).toBeVisible();
  }
  expect(writeRequests, "registration preview must not submit any PII before authenticated backend is released").toEqual([]);
});

test("producer application validates four steps, builds a complete local payload and never posts applicant data", async ({ page }) => {
  const writeRequests = [];
  page.on("request", request => {
    if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) writeRequests.push(request.url());
  });
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/apply/producer"; });
  const form = page.locator("#gs-registration-form");
  await expect(form).toBeVisible();

  await form.locator('[name="applicant_type"]').selectOption("FARMER");
  await form.locator('[name="legal_name"]').fill("Demo Farmer Group");
  await form.locator('[name="public_name"]').fill("Demo Farm");
  await form.locator('[name="contact_name"]').fill("Test Applicant");
  await form.locator('[name="contact_role"]').selectOption("OWNER");
  await form.locator('[name="contact_email"]').fill("demo@example.com");
  await form.locator('[name="contact_phone"]').fill("9876543210");
  await form.locator('[name="preferred_contact"]').selectOption("PHONE");
  await form.locator('[data-reg-next]').click();
  await expect(form.locator('[data-reg-panel="1"]')).toBeVisible();

  await form.locator('[name="address_line1"]').fill("Ward 1, Demo Road");
  await form.locator('[name="village_or_town"]').fill("Demo Village");
  await form.locator('[name="block_or_tehsil"]').fill("Ujjain");
  await form.locator('[name="district"]').selectOption("Ujjain");
  await form.locator('[name="pincode"]').fill("456001");
  await form.locator('[data-reg-next]').click();
  await expect(form.locator('[data-reg-panel="2"]')).toBeVisible();

  await form.locator('[name="producer_type"]').selectOption("FARMER");
  await form.locator('[name="operating_divisions"][value="village-origin"]').check();
  await form.locator('[name="activity_types"][value="GROWN"]').check();
  await form.locator('[name="product_categories"][value="grains"]').check();
  await form.locator('[name="primary_products"]').fill("Wheat and millet grown by the group.");
  await form.locator('[name="photo_rights"]').selectOption("OWNED");
  await form.locator('[name="production_capacity"]').fill("250");
  await form.locator('[name="capacity_unit"]').selectOption("QUINTAL_PER_MONTH");
  await form.locator('[name="seasonality"]').selectOption("YEAR_ROUND");
  await form.locator('[name="food_handling"]').selectOption("NO");
  await form.locator('[name="fssai_status"]').selectOption("NOT_APPLICABLE");
  await form.locator('[name="gst_status"]').selectOption("NOT_REGISTERED");
  await form.locator('[name="udyam_status"]').selectOption("NOT_APPLICABLE");
  await form.locator('[data-reg-next]').click();
  await expect(form.locator('[data-reg-panel="3"]')).toBeVisible();

  await form.locator('[name="secure_upload_readiness"]').selectOption("READY");
  await form.locator('[name="privacy_consent"]').check();
  await form.locator('[name="accuracy_declaration"]').check();
  await form.locator('[name="approval_boundary"]').check();
  await form.locator('[data-reg-review]').click();

  const preview = form.locator("[data-reg-preview]");
  await expect(preview).toBeVisible();
  await expect(preview).toContainText("LOCAL PREVIEW");
  await expect(preview).toContainText("Test Applicant");
  await expect(preview).toContainText("Ujjain");
  await expect(preview).toContainText("Wheat and millet");
  await expect(preview).toContainText("कोई आवेदन database में जमा नहीं हुआ");
  await preview.locator("summary").click();
  const payload = preview.locator("pre");
  await expect(payload).toContainText('"schema_version": "gramsetu-registration/1.0"');
  await expect(payload).toContainText('"application_type": "PRODUCER"');
  await expect(payload).toContainText('"client_state": "DRAFT_PREVIEW_ONLY"');
  await expect(payload).toContainText('"privacy_granted": true');
  await expect(payload).toContainText('"accuracy_confirmed": true');
  expect(writeRequests, "preview-only registration must not issue database write requests").toEqual([]);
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

test("workspace registration entry points use the full application routes and 55-district selector", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/producer/application"; });
  await expect(page.locator("#gs-workspace-experience")).toBeVisible();
  await expect(page.locator('#gs-workspace-experience a[href="#/apply/producer"]')).toBeVisible();
  await page.locator('#gs-workspace-experience a[href="#/apply/producer"]').click();
  const form = page.locator("#gs-registration-form");
  await expect(form).toBeVisible();
  const districtOptions = await form.locator('[name="district"] option').count();
  expect(districtOptions).toBe(56);
  await expect(form.locator('[name="state"]')).toHaveValue("मध्य प्रदेश");
  await expect(form.locator('[name="district"]')).toHaveValue("");
  await expect(form.locator('[name="contact_phone"]')).toHaveAttribute("maxlength", "10");
  await expect(form.locator('[name="pincode"]')).toHaveAttribute("maxlength", "6");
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
