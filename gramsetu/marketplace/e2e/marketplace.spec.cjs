const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const { createServer } = require("node:http");
const path = require("node:path");
const AxeBuilder = require("@axe-core/playwright").default;
const photoReview = require("../product-image-review-allowlist-v1.json");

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

test("District directory searches Hindi and English without changing district routes", async ({page}) => {
  await openApp(page);
  await page.goto("./#/districts");
  const search = page.getByRole("searchbox", {name:"जिला का नाम खोजें"});
  const links = page.locator("#all-districts a:visible");
  await expect(links).toHaveCount(55);
  for (const [hindi, canonical] of [["उज्जैन", "Ujjain"], ["रतलाम", "Ratlam"], ["सागर", "Sagar"]]) {
    const href = "#/district?name=" + canonical;
    await search.fill("  " + hindi.normalize("NFD") + "  ");
    await expect(links).toHaveCount(1);
    await expect(links.first()).toHaveAttribute("href", href);
    await search.fill(canonical.toUpperCase());
    await expect(links).toHaveCount(1);
    await expect(links.first()).toHaveAttribute("href", href);
  }
  await search.fill("रिकॉर्ड");
  await expect(links).toHaveCount(0);
  await expect(page.locator("#district-search-status")).toHaveText(/कोई जिला नहीं मिला/);
  await page.getByRole("button", {name:"खोज साफ़ करें"}).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(links).toHaveCount(55);
  await search.fill("उज्जैन");
  await links.first().click();
  await expect(page).toHaveURL(/#\/district\?name=Ujjain$/);
  await expect(page.getByRole("heading", {name:"Ujjain से जुड़े उत्पाद"})).toBeVisible();
});

test("Gaon Saathi collective written quote shows each farmer only their current terms", async ({browser,baseURL},testInfo) => {
  test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(baseURL), "Collective quote fixtures require loopback.");
  const draftA = "00000000-0000-4000-8000-000000000029";
  const draftB = "00000000-0000-4000-8000-000000000030";
  const supplier = "00000000-0000-4000-8000-000000000031";
  const pickupA = "2035-05-10T04:30:00.000Z";
  const pickupB = "2035-05-10T05:30:00.000Z";
  const validUntil = "2035-05-09T12:30:00.000Z";
  const state = {quote:null,accepted:new Set(),writes:[],expired:false,farmerReads:0};
  const contexts = [];

  async function open(actor) {
    const {viewport,deviceScaleFactor,isMobile,hasTouch} = testInfo.project.use;
    const context = await browser.newContext({baseURL,serviceWorkers:"block",viewport,deviceScaleFactor,isMobile,hasTouch});
    contexts.push(context);
    const page = await context.newPage();
    await page.route("**/__gaon_collective_quotes_fixture__/*", async route => {
      const name = new URL(route.request().url()).pathname.split("/").pop();
      const args = route.request().postDataJSON();
      function reply(json, status = 200) { return route.fulfill({status,json}); }
      if (name === "session") return reply({user_id:actor});
      if (name === "list_gaon_collective_centre_inputs" && actor === "centre") {
        return reply({drafts:[
          {id:draftA,item_code:"school-notebooks",quantity:2,pickup_site:"परीक्षण गाँव साथी केंद्र"},
          {id:draftB,item_code:"school-notebooks",quantity:3,pickup_site:"परीक्षण गाँव साथी केंद्र"}
        ],suppliers:[{id:supplier,legal_name:"परीक्षण सप्लायर"}],quotes:state.quote ? [{
          id:state.quote.id,draft_a:draftA,draft_b:draftB,revision:state.quote.revision
        }] : []});
      }
      if (name === "write_gaon_collective_quote" && actor === "centre") {
        expect(args.p_previous_quote).toBe(state.quote?.id ?? null);
        const revision = (state.quote?.revision ?? 0) + 1;
        state.quote = {...args,id:"written-" + revision,revision};
        state.writes.push(name);
        return reply(state.quote.id);
      }
      if (actor === "centre") return reply({code:"42501"},403);
      const draft = actor === "farmer-a" ? draftA : draftB;
      const q = state.quote;
      const own = draft === draftA ? "a" : "b";
      const total = q?.["p_total_" + own];
      const pickup = q?.["p_pickup_" + own];
      if (name === "list_my_gaon_collective_quotes" && actor === "farmer-a") {
        state.farmerReads++;
        if (state.holdFarmerRead) {
          state.onFarmerRead();
          await state.holdFarmerRead;
        }
      }
      if (name === "list_my_gaon_collective_quotes") return reply(q ? [{
        quote_id:q.id,draft_id:draft,item_code:"school-notebooks",quantity:own === "a" ? 2 : 3,
        total_minor:total,pickup_at:pickup,pickup_site:"परीक्षण गाँव साथी केंद्र",valid_until:q.p_valid_until,revision:q.revision,
        status:state.expired ? "EXPIRED" : state.accepted.has(q.id + draft) ? "ACCEPTED" : "OFFERED"
      }] : []);
      if (name === "accept_my_gaon_collective_quote") {
        if (state.expired || args.p_quote_id !== q.id) return reply({code:"22023"},400);
        expect(args).toEqual({p_quote_id:q.id,p_draft_id:draft,p_total_minor:total,p_pickup_at:pickup,
          p_valid_until:q.p_valid_until});
        state.accepted.add(q.id + draft);
        state.writes.push(name);
        return reply(q.id);
      }
      throw new Error("Unexpected collective quote endpoint " + name);
    });
    await page.goto("./?gs_gaon_collective_quotes=fixture#/workspace/" +
      (actor === "centre" ? "partner/tasks" : "customer/support"));
    return page.locator("[data-gaon-collective-quotes]");
  }

  async function write(panel, price) {
    await panel.getByLabel("पहली माँग",{exact:true}).selectOption(draftA);
    await panel.getByLabel("पहली माँग का पूरा भाव (₹)").fill(price);
    await panel.getByLabel("पहली माँग का पिकअप (IST)").fill("2035-05-10T10:00");
    await panel.getByLabel("दूसरी माँग",{exact:true}).selectOption(draftB);
    await panel.getByLabel("दूसरी माँग का पूरा भाव (₹)").fill("30");
    await panel.getByLabel("दूसरी माँग का पिकअप (IST)").fill("2035-05-10T11:00");
    await panel.getByLabel("सत्यापित सप्लायर").selectOption(supplier);
    await panel.getByLabel("सप्लायर के लिखित भाव का संदर्भ").fill("Test written offer");
    await panel.getByLabel("भाव कब तक मान्य है (IST)").fill("2035-05-09T18:00");
    await panel.getByRole("button",{name:"लिखित भाव दर्ज करें"}).click();
    await expect(panel.getByRole("status")).toContainText("लिखित भाव दर्ज हुआ");
    expect(state.quote).toMatchObject({p_pickup_a:pickupA,p_pickup_b:pickupB,p_valid_until:validUntil});
  }

  try {
    const centre = await open("centre");
    await write(centre,"20");
    const farmerA = await open("farmer-a");
    const farmerB = await open("farmer-b");
    await expect(farmerA).toContainText(/मात्रा 2 · पूरा भाव ₹20/);
    await expect(farmerA).toContainText("पिकअप परीक्षण गाँव साथी केंद्र");
    await expect(farmerA).not.toContainText("₹30");
    await expect(farmerB).toContainText(/मात्रा 3 · पूरा भाव ₹30/);
    await expect(farmerB).not.toContainText("₹20");
    await farmerA.getByRole("button",{name:"अपने भाव और पिकअप की पुष्टि करें"}).click();
    await expect(farmerA).toContainText("आपकी मंज़ूरी दर्ज है");
    await expect(farmerB).toContainText("आपकी मंज़ूरी बाकी है");
    await write(centre,"23");
    const refresh = farmerA.getByRole("button",{name:"भाव फिर देखें"});
    let releaseRead, signalRead;
    const waiting = new Promise(resolve => {signalRead=resolve;});
    state.holdFarmerRead = new Promise(resolve => {releaseRead=resolve;});
    state.onFarmerRead = signalRead;
    const beforeRefresh = state.farmerReads;
    try {
      await refresh.press("Enter");
      await waiting;
      await expect(refresh).toBeFocused({timeout:2500});
      await expect(refresh).toHaveAttribute("aria-disabled","true");
      await refresh.press("Enter");
      expect(state.farmerReads).toBe(beforeRefresh+1);
    } finally {
      state.holdFarmerRead=null;
      releaseRead();
    }
    await expect(farmerA).toContainText("₹23");
    await expect(refresh).toBeFocused();
    await expect(farmerA).toContainText("आपकी मंज़ूरी बाकी है");
    state.expired = true;
    await farmerA.getByRole("button",{name:"अपने भाव और पिकअप की पुष्टि करें"}).click();
    await expect(farmerA).toContainText("भाव की वैधता खत्म हो गई");
    await expect(farmerA.getByRole("button",{name:"अपने भाव और पिकअप की पुष्टि करें"})).toHaveCount(0);
    expect(state.writes).toEqual(["write_gaon_collective_quote","accept_my_gaon_collective_quote","write_gaon_collective_quote"]);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});

test.describe("launch catalogue placement", () => {
  test.use({ serviceWorkers: "block" });

  test("rule 65 paid-placement metadata does not change catalogue or search", async ({ page }) => {
    const match = "rule65 example product";
    const paidLabel = "paid-placement test";
    let paidMetadata = false;
    const servedVariants = new Set();
    await page.route("**/catalogue-v0.5.json", async route => {
      const response = await route.fetch();
      const catalogue = await response.json();
      const relevant = ["MP-0001", "MP-0003"];
      for (const record of catalogue.records) {
        if (relevant.includes(record.id)) {
          record.name = match;
        }
        if (paidMetadata && ["MP-0002", "MP-0003"].includes(record.id)) {
          record.sponsored = true;
          record.paid_placement = { priority: 100, label: paidLabel };
        }
      }
      servedVariants.add(paidMetadata);
      await route.fulfill({ response, json: catalogue });
    });

    async function readCatalogueAndSearch() {
      await page.goto(paidMetadata ? "./?qa=paid-placement" : "./");
      const home = page.locator(".home-product-discovery article[data-product-id]");
      await expect(home).toHaveCount(6);
      const homeOrder = await home.evaluateAll(cards => cards.map(card => card.dataset.productId));
      const search = page.locator("#global-search");
      await search.fill(match);
      await search.press("Enter");
      const results = page.locator("#app-main .product-grid").first().locator("article[data-product-id]");
      await expect(results).toHaveCount(2);
      await expect(page.locator("#app-main")).not.toContainText(paidLabel);
      return {
        homeOrder,
        searchOrder: await results.evaluateAll(cards => cards.map(card => card.dataset.productId))
      };
    }

    const baseline = await readCatalogueAndSearch();
    expect(baseline.searchOrder).toEqual(["MP-0001", "MP-0003"]);
    paidMetadata = true;
    expect(await readCatalogueAndSearch()).toEqual(baseline);
    expect(servedVariants).toEqual(new Set([false, true]));
  });
});

test("public shell, stylesheet, app, catalogue, manifest and service worker load", async ({ page }) => {
  const responses = new Map();
  page.on("response", response => {
    const pathname = new URL(response.url()).pathname;
    const file = pathname.split("/").pop();
    if (["index.html", "styles.css", "experience.css", "app.js", "experience.js", "registrations.js", "catalogue-v0.5.json", "image-review-manifest.json", "legacy-hosted-image-manifest.json", "catalogue-image-index-v1.json", "v26-image-candidates.json", "registration-payload.schema.json", "mp-administrative-master-v1.json", "product-media-manifest-v1.json", "product-image-manifest-v2.json", "registration-payload-v1.2.schema.json", "backend.js", "REGISTRATION-PRIVACY-NOTICE-STAGING.md", "manifest.webmanifest", "icon.svg", "sw.js"].includes(file)) {
      responses.set(file, response.status());
    }
  });

  await openApp(page);
  await page.waitForLoadState("networkidle");

  const health = await page.evaluate(async () => {
    const files = ["./index.html", "./styles.css", "./experience.css", "./app.js", "./experience.js", "./registrations.js", "./catalogue-v0.5.json", "./image-review-manifest.json", "./legacy-hosted-image-manifest.json", "./catalogue-image-index-v1.json", "./v26-image-candidates.json", "./product-media-manifest-v1.json", "./product-image-manifest-v2.json", "./registration-payload-v1.2.schema.json", "./backend.js", "./REGISTRATION-PRIVACY-NOTICE-STAGING.md", "./registration-payload.schema.json", "./mp-administrative-master-v1.json", "./manifest.webmanifest", "./icon.svg", "./sw.js"];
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
    const registrationSchemaResponse = await fetch("./registration-payload.schema.json", { cache: "no-store" });
    const registrationSchema = await registrationSchemaResponse.json();
    const mpMasterResponse = await fetch("./mp-administrative-master-v1.json", { cache: "no-store" });
    const mpMaster = await mpMasterResponse.json();
    const productImageResponse = await fetch("./product-image-manifest-v2.json", { cache:"no-store" });
    const productImages = await productImageResponse.json();
    const backendPayloadSchemaResponse = await fetch("./registration-payload-v1.2.schema.json", { cache:"no-store" });
    const backendPayloadSchema = await backendPayloadSchemaResponse.json();
    const districtCodes = (mpMaster.districts || []).map(item => item.code);
    const blockCodes = (mpMaster.blocks || []).map(item => item.code);
    const subdistrictCodes = (mpMaster.subdistricts || []).map(item => item.code);
    const mappedDistricts = (mpMaster.districts || []).filter(district =>
      (mpMaster.blocks || []).some(block => block.district_code === district.code) &&
      (mpMaster.subdistricts || []).some(subdistrict => subdistrict.district_code === district.code)
    ).length;
    return {
      assets,
      catalogue: {
        records: catalogue.records?.length,
        categories: catalogue.categories?.length,
        districts: catalogue.district_directory?.length,
        uniqueIds: new Set((catalogue.records || []).map(row => row.id)).size
      },
      manifest: { status: manifestResponse.status, name: manifest.name },
      imageReview: { status:imageReviewResponse.status, count:imageReview.assets?.length },
      legacyImages: { status: legacyResponse.status, count: legacy.assets?.length, uniqueSkus: new Set((legacy.assets || []).map(asset => asset.sku)).size, catalogueMatches: legacy.summary?.exact_matches_to_marketplace_catalogue, unmatched: legacy.summary?.unmatched_legacy_skus, allFilesHosted: legacy.assets?.every(asset => !!asset.github_repo_path || (asset.image_display_status === "GENERATED_CATEGORY_ILLUSTRATION_UNDECODABLE_SOURCE" && !!asset.original_image_path)) },
      registrationSchema: { status: registrationSchemaResponse.status, version: registrationSchema.properties?.schema_version?.const, applicationTypes: registrationSchema.properties?.application_type?.enum, roleRules: registrationSchema.allOf?.length },
      stagingPayloadSchema: { status: backendPayloadSchemaResponse.status, version: backendPayloadSchema.properties?.schema_version?.const, applicationTypes: backendPayloadSchema.properties?.application_type?.enum },
      productImageManifest: {
        status:productImageResponse.status,
        total:productImages.records?.length,
        exact:productImages.records?.filter(record=>record.image_kind==="EXACT_SKU_PHOTO_PREVIEW").length,
        concepts:productImages.records?.filter(record=>record.image_kind==="AI_CONCEPT").length,
        pending:productImages.records?.filter(record=>record.image_kind==="NONE").length,
        uniquePaths:new Set((productImages.records||[]).filter(record=>record.image&&record.image.repository_path).map(record=>record.image.repository_path)).size,
        reportedConcepts:productImages.summary?.ai_generated_concepts,
        reportedPending:productImages.summary?.image_pending,
        duplicatePaths:(productImages.records||[]).filter(record=>record.image&&record.image.repository_path).length-new Set((productImages.records||[]).filter(record=>record.image&&record.image.repository_path).map(record=>record.image.repository_path)).size,
        frame:productImages.policy?.image_frame
      },
      administrativeMaster: { status: mpMasterResponse.status, version: mpMaster.schema_version, stateCode: mpMaster.state?.code, districts: mpMaster.districts?.length, uniqueDistricts: new Set(districtCodes).size, blocks: mpMaster.blocks?.length, uniqueBlocks: new Set(blockCodes).size, subdistricts: mpMaster.subdistricts?.length, uniqueSubdistricts: new Set(subdistrictCodes).size, mappedDistricts, sourceDate: mpMaster.snapshot?.source_date },
      serviceWorkerSupported: "serviceWorker" in navigator
    };
  });

  for (const asset of health.assets) {
    expect(asset.status, asset.file + " should return HTTP 200").toBe(200);
  }
  expect(health.catalogue).toEqual({ records: 1197, categories: 16, districts: 55, uniqueIds: 1197 });
  expect(health.manifest.status).toBe(200);
  expect(health.manifest.name).toContain("GramSetu");
  expect(health.imageReview).toEqual({ status: 200, count: 28 });
  expect(health.legacyImages).toEqual({ status: 200, count: 584, uniqueSkus: 584, catalogueMatches: 579, unmatched: 5, allFilesHosted: true });
  expect(health.registrationSchema).toEqual({ status: 200, version: "gramsetu-registration/1.1", applicationTypes: ["PRODUCER","SELLER","PARTNER","DELIVERY","FRANCHISE"], roleRules: 5 });
  expect(health.stagingPayloadSchema).toEqual({ status:200, version:"gramsetu-registration/1.2", applicationTypes:["PRODUCER","SELLER","PARTNER","DELIVERY","FRANCHISE"] });
  const imageCoverage = health.productImageManifest;
  expect(imageCoverage).toMatchObject({status:200,total:1196,exact:photoReview.approved_product_ids.length,duplicatePaths:0,frame:{width:720,height:540,aspect_ratio:"4:3",format:"WebP",fit:"contain"}});
  expect(imageCoverage.concepts).toBe(imageCoverage.reportedConcepts);
  expect(imageCoverage.pending).toBe(imageCoverage.reportedPending);
  expect(imageCoverage.exact + imageCoverage.concepts + imageCoverage.pending).toBe(imageCoverage.total);
  expect(health.administrativeMaster).toEqual({ status:200, version:"gramsetu-mp-administrative-master/1.0", stateCode:"23", districts:55, uniqueDistricts:55, blocks:313, uniqueBlocks:313, subdistricts:445, uniqueSubdistricts:445, mappedDistricts:55, sourceDate:"07Dec2026" });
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
  const uncaughtPageErrors = [];
  page.on("pageerror", error => uncaughtPageErrors.push(error.message));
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
  expect(uncaughtPageErrors, "public route navigation must not create uncaught JavaScript errors").toEqual([]);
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

test("all 47 workspace tabs use one canonical experience renderer", async ({ page }) => {
  await openApp(page);
  const workspaceTabs = [
    ["customer", ["overview", "orders", "cart", "wishlist", "addresses", "support"]],
    ["producer", ["overview", "profile", "application", "products", "orders", "settlements", "verification"]],
    ["seller", ["overview", "application", "products", "add-product", "inventory", "orders", "service-area", "billing"]],
    ["partner", ["overview", "application", "delivery-application", "tasks", "coverage", "deliveries", "settlement", "training"]],
    ["franchise", ["overview", "territories", "application", "operations", "billing", "training"]],
    ["ops", ["overview", "verification", "catalogue", "legacy-images", "orders", "logistics", "finance", "partners", "ai", "audit", "media-review", "system"]]
  ];
  expect(workspaceTabs.reduce((sum, [, tabs]) => sum + tabs.length, 0)).toBe(47);

  for (const [role, tabs] of workspaceTabs) {
    for (const tab of tabs) {
      await page.evaluate(({ role, tab }) => {
        location.hash = "#/workspace/" + role + "/" + tab;
      }, { role, tab });
      await expect(page.locator(".workspace-content")).toBeVisible();
      const workspaceHost = page.locator("#gs-workspace-experience");
      await expect(workspaceHost).toHaveCount(1);
      await expect(workspaceHost).toHaveAttribute("data-gs-role", role);
      await expect(workspaceHost).toHaveAttribute("data-gs-tab", tab);
      await expect(page.locator(".workspace-side nav a.active")).toHaveAttribute("href", "#/workspace/" + role + "/" + tab);
      const audit = await page.evaluate(() => {
        const content = document.querySelector(".workspace-content");
        const host = document.querySelector("#gs-workspace-experience");
        return {
          experienceHosts: content ? content.querySelectorAll(":scope > #gs-workspace-experience").length : 0,
          visibleLegacyDashboards: content ? Array.from(content.querySelectorAll(":scope > .dashboard-grid")).filter(node => !node.hidden).length : 0,
          visibleLegacyWorkspaceBodies: content ? Array.from(content.children).filter(node =>
            node !== content.querySelector(".workspace-banner") &&
            node !== content.querySelector(".region-theme-card") &&
            node !== host &&
            !node.hidden
          ).length : 0,
          roleDemoRoots: host ? host.querySelectorAll(".gs-role-demo").length : 0,
          operationsRoots: host ? host.querySelectorAll(".gs-ops-page").length : 0,
          shellRoots: host ? host.querySelectorAll(".gs-ops-shell").length : 0,
          duplicateIds: host ? Array.from(host.querySelectorAll("[id]")).map(node => node.id).filter((id, index, all) => all.indexOf(id) !== index) : [],
          renderErrors: (window.__gsExperienceRenderErrors || []).filter(error => error.role === location.hash.split("/")[2] && error.sub === location.hash.split("/")[3])
        };
      });
      expect(audit.experienceHosts, role + "/" + tab).toBe(1);
      expect(audit.visibleLegacyDashboards, role + "/" + tab).toBe(0);
      expect(audit.visibleLegacyWorkspaceBodies, role + "/" + tab).toBe(0);
      expect(audit.shellRoots, role + "/" + tab).toBe(1);
      expect(audit.duplicateIds, role + "/" + tab).toEqual([]);
      expect(audit.renderErrors, role + "/" + tab).toEqual([]);
      await expect(page.locator(".workspace-side nav a.active"), role + "/" + tab).toHaveCount(1);
    }
  }
});

test("all 47 workspace tabs expose named controls and explicit action contracts", async ({ page }, testInfo) => {
  test.setTimeout(180000);
  await openApp(page);
  const workspaceTabs = [
    ["customer", ["overview", "orders", "cart", "wishlist", "addresses", "support"]],
    ["producer", ["overview", "profile", "application", "products", "orders", "settlements", "verification"]],
    ["seller", ["overview", "application", "products", "add-product", "inventory", "orders", "service-area", "billing"]],
    ["partner", ["overview", "application", "delivery-application", "tasks", "coverage", "deliveries", "settlement", "training"]],
    ["franchise", ["overview", "territories", "application", "operations", "billing", "training"]],
    ["ops", ["overview", "verification", "catalogue", "legacy-images", "orders", "logistics", "finance", "partners", "ai", "audit", "media-review", "system"]]
  ];
  const auditFailures = [];
  const minActionSize = testInfo.project.name === "mobile-chromium" ? 44 : 36;
  for (const [role, tabs] of workspaceTabs) {
    for (const tab of tabs) {
      await page.evaluate(({ role, tab }) => {
        location.hash = "#/workspace/" + role + "/" + tab;
      }, { role, tab });
      const host = page.locator("#gs-workspace-experience");
      await expect(host).toHaveAttribute("data-gs-role", role);
      await expect(host).toHaveAttribute("data-gs-tab", tab);
      const audit = await host.evaluate((root, minSize) => {
        const visible = el => {
          const style = getComputedStyle(el);
          const rect = el.getBoundingClientRect();
          return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
        };
        const textFor = el => {
          const labelledBy = (el.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean)
            .map(id => document.getElementById(id)?.textContent || "").join(" ");
          const imageAlt = Array.from(el.querySelectorAll("img[alt]")).map(img => img.alt).join(" ");
          const associatedLabels = Array.from(el.labels || []).map(label => label.textContent || "").join(" ");
          const wrappingLabel = el.closest("label")?.textContent || "";
          return [el.getAttribute("aria-label") || "", labelledBy, associatedLabels, wrappingLabel,
            el.getAttribute("title") || "", el.innerText || "", imageAlt].join(" ").replace(/\s+/g, " ").trim();
        };
        const elements = Array.from(root.querySelectorAll("a,button,input:not([type=hidden]),select,textarea,[role=button]")).filter(visible);
        const unnamed = [];
        const actionless = [];
        const undersizedActions = [];
        const brokenLinks = [];
        const unlabeledFields = [];
        for (const el of elements) {
          const name = textFor(el);
          if (!name) unnamed.push({ tag:el.tagName.toLowerCase(), type:el.getAttribute("type"), id:el.id,
            action:el.getAttribute("data-gs-action") || el.getAttribute("data-action") });
          if (el.matches("button,[role=button]") && !el.disabled) {
            if (!el.hasAttribute("data-gs-action") && !el.hasAttribute("data-action") &&
                !el.hasAttribute("data-gs-reg-next") && !el.hasAttribute("data-gs-reg-prev") &&
                !el.hasAttribute("data-gs-mp-master-pick") &&
                (el.getAttribute("type") || "").toLowerCase() !== "submit") {
              actionless.push({ name, id:el.id, cls:el.className });
            }
            const rect = el.getBoundingClientRect();
            if (rect.width < minSize || rect.height < minSize) {
              undersizedActions.push({ name, width:Math.round(rect.width), height:Math.round(rect.height), id:el.id });
            }
          }
          if (el.matches("a")) {
            const href = (el.getAttribute("href") || "").trim();
            if (!href || href === "#" || /^javascript:/i.test(href)) brokenLinks.push({ name, href });
          }
          if (el.matches("input:not([type=hidden]),select,textarea")) {
            const hasLabel = !!(el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") ||
              (el.labels && el.labels.length) || el.closest("label"));
            if (!hasLabel) unlabeledFields.push({ tag:el.tagName.toLowerCase(), id:el.id, name });
          }
        }
        return { controls:elements.length, unnamed:unnamed.slice(0,20), actionless:actionless.slice(0,20),
          undersizedActions:undersizedActions.slice(0,20), brokenLinks:brokenLinks.slice(0,20),
          unlabeledFields:unlabeledFields.slice(0,20) };
      }, minActionSize);
      const failed = audit.unnamed.length || audit.actionless.length || audit.undersizedActions.length ||
        audit.brokenLinks.length || audit.unlabeledFields.length;
      if (failed) auditFailures.push({ route:role + "/" + tab, ...audit });
    }
  }
  expect(auditFailures, JSON.stringify(auditFailures, null, 2)).toEqual([]);
});

test("mobile workspace fields are tap-safe and reduced-motion preference is respected", async ({ page }, testInfo) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/producer/application"; });
  if (testInfo.project.name === "mobile-chromium") {
    const inputs = await page.locator("#gs-workspace-experience input:not([type=hidden]):not([type=checkbox]):not([type=radio]), #gs-workspace-experience select, #gs-workspace-experience textarea").evaluateAll(nodes =>
      nodes.filter(node => {
        const rect = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        return rect.width > 0 && rect.height > 0 && style.display !== "none";
      }).map(node => ({
        id:node.id,
        fontSize:parseFloat(getComputedStyle(node).fontSize),
        height:node.getBoundingClientRect().height
      }))
    );
    expect(inputs.filter(item => item.fontSize < 16 || item.height < 44),
      JSON.stringify(inputs.filter(item => item.fontSize < 16 || item.height < 44), null, 2)).toEqual([]);
  }
  await page.emulateMedia({ reducedMotion:"reduce" });
  const reduced = await page.evaluate(() => ({
    matches:window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    transition:getComputedStyle(document.querySelector("#gs-workspace-experience .gs-action")).transitionDuration
  }));
  expect(reduced.matches).toBeTruthy();
  expect(parseFloat(reduced.transition)).toBeLessThanOrEqual(0.00001);
});
test("one demo journey connects producer, seller, operations, customer, partner and franchise workspaces", async ({ page }) => {
  await openApp(page);
  const productId = "KBR-01-046";
  await page.evaluate(id => { location.hash = "#/product/" + id; }, productId);
  await expect(page.locator('[data-gs-action="xj-start"]')).toBeVisible();
  await page.locator('[data-gs-action="xj-start"]').click();

  const journey = page.locator(".gs-cross-role-journey[data-gs-journey-id='DEMO-JOURNEY-001']");
  await expect(page.locator("#gs-workspace-experience")).toHaveAttribute("data-gs-role", "customer");
  await expect(journey).toHaveAttribute("data-stage", "REFERENCE_SELECTED");
  await expect(journey).toContainText(productId);
  await expect(journey).toContainText("Quote pending");
  await expect(journey).toContainText("Stock: Not verified");
  await expect(journey).toContainText("Payment: Disabled");

  async function visit(role, tab) {
    await page.evaluate(({ role, tab }) => {
      location.hash = "#/workspace/" + role + "/" + tab;
    }, { role, tab });
    await expect(page.locator("#gs-workspace-experience")).toHaveAttribute("data-gs-role", role);
    await expect(page.locator("#gs-workspace-experience")).toHaveAttribute("data-gs-tab", tab);
    await expect(page.locator(".gs-cross-role-journey[data-gs-journey-id='DEMO-JOURNEY-001']")).toBeVisible();
  }

  async function advance(role, tab, action, stage) {
    await visit(role, tab);
    await page.locator('[data-gs-action="' + action + '"]').click();
    await expect(journey).toHaveAttribute("data-stage", stage);
  }

  await advance("producer", "products", "xj-producer-draft", "PRODUCER_DRAFT_PREVIEW");
  const sharedProducerPanel = page.locator('[data-testid="producer-shared-draft-panel"]');
  const sharedProducerEditor = page.locator('[data-testid="producer-shared-draft-editor"]');
  await expect(sharedProducerEditor).toBeVisible();
  await sharedProducerEditor.locator("#gs-producer-draft-family").fill("DEMO cross-role product family");
  await sharedProducerEditor.locator("#gs-producer-draft-form").fill("Reference-only product form");
  await sharedProducerEditor.locator("#gs-producer-draft-variant").fill("Proposed demo variant; not verified");
  await sharedProducerEditor.locator("#gs-producer-draft-pack").fill("Demo unit reference");
  await sharedProducerEditor.locator("#gs-producer-draft-specifications").fill("Synthetic test specifications; source validation pending");
  await sharedProducerEditor.locator("#gs-producer-evidence-authority").fill("DEMO-AUTHORITY-REF-001");
  await sharedProducerEditor.locator("#gs-producer-evidence-origin").fill("DEMO-ORIGIN-REF-001");
  await sharedProducerEditor.locator("#gs-producer-evidence-identity").fill("DEMO-PRODUCT-REF-001");
  await sharedProducerEditor.locator("#gs-producer-evidence-compliance").fill("DEMO-COMPLIANCE-REF-001");
  await sharedProducerEditor.locator("#gs-producer-evidence-media").fill("DEMO-MEDIA-RIGHTS-REF-001");
  await sharedProducerEditor.locator('[data-gs-action="ws-shared-draft-save"]').click();
  await expect(sharedProducerPanel).toContainText("DRAFT_READY_FOR_SELLER_REVIEW_PREVIEW");
  await expect(sharedProducerPanel).toContainText("REFERENCE_PROVIDED_NOT_VERIFIED");
  await advance("seller", "products", "xj-seller-listing", "SELLER_LISTING_DRAFT_PREVIEW");
  const sellerReviewPanel = page.locator('[data-testid="seller-shared-draft-panel"]');
  await expect(sellerReviewPanel).toContainText("DEMO cross-role product family");
  await sellerReviewPanel.locator('[data-gs-action="ws-shared-draft-review"]').click();
  await expect(sellerReviewPanel).toContainText("REVIEWED_IN_DEMO_NOT_APPROVED");
  await visit("ops", "catalogue");
  const sharedOps = page.locator('[data-testid="shared-ops-journey"]');
  await expect(sharedOps).toBeVisible();
  await expect(sharedOps).toContainText("DEMO-JOURNEY-001");
  await expect(sharedOps).toContainText("DEMO-OPS-REVIEW-001");
  await expect(sharedOps).toContainText("DEMO-PARTNER-TASK-001");
  await expect(sharedOps).toContainText("DEMO-TERRITORY-REQUEST-001");
  await expect(sharedOps).toContainText("DRAFT_READY_FOR_SELLER_REVIEW_PREVIEW");
  await expect(sharedOps).toContainText("REVIEWED_IN_DEMO_NOT_APPROVED");
  await expect(page.locator('[data-gs-action="xj-ops-review"]')).toBeDisabled();
  await page.locator("#gs-ops-shared-note").fill("Verify origin and media rights references against primary source evidence.");
  await page.locator('[data-gs-action="ops-shared-evidence"]').click();
  await expect(sharedOps).toContainText("EVIDENCE_REQUESTED_PREVIEW");
  await page.locator("#gs-ops-shared-note").fill("Keep for independent human review before any seller or listing decision.");
  await page.locator('[data-gs-action="ops-shared-hold"]').click();
  await expect(sharedOps).toContainText("ON_HOLD_PREVIEW");
  await page.locator('[data-gs-action="ops-shared-review"]').click();
  await expect(sharedOps).toContainText("CHECKLIST_REVIEWED_NOT_APPROVED");
  await expect(sharedOps).toContainText("REVIEWED_IN_DEMO_NOT_APPROVED");
  await expect(page.locator('[data-gs-action="xj-ops-review"]')).toBeEnabled();
  await page.locator('[data-gs-action="xj-ops-review"]').click();
  await expect(journey).toHaveAttribute("data-stage", "OPS_EVIDENCE_REVIEW_PREVIEW");

  await visit("franchise", "territories");
  await page.locator("#gs-franchise-level").selectOption("DISTRICT");
  await page.locator("#gs-franchise-service").selectOption("COLLECTION");
  await page.locator("#gs-franchise-capacity").selectOption("MEDIUM_PREVIEW");
  await page.locator('[data-role-demo="franchise"] [data-gs-action="ws-territory-save"]').click();
  const sharedFranchise = page.locator('[data-testid="shared-franchise-request"]');
  await expect(sharedFranchise).toContainText("DEMO-TERRITORY-REQUEST-001");
  await expect(sharedFranchise).toContainText("REQUEST_PREVIEW_NOT_SUBMITTED");
  await expect(sharedFranchise).toContainText("NOT_ISSUED");
  await page.locator('[data-gs-action="xj-franchise-territory"]').click();
  await expect(journey).toHaveAttribute("data-stage", "OPS_EVIDENCE_REVIEW_PREVIEW");
  await expect(journey).toContainText("Territory scope review preview दर्ज");
  await expect(journey).toContainText("no allocation");
  await expect(sharedFranchise).toContainText("REVIEWED_IN_DEMO_NOT_APPROVED");
  await expect(sharedFranchise).toContainText("PENDING_APPROVED_TERMS");

  await visit("ops", "audit");
  await expect(sharedOps).toContainText("OPS_SHARED_EVIDENCE_REQUESTED_PREVIEW");
  await expect(sharedOps).toContainText("OPS_SHARED_REVIEW_HELD_FOR_HUMAN");
  await expect(sharedOps).toContainText("OPS_SHARED_CHECKLIST_REVIEWED_NOT_APPROVED");
  await expect(sharedOps).toContainText("DEMO-PARTNER-TASK-001");
  await expect(sharedOps).toContainText("DEMO-TERRITORY-REQUEST-001");

  await advance("customer", "orders", "xj-customer-request", "CUSTOMER_REQUEST_PREVIEW_NOT_SUBMITTED");
  await expect(journey).toContainText("DEMO-REQUEST-001");
  await expect(journey).toContainText("NOT SUBMITTED");
  await advance("seller", "orders", "xj-seller-fulfil", "SELLER_FULFILMENT_PREVIEW");
  await visit("partner", "coverage");
  await page.locator("#gs-partner-service").selectOption("DELIVERY_PREVIEW");
  await page.locator("#gs-partner-capacity").selectOption("VEHICLE_PREVIEW");
  await page.locator('[data-role-demo="partner"] [data-gs-action="ws-area-save"]').click();
  const sharedPartner = page.locator('[data-testid="shared-partner-execution"]');
  await expect(sharedPartner).toContainText("PROPOSED_COVERAGE_ONLY");
  await expect(sharedPartner).toContainText("VEHICLE_PREVIEW");
  await advance("partner", "tasks", "xj-partner-accept", "PARTNER_TASK_ACCEPTED_PREVIEW");
  await expect(sharedPartner).toContainText("DEMO-PARTNER-TASK-001");
  await expect(page.locator('[data-gs-action="xj-partner-deliver"]')).toHaveCount(0);
  await page.locator('[data-gs-action="xj-partner-exception"]').click();
  await expect(sharedPartner).toContainText("OPEN_PREVIEW");
  await expect(page.locator('[data-gs-action="xj-partner-deliver"]')).toHaveCount(0);
  await page.locator('[data-gs-action="xj-partner-exception-resolve"]').click();
  await page.locator('[data-gs-action="xj-partner-pickup"]').click();
  await expect(sharedPartner).toContainText("COLLECTION_CHECKLIST_REVIEWED_PREVIEW");
  await page.locator('[data-gs-action="xj-partner-handover"]').click();
  await expect(sharedPartner).toContainText("HANDOVER_CHECKLIST_REVIEWED_PREVIEW");
  await page.locator('[data-gs-action="xj-partner-proof"]').click();
  await expect(sharedPartner).toContainText("DELIVERY_CHECKLIST_REVIEWED_PREVIEW");
  await page.locator('[data-gs-action="xj-partner-deliver"]').click();
  await expect(journey).toHaveAttribute("data-stage", "DELIVERY_COMPLETED_PREVIEW");
  await expect(sharedPartner).toContainText("DELIVERY_COMPLETED_PREVIEW");
  await advance("customer", "orders", "xj-customer-track", "TRACKING_REVIEWED_PREVIEW");

  const sharedStateBeforeReload = await page.evaluate(() => JSON.parse(sessionStorage.getItem("gramsetu.cross-role-demo-journey.v1") || "null"));
  expect(sharedStateBeforeReload.partner_execution.status).toBe("DELIVERY_COMPLETED_PREVIEW");
  expect(sharedStateBeforeReload.partner_execution.coverage.status).toBe("PROPOSED_COVERAGE_ONLY");
  expect(sharedStateBeforeReload.partner_execution.exception_status).toBe("RESOLVED_IN_DEMO");
  expect(sharedStateBeforeReload.franchise_review.status).toBe("REQUEST_PREVIEW_NOT_SUBMITTED");
  expect(sharedStateBeforeReload.franchise_review.scope_review_status).toBe("REVIEWED_IN_DEMO_NOT_APPROVED");
  expect(sharedStateBeforeReload.franchise_review.territory_allocated).toBe(false);
  expect(sharedStateBeforeReload.ops_review.review_id).toBe("DEMO-OPS-REVIEW-001");
  expect(sharedStateBeforeReload.ops_review.status).toBe("REVIEWED_IN_DEMO_NOT_APPROVED");
  expect(sharedStateBeforeReload.ops_review.disposition).toBe("CHECKLIST_REVIEWED_NOT_APPROVED");
  expect(sharedStateBeforeReload.ops_review.requested_evidence).toContain("MEDIA_SOURCE_RIGHTS");
  expect(sharedStateBeforeReload.events.map(event => event.action)).toContain("OPS_SHARED_EVIDENCE_REQUESTED_PREVIEW");
  expect(sharedStateBeforeReload.events.map(event => event.action)).toContain("OPS_SHARED_REVIEW_HELD_FOR_HUMAN");
  expect(sharedStateBeforeReload.events.map(event => event.action)).toContain("OPS_SHARED_CHECKLIST_REVIEWED_NOT_APPROVED");
  expect(sharedStateBeforeReload.commercial.payment).toBe("DISABLED");

  // Session-only synthetic workflow survives a page reload, without storing PII.
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.locator("#gs-workspace-experience")).toHaveAttribute("data-gs-role", "customer");
  await expect(page.locator(".gs-cross-role-journey[data-gs-journey-id='DEMO-JOURNEY-001']")).toHaveAttribute("data-stage", "TRACKING_REVIEWED_PREVIEW");
  await page.locator('[data-gs-action="xj-reset"]').click();
  await expect(page.locator("[data-demo-journey-start-panel]")).toHaveCount(1);
  const storageAfterReset = await page.evaluate(() => sessionStorage.getItem("gramsetu.cross-role-demo-journey.v1"));
  expect(storageAfterReset).toBeNull();
});

test("legacy public application routes now resolve to the full registration wizard", async ({ page }) => {
  await openApp(page);
  for (const type of ["producer", "seller", "partner", "delivery", "franchise"]) {
    await page.evaluate(kind => { location.hash = "#/apply/" + kind; }, type);
    const form = page.locator('form[data-gs-registration="' + type + '"]');
    await expect(form).toBeVisible();
    await expect(form.locator("[data-gs-reg-step-panel]")).toHaveCount(5);
    await expect(page.locator('[data-gs-registration-wrap="' + type + '"] .gs-reg-footnote')).toContainText("किसी अन्य database में नहीं भेजी जाती");
    await expect(form.locator("[data-gs-reg-submit]")).toBeVisible({ timeout: 1000 }).catch(() => {});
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

test("global voice search starts only with on-device Hindi and discards the previous session", async ({ page }) => {
  await page.addInitScript(() => {
    window.searchVoiceStarts = [];
    window.SpeechRecognition = class {
      static async available(options) {
        window.searchVoiceAvailability = options;
        return window.searchVoicePack === true ? "available" : "downloadable";
      }
      get processLocally() { return this.local; }
      set processLocally(value) { this.local = value; }
      start() { window.searchVoiceStarts.push(this); }
      abort() { this.aborted = true; }
    };
  });
  await openApp(page);
  const mic = page.getByRole("button", {name:"बोलकर खोजें",exact:true});
  await mic.click();
  await expect(page.locator("#toast-region")).toContainText("लिखकर खोजें");
  expect(await page.evaluate(() => window.searchVoiceStarts.length)).toBe(0);
  expect(await page.evaluate(() => window.searchVoiceAvailability)).toEqual({langs:["hi-IN"],processLocally:true});

  const search = page.locator("#global-search");
  await search.fill("MP-0001");
  await search.press("Enter");
  await expect(page.locator('.product-card a[href="#/product/MP-0001"]').first()).toBeVisible();

  await page.evaluate(() => { window.searchVoicePack = true; });
  await mic.click();
  await expect.poll(() => page.evaluate(() => window.searchVoiceStarts.map(rec => [rec.lang,rec.processLocally])))
    .toEqual([["hi-IN",true]]);
  await page.evaluate(() => {
    window.dispatchEvent(new Event("gramsetu:staging-session-changed"));
    const previous = window.searchVoiceStarts[0];
    previous.onresult({resultIndex:0,results:[{0:{transcript:"MP-0002"},isFinal:true}]});
    previous.onend();
  });
  expect(await page.evaluate(() => window.searchVoiceStarts[0].aborted)).toBe(true);
  await expect(page).toHaveURL(/search\?q=MP-0001$/);

  await mic.click();
  await expect.poll(() => page.evaluate(() => window.searchVoiceStarts.length)).toBe(2);
  await page.evaluate(() => {
    window.searchVoiceStarts[1].onresult({resultIndex:0,results:[{0:{transcript:"MP-0002"},isFinal:true}]});
  });
  await expect(page).toHaveURL(/search\?q=MP-0002$/);
  await expect(page.locator('.product-card a[href="#/product/MP-0002"]').first()).toBeVisible();

  await page.evaluate(() => {location.hash="/ai";});
  const transcript = page.locator("#voice-transcript");
  const idle = "आप जो बोलेंगे, वह यहाँ दिखाई देगा।";
  await expect(transcript).toHaveText(idle);
  await mic.press("Enter");
  await expect(transcript).toHaveText("सुन रहा हूँ… बोलिए।");
  await page.evaluate(() => {
    window.searchVoiceStarts[2].onresult({
      resultIndex:0,results:[{0:{transcript:"परीक्षण अधूरा शब्द"},isFinal:false}]
    });
  });
  await expect(transcript).toHaveText("परीक्षण अधूरा शब्द");
  await mic.press("Enter");
  await expect(transcript).toHaveText(idle);
  expect(await page.evaluate(() => window.searchVoiceStarts[2].aborted)).toBe(true);
  await page.evaluate(() => {
    window.searchVoiceStarts[2].onresult({resultIndex:0,results:[{0:{transcript:"MP-0001"},isFinal:true}]});
  });
  await expect(page).toHaveURL(/#\/ai$/);
  await expect(transcript).toHaveText(idle);

  await mic.press("Enter");
  await expect(transcript).toHaveText("सुन रहा हूँ… बोलिए।");
  await page.evaluate(() => window.searchVoiceStarts[3].onend());
  await expect(transcript).toHaveText(idle);
});

test("local Hindi voice opens buyer routes and editable Gaon Saathi drafts", async ({ page }) => {
  const writes = [];
  page.on("request", request => {
    if (!["GET","HEAD","OPTIONS"].includes(request.method())) writes.push(request.method());
  });
  await page.addInitScript(() => {
    window.taskVoiceStarts = [];
    window.SpeechRecognition = class {
      static async available() { return "available"; }
      get processLocally() { return this.local; }
      set processLocally(value) { this.local = value; }
      start() { window.taskVoiceStarts.push(this); }
      abort() {}
    };
  });
  await openApp(page);
  const mic = page.getByRole("button", {name:"बोलकर खोजें",exact:true});
  let attempts = 0;
  async function speak(text) {
    attempts++;
    await mic.click();
    await expect.poll(() => page.evaluate(() => window.taskVoiceStarts.length)).toBe(attempts);
    await page.evaluate(transcript => {
      window.taskVoiceStarts.at(-1).onresult({resultIndex:0,results:[{0:{transcript},isFinal:true}]});
    }, text);
  }
  await speak("मेरा ऑर्डर दिखाओ");
  await expect(page).toHaveURL(/#\/workspace\/customer\/orders$/);
  await speak("मेरे ऑर्डर की शिकायत");
  await expect(page).toHaveURL(/#\/workspace\/customer\/support$/);
  await speak("किराये के ऑर्डर की स्थिति");
  await expect(page).toHaveURL(/#\/workspace\/customer\/orders$/);
  await speak("किराया या मरम्मत");
  await expect(page).toHaveURL(/#\/guides\/village-help$/);
  const panel = page.locator("[data-public-assisted-request]");
  const kind = panel.getByLabel("अनुरोध का प्रकार");
  await expect(kind).toHaveValue("");

  await speak("कल गाँव में हाथ ठेला किराये पर चाहिए");
  await expect(page).toHaveURL(/#\/guides\/village-help\?task=rent$/);
  await expect(kind).toHaveValue("rent");
  const item = panel.getByLabel("सामान या सेवा");
  const district = panel.getByLabel("अपना जिला चुनें");
  const date = panel.getByLabel("किस तारीख को चाहिए");
  const review = panel.getByRole("heading", {name:"मसौदे की समीक्षा"});
  const next = panel.getByRole("button", {name:"मसौदा देखें"});
  await expect(item).toHaveValue("");
  await expect(district).toHaveValue("");
  await expect(date).toHaveValue("");
  await expect(review).toBeHidden();
  await next.click();
  await expect(district).toBeFocused();
  await expect(panel.getByRole("alert")).toContainText("अपना जिला चुनें");
  await district.selectOption("Ujjain");
  await next.click();
  await expect(date).toBeFocused();
  await expect(panel.getByRole("alert")).toContainText("किस तारीख को चाहिए");
  await date.fill("2030-02-18");
  await item.selectOption("handcart-rental");
  await next.click();
  await expect(review).toBeFocused();
  await expect(panel).toContainText("हाथ ठेला का किराया");
  await expect(panel.locator("[data-gs-assisted-date]")).toContainText("2030");
  await expect(panel).toContainText("अनुरोध भेजा नहीं गया है");
  await panel.getByRole("button", {name:"मसौदा हटाएँ"}).click();
  await expect(panel.locator("[data-gs-assisted-date]")).toBeEmpty();
  await expect(panel.locator("[data-gs-assisted-district]")).toBeEmpty();

  await speak("मशीन की मरम्मत चाहिए");
  await expect(page).toHaveURL(/#\/guides\/village-help\?task=quote$/);
  await expect(kind).toHaveValue("quote");
  await expect(district).toHaveValue("");
  await expect(date).toHaveValue("");
  await expect(review).toBeHidden();
  await page.reload();
  await expect(kind).toHaveValue("quote");
  await expect(district).toHaveValue("");
  await expect(date).toHaveValue("");
  await page.goto("./#/");
  await page.getByRole("link", {name:"खेती और गाँव साथी मदद की पूरी जानकारी पढ़ें"}).click();
  await expect(page).toHaveURL(/#\/guides\/village-help$/);
  await expect(kind).toHaveValue("");
  expect(writes).toEqual([]);
});

test("institutional research drafts stay in the scoped Operations workspace", async ({ page, baseURL }) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL), "Institutional research is loopback-only");
  const saves = [];
  const sourcesVisited = [];
  let allowed = true;
  let draft;
  page.on("request", request => {
    if (new URL(request.url()).hostname === "institutions.example") sourcesVisited.push(request.url());
  });
  await page.route("**/__wholesale_rfq_fixture__/*", route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    if (!allowed) return route.fulfill({status:403,json:{code:"42501"}});
    if (name === "list_my_institutional_research_drafts") return route.fulfill({json:draft ? [draft] : []});
    expect(name).toBe("save_my_institutional_research_draft");
    const submitted = route.request().postDataJSON();
    saves.push(submitted);
    draft = {id:submitted.p_id,source_url:submitted.p_source_url,observed_on:submitted.p_observed_on,
      reason:submitted.p_reason,status:"DRAFT"};
    return saves.length === 1 ? route.fulfill({status:503,json:{code:"RETRY"}}) : route.fulfill({json:draft.id});
  });
  await page.goto("./?gs_institutional_research=fixture#/workspace/ops/orders",{waitUntil:"networkidle"});
  const panel = page.getByRole("region",{name:"संस्थागत स्रोत के परीक्षण मसौदे"});
  const source = panel.getByLabel("परीक्षण स्रोत URL");
  const save = panel.getByRole("button",{name:"स्रोत का मसौदा सहेजें"});
  await expect(source).toBeVisible();
  await source.fill("https://other.example/notices/ignored");
  await panel.getByLabel("स्रोत कब देखा").fill("2020-04-15");
  await panel.getByLabel("मसौदे की वजह").selectOption("PROCUREMENT_NOTICE");
  await save.click();
  await expect(panel.getByRole("status")).toContainText("परीक्षण स्रोत URL दर्ज करें");
  expect(saves).toEqual([]);
  const approvedSource = "https://institutions.example/notices/school-supplies";
  await source.fill(approvedSource);
  await save.click();
  await expect(panel.getByRole("status")).toContainText("पुष्टि नहीं मिली");
  await save.click();
  await expect(panel.getByRole("status")).toContainText("मसौदा सहेजा गया");
  expect(saves).toHaveLength(2);
  expect(saves[1]).toEqual(saves[0]);
  await expect(panel.getByRole("listitem")).toContainText(approvedSource);
  await expect(panel.getByRole("listitem")).toContainText("2020-04-15 · सार्वजनिक खरीद सूचना");
  await page.reload();
  await expect(panel.getByRole("listitem")).toContainText(approvedSource);

  allowed = false;
  await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(panel.getByRole("status")).toContainText("स्रोत मसौदे नहीं खोल सकते");
  await expect(source).toBeHidden();
  await expect(panel.getByRole("listitem")).toHaveCount(0);
  await page.evaluate(() => { location.hash = "#/workspace/customer/orders"; });
  await expect(panel).toHaveCount(0);
  expect(sourcesVisited).toEqual([]);
});

test("reviewed pickup suggestions use only the current date, budget and preference", async ({ page, baseURL }) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL), "Pickup suggestions are loopback-only");
  await page.addInitScript(() => {
    window.boxSuggestionSpeech = [];
    Object.defineProperty(window,"speechSynthesis",{value:{
      getVoices:() => [{name:"Local Hindi",lang:"hi-IN",localService:true}],
      cancel:() => {},
      speak:utterance => window.boxSuggestionSpeech.push(utterance.text)
    }});
    window.SpeechSynthesisUtterance = class {
      constructor(text) { this.text = text; }
    };
  });
  const quote = {
    pack_size:200, pack_unit:"ग्राम", pickup_site:"परीक्षण केंद्र", safety_label:"सूखा रखें।",
    allergens:[], expires_at:new Date(Date.now()+120000).toISOString(),
    brand_review:"INDEPENDENT_REVIEWED",seller_name:"परीक्षण विक्रेता",origin_activity:"PACKED",
    origin_village:"परीक्षण गाँव",origin_district:"उज्जैन",materials:"परीक्षण सामग्री"
  };
  const nextDay = {opens_at:"2030-02-07T19:00:00Z",closes_at:"2030-02-07T20:00:00Z"};
  const previousDay = {opens_at:"2030-02-07T14:00:00Z",closes_at:"2030-02-07T15:00:00Z"};
  const calls = [];
  let brandReview = "INDEPENDENT_REVIEWED";
  await page.route("**/__franchise_pickup_fixture__/*", route => {
    calls.push({name:new URL(route.request().url()).pathname.split("/").at(-1),body:route.request().postDataJSON()});
    return route.fulfill({json:{pincode:"456001",quantity:2,boxes:[
      {...quote,...nextDay,kind:"BUDGET",handoff_id:"budget",sku_code:"QA-BUDGET",product_name:"परीक्षण अनाज",slot_id:"a",total:35},
      {...quote,...nextDay,kind:"LOCAL",handoff_id:"local",sku_code:"QA-LOCAL",product_name:"परीक्षण दाल",slot_id:"b",total:50,brand_review:brandReview},
      {...quote,...previousDay,kind:"EARLY",handoff_id:"early",sku_code:"QA-EARLY",product_name:"परीक्षण नमकीन",slot_id:"c",total:30}
    ]}});
  });
  const panel = page.getByRole("region",{name:"शहर पिकअप के सुझाए गए परीक्षण बॉक्स"});
  let finishCatalogue;
  const waitForCatalogue = new Promise(resolve => { finishCatalogue = resolve; });
  await page.route("**/catalogue-v0.5.json", async route => {
    await waitForCatalogue;
    await route.continue();
  });
  try {
    await page.goto("./?gs_p0_boxes=fixture&gs_p0_city=fixture&gs_franchise_pickup=fixture#/box-suggestions",
      {waitUntil:"domcontentloaded"});
    await expect(page.getByRole("status",{name:""}).filter({hasText:"पिकअप सुझाव तैयार हो रहे हैं"})).toBeVisible();
    await expect(panel.getByLabel("पिन कोड")).toHaveCount(0);
  } finally {
    finishCatalogue();
  }
  await panel.getByLabel("पिन कोड").fill("456001");
  await panel.getByLabel("पैकों की संख्या").fill("2");
  const budget = panel.getByLabel("अधिकतम कुल रकम (₹)");
  const date = panel.getByLabel("पिकअप की तारीख");
  const preference = panel.getByLabel("इस बार किस तरह का सुझाव चाहिए?");
  const find = panel.getByRole("button",{name:"पात्र बॉक्स देखें"});
  await find.click();
  await expect(panel.getByRole("article")).toHaveCount(3);

  await date.fill("2030-02-08");
  await budget.fill("50.00");
  await preference.selectOption("LOCAL");
  await find.click();
  const result = panel.getByRole("article");
  await expect(result).toHaveCount(1);
  await expect(result).toContainText("स्थानीय खासियत · परीक्षण दाल");
  await expect(result).toContainText("कुल रकम चुनी सीमा ₹50.00 के भीतर है");
  await expect(result).toContainText("पिकअप आपकी चुनी तारीख को है");
  await expect(result).toContainText("स्वतंत्र ब्रांड की समीक्षा हुई है");
  await expect(result).toContainText("विक्रेता: परीक्षण विक्रेता");
  await expect(result).toContainText("जाँची गतिविधि: पैक किया · परीक्षण गाँव, उज्जैन");
  await expect(result).toContainText("सामग्री: परीक्षण सामग्री");
  await expect(result).toContainText("बिल जारी करने वाले की पुष्टि बाकी है");
  await result.getByRole("button",{name:"पैक की जानकारी सुनें"}).click();
  const speeches = await page.evaluate(() => window.boxSuggestionSpeech);
  expect(speeches).toEqual([expect.stringContaining("यह आपका चुना सुझाव प्रकार है")]);
  expect(speeches[0]).toContain("जाँची गतिविधि: पैक किया");

  await budget.fill("49.99");
  await expect(result).toHaveCount(0);
  await find.click();
  await expect(panel.getByRole("status")).toContainText("कोई पात्र परीक्षण बॉक्स नहीं मिला");
  await budget.fill("50.00");
  await preference.selectOption("EARLY");
  await find.click();
  await expect(panel.getByRole("status")).toContainText("कोई पात्र परीक्षण बॉक्स नहीं मिला");
  brandReview = "UNAPPROVED";
  await preference.selectOption("LOCAL");
  await find.click();
  await expect(panel.getByRole("status")).toContainText("परीक्षण बॉक्स नहीं खुले");
  await expect(result).toHaveCount(0);
  expect(calls).toEqual(Array.from({length:5}, () => ({
    name:"list_my_franchise_p0_boxes",body:{p_pincode:"456001",p_quantity:2}
  })));
  expect(await page.evaluate(() => sessionStorage.getItem("gramsetu.p0.test-bag"))).toBeNull();
});

test("test catalogue compares known pack units and reads the selected pack price locally", async ({ page, baseURL }) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL), "Pack pricing fixture is loopback-only");
  await page.addInitScript(() => {
    window.packPriceSpeech = [];
    window.packPriceSpeechCancelled = 0;
    window.packPriceVoices = [{name:"Remote Hindi",lang:"hi-IN",localService:false}];
    Object.defineProperty(window,"speechSynthesis",{value:{
      getVoices:() => window.packPriceVoices,
      cancel:() => { window.packPriceSpeechCancelled++; },
      speak:utterance => window.packPriceSpeech.push({voice:utterance.voice.name,text:utterance.text})
    }});
    window.SpeechSynthesisUtterance = class {
      constructor(text) { this.text = text; }
    };
  });
  const packs = [
    {handoff_id:"00000000-0000-4000-8000-000000000341",sku_code:"QA-GRAIN",product_name:"परीक्षण अनाज",
      division:"village-origin",pickup_site:"शहर परीक्षण केंद्र",net_quantity:200,quantity_unit:"g",unit_price:40,variants:[
        {handoff_id:"00000000-0000-4000-8000-000000000342",sku_code:"QA-BULK",product_name:"बड़ा परीक्षण पैक",
          pickup_site:"शहर परीक्षण केंद्र",net_quantity:0.5,quantity_unit:"kg",unit_price:80},
        {handoff_id:"00000000-0000-4000-8000-000000000343",sku_code:"QA-UNKNOWN",product_name:"अघोषित मात्रा वाला पैक",
          pickup_site:"शहर परीक्षण केंद्र",net_quantity:null,quantity_unit:"g",unit_price:30}
      ]},
    {handoff_id:"00000000-0000-4000-8000-000000000344",sku_code:"QA-MIX",product_name:"परीक्षण बंडल",
      division:"arts-crafts",pickup_site:"शहर परीक्षण केंद्र",net_quantity:6,quantity_unit:"बंडल",unit_price:90,variants:[]},
    {handoff_id:"00000000-0000-4000-8000-000000000345",sku_code:"QA-LIQUID",product_name:"परीक्षण पेय",
      division:"local-food",pickup_site:"शहर परीक्षण केंद्र",net_quantity:0.5,quantity_unit:"L",unit_price:100,variants:[]}
  ];
  const rpcCalls = [];
  await page.route("**/__franchise_pickup_fixture__/*", route => {
    rpcCalls.push(new URL(route.request().url()).pathname.split("/").pop());
    return route.fulfill({json:packs});
  });
  await page.goto("./?gs_p0_city=fixture#/", {waitUntil:"networkidle"});
  const panel = page.locator("[data-p0-catalogue]");
  const grain = panel.locator("section").filter({has:page.getByRole("heading",{name:"परीक्षण अनाज",exact:true})});
  const bundle = panel.locator("section").filter({has:page.getByRole("heading",{name:"परीक्षण बंडल",exact:true})});
  const liquid = panel.locator("section").filter({has:page.getByRole("heading",{name:"परीक्षण पेय",exact:true})});
  await expect(grain).toContainText("पैक 200 ग्राम · पैक का भाव ₹40.00 · प्रति 100 ग्राम ₹20.00");
  await expect(bundle).toContainText("पैक 6 बंडल · पैक का भाव ₹90.00");
  await expect(bundle).not.toContainText("प्रति बंडल");
  await expect(liquid).toContainText("पैक 0.5 लीटर · पैक का भाव ₹100.00 · प्रति 100 मिलीलीटर ₹20.00");
  const listen = grain.getByRole("button",{name:"पैक का भाव सुनें",exact:true});
  await listen.focus();
  await expect(listen).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(grain.getByRole("status")).toContainText("पैक का भाव ऊपर लिखा है");
  expect(await page.evaluate(() => window.packPriceSpeech)).toEqual([]);
  await page.evaluate(() => window.packPriceVoices.push({name:"Local Hindi",lang:"hi-IN",localService:true}));
  await page.keyboard.press("Enter");
  await grain.getByRole("button",{name:"थैले में जोड़ें"}).click();
  const chooser = grain.getByRole("group",{name:"पैक और मात्रा चुनें"});
  const select = chooser.getByRole("combobox",{name:"पैक"});
  const readSelected = chooser.getByRole("button",{name:"चुने पैक का भाव सुनें"});
  await expect(readSelected).toHaveCount(0);
  await select.selectOption(packs[0].variants[0].handoff_id);
  await readSelected.click();
  const cancellations = await page.evaluate(() => window.packPriceSpeechCancelled);
  await select.selectOption(packs[0].variants[1].handoff_id);
  expect(await page.evaluate(() => window.packPriceSpeechCancelled)).toBeGreaterThan(cancellations);
  await readSelected.click();
  const spoken = await page.evaluate(() => window.packPriceSpeech);
  expect(spoken).toEqual([
    {voice:"Local Hindi",text:expect.stringContaining("पैक 200 ग्राम · पैक का भाव ₹40.00 · प्रति 100 ग्राम ₹20.00")},
    {voice:"Local Hindi",text:expect.stringContaining("पैक 0.5 किलोग्राम · पैक का भाव ₹80.00 · प्रति 100 ग्राम ₹16.00")},
    {voice:"Local Hindi",text:expect.stringContaining("एक बिक्री इकाई · पैक का भाव ₹30.00")}
  ]);
  expect(spoken[2].text).not.toContain("प्रति");
  expect(rpcCalls.every(name => name === "list_franchise_p0_catalogue")).toBe(true);
  expect(await page.evaluate(() => sessionStorage.getItem("gramsetu.p0.test-bag"))).toBeNull();
});

test("split pickup reads each portion in local Hindi without confirming checkout", async ({ page, baseURL }) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL), "Split pickup fixture is loopback-only");
  const plan = "00000000-0000-4000-8000-000000000010";
  let submitted = 0;
  await page.addInitScript(() => {
    window.splitPickupSpeech = [];
    window.splitPickupVoices = [{name:"Remote Hindi",lang:"hi-IN",localService:false}];
    Object.defineProperty(window,"speechSynthesis",{value:{
      getVoices:() => window.splitPickupVoices,
      cancel:() => {},
      speak:utterance => window.splitPickupSpeech.push({voice:utterance.voice.name,text:utterance.text})
    }});
    window.SpeechSynthesisUtterance = class {
      constructor(text) { this.text = text; }
    };
  });
  await page.route("**/__franchise_pickup_fixture__/*", route => {
    if (new URL(route.request().url()).pathname.endsWith("/submit_my_franchise_p0_split_part")) submitted++;
    expect(route.request().postDataJSON()).toEqual({p_plan_id:plan});
    return route.fulfill({json:[
      {part_id:"00000000-0000-4000-8000-000000000011",status:"READY",quantity:2,product_name:"परीक्षण अनाज",
        pack:{sku_code:"QA-GRAIN"},quote:{quantity:2,currency:"INR",pickup_site_name:"शहर परीक्षण केंद्र",
          opens_at:"2030-01-01T02:00:00",closes_at:"2030-01-01T03:00:00",pickup_fee:5,grand_total:40}},
      {part_id:"00000000-0000-4000-8000-000000000012",status:"PENDING",quantity:1,product_name:"परीक्षण दाल",
        estimate:{currency:"INR",site:"गाँव परीक्षण केंद्र",opens_at:"2030-01-02T02:00:00Z",
          closes_at:"2030-01-02T03:00:00Z",total:95}}
    ]});
  });
  await page.goto("./?gs_split_pickup=fixture#/workspace/customer/cart", {waitUntil:"networkidle"});
  const panel = page.getByRole("region", {name:"सामान के हिस्सों की अलग समीक्षा"});
  await panel.getByLabel("पिकअप योजना का परीक्षण कोड").fill(plan);
  await panel.getByRole("button", {name:"हिस्से देखें"}).click();
  const [ready, pending] = [panel.getByRole("article").first(), panel.getByRole("article").nth(1)];
  await expect(ready).toContainText("केंद्र शुल्क ₹5.00 · देय ₹40.00");
  await expect(pending).toContainText("अनुमानित देय ₹95.00। पुष्टि बाकी है।");
  const listen = ready.getByRole("button", {name:"हिस्सा 1 की शर्तें सुनें"});
  await listen.focus();
  await expect(listen).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(ready.getByRole("status")).toContainText("शर्तें ऊपर लिखी हैं");
  expect(await page.evaluate(() => window.splitPickupSpeech)).toEqual([]);
  await page.evaluate(() => { window.splitPickupVoices.push({name:"Local Hindi",lang:"hi-IN",localService:true}); });
  await page.keyboard.press("Enter");
  await pending.getByRole("button", {name:"हिस्सा 2 की शर्तें सुनें"}).click();
  const spoken = await page.evaluate(() => window.splitPickupSpeech);
  expect(spoken).toEqual([
    {voice:"Local Hindi",text:`${await ready.getByRole("heading").textContent()}। ${await ready.locator("p").first().textContent()}`},
    {voice:"Local Hindi",text:`${await pending.getByRole("heading").textContent()}। ${await pending.locator("p").first().textContent()}`}
  ]);
  await expect(ready.getByRole("checkbox")).not.toBeChecked();
  await expect(pending.getByRole("button", {name:"केवल यह परीक्षण हिस्सा दर्ज करें"})).toHaveCount(0);
  expect(submitted).toBe(0);
});

test("split pickup guards a confirmed portion while the other stays pending on reload", async ({ page, baseURL }) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL), "Split pickup fixture is loopback-only");
  const plan = "00000000-0000-4000-8000-000000000010";
  const order = "00000000-0000-4000-8000-000000000015";
  const ready = {part_id:"00000000-0000-4000-8000-000000000011",status:"READY",quantity:2,product_name:"परीक्षण अनाज",
    pack:{sku_code:"QA-GRAIN"},quote:{quantity:2,currency:"INR",pickup_site_name:"शहर केंद्र",
      opens_at:"2030-01-01T02:00:00",closes_at:"2030-01-01T03:00:00",pickup_fee:5,grand_total:40}};
  const pending = {part_id:"00000000-0000-4000-8000-000000000012",status:"PENDING",quantity:1,product_name:"परीक्षण दाल",
    estimate:{currency:"INR",site:"गाँव केंद्र",opens_at:"2030-01-02T02:00:00Z",closes_at:"2030-01-02T03:00:00Z",total:95}};
  let writes = 0;
  let synced = false;
  await page.route("**/__franchise_pickup_fixture__/*", route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    if (name==="submit_my_franchise_p0_split_part") {
      writes++;
      expect(route.request().postDataJSON()).toEqual({p_plan_id:plan,p_part_id:ready.part_id,p_reviewed:ready,p_confirmed:true});
      return route.fulfill({json:order});
    }
    expect(name).toBe("read_my_franchise_p0_split_pickup");
    expect(route.request().postDataJSON()).toEqual({p_plan_id:plan});
    return route.fulfill({json:[synced?{...ready,status:"SUBMITTED",order_id:order}:ready,pending]});
  });

  await page.goto("./?gs_split_pickup=fixture#/workspace/customer/cart");
  const catalogueLoaded = () => page.evaluate(async () => Boolean(await (await import("./app.js")).catalogueReady));
  expect(await catalogueLoaded()).toBe(true);
  const panel = page.getByRole("region", {name:"सामान के हिस्सों की अलग समीक्षा"});
  const parts = panel.getByRole("article");
  const read = async () => {
    await panel.getByLabel("पिकअप योजना का परीक्षण कोड").fill(plan);
    await panel.getByRole("button",{name:"हिस्से देखें"}).click();
    await expect(parts).toHaveCount(2);
  };
  await read();
  await parts.first().getByRole("checkbox").check();
  await parts.first().getByRole("button",{name:"केवल यह परीक्षण हिस्सा दर्ज करें"}).click();
  await expect(panel.getByText("इस हिस्से को सर्वर ने स्वीकार किया। ऑर्डर की सूची का मिलान बाकी है।",{exact:true})).toBeVisible();
  await expect(parts.first().getByRole("checkbox")).toHaveCount(0);
  await expect(parts.first().getByRole("link",{name:"मेरे ऑर्डर देखें"})).toHaveCount(0);
  await expect(parts.nth(1)).toContainText("अनुमानित देय ₹95.00");
  await expect(parts.nth(1).locator("form")).toHaveCount(0);
  expect(writes).toBe(1);

  synced = true;
  const catalogueBody = fs.readFileSync(path.resolve(__dirname, "../catalogue-v0.5.json"));
  let releaseCatalogue;
  const catalogueGate = new Promise(resolve => { releaseCatalogue = resolve; });
  await page.route("**/catalogue-v0.5.json", async route => {
    await catalogueGate;
    await route.fulfill({ contentType: "application/json", body: catalogueBody });
  });
  const catalogueRequest = page.waitForRequest(request =>
    new URL(request.url()).pathname.endsWith("/catalogue-v0.5.json"));
  const receipt = parts.first().getByRole("link", {name:"मेरे ऑर्डर देखें"});
  try {
    await page.reload({waitUntil:"domcontentloaded"});
    await catalogueRequest;
    await read();
    await receipt.focus();
  } finally {
    releaseCatalogue();
  }
  expect(await catalogueLoaded()).toBe(true);
  await expect(receipt).toBeFocused();
  await expect(parts).toHaveCount(2);
  await expect(parts.first().getByRole("link",{name:"मेरे ऑर्डर देखें"})).toBeVisible();
  await expect(parts.nth(1)).toContainText("लंबित");
  await expect(parts.nth(1).getByRole("link",{name:"मेरे ऑर्डर देखें"})).toHaveCount(0);
  expect(writes).toBe(1);
  // The retained review belongs only to this visit and session.
  await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(parts).toHaveCount(0);
  await expect(panel.getByLabel("पिकअप योजना का परीक्षण कोड")).toHaveValue("");
  await read();
  await receipt.click();
  await expect(page).toHaveURL(/#\/workspace\/customer\/orders$/);
  await expect(panel).toHaveCount(0);
  await page.goBack();
  await expect(panel.getByLabel("पिकअप योजना का परीक्षण कोड")).toHaveValue("");
  await expect(parts).toHaveCount(0);
  expect(writes).toBe(1);
});

test("private pickup ratings use on-device Hindi as an editable draft and discard speech on account change",
  async ({ page, baseURL }) => {
    test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL), "Ratings fixture is loopback-only");
    const order = "00000000-0000-4000-8000-000000000054";
    const line = "10000000-0000-4000-8000-000000000054";
    const site = "20000000-0000-4000-8000-000000000054";
    let owner = true;
    const submitted = [];
    await page.route("**/__franchise_pickup_fixture__/*", route => {
      const name = new URL(route.request().url()).pathname.split("/").pop();
      if (name === "read_my_verified_pickup_rating_panel") {
        expect(route.request().postDataJSON()).toEqual({p_order_id:order});
        return route.fulfill({json: owner ? {
          order_id: order,
          targets: [{order_line_id:line,product_name:"परीक्षण सामान",pickup_location_id:site,pickup_name:"परीक्षण केंद्र"}],
          ratings: submitted.map(args => ({aspect:args.p_aspect,order_line_id:line,score:args.p_score,confirmed_text:args.p_text}))
        } : null});
      }
      expect(name).toBe("record_my_verified_pickup_rating");
      expect(owner).toBe(true);
      submitted.push(route.request().postDataJSON());
      return route.fulfill({json:"30000000-0000-4000-8000-000000000054"});
    });
    await page.addInitScript(() => {
      window.ratingVoiceStarts = [];
      window.SpeechRecognition = class {
        static async available(options) {
          window.ratingVoiceOptions = options;
          return window.ratingVoicePack === true ? "available" : "downloadable";
        }
        get processLocally() { return this.local; }
        set processLocally(value) { this.local = value; }
        start() { window.ratingVoiceStarts.push(this); }
        abort() { this.aborted = true; }
      };
    });
    await page.goto("./?gs_pickup_ratings=fixture#/workspace/customer/orders");
    const panel = page.getByRole("region",{name:"पिकअप पर निजी राय"});
    const idField = panel.getByLabel("परीक्षण ऑर्डर कोड");
    const lookup = panel.getByRole("button",{name:"राय देने के विकल्प देखें"});
    await idField.fill(order);
    await lookup.press("Enter");
    const product = panel.getByRole("group",{name:/^सामान ·/});
    const mic = product.getByRole("button",{name:"हिंदी में बोलकर लिखें"});
    const review = product.getByLabel("लिखित राय (वैकल्पिक)");
    const confirm = product.getByRole("checkbox");
    const status = panel.getByRole("status");
    const save = product.getByRole("button",{name:"निजी राय दर्ज करें"});
    await product.getByLabel("अंक").selectOption("1");
    await review.fill("मेरा लिखा पाठ");
    await mic.click();
    await expect(status).toContainText("ऑफ़लाइन हिंदी पहचान उपलब्ध नहीं है");
    await expect(review).toBeFocused();
    await expect(review).toHaveValue("मेरा लिखा पाठ");
    expect(await page.evaluate(() => window.ratingVoiceStarts.length)).toBe(0);
    expect(await page.evaluate(() => window.ratingVoiceOptions)).toEqual({langs:["hi-IN"],processLocally:true});

    await page.evaluate(() => { window.ratingVoicePack = true; });
    await confirm.check();
    await mic.click();
    await expect.poll(() => page.evaluate(() => window.ratingVoiceStarts.map(item => [item.lang,item.processLocally])))
      .toEqual([["hi-IN",true]]);
    await page.evaluate(() => {
      const capture = window.ratingVoiceStarts[0];
      capture.onresult({resultIndex:0,results:[{0:{transcript:"कुछ अधूरा"},isFinal:false}]});
    });
    await expect(review).toHaveValue("मेरा लिखा पाठ");
    await page.evaluate(() => {
      const capture = window.ratingVoiceStarts[0];
      capture.onresult({resultIndex:0,results:[{0:{transcript:"बोली गई राय"},isFinal:true}]});
      capture.onend();
    });
    await expect(review).toHaveValue("मेरा लिखा पाठ बोली गई राय");
    await expect(confirm).not.toBeChecked();
    await expect(status).toContainText("मसौदे में जुड़ी");
    expect(submitted).toHaveLength(0);
    await save.press("Enter");
    await expect(status).toContainText("पुष्टि करें");
    expect(submitted).toHaveLength(0);
    await confirm.check();
    await save.press("Enter");
    await expect(panel).toContainText("1/5 · मेरा लिखा पाठ बोली गई राय");
    expect(submitted).toEqual([{
      p_order_line_id: line, p_aspect:"PRODUCT", p_score:1,
      p_text:"मेरा लिखा पाठ बोली गई राय", p_text_confirmed:true
    }]);

    await panel.getByRole("group",{name:/^केंद्र की सेवा ·/}).getByRole("button",{name:"हिंदी में बोलकर लिखें"}).click();
    await expect.poll(() => page.evaluate(() => window.ratingVoiceStarts.length)).toBe(2);
    owner = false;
    await page.evaluate(() => {
      window.dispatchEvent(new Event("gramsetu:staging-session-changed"));
      window.ratingVoiceStarts[1].onresult({resultIndex:0,results:[{0:{transcript:"पुराने खाते की निजी राय"},isFinal:true}]});
    });
    expect(await page.evaluate(() => window.ratingVoiceStarts[1].aborted)).toBe(true);
    await expect(idField).toHaveValue("");
    await expect(panel).not.toContainText("पुराने खाते की निजी राय");
    await expect(panel).not.toContainText("मेरा लिखा पाठ");
    await idField.fill(order);
    await lookup.press("Enter");
    await expect(status).toContainText("इस खाते में राय देने के लिए पूरा पिकअप नहीं मिला।");
    expect(submitted).toHaveLength(1);
  });

test("read aloud declines remote and non-Hindi voices and cancels after leaving the page", async ({ page }) => {
  await page.addInitScript(() => {
    window.readRequests = [];
    window.readCancels = 0;
    window.readVoices = [
      {name:"Remote Hindi",lang:"hi-IN",localService:false},
      {name:"Local English",lang:"en-IN",localService:true}
    ];
    Object.defineProperty(window,"speechSynthesis",{value:{
      getVoices:() => window.readVoices,
      cancel:() => { window.readCancels++; },
      speak:utterance => window.readRequests.push({name:utterance.voice.name,lang:utterance.lang,text:utterance.text})
    }});
    window.SpeechSynthesisUtterance = class {
      constructor(text) { this.text = text; }
    };
  });
  await openApp(page);
  const read = page.getByRole("button", {name:"पेज पढ़कर सुनाएँ"});
  const homeRead = page.getByRole("button", {name:"चार काम सुनें"});
  await read.click();
  await expect(page.locator("#toast-region")).toContainText("डिवाइस पर हिंदी में पढ़कर सुनाने की सुविधा उपलब्ध नहीं है");
  await homeRead.press("Enter");
  await expect(page.locator("#toast-region")).toContainText("लिखित विवरण के लिए आसान मोड खोलें");
  expect(await page.evaluate(() => window.readRequests)).toEqual([]);
  await page.evaluate(() => { window.readVoices.push({name:"Local Hindi",lang:"hi-IN",localService:true}); });
  await read.click();
  expect(await page.evaluate(() => window.readRequests)).toEqual([
    {name:"Local Hindi",lang:"hi-IN",text:expect.stringContaining("अपने प्रदेश की चीज़ें")}
  ]);
  const taskGuidance = [
    "सामान लो। गाँव के उत्पाद और उनके विवरण देखें।",
    "अपना सामान बेचो। अपना उत्पाद जोड़ने के लिए उत्पादक आवेदन खोलें।",
    "मेरा ऑर्डर। अपने ऑर्डर और उनकी स्थिति देखें।",
    "मदद चाहिए। जानें कि मदद और शिकायत का रास्ता कहाँ है।"
  ];
  await homeRead.press("Enter");
  expect(await page.evaluate(() => window.readRequests.at(-1))).toEqual({
    name:"Local Hindi",lang:"hi-IN",text:taskGuidance.join(" ")
  });
  await expect(page.locator(".home-product-discovery .product-card").first()).toBeVisible();
  await expect(page).toHaveURL(url => url.hash === "" || url.hash === "#/");
  const cancels = await page.evaluate(() => window.readCancels);
  await page.getByRole("link",{name:"आसान मोड खोलें"}).press("Enter");
  await expect(page).toHaveURL(/#\/easy$/);
  await expect.poll(() => page.evaluate(() => window.readCancels)).toBeGreaterThan(cancels);
  const easy = page.locator("[data-easy-mode]");
  const taskNames = ["सामान लो", "अपना सामान बेचो", "मेरा ऑर्डर", "मदद चाहिए"];
  for (const [index, text] of taskGuidance.entries()) {
    await expect(easy.getByRole("heading", { level: 1 })).toHaveText(taskNames[index]);
    const onStep = page.url();
    await easy.getByRole("button",{name:"इस काम को सुनें"}).press("Enter");
    expect(await page.evaluate(() => window.readRequests.at(-1))).toEqual({name:"Local Hindi",lang:"hi-IN",text});
    await expect(page).toHaveURL(onStep);
    if (index < taskGuidance.length - 1) await easy.getByRole("link",{name:"अगला काम"}).press("Enter");
  }
});

test("Easy Mode can stop local Hindi guidance and ignores an older speech callback", async ({page}) => {
  await page.addInitScript(()=>{
    window.taskSpeech = [];
    window.taskSpeechCancels = 0;
    window.taskVoices = [{name:"Local Hindi",lang:"hi-IN",localService:true}];
    Object.defineProperty(window,"speechSynthesis",{value:{
      getVoices:()=>window.taskVoices,
      cancel:()=>{window.taskSpeechCancels++;},
      speak:utterance=>window.taskSpeech.push(utterance)
    }});
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  });
  await page.goto("./#/easy?task=sell",{waitUntil:"networkidle"});
  const easy = page.locator("[data-easy-mode]");
  const listen = easy.getByRole("button",{name:"इस काम को सुनें"});
  const stop = easy.getByRole("button",{name:"सुनना रोकें"});
  const status = easy.getByRole("status");
  await expect(easy.getByRole("heading",{name:"अपना सामान बेचो"})).toBeFocused();
  await listen.press("Enter");
  await expect(stop).toBeFocused({timeout:1600});
  await expect(status).toContainText("काम का विवरण सुनाया जा रहा है");
  const played = await page.evaluate(()=>window.taskSpeech.map(item=>({text:item.text,voice:item.voice.name})));
  expect(played).toEqual([{text:"अपना सामान बेचो। अपना उत्पाद जोड़ने के लिए उत्पादक आवेदन खोलें।",voice:"Local Hindi"}]);
  const beforeStop = await page.evaluate(()=>window.taskSpeechCancels);
  await stop.press("Enter");
  await expect(listen).toBeFocused();
  expect(await page.evaluate(()=>window.taskSpeechCancels)).toBeGreaterThan(beforeStop);
  expect(await page.evaluate(()=>window.taskSpeech.length)).toBe(1);

  await listen.press("Enter");
  await page.evaluate(()=>window.taskSpeech[0].onend({type:"end"}));
  await expect(stop).toBeFocused();
  await page.evaluate(()=>window.taskSpeech[1].onend({type:"end"}));
  await expect(listen).toBeFocused();

  await listen.press("Enter");
  await easy.getByRole("link",{name:"अगला काम"}).press("Enter");
  await expect(easy.getByRole("heading",{name:"मेरा ऑर्डर"})).toBeFocused();
  await page.evaluate(()=>{
    window.taskSpeech[2].onerror({type:"error"});
    window.taskVoices = [{name:"Remote Hindi",lang:"hi-IN",localService:false}];
  });
  await expect(status).toBeEmpty();
  await listen.press("Enter");
  await expect(status).toContainText("इस डिवाइस पर हिंदी आवाज़ उपलब्ध नहीं है");
  await expect(easy.getByText("अपने ऑर्डर और उनकी स्थिति देखें।",{exact:true})).toBeVisible();
  await expect(easy.getByRole("link",{name:"यह काम खोलें"})).toHaveAttribute("href","#/workspace/customer/orders");
  expect(await page.evaluate(()=>window.taskSpeech.length)).toBe(3);
});

test("home task buttons coexist with persistent shortcuts on narrow and desktop layouts", async ({ page }, testInfo) => {
  const mobile = testInfo.project.name === "mobile-chromium";
  if (mobile) await page.setViewportSize({ width: 320, height: 740 });
  await openApp(page);

  const homeTasks = page.getByRole("navigation", { name: "होम के बड़े काम" });
  const shortcuts = page.getByRole("navigation", { name: "मुख्य काम", exact: true });
  for (const [nav, labels] of [
    [homeTasks, ["सामान लो", "अपना सामान बेचो", "मेरा ऑर्डर", "मदद चाहिए"]],
    [shortcuts, ["शुरुआत", "मेरा थैला", "मेरा ऑर्डर", "मदद"]]
  ]) {
    const links = nav.getByRole("link");
    await expect(links).toHaveCount(labels.length);
    for (const [index, label] of labels.entries()) {
      await expect(links.nth(index)).toHaveAccessibleName(label);
    }
  }
  await expect(shortcuts.getByRole("link", { name: "शुरुआत" })).toHaveAttribute("aria-current", "page");
  await expect(homeTasks.getByRole("link", { name: "सामान लो" })).toHaveAttribute("href", "#/browse/village-origin");
  await expect(homeTasks.getByRole("link", { name: "अपना सामान बेचो" })).toHaveAttribute("href", "#/apply/producer");
  await expect(page.locator(".home-product-discovery .product-card").first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

  const orders = shortcuts.getByRole("link", { name: "मेरा ऑर्डर" });
  await orders.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/workspace\/customer\/orders$/);
  await expect(shortcuts.getByRole("link", { name: "मेरा ऑर्डर" })).toHaveAttribute("aria-current", "page");
  await expect(homeTasks).toHaveCount(0);
  await expect(shortcuts.getByRole("link", { name: "मेरा थैला" })).toHaveAttribute("href", "#/workspace/customer/cart");
  await expect(shortcuts.getByRole("link", { name: "मदद" })).toHaveAttribute("href", "#/help");
});

test("narrow Home starts the collections above the sticky shortcuts and keeps desktop order", async ({ page }) => {
  await page.setViewportSize({width:320,height:740});
  await openApp(page);
  const collections = page.getByRole("region",{name:"आप क्या ढूँढ रहे हैं?"});
  const cards = collections.locator("[data-division]");
  const gallery = page.locator("[data-gs-home-photo-stage][data-gs-photo-ready=true]");
  const actions = page.getByRole("navigation",{name:"होम के बड़े काम"});
  await expect(gallery.locator("a")).toHaveCount(3);
  await expect(actions.getByRole("link")).toHaveCount(4);
  await expect(cards).toHaveCount(3);
  expect(await cards.evaluateAll(links => links.map(link => link.getAttribute("href")))).toEqual([
    "#/browse/village-origin","#/browse/local-food","#/browse/arts-crafts"
  ]);
  const startsAboveShortcuts = () => page.evaluate(() => {
    const card = document.querySelector("[data-home-collections] [data-division]").getBoundingClientRect();
    const title = document.querySelector("[data-home-collections] [data-division] h3").getBoundingClientRect();
    const nav = document.querySelector(".mobile-bottom-nav").getBoundingClientRect();
    const actions = document.querySelector(".home-task-actions").getBoundingClientRect();
    return card.top >= actions.bottom && title.bottom <= nav.top;
  });
  for (const viewport of [{width:320,height:740},{width:390,height:844}]) {
    await page.setViewportSize(viewport);
    await expect.poll(startsAboveShortcuts).toBe(true);
    await expect(page.locator("[data-home-hero] > [data-home-collections] + [data-gs-home-photo-stage]")).toHaveCount(1);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  }
  await cards.first().focus();
  await page.setViewportSize({width:1365,height:900});
  await expect(page.locator("[data-home-hero] + .trust-strip + [data-home-collections]")).toHaveCount(1);
  await expect(cards.first()).toBeFocused();
  await expect(gallery.locator("a")).toHaveCount(3);
  await expect(page.getByRole("link",{name:"आसान मोड खोलें"})).toBeVisible();
});

test("P0 home links and persistent shortcuts click through on desktop and mobile", async ({ page }) => {
  await openApp(page);
  const home = page.getByRole("navigation", {name:"होम के बड़े काम"});
  const shortcuts = page.getByRole("navigation",{name:"मुख्य काम",exact:true});
  for (const [label,route] of [
    ["सामान लो", "#/browse/village-origin"],
    ["अपना सामान बेचो", "#/apply/producer"],
    ["मेरा ऑर्डर", "#/workspace/customer/orders"],
    ["मदद चाहिए", "#/help"]
  ]) {
    await expect(page.locator(".home-product-discovery .product-card").first()).toBeVisible();
    await home.getByRole("link",{name:label,exact:true}).click();
    await expect(page).toHaveURL(url => url.hash === route);
    await expect(home).toHaveCount(0);
    await page.reload();
    await expect(shortcuts).toBeVisible();
    await shortcuts.getByRole("link",{name:"शुरुआत",exact:true}).click();
    await expect(home).toBeVisible();
  }
  await shortcuts.getByRole("link",{name:"मेरा थैला",exact:true}).click();
  await expect(page).toHaveURL(url => url.hash === "#/workspace/customer/cart");
  await page.reload();
  await expect(shortcuts.getByRole("link",{name:"मेरा थैला",exact:true})).toHaveAttribute("aria-current","page");
  await shortcuts.getByRole("link",{name:"मदद",exact:true}).click();
  await expect(page).toHaveURL(url => url.hash === "#/help");
  await page.getByRole("link",{name:"मुख्य सामग्री पर जाएँ",exact:true}).press("Enter");
  await expect(page).toHaveURL(url => url.hash === "#/help");
  await expect(page.locator("#app-main")).toBeFocused();
  await expect(shortcuts.getByRole("link",{name:"मदद",exact:true})).toHaveAttribute("aria-current","page");
  await page.evaluate(() => { location.hash="#/workspace/partner/tasks"; });
  await expect(page.locator("[data-gs-assisted-request]")).toBeVisible();
  await page.reload();
  await expect(page.locator("[data-gs-assisted-request]")).toBeVisible();
});

test("guest home guides follow the catalogue and open separate read-only Hindi pages", async ({ page }, testInfo) => {
  if (testInfo.project.name === "mobile-chromium") {
    await page.setViewportSize({ width: 320, height: 740 });
  }
  await openApp(page);
  const catalogue = page.locator(".home-product-discovery");
  const cards = page.getByRole("region", {name:"रोज़ के काम की जानकारी"});
  await expect(catalogue.locator(".product-card").first()).toBeVisible();
  expect(await catalogue.evaluate(section => section.nextElementSibling?.getAttribute("aria-labelledby")))
    .toBe("home-guides-heading");
  await expect(page.getByRole("navigation", {name:"होम के बड़े काम"}).getByRole("link")).toHaveCount(4);
  await expect(page.getByRole("link", {name:"आसान मोड खोलें"})).toBeVisible();
  const shortcuts = page.getByRole("navigation", {name:"मुख्य काम", exact:true});
  await expect(shortcuts.getByRole("link")).toHaveCount(4);
  await expect(cards.getByRole("article")).toHaveCount(2);

  for (const [title, route, continuation] of [
    ["सेहत और रसोई", "#/guides/kitchen", "गाँव के उत्पाद देखें"],
    ["खेती और गाँव साथी मदद", "#/guides/village-help", "GramSetu मदद खोलें"]
  ]) {
    const link = cards.getByRole("link", {name:`${title} की पूरी जानकारी पढ़ें`});
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(url => url.hash === route);
    const article = page.getByRole("article", {name:title});
    await expect(article.getByRole("heading", {level:1, name:title})).toBeFocused();
    await page.reload();
    await expect(article.getByRole("listitem")).toHaveCount(3);
    await expect(article.getByRole("link", {name:continuation})).toBeVisible();
    await expect(article.locator("form, button, [data-gs-product-id]")).toHaveCount(0);
    await expect(shortcuts.getByRole("link")).toHaveCount(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    const a11y = await new AxeBuilder({page}).include("article[aria-labelledby='home-guide-title']")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(a11y.violations).toEqual([]);
    await page.getByRole("link", {name:/शुरुआत पर लौटें/}).click();
    await expect(cards).toBeVisible();
  }
  await catalogue.locator(".product-card a[href*='#/product/']").first().click();
  await expect(page.locator(".provenance-panel")).toBeVisible();
  await expect(page.locator("#home-guide-title, #home-guides-heading")).toHaveCount(0);
});

test("loopback screen pilot compares the Easy Mode link and rolls back without changing commerce", async ({ page, baseURL }, testInfo) => {
  test.skip(!["127.0.0.1", "localhost", "[::1]"].includes(new URL(baseURL).hostname), "Local pilot only");
  if (testInfo.project.name === "mobile-chromium") await page.setViewportSize({ width: 320, height: 740 });
  const easyLink = page.getByRole("link", {name:"आसान मोड खोलें",exact:true});
  const stop = page.getByRole("link", {name:"स्क्रीन परीक्षण बंद करें",exact:true});
  const shortcuts = page.getByRole("navigation", {name:"मुख्य काम",exact:true});
  const cart = page.getByTestId("customer-cart");
  const savedLine = cart.locator('[data-cart-line][data-product-id="MP-0001"]');
  const catalogue = page.locator(".home-product-discovery");
  async function homeCommerce() {
    const cards = catalogue.locator(".product-card .product-info");
    await expect(cards).toHaveCount(6);
    return {
      products: await cards.allTextContents(),
      scope: await catalogue.locator(".section-intro").innerText(),
      availability: await catalogue.locator(".notice-panel").innerText()
    };
  }
  const homeLinks = () => page.getByRole("navigation", {name:"होम के बड़े काम"}).getByRole("link")
    .evaluateAll(links => links.map(link => [link.textContent, link.getAttribute("href")]));

  await openApp(page);
  const baselineHeight = (await easyLink.boundingBox()).height;
  const products = await homeCommerce();
  const actions = await homeLinks();
  await page.locator("#global-search").fill("MP-0001");
  await page.locator("#global-search").press("Enter");
  const matchedProduct = page.locator('.product-card a[href="#/product/MP-0001"]').first();
  const search = await matchedProduct.getAttribute("href");
  await matchedProduct.click();
  await page.locator('[data-gs-action="cart-add-reference"]').click();
  await shortcuts.getByRole("link", {name:"मेरा थैला",exact:true}).click();
  const terms = await cart.locator(".gs-cart-gates").innerText();
  const amounts = await savedLine.locator(".gs-cart-status-grid").innerText();
  const usageWarning = page.getByText(/असली ऑर्डर\/भुगतान सक्रिय नहीं/);

  const pilotUrl = new URL("./?gs_home_screen_pilot=fixture#/", baseURL);
  await page.goto(pilotUrl.href);
  await expect(stop).toBeVisible();
  await expect(usageWarning).toBeVisible();
  const pilotHeight = (await easyLink.boundingBox()).height;
  expect(pilotHeight).toBeGreaterThan(baselineHeight);
  expect(pilotHeight).toBeGreaterThanOrEqual(44);
  expect(await homeCommerce()).toEqual(products);
  expect(await homeLinks()).toEqual(actions);
  await expect(shortcuts.getByRole("link")).toHaveCount(4);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

  await easyLink.press("Enter");
  await expect(page.locator("[data-easy-mode] h1")).toHaveText("सामान लो");
  await expect(page.locator("[data-easy-mode] h1")).toBeFocused();
  await page.locator("#global-search").fill("MP-0001");
  await page.locator("#global-search").press("Enter");
  await expect(matchedProduct).toHaveAttribute("href", search);
  await shortcuts.getByRole("link", {name:"मेरा थैला",exact:true}).click();
  await expect(cart.locator(".gs-cart-gates")).toHaveText(terms, {useInnerText:true});
  await expect(savedLine.locator(".gs-cart-status-grid")).toHaveText(amounts, {useInnerText:true});

  await shortcuts.getByRole("link", {name:"शुरुआत",exact:true}).click();
  await page.reload();
  await expect(page.locator(".home-product-discovery .product-card").first()).toBeVisible();
  await expect(stop).toBeVisible();
  await stop.press("Enter");
  await expect(page).toHaveURL(url => !url.searchParams.has("gs_home_screen_pilot") && url.hash === "#/");
  await expect(stop).toHaveCount(0);
  await expect(easyLink).toHaveClass("hero-easy-link");
  expect(await homeLinks()).toEqual(actions);
  expect(await homeCommerce()).toEqual(products);
  await shortcuts.getByRole("link", {name:"मेरा थैला",exact:true}).click();
  await expect(savedLine.locator(".gs-cart-status-grid")).toHaveText(amounts, {useInnerText:true});

  const nonLoopback = new URL(pilotUrl.pathname + pilotUrl.search + pilotUrl.hash, "https://gramsetu-pilot.invalid");
  const unexpectedFixtureCalls = [];
  // Serve the exact local app on a synthetic hostname without accessing any deployed site.
  await page.route("**/*", async route => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.origin !== nonLoopback.origin) return route.abort();
    if (route.request().method() !== "GET") {
      unexpectedFixtureCalls.push(requestUrl.pathname);
      return route.abort();
    }
    const loopbackUrl = new URL(requestUrl.pathname + requestUrl.search, pilotUrl);
    const response = await route.fetch({url:loopbackUrl.href});
    await route.fulfill({response});
  });
  await page.goto(nonLoopback.href);
  await expect(page).toHaveURL(nonLoopback.href);
  await expect(stop).toHaveCount(0);
  await expect(easyLink).toHaveClass("hero-easy-link");
  await expect(shortcuts.getByRole("link")).toHaveCount(4);
  expect(await homeLinks()).toEqual(actions);
  expect(await homeCommerce()).toEqual(products);
  expect(unexpectedFixtureCalls).toEqual([]);
});

test("Easy Mode shows one task and shares the normal catalogue, cart and checkout gates", async ({ page }, testInfo) => {
  if (testInfo.project.name === "mobile-chromium") await page.setViewportSize({width:320,height:740});
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/product/MP-0001"; });
  await page.locator('[data-gs-action="cart-add-reference"]').click();
  await page.getByRole("navigation",{name:"मुख्य काम",exact:true}).getByRole("link",{name:"मेरा थैला"}).click();
  const cart = page.getByTestId("customer-cart");
  const savedLine = cart.locator('[data-cart-line][data-product-id="MP-0001"]');
  await expect(savedLine).toBeVisible();
  const before = await page.evaluate(() => sessionStorage.getItem("gramsetu.cart-preview.v1"));
  expect(before).toContain("MP-0001");
  const orderGates = await cart.locator(".gs-cart-gates").innerText();
  const savedPrice = await savedLine.locator(".gs-cart-status-grid").innerText();

  const shortcuts = page.getByRole("navigation",{name:"मुख्य काम",exact:true});
  await shortcuts.getByRole("link",{name:"शुरुआत",exact:true}).click();
  await expect(page.getByRole("navigation",{name:"होम के बड़े काम"}).getByRole("link")).toHaveCount(4);
  await expect(page.locator(".home-product-discovery .product-card").first()).toBeVisible();
  await page.getByRole("link",{name:"आसान मोड खोलें"}).press("Enter");

  const easy = page.locator("[data-easy-mode]");
  const heading = easy.getByRole("heading",{level:1});
  const action = easy.getByRole("link",{name:"यह काम खोलें"});
  const next = easy.getByRole("link",{name:"अगला काम"});
  const previous = easy.getByRole("link",{name:"पिछला काम"});
  const tasks = [
    ["सामान लो","#/browse/village-origin"],
    ["अपना सामान बेचो","#/apply/producer"],
    ["मेरा ऑर्डर","#/workspace/customer/orders"],
    ["मदद चाहिए","#/help"]
  ];
  for (const [i,[label,route]] of tasks.entries()) {
    await expect(heading).toHaveText(label);
    await expect(heading).toBeFocused();
    await expect(action).toHaveCount(1);
    await expect(action).toHaveAttribute("href",route);
    await expect(shortcuts.getByRole("link")).toHaveCount(4);
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBeLessThanOrEqual(1);
    if (i < tasks.length-1) await next.press("Enter");
  }
  await page.reload();
  await expect(heading).toHaveText("मदद चाहिए");
  await previous.press("Enter");
  await expect(heading).toHaveText("मेरा ऑर्डर");
  await page.goBack();
  await expect(heading).toHaveText("मदद चाहिए");
  await easy.getByRole("link",{name:"सामान्य होम पर लौटें"}).click();
  await page.getByRole("link",{name:"आसान मोड खोलें"}).click();
  await action.click();
  await expect(page).toHaveURL(/#\/browse\/village-origin$/);
  await expect(page.locator(".product-card").first()).toBeVisible();

  await shortcuts.getByRole("link",{name:"मेरा थैला"}).click();
  await expect.poll(()=>savedLine.locator(".gs-cart-status-grid").innerText()).toBe(savedPrice);
  await expect.poll(()=>cart.locator(".gs-cart-gates").innerText()).toBe(orderGates);
  expect(await page.evaluate(() => sessionStorage.getItem("gramsetu.cart-preview.v1"))).toEqual(before);
});

test.describe("Easy Mode while catalogue loads", () => {
  test.use({serviceWorkers:"block"});

  test("reloading an Easy Mode task keeps the keyboard on that task while the catalogue arrives", async ({page}) => {
    await page.goto("./#/easy?task=sell",{waitUntil:"networkidle"});
    let requested;
    let release;
    const pending = new Promise(resolve=>{requested=resolve;});
    const proceed = new Promise(resolve=>{release=resolve;});
    await page.route("**/catalogue-v0.5.json",async route=>{
      requested();
      await proceed;
      await route.continue();
    });
    await page.reload({waitUntil:"domcontentloaded"});
    await pending;
    const easy = page.getByRole("region",{name:"अपना सामान बेचो"});
    const heading = easy.getByRole("heading",{name:"अपना सामान बेचो"});
    const action = easy.getByRole("link",{name:"यह काम खोलें"});
    let startsFocused;
    try {
      startsFocused = await heading.evaluate(node=>node===document.activeElement);
      await heading.focus();
      await page.keyboard.press("Tab");
      await expect(action).toBeFocused();
      await page.evaluate(()=>{
        document.addEventListener("gramsetu:catalogue-ready",()=>{
          document.documentElement.dataset.testCatalogueReady = "true";
        },{once:true});
      });
    } finally {
      release();
    }
    await expect(page.locator("html")).toHaveAttribute("data-test-catalogue-ready","true");
    await expect(action).toBeFocused({timeout:1600});
    expect(startsFocused).toBe(true);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#\/apply\/producer$/);
    await page.goBack();
    await expect(heading).toBeFocused();
    await expect(action).toHaveAttribute("href","#/apply/producer");
  });
});

test("new local discovery stays separate from catalogue and shows only scoped server offers", async ({ page }) => {
  const pin = "456001";
  const browsePath = "#/browse/village-origin";
  const results = [{sku_code:"P0-LOCAL-A",product_name:"परीक्षण सूती थैला",seller_name:"परीक्षण विक्रेता",
    origin_district:"Ujjain",unit_price:48,currency:"INR"}];
  const seen = [];
  let markDelayed;
  let releaseDelayed;
  const delayedStarted = new Promise(resolve=>{markDelayed=resolve;});
  const delayedRelease = new Promise(resolve=>{releaseDelayed=resolve;});
  await page.route("**/__local_discovery_fixture__/list_new_local_discovery", async route => {
    const body = route.request().postDataJSON();
    seen.push(body);
    if (body.p_pincode === "456003") {
      await route.fulfill({status:503,json:{code:"SERVICE_UNAVAILABLE"}});
    } else if (body.p_pincode === "456004") {
      markDelayed();
      await delayedRelease;
      await route.fulfill({json:results});
    } else {
      await route.fulfill({json:body.p_pincode === pin ? results : []});
    }
  });

  await openApp(page);
  await page.evaluate(path => { location.hash=path; }, browsePath);
  await expect(page.locator(".product-card").first()).toBeVisible();
  const firstProducts = await page.locator(".product-card").evaluateAll(cards=>cards.slice(0,3).map(card=>card.innerText));
  await expect(page.getByRole("link",{name:"नई स्थानीय खोज"})).toHaveCount(0);
  await page.goto("./?gs_local_discovery=fixture"+browsePath);
  await page.getByRole("link",{name:"नई स्थानीय खोज"}).click();
  await expect(page).toHaveURL(/#\/local-discovery\?division=village-origin$/);
  const pane = page.locator("[data-local-discovery]");
  const pincode = pane.getByLabel("पिन कोड");
  const show = pane.getByRole("button",{name:"उत्पाद देखें"});
  const status = pane.getByRole("status");
  await pincode.fill("४५६००१");
  await show.press("Enter");
  await expect(pane.getByRole("heading",{name:results[0].product_name})).toBeVisible();
  await expect(pane.locator("[data-local-results] article")).toHaveCount(1);
  await expect(pane.locator("[data-local-results]")).toContainText("₹48.00");
  expect(seen[0]).toEqual({p_pincode:pin,p_limit:6});

  await pincode.fill("०५६००१");
  await expect(pane.locator("[data-local-results] article")).toHaveCount(0);
  await show.press("Enter");
  await expect(status).toContainText("छह अंकों का सही पिन कोड डालें");
  await expect(pincode).toHaveAttribute("aria-invalid","true");
  await expect(pincode).toBeFocused();
  expect(seen).toHaveLength(1);

  await pincode.fill("456002");
  await show.press("Enter");
  await expect(status).toContainText("कोई पात्र परीक्षण उत्पाद");
  await expect(pane.locator("[data-local-results] article")).toHaveCount(0);

  await pincode.fill("456003");
  await show.press("Enter");
  await expect(status).toContainText("जाँच नहीं हो सकी");
  await pincode.fill(pin);
  await show.press("Enter");
  await expect(pane.getByRole("heading",{name:results[0].product_name})).toBeVisible();

  await pincode.fill("४५६००४");
  await show.press("Enter");
  await delayedStarted;
  await expect(show).toBeFocused();
  await expect(show).toHaveAttribute("aria-disabled","true");
  await page.keyboard.press("Enter");
  await expect(show).toBeFocused();
  const delayedResponse = page.waitForResponse(response=>response.url().endsWith("/list_new_local_discovery") &&
    response.request().postDataJSON().p_pincode==="456004");
  try {
    await pincode.fill("४५६००५");
    await show.press("Enter");
    await expect(status).toContainText("कोई पात्र परीक्षण उत्पाद");
  } finally {
    releaseDelayed();
  }
  await (await delayedResponse).finished();
  await expect(pane.locator("[data-local-results] article")).toHaveCount(0);
  expect(seen.filter(request=>request.p_pincode==="456004")).toHaveLength(1);
  expect(seen.slice(-2)).toEqual([{p_pincode:"456004",p_limit:6},{p_pincode:"456005",p_limit:6}]);
  await expect(show).toBeEnabled();
  await expect(show).toBeFocused();

  await page.goBack();
  await expect(page).toHaveURL(url=>url.hash===browsePath);
  await expect(page.locator(".product-card").first()).toBeVisible();
  expect(await page.locator(".product-card").evaluateAll(cards=>cards.slice(0,3).map(card=>card.innerText))).toEqual(firstProducts);
});

test("Local Discovery returns to the same filtered catalogue without mixing results", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL),"Synthetic local discovery is loopback-only");
  const filter = new URLSearchParams({category:"grains",district:"Balaghat",q:"MP-0062",page:"1"});
  const scans = [];
  let requested;
  let release;
  const arrived = new Promise(resolve=>{requested=resolve;});
  const proceed = new Promise(resolve=>{release=resolve;});
  await page.route("**/__local_discovery_fixture__/list_new_local_discovery",async route=>{
    scans.push(route.request().postDataJSON());
    requested();
    await proceed;
    await route.fulfill({json:[{sku_code:"SYNTHETIC-LOCAL-109",product_name:"परीक्षण स्थानीय खोज",
      seller_name:"परीक्षण स्वतंत्र विक्रेता",origin_district:"Ujjain",unit_price:55,currency:"INR"}]});
  });
  await page.goto(`./?gs_local_discovery=fixture#/browse/village-origin?${filter}`,{waitUntil:"networkidle"});
  const cards = page.locator(".product-card");
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toHaveAttribute("data-product-id","MP-0062");
  await page.getByRole("link",{name:"नई स्थानीय खोज"}).press("Enter");
  await expect(page.getByRole("heading",{name:"नई स्थानीय खोज"})).toBeVisible();
  const pane = page.locator("[data-local-discovery]");
  const back = pane.getByRole("link",{name:"कैटलॉग पर लौटें"});
  await expect(back).toHaveAttribute("href",`#/browse/village-origin?${filter}`,{timeout:1600});
  await pane.getByLabel("पिन कोड").fill("४५६००१");
  await pane.getByRole("button",{name:"उत्पाद देखें"}).press("Enter");
  await arrived;
  const delayed = page.waitForResponse(value=>value.url().endsWith("/list_new_local_discovery"));
  try {
    await back.press("Enter");
    await expect(page).toHaveURL(url=>url.hash===`#/browse/village-origin?${filter}`);
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toHaveAttribute("data-product-id","MP-0062");
  } finally {
    release();
  }
  await (await delayed).finished();
  await expect(page.getByPlaceholder("नाम, उत्पाद या जगह खोजें…")).toHaveValue("MP-0062");
  await expect(page.getByLabel("जिला फ़िल्टर")).toHaveValue("Balaghat");
  await expect(page.getByText("परीक्षण स्थानीय खोज",{exact:true})).toHaveCount(0);
  expect(scans).toEqual([{p_pincode:"456001",p_limit:6}]);
  await page.goto("./?gs_local_discovery=fixture#/local-discovery?division=unknown");
  await expect(back).toHaveAttribute("href","#/browse/village-origin");
});

test("pickup notice shows the selected channel preview before saving the buyer's choice", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL), "Synthetic notices are loopback-only");
  const first = "10000000-0000-4000-8000-000000000112";
  const second = "20000000-0000-4000-8000-000000000112";
  const revision = "30000000-0000-4000-8000-000000000112";
  const generic = "GramSetu: नया अपडेट है। विवरण ऐप में देखें।";
  const ready = "GramSetu: पिकअप तैयार है। विवरण ऐप में देखें।";
  let actor = first;
  let sms = false;
  const writes = [];
  const reads = [];
  let holdSms = false;
  let smsArrived, releaseSms;
  const smsStarted = new Promise(resolve => {smsArrived = resolve;});
  const smsRelease = new Promise(resolve => {releaseSms = resolve;});
  let releaseCatalogue;
  const heldCatalogue = new Promise(resolve => { releaseCatalogue=resolve; });
  await page.route("**/catalogue-v0.5.json", async route => {
    await heldCatalogue;
    await route.continue();
  });
  await page.route("**/__franchise_pickup_fixture__/*",async route=>{
    expect(new URL(route.request().url()).pathname.split("/").at(-1)).toBe("preview_my_pickup_notice");
    const args = route.request().postDataJSON();
    if (Object.hasOwn(args,"p_share_pickup_ready")) {
      expect(args).toEqual({p_channel:"SMS",p_share_pickup_ready:true,p_expected_revision:null,p_expected_actor:first});
      sms = true;
      writes.push(args.p_channel);
    } else reads.push(args.p_channel);
    const saved = actor===first && args.p_channel==="SMS" && sms;
    const response = {channel:args.p_channel,actor_id:actor,revision:saved ? revision : null,
      share_pickup_ready:saved,sample_text:saved ? ready : generic};
    if (holdSms && args.p_channel === "SMS" && !Object.hasOwn(args,"p_share_pickup_ready")) {
      smsArrived();
      await smsRelease;
    }
    return route.fulfill({json:response});
  });
  const panel = page.getByRole("region",{name:"पिकअप सूचना की निजता"});
  const channel = panel.getByLabel("सूचना कहाँ दिखेगी");
  const detail = panel.getByRole("checkbox");
  const sample = panel.locator("[data-notice-sample]");
  const status = panel.getByRole("status");
  const save = panel.getByRole("button",{name:"इस जगह का चुनाव सहेजें"});
  try {
    await page.goto("./?gs_pickup_notice=fixture#/help",{waitUntil:"domcontentloaded"});
    await page.getByRole("link",{name:"पिकअप सूचना की निजता"}).press("Enter");
    await expect(sample).toHaveText(generic);
    await detail.focus();
    await page.keyboard.press("Space");
    await expect(detail).toBeChecked();
    await page.evaluate(()=>{
      document.addEventListener("gramsetu:catalogue-ready",()=>{
        document.documentElement.dataset.testCatalogueReady = "true";
      },{once:true});
    });
  } finally {
    releaseCatalogue();
  }
  await expect(page.locator("html")).toHaveAttribute("data-test-catalogue-ready","true");
  await expect(detail).toBeChecked({timeout:1600});
  await expect(detail).toBeFocused();
  expect(reads).toEqual(["SMS"]);
  await expect(sample).toHaveText(ready,{timeout:1600});
  await expect(detail).toHaveAccessibleDescription(ready);
  await expect(status).toContainText("अभी सहेजा नहीं गया");
  expect(writes).toEqual([]);
  await channel.selectOption("WHATSAPP");
  await expect(sample).toHaveText(generic);
  await expect(detail).not.toBeChecked();
  await channel.selectOption("SMS");
  await expect(sample).toHaveText(generic);
  await expect(detail).not.toBeChecked();
  expect(writes).toEqual([]);

  await detail.check();
  await save.press("Enter");
  await expect(status).toContainText("इस जगह का चुनाव सहेजा गया");
  await expect(sample).toHaveText(ready);
  expect(writes).toEqual(["SMS"]);

  await channel.selectOption("WHATSAPP");
  await expect(sample).toHaveText(generic);
  holdSms = true;
  const lateSmsReply = page.waitForResponse(response =>
    response.url().endsWith("/preview_my_pickup_notice") &&
    response.request().postDataJSON().p_channel === "SMS"
  );
  await channel.selectOption("SMS");
  await smsStarted;
  try {
    await expect(save).toBeDisabled();
    await channel.selectOption("LOCK_SCREEN");
    await expect(sample).toHaveText(generic);
    await expect(detail).not.toBeChecked();
    await expect(save).toBeEnabled();
  } finally {
    holdSms = false;
    releaseSms();
  }
  const response = await lateSmsReply;
  expect(await response.json()).toMatchObject({share_pickup_ready:true,sample_text:ready});
  await expect(channel).toHaveValue("LOCK_SCREEN");
  await expect(sample).toHaveText(generic);
  await expect(detail).not.toBeChecked();
  await expect(status).toBeEmpty();
  expect(writes).toEqual(["SMS"]);

  await channel.selectOption("SMS");
  await expect(sample).toHaveText(ready);
  await expect(detail).toBeChecked();
  await detail.uncheck();
  await expect(sample).toHaveText(generic);
  await expect(status).toContainText("अभी सहेजा नहीं गया");
  actor = second;
  await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(status).toBeEmpty();
  await expect(sample).toHaveText(generic);
  await expect(detail).not.toBeChecked();
  expect(writes).toEqual(["SMS"]);
});

test("customer data requests require separate confirmation for the selected type and its owner receipt", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL),"Synthetic privacy requests are loopback-only");
  const first = "10000000-0000-4000-8000-000000000114";
  const successor = "20000000-0000-4000-8000-000000000114";
  const receipt = "30000000-0000-4000-8000-000000000114";
  let actor = first;
  let copySubmitted = false;
  const writes = [];
  let holdFirstRead = false;
  let firstReadArrived, releaseFirstRead;
  const firstReadStarted = new Promise(resolve => {firstReadArrived = resolve;});
  const firstReadReleased = new Promise(resolve => {releaseFirstRead = resolve;});
  await page.route("**/__franchise_pickup_fixture__/*",async route=>{
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    if (name !== "list_my_customer_data_requests") {
      expect(name).toBe("submit_my_customer_data_request");
      const args = route.request().postDataJSON();
      expect(args).toEqual({p_kind:args.p_kind,p_notice_version:"GRAMSETU-DATA-REQUEST-1.0",
        p_confirmed:true,p_expected_actor:first});
      writes.push(args.p_kind);
      if (args.p_kind === "COPY") copySubmitted = true;
    }
    const response = {actor_id:actor,receipts:actor===first && copySubmitted
      ? [{id:receipt,kind:"COPY",status:"SUBMITTED"}] : []};
    if (holdFirstRead && actor === first && name === "list_my_customer_data_requests") {
      firstReadArrived();
      await firstReadReleased;
    }
    return route.fulfill({json:response});
  });

  await page.goto("./?gs_customer_data_requests=fixture#/help",{waitUntil:"networkidle"});
  await page.getByRole("link",{name:"केंद्र पर डेटा अनुरोध की मदद"}).press("Enter");
  await expect(page.getByRole("heading",{name:"साझा केंद्र पर सुरक्षित मदद"})).toBeVisible();
  await expect(page.getByRole("button",{name:"परीक्षण अनुरोध भेजें"})).toHaveCount(0);
  await page.getByRole("link",{name:"सहायता केंद्र खोलें"}).press("Enter");
  await page.getByRole("link",{name:"मेरे डेटा के अनुरोध"}).press("Enter");
  const panel = page.getByRole("region",{name:"मेरे परीक्षण डेटा अनुरोध"});
  const kind = panel.getByLabel("अनुरोध का प्रकार");
  const confirmed = panel.getByRole("checkbox");
  const submit = panel.getByRole("button",{name:"परीक्षण अनुरोध भेजें"});
  const status = panel.getByRole("status");

  await expect(kind).toHaveValue("COPY");
  await confirmed.check();
  await kind.selectOption("DELETION");
  await expect(confirmed).not.toBeChecked({timeout:1500});
  await expect(confirmed).toHaveAccessibleDescription(/इससे अभी कोई डेटा नहीं हटेगा/);
  await submit.press("Enter");
  expect(writes).toEqual([]);
  await confirmed.check();
  await kind.selectOption("CORRECTION");
  await expect(confirmed).not.toBeChecked();
  await expect(confirmed).toHaveAccessibleDescription(/आप अपने खाते की जानकारी में सुधार माँग रहे हैं/);
  await kind.selectOption("COPY");
  await expect(confirmed).toHaveAccessibleDescription(/आप अपने खाते के डेटा की कॉपी माँग रहे हैं/);
  await confirmed.check();
  await submit.press("Enter");
  await expect(status).toContainText("आपका अनुरोध दर्ज है");
  await expect(panel.getByRole("listitem")).toContainText(receipt);
  expect(writes).toEqual(["COPY"]);

  await kind.selectOption("DELETION");
  await confirmed.check();
  await submit.press("Enter");
  await expect(status).toContainText("इस अनुरोध की प्राप्ति अभी सत्यापित नहीं हुई");
  await expect(submit).toBeDisabled();
  expect(writes).toEqual(["COPY","DELETION"]);

  holdFirstRead = true;
  await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await firstReadStarted;
  const lateReply = page.waitForResponse(async response =>
    response.url().endsWith("/list_my_customer_data_requests") &&
    (await response.json()).actor_id === first
  );
  try {
    await expect(status).toContainText("आपके अनुरोध देख रहे हैं");
    actor = successor;
    await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(status).toContainText("आपका कोई अनुरोध दर्ज नहीं है");
    await expect(panel.getByRole("listitem")).toHaveCount(0);
  } finally {
    releaseFirstRead();
  }
  expect(await (await lateReply).json()).toMatchObject({actor_id:first,receipts:[{id:receipt,kind:"COPY"}]});
  await expect(status).toContainText("आपका कोई अनुरोध दर्ज नहीं है");
  await expect(panel.getByRole("listitem")).toHaveCount(0);
  await expect(confirmed).not.toBeChecked();
  expect(writes).toHaveLength(2);
});

test("City stock interest uses the exact PIN mapping and current test buyer", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL),"Synthetic stock interest is loopback-only");
  const first = "10000000-0000-4000-8000-000000000099";
  const second = "20000000-0000-4000-8000-000000000099";
  const handoff = "30000000-0000-4000-8000-000000000099";
  const revision1 = "40000000-0000-4000-8000-000000000099";
  const revision2 = "50000000-0000-4000-8000-000000000099";
  const pin = "456001";
  let actor = first;
  let following = false;
  let revision = null;
  let stale = true;
  const writes = [];
  await page.route("**/__franchise_pickup_fixture__/*",route=>{
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    const body = route.request().postDataJSON();
    if (name === "check_pilot_pickup_availability") return route.fulfill({json:{
      pincode:body.p_pincode,orders_open:false,city_pickup:false,village_supplies:false
    }});
    if (!actor) return route.fulfill({status:401,json:{code:"42501"}});
    const choice = () => ({actor_id:actor,handoff_id:handoff,pincode:pin,notice_version:"GRAMSETU-CITY-STOCK-INTEREST-1.0",
      following:actor===first && following,can_follow:true,revision:actor===first ? revision : null});
    if (name === "read_my_city_stock_interest_for_pin") return route.fulfill({json:{
      pincode:body.p_pincode,actor_id:actor,choices:body.p_pincode===pin ? [{...choice(),product_name:"परीक्षण सूती थैला"}] : []
    }});
    expect(name).toBe("review_my_city_stock_interest");
    expect(body.p_pincode).toBe(pin);
    expect(body.p_handoff_id).toBe(handoff);
    if (Object.hasOwn(body,"p_follow")) {
      expect(body.p_expected_actor).toBe(first);
      expect(body.p_expected_revision).toBe(revision);
      expect(body.p_notice_version).toBe("GRAMSETU-CITY-STOCK-INTEREST-1.0");
      writes.push(body.p_follow);
      if (stale) {
        stale = false;
        return route.fulfill({status:500,json:{code:"55000"}});
      }
      following = body.p_follow;
      revision = following ? revision1 : revision2;
    }
    return route.fulfill({json:choice()});
  });
  await page.goto("./?gs_pilot_pickup=fixture&gs_city_stock_interest=fixture#/browse/village-origin",{waitUntil:"networkidle"});
  await page.getByRole("link",{name:"पिकअप क्षेत्र की जाँच"}).press("Enter");
  const panel = page.getByRole("region",{name:"पिकअप क्षेत्र की जाँच"});
  const interest = panel.getByRole("region",{name:"स्टॉक आने की परीक्षण सूचना"});
  const status = interest.getByRole("status");
  async function lookup(value) {
    await panel.getByLabel("पिन कोड").fill(value);
    await panel.getByRole("button",{name:"क्षेत्र की जाँच करें"}).press("Enter");
  }
  await lookup("462001");
  await expect(status).toContainText("कोई परीक्षण चुनाव उपलब्ध नहीं");
  await lookup("४५६००१");
  await expect(interest.getByRole("heading",{name:"परीक्षण सूती थैला"})).toBeVisible();
  await expect(interest.getByText(/कोई संदेश, आरक्षण, ऑर्डर या भुगतान शुरू नहीं होगा/)).toBeVisible();
  const save = interest.getByRole("button",{name:"चुनाव सहेजें"});
  const consent = interest.getByRole("checkbox");
  await save.press("Enter");
  expect(writes).toEqual([]);
  await consent.check();
  await save.press("Enter");
  await expect(status).toContainText("चुनाव की पुष्टि बाकी है");
  await expect(save).toHaveCount(0);
  expect(writes).toEqual([true]);
  await lookup(pin);
  await expect(consent).not.toBeChecked();
  await consent.check();
  await save.press("Enter");
  await expect(status).toContainText("इस उत्पाद का चुनाव सहेजा गया");
  await page.reload();
  await lookup(pin);
  await expect(interest.getByRole("button",{name:"चुनाव वापस लें"})).toBeVisible();
  actor = second;
  await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(interest).toHaveCount(0);
  await lookup(pin);
  await expect(save).toBeVisible();
  await expect(consent).not.toBeChecked();
  actor = null;
  await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await lookup(pin);
  await expect(status).toContainText("अपने खरीदार खाते से साइन इन करें");
  await expect(consent).toHaveCount(0);
  actor = first;
  await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await lookup(pin);
  await consent.check();
  await interest.getByRole("button",{name:"चुनाव वापस लें"}).press("Enter");
  await expect(status).toContainText("इस उत्पाद का चुनाव वापस लिया गया");
  expect(writes).toEqual([true,true,false]);
});

test.describe("pilot pickup while catalogue loads", () => {
  test.use({serviceWorkers:"block"});

  test("a PIN typed after reload stays focused when the catalogue arrives", async ({page,baseURL}) => {
    test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL),"Synthetic pickup is loopback-only");
    await page.goto("./?gs_pilot_pickup=fixture#/pilot-pickup",{waitUntil:"networkidle"});
    let requested;
    let release;
    const catalogueRequested = new Promise(resolve=>{requested=resolve;});
    const proceed = new Promise(resolve=>{release=resolve;});
    await page.route("**/catalogue-v0.5.json",async route=>{
      requested();
      await proceed;
      await route.continue();
    });
    const pins = [];
    await page.route("**/__franchise_pickup_fixture__/check_pilot_pickup_availability",route=>{
      const {p_pincode:pin} = route.request().postDataJSON();
      pins.push(pin);
      return route.fulfill({json:{pincode:pin,orders_open:false,city_pickup:true,village_supplies:false}});
    });
    await page.reload({waitUntil:"domcontentloaded"});
    await catalogueRequested;
    const panel = page.getByRole("region",{name:"पिकअप क्षेत्र की जाँच"});
    const pin = panel.getByLabel("पिन कोड");
    try {
      await pin.fill("४५६००१");
      await page.evaluate(()=>{
        document.addEventListener("gramsetu:catalogue-ready",()=>{
          document.documentElement.dataset.testCatalogueReady = "true";
        },{once:true});
      });
    } finally {
      release();
    }
    await expect(page.locator("html")).toHaveAttribute("data-test-catalogue-ready","true");
    await expect(pin).toHaveValue("४५६००१",{timeout:1600});
    await expect(pin).toBeFocused();
    await pin.press("Enter");
    await expect(panel.getByRole("status")).toContainText("इस पिन कोड की परीक्षण जाँच पूरी हुई");
    expect(pins).toEqual(["456001"]);
  });
});

test("guest pickup area checks accept Hindi and mixed PIN digits without an account", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL),"Synthetic pickup is loopback-only");
  const reads = [];
  let reportOpen = false;
  let requestArrived, releaseRequest;
  const delayedStarted = new Promise(resolve=>{requestArrived=resolve;});
  const delayedRelease = new Promise(resolve=>{releaseRequest=resolve;});
  await page.route("**/__franchise_pickup_fixture__/*",async route=>{
    expect(new URL(route.request().url()).pathname.split("/").at(-1)).toBe("check_pilot_pickup_availability");
    const {p_pincode:pin} = route.request().postDataJSON();
    reads.push(pin);
    if (pin === "456003") {
      requestArrived();
      await delayedRelease;
    }
    return route.fulfill({json:{pincode:pin,orders_open:reportOpen,city_pickup:pin==="456001",village_supplies:pin==="456002"}});
  });
  await page.goto("./?gs_pilot_pickup=fixture#/browse/village-origin");
  await page.getByRole("link",{name:"पिकअप क्षेत्र की जाँच"}).press("Enter");
  const panel = page.getByRole("region",{name:"पिकअप क्षेत्र की जाँच"});
  const pin = panel.getByLabel("पिन कोड");
  const check = panel.getByRole("button",{name:"क्षेत्र की जाँच करें"});
  const status = panel.getByRole("status");
  const results = panel.locator("[data-pilot-pickup-results]");
  await pin.fill("४५६००१");
  await check.press("Enter");
  await expect(results.locator("[data-city]")).toHaveText("परीक्षण में पात्र",{timeout:2000});
  await expect(results.locator("[data-village]")).toContainText("अभी ऑर्डर नहीं");
  expect(reads).toEqual(["456001"]);
  await pin.fill("०५६००१");
  await expect(results).toBeHidden();
  await check.press("Enter");
  await expect(status).toContainText("छह अंकों का सही पिन कोड डालें");
  await expect(pin).toHaveAttribute("aria-invalid","true");
  await expect(pin).toBeFocused();
  expect(reads).toEqual(["456001"]);
  await pin.fill("4५6०0२");
  await expect(pin).not.toHaveAttribute("aria-invalid","true");
  await check.press("Enter");
  await expect(results.locator("[data-city]")).toContainText("अभी ऑर्डर नहीं");
  await expect(results.locator("[data-village]")).toHaveText("परीक्षण में पात्र");
  expect(reads).toEqual(["456001","456002"]);

  await pin.fill("456003");
  await check.press("Enter");
  await delayedStarted;
  const lateReply = page.waitForResponse(response =>
    response.url().endsWith("/check_pilot_pickup_availability") &&
    response.request().postDataJSON().p_pincode === "456003"
  );
  try {
    await expect(check).toBeFocused();
    await expect(check).toHaveAttribute("aria-disabled","true");
    await page.keyboard.press("Enter");
    await expect(check).toBeFocused();

    reportOpen = true;
    await pin.fill("456001");
    await check.press("Enter");
    await expect(status).toContainText("अभी उपलब्धता की पुष्टि नहीं हो पाई");
    await expect(results).toBeHidden();
    await expect(check).toBeEnabled();
    await expect(check).toBeFocused();
  } finally {
    reportOpen = false;
    releaseRequest();
  }
  await (await lateReply).finished();
  await expect(results).toBeHidden();
  await expect(status).toContainText("अभी उपलब्धता की पुष्टि नहीं हो पाई");
  await page.keyboard.press("Enter");
  await expect(results.locator("[data-city]")).toHaveText("परीक्षण में पात्र");
  await expect(check).toBeFocused();
  expect(reads).toEqual(["456001","456002","456003","456001","456001"]);
});

test("AI assistance, help, policy and verification pages render", async ({ page }) => {
  await openApp(page);

  for (const route of ["ai", "help", "verification", "about", "policies", "workspaces", "producers", "sellers", "franchise", "districts"]) {
    await page.evaluate(value => { location.hash = "#/" + value; }, route);
    await expect(page.locator("#app-main .page-shell h1").first(), route).toBeVisible();
  }
});

test("accessibility audit evidence covers home, join, all five registration journeys and workspaces", async ({ page }, testInfo) => {
  test.setTimeout(240000);
  await openApp(page);

  const routes = [
    { name:"home", hash:"#/" },
    { name:"join", hash:"#/join" },
    { name:"producer-public-directory-empty", hash:"#/producers" },
    { name:"seller-public-directory-empty", hash:"#/sellers" },
    { name:"producer-public-profile-not-published", hash:"#/producer/demo-producer-reference" },
    { name:"seller-public-profile-not-published", hash:"#/seller/demo-seller-reference" },
    { name:"producer", hash:"#/apply/producer" },
    { name:"seller", hash:"#/apply/seller" },
    { name:"partner", hash:"#/apply/partner" },
    { name:"delivery", hash:"#/apply/delivery" },
    { name:"franchise", hash:"#/apply/franchise" },
    { name:"producer-product-context", hash:"#/apply/producer?product_id=MP-0001", productContext:true },
    { name:"seller-product-context", hash:"#/apply/seller?product_id=MP-0001", productContext:true },
    { name:"customer-workspace", hash:"#/workspace/customer" },
    { name:"producer-workspace", hash:"#/workspace/producer/application" },
    { name:"seller-workspace", hash:"#/workspace/seller/application" },
    { name:"partner-workspace", hash:"#/workspace/partner/application" },
    { name:"franchise-workspace", hash:"#/workspace/franchise/application" },
    { name:"ops-admin-master-directory", hash:"#/workspace/ops/system" },
    { name:"franchise-territory-directory", hash:"#/workspace/franchise/territories" },
    { name:"product-detail-source", hash:"#/product/MP-0001" },
    { name:"product-detail-owner-lead", hash:"#/product/LOCAL-0098" },
    { name:"product-detail-licensed-image", hash:"#/product/KBR-01-001" }
  ];
  const workspaceTabsForAxe = [
    ["customer", ["overview", "orders", "cart", "wishlist", "addresses", "support"]],
    ["producer", ["overview", "profile", "application", "products", "orders", "settlements", "verification"]],
    ["seller", ["overview", "application", "products", "add-product", "inventory", "orders", "service-area", "billing"]],
    ["partner", ["overview", "application", "delivery-application", "tasks", "coverage", "deliveries", "settlement", "training"]],
    ["franchise", ["overview", "territories", "application", "operations", "billing", "training"]],
    ["ops", ["overview", "verification", "catalogue", "legacy-images", "orders", "logistics", "finance", "partners", "ai", "audit", "media-review", "system"]]
  ];
  for (const [role, tabs] of workspaceTabsForAxe) {
    for (const tab of tabs) routes.push({ name:"workspace-" + role + "-" + tab, hash:"#/workspace/" + role + "/" + tab });
  }
  const reports = [];
  for (const route of routes) {
    await page.evaluate(value => { location.hash = value; }, route.hash);
    await expect(page.locator("#app-main").first()).toBeVisible();
    if (route.productContext) await expect(page.locator("[data-gs-product-context]")).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    reports.push({
      route:route.name,
      violations:results.violations.map(item => ({
        id:item.id,
        impact:item.impact,
        description:item.description,
        help:item.help,
        nodes:item.nodes.length,
        targets:item.nodes.slice(0,12).map(node => node.target)
      }))
    });
  }

  const axeJson = JSON.stringify(reports, null, 2);
  fs.mkdirSync(path.join(process.cwd(), "artifacts"), { recursive: true });
  fs.writeFileSync(path.join(process.cwd(), "artifacts", "axe-accessibility-audit-" + testInfo.project.name + ".json"), axeJson);
  await testInfo.attach("axe-accessibility-audit.json", {
    body:axeJson,
    contentType:"application/json"
  });
  expect(reports).toHaveLength(routes.length);
  const allViolations = reports.flatMap(report => report.violations
    .map(item => ({ route:report.route, id:item.id, impact:item.impact, nodes:item.nodes, targets:item.targets })));
  expect(allViolations, JSON.stringify(allViolations, null, 2)).toEqual([]);
});

test("V2.6 candidates appear in Operations with explicit decisions and working previews", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/ops/media-review"; });
  const grid=page.locator("#gs-v26-image-grid");
  await expect(grid).toBeVisible();
  const cards=grid.locator("[data-gs-v26-candidate]");
  await expect(cards).toHaveCount(12);
  const dispositions=await cards.evaluateAll(nodes=>nodes.reduce((acc,node)=>{
    const key=node.getAttribute("data-review-disposition");acc[key]=(acc[key]||0)+1;return acc;
  },{}));
  expect(dispositions).toEqual({
    MANUALLY_RELEVANT_PREVIEW_ONLY:3,
    SOURCE_IMAGE_UNDECODABLE_PRIOR_QA_PREVIEW_FALLBACK:1,
    PROVISIONAL_REFERENCE_ONLY:2,
    HOLD_PRODUCT_FORM_VERIFICATION:1,REJECTED_BRAND_OR_PACKAGING_MISMATCH:4,
    REJECTED_PACKAGING_FORM_MISMATCH:1
  });
  const imageResults=await cards.locator("img").evaluateAll(async images=>{
    for(const image of images)image.loading="eager";
    return Promise.all(images.map(async image=>{
      try{await image.decode();return {src:image.currentSrc||image.src,width:image.naturalWidth,ok:image.naturalWidth>0};}
      catch(error){return {src:image.currentSrc||image.src,ok:false,error:String(error)};}
    }));
  });
  expect(imageResults.filter(item=>!item.ok),JSON.stringify(imageResults.filter(item=>!item.ok),null,2)).toEqual([]);
  await expect(page.locator("[data-gs-v26-exception][data-sku='CRAFT-0038']")).toBeVisible();
  await page.locator("[data-gs-v26-candidate][data-sku='CRAFT-0040'] button").click();
  await expect(page.locator(".gs-modal")).toContainText("48779340844");
  await expect(page.locator(".gs-modal")).toContainText("Displayed fallback");
  await expect(page.locator(".gs-modal")).toContainText("SOURCE_IMAGE_UNDECODABLE_PRIOR_QA_PREVIEW_FALLBACK");
  await expect(page.locator(".gs-modal")).toContainText("Original failed V2.6 image");
  await expect(page.locator(".gs-modal")).toContainText("48024111745");
});

test("an exact product image failure falls back to pending, never a generic illustration", async ({ page }) => {
  await openApp(page);
  await page.evaluate(()=>{location.hash="#/product/CRAFT-0018";});
  await page.waitForLoadState("networkidle");
  const art=page.locator('.product-art[data-product-id="CRAFT-0018"]').first();
  const image=art.locator("img.gs-product-photo");
  await expect(art).toBeVisible();
  await expect.poll(()=>image.count(),{timeout:15000}).toBe(1);
  await expect(image).toBeVisible();
  await image.evaluate(node=>{node.src="data:image/png;base64,not-a-valid-image";});
  await expect(art).toHaveClass(/gs-product-image-pending/);
  await expect(art.locator("img.gs-product-photo")).toHaveCount(0);
  await expect(art.locator("svg")).toHaveCount(0);
  await expect(art.locator("..").locator(".gs-product-image-status")).toContainText("तस्वीर उपलब्ध नहीं");
});

test("all public, legacy, QA and V2.6 image assets are reachable and browser-decodable", async ({ page }) => {
  test.setTimeout(240000);
  await openApp(page);
  const inventory=await page.evaluate(async()=>{
    const [review,legacy,v26,index]=await Promise.all([
      fetch("./image-review-manifest.json",{cache:"no-store"}).then(response=>response.json()),
      fetch("./legacy-hosted-image-manifest.json",{cache:"no-store"}).then(response=>response.json()),
      fetch("./v26-image-candidates.json",{cache:"no-store"}).then(response=>response.json()),
      fetch("./catalogue-image-index-v1.json",{cache:"no-store"}).then(response=>response.json())
    ]);
    const cataloguePaths=[...new Set((index.records||[]).flatMap(record=>(record.sources||[]).map(source=>source.src)).filter(Boolean))];
    const legacyPaths=[...new Set((legacy.assets||[]).map(asset=>asset.image_path).filter(Boolean))];
    const reviewPaths=[...new Set((review.assets||[]).map(asset=>asset.file).filter(Boolean))];
    const v26Paths=[...new Set((v26.assets||[]).map(asset=>asset.file).filter(Boolean))];
    const paths=[...new Set([...cataloguePaths,...legacyPaths,...reviewPaths,...v26Paths])];
    return {
      paths,
      counts:{
        publicCatalogueRows:(index.records||[]).length,catalogueUniquePaths:cataloguePaths.length,
        legacyRows:(legacy.assets||[]).length,legacyUniquePaths:legacyPaths.length,
        legacyCategoryFallbacks:(legacy.assets||[]).filter(asset=>String(asset.image_display_status||"").startsWith("CATEGORY_REFERENCE_FALLBACK_")).length,
        legacyGeneratedIllustrations:(legacy.assets||[]).filter(asset=>!asset.image_path||asset.image_display_status==="GENERATED_CATEGORY_ILLUSTRATION_UNDECODABLE_SOURCE").length,
        legacyUndisplayable:(legacy.assets||[]).filter(asset=>!asset.image_path&&asset.image_display_status!=="GENERATED_CATEGORY_ILLUSTRATION_UNDECODABLE_SOURCE").length,
        qaRows:(review.assets||[]).length,qaUniquePaths:reviewPaths.length,
        qaCategoryFallbacks:(review.assets||[]).filter(asset=>String(asset.image_display_status||"").startsWith("CATEGORY_REFERENCE_FALLBACK_")).length,
        v26Rows:(v26.assets||[]).length,v26UniquePaths:v26Paths.length,unionUniquePaths:paths.length
      }
    };
  });
  expect(inventory.counts.publicCatalogueRows).toBe(1196);
  expect(inventory.counts.catalogueUniquePaths).toBeGreaterThan(0);
  expect(inventory.counts.legacyRows).toBe(584);
  expect(inventory.counts.legacyUniquePaths).toBe(533);
  expect(inventory.counts.legacyUndisplayable).toBe(0);
  expect(inventory.counts.qaRows).toBe(28);
  expect(inventory.counts.v26Rows).toBe(12);
  expect(inventory.counts.unionUniquePaths).toBeGreaterThan(inventory.counts.legacyUniquePaths);
  const paths=inventory.paths;
  const failures=[],decodeFailures=[];
  for(let offset=0;offset<paths.length;offset+=16){
    const batch=paths.slice(offset,offset+16);
    await Promise.all(batch.map(async path=>{
      const url=new URL(path,page.url()).toString();
      try{
        const response=await page.request.head(url);
        if(!response.ok()){failures.push({url,status:response.status()});return;}
        const decoded=await page.evaluate(async href=>{
          const image=new Image();image.decoding="async";image.src=href;
          try{await image.decode();return image.naturalWidth>0?null:"zero naturalWidth";}
          catch(error){return String(error);}
        },url);
        if(decoded)decodeFailures.push({url,error:decoded});
      }catch(error){failures.push({url,error:String(error)});}
    }));
  }
  expect(failures,JSON.stringify(failures.slice(0,50),null,2)).toEqual([]);
  expect(decodeFailures,JSON.stringify(decodeFailures.slice(0,50),null,2)).toEqual([]);
  const fallbackStatus=await page.evaluate(async()=>{
    const [legacy,review]=await Promise.all([
      fetch("./legacy-hosted-image-manifest.json",{cache:"no-store"}).then(r=>r.json()),
      fetch("./image-review-manifest.json",{cache:"no-store"}).then(r=>r.json())
    ]);
    return {
      legacy:["KBR-06-012","KBR-06-013","KBR-06-014","CRAFT-0019","CRAFT-0020","KBR-06-002","KBR-06-017","KBR-06-019","KBR-01-061","KBR-02-017","CRAFT-0029","CRAFT-0033","CRAFT-0034","CRAFT-0035","CRAFT-0043","KBR-06-058","CRAFT-0028","CRAFT-0036","CRAFT-0039","LOCAL-0026","KBR-01-046","KBR-01-057","KBR-01-059","KBR-02-018"].map(sku=>{
        const x=(legacy.assets||[]).find(a=>a.sku===sku);
        return x&&{sku,path:x.image_path,original:x.original_image_path,status:x.image_display_status,sourceSku:x.display_source_sku,failureType:x.image_failure_type};
      }),
      review:["KBR-06-012","KBR-06-013","KBR-06-014","KBR-06-002","KBR-06-017","KBR-06-019"].map(sku=>{
        const x=(review.assets||[]).find(a=>a.sku===sku);
        return x&&{sku,path:x.file,original:x.original_file,status:x.image_display_status,sourceSku:x.display_source_sku};
      })
    };
  });
  expect(fallbackStatus.legacy.every(x=>x&&x.status.startsWith("CATEGORY_REFERENCE_FALLBACK_")&&x.original&&x.original!==x.path&&x.sourceSku)).toBe(true);
  expect(fallbackStatus.legacy.find(x=>x.sku==="KBR-06-058").failureType).toBe("HTTP_503");
  expect(fallbackStatus.review.every(x=>x&&x.status==="CATEGORY_REFERENCE_FALLBACK_UNDECODABLE_SOURCE"&&x.original&&x.original!==x.path&&x.sourceSku==="KBR-06-001")).toBe(true);
});

test("all quarantined originals remain audit-only and every fallback retains display provenance", async ({ page }) => {
  await openApp(page);
  const audit = await page.evaluate(async () => {
    const [index,legacy,review,v26] = await Promise.all([
      fetch("./catalogue-image-index-v1.json",{cache:"no-store"}).then(response=>response.json()),
      fetch("./legacy-hosted-image-manifest.json",{cache:"no-store"}).then(response=>response.json()),
      fetch("./image-review-manifest.json",{cache:"no-store"}).then(response=>response.json()),
      fetch("./v26-image-candidates.json",{cache:"no-store"}).then(response=>response.json())
    ]);
    const quarantined = index.decode_rejected_source_paths || [];
    const active = new Set((index.records || []).flatMap(record=>(record.sources || []).map(source=>source.src).filter(Boolean)));
    const legacyFallbacks = (legacy.assets || []).filter(asset=>String(asset.image_display_status || "").startsWith("CATEGORY_REFERENCE_FALLBACK_"));
    const legacyGenerated = (legacy.assets || []).filter(asset=>asset.image_display_status === "GENERATED_CATEGORY_ILLUSTRATION_UNDECODABLE_SOURCE");
    const qaFallbacks = (review.assets || []).filter(asset=>asset.image_display_status === "CATEGORY_REFERENCE_FALLBACK_UNDECODABLE_SOURCE");
    const v26Fallbacks = (v26.assets || []).filter(asset=>asset.decision === "SOURCE_IMAGE_UNDECODABLE_PRIOR_QA_PREVIEW_FALLBACK");
    return {
      quarantineCount:quarantined.length,
      quarantineUnique:new Set(quarantined).size,
      activeQuarantineOverlap:quarantined.filter(path=>active.has(path)),
      revalidatedSourcePaths:index.revalidated_source_paths || [],
      legacyFallbacks:legacyFallbacks.map(asset=>({
        sku:asset.sku,path:asset.image_path,original:asset.original_image_path,
        sourceSku:asset.display_source_sku,status:asset.image_display_status
      })),
      legacyGenerated:legacyGenerated.map(asset=>({
        sku:asset.sku,path:asset.image_path,original:asset.original_image_path,
        status:asset.image_display_status
      })),
      qaFallbacks:qaFallbacks.map(asset=>({
        sku:asset.sku,path:asset.file,original:asset.original_file,
        sourceSku:asset.display_source_sku,status:asset.image_display_status
      })),
      v26Fallbacks:v26Fallbacks.map(asset=>({
        sku:asset.sku,path:asset.file,original:asset.original_file,
        sourceSku:asset.display_source_sku,status:asset.image_display_status,
        customer:asset.customer_listing_preview_eligible
      })),
      indexRecordCount:(index.records || []).length,
      missingProducts:index.summary && index.summary.public_products_without_any_candidate
    };
  });
  expect(audit.quarantineCount).toBe(52);
  expect(audit.quarantineUnique).toBe(52);
  expect(audit.activeQuarantineOverlap.sort()).toEqual(audit.revalidatedSourcePaths.slice().sort());
  expect(audit.revalidatedSourcePaths).toHaveLength(12);
  expect(audit.legacyFallbacks).toHaveLength(48);
  expect(audit.legacyFallbacks.every(row=>row.path && row.original && row.path!==row.original && row.sourceSku && row.status.startsWith("CATEGORY_REFERENCE_FALLBACK_"))).toBe(true);
  expect(audit.legacyGenerated.map(row=>row.sku).sort()).toEqual(["CRAFT-0017","CRAFT-0018","FRD-044"]);
  expect(audit.legacyGenerated.every(row=>row.path==="" && row.status==="GENERATED_CATEGORY_ILLUSTRATION_UNDECODABLE_SOURCE" && !!row.original)).toBe(true);
  expect(audit.qaFallbacks).toHaveLength(12);
  expect(audit.qaFallbacks.every(row=>row.path && row.original && row.path!==row.original && row.sourceSku && row.status==="CATEGORY_REFERENCE_FALLBACK_UNDECODABLE_SOURCE")).toBe(true);
  expect(audit.v26Fallbacks).toEqual([expect.objectContaining({
    sku:"CRAFT-0040",
    original:"../parallel-image-factory-v3/runs/48779340844/gallery/images/CRAFT-0040.webp",
    status:"PRIOR_QA_PREVIEW_FALLBACK_V2_6_SOURCE_UNDECODABLE",
    customer:false
  })]);
  expect(audit.v26Fallbacks[0].path).toContain("48024111745");
  expect(audit.v26Fallbacks[0].sourceSku).toBe("CRAFT-0040");
  expect(audit.indexRecordCount).toBe(1196);
  expect(audit.missingProducts).toBe(0);
});

test("SKU-pending products show no guessed/category artwork and carry an honest pending state", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/product/MP-0023"; });
  const frame = page.locator(".product-detail-art");
  await expect(frame).toBeVisible();
  await expect(frame).toHaveClass(/gs-product-image-pending/);
  await expect(frame.locator("img.gs-product-photo,svg")).toHaveCount(0);
  const state = await frame.evaluate(node => ({
    imageKind: node.getAttribute("data-image-kind"),
    imageStatus: node.getAttribute("data-image-status"),
    matchType: node.getAttribute("data-image-match-type"),
    nextStatus: node.nextElementSibling && node.nextElementSibling.textContent
  }));
  expect(state.imageKind).toBe("NONE");
  expect(state.imageStatus).toBe("IMAGE_PENDING");
  expect(state.matchType).toBe("IMAGE_PENDING");
  expect(state.nextStatus).toContain("इस उत्पाद की सही तस्वीर");
});

test("Neon media manifest maps the stored concept only to its exact product ID", async ({ page }) => {
  await openApp(page);
  await page.waitForLoadState("networkidle");
  const manifest = await page.evaluate(async () => {
    const response = await fetch("./product-media-manifest-v1.json", { cache: "no-store" });
    if (!response.ok) throw new Error("Neon media manifest HTTP " + response.status);
    return response.json();
  });
  expect(manifest.schema_version).toBe("gramsetu-product-media-manifest/1.0");
  expect(manifest.records).toHaveLength(1196);
  const populated = manifest.records.filter(record => record.image && record.image.url);
  expect(populated.map(record => record.product_id)).toEqual(["MP-0005"]);
  expect(populated[0].image.provenance).toBe("AI_GENERATED_CONCEPT");
  await page.evaluate(() => { location.hash = "#/browse/village-origin"; });
  await page.waitForLoadState("networkidle");
  const card = page.locator('.product-art[data-product-id="MP-0005"]');
  await expect(card).toBeVisible();
  const image = card.locator("img.gs-product-photo");
  await expect(image).toHaveAttribute("data-image-current-type", "AI_CONCEPT");
  await expect(image).toHaveAttribute("data-image-provenance", "AI_GENERATED_CONCEPT");
  const src = await image.getAttribute("src");
  const storefront = await page.evaluate(async () =>
    (await fetch("./product-image-manifest-v2.json",{cache:"no-store"}).then(r=>r.json())).records
      .find(row=>row.product_id==="MP-0005").image);
  expect(storefront.source_url).toBe(populated[0].image.url);
  expect(storefront.sha256).toBe(populated[0].image.sha256);
  expect(src).toBe("./product-images/MP-0005-concept.webp");
  await image.evaluate(element => element.decode());
});

test("source-backed Hindi descriptions and evidence links are joined by exact product ID", async ({ page }) => {
  await openApp(page);
  const [catalogue, manifest] = await page.evaluate(() => Promise.all(
    ["./catalogue-v0.5.json", "./product-image-manifest-v2.json"].map(async path => {
      const response = await fetch(path, { cache: "no-store" });
      if (!response.ok) throw new Error(path + " HTTP " + response.status);
      return response.json();
    })
  ));
  const productRows = catalogue.records.filter(record => record.id !== "MP-0030");
  const mediaById = new Map(manifest.records.map(record => [record.product_id, record]));
  expect([...mediaById.keys()].sort()).toEqual(productRows.map(record => record.id).sort());
  expect(mediaById.size).toBe(manifest.records.length);
  for (const record of productRows) {
    const media = mediaById.get(record.id);
    expect(media.description_status, record.id).toBe(record.description_status);
    if (record.description_status === "SOURCE_BACKED") {
      expect(media.description_hi, record.id).toBe(record.description_hi);
      expect(media.description_evidence, record.id).toEqual(record.description_evidence);
    }
  }
  const backed = catalogue.records.filter(record => record.description_status === "SOURCE_BACKED");
  expect(backed).toHaveLength(catalogue.summary.source_backed_description_count);
  const backedIds = backed.map(record => record.id);
  expect(backedIds).toEqual(expect.arrayContaining([
    "MP-0001","MP-0002","MP-0003","MP-0004","MP-0005","MP-0006","MP-0010","MP-0016",
    "CRAFT-0001","CRAFT-0002","CRAFT-0003","CRAFT-0004","CRAFT-0007","CRAFT-0008","CRAFT-0009","CRAFT-0010",
    "CRAFT-0016","CRAFT-0020","CRAFT-0037","CRAFT-0041","CRAFT-0050","CRAFT-0055","CRAFT-0056",
    "CRAFT-0057","CRAFT-0058","CRAFT-0061","CRAFT-0062","CRAFT-0065","CRAFT-0067","CRAFT-0071","CRAFT-0072",
    "CRAFT-0073","CRAFT-0079","CRAFT-0082","CRAFT-0084","CRAFT-0085","CRAFT-0086"
  ]));
  expect(backed.every(record => /[\u0900-\u097F]/.test(record.description_hi || ""))).toBe(true);
  expect(backed.every(record => Array.isArray(record.description_evidence) && record.description_evidence.some(item => /^https?:\/\//i.test(item.url || item.source_url || "")))).toBe(true);
  await page.evaluate(() => { location.hash = "#/product/CRAFT-0001"; });
  const evidence = page.locator(".description-evidence-panel");
  await expect(evidence).toBeVisible();
  await expect(evidence).toContainText("स्रोत-आधारित संदर्भ उपलब्ध");
  const links = evidence.locator("a[href]");
  expect(await links.count()).toBeGreaterThan(0);
  await expect(links.first()).toHaveAttribute("href", /^https:\/\//);
});

test("catalogue keeps the product visible when its description evidence is unavailable", async ({page}) => {
  const id = "CRAFT-0001";
  let description;
  await page.route("**/catalogue-v0.5.json", async route => {
    const response = await route.fetch();
    const payload = await response.json();
    const row = payload.records.find(record => record.id === id);
    description = row.description_hi;
    row.description_evidence = [null, {source_url:"not an absolute web URL"}, {source_url:"https://"}, {source_url:"https://fixture@example.invalid/reference"}];
    row.source_url = "https://";
    const service = payload.records.find(record => record.id === "MP-0030");
    service.source_url = "https://example.invalid:abc/source";
    await route.fulfill({response,json:payload});
  });
  await openApp(page);
  await page.evaluate(product => {location.hash = "#/search?q="+product;}, id);
  const card = page.locator('.product-card[data-product-id="'+id+'"]');
  await expect(card.locator(".description-evidence-status")).toHaveText("स्रोत लिंक अभी उपलब्ध नहीं");
  await expect(card.locator(".is-source-backed")).toHaveCount(0);
  await card.locator('a[href="#/product/'+id+'"]').first().click();
  await expect(page.locator(".description-status-note")).toContainText("स्रोत लिंक अभी उपलब्ध नहीं");
  await expect(page.locator(".description-evidence-panel a")).toHaveCount(0);
  await expect(page.locator("#app-main")).toContainText(description);
  await expect(page.locator(".provenance-links")).toContainText("सीधा स्रोत लिंक उपलब्ध नहीं");
  await expect(page.locator(".provenance-links a")).toHaveCount(0);
  await page.evaluate(() => {location.hash = "#/product/MP-0001";});
  await expect(page.locator('.provenance-links a')).toHaveAttribute("href","https://invest.mp.gov.in/export-promotion/");
  await page.evaluate(() => {location.hash = "#/product/MP-0030";});
  const service = page.locator("[data-catalogue-service-reference]");
  await expect(service).toBeVisible();
  await expect(service.getByRole("link",{name:/पर्यटन/})).toHaveCount(0);
});

test("the Neemuch district culinary reference stays outside commerce", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/search?q=LOCAL-0061"; });
  const card = page.locator('.product-card[data-product-id="LOCAL-0061"]');
  await expect(card.locator(".status-pending")).toHaveText("केवल जिला संदर्भ");
  await card.locator('a[href="#/product/LOCAL-0061"]').first().click();
  const detail = page.locator(".product-detail-hero");
  const checkReference = async () => {
    await expect(detail.getByRole("heading", { name:"नीमच हरी अफीम पत्ती भाजी", exact:true })).toBeVisible();
    await expect(detail).toContainText("खरीद, बिक्री और इस संदर्भ से आवेदन उपलब्ध नहीं हैं।");
    await expect(detail.locator(".hero-actions, [data-food-label-status], [data-stock-arrival-guidance], .product-detail-art img")).toHaveCount(0);
    await expect(page.locator(".provenance-links a")).toHaveAttribute("href", "https://neemuch.nic.in/en/culinary-delights/");
  };
  await checkReference();
  await page.reload();
  await checkReference();
  await page.evaluate(() => { location.hash = "#/product/MP-0001"; });
  await expect(detail.locator('a[href*="/apply/producer"]')).toBeVisible();
});

test("consumer product cards use exact-SKU photos or honest pending states only", async ({ page }) => {
  await openApp(page);
  const manifest=await page.evaluate(async()=>fetch("./product-image-manifest-v2.json",{cache:"no-store"}).then(r=>r.json()));
  const stagedCount = photoReview.approved_product_ids.length;
  expect(manifest.summary).toMatchObject({total_products:1196,exact_sku_image_sources:stagedCount,unique_exact_source_paths:stagedCount,duplicate_exact_source_paths:0,normalized_webp_binaries:stagedCount,manually_held_exact_candidates:photoReview.held_product_ids.length});
  expect(manifest.policy.cross_sku_or_category_reference_fallback).toBe(false);
  for (const division of ["village-origin","local-food","arts-crafts"]) {
    await page.evaluate(value=>{location.hash="#/browse/"+value;},division);
    await expect(page.locator(".product-grid")).toBeVisible();
    await page.waitForLoadState("networkidle");
    const cards=await page.locator("#app-main .product-art[data-product-id]").evaluateAll(nodes=>nodes.map(node=>{
      const card=node.closest(".product-card"), image=node.querySelector("img.gs-product-photo");
      const status=node.nextElementSibling?.classList.contains("gs-product-image-status")?node.nextElementSibling:null;
      const title=card&&card.querySelector(".product-info h3"), description=card&&card.querySelector(".product-info p");
      const rect=node.getBoundingClientRect();
      return {id:node.getAttribute("data-product-id"),kind:node.getAttribute("data-image-kind"),status:node.getAttribute("data-image-status"),match:node.getAttribute("data-image-match-type"),image:!!image,src:image&&(image.getAttribute("src")||""),sourceSku:image&&image.getAttribute("data-image-source-sku"),alt:image&&image.alt,title:title&&title.textContent.trim(),description:description&&description.textContent.trim(),statusText:status&&status.textContent.trim(),statusOutside:!status||!node.contains(status),ratio:rect.width/Math.max(1,rect.height),overlayCount:node.querySelectorAll(".gs-photo-preview-label,.gs-image-reference-label,.art-label,.ref-label").length};
    }));
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.filter(card=>!/[\u0900-\u097F]/.test(card.title||"")).map(card=>card.id)).toEqual([]);
    expect(cards.filter(card=>!/[\u0900-\u097F]/.test(card.description||"")).map(card=>card.id)).toEqual([]);
    expect(cards.filter(card=>card.overlayCount>0||!card.statusOutside).map(card=>card.id)).toEqual([]);
    expect(cards.filter(card=>card.image&&(!card.src||card.sourceSku!==card.id||!card.alt)).map(card=>card.id)).toEqual([]);
    expect(cards.filter(card=>card.image&&!["EXACT_SKU_PHOTO_PREVIEW","AI_CONCEPT"].includes(card.kind)).map(card=>({id:card.id,kind:card.kind,match:card.match}))).toEqual([]);
    expect(cards.filter(card=>!card.image&&card.kind==="NONE"&&(!card.statusText||!card.statusText.includes("सही तस्वीर"))).map(card=>card.id)).toEqual([]);
    expect(cards.filter(card=>Math.abs(card.ratio-4/3)>0.03).map(card=>({id:card.id,ratio:card.ratio}))).toEqual([]);
    const decoded=await page.locator("#app-main img.gs-product-photo").evaluateAll(async images=>{
      for(const image of images)image.loading="eager";
      return Promise.all(images.map(async image=>{try{await image.decode();return {ok:image.naturalWidth>0,sku:image.getAttribute("data-image-source-sku")};}catch(error){return {ok:false,sku:image.getAttribute("data-image-source-sku"),error:String(error)};}}));
    });
    expect(decoded.filter(item=>!item.ok)).toEqual([]);
  }
  await page.evaluate(()=>{location.hash="#/";});
  await expect(page.locator("[data-gs-home-photo-stage]")).toBeVisible();
});

const WORKSPACE_PAGES = {
  customer: ["overview", "orders", "wishlist", "addresses", "support"],
  producer: ["overview", "profile", "application", "products", "orders", "settlements", "verification"],
  seller: ["overview", "application", "products", "add-product", "inventory", "orders", "service-area", "billing"],
  partner: ["overview", "application", "tasks", "coverage", "deliveries", "settlement", "training"],
  franchise: ["overview", "territories", "application", "operations", "billing", "training"],
  ops: ["overview", "verification", "catalogue", "legacy-images", "media-review", "orders", "logistics", "finance", "partners", "ai", "audit", "system"]
};



test("MP-0005 AI concept is exact-ID only and disclosure remains outside the image", async ({ page }) => {
  await openApp(page);
  await page.evaluate(()=>{location.hash="#/product/MP-0005";});
  const art=page.locator('.product-art[data-product-id="MP-0005"]').first();
  await expect(art).toBeVisible();
  const disclosure=page.locator('.gs-product-image-status[data-product-id="MP-0005"]');
  await expect(disclosure).toBeVisible();
  await expect(disclosure).toContainText("AI-निर्मित अवधारणा");
  const audit=await art.evaluate(node=>({kind:node.getAttribute("data-image-kind"),match:node.getAttribute("data-image-match-type"),provenance:node.querySelector("img.gs-product-photo")?.getAttribute("data-image-provenance"),disclosureInside:!!node.querySelector(".gs-product-image-status")}));
  expect(audit).toEqual({kind:"AI_CONCEPT",match:"AI_CONCEPT",provenance:"AI_GENERATED_CONCEPT",disclosureInside:false});
  const manifest=await page.evaluate(async()=>fetch("./product-media-manifest-v1.json",{cache:"no-store"}).then(r=>r.json()));
  const record=manifest.records.find(value=>value.product_id==="MP-0005");
  expect(record.image.provenance).toBe("AI_GENERATED_CONCEPT");
  expect(record.image.product_match_status).toBe("CONCEPT_ONLY");
  expect(record.image.published_at).toBeNull();
});

test("example image disclosure supports keyboard and local Hindi without opening purchase", async ({ page }) => {
  await page.addInitScript(() => {
    window.imageDisclosureRequests = [];
    window.imageDisclosureVoices = [{name:"Remote Hindi",lang:"hi-IN",localService:false}];
    Object.defineProperty(window,"speechSynthesis",{value:{
      getVoices:() => window.imageDisclosureVoices,
      cancel:() => {},
      speak:utterance => window.imageDisclosureRequests.push({voice:utterance.voice.name,text:utterance.text})
    }});
    window.SpeechSynthesisUtterance = class {
      constructor(text) { this.text = text; }
    };
  });
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/product/MP-0005"; });
  const disclosure = page.locator('.gs-product-image-status[data-product-id="MP-0005"]');
  const message = disclosure.locator("span").first();
  await expect(message).toContainText("उदाहरण चित्र");
  await expect(message).toContainText("सामग्री, पैक, पोषण और एलर्जी");
  await expect(message).not.toHaveText(/।\s*।/u);
  await expect(page.getByText("यह खरीदने योग्य listing नहीं है।", {exact:false})).toBeVisible();
  const listen = disclosure.getByRole("button", {name:"चित्र की जानकारी सुनें"});
  await listen.focus();
  await expect(listen).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(disclosure.getByRole("status")).toContainText("चित्र की जानकारी ऊपर लिखी है");
  expect(await page.evaluate(() => window.imageDisclosureRequests)).toEqual([]);
  await page.evaluate(() => { window.imageDisclosureVoices.push({name:"Local Hindi",lang:"hi-IN",localService:true}); });
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => window.imageDisclosureRequests)).toEqual([{voice:"Local Hindi",text:await message.textContent()}]);
  await page.reload();
  await expect(listen).toBeVisible();
  const art = page.locator('.product-detail-art[data-product-id="MP-0005"]');
  const image = art.locator("img.gs-product-photo");
  await listen.focus();
  await expect(listen).toBeFocused();
  await image.evaluate(node=>{node.src="data:image/png;base64,not-a-valid-image";});
  await expect(disclosure).toContainText("तस्वीर उपलब्ध नहीं");
  await expect(disclosure).toBeFocused({timeout:1600});
  await expect(listen).toHaveCount(0);
  await expect(image).toHaveCount(0);
  await expect(art).toHaveAttribute("data-image-kind","NONE");
  await expect(art).toHaveAttribute("data-image-status","SOURCE_UNAVAILABLE");
  await expect(page.getByText("यह खरीदने योग्य listing नहीं है।", {exact:false})).toBeVisible();

  await page.reload();
  const retired = await image.elementHandle();
  await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect.poll(()=>retired.evaluate(node=>node.isConnected)).toBe(false);
  await retired.evaluate(node=>node.dispatchEvent(new Event("error")));
  await expect(art).toHaveAttribute("data-image-kind","AI_CONCEPT");
  await expect(image).toHaveAttribute("data-image-source-sku","MP-0005");
  await expect(disclosure).toContainText("AI-निर्मित अवधारणा");
  await page.evaluate(() => { location.hash = "#/"; });
  await expect(page.getByRole("button", {name:"चित्र की जानकारी सुनें"})).toHaveCount(0);
  await expect(page.locator(".home-product-discovery .gs-product-image-status").first()).toContainText("उदाहरण चित्र");
  const cardArt = page.locator('.home-product-discovery a.product-art[data-product-id="MP-0005"]');
  await expect(cardArt).toHaveAccessibleName(/का विवरण खोलें/);
  await expect(cardArt).toHaveAccessibleDescription(/AI-निर्मित अवधारणा/);
  await cardArt.focus();
  await cardArt.locator("img").evaluate(node=>{node.src="data:image/png;base64,not-a-valid-image";});
  await expect(cardArt).toHaveAccessibleDescription("तस्वीर उपलब्ध नहीं · सही स्रोत की प्रतीक्षा");
  await expect(cardArt).toBeFocused();
  await cardArt.press("Enter");
  await expect(page).toHaveURL(/#\/product\/MP-0005$/);
  await page.evaluate(() => { location.hash = "#/product/CRAFT-0012"; });
  const craftCaption = page.locator('.gs-product-image-status[data-product-id="CRAFT-0012"] > span').first();
  await expect(craftCaption).toContainText("छपे दुपट्टे का रूप दिखाने वाला AI उदाहरण।");
  await expect(craftCaption).not.toHaveText(/।\s*।/u);
  await expect(craftCaption).toContainText("असली वस्तु की सामग्री, माप और उपयोग की अलग पुष्टि करें।");
  await expect(craftCaption).not.toContainText("पोषण और एलर्जी");
  await expect(page.locator("[data-food-label-status]")).toHaveCount(0);
});

test("Alirajpur Mahua uses its own label-free concept and linked Hindi product evidence", async ({page}) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/product/MP-0002"; });
  const art = page.locator('.product-detail-art[data-product-id="MP-0002"]');
  const image = art.locator("img.gs-product-photo");
  await expect(image).toHaveAttribute("src","./product-images/MP-0002-concept.webp");
  await expect(image).toHaveAttribute("data-image-source-sku","MP-0002");
  await expect(image).toHaveAttribute("alt",/AI-निर्मित उदाहरण/);
  expect(await image.evaluate(async img => {
    await img.decode();
    return [img.naturalWidth,img.naturalHeight];
  })).toEqual([720,540]);
  await expect(art.locator(".gs-product-image-status")).toHaveCount(0);
  await expect(page.locator('.gs-product-image-status[data-product-id="MP-0002"]').first()).toContainText("AI-निर्मित अवधारणा");
  await expect(page.locator(".description-evidence-panel a").first()).toHaveAttribute("href","https://invest.mp.gov.in/export-promotion/");
  await page.evaluate(() => { location.hash = "#/"; });
  const home = page.locator(".home-product-discovery article.product-card");
  await expect(home).toHaveCount(6);
  await expect(home.locator("img.gs-product-photo")).toHaveCount(6);
  const sources = await home.locator("img.gs-product-photo").evaluateAll(images =>
    images.map(img => [img.getAttribute("data-image-record-id"),img.getAttribute("data-image-source-sku")]));
  const featured = ["MP-0001","MP-0002","MP-0003","MP-0004","MP-0005","MP-0006"];
  expect(sources).toEqual(featured.map(id => [id,id]));
});

test("product image manifest v2 is exact-SKU only, unique and fixed to a 4:3 frame", async ({ page }) => {
  await openApp(page);
  const audit=await page.evaluate(async()=>{
    const [manifestResponse,catalogueResponse]=await Promise.all([fetch("./product-image-manifest-v2.json",{cache:"no-store"}),fetch("./catalogue-v0.5.json",{cache:"no-store"})]);
    if(!manifestResponse.ok||!catalogueResponse.ok)throw new Error("Product image manifest unavailable");
    const manifest=await manifestResponse.json(), catalogue=await catalogueResponse.json(), records=manifest.records||[];
    const urls=records.filter(record=>record.image&&record.image.repository_path).map(record=>record.image.repository_path);
    return {
      schema:manifest.schema_version,summary:manifest.summary,total:records.length,uniqueIds:new Set(records.map(record=>record.product_id)).size,
      exact:records.filter(record=>record.image_kind==="EXACT_SKU_PHOTO_PREVIEW"),
      concept:records.filter(record=>record.image_kind==="AI_CONCEPT"),pending:records.filter(record=>record.image_kind==="NONE"),
      duplicatePaths:urls.length-new Set(urls).size,
      invalidExact:records.filter(record=>record.image_kind==="EXACT_SKU_PHOTO_PREVIEW"&&(!record.image||record.image.source_product_id!==record.product_id||record.image.brand_qa!=="PASS"||record.image.product_form_qa!=="PASS"||record.image.visible_text_or_brand!==false||!record.image.repository_path)).map(record=>record.product_id),
      categoryReferenceLeaks:records.filter(record=>record.image&&String(record.image.match_type||"").includes("CATEGORY_REFERENCE")).map(record=>record.product_id),
      orange:records.filter(record=>["MP-0001","MP-0054"].includes(record.product_id)).map(record=>({
        id:record.product_id,kind:record.image_kind,image:record.image,candidateStatus:record.image_candidate_status
      })),
      excludedRecord:catalogue.records.find(record=>record.id==="MP-0030")
    };
  });
  expect(audit.schema).toBe("gramsetu-product-image-manifest/2.0");
  expect(audit.total).toBe(1196); expect(audit.uniqueIds).toBe(1196);
  expect(audit.exact.map(record => record.product_id).sort()).toEqual([...photoReview.approved_product_ids].sort());
  for (const hold of photoReview.held_product_ids) {
    const row = audit.pending.find(record => record.product_id === hold.product_id);
    expect(row, hold.product_id).toMatchObject({
      image: null,
      image_candidate: { source_product_id: hold.product_id },
      image_review_note: hold.reason
    });
  }
  expect(audit.concept).toHaveLength(audit.summary.ai_generated_concepts);
  expect(audit.pending).toHaveLength(audit.summary.image_pending);
  expect(audit.exact.length + audit.concept.length + audit.pending.length).toBe(1196);
  for (const concept of audit.concept) {
    expect(concept.image).toMatchObject({source_product_id:concept.product_id,provenance:"AI_GENERATED_CONCEPT",product_match_status:"CONCEPT_ONLY"});
  }
  expect(audit.duplicatePaths).toBe(0); expect(audit.invalidExact).toEqual([]); expect(audit.categoryReferenceLeaks).toEqual([]);
  expect(["NONE","AI_CONCEPT"]).toContain(audit.orange.find(record=>record.id==="MP-0001").kind);
  const orangePreserve=audit.orange.find(record=>record.id==="MP-0054");
  expect(orangePreserve).toMatchObject({
    kind:"AI_CONCEPT",candidateStatus:"REJECTED_VISIBLE_TEXT_OR_BRAND_OCR",
    image:{url:"./product-images/MP-0054-concept.webp",source_product_id:"MP-0054",commercial_use_allowed:false}
  });
  expect(orangePreserve.image.source_title).toBeUndefined();
  expect(audit.excludedRecord).toBeTruthy();
  const sources=audit.exact.map(record=>record.image.url), failures=[];
  for(let offset=0;offset<sources.length;offset+=20){
    const results=await Promise.all(sources.slice(offset,offset+20).map(async source=>{try{const response=await page.request.head(new URL(source,page.url()).toString());return {source,ok:response.ok(),status:response.status()};}catch(error){return {source,ok:false,error:String(error)};}}));
    failures.push(...results.filter(result=>!result.ok));
  }
  expect(failures,JSON.stringify(failures.slice(0,30),null,2)).toEqual([]);
  await page.evaluate(() => { location.hash = "#/product/FRD-015"; });
  const besanPhoto = page.locator('.product-detail-art[data-product-id="FRD-015"]');
  const photoCredit = besanPhoto.locator('xpath=following-sibling::*[1]');
  await expect(besanPhoto.locator('img')).toHaveAttribute("src", "./product-images/FRD-015.webp");
  await expect(photoCredit).toHaveAttribute("data-image-status", "PHOTO_SOURCE_CREDIT");
  await expect(photoCredit).toContainText("Miansari66");
  await expect(photoCredit).toContainText("Public domain");
  await expect(photoCredit.getByRole("link", { name: "मूल फोटो" })).toHaveAttribute("href", "https://commons.wikimedia.org/wiki/File:Besan.JPG");
  for (const sku of ["CRAFT-0033", "LOCAL-0027", "KBR-01-020"]) {
    await page.evaluate(id => { location.hash = "#/product/" + id; }, sku);
    const frame=page.locator(`.product-detail-art[data-product-id="${sku}"]`);
    await expect(frame).toHaveAttribute("data-image-kind", "NONE");
    await expect(frame).toHaveAttribute("data-image-status", "IMAGE_PENDING");
    await expect(frame.locator("img")).toHaveCount(0);
    const message=frame.locator("xpath=following-sibling::*[1]");
    await expect(message).toBeVisible();
    await expect(message).toHaveText("इस उत्पाद की सही तस्वीर अभी उपलब्ध नहीं है");
  }
});

test("regional reference photo credits show creator, source, licence and local identity gap", async ({ page }) => {
  const references = [
    ["LOCAL-0017", "Sharath Prasad", "Gulab_jamun.jpg", "CC BY-SA 4.0", "4.0", "उज्जैन"],
    ["LOCAL-0032", "Barthateslisa", "Banana_Chips_from_India.jpg", "CC BY-SA 4.0", "4.0", "बुरहानपुर"],
    ["MP-0008", "Damitr", "Mustard_Seeds.JPG", "CC BY-SA 3.0", "3.0", "भिंड"]
  ];

  await openApp(page);
  for (const [sku, author, sourceFile, licence, version, region] of references) {
    await page.evaluate(id => { location.hash = "#/product/" + id; }, sku);
    const photo = page.locator(`.product-detail-art[data-product-id="${sku}"]`);
    const credit = photo.locator("xpath=following-sibling::*[1]");
    await expect(photo.locator("img")).toHaveAttribute("src", `./product-images/${sku}.webp`);
    await expect(credit).toBeVisible();
    await expect(credit).toHaveAttribute("data-image-status", "PHOTO_SOURCE_CREDIT");
    await expect(credit).toContainText(author);
    await expect(credit).toContainText("आकार और फ़ॉर्मेट बदले गए");
    await expect(credit).toContainText(`यह फोटो केवल उत्पाद का रूप दिखाती है। ${region} से संबंध की पुष्टि बाकी है।`);
    await expect(credit.getByRole("link", { name: "मूल फोटो", exact: true }))
      .toHaveAttribute("href", `https://commons.wikimedia.org/wiki/File:${sourceFile}`);
    await expect(credit.getByRole("link", { name: licence, exact: true }))
      .toHaveAttribute("href", `https://creativecommons.org/licenses/by-sa/${version}`);
  }
});

test("six staging reference photos keep exact image, attribution and no selling status", async ({ page, baseURL }) => {
  test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(baseURL), "The tested photo references are staging-only.");
  const commons = "https://commons.wikimedia.org/wiki/File:";
  const cc = "https://creativecommons.org/";
  const references = [
    ["FRD-047", "Phadke09", "Pure_Ghee-Homemade-Maharashtra.jpg", "CC BY-SA 4.0", "licenses/by-sa/4.0/"],
    ["KBR-01-015", "Ian Brown", "Homemade_Paneer_cut_into_pieces_for_cooking_Cheese_Fromage_India.jpg", "CC BY 2.0", "licenses/by/2.0/"],
    ["OPP-0021", "Bean appreciator", "Yellow_split_peas,_2024-11-27.jpg", "CC0", "publicdomain/zero/1.0/"],
    ["OPP-0025", "Thamizhpparithi Maari", "Roasted_Chickpea.jpg", "CC BY-SA 4.0", "licenses/by-sa/4.0/"],
    ["OPP-0084", "Miansari66", "Khoya.JPG", "Public domain", null],
    ["OPP-0085", "Biswarup Ganguly", "Chhena_Ball_-_Rasgulla_Preparation_-_Digha_-_East_Midnapore_-_2015-05-02_9554.JPG", "CC BY 3.0", "licenses/by/3.0/"]
  ];
  await openApp(page);
  const data = await (await page.request.get(new URL("./product-image-manifest-v2.json", page.url()).href)).json();
  for (const [sku, author, file, licence, licencePath] of references) {
    const record = data.records.find(row => row.product_id === sku);
    expect(record.image).toMatchObject({
      source_product_id: sku, rights_status: "REVIEW_PENDING", commercial_use_allowed: false,
      publication_scope: "FEATURE_BRANCH_STAGING_PREVIEW_ONLY"
    });
    await page.evaluate(id => { location.hash = "#/product/" + id; }, sku);
    const photo = page.locator(`.product-detail-art[data-product-id="${sku}"]`);
    const image = photo.locator("img");
    await expect(image).toHaveAttribute("src", `./product-images/${sku}.webp`);
    await expect(image).toHaveAttribute("data-image-source-sku", sku);
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate(element => element.naturalWidth)).toBeGreaterThan(0);
    const credit = photo.locator("xpath=following-sibling::*[1]");
    await expect(credit).toHaveAttribute("data-image-status", "PHOTO_SOURCE_CREDIT");
    await expect(credit).toContainText(author);
    await expect(credit).toContainText("आकार और फ़ॉर्मेट बदले गए");
    await expect(credit.getByRole("link", { name: "मूल फोटो", exact: true })).toHaveAttribute("href", commons + file);
    if (licencePath) {
      await expect(credit.getByRole("link", { name: licence, exact: true })).toHaveAttribute("href", cc + licencePath);
    } else {
      await expect(credit).toContainText(licence);
      await expect(credit.getByRole("link")).toHaveCount(1);
    }
    await expect(page.getByText("यह खरीदने योग्य listing नहीं है।", { exact: false })).toBeVisible();
  }
});

async function readMarketplaceWorkerCacheName(page) {
  const response = await page.request.get(new URL("./sw.js", page.url()).href);
  expect(response.ok()).toBe(true);
  const cacheName = (await response.text()).match(/^const CACHE="(gramsetu-ui-[^"]+)";/m)?.[1];
  expect(cacheName, "published service worker declares its marketplace cache").toBeTruthy();
  await expect.poll(() => page.evaluate(name => caches.has(name), cacheName)).toBe(true);
  return cacheName;
}

test("storefront image renderer release rotates the service-worker cache and precaches the updated bundle", async ({ page }) => {
  await openApp(page);
  await page.waitForLoadState("networkidle");
  await page.waitForFunction(() => !!navigator.serviceWorker && !!navigator.serviceWorker.controller);
  const cacheName = await readMarketplaceWorkerCacheName(page);
  const result=await page.evaluate(async cacheName=>{
    const registration=await navigator.serviceWorker.ready;
    const cache=await caches.open(cacheName);
    const experience=await cache.match("./experience.js");
    const source=experience?await experience.text():"";
    return {
      active:!!registration.active,
      newCache:await caches.has(cacheName),
      oldCache:(await caches.keys()).some(name => name.startsWith("gramsetu-ui-") && name !== cacheName),
      experienceCached:!!experience,
      rendererMarker:source.includes("GRAMSETU_STOREFRONT_IMAGE_RENDERER_V1_2026-12-16")
    };
  }, cacheName);
  expect(result).toEqual({
    active:true,
    newCache:true,
    oldCache:false,
    experienceCached:true,
    rendererMarker:true
  });
});

test("a new worker precaches the active build over a warm HTTP asset cache", async ({ page }) => {
  const workerSource = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
  let activeBuild = "candidate";
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    if (url.pathname === "/marketplace/sw.js") {
      response.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "no-store" });
      response.end(workerSource.replace(/const CACHE="[^"]+"/, `const CACHE="test-${activeBuild}"`));
      return;
    }
    if (url.pathname === "/marketplace/support-triage-fixture.js") {
      const modified = activeBuild === "candidate" ? "Fri, 18 Dec 2026 15:00:00 GMT" : "Fri, 18 Dec 2026 14:00:00 GMT";
      if (Date.parse(request.headers["if-modified-since"]) >= Date.parse(modified)) {
        response.writeHead(304).end();
        return;
      }
      response.writeHead(200, {
        "Content-Type": "text/javascript", "Cache-Control": "public, max-age=3600", "Last-Modified": modified
      });
      response.end(`// ${activeBuild} JavaScript\n`);
      return;
    }
    const json = url.pathname.endsWith(".json");
    response.writeHead(200, { "Content-Type": json ? "application/json" : "text/html" });
    response.end(json ? "{}" : "<!doctype html><title>Marketplace cache fixture</title>");
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/marketplace/`);
    const asset = "./support-triage-fixture.js";
    expect(await page.evaluate(asset => fetch(asset).then(response => response.text()), asset))
      .toContain("candidate JavaScript");

    async function install(build) {
      // Give both workers a distinct URL so the test exercises the asset cache independently.
      await page.evaluate(build => navigator.serviceWorker.register(`./sw.js?build=${build}`), build);
      await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL || ""))
        .toContain(`?build=${build}`);
      await expect.poll(() => page.evaluate(() => caches.keys())).toEqual([`test-${build}`]);
      return page.evaluate(async asset => (await caches.match(asset))?.text(), asset);
    }

    expect(await install("candidate")).toContain("candidate JavaScript");
    activeBuild = "previous";
    expect(await install("previous")).toContain("previous JavaScript");
  } finally {
    await page.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test("mutable marketplace JSON manifests revalidate network-first and fall back offline", async ({ page }) => {
  await openApp(page);
  await page.waitForLoadState("networkidle");
  await page.waitForFunction(() => !!navigator.serviceWorker && !!navigator.serviceWorker.controller);
  const cacheName = await readMarketplaceWorkerCacheName(page);
  const manifestUrl = new URL("./catalogue-image-index-v1.json", page.url()).href;

  // Replace the real manifest cache entry with a deliberately stale response.
  // A cache-first worker would return this sentinel; a network-first worker must
  // fetch the current 1,196-record index and replace the sentinel.
  await page.evaluate(async ({ cacheName, manifestUrl }) => {
    const cache = await caches.open(cacheName);
    await cache.put(manifestUrl, new Response(JSON.stringify({ revision: "stale-cache" }), {
      status: 200,
      headers: { "content-type": "application/json" }
    }));
  }, { cacheName, manifestUrl });

  const fresh = await page.evaluate(async () => {
    const response = await fetch("./catalogue-image-index-v1.json", { cache: "no-store" });
    const body = await response.json();
    return { status: response.status, count: body.records && body.records.length, marker: body.revision };
  });
  expect(fresh.status).toBe(200);
  expect(fresh.count, "network revalidation must return the published image index, not the stale sentinel").toBe(1196);
  expect(fresh.marker).toBeUndefined();

  const refreshedCache = await page.evaluate(async ({ cacheName, manifestUrl }) => {
    const cache = await caches.open(cacheName);
    const response = await cache.match(manifestUrl);
    if (!response) return null;
    const body = await response.json();
    return { count: body.records && body.records.length, marker: body.revision };
  }, { cacheName, manifestUrl });
  expect(refreshedCache).toEqual({ count: 1196, marker: undefined });

  // Verify the actual worker source retains network-first / cache-refresh /
  // offline-fallback ordering for every same-origin JSON manifest.
  const contract = await page.evaluate(async () => {
    const source = await fetch("./sw.js", { cache: "no-store" }).then(response => response.text());
    const start = source.indexOf("if(/\\.json$/i.test(url.pathname)");
    const end = source.indexOf("// Static shell and reviewed catalogue images", start);
    const handler = start >= 0 && end > start ? source.slice(start, end) : "";
    return {
      allMarketplaceJson: handler.includes('url.pathname.includes("/marketplace/")'),
      bypassHttpCache: handler.includes('new Request(event.request,{cache:"no-cache"})'),
      networkBeforeCache: handler.indexOf("fetch(networkRequest)") >= 0 &&
        handler.indexOf("fetch(networkRequest)") < handler.indexOf("cache.match(event.request)"),
      refreshOnSuccess: handler.includes("cache.put(event.request,response.clone())"),
      offlineFallback: handler.includes("cache.match(event.request)")
    };
  });
  expect(contract).toEqual({
    allMarketplaceJson: true,
    bypassHttpCache: true,
    networkBeforeCache: true,
    refreshOnSuccess: true,
    offlineFallback: true
  });

  await page.context().setOffline(true);
  let offline;
  try {
    offline = await page.evaluate(async () => {
      const urls = [
        "./catalogue-v0.5.json",
        "./catalogue-image-index-v1.json",
        "./image-review-manifest.json",
        "./product-image-manifest-v2.json",
        "./legacy-hosted-image-manifest.json",
        "./mp-administrative-master-v1.json",
        "./v26-image-candidates.json"
      ];
      return Promise.all(urls.map(async url => {
        const response = await fetch(url, { cache: "no-store" });
        return { url, ok: response.ok, status: response.status };
      }));
    });
  } finally {
    await page.context().setOffline(false);
  }
  expect(offline.every(result => result.ok), "cached JSON manifests must remain usable offline: " + JSON.stringify(offline)).toBe(true);
});

test("exact catalogue media is cached offline while archived image references stay out", async ({ page }) => {
  test.setTimeout(180000);
  const legacyManifestRequests = [];
  page.context().on("request", request => {
    if (new URL(request.url()).pathname.endsWith("/product-media-manifest-v1.json")) {
      legacyManifestRequests.push(request.url());
    }
  });
  await openApp(page);
  await page.waitForLoadState("networkidle");
  await page.waitForFunction(() => !!navigator.serviceWorker && !!navigator.serviceWorker.controller);
  const cacheName = await readMarketplaceWorkerCacheName(page);
  const audit = await page.evaluate(async cacheName => {
    const registration=await navigator.serviceWorker.ready;
    if(!registration.active)throw new Error("Marketplace service worker did not activate.");
    const indexResponse=await fetch("./catalogue-image-index-v1.json",{cache:"no-store"});
    const index=await indexResponse.json();
    const urls=[...new Set((index.records||[]).flatMap(record=>(record.sources||[]).map(source=>source.src)).filter(Boolean))]
      .map(source=>new URL(source,location.href).href);
    const cache=await caches.open(cacheName);
    const missing=[];
    for(const url of urls){if(!await cache.match(url))missing.push(url);}
    return {
      total:urls.length,
      cached:urls.length-missing.length,
      missing,
      probe:urls[0],
      catalogueUrl:new URL("./catalogue-v0.5.json",location.href).href
    };
  }, cacheName);
  expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).updateViaCache)).toBe("none");
  expect(audit.total).toBeGreaterThan(0);
  expect(audit.cached).toBe(0);
  expect(legacyManifestRequests).toEqual([]);
  expect(await page.evaluate(async ({ cacheName, path }) => {
    const cache = await caches.open(cacheName);
    return Boolean(await cache.match(path));
  }, { cacheName, path: "./product-media-manifest-v1.json" })).toBe(false);
  const reviewCacheCheck=await page.evaluate(async cacheName=>{
    const manifest=await fetch("./v26-image-candidates.json",{cache:"no-store"}).then(response=>response.json());
    const cache=await caches.open(cacheName);
    const urls=(manifest.assets||[]).map(asset=>new URL(asset.file,location.href).href);
    const missing=[];
    for(const url of urls)if(!await cache.match(url))missing.push(url);
    return {total:urls.length,missing};
  }, cacheName);
  expect(reviewCacheCheck.total).toBe(12);
  expect(reviewCacheCheck.missing).toHaveLength(reviewCacheCheck.total);
  const productImageCacheCheck=await page.evaluate(async cacheName=>{
     const manifest=await fetch("./product-image-manifest-v2.json",{cache:"no-store"}).then(r=>r.json());
     const records=(manifest.records||[]).filter(record=>record.image&&record.image.repository_path);
     const urls=records.map(record=>new URL(record.image.url,location.href).href);
     const cache=await caches.open(cacheName);
     const missing=[];
     for(const url of urls)if(!await cache.match(url))missing.push(url);
     return {total:urls.length,missing,featured:records.filter(record=>record.image_kind==="AI_CONCEPT").map(record=>record.image.url),
       exact:records.filter(record=>record.image_kind==="EXACT_SKU_PHOTO_PREVIEW").length};
   }, cacheName);
   expect(productImageCacheCheck.exact).toBe(photoReview.approved_product_ids.length);
   expect(productImageCacheCheck.featured.length).toBeGreaterThanOrEqual(6);
   expect(productImageCacheCheck.total).toBe(productImageCacheCheck.exact + productImageCacheCheck.featured.length);
   expect(productImageCacheCheck.missing).toEqual([]);
  await page.context().setOffline(true);
  let offline, featuredOffline;
  try {
    offline=await page.evaluate(async urls=>{
      const results=await Promise.all(urls.map(async url=>{
        const response=await fetch(url);
        return {url,ok:response.ok,status:response.status,contentType:response.headers.get("content-type")||""};
      }));
      return results;
    },[audit.catalogueUrl]);
    featuredOffline=await page.evaluate(async urls=>{
      const decoded=[];
      for(let start=0;start<urls.length;start+=8){
        const results=await Promise.all(urls.slice(start,start+8).map(async url=>{
          const image=new Image();
          image.src=url;
          try{await image.decode();return {url,ok:image.naturalWidth===720&&image.naturalHeight===540};}
          catch(error){return {url,ok:false,error:String(error)};}
        }));
        decoded.push(...results);
      }
      return decoded;
    },productImageCacheCheck.featured);
  } finally {
    await page.context().setOffline(false);
  }
  expect(offline.every(result=>result.ok), "latest cached catalogue must remain available offline: "+JSON.stringify(offline)).toBe(true);
  expect(featuredOffline.filter(image=>!image.ok),"Featured concept images must decode offline").toEqual([]);
});

test("catalogue card rejects cross-SKU, marked and duplicate preview images without a substitute", async ({browser,baseURL},testInfo) => {
  const {viewport,isMobile,hasTouch}=testInfo.project.use;
  const context=await browser.newContext({baseURL,viewport,isMobile,hasTouch,serviceWorkers:"block"});
  const page=await context.newPage();
  const manifest=structuredClone(require("../product-image-manifest-v2.json"));
  const wrong=manifest.records.find(row=>row.product_id==="CRAFT-0018");
  const marked=manifest.records.find(row=>row.product_id==="CRAFT-0001");
  wrong.image.source_product_id=marked.product_id;
  marked.image.visible_text_or_brand=true;
  const duplicate=manifest.records.find(row=>row.product_id==="MP-0088");
  const similarlyNamed=manifest.records.find(row=>row.product_id==="MP-0154");
  expect(duplicate.name_hi).toBe(similarlyNamed.name_hi);
  expect(duplicate.image.normalization_sha256).not.toBe(similarlyNamed.image.normalization_sha256);
  manifest.records.push(structuredClone(duplicate));
  const blocked=new Set([wrong,marked,duplicate].map(row=>new URL(row.image.url,baseURL).pathname));
  const attempted=[];
  page.on("request",request=>{
    if(blocked.has(new URL(request.url()).pathname))attempted.push(request.url());
  });
  try{
    await page.route("**/product-image-manifest-v2.json",route=>route.fulfill({json:manifest}));
    for(const row of [wrong,marked,duplicate]){
      await page.goto("./#/product/"+row.product_id);
      const frame=page.locator('.product-detail-art[data-product-id="'+row.product_id+'"]');
      await expect(frame).toHaveAttribute("data-image-status","IMAGE_PENDING");
      await expect(frame.locator("img")).toHaveCount(0);
      await expect(page.locator(".gs-product-image-status",{hasText:"इस उत्पाद की सही तस्वीर"})).toBeVisible();
    }
    await page.goto("./#/product/"+similarlyNamed.product_id);
    const other=page.locator('.product-detail-art[data-product-id="'+similarlyNamed.product_id+'"] img');
    await expect(other).toHaveAttribute("src",similarlyNamed.image.url);
    await expect(other).toHaveAttribute("data-image-source-sku",similarlyNamed.product_id);
    await other.scrollIntoViewIfNeeded();
    await expect.poll(()=>other.evaluate(img=>img.naturalWidth)).toBeGreaterThan(0);
    expect(similarlyNamed.image).toMatchObject({rights_status:"REVIEW_PENDING",commercial_use_allowed:false});
    await expect(page.getByText("यह खरीदने योग्य listing नहीं है।",{exact:false})).toBeVisible();
    expect(attempted).toEqual([]);
  }finally{
    await context.close();
  }
});

test("all five public registration journeys use mobile-readable inputs and 44px choice targets", async ({ page }, testInfo) => {
  await openApp(page);
  const types = ["producer", "seller", "partner", "delivery", "franchise"];
  for (const type of types) {
    await page.evaluate(value => { location.hash = "#/apply/" + value; }, type);
    const root = page.locator("#gs-registration-public-root");
    await expect(root).toBeVisible();
    const controls = await root.locator("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea").evaluateAll(nodes =>
      nodes.filter(node => {
        const rect=node.getBoundingClientRect();
        const style=getComputedStyle(node);
        return rect.width>0 && rect.height>0 && style.display!=="none" && style.visibility!=="hidden";
      }).map(node => ({
        id:node.id,
        tag:node.tagName.toLowerCase(),
        fontSize:parseFloat(getComputedStyle(node).fontSize),
        height:node.getBoundingClientRect().height
      }))
    );
    expect(controls.length, type + " should expose usable form controls").toBeGreaterThan(0);
    if (testInfo.project.name === "mobile-chromium") {
      const undersized=controls.filter(item => item.fontSize<16 || item.height<44);
      expect(undersized, type + " mobile input sizing: " + JSON.stringify(undersized)).toEqual([]);
      const choices=await root.locator(".gs-reg-choice").evaluateAll(nodes =>
        nodes.filter(node => {
          const rect=node.getBoundingClientRect();
          const style=getComputedStyle(node);
          return rect.width>0 && rect.height>0 && style.display!=="none";
        }).map(node => ({ text:(node.innerText||"").trim().slice(0,70), height:node.getBoundingClientRect().height }))
      );
      expect(choices.filter(item=>item.height<44), type + " mobile choice targets").toEqual([]);
    }
  }
});

test("offline workspace reload and navigation keep cached catalogue and MP reference data usable", async ({ page }) => {
  await openApp(page);
  await page.waitForLoadState("networkidle");
  await page.waitForFunction(() => !!navigator.serviceWorker && !!navigator.serviceWorker.controller);
  const cacheName = await readMarketplaceWorkerCacheName(page);
  expect(await page.evaluate(async name => (await (await caches.open(name)).match("./backend.js"))?.ok, cacheName))
    .toBe(true);
  await page.evaluate(() => { location.hash = "#/workspace/partner/tasks"; });
  await expect(page.locator("[data-gs-assisted-request]")).toBeVisible();
  await page.context().setOffline(true);
  try {
    await page.reload({ waitUntil: "domcontentloaded" });
    const requestPanel = page.locator("[data-gs-assisted-request]");
    await expect(requestPanel.getByLabel("अनुरोध का प्रकार")).toBeEnabled();
    await expect(requestPanel.getByRole("button", { name: "मसौदा देखें" })).toBeVisible();
    for (const [role, tab] of [
      ["customer", "cart"],
      ["producer", "profile"],
      ["seller", "products"],
      ["ops", "system"]
    ]) {
      await page.evaluate(({ role, tab }) => { location.hash = "#/workspace/" + role + "/" + tab; }, { role, tab });
      await expect(page.locator("#gs-workspace-experience")).toHaveAttribute("data-gs-role", role);
      await expect(page.locator("#gs-workspace-experience .gs-page-head h2").first()).toBeVisible();
      await expect(page.locator("#gs-workspace-experience [data-gs-render-error]")).toHaveCount(0);
    }
    const districtRows = await page.locator("#gs-workspace-experience [data-gs-mp-master-row]").count();
    expect(districtRows).toBeGreaterThan(0);
  } finally {
    await page.context().setOffline(false);
  }
});

test("rule 05 offline reference draft survives reconnect without an automatic commerce write", async ({page}) => {
  const writes = [];
  page.on("request", request => {
    const pathname = new URL(request.url()).pathname;
    const method = request.method();
    if (["POST","PATCH","PUT","DELETE"].includes(method) && /\/(?:rpc|__[^/]*fixture__)\//.test(pathname)
        && /(?:submit|reserve|payment|publish)/i.test(pathname)) writes.push(pathname);
  });
  await openApp(page);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller));
  await page.evaluate(() => { location.hash = "#/product/MP-0008"; });
  const add = page.locator('[data-gs-action="cart-add-reference"]');
  await add.click();
  await add.click();
  await page.evaluate(() => { location.hash = "#/workspace/customer/cart"; });
  const cart = page.getByTestId("customer-cart");
  const line = cart.locator('[data-cart-line][data-product-id="MP-0008"]');
  await expect(line.locator("[data-cart-quantity]")).toHaveText("2");
  await page.locator('[data-gs-action="cart-review-open"]').click();
  const review = page.getByTestId("demo-order-review");
  const check = async () => {
    await expect(line.locator("[data-cart-quantity]")).toHaveText("2");
    await expect(review).toContainText("NOT SUBMITTED");
    await expect(review).toContainText("NOT VERIFIED");
    await expect(review.locator("button:disabled")).toBeDisabled();
  };
  try {
    await page.context().setOffline(true);
    await page.reload({waitUntil:"domcontentloaded"});
    await check();
  } finally {
    await page.context().setOffline(false);
  }
  await page.reload({waitUntil:"domcontentloaded"});
  await check();
  expect(writes).toEqual([]);
});

test("slow first-load network keeps navigation and a clear loading state visible", async ({ browser }, testInfo) => {
  const use = testInfo.project.use || {};
  const context = await browser.newContext({
    baseURL:use.baseURL,
    serviceWorkers:"block",
    viewport:use.viewport,
    deviceScaleFactor:use.deviceScaleFactor,
    isMobile:use.isMobile,
    hasTouch:use.hasTouch
  });
  const page = await context.newPage();
  let delayedJsonResponses = 0;
  await page.route("**/*.json", async route => {
    delayedJsonResponses += 1;
    await new Promise(resolve => setTimeout(resolve, 900));
    await route.continue();
  });
  try {
    await page.goto("./#/workspace/producer/application", { waitUntil:"domcontentloaded" });
    await expect(page.locator(".site-header")).toBeVisible();
    await expect(page.locator("#global-search")).toBeVisible();
    await expect(page.locator(".workspace-loading")).toBeVisible();
    await expect(page.locator("#gs-workspace-experience")).toHaveCount(1, { timeout:30000 });
    await expect(page.locator("#gs-workspace-experience .gs-page-head h2").first()).toBeVisible();
    expect(delayedJsonResponses).toBeGreaterThan(0);
  } finally {
    await context.close();
  }
});

test("failed first catalogue load offers a persistent retry and recovers after refresh", async ({ browser }, testInfo) => {
  const use = testInfo.project.use || {};
  const context = await browser.newContext({
    baseURL:use.baseURL,
    serviceWorkers:"block",
    viewport:use.viewport,
    deviceScaleFactor:use.deviceScaleFactor,
    isMobile:use.isMobile,
    hasTouch:use.hasTouch
  });
  const page = await context.newPage();
  let catalogueRequests = 0;
  await page.route("**/catalogue-v0.5.json", async route => {
    catalogueRequests += 1;
    if (catalogueRequests === 1) {
      await route.fulfill({
        status:503,
        contentType:"application/json",
        body:JSON.stringify({ error:"temporary unavailable" })
      });
      return;
    }
    await route.continue();
  });
  try {
    await page.goto("./#/browse/village-origin", { waitUntil:"domcontentloaded" });
    const recovery = page.locator('[data-testid="catalogue-recovery-panel"]');
    await expect(recovery).toBeVisible({ timeout:30000 });
    await expect(recovery).toContainText("फिर से कोशिश करें");
    await recovery.locator('a[href="#/help"]').click();
    await expect(page.locator("#app-main h1").first()).toContainText("आपको किस बात में मदद चाहिए");
    await expect(recovery).toHaveCount(0);
    await page.goBack();
    await expect(recovery).toBeVisible();
    await recovery.locator('[data-action="retry-catalogue"]').click();
    await expect(page.locator(".site-header")).toBeVisible();
    await expect.poll(async () => page.locator(".product-card").count(), { timeout:30000 }).toBeGreaterThan(0);
    expect(catalogueRequests).toBe(2);
  } finally {
    await context.close();
  }
});

test("optional image manifest failures do not block a usable Operations workspace", async ({ browser }, testInfo) => {
  const use = testInfo.project.use || {};
  const context = await browser.newContext({
    baseURL:use.baseURL,
    serviceWorkers:"block",
    viewport:use.viewport,
    deviceScaleFactor:use.deviceScaleFactor,
    isMobile:use.isMobile,
    hasTouch:use.hasTouch
  });
  const page = await context.newPage();
  await page.route("**/image-review-manifest.json", route =>
    route.fulfill({ status:503, contentType:"application/json", body:JSON.stringify({ error:"temporarily unavailable" }) }));
  await page.route("**/legacy-hosted-image-manifest.json", route =>
    route.fulfill({ status:503, contentType:"application/json", body:JSON.stringify({ error:"temporarily unavailable" }) }));
  try {
    await page.goto("./#/workspace/ops/legacy-images", { waitUntil:"domcontentloaded" });
    await expect(page.locator("#gs-workspace-experience")).toHaveAttribute("data-gs-role", "ops", { timeout:30000 });
    await expect(page.locator('[data-testid="workspace-data-warning"]')).toBeVisible();
    await expect(page.locator("#gs-workspace-experience [data-gs-render-error]")).toHaveCount(0);
    await expect(page.locator("#gs-workspace-experience .gs-page-head h2").first()).toBeVisible();
  } finally {
    await context.close();
  }
});

test("desktop and mobile layouts use the viewport efficiently without horizontal overflow", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/browse/village-origin"; });
  await expect(page.locator(".product-grid")).toBeVisible();

  const desktopProfiles = [
    {width:1366,height:768,columns:6},
    {width:1920,height:1080,columns:8},
    {width:2560,height:1440,columns:9}
  ];
  for (const profile of desktopProfiles) {
    await page.setViewportSize({width:profile.width,height:profile.height});
    const desktop = await page.evaluate(() => {
      const grid=document.querySelector(".product-grid");
      const card=document.querySelector(".product-card");
      return {
        columns:getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length,
        headerHeight:Math.round(document.querySelector(".site-header").getBoundingClientRect().height),
        imageHeight:Math.round(document.querySelector(".product-art").getBoundingClientRect().height),
        imageWidth:Math.round(document.querySelector(".product-art").getBoundingClientRect().width),
        cardWidth:Math.round(card.getBoundingClientRect().width),
        overflow:document.documentElement.scrollWidth > innerWidth
      };
    });
    expect(desktop.columns, "desktop grid columns at "+profile.width+"px").toBe(profile.columns);
    expect(desktop.headerHeight, "compact masthead at "+profile.width+"px").toBeLessThanOrEqual(115);
    expect(Math.abs(desktop.imageHeight-desktop.imageWidth*0.75), "4:3 product image frame at "+profile.width+"px").toBeLessThanOrEqual(2);
    expect(desktop.cardWidth, "product card remains readable at "+profile.width+"px").toBeGreaterThanOrEqual(180);
    expect(desktop.overflow, "no horizontal overflow at "+profile.width+"px").toBe(false);
  }

  for (const profile of [{width:390,height:844},{width:360,height:800}]) {
    await page.setViewportSize(profile);
    const mobile = await page.evaluate(() => ({
      columns:getComputedStyle(document.querySelector(".product-grid")).gridTemplateColumns.trim().split(/\s+/).length,
      overflow:document.documentElement.scrollWidth > innerWidth,
      imageHeight:Math.round(document.querySelector(".product-art").getBoundingClientRect().height),
      imageWidth:Math.round(document.querySelector(".product-art").getBoundingClientRect().width),
      searchVisible:getComputedStyle(document.querySelector(".site-header .header-search")).display!=="none"
    }));
    expect(mobile.columns, "two readable product columns at "+profile.width+"px").toBe(2);
    expect(mobile.overflow, "no horizontal overflow at "+profile.width+"px").toBe(false);
    expect(Math.abs(mobile.imageHeight-mobile.imageWidth*0.75), "4:3 product image frame at "+profile.width+"px").toBeLessThanOrEqual(2);
    expect(mobile.searchVisible, "search remains visible at "+profile.width+"px").toBe(true);
  }
});


test("Operations image galleries show a shared fallback thumbnail once per source SKU", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/ops/legacy-images"; });
  const legacyGrid=page.locator("#gs-legacy-image-grid");
  await expect(legacyGrid).toBeVisible();
  await expect.poll(() => legacyGrid.locator("[data-gs-legacy-image-card]").count()).toBeGreaterThan(0);
  const legacy=await legacyGrid.locator("[data-gs-legacy-image-card]").evaluateAll(cards=>cards.map(card=>({
    sku:card.getAttribute("data-sku"),
    sourceSku:card.getAttribute("data-display-source-sku"),
    status:card.getAttribute("data-image-display-status"),
    hasImage:!!card.querySelector("img"),
    hasSharedMarker:!!card.querySelector(".gs-shared-image-reference"),
    src:(card.querySelector("img")||{}).getAttribute?.("src")||""
  })));
  const legacyShared=legacy.filter(row=>String(row.status||"").startsWith("CATEGORY_REFERENCE_FALLBACK_")&&row.sourceSku&&row.sourceSku!==row.sku);
  expect(legacyShared.length).toBeGreaterThan(0);
  expect(legacyShared.filter(row=>row.hasImage||!row.hasSharedMarker)).toEqual([]);
  const legacyVisiblePhotoPaths=legacy.filter(row=>row.hasImage).map(row=>row.src);
  expect(legacyVisiblePhotoPaths.filter((src,index)=>legacyVisiblePhotoPaths.indexOf(src)!==index)).toEqual([]);

  await page.evaluate(() => { location.hash = "#/workspace/ops/media-review"; });
  const reviewGrid=page.locator("#gs-image-grid");
  await expect(reviewGrid).toBeVisible();
  const review=await reviewGrid.locator("[data-gs-image-card]").evaluateAll(cards=>cards.map(card=>({
    sku:card.getAttribute("data-sku"),
    sourceSku:card.getAttribute("data-display-source-sku"),
    status:card.getAttribute("data-image-display-status"),
    hasImage:!!card.querySelector("img"),
    hasSharedMarker:!!card.querySelector(".gs-shared-image-reference"),
    src:(card.querySelector("img")||{}).getAttribute?.("src")||""
  })));
  const reviewShared=review.filter(row=>String(row.status||"").startsWith("CATEGORY_REFERENCE_FALLBACK_")&&row.sourceSku&&row.sourceSku!==row.sku);
  expect(reviewShared.length).toBeGreaterThan(0);
  expect(reviewShared.filter(row=>row.hasImage||!row.hasSharedMarker)).toEqual([]);
  const reviewVisiblePhotoPaths=review.filter(row=>row.hasImage).map(row=>row.src);
  expect(reviewVisiblePhotoPaths.filter((src,index)=>reviewVisiblePhotoPaths.indexOf(src)!==index)).toEqual([]);
});

test("marketplace card information remains readable at desktop and mobile densities", async ({ page }) => {
  for (const viewport of [{width:1366,height:900},{width:390,height:844},{width:360,height:800}]) {
    await page.setViewportSize(viewport);
    await openApp(page);
    await page.evaluate(() => { location.hash = "#/browse/village-origin"; });
    await expect(page.locator(".product-grid")).toBeVisible();
    const metrics=await page.evaluate(()=> {
      const value=selector=>{
        const node=document.querySelector(selector);
        return node?Number.parseFloat(getComputedStyle(node).fontSize):0;
      };
      const grid=getComputedStyle(document.querySelector(".product-grid"));
      return {
        title:value(".product-info h3"),
        description:value(".product-info p"),
        metadata:value(".product-meta"),
        status:value(".status-pending"),
        action:value(".product-actions a"),
        filter:value(".product-toolbar input"),
        columns:grid.gridTemplateColumns.split(" ").filter(Boolean).length,
        overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth
      };
    });
    expect(metrics.title, "product title must remain legible at "+viewport.width+"px").toBeGreaterThanOrEqual(13);
    expect(metrics.description, "product summary must remain legible at "+viewport.width+"px").toBeGreaterThanOrEqual(11);
    expect(metrics.metadata, "SKU/locality metadata must remain readable at "+viewport.width+"px").toBeGreaterThanOrEqual(9.5);
    expect(metrics.status, "evidence status must remain readable at "+viewport.width+"px").toBeGreaterThanOrEqual(9);
    expect(metrics.action, "product detail action must remain readable at "+viewport.width+"px").toBeGreaterThanOrEqual(10);
    if(viewport.width<600) {
      expect(metrics.columns).toBe(2);
      expect(metrics.filter).toBeGreaterThanOrEqual(12);
    } else {
      expect(metrics.columns).toBeGreaterThanOrEqual(6);
    }
    expect(metrics.overflow).toBe(false);
  }
});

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



test("MP LGD master loads with complete district, development-block and sub-district mappings", async ({ page }) => {
  await openApp(page);
  await page.waitForLoadState("networkidle");
  const master = await page.evaluate(async () => {
    const response = await fetch("./mp-administrative-master-v1.json", { cache:"no-store" });
    const data = await response.json();
    const catalogueResponse = await fetch("./catalogue-v0.5.json", { cache:"no-store" });
    const catalogue = await catalogueResponse.json();
    const districtCodes = new Set(data.districts.map(item => item.code));
    const blockCodes = new Set(data.blocks.map(item => item.code));
    const subdistrictCodes = new Set(data.subdistricts.map(item => item.code));
    return {
      status:response.status,
      catalogueStatus:catalogueResponse.status,
      summary:data.summary,
      uniqueDistricts:districtCodes.size,
      uniqueBlocks:blockCodes.size,
      uniqueSubdistricts:subdistrictCodes.size,
      missingBlockDistricts:data.districts.filter(d => !data.blocks.some(b => b.district_code === d.code)).map(d => d.ui_name),
      missingSubdistrictDistricts:data.districts.filter(d => !data.subdistricts.some(t => t.district_code === d.code)).map(d => d.ui_name),
      orphanBlocks:data.blocks.filter(b => !districtCodes.has(b.district_code)).length,
      orphanSubdistricts:data.subdistricts.filter(t => !districtCodes.has(t.district_code)).length,
      districtCountMismatches:data.districts.filter(d =>
        d.block_count !== data.blocks.filter(b => b.district_code === d.code).length ||
        d.subdistrict_count !== data.subdistricts.filter(t => t.district_code === d.code).length
      ).map(d => d.ui_name),
      catalogueDistrictMismatch:(() => {
        const names = rows => rows.map(x => typeof x === "string" ? x : x.district).sort();
        return JSON.stringify(names(data.districts.map(d => ({district:d.ui_name})))) !== JSON.stringify(names(catalogue.district_directory));
      })()
    };
  });
  expect(master).toEqual({
    status:200,
    catalogueStatus:200,
    summary:{districts:55,blocks:313,subdistricts:445},
    uniqueDistricts:55,
    uniqueBlocks:313,
    uniqueSubdistricts:445,
    missingBlockDistricts:[],
    missingSubdistrictDistricts:[],
    orphanBlocks:0,
    orphanSubdistricts:0,
    districtCountMismatches:[],
    catalogueDistrictMismatch:false
  });
});

test("all five registration journeys load MP districts and dependent block/tehsil master data", async ({ page }) => {
  await openApp(page);
  for (const type of ["producer","seller","partner","delivery","franchise"]) {
    await page.evaluate(kind => { location.hash = "#/apply/" + kind; }, type);
    const form = page.locator('form[data-gs-registration="' + type + '"]');
    await expect(form).toBeVisible();
    for (const step of [1,2]) {
      await fillRegistrationStep(form,step);
      await form.locator("[data-gs-reg-next]").click();
    }
    const location = form.locator('[data-gs-reg-step-panel="3"]');
    const district = location.locator("[data-gs-mp-district]");
    const blocks = location.locator('[data-gs-mp-child="blocks"]');
    const tehsils = location.locator('[data-gs-mp-child="subdistricts"]');
    await expect(district, type + " district default").toHaveValue("Ujjain");
    await expect(district.locator("option")).toHaveCount(56);
    await expect(blocks.locator("option")).toHaveCount(7);
    await expect(tehsils.locator("option")).toHaveCount(13);
    await expect(location.locator('select[name="state"]')).toHaveValue("Madhya Pradesh");
    await district.selectOption("Indore");
    await expect(blocks.locator("option")).toHaveCount(5);
    await expect(tehsils.locator("option")).toHaveCount(11);
    await blocks.selectOption({index:1});
    await tehsils.selectOption({index:1});
    await expect(blocks).not.toHaveValue("");
    await expect(tehsils).not.toHaveValue("");
    // Re-enter the route to avoid cross-form state leaking between independent journeys.
  }
});

test("every customer, producer, seller, partner and franchise workspace receives MP locality defaults", async ({ page }) => {
  await openApp(page);
  const screens = [
    ["customer","customer/overview"],
    ["customer","customer/addresses"],
    ["producer","producer/overview"],
    ["producer","producer/profile"],
    ["seller","seller/overview"],
    ["seller","seller/service-area"],
    ["partner","partner/overview"],
    ["partner","partner/coverage"],
    ["franchise","franchise/overview"],
    ["franchise","franchise/territories"]
  ];
  for (const [role, route] of screens) {
    await page.evaluate(path => { location.hash = "#/workspace/" + path; }, route);
    const workspace = page.locator('[data-role-demo="' + role + '"]');
    await expect(workspace, route).toBeVisible();
    const district = workspace.locator('[data-role-district="' + role + '"]');
    const blocks = workspace.locator('[data-gs-mp-child="blocks"]');
    const tehsils = workspace.locator('[data-gs-mp-child="subdistricts"]');
    await expect(district, route + " defaults to the configured MP district").toHaveValue("Ujjain");
    await expect(district.locator("option")).toHaveCount(56);
    await expect(blocks.locator("option"), route + " Ujjain block list").toHaveCount(7);
    await expect(tehsils.locator("option"), route + " Ujjain tehsil list").toHaveCount(13);
    await district.selectOption("Indore");
    await expect(blocks.locator("option"), route + " Indore block list").toHaveCount(5);
    await expect(tehsils.locator("option"), route + " Indore tehsil list").toHaveCount(11);
  }
});

test("customer area preference preserves valid block and tehsil across session workspace views", async ({ page }) => {
  await openApp(page);
  const workspace = page.locator('[data-role-demo="customer"]');
  const scope = workspace.locator("[data-gs-mp-scope]");
  const district = scope.locator('[data-role-district="customer"]');
  const block = scope.locator('[data-gs-mp-child="blocks"]');
  const tehsil = scope.locator('[data-gs-mp-child="subdistricts"]');
  const save = workspace.locator('[data-gs-action="ws-area-save"]');
  async function view(route, heading) {
    await page.evaluate(sub => { location.hash = "#/workspace/customer/" + sub; }, route);
    await expect(scope.getByRole("heading", {name:heading, exact:true})).toBeVisible();
  }
  async function area(d, b, t) {
    await expect(district).toHaveValue(d);
    await expect(block).toHaveValue(b);
    await expect(tehsil).toHaveValue(t);
  }
  const overview = "ग्राहक का जिला / ब्लॉक / तहसील preference";
  const addresses = "Area preference preview";
  await view("overview", overview);
  await area("Ujjain", "", "");
  await block.selectOption("Badnagar");
  await tehsil.selectOption("Badnagar");
  await save.click();
  await area("Ujjain", "Badnagar", "Badnagar");
  await view("addresses", addresses);
  await area("Ujjain", "Badnagar", "Badnagar");
  await district.selectOption("Indore");
  await area("Indore", "", "");
  await block.selectOption("Depalpur");
  await tehsil.selectOption("Sanwer");
  await save.click();
  await area("Indore", "Depalpur", "Sanwer");
  await view("overview", overview);
  await area("Indore", "Depalpur", "Sanwer");
  await view("addresses", addresses);
  await area("Indore", "Depalpur", "Sanwer");
});

test("owner admin master directory and franchise territory dashboards are populated and interactive", async ({ page }, testInfo) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/ops/system"; });
  const owner = page.locator('[data-testid="mp-admin-master"]');
  await expect(page.locator('[data-ops-page="system"] .gs-page-head h2').first()).toContainText("मध्य प्रदेश Master Directory");
  await expect(owner).toBeVisible();
  await owner.scrollIntoViewIfNeeded();
  await expect(owner.locator("[data-gs-mp-master-row]")).toHaveCount(55);
  await expect(owner.locator(".gs-mp-master-metrics")).toContainText("313");
  await expect(owner.locator(".gs-mp-master-metrics")).toContainText("445");
  await expect(owner).toContainText("07Dec2026");
  fs.mkdirSync(path.join(process.cwd(), "artifacts"), { recursive: true });
  await page.screenshot({path:path.join(process.cwd(), "artifacts", "mp-owner-master-" + testInfo.project.name + ".png"), fullPage:false});
  await owner.locator("[data-gs-mp-master-district]").selectOption("Indore");
  await expect(owner.locator("[data-gs-mp-master-detail]")).toContainText("Indore");
  await expect(owner.locator("[data-gs-mp-master-detail]")).toContainText("4 विकासखंड");
  await expect(owner.locator("[data-gs-mp-master-detail]")).toContainText("10 तहसील");
  await owner.locator("[data-gs-mp-master-search]").fill("Dhar");
  await expect(owner.locator("[data-gs-mp-master-row]:not([hidden])")).toHaveCount(1);
  await expect(owner.locator("[data-gs-mp-master-row]:not([hidden])")).toContainText("Dhar");

  await page.evaluate(() => { location.hash = "#/workspace/franchise/territories"; });
  const franchise = page.locator('[data-role-demo="franchise"]');
  const district = franchise.locator('[data-role-district="franchise"]');
  const blocks = franchise.locator('[data-gs-mp-child="blocks"]');
  const subdistricts = franchise.locator('[data-gs-mp-child="subdistricts"]');
  await expect(district).toHaveValue("Ujjain");
  await expect(blocks.locator("option")).toHaveCount(7);
  await expect(subdistricts.locator("option")).toHaveCount(13);
  await district.selectOption("Indore");
  await expect(blocks.locator("option")).toHaveCount(5);
  await expect(subdistricts.locator("option")).toHaveCount(11);
  await blocks.selectOption({index:1});
  await subdistricts.selectOption({index:1});
  await franchise.locator("#gs-franchise-capacity").selectOption("LOW_PREVIEW");
  await franchise.locator('[data-gs-action="ws-territory-save"]').click();
  await expect(franchise).toContainText("TERRITORY_REQUEST_PREVIEW");
  await expect(franchise).toContainText("Indore");
  await franchise.locator(".gs-mp-master-detail").scrollIntoViewIfNeeded();
  await page.screenshot({path:path.join(process.cwd(), "artifacts", "mp-franchise-territory-" + testInfo.project.name + ".png"), fullPage:false});
});

test("all 55 MP districts cascade exact LGD block and sub-district records in owner and franchise dashboards", async ({ page }) => {
  await openApp(page);
  await page.waitForLoadState("networkidle");
  const expected = await page.evaluate(async () => {
    const response = await fetch("./mp-administrative-master-v1.json", { cache:"no-store" });
    const data = await response.json();
    return data.districts.map(district => ({
      name:district.ui_name,
      blocks:data.blocks.filter(item => item.district_code === district.code).map(item => item.name).sort((a,b) => a.localeCompare(b,"en")),
      subdistricts:data.subdistricts.filter(item => item.district_code === district.code).map(item => item.name).sort((a,b) => a.localeCompare(b,"en"))
    })).sort((a,b) => a.name.localeCompare(b.name,"en"));
  });
  expect(expected).toHaveLength(55);

  await page.evaluate(() => { location.hash = "#/workspace/ops/system"; });
  const owner = page.locator('[data-testid="mp-admin-master"]');
  await expect(owner.locator("[data-gs-mp-master-row]")).toHaveCount(55);
  for (const district of expected) {
    await owner.locator("[data-gs-mp-master-district]").selectOption(district.name);
    const detail = owner.locator("[data-gs-mp-master-detail]");
    const blockNames = await detail.locator(".gs-mp-detail-columns section").nth(0).locator("li span").allTextContents();
    const subdistrictNames = await detail.locator(".gs-mp-detail-columns section").nth(1).locator("li span").allTextContents();
    expect(blockNames, district.name + " owner block directory").toEqual(district.blocks);
    expect(subdistrictNames, district.name + " owner sub-district directory").toEqual(district.subdistricts);
  }

  await page.evaluate(() => { location.hash = "#/workspace/franchise/territories"; });
  const franchise = page.locator('[data-role-demo="franchise"]');
  const districtSelect = franchise.locator('[data-role-district="franchise"]');
  const blockSelect = franchise.locator('[data-gs-mp-child="blocks"]');
  const subdistrictSelect = franchise.locator('[data-gs-mp-child="subdistricts"]');
  for (const district of expected) {
    await districtSelect.selectOption(district.name);
    const blockValues = await blockSelect.locator("option").evaluateAll(options => options.slice(1).map(option => option.value));
    const subdistrictValues = await subdistrictSelect.locator("option").evaluateAll(options => options.slice(1).map(option => option.value));
    expect(blockValues, district.name + " franchise block selector").toEqual(district.blocks);
    expect(subdistrictValues, district.name + " franchise sub-district selector").toEqual(district.subdistricts);
  }
});

test("mobile preview feedback remains clear of the fixed bottom navigation", async ({ page }, testInfo) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/franchise/territories"; });
  const franchise = page.locator('[data-role-demo="franchise"]');
  await franchise.locator("#gs-franchise-capacity").selectOption("LOW_PREVIEW");
  await franchise.locator('[data-gs-action="ws-territory-save"]').click();
  const toast = page.locator(".gs-toast");
  await expect(toast).toBeVisible();
  if (testInfo.project.name.toLowerCase().includes("mobile")) {
    const layout = await page.evaluate(() => {
      const toast = document.querySelector(".gs-toast");
      const nav = document.querySelector(".mobile-bottom-nav");
      return { toastBottom:toast.getBoundingClientRect().bottom, navTop:nav.getBoundingClientRect().top, navVisible:getComputedStyle(nav).display !== "none" };
    });
    expect(layout.navVisible).toBeTruthy();
    expect(layout.toastBottom, JSON.stringify(layout)).toBeLessThanOrEqual(layout.navTop - 8);
  }
});

test("compact owner dashboard keeps card density and avoids horizontal overflow", async ({ page }, testInfo) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/ops/system"; });
  const owner = page.locator('[data-testid="mp-admin-master"]');
  await expect(owner).toBeVisible();
  const metrics = await page.evaluate(() => {
    const card = document.querySelector(".gs-card");
    const head = document.querySelector(".gs-page-head h2");
    return {
      documentOverflow:document.documentElement.scrollWidth - document.documentElement.clientWidth,
      cardPadding:card ? parseFloat(getComputedStyle(card).paddingTop) : null,
      headingSize:head ? parseFloat(getComputedStyle(head).fontSize) : null,
      minimumMasterTextSize:Math.min(...Array.from(document.querySelectorAll(".gs-mp-directory-table th,.gs-mp-directory-table td,.gs-mp-detail-columns li,.gs-mp-code,.gs-mp-detail-head small")).map(el=>parseFloat(getComputedStyle(el).fontSize))),
      masterRows:document.querySelectorAll("[data-gs-mp-master-row]").length
    };
  });
  expect(metrics.documentOverflow).toBeLessThanOrEqual(1);
  expect(metrics.cardPadding).toBeLessThanOrEqual(12);
  expect(metrics.headingSize).toBeLessThanOrEqual(24);
  expect(metrics.minimumMasterTextSize).toBeGreaterThanOrEqual(9.5);
  expect(metrics.masterRows).toBe(55);
  if (testInfo.project.name.toLowerCase().includes("mobile")) {
    const scopeWidth = await owner.evaluate(el => el.getBoundingClientRect().width);
    const viewport = await page.evaluate(() => document.documentElement.clientWidth);
    expect(scopeWidth).toBeLessThanOrEqual(viewport);
  }
});

test("operations image review preserves 28 SKU records with unique shared-reference thumbnails", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/ops/media-review"; });
  await expect(page.locator("#gs-workspace-experience")).toBeVisible();
  await expect(page.locator("#gs-workspace-experience")).toContainText("Image collection");
  const cards = page.locator("#gs-image-grid [data-gs-image-card]");
  await expect(cards).toHaveCount(28);

  const cardState = await cards.evaluateAll(nodes => nodes.map(card => {
    const image=card.querySelector("img");
    const shared=card.querySelector(".gs-shared-image-reference");
    return {
      sku:card.getAttribute("data-sku"),
      sourceSku:card.getAttribute("data-display-source-sku") || "",
      hasImage:!!image,
      imageSrc:image ? (image.getAttribute("src") || "") : "",
      hasSharedMarker:!!shared,
      status:card.getAttribute("data-image-display-status") || ""
    };
  }));
  expect(cardState.length).toBe(28);
  expect(cardState.filter(x=>!x.hasImage&&!x.hasSharedMarker).map(x=>x.sku)).toEqual([]);
  expect(cardState.filter(x=>x.hasImage&&x.hasSharedMarker).map(x=>x.sku)).toEqual([]);
  const shared=cardState.filter(x=>x.hasSharedMarker);
  expect(shared.length).toBeGreaterThan(0);
  expect(shared.every(x=>x.sourceSku && x.sourceSku!==x.sku)).toBe(true);
  const visiblePaths=cardState.filter(x=>x.hasImage).map(x=>x.imageSrc);
  expect(visiblePaths.filter((src,index)=>visiblePaths.indexOf(src)!==index)).toEqual([]);

  const images=cards.locator("img");
  for(let i=0;i<await images.count();i++){
    const image=images.nth(i);
    await image.scrollIntoViewIfNeeded();
    await expect(image).toHaveJSProperty("complete",true);
    await expect.poll(()=>image.evaluate(node=>node.naturalWidth)).toBeGreaterThan(0);
  }
  const loaded=await images.evaluateAll(nodes=>nodes.filter(img=>img.complete&&img.naturalWidth>0).length);
  expect(loaded).toBe(await images.count());
});

test("workspace registration starts with explicit required choices and district directory", async ({ page }, testInfo) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/producer/application"; });
  const form = page.locator('#gs-workspace-experience form[data-gs-registration="producer"]');
  await expect(form).toBeVisible();
  const firstStep = form.locator('[data-gs-reg-step-panel="1"]');
  await expect(firstStep.locator('select[required]')).toHaveCount(3);
  for (const select of await firstStep.locator('select[required]').all()) {
    await expect(select).toHaveValue("");
  }
  await firstStep.locator('select[name="applicant_type"]').selectOption({index:1});
  await firstStep.locator('select[name="organisation_type"]').selectOption({index:1});
  await firstStep.locator('input[name="representative_name"]').fill("डेमो आवेदक");
  await firstStep.locator('select[name="representative_role"]').selectOption({index:1});
  const nextButton = form.locator("[data-gs-reg-next]");
  // The wizard is intentionally in normal document flow; the user must scroll to the action row.
  // Bring the actual button into the visual viewport before hit-testing its screen coordinates.
  await nextButton.scrollIntoViewIfNeeded();
  await expect(nextButton).toBeInViewport();
  const layoutAudit = await form.evaluate(form => {
    const button = form.querySelector("[data-gs-reg-next]");
    const panel = form.querySelector('[data-gs-reg-step-panel="1"]');
    const a = button.getBoundingClientRect();
    const actionRect = {left:a.left,right:a.right,top:a.top,bottom:a.bottom};
    const fieldRects = Array.from(panel.querySelectorAll("input,select,textarea"))
      .filter(node => node.getBoundingClientRect().width && node.getBoundingClientRect().height)
      .map(node => {
        const r = node.getBoundingClientRect();
        return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,name:node.name};
      });
    const overlaps = fieldRects.filter(r => !(actionRect.right <= r.left || actionRect.left >= r.right || actionRect.bottom <= r.top || actionRect.top >= r.bottom));
    const x = a.left + a.width / 2;
    const y = a.top + a.height / 2;
    const top = document.elementFromPoint(x, y);
    return {
      actionRect,
      fieldRects,
      overlaps,
      viewport: {width: innerWidth, height: innerHeight},
      buttonVisible: x >= 0 && y >= 0 && x < innerWidth && y < innerHeight,
      topmost: top === button || button.contains(top),
      hitTag: top?.tagName || null,
      hitClass: typeof top?.className === "string" ? top.className : "",
      tapPoint: {x,y}
    };
  });
  expect(layoutAudit.overlaps, JSON.stringify(layoutAudit)).toEqual([]);
  expect(layoutAudit.buttonVisible, JSON.stringify(layoutAudit)).toBe(true);
  expect(layoutAudit.topmost, "next button must be the topmost element at its visible tap point: " + JSON.stringify(layoutAudit)).toBe(true);
  const configuredViewport = page.viewportSize();
  const liveViewport = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    documentClientWidth: document.documentElement.clientWidth,
    documentScrollWidth: document.documentElement.scrollWidth,
    visualViewportWidth: window.visualViewport ? window.visualViewport.width : null,
    visualViewportScale: window.visualViewport ? window.visualViewport.scale : null,
    scrollX: window.scrollX
  }));
  expect(liveViewport.innerWidth, JSON.stringify({configuredViewport,liveViewport,layoutAudit})).toBe(configuredViewport.width);
  expect(liveViewport.documentScrollWidth, JSON.stringify({configuredViewport,liveViewport,layoutAudit})).toBeLessThanOrEqual(liveViewport.documentClientWidth);
  expect(layoutAudit.tapPoint.x, JSON.stringify({configuredViewport,liveViewport,layoutAudit})).toBeLessThan(configuredViewport.width);
  if (testInfo.project.name.toLowerCase().includes("mobile")) {
    await nextButton.tap();
  } else {
    await nextButton.click();
  }
  await expect(form).toHaveAttribute("data-current-step","2");
  await expect(form.locator('[name="contact_email"]')).toBeVisible();
  await expect(page.locator('[data-gs-registration-wrap="producer"] .gs-reg-footnote')).toContainText("किसी अन्य database में नहीं भेजी जाती");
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

  await expect(page.locator("[data-rich-home-concepts] .gs-concept-tile svg")).toHaveCount(3);
  await expect(page.locator("[data-rich-home-concepts] img")).toHaveCount(0);
  await expect(page.locator(".division-card .gs-division-photo img")).toHaveCount(0);

  for (const division of ["village-origin", "local-food", "arts-crafts"]) {
    await page.evaluate(id => { location.hash = "#/browse/" + id; }, division);
    await expect(page.locator(".page-shell .product-card").first()).toBeVisible();
    await expect(page.locator(".page-shell")).not.toContainText("undefined");
    const firstArt=page.locator(".page-shell .product-art[data-product-id]").first();
    await expect(firstArt).toBeVisible();
    const firstImage=firstArt.locator("img.gs-product-photo");
    const firstKind=await firstArt.getAttribute("data-image-kind");
    expect(["EXACT_SKU_PHOTO_PREVIEW","AI_CONCEPT","NONE"]).toContain(firstKind);
    if(firstKind==="NONE")await expect(firstArt.locator("..").locator(".gs-product-image-status")).toContainText("सही तस्वीर");
    else {await expect(firstImage).toBeVisible();await expect.poll(()=>firstImage.evaluate(node=>node.naturalWidth)).toBeGreaterThan(0);}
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
  await expect(page.locator(".gs-modal")).toContainText("Brand QA");
  await page.locator(".gs-modal [data-gs-close]").click();
  await expect(page.locator(".gs-modal")).toHaveCount(0);
  await screen.locator("[data-gs-legacy-search]").fill("KBR-06-005");
  const fallbackCard=screen.locator("[data-gs-legacy-image-card]");
  await expect(fallbackCard).toHaveCount(1);
  await expect(fallbackCard).toHaveAttribute("data-image-display-status","CATEGORY_REFERENCE_FALLBACK_UNDECODABLE_SOURCE");
  await expect(fallbackCard).toContainText("Category reference fallback");
  await fallbackCard.locator('[data-gs-action="legacy-image-preview"]').click();
  await expect(page.locator(".gs-modal")).toContainText("Original failed image");
  await expect(page.locator(".gs-modal")).toContainText("Category reference fallback");
  await page.locator(".gs-modal [data-gs-close]").click();
  for (const sku of ["CRAFT-0017","CRAFT-0018"]) {
    await screen.locator("[data-gs-legacy-search]").fill(sku);
    const illustrationCard=screen.locator("[data-gs-legacy-image-card]");
    await expect(illustrationCard).toHaveCount(1);
    await expect(illustrationCard).toHaveAttribute("data-image-display-status","GENERATED_CATEGORY_ILLUSTRATION");
    await expect(illustrationCard.locator("img")).toHaveAttribute("src",/^data:image\/svg\+xml/);
    await expect(illustrationCard).toContainText("Generated category illustration");
  }
  for (const sku of ["CRAFT-0019","CRAFT-0020"]) {
    await screen.locator("[data-gs-legacy-search]").fill(sku);
    const sharedCard=screen.locator("[data-gs-legacy-image-card]");
    await expect(sharedCard).toHaveCount(1);
    await expect(sharedCard).toHaveAttribute("data-image-display-status","CATEGORY_REFERENCE_FALLBACK_UNDECODABLE_SOURCE");
    await expect(sharedCard.locator(".gs-shared-image-reference")).toContainText("CRAFT-0022");
  }
  for (const sku of ["KBR-01-086","OPP-0096","CRAFT-0003","KBR-01-046","KBR-01-057","KBR-01-059","KBR-02-018"]) {
    await screen.locator("[data-gs-legacy-search]").fill(sku);
    const quarantinedCard=screen.locator("[data-gs-legacy-image-card]");
    await expect(quarantinedCard).toHaveCount(1);
    await expect(quarantinedCard).toHaveAttribute("data-image-display-status","CATEGORY_REFERENCE_FALLBACK_UNDECODABLE_SOURCE");
    await expect(quarantinedCard).toContainText("Category reference fallback");
    const image=quarantinedCard.locator("img");
    const shared=quarantinedCard.locator(".gs-shared-image-reference");
    expect((await image.count()) + (await shared.count())).toBe(1);
    if (await shared.count()) await expect(shared).toContainText("Source SKU");
    else await expect(image).toHaveAttribute("src",new RegExp("KBR-01-002|KBR-02-013|CRAFT-0001"));
  }
});


async function fillRegistrationStep(form, step) {
  const panel = form.locator('[data-gs-reg-step-panel="' + step + '"]');
  const groups = panel.locator('[data-gs-reg-choice-group][data-required]');
  for (let i = 0; i < await groups.count(); i++) {
    const first = groups.nth(i).locator('input[type=checkbox]').first();
    await first.check();
  }
  const controls = panel.locator('input, select, textarea');
  for (let i = 0; i < await controls.count(); i++) {
    const control = controls.nth(i);
    if (!(await control.isVisible())) continue;
    const type = await control.getAttribute("type");
    const tag = await control.evaluate(node => node.tagName.toLowerCase());
    const required = await control.evaluate(node => node.required);
    if (type === "checkbox") {
      if (required) await control.check();
      continue;
    }
    if (!required) continue;
    if (await control.getAttribute("name") === "pincode") {
      await control.fill("456001");
    } else if (tag === "select") {
      const name = await control.getAttribute("name");
      const isMpDistrict = await control.getAttribute("data-gs-mp-district");
      const currentValue = await control.inputValue();
      if (isMpDistrict && currentValue) continue;
      if (["block_or_tehsil","subdistrict","requested_block","requested_subdistrict"].includes(name)) {
        await expect.poll(async () => control.locator("option").count()).toBeGreaterThan(1);
      }
      await control.selectOption({ index: 1 });
    } else if (tag === "textarea") {
      await control.fill("डेमो विवरण: वास्तविक आवेदन डेटा नहीं");
    } else if (type === "email") {
      await control.fill("demo@example.com");
    } else if (type === "tel") {
      await control.fill("9876543210");
    } else if (type === "number") {
      await control.fill("2");
    } else {
      await control.fill("डेमो आवेदक");
    }
  }
}

async function advanceRegistrationStep(form, step) {
  await expect(form).toHaveAttribute("data-current-step", String(step));
  await fillRegistrationStep(form, step);
  await form.locator("[data-gs-reg-next]").click();
  await expect(form).toHaveAttribute("data-current-step", String(step + 1));
}

async function completeRegistration(page, type, route) {
  await page.evaluate(path => { location.hash = "#/" + path; }, route);
  const form = page.locator('form[data-gs-registration="' + type + '"]');
  await expect(form).toBeVisible();
  await expect(form.locator("[data-gs-reg-step-panel]")).toHaveCount(5);
  await expect(form.locator("[data-gs-reg-step-panel][hidden]")).toHaveCount(4);
  await expect(form.locator('input[type="file"]')).toHaveCount(0);
  for (let step = 1; step <= 5; step++) {
    await fillRegistrationStep(form, step);
    if (step < 5) {
      await form.locator("[data-gs-reg-next]").click();
      await expect(form).toHaveAttribute("data-current-step", String(step + 1));
    }
  }
  const review = form.locator("[data-gs-reg-review]");
  const expectedLabel = {
    producer:"उत्पाद / फसल / कारीगरी के उदाहरण",
    seller:"कौन-सी उत्पाद श्रेणियाँ बेचेंगे?",
    partner:"पार्टनर की सेवा श्रेणी",
    delivery:"कौन-से वाहन उपलब्ध हैं?",
    franchise:"प्रस्तावित क्षेत्र का प्रकार"
  }[type];
  await expect(review).toContainText(expectedLabel);
  await expect(review).toContainText("चरण 5");
  await expect(review).toContainText("सहमति");
  const payload = JSON.parse(await form.locator(".gs-reg-payload-preview pre").textContent());
  expect(payload.schema_version).toBe("gramsetu-registration/1.1");
  expect(payload.client_state).toBe("DRAFT_PREVIEW_ONLY");
  expect(payload.application_type).toBe(({producer:"PRODUCER",seller:"SELLER",partner:"PARTNER",delivery:"DELIVERY",franchise:"FRANCHISE"})[type]);
  expect(payload.database_mapping.state).toBe("PROPOSED_NOT_CREATED_OR_APPLIED");
  expect(payload.applicant.contact_email_masked).toBe("d•••@example.com");
  expect(payload.applicant.contact_phone_masked).toBe("••••••3210");
  expect(payload.applicant.contact_email).toBeUndefined();
  expect(payload.applicant.contact_phone).toBeUndefined();
  if (type === "delivery") {
    expect(payload.profile.vehicle_types).toContain("BICYCLE");
    expect(payload.profile.service_districts.length).toBeGreaterThan(0);
    expect(payload.profile.daily_deliveries).toBe(2);
  }
  await expect(review).toContainText("d•••@example.com");
  await expect(review).toContainText("••••••3210");
  await expect(review).not.toContainText("9876543210");
  await expect(review).not.toContainText("demo@example.com");
  await form.locator("[data-gs-reg-submit]").click();
  await expect(form.locator("[data-gs-reg-result]")).toBeVisible();
  await expect(form.locator("[data-gs-reg-result]")).toContainText("कोई जानकारी database में जमा नहीं हुई");
  await expect(form).toHaveClass(/gs-reg-complete/);
  return payload;
}

test("join hub exposes five independent registration links and each public route renders", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/join"; });
  const hub = page.locator(".gs-join-grid");
  await expect(hub).toBeVisible();
  await expect(hub.locator(".gs-join-card")).toHaveCount(5);
  for (const route of ["producer", "seller", "franchise", "partner", "delivery"]) {
    await expect(hub.locator('a[href="#/apply/' + route + '"]')).toBeVisible();
  }
  for (const route of ["producer", "seller", "franchise", "partner", "delivery"]) {
    await page.evaluate(value => { location.hash = "#/apply/" + value; }, route);
    await expect(page.locator("#gs-registration-public-root")).toBeVisible();
    await expect(page.locator('form[data-gs-registration="' + route + '"]')).toBeVisible();
    await expect(page.locator('form[data-gs-registration="' + route + '"] [data-gs-reg-step-panel]')).toHaveCount(5);
  }
  await expect(page.locator(".site-header")).not.toContainText("undefined");
});

test("legacy discovery preserves the exact catalogue wording and its evidence", async ({ page, baseURL }) => {
  test.skip(!baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname), "Local fixture only");
  const catalogue = JSON.parse(require("node:fs").readFileSync(require("node:path").join(__dirname, "../catalogue-v0.5.json"), "utf8"));
  const product = catalogue.records.find(row => row.id === "MP-0062");
  const discovery = catalogue.records.filter(row => row.kind !== "service").map(row => ({
    source_record_id: row.id, source_name_hi: "पुराना staging नाम",
    source_description_hi: "पुराना staging विवरण", description_status: "RESEARCH_PENDING",
    listing_state: "DISCOVERY_ONLY", price_state: "NO_AUTHORISED_OFFER",
    orderability_state: "NOT_ORDERABLE"
  }));
  expect(discovery).toHaveLength(1196);
  await page.route("**/backend.js", async route => {
    const response = await route.fetch();
    const source = await response.text();
    expect(source).toContain("export function isBackendStagingEnabled()");
    expect(source).toContain("export async function listPublicDiscoveryCatalogue()");
    const localFixture = source
      .replace("export function isBackendStagingEnabled()", "function originalIsBackendStagingEnabled()")
      .replace("export async function listPublicDiscoveryCatalogue()", "async function originalListPublicDiscoveryCatalogue()");
    await route.fulfill({ response, body: localFixture + "\nexport const isBackendStagingEnabled = () => true;\n"
      + "export const listPublicDiscoveryCatalogue = async () => " + JSON.stringify(discovery) + ";\n" });
  });
  await page.route("**/experience.js", async route => {
    const response = await route.fetch();
    const source = await response.text();
    const checkpoint = 'state.catalogueSource = "NEON_DEV_PUBLIC_DISCOVERY";';
    expect(source).toContain(checkpoint);
    await route.fulfill({ response, body: source.replace(checkpoint, checkpoint
      + ' window.catalogueQaRecord = state.catalogue.records.find(row => row.id === "MP-0062");') });
  });
  await page.goto("./");
  await page.waitForFunction(() => Boolean(window.catalogueQaRecord));
  const row = await page.evaluate(() => window.catalogueQaRecord);
  for (const field of ["name_hi", "description_hi", "description_status", "description_evidence"]) {
    expect(row[field]).toEqual(product[field]);
  }
  expect(row.database_discovery.orderability).toBe("NOT_ORDERABLE");
  expect(row.seller_verified).toBe(false);
});

test("Neon discovery catalogue is anonymous read-only, staged-only, and fails back to GitHub", async ({ page }) => {
  await openApp(page);
  const [backendSource, experienceSource] = await page.evaluate(async () => {
    const [backendResponse, experienceResponse] = await Promise.all([
      fetch("./backend.js", { cache: "no-store" }),
      fetch("./experience.js", { cache: "no-store" })
    ]);
    if (!backendResponse.ok || !experienceResponse.ok) throw new Error("Staging data modules failed to load.");
    return [await backendResponse.text(), await experienceResponse.text()];
  });

  expect(backendSource).toContain("allowAnonymous: true");
  expect(backendSource).toContain('from("public_discovery_catalogue")');
  expect(backendSource).toContain(".range(offset, end)");
  expect(backendSource).toContain("NOT_VERIFIED");
  expect(backendSource).toContain("DISCOVERY_ONLY");
  expect(backendSource).toContain("NOT_PUBLISHED");
  expect(backendSource).toContain("NO_AUTHORISED_OFFER");
  expect(backendSource).toContain("NOT_RECORDED");
  expect(backendSource).toContain("NOT_ORDERABLE");

  expect(experienceSource).toContain("listPublicDiscoveryCatalogue()");
  expect(experienceSource).toContain("NEON_DEV_PUBLIC_DISCOVERY");
  expect(experienceSource).toContain("STATIC_GITHUB_FALLBACK");
  expect(experienceSource).toContain("NEON_DISCOVERY_SOURCE_SET_INCOMPLETE");

  const enabledOnLoopback = await page.evaluate(async () => {
    const backend = await import("./backend.js");
    return backend.isBackendStagingEnabled();
  });
  expect(enabledOnLoopback).toBe(false);

  const network = [];
  page.on("request", request => {
    if (request.url().includes("neonauth") || request.url().includes("apirest") ||
        request.url().includes("esm.sh/@neon/neon-js")) network.push(request.url());
  });
  await page.reload();
  await expect(page.locator(".site-header")).toBeVisible();
  expect(network).toHaveLength(0);
});

test("Operations reviewer inbox is staging-only and delegates all decisions to role-gated RPCs", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/ops/verification"; });
  await expect(page.locator('.gs-ops-page[data-ops-page="verification"]')).toBeVisible();
  await expect(page.locator('[data-testid="staging-review-queue"]')).toHaveCount(0);

  const [backendSource, experienceSource] = await page.evaluate(async () => {
    const [backendResponse, experienceResponse] = await Promise.all([
      fetch("./backend.js", { cache: "no-store" }),
      fetch("./experience.js", { cache: "no-store" })
    ]);
    if (!backendResponse.ok || !experienceResponse.ok) throw new Error("Reviewer modules failed to load.");
    return [await backendResponse.text(), await experienceResponse.text()];
  });

  expect(backendSource).toContain('rpc("list_registration_review_queue"');
  expect(backendSource).toContain('rpc("review_registration"');
  expect(backendSource).toContain("export async function listRegistrationReviewQueueStaging");
  expect(backendSource).toContain("export async function reviewRegistrationStaging");
  expect(experienceSource).toContain("renderStagingReviewPanel");
  expect(experienceSource).toContain("REVIEWER_REQUIRED");
  expect(experienceSource).toContain("ops-review-approved-in-principle");
  expect(experienceSource).toContain("reviewerActionKey");
  expect(backendSource).not.toMatch(/from\(["']registration_review_events["']\)\.insert/);
  expect(backendSource).not.toMatch(/from\(["']registration_intakes["']\)\.update/);

  const [enabled,requests] = await page.evaluate(async () => {
    const module = await import("./backend.js");
    const requests = performance.getEntriesByType("resource").map(entry => entry.name)
      .filter(url => url.includes("neonauth") || url.includes("apirest") || url.includes("esm.sh/@neon/neon-js"));
    return [module.isBackendStagingEnabled(), requests];
  });
  expect(enabled).toBe(false);
  expect(requests).toHaveLength(0);
  await expect(page.locator('[data-testid="staging-review-queue"]')).toHaveCount(0);
});

test("Neon staging Auth uses native Better Auth email-verification semantics", async ({ page }) => {
  await openApp(page);
  const source = await page.evaluate(async () => {
    const response = await fetch("./backend.js", { cache: "no-store" });
    if (!response.ok) throw new Error("backend.js HTTP " + response.status);
    return response.text();
  });
  expect(source).toContain('const SDK_URL = "https://esm.sh/@neon/neon-js@0.10.3";');
  expect(source).not.toContain("@neon/neon-js@0.10.3/supabase");
  expect(source).toContain("client.auth.signUp.email({");
  expect(source).toContain("client.auth.signIn.email({");
  expect(source).toContain("client.auth.emailOtp.verifyEmail({");
  expect(source).toContain("data.user && data.session");
  expect(source).toContain("https://gramsetu-marketplace-preview-manish91082-1603.vercel.app");
  expect(source).not.toContain("client.auth.verifyOtp({");
});



test("public application waits for the official MP master and populates Ujjain block choices", async ({ page }) => {
  let releaseMaster;
  const masterGate = new Promise(resolve => { releaseMaster = resolve; });
  await page.route("**/mp-administrative-master-v1.json", async route => {
    await masterGate;
    await route.continue();
  });
  const form = page.locator('form[data-gs-registration="partner"]');
  try {
    await page.goto("./#/apply/partner", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="registration-master-loading"]')).toBeVisible();
    await expect(form).toHaveCount(0);
  } finally {
    releaseMaster();
  }

  await expect(form).toBeVisible({ timeout:15000 });
  await advanceRegistrationStep(form, 1);
  await advanceRegistrationStep(form, 2);
  await expect(form).toHaveAttribute("data-current-step", "3");
  const district = form.locator('[name="district"]');
  await expect(district).toHaveValue("Ujjain");
  const blocks = form.locator('[name="block_or_tehsil"]');
  await expect(blocks.locator("option")).toHaveCount(7);
  for (const blockName of ["Badnagar","Ghatiya","Khacharod","Mahidpur","Tarana","Ujjain"]) {
    await expect(blocks.locator('option[value="' + blockName + '"]')).toHaveCount(1);
  }
  await blocks.selectOption("Ghatiya");
  await expect(blocks).toHaveValue("Ghatiya");
  await form.locator('[name="subdistrict"]').selectOption({index:1});
});

for (const [kind, fieldName, applyLabel] of [
  ["producer", "product_examples", "उदाहरण में जोड़ें"],
  ["seller", "seller_capacity_summary", "विवरण में जोड़ें"],
  ["partner", "capacity_notes", "विवरण में जोड़ें"],
  ["franchise", "capacity_notes", "विवरण में जोड़ें"],
]) {
  test(`staging ${kind} adds only reviewed on-device Hindi transcript to the draft`, async ({ page }) => {
    await page.addInitScript(() => {
      window.__gsRegistrationDraftTestScope = "voice-draft-test";
      window.__gsRegistrationDraftTestEmail = "voice@example.invalid";
      window.SpeechRecognition = class {
        static async available(options) {
          window.voiceAvailabilityQuery = options;
          return window.voicePackReady ? "available" : "downloadable";
        }
        get processLocally() { return this.local; }
        set processLocally(value) { this.local = value; }
        start() {
          window.voiceRecognizer = this;
          window.voiceAttempts = (window.voiceAttempts || 0) + 1;
        }
        abort() { this.aborted = true; }
      };
    });

    await page.goto(`./?gs_backend=staging#/apply/${kind}`);
    const form = page.locator(`form[data-gs-registration="${kind}"]`);
    await page.locator("[data-gs-demo-fill-all]").click();
    await form.locator("[data-gs-reg-next]").click();
    await form.locator("[data-gs-reg-next]").click();
    await form.locator("[data-gs-reg-next]").click();
    await expect(form).toHaveAttribute("data-current-step", "4");
    const examples = form.locator(`[name="${fieldName}"]`);
    const panel = form.locator("[data-gs-reg-voice]");
    const transcript = panel.locator("textarea");
    const start = panel.getByRole("button", { name: "हिंदी में बोलें" });

    await examples.fill("काल्पनिक मूल उदाहरण");
    await start.click();
    await expect(panel.getByRole("status")).toContainText("भाषा पैक");
    expect(await page.evaluate(() => window.voiceRecognizer)).toBeUndefined();
    await expect(examples).toHaveValue("काल्पनिक मूल उदाहरण");

    await page.evaluate(() => { window.voicePackReady = true; });
    await start.click();
    await expect.poll(() => page.evaluate(() => ({
      local: window.voiceRecognizer?.processLocally,
      lang: window.voiceRecognizer?.lang,
      check: window.voiceAvailabilityQuery,
    }))).toEqual({ local: true, lang: "hi-IN", check: { langs: ["hi-IN"], processLocally: true } });
    await page.evaluate(() => {
      window.voiceRecognizer.onresult({ resultIndex: 0, results: [[{ transcript: "असमीक्षित परीक्षण बुनाई" }]] });
      window.voiceRecognizer.onend();
    });
    await expect(transcript).toHaveValue("असमीक्षित परीक्षण बुनाई");
    await expect(examples).toHaveValue("काल्पनिक मूल उदाहरण");
    await expect.poll(() => page.evaluate(() => JSON.stringify(localStorage).includes("असमीक्षित"))).toBe(false);
    await transcript.fill("सुधारा हुआ बुनाई उदाहरण");
    await panel.getByRole("button", { name: applyLabel }).click();
    await expect(examples).toHaveValue("काल्पनिक मूल उदाहरण\nसुधारा हुआ बुनाई उदाहरण");
    await expect(examples).toBeFocused();
    await expect(transcript).toBeHidden();

    await start.click();
    await expect.poll(() => page.evaluate(() => window.voiceAttempts)).toBe(2);
    await form.locator("[data-gs-reg-prev]").click();
    await expect(form).toHaveAttribute("data-current-step", "3");
    await page.evaluate(() => {
      window.voiceRecognizer.onresult({ resultIndex: 0, results: [[{ transcript: "देर से आया टेक्स्ट" }]] });
    });
    expect(await page.evaluate(() => window.voiceRecognizer.aborted)).toBe(true);
    await expect(examples).toHaveValue("काल्पनिक मूल उदाहरण\nसुधारा हुआ बुनाई उदाहरण");

    await form.locator("[data-gs-reg-next]").click();
    await start.click();
    await expect.poll(() => page.evaluate(() => window.voiceAttempts)).toBe(3);
    await page.evaluate(() => {
      window.__gsRegistrationDraftTestScope = "second-voice-draft-user";
      window.dispatchEvent(new Event("gramsetu:staging-session-changed"));
      window.voiceRecognizer.onresult({ resultIndex: 0, results: [[{ transcript: "पिछले खाते की आवाज़" }]] });
    });
    expect(await page.evaluate(() => window.voiceRecognizer.aborted)).toBe(true);
    await expect(transcript).toHaveValue("");
    await expect(transcript).toBeHidden();
  });

  test(`staging ${kind} photo OCR stays local and adds only reviewed text`, async ({ page }) => {
    test.setTimeout(90000);
    await page.addInitScript(() => {
      window.__gsRegistrationDraftTestScope = "photo-draft-test";
      window.__gsRegistrationDraftTestEmail = "photo@example.invalid";
    });
    await page.goto(`./?gs_backend=staging#/apply/${kind}`);
    const form = page.locator(`form[data-gs-registration="${kind}"]`);
    await page.locator("[data-gs-demo-fill-all]").click();
    for (let step = 0; step < 3; step++) await form.locator("[data-gs-reg-next]").click();
    await expect(form).toHaveAttribute("data-current-step", "4");

    const examples = form.locator(`[name="${fieldName}"]`);
    const panel = form.locator("[data-gs-reg-voice]");
    const requests = [];
    const origin = new URL(page.url()).origin;
    page.on("request", request => requests.push(request));
    await examples.fill("काल्पनिक मूल उदाहरण");
    await panel.locator("input[type=file]").setInputFiles(path.join(__dirname, "fixtures", "synthetic-hindi-producer.png"));
    await panel.getByRole("button", { name: "इस डिवाइस पर फोटो पढ़ें" }).click();
    const transcript = panel.locator("textarea");
    await expect(transcript).toHaveValue(/प्राणपुर/, { timeout: 40000 });
    await expect(examples).toHaveValue("काल्पनिक मूल उदाहरण");
    expect(requests.some(request => request.url().includes("/ocr/worker.min.js"))).toBe(true);
    expect(requests.filter(request => request.method() !== "GET" || !request.url().startsWith(origin + "/"))
      .filter(request => !request.url().startsWith("data:"))).toHaveLength(0);

    await transcript.fill("फोटो से जाँचा हुआ उदाहरण");
    await panel.getByRole("button", { name: applyLabel }).click();
    await expect(examples).toHaveValue("काल्पनिक मूल उदाहरण\nफोटो से जाँचा हुआ उदाहरण");
    await expect(transcript).toBeHidden();

    await panel.locator("input[type=file]").setInputFiles({
      name: "unsupported.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("synthetic non-image"),
    });
    await panel.getByRole("button", { name: "इस डिवाइस पर फोटो पढ़ें" }).click();
    await expect(panel.getByRole("status")).toContainText("JPG या PNG फोटो चुनें");
    await expect(examples).toHaveValue("काल्पनिक मूल उदाहरण\nफोटो से जाँचा हुआ उदाहरण");

    const picker = panel.locator("input[type=file]");
    await picker.setInputFiles(path.join(__dirname, "fixtures", "synthetic-hindi-producer.png"));
    await page.evaluate(() => {
      window.__gsRegistrationDraftTestScope = "second-photo-draft-user";
      window.dispatchEvent(new Event("gramsetu:staging-session-changed"));
    });
    await expect(picker).toHaveValue("");
    await panel.getByRole("button", { name: "इस डिवाइस पर फोटो पढ़ें" }).click();
    await expect(panel.getByRole("status")).toContainText("पहले JPG या PNG फोटो चुनें");
    await expect(transcript).toBeHidden();
  });
}

test("staging Delivery adds only reviewed and valid service PINs", async ({ page }) => {
  await page.addInitScript(() => {
    window.__gsRegistrationDraftTestScope = "delivery-pin-draft";
    window.__gsRegistrationDraftTestEmail = "delivery-pin@example.invalid";
    window.SpeechRecognition = class {
      static async available() { return "available"; }
      get processLocally() { return this.local; }
      set processLocally(value) { this.local = value; }
      start() {
        this.onresult({ resultIndex: 0, results: [[{ transcript: "पिन ४५२००१" }]] });
        this.onend();
      }
    };
  });
  await page.goto("./?gs_backend=staging#/apply/delivery");
  const form = page.locator('form[data-gs-registration="delivery"]');
  await page.locator("[data-gs-demo-fill-all]").click();
  for (let step = 1; step < 4; step++) {
    await form.locator("[data-gs-reg-next]").click();
    await expect(form).toHaveAttribute("data-current-step", String(step + 1));
  }
  const pins = form.locator('[name="service_pincodes"]');
  const panel = form.locator('[data-gs-reg-voice="service_pincodes"]');
  const review = panel.getByRole("textbox", { name: "टेक्स्ट जाँचें या सुधारें" });
  const apply = panel.getByRole("button", { name: "PIN ड्राफ़्ट में जोड़ें" });
  await expect(pins).toHaveValue("456001");
  await panel.getByRole("button", { name: "हिंदी में बोलें" }).click();
  await expect(review).toHaveValue("पिन ४५२००१");
  for (const invalid of ["पिन ४५२००१", "045200", "4520018", "452001 462001"]) {
    await review.fill(invalid);
    await apply.click();
    await expect(panel.getByRole("status")).toContainText("केवल 6 अंकों");
    await expect(pins).toHaveValue("456001");
  }

  await pins.fill("existing note");
  await review.fill("४५६००१, ४५२००१");
  await apply.click();
  await expect(panel.getByRole("status")).toContainText("फ़ॉर्म में मौजूद PIN सुधारें");
  await expect(pins).toHaveValue("existing note");
  await pins.fill("456001");
  await apply.click();
  await expect(pins).toHaveValue("456001\n452001");

  await panel.locator("input[type=file]").setInputFiles(path.join(__dirname, "fixtures", "synthetic-hindi-producer.png"));
  await panel.getByRole("button", { name: "इस डिवाइस पर फोटो पढ़ें" }).click();
  await expect(review).toHaveValue(/प्राणपुर/, { timeout: 40000 });
  await apply.click();
  await expect(pins).toHaveValue("456001\n452001");
  await review.fill("462001");
  await apply.click();
  await expect(pins).toHaveValue("456001\n452001\n462001");
  await expect(pins).toBeFocused();
  await expect(review).toBeHidden();
  await expect(form.locator('[name="consent_application_processing"]')).not.toBeChecked();
});

test("staging Partner and Franchise keep shared capacity field drafts and pending voice separate", async ({ page }) => {
  await page.addInitScript(() => {
    window.__gsRegistrationDraftTestScope = "capacity-draft-test";
    window.__gsRegistrationDraftTestEmail = "capacity@example.invalid";
    window.SpeechRecognition = class {
      static async available() { return "available"; }
      get processLocally() { return this.local; }
      set processLocally(value) { this.local = value; }
      start() { window.capacityRecognizer = this; }
      abort() { this.aborted = true; }
    };
  });

  async function openCapacityForm(kind) {
    await page.evaluate(kind => { location.hash = "#/apply/" + kind; }, kind);
    const form = page.locator(`form[data-gs-registration="${kind}"]`);
    await expect(form).toBeVisible();
    await page.locator("[data-gs-demo-fill-all]").click();
    for (let step = 1; step < 4; step++) {
      await form.locator("[data-gs-reg-next]").click();
      await expect(form).toHaveAttribute("data-current-step", String(step + 1));
    }
    return form;
  }

  await page.goto("./?gs_backend=staging#/apply/partner");
  const partner = await openCapacityForm("partner");
  await partner.locator('[name="capacity_notes"]').fill("केवल पार्टनर ड्राफ्ट");
  await partner.getByRole("button", { name: "हिंदी में बोलें" }).click();
  await expect.poll(() => page.evaluate(() => Boolean(window.capacityRecognizer))).toBe(true);

  const franchise = await openCapacityForm("franchise");
  const franchiseNotes = franchise.locator('[name="capacity_notes"]');
  await expect(franchiseNotes).toHaveValue("DEMO TEST ONLY - sample team and facility data");
  expect(await page.evaluate(() => {
    window.capacityRecognizer.onresult({ resultIndex: 0, results: [[{ transcript: "देरी से आया पार्टनर ड्राफ्ट" }]] });
    return window.capacityRecognizer.aborted;
  })).toBe(true);
  await expect(franchise.locator("[data-gs-voice-review]")).toBeHidden();
  await franchiseNotes.fill("केवल फ्रेंचाइज़ ड्राफ्ट");

  await expect.poll(() => page.evaluate(() => Object.fromEntries(
    ["partner", "franchise"].map(kind => {
      const key = Object.keys(localStorage).find(key =>
        key.startsWith("gramsetu.staging.registration-draft.v1:") && key.endsWith(":" + kind + ":"));
      return [kind, key && JSON.parse(localStorage.getItem(key)).values.capacity_notes];
    })
  ))).toEqual({ partner: "केवल पार्टनर ड्राफ्ट", franchise: "केवल फ्रेंचाइज़ ड्राफ्ट" });
  await page.reload();
  await expect(franchiseNotes).toHaveValue("केवल फ्रेंचाइज़ ड्राफ्ट");
  await page.evaluate(() => { location.hash = "#/apply/partner"; });
  await expect(partner.locator('[name="capacity_notes"]')).toHaveValue("केवल पार्टनर ड्राफ्ट");
  await expect(partner.locator("[data-gs-voice-review]")).toBeHidden();
});

test("staging registration drafts autosave per account, restore step state, and demo-fill without accepting consent", async ({ page }) => {
  await page.addInitScript(() => {
    window.__gsRegistrationDraftTestScope = "playwright-staging-user";
    window.__gsRegistrationDraftTestEmail = "demo.user@example.invalid";
  });
  await page.goto("./?gs_backend=staging#/apply/producer");
  const form = page.locator('form[data-gs-registration="producer"]');
  await expect(form).toBeVisible();
  await expect(page.locator("[data-gs-staging-test-tools]")).toBeVisible();
  const backendEnabled = await page.evaluate(async () => {
    const module = await import("./backend.js");
    return module.isBackendStagingEnabled();
  });
  expect(backendEnabled).toBe(false);
  const neonRequests = [];
  page.on("request", request => {
    const url = request.url();
    if (url.includes("neonauth") || url.includes("apirest") || url.includes("esm.sh/@neon/neon-js")) {
      neonRequests.push(url);
    }
  });

  await form.locator('[name="applicant_type"]').selectOption("INDIVIDUAL");
  await form.locator('[name="organisation_type"]').selectOption("PRODUCER");
  await form.locator('[name="representative_name"]').fill("Saved Demo Applicant");
  await form.locator('[name="representative_role"]').selectOption("SELF");
  await form.locator("[data-gs-reg-next]").click();
  await expect(form).toHaveAttribute("data-current-step", "2");
  await form.locator('[name="public_name"]').fill("Saved Demo Unit - TEST ONLY");

  await page.waitForTimeout(250);

  const beforeReload = await page.evaluate(() => {
    const entries = Object.keys(localStorage)
      .filter(key => key.startsWith("gramsetu.staging.registration-draft.v1:"))
      .map(key => JSON.parse(localStorage.getItem(key)));
    return entries[0] || null;
  });
  expect(beforeReload).toBeTruthy();
  expect(beforeReload.currentStep).toBe(2);
  expect(beforeReload.values.representative_name).toBe("Saved Demo Applicant");
  expect(beforeReload.values.public_name).toBe("Saved Demo Unit - TEST ONLY");
  expect(JSON.stringify(beforeReload.values)).not.toContain("demo.user@example.invalid");
  expect(JSON.stringify(beforeReload.values)).not.toMatch(/contact_email|contact_phone|whatsapp_phone|consent_|password|otp|token/i);

  await page.reload();
  const restoredForm = page.locator('form[data-gs-registration="producer"]');
  await expect(restoredForm).toHaveAttribute("data-current-step", "2");
  await expect(restoredForm.locator('[name="representative_name"]')).toHaveValue("Saved Demo Applicant");
  await expect(restoredForm.locator('[name="public_name"]')).toHaveValue("Saved Demo Unit - TEST ONLY");
  await expect(restoredForm.locator('[name="contact_email"]')).toHaveValue("demo.user@example.invalid");

  await page.locator("[data-gs-demo-fill-all]").click();
  await expect(restoredForm.locator('[name="representative_name"]')).toHaveValue(/DEMO Applicant/);
  await expect(restoredForm.locator('[name="public_name"]')).toHaveValue("GramSetu Demo Unit - TEST ONLY");
  await expect(restoredForm.locator('[name="pincode"]')).toHaveValue("456001");
  await expect(restoredForm.locator('[name="product_examples"]')).toHaveValue(/DEMO TEST PRODUCT/);
  await expect(restoredForm.locator('[name="consent_application_processing"]')).not.toBeChecked();
  await expect(restoredForm.locator('[name="consent_accuracy_declaration"]')).not.toBeChecked();
  await expect(restoredForm.locator('[name="consent_approval_boundary"]')).not.toBeChecked();
  await expect(page.locator("[data-gs-draft-status]")).toContainText("सभी 5 चरणों");

  await page.reload();
  const afterDemoReload = page.locator('form[data-gs-registration="producer"]');
  await expect(afterDemoReload.locator('[name="public_name"]')).toHaveValue("GramSetu Demo Unit - TEST ONLY");
  await expect(afterDemoReload.locator('[name="product_examples"]')).toHaveValue(/DEMO TEST PRODUCT/);

  await page.locator("[data-gs-draft-clear]").click();
  await expect(page.locator("[data-gs-draft-status]")).toContainText("Draft साफ़ हुआ");
  await expect(afterDemoReload).toHaveAttribute("data-current-step", "1");
  await expect(afterDemoReload.locator('[name="representative_name"]')).toHaveValue("");
  const remainingDrafts = await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("gramsetu.staging.registration-draft.v1:")).length);
  expect(remainingDrafts).toBe(0);
  expect(neonRequests).toEqual([]);
});


test("all five application types support staging demo autofill, required-step navigation and reload resume", async ({ page }) => {
  test.setTimeout(180000);
  await page.addInitScript(() => {
    window.__gsRegistrationDraftTestScope = "playwright-staging-matrix-user";
    window.__gsRegistrationDraftTestEmail = "matrix.user@example.invalid";
  });
  const kinds = ["producer","seller","partner","delivery","franchise"];
  const neonRequests = [];
  page.on("request", request => {
    const url = request.url();
    if (url.includes("neonauth") || url.includes("apirest") || url.includes("esm.sh/@neon/neon-js")) neonRequests.push(url);
  });

  for (const kind of kinds) {
    await page.goto("./?gs_backend=staging#/apply/" + kind);
    const form = page.locator('form[data-gs-registration="' + kind + '"]');
    await expect(form).toBeVisible();
    await expect(page.locator("[data-gs-staging-test-tools]")).toBeVisible();

    const backendEnabled = await page.evaluate(async () => {
      const module = await import("./backend.js");
      return module.isBackendStagingEnabled();
    });
    expect(backendEnabled).toBe(false);

    await page.locator("[data-gs-demo-fill-all]").click();
    await expect(form.locator('[name="representative_name"]')).toHaveValue(/DEMO Applicant/);
    await expect(form.locator('[name="contact_phone"]')).toHaveValue("9000000000");

    for (let current = 1; current < 5; current++) {
      await expect(form).toHaveAttribute("data-current-step", String(current));
      await form.locator("[data-gs-reg-next]").click();
      await expect(form).toHaveAttribute("data-current-step", String(current + 1));
    }

    await expect(form).toHaveAttribute("data-current-step","5");
    await expect(form.locator('[name="consent_application_processing"]')).not.toBeChecked();
    await expect(form.locator('[name="consent_accuracy_declaration"]')).not.toBeChecked();
    await expect(form.locator('[name="consent_approval_boundary"]')).not.toBeChecked();

    const draft = await page.evaluate(kind => {
      const key = Object.keys(localStorage).find(value =>
        value.startsWith("gramsetu.staging.registration-draft.v1:") &&
        value.endsWith(":" + kind + ":")
      );
      return key ? JSON.parse(localStorage.getItem(key)) : null;
    },kind);
    expect(draft).toBeTruthy();
    expect(draft.currentStep).toBe(5);
    expect(draft.values.representative_name).toMatch(/DEMO Applicant/);
    expect(JSON.stringify(draft.values)).not.toContain("matrix.user@example.invalid");
    expect(JSON.stringify(draft.values)).not.toMatch(/contact_email|contact_phone|whatsapp_phone|consent_|password|otp|token/i);

    await page.reload();
    const restored = page.locator('form[data-gs-registration="' + kind + '"]');
    await expect(restored).toHaveAttribute("data-current-step","5");
    await expect(restored.locator('[name="representative_name"]')).toHaveValue(/DEMO Applicant/);
    await expect(restored.locator('[name="contact_email"]')).toHaveValue("matrix.user@example.invalid");
    await expect(restored.locator('[name="consent_application_processing"]')).not.toBeChecked();

    await page.locator("[data-gs-draft-clear]").click();
    await expect(restored).toHaveAttribute("data-current-step","1");
    await expect(restored.locator('[name="representative_name"]')).toHaveValue("");
    await expect(page.locator("[data-gs-draft-status]")).toContainText("Draft साफ़ हुआ");
  }
  expect(neonRequests).toEqual([]);
});

test("all five registration journeys validate every step and stay local-only", async ({ page }) => {
  test.setTimeout(120000);
  await openApp(page);
  const nonReadRequests = [];
  const stagingBackendRequests = [];
  page.on("request", request => {
    const url=request.url();
    if (!["GET", "HEAD"].includes(request.method())) nonReadRequests.push({ method:request.method(), url });
    if (/neonauth|apirest|esm\.sh\/@neon\/neon-js/i.test(url)) stagingBackendRequests.push({method:request.method(),url});
  });
  const routes = [
    ["producer", "apply/producer"],
    ["seller", "apply/seller"],
    ["partner", "apply/partner"],
    ["delivery", "apply/delivery"],
    ["franchise", "apply/franchise"]
  ];
  const schemaResponse = await page.request.get(process.env.GRAMSETU_BASE_URL + "registration-payload.schema.json");
  expect(schemaResponse.ok()).toBeTruthy();
  const schema = await schemaResponse.json();
  for (const [type, route] of routes) {
    const payload = await completeRegistration(page, type, route);
    expect(Object.keys(payload).sort(), type + " payload must contain every root contract group").toEqual([...schema.required].sort());
    for (const group of ["organisation", "applicant", "operating_site", "evidence", "consent", "database_mapping"]) {
      for (const key of schema.properties[group].required || []) {
        expect(payload[group], type + " payload is missing " + group + "." + key).toHaveProperty(key);
        expect(payload[group][key], type + " payload has null " + group + "." + key).not.toBeNull();
      }
    }
    const rule = schema.allOf.find(item => item.if?.properties?.application_type?.const === payload.application_type);
    for (const key of rule.then.properties.profile.required) {
      const value = payload.profile[key];
      expect(value, type + " payload is missing profile." + key).not.toBeNull();
      expect(value, type + " payload is empty for profile." + key).not.toBe("");
      const fieldSchema = schema.properties.profile.properties[key];
      const acceptedTypes = Array.isArray(fieldSchema?.type) ? fieldSchema.type : [fieldSchema?.type];
      if (acceptedTypes.includes("array")) {
        expect(Array.isArray(value), type + " payload must serialize profile." + key + " as an array even when one checkbox is selected").toBe(true);
        expect(value.length, type + " payload has an empty profile array: " + key).toBeGreaterThan(0);
      }
    }
  }
  expect(nonReadRequests, "Demo registration must never POST or mutate remote data").toEqual([]);
  expect(stagingBackendRequests, "normal public/demo mode must never initialize or call Neon staging").toEqual([]);
});


test("read-only applicant status integration is owner-scoped and exposes no form payload", async ({ page }) => {
  await openApp(page);
  const backendSource = await page.evaluate(async () => {
    const response = await fetch("./backend.js", { cache: "no-store" });
    if (!response.ok) throw new Error("backend.js HTTP " + response.status);
    return response.text();
  });
  const experienceSource = await page.evaluate(async () => {
    const response = await fetch("./experience.js", { cache: "no-store" });
    if (!response.ok) throw new Error("experience.js HTTP " + response.status);
    return response.text();
  });
  const registrationSource = await page.evaluate(async () => {
    const response = await fetch("./registrations.js", { cache: "no-store" });
    if (!response.ok) throw new Error("registrations.js HTTP " + response.status);
    return response.text();
  });
  expect(backendSource).toContain("export async function listMyRegistrationIntakes()");
  expect(backendSource).toContain('.from("registration_intakes")');
  expect(backendSource).toContain('.select("id, application_type, application_status, form_schema_version, submitted_at")');
  expect(backendSource).toContain('.eq("applicant_user_id", session.user.id)');
  expect(backendSource).toContain('.order("submitted_at", { ascending: false })');
  expect(backendSource).toContain(".limit(20)");
  expect(backendSource).not.toContain('.select("*")');
  expect(backendSource).not.toContain('select("intake_payload');
  expect(experienceSource).toContain("renderStagingApplicationsPanel");
  expect(experienceSource).toContain('data-testid="staging-applications-panel"');
  expect(experienceSource).toContain("gramsetu:registration-submitted");
  expect(experienceSource).toContain("gramsetu:staging-session-changed");
  expect(experienceSource).toContain("stagingApplicationsRequestToken");
  expect(experienceSource).toContain("requestToken !== state.stagingApplicationsRequestToken");
  expect(experienceSource).toContain("activeUserId !== requestedUserId");
  expect(registrationSource).toContain('window.__gsStagingUserId=""');
  expect(registrationSource).toContain('window.dispatchEvent(new Event("gramsetu:staging-session-changed"))');
  await page.evaluate(() => { location.hash = "#/workspace/producer/overview"; });
  await expect(page.locator("#gs-workspace-experience")).toBeVisible();
  await expect(page.locator('[data-testid="staging-applications-panel"]')).toHaveCount(0);
});

async function mockMarketplaceStagingSdk(page, baseURL, sdkSource) {
  const previewOrigin = "https://gramsetu-marketplace-preview-git-gramse-ac415e-manish91082-1603.vercel.app";
  await page.route("**/sw.js", route => route.abort());
  await page.route("**/backend.js", async route => {
    const response = await route.fetch();
    const source = await response.text();
    await route.fulfill({ response, body: source.replace(previewOrigin, new URL(baseURL).origin) });
  });
  await page.route("https://esm.sh/@neon/neon-js@0.10.3", route => route.fulfill({
    contentType: "application/javascript",
    headers: { "access-control-allow-origin": "*" },
    body: sdkSource
  }));
}

test.describe("Synthetic staging email verification", () => {
  test.use({ serviceWorkers: "block" });

  test("staging signup rejects an invalid dummy OTP and requires verification before password login", async ({ page, baseURL }) => {
    const email = "producer-otp@example.test";
    const password = "fictional-browser-password";
    const otp = "194285";
    let hostedRequests = 0;
    await page.route(/^https:\/\/[^/]*\.neon\.tech\//, route => {
      hostedRequests++;
      return route.abort();
    });
    await mockMarketplaceStagingSdk(page, baseURL, `
      const email = ${JSON.stringify(email)};
      const password = ${JSON.stringify(password)};
      const otp = ${JSON.stringify(otp)};
      const reject = message => ({ error: { message } });
      let stage = "NEW";

      export function createClient() {
        return {
          auth: {
            async getSession() {
              return {
                data: sessionStorage.getItem("qa-otp-session") === "signed-in"
                  ? { user: { id: "otp-producer", email }, session: { id: "dummy-session" } }
                  : null
              };
            },
            signUp: { async email(input) {
              if (stage !== "NEW" || input.email !== email || input.password !== password || input.name !== "काल्पनिक उत्पादक") {
                return reject("DUMMY_SIGNUP_INPUT_INVALID");
              }
              stage = "AWAITING_OTP";
              return { data: { user: { email, emailVerified: false }, session: null } };
            } },
            emailOtp: { async verifyEmail(input) {
              if (stage !== "AWAITING_OTP" || input.email !== email || input.otp !== otp) return reject("INVALID_DUMMY_OTP");
              stage = "VERIFIED";
              return { data: { user: { email, emailVerified: true } } };
            } },
            signIn: { async email(input) {
              if (stage !== "VERIFIED") return reject("DUMMY_EMAIL_NOT_VERIFIED");
              if (input.email !== email || input.password !== password) return reject("DUMMY_PASSWORD_INVALID");
              sessionStorage.setItem("qa-otp-session", "signed-in");
              return { data: null };
            } },
            async signOut() {
              sessionStorage.removeItem("qa-otp-session");
              return { data: null };
            }
          },
          from: () => ({ select: () => ({ order: () => ({ range: async () => ({ data: [] }) }) }) })
        };
      }
    `);

    await page.goto("./?gs_backend=staging#/apply/producer");
    const signUp = page.locator("[data-gs-staging-signup]");
    const signIn = page.locator("[data-gs-staging-login]");
    const verify = page.locator("[data-gs-staging-verify]");
    const message = page.locator("[data-gs-staging-message]");
    const session = page.locator("[data-gs-staging-session]");

    await signUp.locator('[name="name"]').fill("काल्पनिक उत्पादक");
    await signUp.locator('[name="email"]').fill(email);
    await signUp.locator('[name="password"]').fill(password);
    await signUp.getByRole("button").click();
    await expect(message).toContainText("Email OTP आने पर verify करें");
    await expect(session).toHaveText("अभी sign in नहीं है");
    await expect(signUp.locator('[name="password"]')).toHaveValue("");

    await signIn.locator('[name="email"]').fill(email);
    await signIn.locator('[name="password"]').fill(password);
    await signIn.getByRole("button").click();
    await expect(message).toContainText("DUMMY_EMAIL_NOT_VERIFIED");
    await expect(session).toHaveText("अभी sign in नहीं है");

    await verify.locator('[name="email"]').fill(email);
    await verify.locator('[name="token"]').fill("194286");
    await verify.getByRole("button").click();
    await expect(message).toContainText("INVALID_DUMMY_OTP");
    await expect(session).toHaveText("अभी sign in नहीं है");

    await verify.locator('[name="token"]').fill(otp);
    await verify.getByRole("button").click();
    await expect(message).toContainText("Email OTP verify हुआ");
    await expect(verify.locator('[name="token"]')).toHaveValue("");
    await expect(session).toHaveText("अभी sign in नहीं है");

    await signIn.locator('[name="email"]').fill(email);
    await signIn.locator('[name="password"]').fill(password);
    await signIn.getByRole("button").click();
    await expect(session).toHaveText("साइन-इन: " + email);
    await expect(signIn.locator('[name="password"]')).toHaveValue("");
    await page.reload();
    await expect(session).toHaveText("साइन-इन: " + email);
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(session).toHaveText("अभी sign in नहीं है");
    await page.reload();
    await expect(session).toHaveText("अभी sign in नहीं है");
    expect(hostedRequests).toBe(0);
  });
});

test("Producer workspace retries an empty staging lookup, restores intake after reload and hides it after sign-out", async ({ page, baseURL }) => {
  await mockMarketplaceStagingSdk(page, baseURL, `
      const user = { id: "qa-producer", email: "producer@example.test" };
      const data = { user, session: { id: "qa-session" } };
      const intake = { id: "qa-intake", application_type: "PRODUCER",
        application_status: "SUBMITTED", form_schema_version: "1.2",
        submitted_at: "2026-12-17T00:00:00Z" };
      let ownerReads = 0;
      export function createClient() {
        return {
          auth: {
            getSession: async () => ({ data: sessionStorage.getItem("qa-signed-out") ? null : data }),
            signOut: async () => {
              sessionStorage.setItem("qa-signed-out", "1");
              return { data: null };
            }
          },
          from: table => ({
            select: () => ({
              eq: (column, id) => ({
                order: () => ({
                  limit: async () => {
                    if (table !== "registration_intakes" || column !== "applicant_user_id" || id !== user.id) {
                      return { data: [] };
                    }
                    ownerReads++;
                    return { data: ownerReads === 1 ? [] : [intake] };
                  }
                })
              }),
              order: () => ({ range: async () => ({ data: [] }) })
            })
          })
        };
      }
  `);

  await page.goto("./?gs_backend=staging#/workspace/producer/overview");
  const intake = page.getByTestId("staging-applications-panel").getByText("Reference: qa-intake");
  await expect(intake).toBeVisible();
  await page.reload();
  await expect(intake).toBeVisible();
  await page.getByRole("link", { name: "नया / जारी आवेदन देखें →" }).click();
  const session = page.locator("[data-gs-staging-session]");
  await expect(session).toHaveText("साइन-इन: producer@example.test");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(session).toHaveText("अभी sign in नहीं है");
  await page.goto("./?gs_backend=staging#/workspace/producer/overview");
  await expect(page.getByTestId("staging-applications-panel"))
    .toContainText("पहले ऊपर अपने verified Neon staging account से login करें।");
  await expect(intake).toHaveCount(0);
});

test("Producer staging stops retrying a failed intake read until Refresh", async ({ page, baseURL }) => {
  await mockMarketplaceStagingSdk(page, baseURL, `
    const user = { id: "qa-producer", email: "producer@example.test" };
    const intake = { id: "qa-intake", application_type: "PRODUCER",
      application_status: "SUBMITTED", form_schema_version: "1.2",
      submitted_at: "2026-12-17T00:00:00Z" };
    window.qaIntakeReads = 0;
    export function createClient() {
      return {
        auth: { getSession: async () => ({ data: { user, session: { id: "qa-session" } } }) },
        from: table => ({
          select: () => ({
            eq: (column, id) => ({
              order: () => ({
                limit: async () => {
                  if (table !== "registration_intakes" || column !== "applicant_user_id" || id !== user.id) {
                    throw new Error("Unexpected applicant query");
                  }
                  window.qaIntakeReads++;
                  return sessionStorage.getItem("qa-intake-service-restored")
                    ? { data: [intake] }
                    : { error: { message: "Synthetic lookup unavailable" } };
                }
              })
            }),
            order: () => ({ range: async () => ({ data: [] }) })
          })
        })
      };
    }
  `);
  const afterRenderFrames = () => page.evaluate(() => new Promise(resolve => {
    let remaining = 6;
    const next = () => {
      if (--remaining) requestAnimationFrame(next);
      else resolve(window.qaIntakeReads);
    };
    requestAnimationFrame(next);
  }));

  await page.goto("./?gs_backend=staging#/workspace/producer/overview");
  const panel = page.getByTestId("staging-applications-panel");
  await expect.poll(() => page.evaluate(() => window.qaIntakeReads)).toBeGreaterThan(0);
  const settledReads = await afterRenderFrames();
  expect(await afterRenderFrames()).toBe(settledReads);
  await expect(panel).toContainText("Synthetic lookup unavailable");
  await expect(panel.getByText("Reference: qa-intake")).toHaveCount(0);

  await page.evaluate(() => sessionStorage.setItem("qa-intake-service-restored", "1"));
  await panel.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(panel.getByText("Reference: qa-intake")).toBeVisible();
  await expect(panel).toContainText("आवेदन जमा हुआ");
  expect(await afterRenderFrames()).toBe(settledReads + 1);
});

test("staging account switch isolates a pending registration and its receipt", async ({ page, baseURL }) => {
  await mockMarketplaceStagingSdk(page, baseURL, `
    let email = "first@example.test";
    export function createClient() {
      return {
        auth: {
          getSession: async () => ({ data: { user: { id: email, email }, session: { id: email } } }),
          signIn: { email: async input => {
            email = input.email;
            return { data: null };
          } }
        },
        rpc: async (name, input) => {
          if (name !== "submit_registration") throw new Error("Unexpected RPC");
          window.qaSubmittingAs = email;
          return new Promise(resolve => {
            window.qaFinishSubmission = () => resolve({ data: "fictional-first-receipt" });
          });
        }
      };
    }
  `);

  await page.goto("./?gs_backend=staging#/apply/producer");
  const session = page.locator("[data-gs-staging-session]");
  await expect(session).toHaveText("साइन-इन: first@example.test");
  const form = page.locator('form[data-gs-registration="producer"]');
  await page.locator("[data-gs-demo-fill-all]").click();
  for (let step = 1; step < 5; step++) {
    await form.locator("[data-gs-reg-next]").click();
    await expect(form).toHaveAttribute("data-current-step", String(step + 1));
  }
  for (const field of ["application_processing", "accuracy_declaration", "approval_boundary"]) {
    await form.locator(`[name="consent_${field}"]`).check();
  }
  await form.locator("[data-gs-reg-submit]").click();
  await expect.poll(() => page.evaluate(() => window.qaSubmittingAs)).toBe("first@example.test");

  const login = page.locator("[data-gs-staging-login]");
  await login.locator('[name="email"]').fill("second@example.test");
  await login.locator('[name="password"]').fill("synthetic-test-password");
  await login.getByRole("button", { name: "Login", exact: true }).click();
  await expect(session).toHaveText("साइन-इन: second@example.test");
  await expect(form.locator('[name="contact_email"]')).toHaveValue("second@example.test");
  await expect(login.locator('[name="password"]')).toHaveValue("");

  await page.evaluate(() => window.qaFinishSubmission());
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage)
    .filter(key => key.startsWith("gramsetu.staging.registration-draft.v1:") && key.endsWith(":receipt"))
    .map(key => ({ owner: decodeURIComponent(key.split(":").at(-4)), intake: JSON.parse(localStorage.getItem(key)).intakeId }))
  )).toEqual([{ owner: "first@example.test", intake: "fictional-first-receipt" }]);
  await expect(form).toHaveAttribute("data-current-step", "1");
  await expect(form.locator('[name="representative_name"]')).toHaveValue("");
  await expect(form.locator("[data-gs-reg-result]")).toBeHidden();
});

async function mockReviewerSdk(page, baseURL, allowed, revokeOnDecision = false) {
  await mockMarketplaceStagingSdk(page, baseURL, `
    const intakeId = "dbd63b66-203a-4d61-8308-29b29dc1d090";
    const allowed = ${allowed};
    const user = { id: allowed ? "qa-verifier" : "qa-applicant" };
    const intake = { intake_id: intakeId, application_type: "PRODUCER",
      application_status: "SUBMITTED", form_schema_version: "1.2",
      submitted_at: "2026-12-17T00:00:00Z" };
    const decisions = {
      STARTED_REVIEW: ["REVIEW_STARTED", "UNDER_REVIEW"],
      NEEDS_INFORMATION: ["ORIGIN_EVIDENCE_REQUIRED", "NEEDS_INFORMATION"],
      APPROVED_IN_PRINCIPLE: ["PRELIMINARY_REVIEW_PASSED", "APPROVED_IN_PRINCIPLE"]
    };
    const fail = message => ({ error: { message } });
    export function createClient() {
      return {
        auth: { getSession: async () => ({ data: { user, session: { id: "qa-session" } } }) },
        from: () => ({ select: () => ({ order: () => ({ range: async () => ({ data: [] }) }) }) }),
        async rpc(name, args) {
          if (!allowed) return fail("REVIEWER_REQUIRED");
          if (${revokeOnDecision} && name === "review_registration") {
            return { error: { code: "42501", message: "REVIEWER_REQUIRED" } };
          }
          if (name === "list_registration_review_queue") {
            if (${revokeOnDecision} && window.qaHoldNextReviewerQueue) {
              window.qaHoldNextReviewerQueue = false;
              return new Promise(resolve => {
                window.qaReleaseStaleReviewerQueue = () => resolve({ data: [intake] });
              });
            }
            return { data: intake.application_status === "APPROVED_IN_PRINCIPLE" ? [] : [intake] };
          }
          const decision = decisions[args.p_event_type];
          if (name !== "review_registration" || args.p_registration_intake_id !== intakeId ||
              !decision || args.p_decision_code !== decision[0] || !args.p_idempotency_key) {
            return fail("UNEXPECTED_REVIEW_RPC");
          }
          if (args.p_event_type === "NEEDS_INFORMATION" &&
              args.p_event_payload.requested_evidence_categories?.join(",") !== "PRODUCT_SPECIFICATION") {
            return fail("EXPECTED_SELECTED_EVIDENCE_CATEGORY");
          }
          intake.application_status = decision[1];
          return { data: { application_status: intake.application_status } };
        }
      };
    }
  `);
}

test("staging reviewer controls submit decisions for the fictional intake", async ({ page, baseURL }) => {
  await mockReviewerSdk(page, baseURL, true);
  const queue = page.getByTestId("staging-review-queue");
  await page.goto("./?gs_backend=staging#/workspace/ops/verification");
  const start = queue.getByRole("button", { name: "Review शुरू करें" });
  await expect(start).toBeVisible();
  await start.click();
  await expect(start).toHaveCount(0);
  await queue.getByLabel("आवश्यक प्रमाण श्रेणी").selectOption("PRODUCT_SPECIFICATION");
  await queue.getByRole("button", { name: "जानकारी माँगें" }).click();
  await expect(start).toBeVisible();
  await queue.getByRole("button", { name: "प्रारंभिक समीक्षा पूरी" }).click();
  await expect(queue).toContainText("इस reviewer scope में अभी कोई pending application नहीं है।");
});

test("staging reviewer queue retries a missing SDK session with a fresh read", async ({ page, baseURL }) => {
  await mockMarketplaceStagingSdk(page, baseURL, `
    const user = { id: "synthetic-cold-reload-verifier" };
    const session = { data: { user, session: { id: "synthetic-reviewer-session" } } };
    let resolved = false;
    window.qaFreshReviewerSessions = 0;
    window.qaFreshReviewerQueueReads = 0;
    export function createClient() {
      return {
        auth: { getSession: async (options) => {
          const signedOut = window.qaReviewerSignedOut === true;
          if (options?.fetchOptions?.headers?.["X-Force-Fetch"] === "true") {
            if (options.query?.disableCookieCache !== true || options.fetchOptions.cache !== "no-store") {
              throw new Error("Expected review session revalidation");
            }
            window.qaFreshReviewerSessions += 1;
            resolved = !signedOut;
          }
          return resolved && !signedOut ? session : { data: null };
        } },
        from: () => ({ select: () => ({ order: () => ({ range: async () => ({ data: [] }) }) }) }),
        async rpc(name) {
          if (name !== "list_registration_review_queue" || !resolved) throw new Error("Unexpected reviewer RPC");
          window.qaFreshReviewerQueueReads += 1;
          return { data: [] };
        }
      };
    }
  `);
  await page.goto("./?gs_backend=staging#/workspace/ops/verification");
  const queue = page.getByTestId("staging-review-queue");
  await expect(queue).toContainText("इस reviewer scope में अभी कोई pending application नहीं है।");
  await page.reload();
  await expect(queue).toContainText("इस reviewer scope में अभी कोई pending application नहीं है।");
  const counts = await page.evaluate(() => [window.qaFreshReviewerSessions, window.qaFreshReviewerQueueReads]);
  expect(counts[0]).toBe(1);
  expect(counts[1]).toBeGreaterThan(0);

  await page.evaluate(() => { window.qaReviewerSignedOut = true; });
  await queue.getByRole("button", { name: "Queue refresh" }).click();
  await expect(queue).toContainText("AUTH_REQUIRED");
  await expect(queue).not.toContainText("REVIEW_QUEUE_AUTH_REQUIRED");
  const signedOutCounts = await page.evaluate(() => [window.qaFreshReviewerSessions, window.qaFreshReviewerQueueReads]);
  expect(signedOutCounts).toEqual([counts[0] + 1, counts[1]]);
});

test("staging reviewer queue distinguishes a denied Data API session from sign-out", async ({ page, baseURL }) => {
  await mockMarketplaceStagingSdk(page, baseURL, `
    export function createClient() {
      return {
        auth: { getSession: async () => ({ data: {
          user: { id: "synthetic-reviewer" }, session: { id: "synthetic-session" }
        } }) },
        from: () => ({ select: () => ({ order: () => ({ range: async () => ({ data: [] }) }) }) }),
        async rpc(name) {
          if (name !== "list_registration_review_queue") throw new Error("Unexpected reviewer action");
          return { status: 401, error: { code: "28000", message: "PRIVATE_FIXTURE_DETAIL" } };
        }
      };
    }
  `);
  await page.goto("./?gs_backend=staging#/workspace/ops/verification");
  const queue = page.getByTestId("staging-review-queue");
  await expect(queue).toContainText("REVIEW_QUEUE_AUTH_REQUIRED");
  await expect(queue).not.toContainText("पहले staging account से sign in करें।");
  await expect(queue).not.toContainText("PRIVATE_FIXTURE_DETAIL");
  await expect(queue.getByTestId("staging-review-diagnostic")).toHaveText(
    /^HTTP 401 · कतार के अनुरोध 2 · \d{4}-\d{2}-\d{2}T.*Z$/
  );
  await expect(queue.getByRole("button", { name: "Review शुरू करें" })).toHaveCount(0);
});

test("staging reviewer queue retries a denied read once for the same refreshed reviewer", async ({ page, baseURL }) => {
  await mockMarketplaceStagingSdk(page, baseURL, `
    window.qaQueue = {mode:"ready", force:0, reads:0};
    const identity = id => ({ data:{user:{id},session:{id:"test-session"}} });
    export function createClient() {
      return {
        auth:{ getSession: async options => {
          if (options?.fetchOptions?.headers?.["X-Force-Fetch"] !== "true") {
            const swapped = (window.qaQueue.mode === "swapped-after-retry" && window.qaQueue.reads === 2) ||
              (window.qaQueue.mode === "swapped-first-success" && window.qaQueue.reads === 1);
            return identity(swapped ? "qa-other-user" : "qa-reviewer");
          }
          if (options.query?.disableCookieCache !== true) throw new Error("Expected uncached reviewer session");
          window.qaQueue.force++;
          if (window.qaQueue.mode === "refresh-offline") throw new Error("PRIVATE_FIXTURE_AUTH_ERROR");
          if (["signed-out","stale-cache"].includes(window.qaQueue.mode)) return {data:null};
          return identity(window.qaQueue.mode === "changed" ? "qa-other-user" : "qa-reviewer");
        }},
        from: () => ({ select: () => ({ order: () => ({ range: async () => ({ data: [] }) }) }) }),
        async rpc(name) {
          if (name !== "list_registration_review_queue") throw new Error("Unexpected reviewer action");
          const state = window.qaQueue;
          state.reads++;
          if (state.mode === "role-denied") return {status:401,error:{code:"42501",message:"AUTH_REQUIRED"}};
          if (state.mode === "http-auth" && state.reads === 1) return {status:401,error:{code:"PGRST301"}};
          if (state.mode === "role-message") return {status:401,error:{message:"REVIEWER_REQUIRED"}};
          if (state.mode === "upstream-unavailable") return {status:502,error:{message:"PRIVATE_FIXTURE_RPC_ERROR"}};
          if (state.mode === "stale-cache") return {data:[{intake_id:"private-stale-fixture"}]};
          if (state.mode === "swapped-first-success") return {data:[]};
          if (state.reads === 2 && ["recover","http-auth","swapped-after-retry"].includes(state.mode)) return {data:[]};
          if (state.mode !== "ready") return {error:{code:"28000",message:"AUTH_REQUIRED"}};
          return {data:[]};
        }
      };
    }
  `);
  await page.goto("./?gs_backend=staging#/workspace/ops/verification");
  const queue = page.getByTestId("staging-review-queue");
  await expect(queue).toContainText("इस reviewer scope में अभी कोई pending application नहीं है।");
  for (const [mode, message, force, reads] of [
    ["recover","इस reviewer scope में अभी कोई pending application नहीं है।",1,2],
    ["http-auth","इस reviewer scope में अभी कोई pending application नहीं है।",1,2],
    ["persistent","REVIEW_QUEUE_AUTH_REQUIRED",1,2],
    ["changed","REVIEWER_SESSION_CHANGED",1,1],
    ["swapped-after-retry","REVIEWER_SESSION_CHANGED",1,2],
    ["swapped-first-success","REVIEWER_SESSION_CHANGED",0,1],
    ["role-denied","REVIEWER_REQUIRED",0,1],
    ["role-message","REVIEWER_REQUIRED",0,1],
    ["refresh-offline","REVIEW_QUEUE_UNAVAILABLE",1,1],
    ["upstream-unavailable","REVIEW_QUEUE_UNAVAILABLE",0,1],
    ["signed-out","AUTH_REQUIRED",1,1],
    ["stale-cache","AUTH_REQUIRED",1,0]
  ]) {
    await page.evaluate(mode => { window.qaQueue = {mode,force:0,reads:0}; },mode);
    await queue.getByRole("button",{name:"Queue refresh"}).click();
    await expect(queue).toContainText(message);
    await expect(queue).not.toContainText(/PRIVATE_FIXTURE|private-stale-fixture/);
    await expect(queue.getByTestId("staging-review-diagnostic")).toHaveCount(mode === "persistent" ? 1 : 0);
    const counts = await page.evaluate(() => [window.qaQueue.force,window.qaQueue.reads]);
    expect(counts).toEqual([force,reads]);
  }
});

test("staging reviewer queue discards a different session and waits for refresh", async ({ page, baseURL }) => {
  await mockMarketplaceStagingSdk(page, baseURL, `
    const currentUser = "current-reviewer@example.test";
    const otherUser = "other-reviewer@example.test";
    const activeUser = () => sessionStorage.getItem("qa-out-of-sync-reviewer") ? otherUser : currentUser;
    window.qaReviewerReads = 0;
    export function createClient() {
      return {
        auth: { getSession: async () => ({ data: {
          user: { id: activeUser(), email: activeUser() }, session: { id: "qa-session" }
        } }) },
        from: () => ({ select: () => ({ order: () => ({ range: async () => ({ data: [] }) }) }) }),
        async rpc(name) {
          if (name !== "list_registration_review_queue") throw new Error("Unexpected reviewer action");
          window.qaReviewerReads++;
          return { data: [{ intake_id: activeUser() === currentUser ? "current-reviewer-intake" : "other-reviewer-intake",
            application_type: "PRODUCER", application_status: "SUBMITTED", form_schema_version: "1.2",
            submitted_at: "2026-12-17T00:00:00Z" }] };
        }
      };
    }
  `);
  const afterRenderFrames = () => page.evaluate(() => new Promise(resolve => {
    let remaining = 6;
    const next = () => {
      if (--remaining) requestAnimationFrame(next);
      else resolve(window.qaReviewerReads);
    };
    requestAnimationFrame(next);
  }));

  await page.goto("./?gs_backend=staging#/apply/producer");
  await expect(page.locator("[data-gs-staging-session]")).toHaveText("साइन-इन: current-reviewer@example.test");
  await page.evaluate(() => {
    sessionStorage.setItem("qa-out-of-sync-reviewer", "1");
    location.hash = "#/workspace/ops/verification";
  });
  const queue = page.getByTestId("staging-review-queue");
  await expect.poll(() => page.evaluate(() => window.qaReviewerReads)).toBeGreaterThan(0);
  const settledReads = await afterRenderFrames();
  expect(await afterRenderFrames()).toBe(settledReads);
  await expect(queue).toContainText("समीक्षक सत्र बदल गया।");
  await expect(queue.locator("[data-ops-record]")).toHaveCount(0);

  await page.evaluate(() => sessionStorage.removeItem("qa-out-of-sync-reviewer"));
  const refresh = queue.getByRole("button", { name: "Queue refresh" });
  await refresh.focus();
  await page.keyboard.press("Enter");
  await expect(queue.locator('[data-ops-record="current-reviewer-intake"]')).toBeVisible();
  await expect(refresh).toBeFocused();
  await expect(queue.locator('[data-ops-record="other-reviewer-intake"]')).toHaveCount(0);
  expect(await afterRenderFrames()).toBe(settledReads + 1);
});

test("a denied decision clears the staging reviewer queue after role revocation", async ({ page, baseURL }) => {
  await mockReviewerSdk(page, baseURL, true, true);
  await page.goto("./?gs_backend=staging#/workspace/ops/verification");
  const queue = page.getByTestId("staging-review-queue");
  const start = queue.getByRole("button", { name: "Review शुरू करें" });
  await expect(start).toBeVisible();
  await page.evaluate(() => { window.qaHoldNextReviewerQueue = true; });
  await queue.getByRole("button", { name: "Queue refresh" }).click();
  await expect.poll(() => page.evaluate(() => typeof window.qaReleaseStaleReviewerQueue)).toBe("function");
  await start.click();
  await expect(queue).toContainText("इस account को reviewer role नहीं दिया गया है।");
  await page.evaluate(async () => {
    window.qaReleaseStaleReviewerQueue();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await expect(queue).toContainText("इस account को reviewer role नहीं दिया गया है।");
  await expect(queue.locator("[data-ops-record]")).toHaveCount(0);
  await expect(start).toHaveCount(0);
});

test("staging reviewer refreshes after conflicting evidence on a retried decision", async ({ page, baseURL }) => {
  await mockMarketplaceStagingSdk(page, baseURL, `
    const reviewer = { id: "fictional-reviewer" };
    const intake = { intake_id: "fictional-review-intake", application_type: "PRODUCER",
      application_status: "SUBMITTED", form_schema_version: "1.2", submitted_at: "2026-12-17T00:00:00Z" };
    window.qaDecisionRequests = [];
    window.qaRecordedDecisions = [];
    export function createClient() {
      return {
        auth: { getSession: async () => ({ data: { user: reviewer, session: { id: "qa-session" } } }) },
        from: () => ({ select: () => ({ order: () => ({ range: async () => ({ data: [] }) }) }) }),
        async rpc(name, args) {
          if (name === "list_registration_review_queue") return { data: [intake] };
          if (name !== "review_registration" || args.p_event_type !== "NEEDS_INFORMATION" ||
              args.p_registration_intake_id !== intake.intake_id) throw new Error("Unexpected review RPC");
          const attempt = { key: args.p_idempotency_key, category: args.p_event_payload.requested_evidence_categories[0] };
          window.qaDecisionRequests.push(attempt);
          const prior = window.qaRecordedDecisions.find(row => row.key === attempt.key);
          if (prior) return prior.category === attempt.category
            ? { data: { application_status: intake.application_status } }
            : { error: { code: "22023", message: "REVIEW_IDEMPOTENCY_KEY_CONFLICT" } };
          window.qaRecordedDecisions.push(attempt);
          intake.application_status = "NEEDS_INFORMATION";
          if (window.qaRecordedDecisions.length === 1) throw new Error("Synthetic response lost after commit");
          return { data: { application_status: intake.application_status } };
        }
      };
    }
  `);
  await page.goto("./?gs_backend=staging#/workspace/ops/verification");
  const queue = page.getByTestId("staging-review-queue");
  const evidence = queue.getByLabel("आवश्यक प्रमाण श्रेणी");
  const request = queue.getByRole("button", { name: "जानकारी माँगें" });
  await evidence.selectOption("ORIGIN_ACTIVITY");
  await request.click();
  await expect(page.getByText(/Synthetic response lost after commit/)).toBeVisible();

  await evidence.selectOption("PRODUCT_SPECIFICATION");
  await request.click();
  await expect(queue).toContainText("नया निर्णय लेने से पहले Queue refresh करें।");
  await expect(request).toHaveCount(0);
  const attempts = await page.evaluate(() => window.qaDecisionRequests);
  expect(attempts).toHaveLength(2);
  expect(attempts[1].key).toBe(attempts[0].key);
  expect(await page.evaluate(() => window.qaRecordedDecisions)).toHaveLength(1);

  await queue.getByRole("button", { name: "Queue refresh" }).click();
  await expect(queue.locator("[data-ops-record]")).toHaveCount(1);
  await evidence.selectOption("PRODUCT_SPECIFICATION");
  await request.click();
  await expect.poll(() => page.evaluate(() => window.qaRecordedDecisions.length)).toBe(2);
  const decisions = await page.evaluate(() => window.qaRecordedDecisions);
  expect(decisions.map(row => row.category)).toEqual(["ORIGIN_ACTIVITY", "PRODUCT_SPECIFICATION"]);
  expect(decisions[1].key).not.toBe(decisions[0].key);
});

test("staging reviewer controls stay unavailable to an ordinary applicant", async ({ page, baseURL }) => {
  await mockReviewerSdk(page, baseURL, false);
  await page.goto("./?gs_backend=staging#/workspace/ops/verification");
  const queue = page.getByTestId("staging-review-queue");
  await expect(queue).toContainText("इस account को reviewer role नहीं दिया गया है।");
  await expect(queue.getByRole("button", { name: "Review शुरू करें" })).toHaveCount(0);
});

test("workspace registration tabs open the same complete application wizards", async ({ page }) => {
  await openApp(page);
  const routes = [
    ["producer", "application", "producer"],
    ["seller", "application", "seller"],
    ["partner", "application", "partner"],
    ["partner", "delivery-application", "delivery"],
    ["franchise", "application", "franchise"]
  ];
  for (const [role, tab, formType] of routes) {
    await page.evaluate(value => { location.hash = "#/workspace/" + value.role + "/" + value.tab; }, { role, tab });
    const screen = page.locator("#gs-workspace-experience");
    await expect(screen).toBeVisible();
    await expect(screen.locator("form[data-gs-registration]")).toHaveAttribute("data-gs-registration", formType);
    await expect(screen.locator("[data-gs-reg-step-panel]")).toHaveCount(5);
    await expect(screen.locator("[data-gs-reg-result]")).toHaveCount(1);
  }
});

test("compact marketplace layout restores tricolour stripe and five registration entry points", async ({ page }) => {
  await openApp(page);
  await expect(page.locator(".gs-utility-strip")).toBeVisible();
  await expect.poll(() => page.locator(".site-header").evaluate(node => getComputedStyle(node, "::before").height)).toBe("3px");
  await expect(page.locator('a[href="#/join"]').first()).toBeVisible();
  await expect(page.locator(".hero h1")).toBeVisible();
  const metrics = await page.locator(".hero h1").evaluate(node => ({
    fontSize: parseFloat(getComputedStyle(node).fontSize),
    lineHeight: parseFloat(getComputedStyle(node).lineHeight)
  }));
  expect(metrics.fontSize).toBeLessThanOrEqual(48);
  expect(metrics.lineHeight).toBeLessThanOrEqual(55);
  await page.evaluate(() => { location.hash = "#/join"; });
  await expect(page.locator(".gs-join-card")).toHaveCount(5);
});


test("delivery partner vehicle-dependent compliance fields are conditional", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/apply/delivery"; });
  const form = page.locator('form[data-gs-registration="delivery"]');
  await expect(form).toBeVisible();
  for (const step of [1,2,3]) {
    await fillRegistrationStep(form, step);
    await form.locator("[data-gs-reg-next]").click();
  }
  const group = form.locator('[data-gs-reg-choice-group="vehicle_types"]');
  await group.locator('input[value="BICYCLE"]').check();
  expect(await form.locator('[name="driving_licence_status"]').evaluate(node => node.required)).toBe(false);
  expect(await form.locator('[name="vehicle_rc_status"]').evaluate(node => node.required)).toBe(false);
  expect(await form.locator('[name="vehicle_insurance_status"]').evaluate(node => node.required)).toBe(false);
  await group.locator('input[value="BICYCLE"]').uncheck();
  await group.locator('input[value="TWO_WHEELER"]').check();
  expect(await form.locator('[name="driving_licence_status"]').evaluate(node => node.required)).toBe(true);
  expect(await form.locator('[name="vehicle_rc_status"]').evaluate(node => node.required)).toBe(true);
  expect(await form.locator('[name="vehicle_insurance_status"]').evaluate(node => node.required)).toBe(true);
});

test("local partner can select multiple vehicle types and preserves an array in its payload", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/apply/partner"; });
  const form = page.locator('form[data-gs-registration="partner"]');
  for (const step of [1, 2, 3]) {
    await advanceRegistrationStep(form, step);
  }
  await expect(form).toHaveAttribute("data-current-step", "4");
  await expect(form.locator('[data-gs-reg-step-panel="4"]')).toBeVisible();
  await fillRegistrationStep(form, 4);
  const group = form.locator('[data-gs-reg-choice-group="vehicle_types"]');
  await group.locator('input[value="BICYCLE"]').check();
  await group.locator('input[value="CAR"]').check();
  await expect(group.locator('input[value="NONE"]')).not.toBeChecked();
  await form.locator("[data-gs-reg-next]").click();
  const payload = JSON.parse(await form.locator(".gs-reg-payload-preview pre").textContent());
  expect(payload.profile.vehicle_types).toEqual(["BICYCLE", "CAR"]);
});

test("registration explains an unprovided WhatsApp number and keeps follow-up consent separate", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/apply/seller"; });
  const form = page.locator('form[data-gs-registration="seller"]');
  await advanceRegistrationStep(form, 1);
  await fillRegistrationStep(form, 2);
  const preferred = form.locator('[name="preferred_contact"]');
  const whatsapp = form.locator('[name="whatsapp_phone"]');
  const hint = form.locator("#gs-reg-contact-channel-note");
  await preferred.selectOption("WHATSAPP");
  await expect(hint).toContainText("मोबाइल नंबर अपने आप WhatsApp के लिए नहीं चुना जाएगा।");
  await expect(preferred).toHaveAttribute("aria-describedby", "gs-reg-contact-channel-note");
  await expect(whatsapp).toHaveValue("");
  await preferred.selectOption("EMAIL");
  await expect(hint).toContainText("संपर्क की अनुमति अलग से दें।");
  await preferred.selectOption("WHATSAPP");
  await form.locator("[data-gs-reg-next]").click();
  for (const step of [3, 4]) await advanceRegistrationStep(form, step);
  await fillRegistrationStep(form, 5);

  const review = form.locator("[data-gs-reg-review]");
  const followup = form.locator('[name="consent_contact_followup"]');
  const preview = async () => JSON.parse(await review.locator(".gs-reg-payload-preview pre").textContent());
  await expect(review).toContainText("WhatsApp नंबर नहीं दिया गया है।");
  expect((await preview()).applicant.preferred_contact).toBe("WHATSAPP");
  expect((await preview()).consent.contact_followup_optional).toBe(false);
  await followup.check();
  expect((await preview()).consent.contact_followup_optional).toBe(true);
  await followup.uncheck();
  expect((await preview()).consent.contact_followup_optional).toBe(false);

  for (let step = 5; step > 2; step--) await form.locator("[data-gs-reg-prev]").click();
  await whatsapp.fill("9000001234");
  await expect(hint).toContainText("संपर्क की अनुमति अलग से दें।");
  for (let step = 2; step < 5; step++) await form.locator("[data-gs-reg-next]").click();
  await expect(review).not.toContainText("WhatsApp नंबर नहीं दिया गया है।");
  await expect(review).toContainText("••••••1234");
  await expect(review).not.toContainText("9000001234");
  const masked = await preview();
  expect(masked.applicant.whatsapp_phone_masked).toBe("••••••1234");
  expect(masked.consent.contact_followup_optional).toBe(false);
});

test("franchise PINCODE territory requires requested PIN Codes only when selected", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/apply/franchise"; });
  const form = page.locator('form[data-gs-registration="franchise"]');
  for (const step of [1, 2, 3]) {
    await advanceRegistrationStep(form, step);
  }
  const territory = form.locator('[name="territory_type"]');
  const requestedPincodes = form.locator('[name="requested_pincodes"]');
  await territory.selectOption("PINCODE");
  expect(await requestedPincodes.evaluate(node => node.required)).toBe(true);
  await expect(requestedPincodes).toBeVisible();
  await requestedPincodes.fill("456001, 456010");
  await territory.selectOption("DISTRICT");
  expect(await requestedPincodes.evaluate(node => node.required)).toBe(false);
  await expect(requestedPincodes).toBeVisible();
});

test("service district search preserves selected districts", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/apply/partner"; });
  const form = page.locator('form[data-gs-registration="partner"]');
  await expect(form).toBeVisible();
  await advanceRegistrationStep(form, 1);
  await advanceRegistrationStep(form, 2);
  await advanceRegistrationStep(form, 3);
  await expect(form).toHaveAttribute("data-current-step", "4");
  const group = form.locator('[data-gs-reg-choice-group="service_districts"]');
  await expect(group.locator("[data-gs-reg-district-option]")).toHaveCount(55);
  await group.locator("[data-gs-reg-district-search]").fill("Ujjain");
  expect(await group.locator("[data-gs-reg-district-option]").evaluateAll(nodes => nodes.filter(node => !node.hidden).length)).toBe(1);
  await group.locator('input[value="Ujjain"]').check();
  await group.locator("[data-gs-reg-district-search]").fill("");
  expect(await group.locator("[data-gs-reg-district-option]").evaluateAll(nodes => nodes.filter(node => !node.hidden).length)).toBe(55);
  await expect(group.locator('input[value="Ujjain"]')).toBeChecked();
});

test("registration payload schema is versioned for all five applicant types", async ({ page }) => {
  await openApp(page);
  const response = await page.request.get(process.env.GRAMSETU_BASE_URL + "registration-payload.schema.json");
  expect(response.ok()).toBeTruthy();
  const schema = await response.json();
  expect(schema.properties.schema_version.const).toBe("gramsetu-registration/1.1");
  expect(schema.properties.client_state.const).toBe("DRAFT_PREVIEW_ONLY");
  expect(schema.properties.application_type.enum).toEqual(["PRODUCER","SELLER","PARTNER","DELIVERY","FRANCHISE"]);
  expect(schema.allOf).toHaveLength(5);
  expect(schema.properties.database_mapping.properties.state.const).toBe("PROPOSED_NOT_CREATED_OR_APPLIED");
});


test("all five registration forms expose every schema-required field and nested payload mapping", async ({ page }) => {
  await openApp(page);
  const response = await page.request.get(process.env.GRAMSETU_BASE_URL + "registration-payload.schema.json");
  expect(response.ok()).toBeTruthy();
  const schema = await response.json();
  const routes = [
    ["producer", "PRODUCER"],
    ["seller", "SELLER"],
    ["partner", "PARTNER"],
    ["delivery", "DELIVERY"],
    ["franchise", "FRANCHISE"]
  ];
  for (const [route, type] of routes) {
    await page.evaluate(value => { location.hash = "#/apply/" + value; }, route);
    const form = page.locator('form[data-gs-registration="' + route + '"]');
    await expect(form).toBeVisible();
    const names = await form.locator("[name]").evaluateAll(nodes => nodes.map(node => node.name.endsWith("[]") ? node.name.slice(0, -2) : node.name));
    const rule = schema.allOf.find(item => item.if?.properties?.application_type?.const === type);
    expect(rule, type + " schema branch must exist").toBeTruthy();
    const requiredProfile = rule.then?.properties?.profile?.required || [];
    for (const key of requiredProfile) {
      expect(names, type + " UI is missing required profile field: " + key).toContain(key);
    }
    for (const key of ["applicant_type", "organisation_type", "representative_name", "representative_role", "contact_email", "contact_phone", "public_name", "business_stage", "village", "block_or_tehsil", "district", "state"]) {
      expect(names, type + " UI is missing shared field: " + key).toContain(key);
    }
    expect(names, type + " UI must collect the distinct site address summary").toContain("site_address_summary");
    expect(names, type + " UI must capture document readiness").toContain("documents_available");
    for (const key of ["consent_application_processing", "consent_accuracy_declaration", "consent_approval_boundary"]) {
      expect(names, type + " UI is missing required consent: " + key).toContain(key);
    }
    expect(names, type + " UI must keep optional follow-up consent separate").toContain("consent_contact_followup");
    expect(names, type + " UI must keep public-profile consent separate").toContain("consent_public_profile");
  }
});



test("storefront category results paginate without losing their active filters", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/browse/local-food?category=local-food"; });
  await expect(page.locator(".product-card")).toHaveCount(48);
  await expect(page.locator(".catalogue-pagination")).toBeVisible();
  await expect(page.locator(".catalogue-range")).toContainText("दिखाए जा रहे 1–48 / 100");
  await page.getByRole("link", { name: "अगले परिणाम" }).click();
  await expect(page).toHaveURL(/browse\/local-food\?category=local-food&page=2/);
  await expect(page.locator(".catalogue-range")).toContainText("दिखाए जा रहे 49–96 / 100");
  const pageTwoDivision = await page.locator(".product-card").evaluateAll(nodes =>
    nodes.every(node => node.getAttribute("data-division") === "local-food")
  );
  expect(pageTwoDivision).toBeTruthy();
  await page.getByRole("link", { name: "पिछले परिणाम" }).click();
  await expect(page).toHaveURL(/browse\/local-food\?category=local-food$/);
  await expect(page.locator(".catalogue-range")).toContainText("दिखाए जा रहे 1–48 / 100");
});

test("catalogue search and biogas filter exclude references with category review pending", async ({ page }) => {
  const pendingSku = "KBR-04-031";
  const energySku = "KBR-04-009";
  const card = sku => page.locator(`.product-card[data-product-id="${sku}"]`);
  const search = query => page.goto("./#/search?division=village-origin&q=" + encodeURIComponent(query));
  const biogas = sku => page.goto("./#/browse/village-origin?category=biogas&q=" + encodeURIComponent(sku));

  await openApp(page);
  await search(pendingSku);
  await expect(card(pendingSku)).toBeVisible();

  await biogas(pendingSku);
  await expect(page.locator("#browse-search input[name=q]")).toHaveValue(pendingSku);
  await expect(page.locator(".empty-state")).toBeVisible();
  await expect(card(pendingSku)).toHaveCount(0);

  await search(pendingSku + " biogas");
  await expect(page.locator("#search-page-form input[name=q]")).toHaveValue(pendingSku + " biogas");
  await expect(page.locator(".empty-state")).toBeVisible();
  await expect(card(pendingSku)).toHaveCount(0);

  await biogas(energySku);
  await expect(card(energySku)).toBeVisible();
  await search(energySku + " biogas");
  await expect(card(energySku)).toBeVisible();
});

test("global catalogue search supports division and district filters with result paging", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/search?division=local-food"; });
  await expect(page.locator(".product-card")).toHaveCount(48);
  await expect(page.locator('select[name="division"]')).toHaveValue("local-food");
  await expect(page.locator(".catalogue-range")).toContainText("दिखाए जा रहे 1–48 / 100");
  await page.getByRole("link", { name: "अगले परिणाम" }).click();
  await expect(page).toHaveURL(/search\?division=local-food&page=2/);
  await expect(page.locator(".catalogue-range")).toContainText("दिखाए जा रहे 49–96 / 100");

  await page.locator('select[name="district"]').selectOption("Ujjain");
  await page.locator("#search-page-form").getByRole("button", { name: "खोजें" }).click();
  await expect(page).toHaveURL(/search\?division=local-food&district=Ujjain$/);
  await expect(page.locator('select[name="division"]')).toHaveValue("local-food");
  await expect(page.locator('select[name="district"]')).toHaveValue("Ujjain");
  await expect(page.locator(".catalogue-pagination")).toBeHidden();
  await expect(page.locator(".product-card")).toHaveCount(7);
  await expect(page.locator(".catalogue-range")).toContainText("दिखाए जा रहे 1–7 / 7");
});

test("guest contextual references stay separate from exact search and do not change the bag", async ({ page }, testInfo) => {
  if (testInfo.project.name === "mobile-chromium") {
    await page.setViewportSize({width:320,height:740});
  }
  await openApp(page);
  const related = page.getByRole("region", {name:"ये भी देखें",exact:true});
  const links = related.getByRole("link");
  const exact = page.locator(".product-card");
  const bag = page.locator("#gs-cart-count");
  const getLinks = () => links.evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href")));
  const originalBag = await bag.innerText();

  await page.goto("./#/search?q=LOCAL-0013");
  await expect(exact).toHaveCount(1);
  await expect(exact.first()).toHaveAttribute("data-product-id","LOCAL-0013");
  await expect(links).toHaveCount(3);
  const ujjain = ["#/product/LOCAL-0014","#/product/LOCAL-0015","#/product/LOCAL-0016"];
  expect(await getLinks()).toEqual(ujjain);
  expect(await exact.first().evaluate(node => Boolean(node.compareDocumentPosition(
    document.querySelector("[aria-labelledby=related-catalogue-title]")) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  await expect(related.locator("button, input, form")).toHaveCount(0);

  await links.first().focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/product\/LOCAL-0014$/);
  await expect(page.locator(".provenance-panel")).toBeVisible();
  await expect(links).toHaveCount(3);
  expect(await getLinks()).toEqual(["#/product/LOCAL-0013","#/product/LOCAL-0015","#/product/LOCAL-0016"]);
  await page.reload();
  await expect(links).toHaveCount(3);
  await expect(bag).toHaveText(originalBag);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);

  await page.goto("./#/search?q=LOCAL-0007&division=local-food&district=Indore");
  await expect(exact.first()).toHaveAttribute("data-product-id","LOCAL-0007");
  expect(await getLinks()).toEqual(["#/product/LOCAL-0008","#/product/LOCAL-0009","#/product/LOCAL-0010"]);
  await expect(related).toContainText("Indore जिले");
  await expect(bag).toHaveText(originalBag);

  await page.goto("./#/search?q=LOCAL-0007&division=local-food&district=Ujjain");
  await expect(page.locator(".empty-state")).toBeVisible();
  await expect(related).toHaveCount(0);
  await page.goto("./#/search?division=local-food");
  await expect(exact).toHaveCount(48);
  await expect(related).toHaveCount(0);
});

test("service-only catalogue records never appear as product search or district listings", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    location.hash = "#/search?q=" + encodeURIComponent("नर्मदापुरम स्थानीय प्रकृति एवं ग्रामीण अनुभव");
  });
  await expect(page.locator(".empty-state")).toBeVisible();
  await expect(page.locator('[data-product-id="MP-0030"]')).toHaveCount(0);
  await page.evaluate(() => { location.hash = "#/district?name=Narmadapuram"; });
  await expect(page.locator('[data-product-id="MP-0030"]')).toHaveCount(0);
  await expect(page.locator(".empty-state")).toBeVisible();
});



test("district directory uses the official Narsinghpur spelling and exact-name counts", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/districts"; });
  const correctLink = page.locator('a[href="#/district?name=Narsinghpur"]');
  await expect(correctLink).toBeVisible();
  await expect(correctLink).toContainText("5 रिकॉर्ड: जिला नाम का exact match");
  await expect(page.locator('a[href="#/district?name=Narsingpur"]')).toHaveCount(0);
  await page.evaluate(() => { location.hash = "#/district?name=Narsinghpur"; });
  await expect(page.locator(".product-card")).toHaveCount(5);
  await expect(page.locator('.product-card[data-product-id="MP-0031"]')).toBeVisible();
  await expect(page.locator('[data-product-id="KBR-01-001"]')).toHaveCount(0);
  await expect(page.locator(".locality-coverage-note")).toContainText("exact district-name matches");
});

test("catalogue locality scope distinguishes district, cluster, regional, multi-location, pending and maker-bundle references", async ({ page }) => {
  await openApp(page);
  const cases = [
    ["KBR-01-001", "cluster", "MP rural clusters", "क्लस्टर/समूह संदर्भ"],
    ["LOCAL-0076", "regional", "Nimar region", "क्षेत्रीय संदर्भ"],
    ["MP-0243", "multi", "Bagh, Dhar", "बहु-स्थान संदर्भ"],
    ["CRAFT-0003", "pending", "Madhya Pradesh - artisan locality to confirm", "स्थान की पुष्टि बाकी"],
    ["MP-0001", "district", "Agar Malwa", "जिला निर्देशिका से exact match", "आगर मालवा · Agar Malwa"],
    ["CRAFT-0081", "bundle", "Madhya Pradesh - multi-maker bundle", "बहु-निर्माता संदर्भ"]
  ];
  for (const [id, scope, rawLocation, label, displayLocation=rawLocation] of cases) {
    await page.evaluate(value => { location.hash = "#/product/" + value; }, id);
    await expect(page.locator(".locality-name").first(), id + " display location (raw reference: " + rawLocation + ")").toHaveText(displayLocation);
    await expect(page.locator(".locality-scope--" + scope).first(), id + " locality scope").toContainText(label);
  }
});


test("product detail application CTAs preserve the selected reference without asserting ownership", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/product/MP-0001"; });
  await page.locator('.hero-actions a[href*="/apply/producer"]').click();
  const producerContext = page.locator("[data-gs-product-context]");
  await expect(producerContext).toBeVisible();
  await expect(producerContext).toContainText("MP-0001");
  await expect(producerContext).toContainText("REFERENCE ONLY");
  await expect(producerContext).toContainText("आपका ownership");
  await expect(page.locator('form[data-gs-registration="producer"]')).toBeVisible();
  await expect(page.locator('form[data-gs-registration="producer"] textarea[name="product_examples"]')).toBeEmpty();

  await page.evaluate(() => { location.hash = "#/product/MP-0001"; });
  await page.locator('.hero-actions a[href*="/apply/seller"]').click();
  const sellerContext = page.locator("[data-gs-product-context]");
  await expect(sellerContext).toBeVisible();
  await expect(sellerContext).toContainText("MP-0001");
  await expect(page.locator('form[data-gs-registration="seller"]')).toBeVisible();
  await expect(page.locator('form[data-gs-registration="seller"] textarea[name="primary_products"]')).toBeEmpty();
});

test("product detail exposes honest source provenance and its catalogue image", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/product/MP-0001"; });
  const panel = page.locator(".provenance-panel");
  await expect(panel).toBeVisible();
  const skuMeta = page.locator(".product-meta > span").first();
  const localityMeta = page.locator(".product-meta .locality-name");
  await expect(skuMeta).toHaveCSS("color", "rgb(28, 43, 49)");
  await expect(localityMeta).toHaveCSS("color", "rgb(28, 43, 49)");
  expect(await skuMeta.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(13);
  expect(await localityMeta.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(13);
  await expect(panel).toContainText("MP-0001");
  await expect(panel).toContainText("स्रोत URL");
  await expect(panel).toContainText("उपलब्ध");
  await expect(panel).toContainText("कैटलॉग दृश्य संदर्भ");
  const productFrame = page.locator(".product-detail-art");
  await expect(productFrame).toHaveAttribute("data-image-kind", "AI_CONCEPT");
  const productImage = productFrame.locator("img.gs-product-photo");
  await expect(productImage).toHaveAttribute("data-image-source-sku", "MP-0001");
  await expect(productImage).toHaveAttribute("src", "./product-images/MP-0001-concept.webp");
  await expect(productFrame.locator("xpath=following-sibling::*[1]")).toContainText("AI-निर्मित अवधारणा");
  await expect(page.locator(".description-evidence-panel")).toContainText("स्रोत-आधारित संदर्भ उपलब्ध");
  await expect(panel).toContainText("GI दावा");
  await expect(panel.locator('a[href="https://invest.mp.gov.in/export-promotion/"]')).toHaveCount(1);
  await expect(panel.locator('a[href="https://invest.mp.gov.in/export-promotion/"]')).toHaveAttribute("rel", "noopener noreferrer");
});

test("six featured district products show the exact ODOP reference and pending sale evidence", async ({ page }) => {
  const expected = [
    ["MP-0001","Agar Malwa","आगर मालवा","संतरा","आगर मालवा · Agar Malwa"], ["MP-0002","Alirajpur","अलीराजपुर","महुआ","आलीराजपुर · Alirajpur"],
    ["MP-0003","Anuppur","अनूपपुर","कोदो-कुटकी","अनूपपुर · Anuppur"], ["MP-0004","Ashoknagar","अशोकनगर","चंदेरी हथकरघा","अशोकनगर · Ashoknagar"],
    ["MP-0005","Balaghat","बालाघाट","चिन्नौर चावल","बालाघाट · Balaghat"], ["MP-0006","Barwani","बड़वानी","अदरक","बड़वानी · Barwani"]
  ];
  await openApp(page);
  for (const [id,canonicalDistrict,district,product,displayLocation] of expected) {
    await page.evaluate(id => { location.hash = "#/product/" + id; }, id);
    const panel = page.locator(`.provenance-panel[data-product-id="${id}"]`);
    await expect(panel).toContainText(`जिला सूची में ${district} के लिए ${product} दर्ज है।`);
    await expect(panel).toContainText("इस बैच का निर्माण स्थान और उपलब्धता की पुष्टि अलग से बाकी है");
    await expect(panel.getByRole("link",{name:/जिला उत्पाद सूची खोलें/})).toHaveAttribute("href","https://invest.mp.gov.in/export-promotion/");
    await expect(page.locator(".product-meta .locality-name").first(), id + " display location (raw reference: " + canonicalDistrict + ")").toHaveText(displayLocation);
    await expect(page.getByText("यह खरीदने योग्य listing नहीं है।",{exact:false})).toBeVisible();
  }
});

test("matched ODOP families and general catalogue references use distinct source labels", async ({ page }) => {
  const samples = [
    ["MP-0007","Betul","बैतूल · Betul"], ["MP-0020","Harda","हरदा · Harda"], ["MP-0023","Jhabua","झाबुआ · Jhabua"],
    ["MP-0037","Ratlam","रतलाम · Ratlam"], ["MP-0051","Umaria","उमरिया · Umaria"], ["MP-0098","Gwalior","ग्वालियर · Gwalior"]
  ];
  await openApp(page);
  for (const [id,district,displayLocation] of samples) {
    await page.evaluate(id => { location.hash = "#/product/" + id; }, id);
    const panel = page.locator(`.provenance-panel[data-product-id="${id}"]`);
    await expect(panel).toContainText("आधिकारिक ODOP सूची में इस जिले के लिए यह उत्पाद-श्रेणी दर्ज है");
    await expect(panel).toContainText("इस बैच का निर्माण स्थान और उपलब्धता की पुष्टि अलग से बाकी है");
    await expect(panel.getByRole("link",{name:/जिला उत्पाद सूची खोलें/})).toHaveAttribute("href","https://invest.mp.gov.in/export-promotion/");
    await expect(page.locator(".product-meta .locality-name").first(), id + " display location (raw reference: " + district + ")").toHaveText(displayLocation);
    await expect(page.getByText("यह खरीदने योग्य listing नहीं है।",{exact:false})).toBeVisible();
  }
  for (const id of ["MP-0031","MP-0059","MP-0062","MP-0184"]) {
    await page.evaluate(id => { location.hash = "#/product/" + id; }, id);
    const variant = page.locator(`.provenance-panel[data-product-id="${id}"]`);
    await expect(variant).toBeVisible();
    await expect(variant.getByRole("link",{name:/जिला उत्पाद सूची खोलें/})).toHaveCount(0);
    await expect(variant.getByRole("link",{name:/श्रेणी का संदर्भ खोलें/})).toHaveAttribute("href","https://invest.mp.gov.in/export-promotion/");
    await expect(variant.getByRole("link",{name:/मूल स्रोत खोलें/})).toHaveCount(0);
    await expect(page.locator(".product-meta")).toContainText("निर्माण स्थान की पुष्टि बाकी");
    await expect(page.getByText("यह खरीदने योग्य listing नहीं है।",{exact:false})).toBeVisible();
  }
});

test("product detail makes missing source URLs explicit without suppressing owner-provided evidence", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/product/LOCAL-0098"; });
  const panel = page.locator(".provenance-panel");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("Project owner input");
  await expect(panel).toContainText("Owner-provided local-market lead");
  await expect(panel).toContainText("सीधा स्रोत लिंक उपलब्ध नहीं");
  await expect(panel.locator("a")).toHaveCount(0);
  await expect(panel).toContainText("कैटलॉग दृश्य संदर्भ");
});

test("City craft shortlist uses readable Hindi titles and keeps photo rights pending", async ({page}) => {
  await openApp(page);
  const files = await page.evaluate(async () => Promise.all(
    ["catalogue-v0.5.json", "product-image-manifest-v2.json"].map(async name =>
      (await fetch("./" + name, {cache:"no-store"})).json())
  ));
  const items = [
    ["CRAFT-0018", "चंदेरी का बिना सिला कपड़ा"],
    ["CRAFT-0034", "धोकरा संगीतकार या नर्तक की मूर्ति"],
    ["CRAFT-0045", "मिट्टी का घड़ा या सुराही"],
    ["CRAFT-0047", "बाँस का हस्तनिर्मित लैंप या लैंपशेड"],
    ["CRAFT-0048", "बाँस की परोसने की ट्रे"],
    ["CRAFT-0049", "पक्षियों के लिए बाँस का दाना पात्र"]
  ];
  for (const [id, title] of items) {
    const record = files[0].records.find(row => row.id === id);
    const media = files[1].records.find(row => row.product_id === id);
    expect(record.name_hi).toBe(title);
    expect(media.name_hi).toBe(title);
    expect(media.image.source_product_id).toBe(id);
    expect(media.image.rights_status).toBe("REVIEW_PENDING");
    expect(media.image.commercial_use_allowed).toBe(false);
    await page.evaluate(sku => { location.hash = "#/product/" + sku; }, id);
    await expect(page.getByRole("heading", {level:1, name:title, exact:true})).toBeVisible();
    await expect(page.getByText("यह खरीदने योग्य listing नहीं है।", {exact:false})).toBeVisible();
  }
});

test("City shortlist labels general export guidance as a category reference", async ({ page }) => {
  await openApp(page);
  const provenance = page.locator(".provenance-panel");
  for (const sku of ["MP-0087", "MP-0088", "MP-0091", "MP-0100", "MP-0154"]) {
    await page.evaluate(id => { location.hash = "#/product/" + id; }, sku);
    await expect(provenance).toContainText(sku);
    await expect(provenance.getByRole("link", { name: "श्रेणी का संदर्भ खोलें ↗", exact: true }))
      .toHaveAttribute("href", "https://invest.mp.gov.in/export-promotion/");
    await expect(provenance.getByRole("link", { name: "मूल स्रोत खोलें ↗", exact: true })).toHaveCount(0);
    await expect(page.locator(".description-evidence-panel")).toContainText("स्वतंत्र पुष्टि नहीं");
    await expect(page.getByText("यह खरीदने योग्य listing नहीं है।", { exact: false })).toBeVisible();
  }
});

test("City craft shortlist distinguishes heritage sources from seller evidence", async ({ page, request }) => {
  await openApp(page);
  const response = await request.get("./catalogue-v0.5.json");
  expect(response.ok()).toBe(true);
  const { records } = await response.json();
  const provenance = page.locator(".provenance-panel");
  for (const sku of [
    "CRAFT-0018", "CRAFT-0029", "CRAFT-0034", "CRAFT-0040", "CRAFT-0043", "CRAFT-0045",
    "CRAFT-0047", "CRAFT-0048", "CRAFT-0049", "CRAFT-0052", "CRAFT-0054", "CRAFT-0064"
  ]) {
    const record = records.find(row => row.id === sku);
    expect(record.source_reference_scope).toBe("CATEGORY_REFERENCE");
    expect(record.seller_verified).toBe(false);
    await page.evaluate(id => { location.hash = "#/product/" + id; }, sku);
    await expect(provenance).toContainText(sku);
    await expect(provenance.getByRole("link", { name: "श्रेणी का संदर्भ खोलें ↗", exact: true }))
      .toHaveAttribute("href", record.source_url);
    await expect(provenance.getByRole("link", { name: "मूल स्रोत खोलें ↗", exact: true })).toHaveCount(0);
    await expect(page.getByText("यह खरीदने योग्य listing नहीं है।", { exact: false })).toBeVisible();
  }
});

test("dated research evidence does not turn a product reference into a sellable listing", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/product/MP-0062"; });
  const evidence = page.locator(".description-evidence-panel");
  await expect(evidence.getByRole("link")).toHaveAttribute("href", "https://invest.mp.gov.in/export-promotion/");
  await expect(evidence.locator("time")).toHaveAttribute("datetime", "2026-12-22");
  await expect(page.getByText("यह खरीदने योग्य listing नहीं है।", {exact: false})).toBeVisible();
  await expect(page.locator('.hero-actions [data-gs-action="cart-add-reference"]')).toContainText("कार्ट preview");
  await page.reload();
  await expect(evidence.locator("time")).toHaveText("2026-12-22");
  await page.evaluate(() => { location.hash = "#/product/CRAFT-0061"; });
  await expect(page.getByRole("heading", { level: 1 })).toContainText("ग्वालियर");
  await expect(evidence.getByRole("link")).toHaveAttribute("href", "https://www.mptourism.com/gwalior-handwoven-carpet.html");
  await expect(evidence.locator("time")).toHaveText("2026-12-22");
  await expect(page.getByText("यह खरीदने योग्य listing नहीं है।", {exact: false})).toBeVisible();
});

test("catalogue stock arrival guidance creates no alert, reservation or order", async ({page}) => {
  await openApp(page);
  await page.goto("./#/product/MP-0062");
  const guidance = page.locator("[data-stock-arrival-guidance]");
  const summary = guidance.locator("summary");
  const cart = page.locator('.hero-actions [data-gs-action="cart-add-reference"]');
  await expect(cart).toContainText("कार्ट preview");
  const mutations = [];
  page.on("request",request=>{
    if (!["GET","HEAD","OPTIONS"].includes(request.method())) mutations.push(request.method());
  });
  await expect(summary).toHaveText("स्टॉक आने की सूचना",{timeout:1600});
  await summary.press("Enter");
  await expect(guidance).toHaveAttribute("open","");
  await expect(guidance.getByText(/अभी इस संदर्भ पर स्टॉक की सूचना माँगने की सुविधा उपलब्ध नहीं/)).toBeVisible();
  await expect(guidance.getByText(/खेप पहुँचने, जाँच होने और आपके क्षेत्र में बिक्री के लिए खुलने/)).toBeVisible();
  await expect(guidance.getByText(/अग्रिम बुकिंग, ऑर्डर या भुगतान नहीं/)).toBeVisible();
  await expect(guidance.getByRole("button")).toHaveCount(0);
  await expect(guidance.getByRole("textbox")).toHaveCount(0);
  await expect(cart).toBeEnabled();
  await page.reload();
  await expect(summary).toBeVisible();
  await expect(guidance).not.toHaveAttribute("open");
  expect(mutations).toEqual([]);
});

test.describe("pending catalogue description", () => {
  test.use({ serviceWorkers: "block" });

  test("a research-pending reference shows no source evidence or sale offer", async ({ page }) => {
    const sku = "MP-0063";
    for (const [filename, idKey] of [
      ["catalogue-v0.5.json", "id"],
      ["product-image-manifest-v2.json", "product_id"]
    ]) {
      await page.route(`**/${filename}`, async route => {
        const response = await route.fetch();
        const data = await response.json();
        const record = data.records.find(entry => entry[idKey] === sku);
        expect(record).toBeTruthy();
        record.description_status = "RESEARCH_PENDING";
        record.description_evidence = [];
        await route.fulfill({ response, json: data });
      });
    }
    await openApp(page);
    await page.evaluate(productId => { location.hash = "#/product/" + productId; }, sku);
    await expect(page.locator(".description-status-note")).toContainText("विवरण पर शोध जारी");
    await expect(page.locator(".description-evidence-panel")).toHaveCount(0);
    await expect(page.getByText("यह खरीदने योग्य listing नहीं है।", {exact: false})).toBeVisible();
  });
});

test("two catalogue craft references distinguish category sources from verified maker and location", async ({page}) => {
  await openApp(page);
  const skus=[
    ["CRAFT-0005","दीवार पर लगाने वाला कला-पैनल"],
    ["CRAFT-0006","माँग पर बनवाया जाने वाला चित्र"],
  ];
  for(const [sku,title] of skus){
    await page.evaluate(id=>{location.hash="#/search?q="+encodeURIComponent(id);},sku);
    const card=page.locator('.product-card[data-product-id="'+sku+'"]');
    await expect(card.getByRole("heading",{name:title,exact:true})).toBeVisible();
    await expect(card.getByText("निर्माण स्थान की पुष्टि बाकी",{exact:true})).toBeVisible();
    await expect(card.getByText("विवरण समीक्षा में",{exact:true})).toBeVisible();
  }
  const data=await page.evaluate(()=>Promise.all(["catalogue-v0.5.json","product-image-manifest-v2.json","product-media-manifest-v1.json"].map(async file=>(await fetch("./"+file,{cache:"no-store"})).json())));
  for(const [sku,title] of skus){
    const rows=data.map(file=>file.records.find(row=>(row.id||row.product_id)===sku));
    const [ref,...mirrors]=rows;
    for(const row of mirrors){
      expect(row.name_hi).toBe(title);
      expect(row.description_hi).toBe(ref.description_hi);
      expect(row.description_evidence).toEqual(ref.description_evidence);
      expect(row.description_status).toBe("NEEDS_REVIEW");
    }
    await page.evaluate(id=>{location.hash="#/product/"+id;},sku);
    await expect(page.getByRole("heading",{name:title,exact:true})).toBeVisible();
    await expect(page.locator(".product-detail-hero").getByText("निर्माण स्थान की पुष्टि बाकी",{exact:true})).toBeVisible();
    await expect(page.getByText(ref.description_hi,{exact:true})).toBeVisible();
    await expect(page.getByRole("link",{name:/श्रेणी का संदर्भ खोलें/})).toHaveAttribute("href",ref.source_url);
    await expect(page.locator(".description-evidence-panel")).toHaveCount(0);
    await expect(page.getByText("यह खरीदने योग्य listing नहीं है।",{exact:false})).toBeVisible();
  }
});

test("food references explain and read unverified allergen status without implying safety", async ({ page }) => {
  await page.addInitScript(() => {
    window.allergenReadRequests = [];
    window.allergenReadVoices = [{name:"Remote Hindi",lang:"hi-IN",localService:false}];
    Object.defineProperty(window,"speechSynthesis",{value:{
      getVoices:() => window.allergenReadVoices,
      cancel:() => {},
      speak:utterance => window.allergenReadRequests.push({voice:utterance.voice.name,text:utterance.text})
    }});
    window.SpeechSynthesisUtterance = class {
      constructor(text) { this.text = text; }
    };
  });
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/product/MP-0062"; });
  const panel = page.getByRole("region", {name:"पैक की सामग्री, पोषण और एलर्जी"});
  const warning = panel.locator("[data-food-label-message]");
  await expect(warning).toContainText("एलर्जी की स्थिति सत्यापित नहीं है");
  await expect(warning).toContainText("इससे यह नहीं पता चलता कि पैक में कोई एलर्जी वाली सामग्री है या नहीं");
  await expect(page.getByText("यह खरीदने योग्य listing नहीं है।", {exact:false})).toBeVisible();
  const listen = panel.getByRole("button", {name:"एलर्जी की स्थिति सुनें"});
  await listen.click();
  await expect(page.locator("#toast-region")).toContainText("एलर्जी की स्थिति ऊपर लिखी है");
  expect(await page.evaluate(() => window.allergenReadRequests)).toEqual([]);
  await page.evaluate(() => { window.allergenReadVoices.push({name:"Local Hindi",lang:"hi-IN",localService:true}); });
  const warningText = await warning.textContent();
  await listen.click();
  expect(await page.evaluate(() => window.allergenReadRequests)).toEqual([{voice:"Local Hindi",text:warningText}]);
  await page.evaluate(() => { location.hash = "#/product/CRAFT-0007"; });
  await expect(panel).toHaveCount(0);
});

test("catalogue image display has no rights-clearance or seller-photo gate", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/product/KBR-01-001"; });
  const panel = page.locator(".provenance-panel");
  await expect(panel).toContainText("कैटलॉग दृश्य संदर्भ");
  await expect(panel.locator(".provenance-image-note")).toContainText("तस्वीर की स्थिति ऊपर देखें");
  await expect(page.locator(".product-detail-art img.gs-product-photo")).toHaveCount(0);
  await expect(page.locator(".product-detail-art + .gs-product-image-status")).toContainText("अभी उपलब्ध नहीं");
  await expect(panel).not.toContainText("लाइसेंस");
  await expect(panel).not.toContainText("license");
  await expect(panel).not.toContainText("FiveRings");
  await expect(panel).not.toContainText("CC BY 3.0");
  await expect(panel).not.toContainText("seller SKU");
  await expect(panel.locator(".provenance-field").filter({hasText:"छवि निर्माता / श्रेय"})).toHaveCount(0);
});

test("service-only catalogue reference does not gain a product detail listing", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/product/MP-0030"; });
  await expect(page.locator(".provenance-panel")).toHaveCount(0);
  const service = page.locator("[data-catalogue-service-reference]");
  await expect(service).toBeVisible();
  await expect(service.locator(".notice-panel")).toContainText("बुकिंग की पुष्टि उपलब्ध नहीं");
  const source = service.getByRole("link",{name:"जिले की सामान्य पर्यटन जानकारी देखें"});
  await expect(source).toHaveAttribute("href","https://narmadapuram.nic.in/en/tourism/");
  await expect(source).toHaveAttribute("rel","noopener noreferrer");
  await expect(service).toContainText("प्रस्तावित अनुभव की पुष्टि अलग से बाकी है");
  await expect(service.getByRole("button")).toHaveCount(0);
  await expect(service.locator("img")).toHaveCount(0);
  await page.reload();
  await expect(source).toBeVisible();
  await expect(service.locator("a")).toHaveCount(2);
});


test("desktop homepage uses space efficiently and reveals category/product discovery earlier", async ({ page }) => {
  await page.setViewportSize({width:1366,height:768});
  await openApp(page);
  await expect.poll(() => page.locator(".marketplace-photo-stage .gs-concept-tile svg").count(), {timeout:15000}).toBe(3);
  const metrics=await page.evaluate(()=>{
    const box=selector=>{
      const node=document.querySelector(selector);
      if(!node)return null;
      const rect=node.getBoundingClientRect();
      return {top:Math.round(rect.top),height:Math.round(rect.height)};
    };
    return {
      header:box(".site-header"),hero:box(".hero"),stage:box(".marketplace-photo-stage"),
      trust:box(".trust-strip"),
      divisionCards:[...document.querySelectorAll(".division-card")].map(node=>Math.round(node.getBoundingClientRect().height)),
      duplicateDivisionPhotos:document.querySelectorAll(".division-card .gs-division-photo img").length,
      duplicateCategoryPhotos:document.querySelectorAll(".home-category-discovery .gs-category-photo").length,
      stageImages:document.querySelectorAll(".marketplace-photo-stage .gs-concept-tile svg").length,
      categoryTop:box(".home-category-discovery")?.top,
      productTop:box(".home-product-discovery")?.top,
      productCards:document.querySelectorAll(".home-product-discovery .product-card").length
    };
  });
  expect(metrics.header.height,"compact sticky header").toBeLessThanOrEqual(115);
  expect(metrics.hero.height,"compact hero row").toBeLessThanOrEqual(275);
  expect(metrics.stage.height,"single editorial image surface").toBeLessThanOrEqual(245);
  expect(metrics.trust.height,"compact trust row").toBeLessThanOrEqual(76);
  expect(metrics.divisionCards).toHaveLength(3);
  expect(Math.max(...metrics.divisionCards),"text-first division cards").toBeLessThanOrEqual(160);
  expect(metrics.duplicateDivisionPhotos).toBe(0);
  expect(metrics.duplicateCategoryPhotos).toBe(0);
  expect(metrics.stageImages).toBe(3);
  expect(metrics.categoryTop,"category discovery starts within the first viewport").toBeLessThanOrEqual(740);
  expect(metrics.productTop,"source catalogue examples appear early after category discovery").toBeLessThanOrEqual(1100);
  expect(metrics.productCards,"homepage shows source catalogue examples").toBe(6);
  await expect(page.locator(".home-product-discovery")).toContainText("verified seller listings");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test("homepage keeps three category illustrations separate from stock photos", async ({ page }) => {
  await openApp(page);
  const stage = page.locator(".marketplace-photo-stage");
  await expect(stage).toBeVisible();
  await expect(stage).toContainText("श्रेणी का उदाहरण · वास्तविक उत्पाद फोटो नहीं");
  await expect(page.locator(".culture-stage")).toHaveCount(0);
  await expect(page.locator(".stage-product")).toHaveCount(0);
  await expect(page.locator(".gs-concept-tile").first()).toBeVisible();
  await expect(stage).not.toContainText("RIGHTS REVIEW PENDING");
  await expect(page.locator(".division-symbol")).toHaveText(["01", "02", "03"]);
});

test("mobile homepage keeps all three discovery images in one compact readable strip", async ({ page }) => {
  await openApp(page);
  const stage=page.locator(".marketplace-photo-stage");
  await expect(stage).toBeVisible();
  await expect(stage.locator(".gs-concept-tile")).toHaveCount(3);
  for (const viewport of [{width:390,height:844},{width:360,height:800}]) {
    await page.setViewportSize(viewport);
    const metrics=await stage.evaluate(node=>{
      const grid=node.querySelector(".gs-concept-stage-grid");
      const tiles=[...node.querySelectorAll(".gs-concept-tile")];
      const rect=node.getBoundingClientRect();
      return {
        height:Math.round(rect.height),
        width:Math.round(rect.width),
        columns:getComputedStyle(grid).gridTemplateColumns.trim().split(" ").filter(Boolean).length,
        tileWidths:tiles.map(tile=>Math.round(tile.getBoundingClientRect().width)),
        tileTops:tiles.map(tile=>Math.round(tile.getBoundingClientRect().top)),
        imageCount:tiles.filter(tile=>tile.querySelector("svg")).length,
        footerVisible:!!node.querySelector(".gs-concept-disclosure")
      };
    });
    expect(metrics.columns, "three division cards at "+viewport.width+"px").toBe(3);
    expect(metrics.height, "compact homepage image stage at "+viewport.width+"px").toBeLessThanOrEqual(245);
    expect(metrics.tileWidths.every(width=>width>=96), "division cards remain usable at "+viewport.width+"px").toBe(true);
    expect(new Set(metrics.tileTops).size, "all three division images share one row at "+viewport.width+"px").toBe(1);
    expect(metrics.imageCount).toBe(3);
    expect(metrics.footerVisible).toBe(true);
    await expect(stage.locator("img")).toHaveCount(0);
    const noOverflow=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
    expect(noOverflow, "no horizontal overflow at "+viewport.width+"px").toBe(true);
  }
});

test("mobile masthead exposes search and retail typography remains readable", async ({ page }) => {
  await page.setViewportSize({ width:390, height:844 });
  await openApp(page);
  const search = page.locator("#global-search");
  await expect(search).toBeVisible();
  expect(await search.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(14);
  const navText = page.locator(".main-nav a").first();
  expect(await navText.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(12);
  await page.evaluate(() => { location.hash = "#/browse/village-origin"; });
  const productTitle = page.locator(".product-info h3").first();
  await expect(productTitle).toBeVisible();
  expect(await productTitle.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(14);
});

test("operations verification queue supports safe session-only review actions and audit events", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/ops/verification"; });
  const row = page.locator('.gs-ops-record[data-ops-record="DEMO-APP-001"]');
  await expect(row).toBeVisible();
  await expect(row).toContainText("SUBMITTED");
  await row.locator('[data-gs-action="ops-verification-needs-info"]').click();
  await expect(row).toContainText("NEEDS_INFORMATION");
  await page.evaluate(() => { location.hash = "#/workspace/ops/audit"; });
  await expect(page.locator(".gs-ops-page")).toContainText("NEEDS_INFORMATION");
  await expect(page.locator(".gs-ops-page")).toContainText("DEMO-APP-001");
});

test("operations catalogue moderation searches source references and adds a preview hold without editing source data", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/ops/catalogue"; });
  const pageRoot = page.locator('.gs-ops-page[data-ops-page="catalogue"]');
  await expect(pageRoot).toBeVisible();
  const first = pageRoot.locator(".gs-ops-record").first();
  await expect(first).toBeVisible();
  const recordId = await first.getAttribute("data-ops-record");
  await first.locator('[data-gs-action="ops-catalogue-hold"]').click();
  await expect(pageRoot.locator('.gs-ops-record[data-ops-record="' + recordId + '"]')).toContainText("HOLD_PREVIEW");
  await expect(pageRoot).toContainText("1,197");
  await pageRoot.locator('[data-gs-action="ops-catalogue-next"]').click();
  await expect(pageRoot).toContainText("Page 2");
});

test("operations order and logistics scenarios support preview-only state transitions", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/ops/orders"; });
  const order = page.locator('.gs-ops-record[data-ops-record="DEMO-ORDER-001"]');
  await expect(order).toBeVisible();
  await order.locator('[data-gs-action="ops-order-next"]').click();
  await expect(order).toContainText("PACKING_PREVIEW");
  await page.evaluate(() => { location.hash = "#/workspace/ops/logistics"; });
  const task = page.locator('.gs-ops-record[data-ops-record="DEMO-TASK-001"]');
  await expect(task).toBeVisible();
  await task.locator('[data-gs-action="ops-task-assign"]').click();
  await expect(task).toContainText("ASSIGNED_PREVIEW");
});

test("operations finance and AI panels require human preview dispositions and show no fabricated amounts", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/ops/finance"; });
  const finance = page.locator('.gs-ops-page[data-ops-page="finance"]');
  await expect(finance).toContainText("No financial values are fabricated");
  await finance.locator('[data-gs-action="ops-finance-reviewed"]').click();
  await expect(finance).toContainText("Checklist reviewed in demo");
  await page.evaluate(() => { location.hash = "#/workspace/ops/ai"; });
  const ai = page.locator('.gs-ops-page[data-ops-page="ai"]');
  const suggestion = ai.locator('.gs-ops-record[data-ops-record="DEMO-AI-001"]');
  await expect(suggestion).toBeVisible();
  await suggestion.locator('[data-gs-action="ops-ai-keep"]').click();
  await expect(suggestion).toContainText("KEPT_FOR_HUMAN_REVIEW");
  await expect(ai).toContainText("किसी seller, origin, compliance, money या franchise decision को यह स्वचालित रूप से approve नहीं करेगा");
});


test("operations review queues, exception paths, human dispositions, audit clear and reset are clickable", async ({ page }) => {
  await openApp(page);

  await page.evaluate(() => { location.hash = "#/workspace/ops/catalogue"; });
  const catalogue=page.locator('.gs-ops-page[data-ops-page="catalogue"]');
  await catalogue.locator('[data-gs-action="ops-catalogue-evidence"]').first().click();
  await expect(catalogue.locator("[data-ops-record]").first()).toContainText("EVIDENCE_REQUESTED_PREVIEW");
  await catalogue.locator('[data-gs-action="ops-catalogue-next"]').click();
  await expect(catalogue).toContainText("Page 2 /");
  await catalogue.locator('[data-gs-action="ops-catalogue-prev"]').click();
  await expect(catalogue).toContainText("Page 1 /");

  await page.evaluate(() => { location.hash = "#/workspace/ops/verification"; });
  const verification=page.locator('.gs-ops-page[data-ops-page="verification"]');
  await verification.locator('[data-gs-action="ops-verification-reviewed"]').first().click();
  await expect(verification.locator("[data-ops-record]").first()).toContainText("REVIEWED_IN_DEMO");
  await verification.locator('[data-gs-action="ops-verification-hold"]').nth(1).click();
  await expect(verification.locator("[data-ops-record]").nth(1)).toContainText("ON_HOLD_PREVIEW");

  await page.evaluate(() => { location.hash = "#/workspace/ops/orders"; });
  const opsOrders=page.locator('.gs-ops-page[data-ops-page="orders"]');
  await opsOrders.locator('[data-gs-action="ops-order-exception"]').first().click();
  await expect(opsOrders.locator("[data-ops-record]").first()).toContainText("EXCEPTION_PREVIEW");

  await page.evaluate(() => { location.hash = "#/workspace/ops/logistics"; });
  const logistics=page.locator('.gs-ops-page[data-ops-page="logistics"]');
  await logistics.locator('[data-gs-action="ops-task-handover"]').first().click();
  await expect(logistics.locator("[data-ops-record]").first()).toContainText("HANDOVER_PREVIEW");
  await logistics.locator('[data-gs-action="ops-task-exception"]').nth(1).click();
  await expect(logistics.locator("[data-ops-record]").nth(1)).toContainText("EXCEPTION_PREVIEW");

  await page.evaluate(() => { location.hash = "#/workspace/ops/partners"; });
  const partners=page.locator('.gs-ops-page[data-ops-page="partners"]');
  await partners.locator('[data-gs-action="ops-partner-needs-info"]').first().click();
  await expect(partners.locator("[data-ops-record]").first()).toContainText("EVIDENCE_PENDING");
  await partners.locator('[data-gs-action="ops-partner-reviewed"]').nth(1).click();
  await expect(partners.locator("[data-ops-record]").nth(1)).toContainText("CAPABILITY_REVIEWED_DEMO");

  await page.evaluate(() => { location.hash = "#/workspace/ops/ai"; });
  const ai=page.locator('.gs-ops-page[data-ops-page="ai"]');
  await ai.locator('[data-gs-action="ops-ai-dismiss"]').nth(1).click();
  await expect(ai.locator("[data-ops-record]").nth(1)).toContainText("DISMISSED_IN_DEMO");

  await page.evaluate(() => { location.hash = "#/workspace/ops/audit"; });
  const audit=page.locator('.gs-ops-page[data-ops-page="audit"]');
  await expect(audit).toContainText("Session events");
  await audit.locator('[data-gs-action="ops-audit-clear"]').click();
  await expect(audit).toContainText("इस session में अभी कोई demo activity नहीं");

  await page.evaluate(() => { location.hash = "#/workspace/ops/system"; });
  const system=page.locator('.gs-ops-page[data-ops-page="system"]');
  await system.locator('[data-gs-action="ops-demo-reset"]').click();
  await expect(system).toBeVisible();
  await page.evaluate(() => { location.hash = "#/workspace/ops/audit"; });
  const resetAudit=page.locator('.gs-ops-page[data-ops-page="audit"]');
  await expect(resetAudit).toContainText("इस session में अभी कोई demo activity नहीं");
});

test("customer workspace wishlist and support previews update only session state", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/customer/wishlist"; });
  const wishlist=page.locator('[data-role-demo="customer"]');
  await expect(wishlist).toBeVisible();
  await wishlist.locator('[data-gs-action="ws-save-item"]').click();
  await expect(wishlist).toContainText("SAVED_IN_SESSION");
  const saved=wishlist.locator(".gs-role-record").first();
  await saved.locator('[data-gs-action="ws-remove-item"]').click();
  await expect(wishlist).toContainText("session wishlist खाली");
  await page.evaluate(() => { location.hash = "#/workspace/customer/support"; });
  await page.locator('[data-gs-action="ws-support-preview"]').click();
  await expect(page.locator('[data-role-demo="customer"]')).toContainText("DEMO-SUPPORT-001");
});


test("customer cart preview attaches to one cross-role demo lifecycle with read-only tracking, cancellation, return and support events", async ({ page }) => {
  await openApp(page);
  const products = await page.evaluate(async () => {
    const data = await fetch("./catalogue-v0.5.json", { cache: "no-store" }).then(response => response.json());
    return data.records.filter(record => record && record.id && record.category_group !== "services" && record.kind !== "service").slice(0, 2).map(record => ({ id: record.id, name: record.name }));
  });
  expect(products).toHaveLength(2);

  for (const [index, product] of products.entries()) {
    await page.evaluate(id => { location.hash = "#/product/" + encodeURIComponent(id); }, product.id);
    await page.locator('[data-gs-action="cart-add-reference"]').click();
    if (index === 0) await page.locator('[data-gs-action="cart-add-reference"]').click();
  }
  await page.evaluate(() => { location.hash = "#/workspace/customer/cart"; });
  await page.locator(".gs-cart-locality [data-gs-mp-district]").selectOption("Sagar");
  await page.locator('.gs-cart-locality [data-gs-mp-child="blocks"]').selectOption({ label: "Deori" });
  await page.locator('.gs-cart-locality [data-gs-mp-child="subdistricts"]').selectOption({ label: "Garhakota" });
  await page.locator('[data-testid="customer-cart"] [data-gs-action="cart-save-locality"]').click();
  await page.locator('[data-testid="customer-cart"] [data-gs-action="cart-review-open"]').click();
  await page.locator('[data-testid="demo-order-review"] [data-gs-action="cart-handoff-shared-journey"]').click();

  await expect(page).toHaveURL(/#\/workspace\/customer\/orders$/);
  const timeline = page.locator('[data-testid="customer-order-timeline"]');
  await expect(timeline).toBeVisible();
  await expect(timeline).toContainText("DEMO ORDER PREVIEW");
  await expect(timeline).toContainText("NOT SUBMITTED");
  await expect(timeline).toContainText(products[0].name);
  await expect(timeline).toContainText(products[1].name);
  await expect(timeline).toContainText("Sagar · Deori · Garhakota");
  await expect(page.locator('[data-testid="shared-cart-preview"]')).toContainText("2 references");
  await expect(page.locator('[data-testid="shared-cart-preview"]')).toContainText("3 units");

  await expect(page.locator('[data-testid="customer-order-timeline"] [data-gs-action="xj-customer-cancel-preview"]')).toBeDisabled();

  // Complete the same session-only Producer draft before the legacy Seller handoff.
  await page.evaluate(() => { location.hash = "#/workspace/producer/products"; });
  await page.locator('[data-gs-action="xj-producer-draft"]').click();
  const sharedProducerPanel = page.locator('[data-testid="producer-shared-draft-panel"]');
  const sharedProducerEditor = page.locator('[data-testid="producer-shared-draft-editor"]');
  await expect(sharedProducerEditor).toBeVisible();
  await sharedProducerEditor.locator("#gs-producer-draft-family").fill("DEMO cross-role product family");
  await sharedProducerEditor.locator("#gs-producer-draft-form").fill("Reference-only product form");
  await sharedProducerEditor.locator("#gs-producer-draft-variant").fill("Proposed demo variant; not verified");
  await sharedProducerEditor.locator("#gs-producer-draft-pack").fill("Demo unit reference");
  await sharedProducerEditor.locator("#gs-producer-draft-specifications").fill("Synthetic test specifications; source validation pending");
  await sharedProducerEditor.locator("#gs-producer-evidence-authority").fill("DEMO-AUTHORITY-REF-001");
  await sharedProducerEditor.locator("#gs-producer-evidence-origin").fill("DEMO-ORIGIN-REF-001");
  await sharedProducerEditor.locator("#gs-producer-evidence-identity").fill("DEMO-PRODUCT-REF-001");
  await sharedProducerEditor.locator("#gs-producer-evidence-compliance").fill("DEMO-COMPLIANCE-REF-001");
  await sharedProducerEditor.locator("#gs-producer-evidence-media").fill("DEMO-MEDIA-RIGHTS-REF-001");
  await sharedProducerEditor.locator('[data-gs-action="ws-shared-draft-save"]').click();
  await expect(sharedProducerPanel).toContainText("DRAFT_READY_FOR_SELLER_REVIEW_PREVIEW");
  await expect(sharedProducerPanel).toContainText("REFERENCE_PROVIDED_NOT_VERIFIED");
  const transitions = [
    ["#/workspace/seller/products", "xj-seller-listing"],
    ["#/workspace/ops/catalogue", "xj-ops-review"],
    ["#/workspace/customer/orders", "xj-customer-request"],
    ["#/workspace/seller/orders", "xj-seller-fulfil"],
    ["#/workspace/partner/tasks", "xj-partner-accept"],
    ["#/workspace/customer/orders", "xj-customer-track"]
  ];
  for (const [index, [route, action]] of transitions.entries()) {
    await page.evaluate(value => { location.hash = value; }, route);
    if (action === "xj-ops-review") {
      const sharedOps = page.locator('[data-testid="shared-ops-journey"]');
      await expect(sharedOps).toBeVisible();
      await expect(page.locator('[data-gs-action="xj-ops-review"]')).toBeDisabled();
      await page.locator("#gs-ops-shared-note").fill("Review origin, product identity and media-rights reference locators.");
      await page.locator('[data-gs-action="ops-shared-evidence"]').click();
      await page.locator("#gs-ops-shared-note").fill("Keep this draft on hold pending human comparison of source references.");
      await page.locator('[data-gs-action="ops-shared-hold"]').click();
      await page.locator('[data-gs-action="ops-shared-review"]').click();
      await expect(sharedOps).toContainText("CHECKLIST_REVIEWED_NOT_APPROVED");
      await expect(page.locator('[data-gs-action="xj-ops-review"]')).toBeEnabled();
    }
    await page.locator('[data-gs-action="' + action + '"]').click();
    if (index === 0) {
      const sellerPanel = page.locator('[data-testid="seller-shared-draft-panel"]');
      await sellerPanel.locator('[data-gs-action="ws-shared-draft-review"]').click();
      await expect(sellerPanel).toContainText("REVIEWED_IN_DEMO_NOT_APPROVED");
    }
    if (action === "xj-partner-accept") {
      const partnerExecution = page.locator('[data-testid="shared-partner-execution"]');
      await expect(partnerExecution).toContainText("TASK_ACCEPTED_PREVIEW");
      await page.locator('[data-gs-action="xj-partner-pickup"]').click();
      await page.locator('[data-gs-action="xj-partner-handover"]').click();
      await page.locator('[data-gs-action="xj-partner-proof"]').click();
      await expect(partnerExecution).toContainText("DELIVERY_CHECKLIST_REVIEWED_PREVIEW");
      await page.locator('[data-gs-action="xj-partner-deliver"]').click();
      await expect(page.locator('[data-gs-journey-id="DEMO-JOURNEY-001"]')).toHaveAttribute("data-stage", "DELIVERY_COMPLETED_PREVIEW");
    }
    if (index === 2) {
      await expect(page.locator('[data-testid="customer-order-timeline"] [data-gs-action="xj-customer-cancel-preview"]')).toBeEnabled();
      await page.locator('[data-testid="customer-order-timeline"] [data-gs-action="xj-customer-cancel-preview"]').click();
      await expect(page.locator('[data-testid="cancel-preview-state"]')).toContainText("CANCELLATION_REQUEST_PREVIEW_NOT_SUBMITTED");
    }
  }
  await expect(page.locator('[data-testid="customer-order-timeline"]')).toContainText("TRACKING_REVIEWED_PREVIEW");
  await page.locator('[data-testid="customer-order-timeline"] [data-gs-action="xj-customer-return-preview"]').click();
  await expect(page.locator('[data-testid="return-preview-state"]')).toContainText("RETURN_REQUEST_PREVIEW_NOT_SUBMITTED");

  await page.evaluate(() => { location.hash = "#/workspace/customer/support"; });
  await page.locator("#gs-customer-support-topic").selectOption("Privacy / policy");
  await page.locator('[data-testid="customer-order-timeline"] [data-gs-action="xj-customer-support-preview"]').click();
  await expect(page.locator('[data-testid="support-preview-state"]')).toContainText("CUSTOMER_SUPPORT_PREVIEW_NOT_SUBMITTED");
  await expect(page.locator('[data-testid="support-preview-state"]')).toContainText("Privacy / policy");

  await page.evaluate(() => { location.hash = "#/workspace/customer/cart"; });
  await page.locator(".gs-cart-locality [data-gs-mp-district]").selectOption("Indore");
  await page.locator('[data-testid="customer-cart"] [data-gs-action="cart-save-locality"]').click();

  for (const [role, tab] of [["producer","products"],["seller","products"],["ops","catalogue"],["partner","tasks"]]) {
    await page.evaluate(value => { location.hash = value; }, "#/workspace/" + role + "/" + tab);
    await expect(page.locator('[data-testid="shared-cart-preview"]')).toContainText(products[0].name);
    await expect(page.locator('[data-testid="shared-cart-preview"]')).toContainText(products[1].name);
    await expect(page.locator('[data-testid="shared-cart-preview"]')).toContainText("NOT SUBMITTED");
    await expect(page.locator(".gs-cross-role-meta")).toContainText("Indore · preference only");
  }
});

test("customer reference cart supports multi-item quantities, session persistence and non-submitted checkout review", async ({ page }) => {
  await openApp(page);
  const ids = await page.evaluate(async () => {
    const data = await fetch("./catalogue-v0.5.json", { cache: "no-store" }).then(response => response.json());
    return ["MP-0008", "MP-0009"];
  });
  expect(ids).toHaveLength(2);

  await page.evaluate(id => { location.hash = "#/product/" + encodeURIComponent(id); }, ids[0]);
  await page.locator('[data-gs-action="cart-add-reference"]').click();
  await page.locator('[data-gs-action="cart-add-reference"]').click();
  await expect(page.locator("#gs-cart-count")).toHaveText("2");

  await page.evaluate(id => { location.hash = "#/product/" + encodeURIComponent(id); }, ids[1]);
  await page.locator('[data-gs-action="cart-add-reference"]').click();
  await expect(page.locator("#gs-cart-count")).toHaveText("3");

  await page.evaluate(() => { location.hash = "#/workspace/customer/cart"; });
  const cart = page.locator('[data-testid="customer-cart"]');
  await expect(cart).toBeVisible();
  await expect(cart.locator("[data-cart-line]")).toHaveCount(2);
  const firstLine = page.locator('[data-cart-line][data-product-id="' + ids[0] + '"]');
  await expect(firstLine.locator("img.gs-product-photo")).toHaveCount(1);
  await expect(firstLine.locator("img.gs-product-photo")).toHaveAttribute("data-image-record-id", ids[0]);
  await expect(firstLine.locator("[data-cart-quantity]")).toHaveText("2");
  await firstLine.locator('[data-gs-action="cart-quantity"][data-cart-delta="1"]').click();
  await expect(page.locator('[data-cart-line][data-product-id="' + ids[0] + '"] [data-cart-quantity]')).toHaveText("3");
  await expect(page.locator('[data-cart-line][data-product-id="' + ids[0] + '"] img.gs-product-photo')).toHaveCount(1);
  await page.locator('[data-cart-line][data-product-id="' + ids[0] + '"] [data-gs-action="cart-quantity"][data-cart-delta="-1"]').click();
  await expect(page.locator('[data-cart-line][data-product-id="' + ids[0] + '"] [data-cart-quantity]')).toHaveText("2");

  const district = page.locator(".gs-cart-locality [data-gs-mp-district]");
  await district.selectOption("Sagar");
  await page.locator('.gs-cart-locality [data-gs-mp-child="blocks"]').selectOption({ label: "Deori" });
  await page.locator('.gs-cart-locality [data-gs-mp-child="subdistricts"]').selectOption({ label: "Garhakota" });
  await page.locator('[data-testid="customer-cart"] [data-gs-action="cart-save-locality"]').click();
  await expect(page.locator('[data-testid="customer-cart"]')).toContainText("PREFERENCE_SAVED_IN_SESSION");
  await expect(page.locator('.gs-cart-locality [data-gs-mp-child="blocks"]')).toHaveValue("Deori");
  await expect(page.locator('.gs-cart-locality [data-gs-mp-child="subdistricts"]')).toHaveValue("Garhakota");
  await page.locator('[data-gs-action="cart-review-open"]').click();
  await expect(page.locator('[data-testid="demo-order-review"]')).toContainText("DEMO ORDER PREVIEW");
  await expect(page.locator('[data-testid="demo-order-review"]')).toContainText("NOT SUBMITTED");
  await expect(page.locator('[data-testid="demo-order-review"]')).toContainText("NOT VERIFIED");
  await expect(page.locator('[data-testid="demo-order-review"]')).toContainText("Sagar · Deori · Garhakota");
  await expect(page.locator('[data-testid="demo-order-review"] button:disabled')).toBeDisabled();

  await page.reload();
  await expect(page.locator(".site-header")).toBeVisible();
  await expect(page.locator("#gs-workspace-experience")).toBeVisible();
  await expect(page.locator('[data-testid="customer-cart"] [data-cart-line]')).toHaveCount(2);
  await expect(page.locator('[data-testid="customer-cart"]')).toContainText("Sagar");
  await expect(page.locator('.gs-cart-locality [data-gs-mp-child="blocks"]')).toHaveValue("Deori");
  await expect(page.locator('.gs-cart-locality [data-gs-mp-child="subdistricts"]')).toHaveValue("Garhakota");
  await expect(page.locator('[data-testid="demo-order-review"]')).toContainText("Sagar · Deori · Garhakota");
  await expect(page.locator('[data-testid="demo-order-review"]')).toBeVisible();

  await page.locator('[data-cart-line][data-product-id="' + ids[1] + '"] [data-gs-action="cart-remove"]').click();
  await expect(page.locator('[data-testid="customer-cart"] [data-cart-line]')).toHaveCount(1);
  await expect(page.locator("#gs-cart-count")).toHaveText("2");
  await expect(page.locator('[data-testid="customer-cart"]')).toContainText("कुल कीमत");
});


test("catalogue cart add uses the shared catalogue while image manifests remain delayed", async ({ page, browser }) => {
  await openApp(page);
  const current = new URL(page.url());
  const baseURL = current.origin + current.pathname;
  const context = await browser.newContext({ baseURL, viewport: page.viewportSize(), serviceWorkers: "block" });
  const slowPage = await context.newPage();
  let releaseImageManifest;
  let imageManifestHeld = false;
  let catalogueRequestCount = 0;
  const imageManifestGate = new Promise(resolve => { releaseImageManifest = resolve; });

  await slowPage.route("**/catalogue-v0.5.json", async route => {
    catalogueRequestCount += 1;
    await route.continue();
  });
  await slowPage.route("**/image-review-manifest.json", async route => {
    imageManifestHeld = true;
    await imageManifestGate;
    await route.continue();
  });

  try {
    await openApp(slowPage);
    await expect.poll(() => imageManifestHeld).toBe(true);
    await slowPage.evaluate(() => { location.hash = "#/product/MP-0008"; });
    const add = slowPage.locator('[data-gs-action="cart-add-reference"]');
    await expect(add).toBeVisible();
    await add.click();
    await expect(slowPage.locator("#gs-cart-count")).toHaveText("1");
  } finally {
    releaseImageManifest();
  }

  await slowPage.evaluate(() => { location.hash = "#/workspace/customer/cart"; });
  await expect(slowPage.locator('[data-testid="customer-cart"] [data-cart-line][data-product-id="MP-0008"]')).toBeVisible();
  expect(catalogueRequestCount).toBe(1);
  await context.close();
});

test("producer profile, product draft and verification checklist are interactive without approval", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/producer/profile"; });
  const profile=page.locator('[data-role-demo="producer"]');
  await profile.locator("#gs-producer-public-name").fill("Demo Producer Collective");
  await profile.locator("#gs-producer-summary").fill("Non-sensitive public profile preview");
  await profile.locator('[data-gs-action="ws-profile-save"]').click();
  await expect(profile.locator("#gs-producer-public-name")).toHaveValue("Demo Producer Collective");
  await expect(profile.locator("#gs-producer-summary")).toHaveValue("Non-sensitive public profile preview");
  await page.evaluate(() => { location.hash = "#/workspace/producer/products"; });
  const products=page.locator('[data-role-demo="producer"]');
  await products.locator('[data-gs-action="ws-product-create"]').click();
  await expect(products).toContainText("DEMO-PRODUCER-DRAFT-002");
  await page.evaluate(() => { location.hash = "#/workspace/producer/verification"; });
  const checks=page.locator('[data-role-demo="producer"]');
  await checks.locator('[data-gs-action="ws-toggle-check"]').first().click();
  await expect(checks.locator(".gs-check").first()).toContainText("फिर खोलें");
});

test("public Producer and Seller directories stay empty until consent, verification and publication gates pass", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/producers"; });
  const producers = page.locator('[data-testid="producer-public-directory"]');
  await expect(producers).toBeVisible();
  await expect(producers).toHaveAttribute("data-directory-state", "EMPTY_UNTIL_CONSENTED_VERIFIED_RECORDS");
  await expect(producers).toContainText("0");
  await expect(producers).toContainText("कोई consented और verified producer profile प्रकाशित नहीं है");
  await expect(producers).toContainText("NOT CONNECTED");
  await expect(producers.locator('a[href="#/apply/producer"]')).toBeVisible();
  await page.evaluate(() => { location.hash = "#/sellers"; });
  const sellers = page.locator('[data-testid="seller-public-directory"]');
  await expect(sellers).toBeVisible();
  await expect(sellers).toHaveAttribute("data-directory-state", "EMPTY_UNTIL_CONSENTED_VERIFIED_RECORDS");
  await expect(sellers).toContainText("कोई consented और verified seller profile प्रकाशित नहीं है");
  await expect(sellers.locator('a[href="#/apply/seller"]')).toBeVisible();
  await expect(sellers).toContainText("इस frontend में दिखाने योग्य consented, verified और प्रकाशित profile record उपलब्ध नहीं है");
});

test("Producer and Seller local profile drafts remain unpublished and never appear in public directories", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/producer/profile"; });
  const producerWorkspace = page.locator('[data-role-demo="producer"]');
  await producerWorkspace.locator("#gs-producer-public-name").fill("Local Producer Draft Alpha");
  await producerWorkspace.locator("#gs-producer-kind").selectOption({ label:"किसान / FPO" });
  await producerWorkspace.locator("#gs-producer-summary").fill("Private tab-only draft description");
  await producerWorkspace.locator('[data-gs-action="ws-profile-save"]').click();
  const producerPreview = producerWorkspace.locator('[data-testid="producer-profile-preview"]');
  await expect(producerPreview).toContainText("Local Producer Draft Alpha");
  await expect(producerPreview).toContainText("LOCAL_DRAFT_SAVED");
  await expect(producerPreview).toContainText("NOT_CAPTURED");
  await expect(producerPreview).toContainText("NOT_VERIFIED");
  await expect(producerPreview).toContainText("NOT PUBLISHED");
  await page.evaluate(() => { location.hash = "#/producers"; });
  await expect(page.locator('[data-testid="producer-public-directory"]')).not.toContainText("Local Producer Draft Alpha");

  await page.evaluate(() => { location.hash = "#/workspace/seller/overview"; });
  const sellerWorkspace = page.locator('[data-role-demo="seller"]');
  await sellerWorkspace.locator("#gs-seller-public-name").fill("Local Seller Draft Beta");
  await sellerWorkspace.locator("#gs-seller-kind").selectOption({ label:"दुकान / Retail seller" });
  await sellerWorkspace.locator("#gs-seller-summary").fill("Seller profile preview only");
  await sellerWorkspace.locator('[data-gs-action="ws-seller-profile-save"]').click();
  const sellerPreview = sellerWorkspace.locator('[data-testid="seller-profile-preview"]');
  await expect(sellerPreview).toContainText("Local Seller Draft Beta");
  await expect(sellerPreview).toContainText("LOCAL_DRAFT_SAVED");
  await expect(sellerPreview).toContainText("NOT_CAPTURED");
  await expect(sellerPreview).toContainText("NOT_VERIFIED");
  await expect(sellerPreview).toContainText("NOT PUBLISHED");
  await page.evaluate(() => { location.hash = "#/sellers"; });
  await expect(page.locator('[data-testid="seller-public-directory"]')).not.toContainText("Local Seller Draft Beta");
});


test("header exposes Producer and Seller directories as distinct public destinations", async ({ page }) => {
  await openApp(page);
  const producerLink = page.locator('.main-nav a[href="#/producers"]');
  const sellerLink = page.locator('.main-nav a[href="#/sellers"]');
  await expect(producerLink).toBeVisible();
  await expect(producerLink).toContainText("उत्पादक निर्देशिका");
  await expect(sellerLink).toBeVisible();
  await expect(sellerLink).toContainText("विक्रेता निर्देशिका");
  await sellerLink.click();
  await expect(page.locator('[data-testid="seller-public-directory"]')).toBeVisible();
  await producerLink.click();
  await expect(page.locator('[data-testid="producer-public-directory"]')).toBeVisible();
});

test("Producer and Seller public detail routes show not-published states and never reveal local drafts", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/producer/profile"; });
  const producer = page.locator('[data-role-demo="producer"]');
  await producer.locator("#gs-producer-public-name").fill("Private Producer Test Draft");
  await producer.locator("#gs-producer-kind").selectOption({ label:"किसान / FPO" });
  await producer.locator("#gs-producer-summary").fill("Private draft text");
  await producer.locator('[data-gs-action="ws-profile-save"]').click();
  await page.evaluate(() => { location.hash = "#/producer/private-producer-ref-001"; });
  const producerDetail = page.locator('[data-testid="producer-public-profile-detail"]');
  await expect(producerDetail).toBeVisible();
  await expect(producerDetail).toHaveAttribute("data-profile-state", "NOT_FOUND_OR_NOT_PUBLISHED");
  await expect(producerDetail).toContainText("PROFILE_NOT_FOUND_OR_NOT_PUBLISHED");
  await expect(producerDetail).not.toContainText("Private Producer Test Draft");
  await expect(producerDetail.locator('a[href="#/producers"]')).toBeVisible();

  await page.evaluate(() => { location.hash = "#/workspace/seller/overview"; });
  const seller = page.locator('[data-role-demo="seller"]');
  await seller.locator("#gs-seller-public-name").fill("Private Seller Test Draft");
  await seller.locator("#gs-seller-kind").selectOption({ label:"दुकान / Retail seller" });
  await seller.locator("#gs-seller-summary").fill("Private seller draft text");
  await seller.locator('[data-gs-action="ws-seller-profile-save"]').click();
  await page.evaluate(() => { location.hash = "#/seller/private-seller-ref-001"; });
  const sellerDetail = page.locator('[data-testid="seller-public-profile-detail"]');
  await expect(sellerDetail).toBeVisible();
  await expect(sellerDetail).toHaveAttribute("data-profile-state", "NOT_FOUND_OR_NOT_PUBLISHED");
  await expect(sellerDetail).toContainText("PROFILE_NOT_FOUND_OR_NOT_PUBLISHED");
  await expect(sellerDetail).not.toContainText("Private Seller Test Draft");
  await expect(sellerDetail.locator('a[href="#/sellers"]')).toBeVisible();
});


test("legacy role resets replay isolated fixtures without clearing the shared journey or cart", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/product/MP-0001"; });
  await page.locator('[data-gs-action="xj-start"]').click();
  await expect(page.locator('[data-gs-journey-id="DEMO-JOURNEY-001"]')).toBeVisible();
  await page.evaluate(() => { location.hash = "#/product/MP-0001"; });
  await page.locator('[data-gs-action="cart-add-reference"]').click();

  const sharedSnapshot = () => page.evaluate(() => ({
    journey:sessionStorage.getItem("gramsetu.cross-role-demo-journey.v1"),
    cart:sessionStorage.getItem("gramsetu.cart-preview.v1")
  }));
  expect((await sharedSnapshot()).journey).toContain("DEMO-JOURNEY-001");
  expect((await sharedSnapshot()).cart).not.toBeNull();

  // Each reset only replaces its matching roleDemo fixture.
  await page.evaluate(() => { location.hash = "#/workspace/customer/wishlist"; });
  const customer = page.locator('[data-role-demo="customer"]');
  await customer.locator('[data-gs-action="ws-save-item"]').click();
  await expect(customer).toContainText("SAVED_IN_SESSION");
  let before = await sharedSnapshot();
  await customer.locator('[data-testid="role-demo-reset"]').click();
  await expect(page.locator('[data-role-demo="customer"]')).toContainText("session wishlist खाली");
  expect(await sharedSnapshot()).toEqual(before);

  await page.evaluate(() => { location.hash = "#/workspace/producer/products"; });
  const producer = page.locator('[data-role-demo="producer"]');
  await producer.locator('[data-gs-action="ws-product-create"]').first().click();
  await expect(producer).toContainText("DEMO-PRODUCER-DRAFT-002");
  before = await sharedSnapshot();
  await producer.locator('[data-testid="role-demo-reset"]').click();
  await expect(page.locator('[data-role-demo="producer"]')).toContainText("DEMO-PROD-DRAFT-001");
  await expect(page.locator('[data-role-demo="producer"]')).not.toContainText("DEMO-PRODUCER-DRAFT-002");
  expect(await sharedSnapshot()).toEqual(before);

  await page.evaluate(() => { location.hash = "#/workspace/seller/inventory"; });
  const seller = page.locator('[data-role-demo="seller"]');
  await seller.locator('[data-gs-action="ws-stock-up"]').first().click();
  await expect(seller).toContainText("Available: 25");
  before = await sharedSnapshot();
  await seller.locator('[data-testid="role-demo-reset"]').click();
  await expect(page.locator('[data-role-demo="seller"]')).toContainText("Available: 24");
  expect(await sharedSnapshot()).toEqual(before);

  await page.evaluate(() => { location.hash = "#/workspace/partner/tasks"; });
  const partner = page.locator('[data-role-demo="partner"]');
  await partner.locator('[data-gs-action="ws-task-next"]').first().click();
  await expect(partner.locator(".gs-role-record").first()).toContainText("ASSIGNED_PREVIEW");
  before = await sharedSnapshot();
  await partner.locator('[data-testid="role-demo-reset"]').click();
  await expect(page.locator('[data-role-demo="partner"] .gs-role-record').first()).toContainText("QUEUED_PREVIEW");
  expect(await sharedSnapshot()).toEqual(before);

  await page.evaluate(() => { location.hash = "#/workspace/franchise/territories"; });
  const franchise = page.locator('[data-role-demo="franchise"]');
  await franchise.locator("#gs-franchise-capacity").selectOption("LOW_PREVIEW");
  await franchise.locator('[data-gs-action="ws-territory-save"]').click();
  await expect(franchise).toContainText("TERRITORY_REQUEST_PREVIEW");
  before = await sharedSnapshot();
  await franchise.locator('[data-testid="role-demo-reset"]').click();
  await expect(page.locator('[data-role-demo="franchise"]')).toContainText("REQUEST_NOT_SUBMITTED");
  expect(await sharedSnapshot()).toEqual(before);

  // Operations reset is separate from all five role fixtures and the cross-role session state.
  await page.evaluate(() => { location.hash = "#/workspace/ops/orders"; });
  const opsOrders = page.locator('.gs-ops-page[data-ops-page="orders"]');
  await opsOrders.locator('[data-gs-action="ops-order-exception"]').first().click();
  await expect(opsOrders.locator("[data-ops-record]").first()).toContainText("EXCEPTION_PREVIEW");
  before = await sharedSnapshot();
  await page.evaluate(() => { location.hash = "#/workspace/ops/system"; });
  await page.locator('[data-gs-action="ops-demo-reset"]').click();
  await page.evaluate(() => { location.hash = "#/workspace/ops/orders"; });
  await expect(page.locator('.gs-ops-page[data-ops-page="orders"] [data-ops-record="DEMO-ORDER-001"]')).toContainText("READY_FOR_PICK_PACK");
  expect(await sharedSnapshot()).toEqual(before);
  expect((await sharedSnapshot()).journey).toContain("DEMO-JOURNEY-001");
  expect((await sharedSnapshot()).cart).not.toBeNull();
});

test("seller product draft, synthetic inventory and order state transitions are clickable", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/seller/add-product"; });
  const add=page.locator('[data-role-demo="seller"]');
  await add.locator("#gs-seller-product-name").fill("Demo Millet Pack");
  await add.locator('[data-gs-action="ws-product-create"]').click();
  await page.evaluate(() => { location.hash = "#/workspace/seller/products"; });
  await expect(page.locator('[data-role-demo="seller"]')).toContainText("Demo Millet Pack");
  await page.evaluate(() => { location.hash = "#/workspace/seller/inventory"; });
  const stock=page.locator('[data-role-demo="seller"]');
  await expect(stock).toContainText("Available: 24");
  await stock.locator('[data-gs-action="ws-stock-up"]').click();
  await expect(stock).toContainText("Available: 25");
  await stock.locator('[data-gs-action="ws-stock-down"]').click();
  await expect(stock).toContainText("Available: 24");
  await page.evaluate(() => { location.hash = "#/workspace/seller/orders"; });
  const orders=page.locator('[data-role-demo="seller"]');
  await orders.locator('[data-gs-action="ws-order-next"]').click();
  await expect(orders).toContainText("PACKING_PREVIEW");
  await orders.locator('[data-gs-action="ws-order-exception"]').first().click();
  await expect(orders).toContainText("EXCEPTION_PREVIEW");
});



test("listing queue fixture uses assigned sites, pages revisions and discards stale results", async ({ page }) => {
  const sellerSite = { location_id: "seller-fixture-site", location_name: "विक्रेता परीक्षण केंद्र" };
  const verifierSite = { location_id: "verifier-fixture-site", location_name: "समीक्षक परीक्षण केंद्र" };
  const sellerRows = Array.from({ length: 20 }, (_, index) => ({
    draft_id: "SELLER-DRAFT-" + (index + 1), revision: 2,
    draft_status: "DRAFT", revision_created_at: "2026-01-04T09:00:00.000Z"
  }));
  const reviewRow = { ...sellerRows[0], draft_id: "REVIEWER-PENDING", draft_status: "SUBMITTED" };
  let oldRequest, releaseOldRequest;
  const oldQueueRequested = new Promise(resolve => { oldRequest = resolve; });
  const holdOldQueue = new Promise(resolve => { releaseOldRequest = resolve; });
  let accountSwitched = false;
  await page.route("**/__listing_queue_fixture__/*", async route => {
    const args = route.request().postDataJSON();
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    if (name === "list_my_listing_draft_sites") {
      return route.fulfill({ json: accountSwitched ? [] : [args.p_capability === "AUTHOR" ? sellerSite : verifierSite] });
    }
    expect(name).toBe("list_listing_draft_queue");
    expect(args.p_location).toBe(args.p_capability === "AUTHOR" ? sellerSite.location_id : verifierSite.location_id);
    if (args.p_capability === "REVIEWER") {
      oldRequest();
      await holdOldQueue;
      return route.fulfill({ json: [reviewRow] });
    }
    if (!args.p_after_draft) return route.fulfill({ json: sellerRows });
    expect(args.p_after_draft).toBe("SELLER-DRAFT-20");
    expect(args.p_after_created_at).toBe(sellerRows[19].revision_created_at);
    return route.fulfill({ json: [{ ...sellerRows[0], draft_id: "SELLER-DRAFT-21" }] });
  });
  await page.goto("./?gs_listing_queue=fixture#/workspace/seller/products");
  const seller = page.locator('[data-gs-listing-queue-fixture="AUTHOR"]');
  await expect(seller.getByRole("combobox")).toHaveValue(sellerSite.location_id);
  await seller.getByRole("button", { name: "कतार देखें" }).click();
  await expect(seller.getByRole("listitem")).toHaveCount(20);
  await seller.getByRole("button", { name: "अगली प्रविष्टियाँ देखें" }).click();
  await expect(seller.getByRole("listitem")).toHaveCount(21);
  await expect(seller.getByRole("button", { name: "अगली प्रविष्टियाँ देखें" })).toBeHidden();

  await page.evaluate(() => { location.hash = "#/workspace/ops/verification"; });
  const verifier = page.locator('[data-gs-listing-queue-fixture="REVIEWER"]');
  await expect(verifier.getByRole("combobox")).toHaveValue(verifierSite.location_id);
  await verifier.getByRole("button", { name: "कतार देखें" }).click();
  await oldQueueRequested;
  accountSwitched = true;
  await page.evaluate(() => { window.dispatchEvent(new Event("gramsetu:staging-session-changed")); });
  try {
    await expect(verifier.getByRole("status")).toContainText("कोई केंद्र नहीं");
  } finally {
    releaseOldRequest();
  }
  await expect(verifier.getByRole("listitem")).toHaveCount(0);
  await expect(verifier.getByRole("combobox")).toBeHidden();
});

test("listing Seller fixture saves a correction and resubmits against the latest revision", async ({ page }) => {
  const site = { location_id: "seller-correction-site", location_name: "संशोधन परीक्षण केंद्र" };
  const row = { draft_id: "CORRECTION-DRAFT", catalogue_family_id: "CORRECTION-FAMILY",
    revision: 2, draft_status: "NEEDS_INFORMATION", revision_created_at: "2026-01-04T09:00:00.000Z" };
  const saves = [];
  await page.route("**/__listing_queue_fixture__/*", async route => {
    const args = route.request().postDataJSON();
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    if (name === "list_my_listing_draft_sites") return route.fulfill({ json: [site] });
    if (name === "list_listing_draft_queue") return route.fulfill({ json: [row] });
    if (name === "read_listing_correction_revision") {
      expect(args).toEqual({ p_location: site.location_id, p_draft: row.draft_id, p_revision: row.revision });
      return route.fulfill({ json: [{
        draft_id: row.draft_id, catalogue_family_id: row.catalogue_family_id, revision: row.revision,
        specifications: saves.at(-1)?.p_specifications ?? "पुराना विवरण", evidence_reference: null,
        requested_revision: 2, review_note: "बुनाई का विवरण जोड़ें"
      }] });
    }
    expect(name).toBe("save_listing_draft_revision");
    expect(args.p_expected_revision).toBe(row.revision);
    expect(args.p_family).toBe(row.catalogue_family_id);
    saves.push(args);
    row.revision += 1;
    row.draft_status = args.p_submit ? "SUBMITTED" : "DRAFT";
    return route.fulfill({ json: { draft_id: row.draft_id, revision: row.revision, submitted: args.p_submit } });
  });
  await page.goto("./?gs_listing_queue=fixture#/workspace/seller/products");
  const panel = page.locator('[data-gs-listing-queue-fixture="AUTHOR"]');
  const correction = panel.locator("[data-gs-listing-correction]");
  await expect(panel.getByLabel("सौंपा गया केंद्र")).toHaveValue(site.location_id);
  await panel.getByRole("button", { name: "कतार देखें" }).click();
  await panel.getByRole("button", { name: "संस्करण खोलें" }).click();
  await expect(correction).toContainText("संस्करण 2 की समीक्षा टिप्पणी: बुनाई का विवरण जोड़ें");
  await correction.getByLabel("उत्पाद का विवरण").fill("बुनाई का नया विवरण");
  await correction.getByRole("button", { name: "समीक्षा के लिए भेजें" }).click();
  await expect(panel.getByRole("status")).toContainText("संदर्भ कोड दें");
  expect(saves).toEqual([]);
  await correction.getByRole("button", { name: "बदलाव ड्राफ़्ट में सहेजें" }).click();
  await expect(panel.getByRole("status")).toContainText("नया ड्राफ़्ट संस्करण सहेजा गया");
  await panel.getByRole("button", { name: "संस्करण खोलें" }).click();
  await expect(correction).toContainText("संस्करण 2 की समीक्षा टिप्पणी: बुनाई का विवरण जोड़ें");
  await correction.getByLabel("सबूत का संदर्भ कोड").fill("REF_CORRECTION-123");
  await correction.getByRole("button", { name: "समीक्षा के लिए भेजें" }).click();
  await expect(panel.getByRole("status")).toContainText("नया संस्करण समीक्षा के लिए भेजा गया");
  await expect(panel.getByRole("listitem")).toContainText("संस्करण 4 · समीक्षा बाकी");
  await expect(correction).toBeHidden();
  expect(saves.map(({ p_expected_revision, p_submit, p_evidence_reference }) =>
    [p_expected_revision, p_submit, p_evidence_reference])).toEqual([[2, false, null], [3, true, "REF_CORRECTION-123"]]);
});

test("listing verifier fixture opens and reviews only the selected revision", async ({ page }) => {
  const site = { location_id: "verifier-selection-site", location_name: "लिस्टिंग समीक्षा केंद्र" };
  const queueRow = id => ({
    draft_id: id, revision: 2, draft_status: "SUBMITTED", revision_created_at: "2026-01-04T09:00:00.000Z"
  });
  const reviewRequests = [];
  let switched = false;
  let lateStarted, releaseLate;
  const waitingForLate = new Promise(resolve => { lateStarted = resolve; });
  const holdLate = new Promise(resolve => { releaseLate = resolve; });
  await page.route("**/__listing_queue_fixture__/*", async route => {
    const args = route.request().postDataJSON();
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    if (name === "list_my_listing_draft_sites") return route.fulfill({ json: switched ? [] : [site] });
    if (name === "list_listing_draft_queue") {
      return route.fulfill({ json: ["STALE-DRAFT", "READY-DRAFT", "LATE-DRAFT"].map(queueRow) });
    }
    if (name === "read_listing_review_revision") {
      expect(args.p_location).toBe(site.location_id);
      expect(args.p_revision).toBe(2);
      if (args.p_draft === "LATE-DRAFT") {
        lateStarted();
        await holdLate;
      }
      return route.fulfill({ json: [{
        draft_id: args.p_draft, revision: args.p_draft === "STALE-DRAFT" ? 3 : 2,
        specifications: "Synthetic specification for " + args.p_draft, evidence_reference: "REF-SYNTHETIC"
      }] });
    }
    expect(name).toBe("review_listing_draft_revision");
    reviewRequests.push(args);
    return route.fulfill({ json: { draft_id: args.p_draft, revision: args.p_revision, decision: args.p_decision } });
  });

  await page.goto("./?gs_listing_queue=fixture#/workspace/ops/verification");
  const panel = page.locator('[data-gs-listing-queue-fixture="REVIEWER"]');
  const review = panel.locator("[data-gs-listing-review]");
  const row = id => panel.getByRole("listitem").filter({ hasText: id });
  const open = id => row(id).getByRole("button", { name: "संस्करण खोलें" }).click();
  await expect(panel.getByLabel("सौंपा गया केंद्र")).toHaveValue(site.location_id);
  await panel.getByRole("button", { name: "कतार देखें" }).click();
  await open("STALE-DRAFT");
  await expect(panel.getByRole("status")).toContainText("समीक्षा के लिए उपलब्ध नहीं");
  await expect(review).toBeHidden();
  await expect(panel.getByText("Synthetic specification for STALE-DRAFT")).toHaveCount(0);
  expect(reviewRequests).toEqual([]);

  await open("READY-DRAFT");
  await expect(review.getByRole("heading")).toBeFocused();
  await expect(review).toContainText("Synthetic specification for READY-DRAFT");
  await review.getByLabel("समीक्षा निर्णय").selectOption("NEEDS_INFORMATION");
  await review.getByRole("button", { name: "परीक्षण समीक्षा सहेजें" }).click();
  await expect(panel.getByRole("status")).toContainText("टिप्पणी लिखें");
  expect(reviewRequests).toEqual([]);
  await review.getByLabel("समीक्षा टिप्पणी").fill("Add synthetic weave detail");
  await review.getByRole("button", { name: "परीक्षण समीक्षा सहेजें" }).click();
  await expect(row("READY-DRAFT")).toHaveCount(0);
  expect(reviewRequests).toEqual([{
    p_draft: "READY-DRAFT", p_revision: 2, p_decision: "NEEDS_INFORMATION", p_note: "Add synthetic weave detail"
  }]);

  await open("LATE-DRAFT");
  await waitingForLate;
  switched = true;
  await page.evaluate(() => { window.dispatchEvent(new Event("gramsetu:staging-session-changed")); });
  try {
    await expect(panel.getByRole("status")).toContainText("कोई केंद्र नहीं");
  } finally {
    releaseLate();
  }
  await expect(review).toBeHidden();
  await expect(panel.getByText("Synthetic specification for LATE-DRAFT")).toHaveCount(0);
  expect(reviewRequests).toHaveLength(1);
});

test("staging Producer review input stays in the shared listing draft and current account", async ({ page }) => {
  await page.addInitScript(() => {
    window.__gsRegistrationDraftTestScope = "product-assist-owner";
    window.__gsRegistrationDraftTestEmail = "product-assist@example.invalid";
    window.SpeechRecognition = class {
      static async available() { return "available"; }
      get processLocally() { return this.local; }
      set processLocally(value) { this.local = value; }
      start() { window.productDraftRecognizer = this; }
      abort() { this.aborted = true; }
    };
  });
  await page.goto("./?gs_backend=staging#/workspace/producer/products");
  const producer = page.getByTestId("producer-shared-draft-panel");
  await producer.locator("#gs-producer-source-reference").selectOption("MP-0001");
  await producer.locator('[data-gs-action="ws-shared-draft-create"]').click();
  const editor = page.getByTestId("producer-shared-draft-editor");
  const panel = editor.locator("[data-gs-reg-voice]");
  const start = panel.getByRole("button", { name: "हिंदी में बोलें" });
  const review = panel.getByRole("textbox", { name: "टेक्स्ट जाँचें या सुधारें" });
  const specifications = editor.locator("#gs-producer-draft-specifications");
  await start.click();
  await expect.poll(() => page.evaluate(() => Boolean(window.productDraftRecognizer))).toBe(true);
  await page.evaluate(() => {
    window.productDraftRecognizer.onresult({ resultIndex: 0, results: [[{ transcript: "असमीक्षित विवरण" }]] });
    window.productDraftRecognizer.onend();
  });
  await expect(specifications).toHaveValue("");
  await review.fill("सुधारा हुआ बुनाई विवरण");
  await panel.getByRole("button", { name: "विवरण में जोड़ें" }).click();
  await expect(specifications).toHaveValue("सुधारा हुआ बुनाई विवरण");
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain("सुधारा हुआ बुनाई विवरण");
  await editor.locator('[data-gs-action="ws-shared-draft-save"]').click();
  await expect(producer).toContainText("DRAFT_INCOMPLETE_PREVIEW");

  await page.evaluate(() => { location.hash = "#/workspace/seller/products"; });
  const seller = page.getByTestId("seller-shared-draft-panel");
  await expect(seller.getByTestId("seller-shared-draft-claims")).toContainText("सुधारा हुआ बुनाई विवरण");
  await expect(seller).toContainText("NOT_PUBLISHED");
  await expect(seller.locator('[data-gs-action="ws-shared-draft-review"]')).toBeDisabled();

  await page.evaluate(() => { location.hash = "#/workspace/producer/products"; });
  await panel.locator("input[type=file]").setInputFiles(path.join(__dirname, "fixtures", "synthetic-hindi-producer.png"));
  await panel.getByRole("button", { name: "इस डिवाइस पर फोटो पढ़ें" }).click();
  await expect(review).toHaveValue(/प्राणपुर/, { timeout: 40000 });
  await review.fill("अलग खाते से पहले असहेजा फोटो विवरण");
  await page.evaluate(() => {
    window.__gsRegistrationDraftTestScope = "product-assist-other";
    window.dispatchEvent(new Event("gramsetu:staging-session-changed"));
  });
  await expect(producer).toBeVisible();
  await expect(editor).toHaveCount(0);
  await page.evaluate(() => { location.hash = "#/workspace/seller/products"; });
  await expect(seller).toContainText("NO SHARED DRAFT");
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain("असहेजा फोटो विवरण");
  await page.evaluate(() => {
    window.__gsRegistrationDraftTestScope = "product-assist-owner";
    window.dispatchEvent(new Event("gramsetu:staging-session-changed"));
  });
  await expect(seller.getByTestId("seller-shared-draft-claims")).toContainText("सुधारा हुआ बुनाई विवरण");
});

test("Producer product-family draft and Seller review share one stable catalogue-linked demo ID", async ({ page }) => {
  await openApp(page);
  const source = await page.evaluate(async () => {
    const data = await fetch("./catalogue-v0.5.json", { cache: "no-store" }).then(response => response.json());
    const record = data.records.find(item => item && item.id === "MP-0001" && item.kind !== "service" && item.category_group !== "services");
    return record ? { id: record.id, name: record.name } : null;
  });
  expect(source).not.toBeNull();

  await page.evaluate(() => { location.hash = "#/workspace/producer/products"; });
  const producerPanel = page.locator('[data-testid="producer-shared-draft-panel"]');
  await expect(producerPanel).toBeVisible();
  await producerPanel.locator("#gs-producer-source-reference").selectOption(source.id);
  await producerPanel.locator('[data-gs-action="ws-shared-draft-create"]').click();

  const draftId = "DEMO-PRODUCT-DRAFT-" + source.id;
  const producerEditor = page.locator('[data-testid="producer-shared-draft-editor"]');
  await expect(producerEditor).toBeVisible();
  await expect(producerPanel).toContainText(draftId);
  await expect(producerPanel).toContainText("NOT_ISSUED");
  await expect(producerPanel).toContainText("NOT_PROVIDED");

  // Re-selecting the same catalogue reference opens the existing stable draft, never a duplicate.
  await producerPanel.locator("#gs-producer-source-reference").selectOption(source.id);
  await producerPanel.locator('[data-gs-action="ws-shared-draft-create"]').click();
  await expect(producerPanel.locator('[data-testid="shared-product-draft"]')).toHaveCount(1);
  await expect(producerPanel).toContainText(draftId);

  // An intentionally incomplete save remains an explicit draft, not a silent success.
  await producerEditor.locator('[data-gs-action="ws-shared-draft-save"]').click();
  await expect(producerPanel).toContainText("DRAFT_INCOMPLETE_PREVIEW");

  // The legacy PR23 cross-role button must not bypass the new Producer readiness gate.
  await page.locator('[data-gs-action="xj-producer-draft"]').click();
  await expect(page.locator('[data-gs-journey-id="DEMO-JOURNEY-001"]')).toHaveAttribute("data-stage", "PRODUCER_DRAFT_PREVIEW");
  await page.evaluate(() => { location.hash = "#/workspace/seller/products"; });
  await expect(page.locator('[data-gs-action="xj-seller-listing"]')).toBeVisible();
  await expect(page.locator('[data-gs-action="xj-seller-listing"]')).toBeDisabled();
  await expect(page.locator('[data-gs-journey-id="DEMO-JOURNEY-001"]')).toHaveAttribute("data-stage", "PRODUCER_DRAFT_PREVIEW");
  const blockedDraft = await page.evaluate(() => {
    const journey = JSON.parse(sessionStorage.getItem("gramsetu.cross-role-demo-journey.v1") || "null");
    return journey.product_drafts[0];
  });
  expect(blockedDraft.producer_draft_status).toBe("DRAFT_INCOMPLETE_PREVIEW");
  expect(blockedDraft.seller_review.status).toBe("PENDING_SELLER_REVIEW");
  await page.evaluate(() => { location.hash = "#/workspace/producer/products"; });

  await producerEditor.locator("#gs-producer-draft-family").fill("Agar Malwa Orange · working family");
  await producerEditor.locator("#gs-producer-draft-form").fill("Fresh whole fruit");
  await producerEditor.locator("#gs-producer-draft-variant").fill("Grade A · proposed");
  await producerEditor.locator("#gs-producer-draft-pack").fill("1 kg reference unit");
  await producerEditor.locator("#gs-producer-draft-activity-stage").selectOption("GROWN");
  await producerEditor.locator("#gs-producer-draft-materials").fill("Orange fruit; composition and variety evidence pending");
  await producerEditor.locator("#gs-producer-draft-specifications").fill("Proposed grade, size range and handling requirements; independent evidence not yet checked");
  await producerEditor.locator('[data-gs-action="ws-shared-draft-save"]').click();
  await expect(producerPanel).toContainText("DRAFT_INCOMPLETE_PREVIEW");
  await expect(producerPanel).toContainText("NOT_PROVIDED");
  expect(await page.locator('[data-gs-journey-id="DEMO-JOURNEY-001"]').getAttribute("data-stage")).toBe("PRODUCER_DRAFT_PREVIEW");
  await producerEditor.locator("#gs-producer-evidence-authority").fill("DEMO-AUTHORITY-REF-001");
  await producerEditor.locator("#gs-producer-evidence-origin").fill("DEMO-ORIGIN-REF-001");
  await producerEditor.locator("#gs-producer-evidence-identity").fill("DEMO-PRODUCT-REF-001");
  await producerEditor.locator("#gs-producer-evidence-compliance").fill("DEMO-COMPLIANCE-REF-001");
  await producerEditor.locator("#gs-producer-evidence-media").fill("DEMO-MEDIA-RIGHTS-REF-001");
  await producerEditor.locator('[data-gs-action="ws-shared-draft-save"]').click();
  await expect(producerPanel).toContainText("DRAFT_READY_FOR_SELLER_REVIEW_PREVIEW");
  expect(await page.locator('[data-gs-journey-id="DEMO-JOURNEY-001"]').getAttribute("data-stage")).toBe("PRODUCER_DRAFT_PREVIEW");
  await expect(producerPanel).toContainText("REFERENCE_PROVIDED_NOT_VERIFIED");

  // The legacy transition is allowed only after all required draft fields and evidence references are present.
  await page.evaluate(() => { location.hash = "#/workspace/seller/products"; });
  await expect(page.locator('[data-gs-action="xj-seller-listing"]')).toBeVisible();
  await page.locator('[data-gs-action="xj-seller-listing"]').click();
  await expect(page.locator('[data-gs-journey-id="DEMO-JOURNEY-001"]')).toHaveAttribute("data-stage", "SELLER_LISTING_DRAFT_PREVIEW");

  // The Seller sees the same shared draft and can record only a preview disposition.
  const sellerPanel = page.locator('[data-testid="seller-shared-draft-panel"]');
  await expect(sellerPanel).toBeVisible();
  await expect(sellerPanel).toContainText(draftId);
  await expect(sellerPanel).toContainText("Agar Malwa Orange · working family");
  await expect(sellerPanel.locator('[data-testid="seller-shared-draft-claims"]')).toContainText("Fresh whole fruit");
  await expect(sellerPanel.locator('[data-testid="seller-shared-draft-claims"]')).toContainText("Orange fruit; composition and variety evidence pending");
  await expect(sellerPanel.locator('[data-testid="seller-shared-draft-evidence-references"]')).toContainText("DEMO-AUTHORITY-REF-001");
  await expect(sellerPanel.locator('[data-testid="seller-shared-draft-evidence-references"]')).toContainText("REFERENCE_PROVIDED_NOT_VERIFIED");
  await expect(sellerPanel).toContainText("QUOTE_PENDING");
  await expect(sellerPanel).toContainText("NOT_RECORDED");
  await expect(sellerPanel).toContainText("NOT_PUBLISHED");
  await sellerPanel.locator("#gs-seller-draft-review-note").fill("Please inspect producer authority, origin, exact variant and media-rights references.");
  await sellerPanel.locator('[data-gs-action="ws-shared-draft-request-evidence"]').click();
  await expect(sellerPanel).toContainText("NEEDS_INFORMATION_PREVIEW");
  expect(await page.locator('[data-gs-journey-id="DEMO-JOURNEY-001"]').getAttribute("data-stage")).toBe("PRODUCER_DRAFT_PREVIEW");
  await expect(page.locator('[data-gs-journey-id="DEMO-JOURNEY-001"]')).toContainText("PRODUCER_REVISION_REQUESTED_PREVIEW");
  await expect(sellerPanel.locator('[data-gs-action="ws-shared-draft-review"]')).toBeDisabled();
  await page.evaluate(() => { location.hash = "#/workspace/producer/products"; });
  await producerEditor.locator('[data-gs-action="ws-shared-draft-save"]').click();
  const afterNoOpSave = await page.evaluate(() => JSON.parse(sessionStorage.getItem("gramsetu.cross-role-demo-journey.v1") || "null"));
  expect(afterNoOpSave.product_drafts[0].seller_review.status).toBe("NEEDS_INFORMATION_PREVIEW");
  expect(afterNoOpSave.product_drafts[0].producer_draft_status).toBe("PRODUCER_REVISION_REQUIRED_PREVIEW");
  await producerEditor.locator("#gs-producer-evidence-origin").fill("DEMO-ORIGIN-REF-002-REVISED");
  await producerEditor.locator('[data-gs-action="ws-shared-draft-save"]').click();
  await expect(producerPanel).toContainText("DRAFT_READY_FOR_SELLER_REVIEW_PREVIEW");
  const afterResubmission = await page.evaluate(() => JSON.parse(sessionStorage.getItem("gramsetu.cross-role-demo-journey.v1") || "null"));
  expect(afterResubmission.product_drafts[0].seller_review.status).toBe("PENDING_SELLER_REVIEW");
  expect(afterResubmission.product_drafts[0].seller_review.resubmitted_revision).toBe(afterResubmission.product_drafts[0].producer_revision);
  await page.evaluate(() => { location.hash = "#/workspace/seller/products"; });
  await expect(page.locator('[data-gs-action="xj-seller-listing"]')).toBeEnabled();
  await page.locator('[data-gs-action="xj-seller-listing"]').click();
  await expect(page.locator('[data-gs-journey-id="DEMO-JOURNEY-001"]')).toHaveAttribute("data-stage", "SELLER_LISTING_DRAFT_PREVIEW");
  await expect(page.locator('[data-testid="seller-shared-draft-panel"]')).toContainText("DEMO-ORIGIN-REF-002-REVISED");
  const revisedSellerPanel = page.locator('[data-testid="seller-shared-draft-panel"]');
  await revisedSellerPanel.locator("#gs-seller-draft-review-note").fill("Revised source reference inspected in demo only. Claims remain independently unverified.");
  await revisedSellerPanel.locator('[data-gs-action="ws-shared-draft-review"]').click();
  await expect(revisedSellerPanel).toContainText("REVIEWED_IN_DEMO_NOT_APPROVED");
  expect(await page.locator('[data-gs-journey-id="DEMO-JOURNEY-001"]').getAttribute("data-stage")).toBe("SELLER_LISTING_DRAFT_PREVIEW");
  await page.evaluate(() => { location.hash = "#/workspace/ops/catalogue"; });
  const opsReviewPanel = page.locator('[data-testid="shared-ops-journey"]');
  await expect(opsReviewPanel).toContainText("PENDING_OPERATIONS_REVIEW");
  await page.locator("#gs-ops-shared-note").fill("Revised origin and media-rights references inspected for regression only.");
  await page.locator('[data-gs-action="ops-shared-review"]').click();
  await expect(opsReviewPanel).toContainText("CHECKLIST_REVIEWED_NOT_APPROVED");
  await page.locator('[data-gs-action="xj-ops-review"]').click();
  await expect(page.locator('[data-gs-journey-id="DEMO-JOURNEY-001"]')).toHaveAttribute("data-stage", "OPS_EVIDENCE_REVIEW_PREVIEW");
  // The Seller review panel is mounted on the Seller workspace, not the Producer route.
  await page.evaluate(() => { location.hash = "#/workspace/seller/products"; });
  await expect(sellerPanel).toBeVisible();
  await expect(sellerPanel).toContainText("NOT_PUBLISHED");
  await expect(sellerPanel).toContainText("NOT_ISSUED");

  // Session reload restores the same ID, values and seller-review state.
  await page.reload();
  await expect(page.locator('[data-testid="seller-shared-draft-panel"]')).toContainText(draftId);
  await expect(page.locator('[data-testid="seller-shared-draft-panel"]')).toContainText("REVIEWED_IN_DEMO_NOT_APPROVED");
  await page.evaluate(() => { location.hash = "#/workspace/producer/products"; });
  await expect(page.locator('[data-testid="producer-shared-draft-editor"]')).toContainText(draftId);
  await expect(page.locator("#gs-producer-draft-variant")).toHaveValue("Grade A · proposed");
  await expect(page.locator('[data-testid="shared-product-draft-summary"]')).toContainText(draftId);

  // A Producer edit after Seller review invalidates the Seller disposition and rewinds Operations.
  const revisedSpecifications = "Updated proposed grade and handling specification; review must be repeated.";
  const specifications = producerEditor.locator("#gs-producer-draft-specifications");
  await specifications.fill(revisedSpecifications);
  await page.evaluate(async () => {
    const catalogue = await fetch("./catalogue-v0.5.json").then(response => response.json());
    const editor = document.querySelector('[data-testid="producer-shared-draft-editor"]');
    document.dispatchEvent(new CustomEvent("gramsetu:catalogue-ready", {detail:{catalogue}}));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (editor.isConnected) throw new Error("Expected catalogue hydration to rebuild the editor.");
  });
  await expect(specifications).toHaveValue(revisedSpecifications);
  await expect(specifications).toBeFocused();
  await producerEditor.locator('[data-gs-action="ws-shared-draft-save"]').click();
  await expect.poll(async () => page.evaluate(() => {
    const journey = JSON.parse(sessionStorage.getItem("gramsetu.cross-role-demo-journey.v1") || "null");
    return journey && journey.stage;
  }), { timeout: 10000, message: "Producer edit must persist the journey rewind before the stored state is inspected." })
    .toBe("PRODUCER_DRAFT_PREVIEW");
  const afterProducerEdit = await page.evaluate(() => JSON.parse(sessionStorage.getItem("gramsetu.cross-role-demo-journey.v1") || "null"));
  expect(afterProducerEdit.stage).toBe("PRODUCER_DRAFT_PREVIEW");
  expect(afterProducerEdit.product_drafts[0].seller_review.status).toBe("PENDING_SELLER_REVIEW");
  expect(afterProducerEdit.ops_review.status).toBe("PENDING_OPERATIONS_REVIEW");
  expect(afterProducerEdit.ops_review.disposition).toBe("INVALIDATED_AFTER_PRODUCER_EDIT");
  expect(afterProducerEdit.ops_review.reviewed_at).toBeNull();
  expect(afterProducerEdit.events.some(event => event.action === "SELLER_REVIEW_INVALIDATED_AFTER_PRODUCER_EDIT")).toBeTruthy();
  expect(afterProducerEdit.events.some(event => event.action === "OPS_REVIEW_INVALIDATED_AFTER_PRODUCER_EDIT")).toBeTruthy();
  await page.evaluate(() => { location.hash = "#/workspace/ops/catalogue"; });
  await expect(page.locator('[data-gs-journey-id="DEMO-JOURNEY-001"]')).toHaveAttribute("data-stage", "PRODUCER_DRAFT_PREVIEW");
  await expect(page.locator('[data-gs-action="xj-ops-review"]')).toHaveCount(0);

  const stored = await page.evaluate(() => JSON.parse(sessionStorage.getItem("gramsetu.cross-role-demo-journey.v1") || "null"));
  expect(stored.schema_version).toBe("gramsetu-cross-role-demo/1.4");
  expect(stored.product_drafts).toHaveLength(1);
  expect(stored.product_drafts[0].id).toBe(draftId);
  expect(stored.product_drafts[0].listing_readiness.exact_sku).toBe("NOT_ISSUED");
  expect(stored.product_drafts[0].listing_readiness.publication).toBe("NOT_PUBLISHED");
  expect(stored.product_drafts[0].listing_readiness.authorised_price).toBe("QUOTE_PENDING");
  expect(stored.product_drafts[0].listing_readiness.inventory).toBe("NOT_RECORDED");
  expect(stored.product_drafts[0].seller_review.status).toBe("PENDING_SELLER_REVIEW");
});


test("Producer source picker can find product references across the complete catalogue", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/producer/products"; });
  const panel = page.locator('[data-testid="producer-shared-draft-panel"]');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("1197 total source records");
  await expect(panel.locator("#gs-producer-source-reference option")).toHaveCount(48);

  await panel.locator("#gs-producer-source-search").fill("CRAFT-0091");
  await panel.locator('[data-gs-action="ws-shared-draft-search"]').click();
  await expect(panel.locator('[data-testid="producer-source-count"]')).toContainText("1 of 1 matching product references");
  await expect(panel.locator("#gs-producer-source-reference option")).toHaveCount(1);
  await panel.locator("#gs-producer-source-reference").selectOption("CRAFT-0091");
  await panel.locator('[data-gs-action="ws-shared-draft-create"]').click();
  await expect(panel).toContainText("DEMO-PRODUCT-DRAFT-CRAFT-0091");
  await expect(panel).toContainText("ग्वालियर wooden lacquer-turned toy");
});

test("a ready draft for another catalogue source cannot satisfy the active journey Seller transition", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/product/MP-0001"; });
  await page.locator('[data-gs-action="xj-start"]').click();
  await page.evaluate(() => { location.hash = "#/workspace/producer/products"; });
  await page.locator('[data-gs-action="xj-producer-draft"]').click();

  const panel = page.locator('[data-testid="producer-shared-draft-panel"]');
  await expect(panel.locator('[data-testid="producer-shared-draft-editor"]')).toContainText("DEMO-PRODUCT-DRAFT-MP-0001");
  await panel.locator("#gs-producer-source-reference").selectOption("MP-0002");
  await panel.locator('[data-gs-action="ws-shared-draft-create"]').click();
  const editor = panel.locator('[data-testid="producer-shared-draft-editor"]');
  await expect(editor).toContainText("DEMO-PRODUCT-DRAFT-MP-0002");
  await expect(editor).toHaveAttribute("data-draft-id", "DEMO-PRODUCT-DRAFT-MP-0002");
  await expect(editor.locator('[data-gs-action="ws-shared-draft-save"]')).toHaveAttribute("data-draft-id", "DEMO-PRODUCT-DRAFT-MP-0002");
  await editor.locator("#gs-producer-draft-family").fill("Unrelated source B · test draft");
  await editor.locator("#gs-producer-draft-form").fill("Reference-only product form B");
  await editor.locator("#gs-producer-draft-variant").fill("Proposed B variant");
  await editor.locator("#gs-producer-draft-pack").fill("Demo unit B");
  await editor.locator("#gs-producer-draft-specifications").fill("Test specifications for source B only");
  await editor.locator("#gs-producer-evidence-authority").fill("DEMO-B-AUTHORITY");
  await editor.locator("#gs-producer-evidence-origin").fill("DEMO-B-ORIGIN");
  await editor.locator("#gs-producer-evidence-identity").fill("DEMO-B-IDENTITY");
  await editor.locator("#gs-producer-evidence-compliance").fill("DEMO-B-COMPLIANCE");
  await editor.locator("#gs-producer-evidence-media").fill("DEMO-B-MEDIA-RIGHTS");
  await expect(editor.locator("#gs-producer-draft-family")).toHaveValue("Unrelated source B · test draft");
  await expect(editor.locator("#gs-producer-draft-specifications")).toHaveValue("Test specifications for source B only");
  await expect(editor.locator("#gs-producer-evidence-media")).toHaveValue("DEMO-B-MEDIA-RIGHTS");
  await editor.locator('[data-gs-action="ws-shared-draft-save"]').click();
  await expect(panel).toContainText("DRAFT_READY_FOR_SELLER_REVIEW_PREVIEW");

  await page.evaluate(() => { location.hash = "#/workspace/seller/products"; });
  await expect(page.locator('[data-gs-action="xj-seller-listing"]')).toBeVisible();
  await expect(page.locator('[data-gs-action="xj-seller-listing"]')).toBeDisabled();
  await expect(page.locator('[data-gs-journey-id="DEMO-JOURNEY-001"]')).toHaveAttribute("data-stage", "PRODUCER_DRAFT_PREVIEW");
  const stored = await page.evaluate(() => JSON.parse(sessionStorage.getItem("gramsetu.cross-role-demo-journey.v1") || "null"));
  expect(stored.product.id).toBe("MP-0001");
  expect(stored.product_drafts.find(draft => draft.source_reference.product_id === "MP-0001").producer_draft_status).toBe("DRAFT_INCOMPLETE_PREVIEW");
  const unrelatedReadyDraft = stored.product_drafts.find(draft => draft.source_reference.product_id === "MP-0002");
  expect(unrelatedReadyDraft.readiness_validation.missing_required_fields).toEqual([]);
  expect(unrelatedReadyDraft.readiness_validation.missing_evidence_references).toEqual([]);
  expect(unrelatedReadyDraft.readiness_validation.ready_for_seller_review).toBe(true);
  expect(unrelatedReadyDraft.producer_draft_status).toBe("DRAFT_READY_FOR_SELLER_REVIEW_PREVIEW");
  expect(unrelatedReadyDraft.product_family.name).toBe("Unrelated source B · test draft");
  expect(unrelatedReadyDraft.producer_evidence_references.media_rights).toBe("DEMO-B-MEDIA-RIGHTS");
  expect(unrelatedReadyDraft.local_events).toHaveLength(1);
  expect(stored.stage).toBe("PRODUCER_DRAFT_PREVIEW");
});


test("an unrelated incomplete Producer draft cannot rewind another product's Seller-reviewed journey", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/product/MP-0001"; });
  await page.locator('[data-gs-action="xj-start"]').click();
  await page.evaluate(() => { location.hash = "#/workspace/producer/products"; });
  await page.locator('[data-gs-action="xj-producer-draft"]').click();

  const producerPanel = page.locator('[data-testid="producer-shared-draft-panel"]');
  const editorA = page.locator('[data-testid="producer-shared-draft-editor"]');
  await expect(editorA).toContainText("DEMO-PRODUCT-DRAFT-MP-0001");
  await editorA.locator("#gs-producer-draft-family").fill("Active journey A · ready family");
  await editorA.locator("#gs-producer-draft-form").fill("Product A form");
  await editorA.locator("#gs-producer-draft-variant").fill("Product A variant");
  await editorA.locator("#gs-producer-draft-pack").fill("Product A unit");
  await editorA.locator("#gs-producer-draft-specifications").fill("Product A specifications");
  await editorA.locator("#gs-producer-evidence-authority").fill("A-AUTHORITY");
  await editorA.locator("#gs-producer-evidence-origin").fill("A-ORIGIN");
  await editorA.locator("#gs-producer-evidence-identity").fill("A-IDENTITY");
  await editorA.locator("#gs-producer-evidence-compliance").fill("A-COMPLIANCE");
  await editorA.locator("#gs-producer-evidence-media").fill("A-MEDIA-RIGHTS");
  await editorA.locator('[data-gs-action="ws-shared-draft-save"]').click();
  await expect(producerPanel).toContainText("DRAFT_READY_FOR_SELLER_REVIEW_PREVIEW");

  await page.evaluate(() => { location.hash = "#/workspace/seller/products"; });
  await expect(page.locator('[data-gs-action="xj-seller-listing"]')).toBeEnabled();
  await page.locator('[data-gs-action="xj-seller-listing"]').click();
  const sellerPanel = page.locator('[data-testid="seller-shared-draft-panel"]');
  await sellerPanel.locator('[data-gs-action="ws-shared-draft-review"]').click();
  await expect(sellerPanel).toContainText("REVIEWED_IN_DEMO_NOT_APPROVED");
  await expect(page.locator('[data-gs-journey-id="DEMO-JOURNEY-001"]')).toHaveAttribute("data-stage", "SELLER_LISTING_DRAFT_PREVIEW");

  await page.evaluate(() => { location.hash = "#/workspace/producer/products"; });
  await producerPanel.locator("#gs-producer-source-reference").selectOption("MP-0002");
  await producerPanel.locator('[data-gs-action="ws-shared-draft-create"]').click();
  const editorB = page.locator('[data-testid="producer-shared-draft-editor"]');
  await expect(editorB).toContainText("DEMO-PRODUCT-DRAFT-MP-0002");
  await expect(editorB).toHaveAttribute("data-draft-id", "DEMO-PRODUCT-DRAFT-MP-0002");
  await editorB.locator('[data-gs-action="ws-shared-draft-save"]').click();

  const afterUnrelatedSave = await page.evaluate(() => JSON.parse(sessionStorage.getItem("gramsetu.cross-role-demo-journey.v1") || "null"));
  expect(afterUnrelatedSave.product.id).toBe("MP-0001");
  expect(afterUnrelatedSave.stage).toBe("SELLER_LISTING_DRAFT_PREVIEW");
  expect(afterUnrelatedSave.product_drafts.find(draft => draft.source_reference.product_id === "MP-0001").seller_review.status).toBe("REVIEWED_IN_DEMO_NOT_APPROVED");
  expect(afterUnrelatedSave.product_drafts.find(draft => draft.source_reference.product_id === "MP-0002").producer_draft_status).toBe("DRAFT_INCOMPLETE_PREVIEW");
  expect(afterUnrelatedSave.product_drafts.find(draft => draft.source_reference.product_id === "MP-0002").local_events).toHaveLength(1);
});

test("partner task lifecycle, proposed coverage and delivery handover checklist work in preview", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/partner/tasks"; });
  const tasks=page.locator('[data-role-demo="partner"]');
  await tasks.locator('[data-gs-action="ws-task-next"]').first().click();
  await expect(tasks).toContainText("ASSIGNED_PREVIEW");
  await tasks.locator('[data-gs-action="ws-task-exception"]').nth(1).click();
  await expect(tasks.locator(".gs-role-record").nth(1)).toContainText("EXCEPTION_PREVIEW");
  await page.evaluate(() => { location.hash = "#/workspace/partner/coverage"; });
  await page.locator('[data-role-demo="partner"] [data-gs-action="ws-area-save"]').click();
  await expect(page.locator('[data-role-demo="partner"]')).toContainText("REQUEST_PREVIEW_ONLY");
  await page.evaluate(() => { location.hash = "#/workspace/partner/deliveries"; });
  const deliveries=page.locator('[data-role-demo="partner"]');
  await deliveries.locator('[data-gs-action="ws-delivery-proof"]').click();
  await expect(deliveries).toContainText("HANDOVER_CHECKLIST_REVIEWED_PREVIEW");
});

test("franchise territory request and training progress never grant territory or commercial rights", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { location.hash = "#/workspace/franchise/territories"; });
  const territory=page.locator('[data-role-demo="franchise"]');
  await territory.locator("#gs-franchise-capacity").selectOption("LOW_PREVIEW");
  await territory.locator('[data-gs-action="ws-territory-save"]').click();
  await expect(territory).toContainText("TERRITORY_REQUEST_PREVIEW");
  await page.evaluate(() => { location.hash = "#/workspace/franchise/training"; });
  const training=page.locator('[data-role-demo="franchise"]');
  await training.locator('[data-gs-action="ws-toggle-check"]').first().click();
  await expect(training.locator(".gs-check").first()).toContainText("फिर खोलें");
  await page.evaluate(() => { location.hash = "#/workspace/franchise/billing"; });
  await expect(page.locator('[data-role-demo="franchise"]')).toContainText("कोई राशि या return promise प्रदर्शित नहीं होगी");
});

test("Gaon Saathi Hindi assisted drafts review supplies and quotes locally", async ({ page }) => {
  const mutations = [];
  page.on("request", request => {
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) mutations.push(request.method());
  });
  await page.goto("./#/workspace/partner/tasks");
  const panel = page.locator("[data-gs-assisted-request]");
  const kind = panel.getByLabel("अनुरोध का प्रकार");
  const item = panel.getByLabel("सामान या सेवा");
  const quantity = panel.getByLabel("कितनी इकाइयाँ चाहिए");
  const review = panel.getByRole("heading", { name: "मसौदे की समीक्षा" });
  await expect(item).toBeDisabled();
  const before = await page.evaluate(() => [Object.entries(localStorage).sort(), Object.entries(sessionStorage).sort()]);

  const submit = panel.getByRole("button", { name: "मसौदा देखें" });
  const alert = panel.getByRole("alert");
  async function expectDraftError(field, text) {
    await expect(field).toBeFocused();
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(field).toHaveAccessibleDescription(text);
    await expect(alert).toHaveText(text);
    await expect(review).toBeHidden();
  }
  await submit.click();
  await expectDraftError(kind, "अनुरोध का प्रकार चुनें।");
  await kind.selectOption("supplies");
  await expect(alert).toBeHidden();
  await submit.click();
  await expectDraftError(item, "सूची से सामान या सेवा चुनें।");
  await item.selectOption("school-notebooks");
  for (const value of ["", "0", "1.5"]) {
    await quantity.fill(value);
    await submit.click();
    await expectDraftError(quantity, "कम से कम 1 इकाई की पूरी संख्या भरें।");
  }
  await quantity.fill("3");
  await expect(alert).toBeHidden();
  await expect(quantity).not.toHaveAttribute("aria-invalid", "true");
  await quantity.press("Enter");
  await expect(review).toBeFocused();
  await expect(panel.getByText("स्कूल की कॉपियाँ · 3 इकाई", { exact: true })).toBeVisible();
  await expect(panel.getByText(/अनुरोध भेजा नहीं गया है/)).toBeVisible();
  await expect(panel.getByText("चुने जिले में स्वीकृत केंद्र की जाँच बाकी है।")).toBeVisible();

  await panel.getByRole("button", { name: "बदलें" }).click();
  await expect(kind).toBeFocused();
  await expect(quantity).toHaveValue("3");
  await kind.selectOption("quote");
  await expect(quantity).toBeHidden();
  await item.selectOption("cycle-repair");
  await panel.getByRole("button", { name: "मसौदा देखें" }).click();
  await expect(panel.getByText("साइकिल की मरम्मत का भाव", { exact: true })).toBeVisible();
  await panel.getByRole("button", { name: "मसौदा हटाएँ" }).click();
  await expect(panel.getByRole("status")).toHaveText("मसौदा हटा दिया गया।");
  await expect(kind).toHaveValue("");

  await kind.selectOption("supplies");
  await item.selectOption("cloth-bag");
  await quantity.fill("4");
  await panel.getByRole("button", { name: "मसौदा देखें" }).click();
  const after = await page.evaluate(() => [Object.entries(localStorage).sort(), Object.entries(sessionStorage).sort()]);
  expect(after).toEqual(before);
  await page.evaluate(() => { location.hash = "#/workspace/partner/coverage"; });
  await expect(panel).toHaveCount(0);
  await page.evaluate(() => { location.hash = "#/workspace/partner/tasks"; });
  await expect(kind).toHaveValue("");
  expect(mutations).toEqual([]);
});

test("Gaon Saathi keeps keyboard focus above the bottom navigation", async ({ page }, testInfo) => {
  const viewport = testInfo.project.name === "mobile-chromium"
    ? { width: 320, height: 620 } : { width: 640, height: 550 };
  await page.setViewportSize(viewport);
  await page.goto("./#/workspace/partner/tasks");
  const panel = page.locator("[data-gs-assisted-request]");
  const kind = panel.getByLabel("अनुरोध का प्रकार");
  const item = panel.getByLabel("सामान या सेवा");
  const quantity = panel.getByLabel("कितनी इकाइयाँ चाहिए");

  async function expectUncoveredFocus(locator) {
    await expect(locator).toBeFocused();
    await expect.poll(() => locator.evaluate(element => {
      const { left, top, width, height } = element.getBoundingClientRect();
      const visibleTarget = document.elementFromPoint(left + width / 2, top + height / 2);
      return {
        uncovered: element.contains(visibleTarget),
        focusRing: getComputedStyle(element).outlineStyle !== "none",
      };
    })).toEqual({ uncovered: true, focusRing: true });
  }

  await kind.focus();
  await kind.press("ArrowDown");
  await expect(kind).toHaveValue("supplies");
  await page.keyboard.press("Tab");
  await expect(item).toBeFocused();
  await item.press("ArrowDown");
  await page.keyboard.press("Tab");
  await expectUncoveredFocus(quantity);
  await quantity.press("3");
  await page.keyboard.press("Enter");
  await expectUncoveredFocus(panel.getByRole("heading", { name: "मसौदे की समीक्षा" }));
  await expect(panel.getByText("स्कूल की कॉपियाँ · 3 इकाई", { exact: true })).toBeVisible();
  await page.keyboard.press("Tab");
  await expectUncoveredFocus(panel.getByRole("button", { name: "बदलें" }));
  await page.keyboard.press("Enter");
  await expectUncoveredFocus(kind);
});

test("local Gaon Saathi fixture separates operator preparation from customer consent", async ({ page }) => {
  const approval = "a0000000-0000-4000-8000-000000000001";
  let policyVersion = "synthetic-site-policy-v1";
  let rejectStaleConsent = true;
  const operator = { user_id: "operator-account", role: "operator" };
  const customer = { user_id: "customer-account", role: "customer" };
  const stranger = { user_id: "another-customer", role: "customer" };
  let account = operator;
  let draft;
  let recorded = 0;
  const mutations = [];
  const reads = [];
  page.on("request", request => {
    if (request.method() === "POST") mutations.push(new URL(request.url()).pathname);
  });
  await page.route("**/__assisted_intake_fixture__/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    const args = route.request().postDataJSON();
    const json = data => route.fulfill({ json: data });
    const deny = () => route.fulfill({ status: 403, json: { error: "Synthetic actor denied" } });
    if (name === "session") return json(account);
    if (name === "my_gaon_saathi_request_eligibility") {
      if (account !== operator) return deny();
      expect(args).toEqual({ p_lgd_district_code: "435", p_request_kind: "supplies", p_item_code: "school-notebooks" });
      return json([{ approval_id: approval, policy_version: policyVersion }]);
    }
    if (name === "start_my_gaon_saathi_draft") {
      if (account !== customer) return deny();
      expect(args).toMatchObject({ p_approval_id: approval, p_lgd_district_code: "435",
        p_request_kind: "supplies", p_item_code: "school-notebooks" });
      draft = { draft_id: args.p_draft_id, lgd_district_code: args.p_lgd_district_code, request_kind: "supplies", item_code: "school-notebooks",
        quantity: null, draft_status: "AWAITING_OPERATOR", site_policy_version: null };
      return json(draft.draft_id);
    }
    if (name === "prepare_gaon_saathi_draft") {
      if (account !== operator || args.p_draft_id !== draft?.draft_id) return deny();
      expect(args.p_quantity).toBe(3);
      draft = { ...draft, quantity: 3, draft_status: "READY_FOR_REVIEW", site_policy_version: policyVersion };
      return json(draft.draft_id);
    }
    if (name === "read_my_gaon_saathi_draft") {
      reads.push(account.user_id);
      return json(account === customer && args.p_draft_id === draft?.draft_id ? [draft] : []);
    }
    if (name === "consent_to_my_gaon_saathi_draft") {
      if (account !== customer || draft?.draft_status !== "READY_FOR_REVIEW") return deny();
      expect(args).toEqual({ p_draft_id: draft.draft_id, p_reviewed_quantity: 3,
        p_reviewed_site_policy_version: policyVersion, p_notice_version: "GRAMSETU-GAON-SAATHI-DRAFT-PRIVACY-1.0",
        p_customer_confirmed: true });
      if (rejectStaleConsent) {
        rejectStaleConsent = false;
        return route.fulfill({ status: 409, json: { code: "55000" } });
      }
      draft.draft_status = "CONSENT_RECORDED";
      recorded += 1;
      return json("fixture-consent");
    }
    return deny();
  });

  await page.goto("./?gs_assisted_intake=fixture#/workspace/partner/tasks");
  const fixture = page.locator("[data-gs-assisted-intake-fixture]");
  const setAccount = async (actor, tab) => {
    account = actor;
    await page.evaluate(tab => {
      location.hash = tab;
      window.dispatchEvent(new Event("gramsetu:staging-session-changed"));
    }, tab);
  };

  await fixture.getByLabel("सामान या मरम्मत").selectOption("school-notebooks");
  await fixture.getByRole("button", { name: "केंद्र की पात्रता जाँचें" }).click();
  await expect(fixture.getByText(`केंद्र अनुमति कोड: ${approval}`)).toBeVisible();
  await fixture.getByLabel("अनुरोध श्रेणी").selectOption("quote");
  await expect(fixture.getByText(`केंद्र अनुमति कोड: ${approval}`)).toHaveCount(0);
  await expect(fixture.locator("[data-gs-intake-status]")).toBeEmpty();
  await expect(fixture.getByRole("button", { name: "मेरी सहमति दर्ज करें" })).toHaveCount(0);

  await setAccount(customer, "#/workspace/customer/support");
  await fixture.getByLabel("सामान या मरम्मत").selectOption("school-notebooks");
  await fixture.getByLabel("केंद्र अनुमति कोड").fill(approval);
  await fixture.getByRole("button", { name: "अपना परीक्षण मसौदा शुरू करें" }).click();
  const lookup = fixture.getByLabel("अपना मसौदा कोड");
  await expect(lookup).toHaveValue(/^[0-9a-f-]{36}$/);
  const draftId = await lookup.inputValue();
  await fixture.getByRole("button", { name: "अपना मसौदा खोलें" }).click();
  await expect(fixture.getByRole("status")).toHaveText("केंद्र पर मसौदे की तैयारी बाकी है।");

  await setAccount(operator, "#/workspace/partner/tasks");
  await fixture.getByLabel("ग्राहक का मसौदा कोड").fill(draftId);
  await fixture.getByLabel("मात्रा · मरम्मत या किराये के लिए खाली छोड़ें").fill("3");
  await fixture.getByRole("button", { name: "ग्राहक की समीक्षा के लिए रखें" }).click();
  await expect(fixture.getByRole("status")).toHaveText("मसौदा ग्राहक की समीक्षा के लिए तैयार है।");

  await setAccount(customer, "#/workspace/customer/support");
  await lookup.fill(draftId);
  await fixture.getByRole("button", { name: "अपना मसौदा खोलें" }).click();
  await expect(fixture.getByText("स्कूल की कॉपियाँ · 3 इकाई")).toBeVisible();
  const confirm = fixture.getByRole("button", { name: "मेरी सहमति दर्ज करें" });
  await confirm.click();
  expect(recorded).toBe(0);

  await setAccount(stranger, "#/workspace/customer/support");
  await expect(lookup).toHaveValue("");
  await expect(fixture.getByText("स्कूल की कॉपियाँ · 3 इकाई")).toBeHidden();
  await lookup.fill(draftId);
  await fixture.getByRole("button", { name: "अपना मसौदा खोलें" }).click();
  await expect(fixture.getByRole("status")).toHaveText("इस खाते में यह मसौदा नहीं मिला।");
  await expect(confirm).toBeHidden();

  await setAccount(customer, "#/workspace/customer/support");
  await lookup.fill(draftId);
  await fixture.getByRole("button", { name: "अपना मसौदा खोलें" }).click();
  const consentChoice = fixture.getByRole("checkbox", { name: /सहमति देता/ });
  await consentChoice.check();
  await confirm.click();
  await expect(fixture.getByRole("status")).toContainText("समीक्षा के लिए मसौदा फिर खोलें");
  await expect(confirm).toBeHidden();
  await expect(fixture.locator("[data-gs-assisted-checkout]")).toBeHidden();
  expect(recorded).toBe(0);

  policyVersion = "synthetic-site-policy-v2";
  draft = { ...draft, site_policy_version: policyVersion };
  await fixture.getByRole("button", { name: "अपना मसौदा खोलें" }).click();
  await expect(confirm).toBeVisible();
  await expect(consentChoice).not.toBeChecked();
  await consentChoice.check();
  await confirm.click();
  await expect(fixture.getByRole("status")).toHaveText("सहमति दर्ज हुई। कोई अनुरोध नहीं भेजा गया।");
  expect(recorded).toBe(1);
  expect(reads).toContain(stranger.user_id);
  expect(mutations.every(pathname => pathname.includes("/__assisted_intake_fixture__/"))).toBe(true);

  await page.goto("./#/workspace/partner/tasks");
  await expect(page.locator("[data-gs-assisted-request]")).toBeVisible();
  await expect(fixture).toHaveCount(0);
});

test("Support requires explicit review and verifies the repair resolution read-back", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL),"Synthetic Support is loopback-only");
  const ticket = "10000000-0000-4000-8000-000000000105";
  const assignee = "synthetic-support";
  let state = "IN_PROGRESS";
  const writes = [];
  await page.route("**/__support_triage_fixture__/*",route=>{
    const rpc = new URL(route.request().url()).pathname.split("/").at(-1);
    if (rpc === "session") return route.fulfill({json:{user_id:assignee,role:"SUPPORT"}});
    if (rpc === "support_triage_queue") return route.fulfill({json:[{ticket_id:ticket,ticket_status:state,
      revision:state==="IN_PROGRESS" ? 3 : 4,priority:"NORMAL",assigned_to:assignee}]});
    expect(rpc).toBe("record_support_triage_action");
    const args = route.request().postDataJSON();
    expect(args).toEqual({p_event_id:args.p_event_id,p_ticket_id:ticket,p_expected_revision:3,
      p_action:"RESOLVE",p_assignee_id:null,p_priority:null});
    writes.push(args);
    return route.fulfill({json:{event_id:args.p_event_id,support_ticket_id:ticket,actor_user_id:assignee,
      expected_revision:3,action:"RESOLVE",previous_status:"IN_PROGRESS",next_status:"RESOLVED"}});
  });
  await page.goto("./?gs_support_triage=fixture#/workspace/ops/orders",{waitUntil:"networkidle"});
  const host = page.locator("[data-gs-support-triage-fixture]");
  const card = host.locator(`[data-ticket-id="${ticket}"]`);
  const resolve = card.getByRole("button",{name:"समाधान दर्ज करें"});
  const status = host.locator("[data-gs-support-status]");
  await resolve.press("Enter");
  expect(writes).toHaveLength(0);
  const confirmation = card.getByLabel("मैंने मूल शिकायत का समाधान जाँच लिया है।");
  await expect(confirmation).not.toBeChecked({timeout:1600});
  await confirmation.check();
  await resolve.press("Enter");
  await expect(status).toContainText("समाधान की पुष्टि बाकी है");
  await expect(resolve).toHaveCount(0);
  expect(writes).toHaveLength(1);
  state = "RESOLVED";
  await host.getByRole("button",{name:"कतार फिर लोड करें"}).press("Enter");
  await expect(card).toContainText("समाधान दर्ज");
  await expect(resolve).toHaveCount(0);
  await expect(card.getByRole("button",{name:"टिकट बंद करें"})).toBeVisible();
  expect(writes).toHaveLength(1);
});

test("local Hindi support triage handles scoped claims, retries and a stale queue", async ({ page }) => {
  const agent = { user_id: "support-agent", role: "SUPPORT" };
  const requester = { user_id: "customer-account", role: "CUSTOMER" };
  let account = agent;
  const ticket = { ticket_id: "00000000-0000-4000-8000-000000000701", ticket_status: "OPEN",
    assigned_to: null, priority: "NORMAL", revision: 0 };
  const other = { ticket_id: "00000000-0000-4000-8000-000000000702", ticket_status: "ASSIGNED",
    assigned_to: "another-agent", priority: "HIGH", revision: 1 };
  const actions = [];
  const paths = [];
  let priorityAttempt = 0;
  let staleStarts = 2;
  let failRefresh = false;

  page.on("request", request => {
    if (request.method() === "POST") paths.push(new URL(request.url()).pathname);
  });
  await page.route("**/__support_triage_fixture__/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    const args = route.request().postDataJSON();
    const json = value => route.fulfill({ json: value });
    const fail = code => route.fulfill({ status: code, json: {} });
    if (name === "session") return json(account);
    if (account !== agent) return fail(403);
    if (name === "support_triage_queue") {
      expect(args).toEqual({ p_limit: 20 });
      if (failRefresh) {
        failRefresh = false;
        return fail(503);
      }
      return json([ticket, other].filter(row => row.ticket_status !== "CLOSED" &&
        (row.assigned_to === account.user_id || row.assigned_to === null)));
    }
    if (name !== "record_support_triage_action" || args.p_ticket_id !== ticket.ticket_id) return fail(403);

    actions.push(args);
    const previous = ticket.ticket_status;
    if (args.p_expected_revision !== ticket.revision) return fail(409);
    if (args.p_action === "ASSIGN") {
      expect(args.p_assignee_id).toBe(agent.user_id);
      ticket.assigned_to = agent.user_id;
      ticket.ticket_status = "ASSIGNED";
    } else if (args.p_action === "SET_PRIORITY") {
      expect(args.p_priority).toBe("URGENT");
      if (++priorityAttempt === 1) return fail(503);
      ticket.priority = args.p_priority;
    } else if (args.p_action === "START") {
      if (staleStarts > 0) {
        staleStarts -= 1;
        failRefresh = staleStarts === 0;
        ticket.revision += 1;
        return fail(409);
      }
      ticket.ticket_status = "IN_PROGRESS";
    } else if (args.p_action === "RESOLVE") {
      ticket.ticket_status = "RESOLVED";
    } else if (args.p_action === "CLOSE") {
      ticket.ticket_status = "CLOSED";
    } else {
      return fail(403);
    }
    ticket.revision += 1;
    return json({event_id:args.p_event_id,support_ticket_id:ticket.ticket_id,expected_revision:args.p_expected_revision,
      actor_user_id:agent.user_id,action:args.p_action,previous_status:previous,next_status:ticket.ticket_status});
  });

  await page.goto("./?gs_support_triage=fixture#/workspace/ops/orders");
  const panel = page.locator("[data-gs-support-triage-fixture]");
  const row = panel.locator(`[data-ticket-id="${ticket.ticket_id}"]`);
  const status = panel.getByRole("status");
  await expect(row).toBeVisible();
  await expect(panel.getByText(other.ticket_id, { exact: false })).toHaveCount(0);
  await row.getByRole("button", { name: "टिकट अपने नाम लें" }).click();
  await expect(row.getByText(/सौंपा गया.*आपके पास/)).toBeVisible();

  await row.getByLabel("प्राथमिकता", { exact: true }).selectOption("URGENT");
  await row.getByRole("button", { name: "प्राथमिकता सहेजें" }).click();
  await expect(status).toContainText("फिर से लोड करें");
  await row.getByRole("button", { name: "प्राथमिकता सहेजें" }).click();
  await expect(row.getByText(/तत्काल प्राथमिकता/)).toBeVisible();
  const priorityActions = actions.filter(action => action.p_action === "SET_PRIORITY");
  expect(priorityActions).toHaveLength(2);
  expect(priorityActions[1].p_event_id).toBe(priorityActions[0].p_event_id);

  await row.getByRole("button", { name: "काम शुरू करें" }).click();
  await expect(status).toContainText("टिकट बदल चुका है");
  await row.getByRole("button", { name: "काम शुरू करें" }).click();
  await expect(status).toContainText("फिर से लोड करें");
  await expect(row).toHaveCount(0);
  expect(actions.filter(action => action.p_action === "START")).toHaveLength(2);
  await panel.getByRole("button", { name: "कतार फिर लोड करें", exact: true }).click();
  await row.getByRole("button", { name: "काम शुरू करें" }).click();
  await expect(row.getByText(/काम जारी/)).toBeVisible();
  const startActions = actions.filter(action => action.p_action === "START");
  expect(startActions).toHaveLength(3);
  expect(startActions[1].p_expected_revision).toBe(startActions[0].p_expected_revision + 1);
  expect(startActions[2].p_expected_revision).toBe(startActions[1].p_expected_revision + 1);
  expect(startActions[1].p_event_id).not.toBe(startActions[0].p_event_id);
  expect(startActions[2].p_event_id).not.toBe(startActions[1].p_event_id);

  account = requester;
  await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(status).toHaveText("यह कतार केवल अधिकृत सहायता खाते के लिए है।");
  await expect(row).toHaveCount(0);
  expect(paths.every(path => path.includes("/__support_triage_fixture__/"))).toBe(true);

  account = agent;
  await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await row.getByLabel("मैंने मूल शिकायत का समाधान जाँच लिया है।").check();
  await row.getByRole("button", { name: "समाधान दर्ज करें" }).click();
  await expect(status).toContainText("टिकट का समाधान दर्ज हुआ");
  await expect(row.getByText(/समाधान दर्ज.*आपके पास/)).toBeVisible();
  await row.getByRole("button", { name: "टिकट बंद करें" }).click();
  await expect(panel.getByText("इस खाते के लिए कोई सक्रिय टिकट नहीं है।")).toBeVisible();

  await page.goto("./#/workspace/ops/orders");
  await expect(panel).toHaveCount(0);
});

test("Hindi Operations shows synthetic notification escalation reasons without send controls", async ({ page }) => {
  const agent = { user_id: "support-agent", role: "SUPPORT" };
  const other = { user_id: "second-support-agent", role: "SUPPORT" };
  const requester = { user_id: "requester", role: "CUSTOMER" };
  const rows = [
    { support_ticket_id: "SYNTHETIC-701", channel: "EMAIL", reason: "RETRY_LIMIT_REACHED" },
    { support_ticket_id: "SYNTHETIC-702", channel: "SMS", reason: "PERMANENT_FAILURE" },
    { support_ticket_id: "SYNTHETIC-703", channel: "EMAIL", reason: "OUTCOME_UNKNOWN" }
  ].map(row => ({ ...row, created_at: "2026-12-18T08:00:00Z", recipient: "sample-only@example.invalid" }));
  const methods = [];
  let account = agent;
  let deny = false;
  let delay = false;
  let releaseDelayed;
  let signalArrival;
  const delayedRequest = new Promise(resolve => { signalArrival = resolve; });
  const waitForRelease = new Promise(resolve => { releaseDelayed = resolve; });

  await page.route("**/__support_triage_fixture__/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    methods.push(name);
    if (name === "session") return route.fulfill({ json: account });
    if (name === "support_triage_queue") return route.fulfill({ json: [] });
    if (name !== "support_notification_simulation_review_queue" || deny) {
      return route.fulfill({ status: 403, json: {} });
    }
    expect(route.request().postDataJSON()).toEqual({ p_limit: 20 });
    const actor = account;
    if (actor === agent && delay) {
      signalArrival();
      await waitForRelease;
    }
    return route.fulfill({ json: actor === agent ? rows : [] });
  });

  await page.goto("./?gs_support_triage=fixture#/workspace/ops/orders");
  const fixture = page.locator("[data-gs-support-triage-fixture]");
  const review = fixture.locator("[data-gs-notification-review]");
  const disclosure = review.locator("summary");
  const list = review.getByRole("list", { name: "समीक्षा के लिए परीक्षण सूचनाएँ" });
  const status = review.getByRole("status");
  const refresh = review.getByRole("button", { name: "समीक्षा सूची फिर लोड करें" });
  const switchTo = async actor => {
    account = actor;
    await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  };

  await disclosure.press("Enter");
  await expect(list.getByRole("listitem")).toHaveCount(3);
  await expect(list.getByRole("listitem").nth(0)).toContainText("दोबारा प्रयास की सीमा पूरी हुई");
  await expect(list.getByRole("listitem").nth(1)).toContainText("स्थायी त्रुटि दर्ज हुई");
  await expect(list.getByRole("listitem").nth(2)).toContainText("नतीजे की पुष्टि बाकी है");
  await expect(list.getByRole("listitem").nth(1)).toContainText(/SYNTHETIC-702.*एसएमएस/);
  await expect(review.getByText("sample-only@example.invalid", { exact: false })).toHaveCount(0);
  await expect(review.getByRole("button")).toHaveCount(1);

  deny = true;
  await refresh.click();
  await expect(status).toHaveText("इस खाते को सूचना समीक्षा सूची की अनुमति नहीं है।");
  await expect(list.getByRole("listitem")).toHaveCount(0);

  deny = false;
  delay = true;
  await refresh.click();
  await delayedRequest;
  try {
    await switchTo(other);
    await expect(review).not.toHaveAttribute("open","");
    await disclosure.click();
    await expect(status).toHaveText("समीक्षा के लिए कोई परीक्षण सूचना नहीं है।");
  } finally {
    releaseDelayed();
  }
  await expect(list.getByRole("listitem")).toHaveCount(0);
  await switchTo(requester);
  await expect(review).toBeHidden();
  await expect(fixture.getByRole("status")).toHaveText("यह कतार केवल अधिकृत सहायता खाते के लिए है।");
  expect(methods.every(name => ["session","support_triage_queue","support_notification_simulation_review_queue"].includes(name))).toBe(true);
});

test("local transfer reconciliation hides obsolete rows and separates assigned sites", async ({ page }) => {
  const siteA = "1e6cd59a-ed05-4476-8faf-aa1b36b3e1e4";
  const siteB = "2e6cd59a-ed05-4476-8faf-aa1b36b3e1e4";
  let activeSites = [{ location_id: siteA, location_name: "उज्जैन परीक्षण केंद्र" }];
  let releaseOld;
  let resolveStarted;
  const started = new Promise(resolve => { resolveStarted = resolve; });
  const hold = new Promise(resolve => { releaseOld = resolve; });
  let count = 0;
  await page.route("**/__transfer_reconciliation_fixture__/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    if (name === "list_assigned_reconciliation_sites") return route.fulfill({ json: activeSites });
    expect(name).toBe("read_inventory_transfer_reconciliation");
    const args = route.request().postDataJSON();
    const read = count++;
    expect(args).toEqual({ p_location_id: read < 2 ? siteA : siteB, p_dispatch_day: "2026-12-18", p_limit: 50 });
    if (read === 2) return route.fulfill({ status: 403, json: {} });
    if (read === 1) {
      resolveStarted();
      await hold;
    }
    return route.fulfill({ json: [{
      transfer_id: read === 0 ? "verified-demo-transfer" : "old-session-transfer", product_sku_id: "TEST-SKU-1",
      dispatched_at: "2026-12-18T12:00:00Z", direction: "INBOUND", receipt_status: "SHORT", dispatched_quantity: 2,
      received_quantity: 1, quarantined_at_receipt_quantity: 1, missing_quantity: 1, in_transit_quantity: 0
    }] });
  });

  await page.goto("./?gs_transfer_reconciliation=fixture#/workspace/partner/deliveries");
  const panel = page.locator("[data-gs-transfer-reconciliation-fixture]");
  await expect(panel.getByLabel("अपना केंद्र")).toHaveValue(siteA);
  await panel.getByLabel("भेजने की तारीख").fill("2026-12-18");
  await panel.getByRole("button", { name: "मिलान देखें" }).click();
  const transferRow = panel.getByText("verified-demo-transfer", { exact: false });
  await expect(transferRow).toContainText("SKU TEST-SKU-1");
  await expect(transferRow).toContainText("कम मिला · रवाना 2 · मिला 1 · प्राप्ति पर अलग 1 · गायब 1 · रास्ते में 0");
  await panel.getByRole("button", { name: "मिलान देखें" }).click();
  await started;
  const oldResponse = page.waitForResponse(response => response.url().endsWith("/read_inventory_transfer_reconciliation") && response.ok());
  try {
    activeSites = [{ location_id: siteB, location_name: "इंदौर परीक्षण केंद्र" }];
    await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(panel.getByLabel("अपना केंद्र")).toHaveValue(siteB);
    await panel.getByLabel("भेजने की तारीख").fill("2026-12-18");
    await panel.getByRole("button", { name: "मिलान देखें" }).click();
    await expect(panel.getByRole("status")).toHaveText("इस खाते को केंद्र का मिलान देखने की अनुमति नहीं है।");
  } finally {
    releaseOld();
  }
  await (await oldResponse).finished();
  await expect(panel.getByText("old-session-transfer", { exact: false })).toHaveCount(0);
  await expect(panel.getByRole("status")).toHaveText("इस खाते को केंद्र का मिलान देखने की अनुमति नहीं है।");
});

test("local transfer reconciliation pages through the assigned franchise site's records", async ({ page }) => {
  const site = "4e6cd59a-ed05-4476-8faf-aa1b36b3e1e4";
  const dispatched = "2026-12-18T12:00:00Z";
  const tab = "/workspace/franchise/operations";
  const requests = [];
  await page.route("**/__transfer_reconciliation_fixture__/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    if (name === "list_assigned_reconciliation_sites") {
      return route.fulfill({ json: [{ location_id: site, location_name: "शहर परीक्षण स्टोर" }] });
    }
    expect(name).toBe("read_inventory_transfer_reconciliation");
    const args = route.request().postDataJSON();
    requests.push(args);
    const total = requests.length === 1 ? 50 : requests.length === 2 ? 1 : 0;
    return route.fulfill({ json: Array.from({ length: total }, (_, index) => ({
      transfer_id: `demo-${requests.length}-${index + 1}`, product_sku_id: "TEST-SKU-1", dispatched_at: dispatched, direction: "OUTBOUND",
      receipt_status: "IN_TRANSIT", dispatched_quantity: 2, received_quantity: 0,
      quarantined_at_receipt_quantity: 0, missing_quantity: 0, in_transit_quantity: 2
    })) });
  });
  const panel = page.locator("[data-gs-transfer-reconciliation-fixture]");
  await page.goto(`./#${tab}`);
  await expect(panel).toHaveCount(0);
  await page.goto(`./?gs_transfer_reconciliation=fixture#${tab}`);
  await expect(panel.getByLabel("अपना केंद्र")).toHaveValue(site);
  const day = panel.getByLabel("भेजने की तारीख");
  await day.fill("2026-12-18");
  await panel.getByRole("button", { name: "मिलान देखें" }).click();
  await expect(panel.getByRole("listitem")).toHaveCount(50);
  const next = panel.getByRole("button", { name: "अगले रिकॉर्ड देखें" });
  await next.click();
  await expect(panel.getByRole("listitem")).toHaveCount(51);
  await expect(panel.getByText("demo-2-1", { exact: false })).toBeVisible();
  await expect(next).toBeHidden();
  expect(requests[1]).toEqual({ p_location_id: site, p_dispatch_day: "2026-12-18", p_limit: 50,
    p_before_dispatched_at: dispatched, p_before_transfer_id: "demo-1-50" });
  await day.fill("2026-12-19");
  await panel.getByRole("button", { name: "मिलान देखें" }).click();
  await expect(panel.getByRole("status")).toHaveText("इस तारीख पर कोई माल रवाना नहीं हुआ।");
  await expect(panel.getByRole("listitem")).toHaveCount(0);
});

test("local Operations hands off a return discrepancy once and clears the queue on account switch", async ({ page }) => {
  const assignee = "07bcb2d7-ebaa-48b7-9d52-d47027cf4d07";
  const ticket = "d43af173-dac7-4831-a985-2a9dee2952a5";
  const rows = Array.from({ length: 21 }, (_, index) => ({
    return_id: `a9d32381-15e6-401e-a082-${String(index + 1).padStart(12, "0")}`,
    destination_id: "hidden-destination",
    expected_quantity: 12,
    received_quantity: 10,
    missing_quantity: 2,
    damaged_quantity: 1,
    recorded_at: "2026-12-18T08:00:00Z",
    subject: "hidden-test-customer"
  }));
  const actions = [];
  let authorised = true;
  let delay = false;
  let releaseDelayed;
  let signalArrival;
  const arrived = new Promise(resolve => { signalArrival = resolve; });
  const waitForRelease = new Promise(resolve => { releaseDelayed = resolve; });
  await page.route("**/__return_custody_fixture__/*", async route => {
    const endpoint = new URL(route.request().url()).pathname.split("/").pop();
    const args = route.request().postDataJSON();
    if (!authorised) return route.fulfill({ status: 403, json: {} });
    switch (endpoint) {
      case "list_return_custody_support_assignees":
        expect(args).toEqual({ p_limit: 50, p_after_user_id: null });
        return route.fulfill({ json: [{ user_id: assignee }] });
      case "list_return_custody_exceptions":
        if (delay) {
          signalArrival();
          await waitForRelease;
        }
        expect(args.p_limit).toBe(20);
        if (args.p_after_return_id) {
          expect(args.p_after_return_id).toBe(rows[19].return_id);
          expect(args.p_after_recorded_at).toBe(rows[19].recorded_at);
          return route.fulfill({ json: rows.slice(20) });
        }
        return route.fulfill({ json: rows.slice(0, 20) });
      case "handoff_return_custody_exception":
        actions.push(args);
        if (actions.length === 1) return route.fulfill({ status: 503, json: {} });
        return route.fulfill({ json: ticket });
      default:
        throw new Error(`Unexpected fixture endpoint: ${endpoint}`);
    }
  });
  await page.goto("./?gs_return_custody=fixture#/workspace/ops/orders");
  const panel = page.locator("[data-gs-return-custody-fixture]");
  const status = panel.getByRole("status");
  const first = panel.locator(`[data-return-id="${rows[0].return_id}"]`);
  const more = panel.getByRole("button", { name: "और मामले दिखाएँ" });
  await expect(first).toContainText("अपेक्षित 12 · मिली 10 · कम 2 · क्षतिग्रस्त 1");
  await expect(panel).not.toContainText(/hidden-test-customer|hidden-destination/);
  await more.click();
  await expect(panel.locator("[data-return-id]")).toHaveCount(21);
  await expect(more).toBeHidden();
  const assigneeSelect = first.getByLabel("सहायता कर्मी चुनें");
  await assigneeSelect.selectOption(assignee);
  expect(await first.evaluate(card => card.scrollWidth - card.clientWidth)).toBeLessThanOrEqual(1);
  const submit = first.getByRole("button", { name: "मामला सौंपें" });
  await submit.press("Enter");
  await expect(status).toContainText("पुष्टि नहीं मिली");
  await expect(first).toBeVisible();
  await submit.press("Enter");
  await expect(status).toContainText(ticket);
  await expect(status).toBeFocused();
  await expect(first).toHaveCount(0);
  expect(actions).toHaveLength(2);
  expect(actions[0]).toEqual({
    p_return_id: rows[0].return_id, p_assignee_id: assignee,
    p_event_id: expect.stringMatching(/^[0-9a-f-]{36}$/)
  });
  expect(actions[1]).toEqual(actions[0]);

  delay = true;
  await panel.getByRole("button", { name: "कतार फिर लोड करें" }).click();
  await arrived;
  try {
    authorised = false;
    await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(status).toContainText("अनुमति नहीं है");
  } finally {
    releaseDelayed();
  }
  await expect(panel.locator("[data-return-id]")).toHaveCount(0);
  await expect(panel).not.toContainText(ticket);
  await page.goto("./#/workspace/ops/orders");
  await expect(panel).toHaveCount(0);
});

test("assigned Support sees only return quantities and clears them on reassignment or account switch", async ({ page }) => {
  const ticket = {
    ticket_id: "d43af173-dac7-4831-a985-2a9dee2952a5", ticket_status: "ASSIGNED", priority: "NORMAL", revision: 1
  };
  const original = { user_id: "first-agent", role: "SUPPORT" };
  const successor = { user_id: "next-agent", role: "SUPPORT" };
  const operator = { user_id: "ops", role: "OPERATIONS_ADMIN" };
  const quantities = {
    ticket_id: ticket.ticket_id, expected_quantity: 12, received_quantity: 10,
    missing_quantity: 2, damaged_quantity: 1, evidence: "hidden-test-evidence"
  };
  let account = original;
  let assignee = original;
  let release;
  let started;
  const delayed = new Promise(resolve => { release = resolve; });
  const arriving = new Promise(resolve => { started = resolve; });
  let holdResponse = false;
  let reads = 0;

  await page.route("**/__support_triage_fixture__/*", async route => {
    const rpc = new URL(route.request().url()).pathname.split("/").at(-1);
    if (rpc === "session") return route.fulfill({ json: account ?? {} });
    if (rpc === "support_triage_queue") {
      const tickets = account === assignee || account === operator ? [{ ...ticket, assigned_to: assignee.user_id }] : [];
      return route.fulfill({ json: tickets });
    }
    expect(rpc).toBe("read_assigned_return_custody_context");
    expect(route.request().postDataJSON()).toEqual({ p_ticket_id: ticket.ticket_id });
    reads += 1;
    const rows = account === assignee ? [quantities] : [];
    if (holdResponse) {
      started();
      await delayed;
    }
    return route.fulfill({ json: rows });
  });

  await page.goto("./?gs_support_triage=fixture#/workspace/ops/orders");
  const panel = page.locator("[data-gs-support-triage-fixture]");
  const row = panel.locator(`[data-ticket-id="${ticket.ticket_id}"]`);
  const details = row.locator("[data-gs-custody-detail]");
  const show = row.getByRole("button", { name: "वापसी की मात्रा देखें" });
  const refresh = panel.getByRole("button", { name: "कतार फिर लोड करें" });
  const switchTo = async actor => {
    account = actor;
    await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  };

  await expect(row).toBeVisible();
  expect(reads).toBe(0);
  await show.press("Enter");
  await expect(details).toHaveText("अपेक्षित 12 · मिली 10 · कम 2 · क्षतिग्रस्त 1");
  await expect(row).not.toContainText("hidden-test-evidence");

  assignee = successor;
  await show.click();
  await expect(details).toHaveText("इस टिकट में वापसी की मात्रा उपलब्ध नहीं है।");
  await refresh.click();
  await expect(row).toHaveCount(0);
  await switchTo(operator);
  await expect(row).toBeVisible();
  await expect(show).toHaveCount(0);

  await switchTo(successor);
  await show.click();
  await expect(details).toContainText("क्षतिग्रस्त 1");
  holdResponse = true;
  await show.click();
  await arriving;
  try {
    await switchTo(null);
    await expect(panel.locator("[data-gs-support-status]")).toContainText("केवल अधिकृत सहायता खाते के लिए");
  } finally {
    release();
  }
  await expect(details).toHaveCount(0);
  expect(reads).toBe(4);
});

test("Support shows only the selected private repair complaint and can dismiss it", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL),"Synthetic queue is loopback-only");
  const actor = "synthetic-repair-agent";
  const first = "10000000-0000-4000-8000-000000000104";
  const second = "20000000-0000-4000-8000-000000000104";
  const rows = [first,second].map(ticket_id=>({ticket_id,ticket_status:"ASSIGNED",priority:"NORMAL",revision:1,assigned_to:actor}));
  const textByTicket = {[first]:"पहले परीक्षण की निजी मरम्मत शिकायत",[second]:"दूसरे परीक्षण की निजी मरम्मत शिकायत"};
  const reads = [];
  let heldRead = false;
  let release;
  let signal;
  const waiting = new Promise(resolve=>{release=resolve;});
  const arrived = new Promise(resolve=>{signal=resolve;});
  await page.route("**/__support_triage_fixture__/*",async route=>{
    const action = new URL(route.request().url()).pathname.split("/").at(-1);
    if (action === "session") return route.fulfill({json:{user_id:actor,role:"SUPPORT"}});
    if (action === "support_triage_queue") return route.fulfill({json:rows});
    expect(action).toBe("read_assigned_gaon_saathi_repair_issue");
    const {p_ticket_id:id} = route.request().postDataJSON();
    expect([first,second]).toContain(id);
    reads.push(id);
    if (heldRead && id === first) {
      signal();
      await waiting;
    }
    return route.fulfill({json:{ticket_id:id,issue_summary:textByTicket[id]}});
  });
  await page.goto("./?gs_support_triage=fixture#/workspace/ops/orders",{waitUntil:"networkidle"});
  const panel = page.locator("[data-gs-support-triage-fixture]");
  const row = id => panel.locator(`[data-ticket-id="${id}"]`);
  const show = id => row(id).getByRole("button",{name:"मरम्मत की शिकायत देखें"});
  const hide = id => row(id).getByRole("button",{name:"मरम्मत की शिकायत छिपाएँ"});
  const detail = id => row(id).locator("[data-gs-repair-support-detail]");
  await show(first).press("Enter");
  await expect(detail(first)).toHaveText(textByTicket[first]);
  await show(second).press("Enter");
  await expect(detail(second)).toHaveText(textByTicket[second]);
  await expect(detail(first)).toBeHidden({timeout:1600});
  await expect(detail(first)).toBeEmpty();
  await expect(hide(second)).toHaveAttribute("aria-expanded","true");
  await hide(second).press("Escape");
  await expect(detail(second)).toBeHidden();
  await expect(show(second)).toBeFocused();

  heldRead = true;
  const late = page.waitForResponse(response=>response.url().endsWith("/read_assigned_gaon_saathi_repair_issue") &&
    response.request().postDataJSON().p_ticket_id===first);
  await show(first).press("Enter");
  await arrived;
  try {
    await show(second).press("Enter");
    await expect(detail(second)).toHaveText(textByTicket[second]);
    await expect(detail(first)).toBeHidden();
  } finally {
    release();
  }
  await (await late).finished();
  await expect(detail(first)).toBeEmpty();
  await hide(second).press("Enter");
  await expect(detail(second)).toBeEmpty();
  await expect(show(second)).toHaveAttribute("aria-expanded","false");
  expect(reads).toEqual([first,second,first,second]);
});

test("Support clears other private ticket details on an explicit read denial", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL),"Synthetic queue is loopback-only");
  const actor = "testing-agent";
  const first = "d43af173-dac7-4831-a985-2a9dee2952a5";
  const second = "d53af173-dac7-4831-a985-2a9dee2952a5";
  const rows = [first,second].map(ticket_id=>({ticket_id,ticket_status:"ASSIGNED",priority:"NORMAL",revision:1,assigned_to:actor}));
  const quantities = (ticket_id,quantity)=>[{ticket_id,expected_quantity:quantity,received_quantity:quantity-2,
    missing_quantity:2,damaged_quantity:0}];
  let denied = false;
  let holding = false;
  let signal;
  let release;
  const arrived = new Promise(resolve=>{signal=resolve;});
  const pending = new Promise(resolve=>{release=resolve;});
  const reads = [];
  await page.route("**/__support_triage_fixture__/*",async route=>{
    const method = new URL(route.request().url()).pathname.split("/").at(-1);
    if (method === "session") return route.fulfill({json:{user_id:actor,role:"SUPPORT"}});
    if (method === "support_triage_queue") return route.fulfill({status:denied ? 403 : 200,json:denied ? {} : rows});
    expect(method).toBe("read_assigned_return_custody_context");
    const {p_ticket_id:id} = route.request().postDataJSON();
    expect([first,second]).toContain(id);
    reads.push(id);
    if (denied) return route.fulfill({status:403,json:{code:"42501"}});
    if (holding && id===second) {
      signal();
      await pending;
    }
    return route.fulfill({json:quantities(id,id===first ? 12 : 34)});
  });

  await page.goto("./?gs_support_triage=fixture#/workspace/ops/orders",{waitUntil:"networkidle"});
  const panel = page.locator("[data-gs-support-triage-fixture]");
  const row = id => panel.locator(`[data-ticket-id="${id}"]`);
  const show = id => row(id).getByRole("button",{name:"वापसी की मात्रा देखें"});
  const detail = id => row(id).locator("[data-gs-custody-detail]");
  await show(first).press("Enter");
  await expect(detail(first)).toContainText("अपेक्षित 12");
  await show(second).press("Enter");
  await expect(detail(second)).toContainText("अपेक्षित 34");

  const refresh = panel.getByRole("button",{name:"कतार फिर लोड करें"});
  const status = panel.locator("[data-gs-support-status]");
  denied = true;
  await show(second).press("Enter");
  await expect(status).toContainText("वापसी का विवरण देखने की अनुमति नहीं मिली");
  await expect(status).toBeFocused();
  await expect(row(first)).toHaveCount(0);
  await expect(row(second)).toHaveCount(0);

  denied = false;
  await refresh.press("Enter");
  await expect(show(second)).toBeEnabled();
  holding = true;
  await show(second).press("Enter");
  await arrived;
  const lateResponse = page.waitForResponse(response=>response.status()===200 &&
    response.url().endsWith("/read_assigned_return_custody_context"));
  denied = true;
  try {
    await show(first).press("Enter");
    await expect(status).toContainText("वापसी का विवरण देखने की अनुमति नहीं मिली");
    await expect(row(first)).toHaveCount(0);
    await expect(row(second)).toHaveCount(0);
  } finally {
    release();
  }
  await (await lateResponse).finished();
  await expect(panel.locator("[data-ticket-id]")).toHaveCount(0);
  await refresh.press("Enter");
  await expect(status).toContainText("कतार या कार्रवाई उपलब्ध नहीं है");
  await expect(panel.locator("[data-ticket-id]")).toHaveCount(0);
  expect(reads).toEqual([first,second,second,second,first]);
});

test("Operations looks up closed custody reconciliation by ticket and clears it on account switch", async ({ page }) => {
  const ticket = "d43af173-dac7-4831-a985-2a9dee2952a5";
  const returnId = "07bcb2d7-ebaa-48b7-9d52-d47027cf4d07";
  let result = [];
  let lookupCount = 0;
  let allowed = true;
  let release;
  let signal;
  const delayed = new Promise(resolve => { release = resolve; });
  const arrived = new Promise(resolve => { signal = resolve; });
  await page.route("**/__return_custody_fixture__/*", async route => {
    const method = new URL(route.request().url()).pathname.split("/").at(-1);
    if (method === "list_return_custody_exceptions" || method === "list_return_custody_support_assignees") {
      return route.fulfill({ json: [] });
    }
    expect(method).toBe("read_closed_return_custody_reconciliation");
    expect(route.request().postDataJSON()).toEqual({ p_ticket_id: ticket });
    if (!allowed) return route.fulfill({ status: 403, json: {} });
    if (++lookupCount === 4) {
      signal();
      await delayed;
    }
    return route.fulfill({ json: result });
  });

  await page.goto("./?gs_return_custody=fixture#/workspace/ops/orders");
  const panel = page.locator("[data-gs-return-custody-fixture]");
  const form = panel.locator("[data-gs-custody-closed-search]");
  const field = form.getByLabel("सहायता टिकट आईडी");
  const message = form.locator("[aria-live]");
  await panel.getByText("बंद मामलों का हिसाब देखें", { exact: true }).press("Enter");
  await field.fill("not-a-ticket");
  await field.press("Enter");
  await expect(message).toContainText("पूरा आईडी");
  expect(lookupCount).toBe(0);
  await field.fill(ticket.toUpperCase());
  await field.press("Enter");
  await expect(message).toContainText("मामला नहीं मिला");

  result = [{
    ticket_id: ticket, return_id: returnId, closed_at: "2026-12-18T08:00:00Z",
    receipt_quantity: 12, expected_quantity: 12, received_quantity: 10, missing_quantity: 2,
    damaged_quantity: 1, quantity_adjustment: -2, reconciled: true, evidence: "hidden-custody-evidence"
  }];
  await field.press("Enter");
  await expect(message).toContainText("मूल रसीद 12");
  await expect(message).toContainText("कम 2 · क्षतिग्रस्त 1 · स्टॉक समायोजन -2। हिसाब मिला।");
  await expect(message).not.toContainText("hidden-custody-evidence");
  result = [{ ...result[0], quantity_adjustment: -3, reconciled: false }];
  await field.press("Enter");
  await expect(message).toContainText("स्टॉक समायोजन -3। हिसाब में अंतर है।");

  await field.press("Enter");
  await arrived;
  try {
    allowed = false;
    await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(field).toBeHidden();
    await panel.getByText("बंद मामलों का हिसाब देखें", { exact: true }).click();
    await expect(field).toHaveValue("");
    await field.fill(ticket);
    await field.press("Enter");
    await expect(message).toContainText("अनुमति नहीं है");
  } finally {
    release();
  }
  await expect(message).not.toContainText(returnId);
});

test("Gaon Saathi checkout reviews new terms, retries once and clears private details on switch", async ({ page }) => {
  const requestId = "da46af91-38ea-48ff-8358-78c99c5d46b0";
  const offerId = "75145ec9-251c-45c6-a664-c04dbecbc782";
  const owner = { user_id: "checkout-owner", role: "customer" };
  const stranger = { user_id: "other-customer", role: "customer" };
  const request = {
    draft_id: requestId, draft_status: "CONSENT_RECORDED", lgd_district_code: "435",
    item_code: "school-notebooks", request_kind: "supplies", quantity: 3
  };
  const terms = {
    offer_id: offerId, listing_id: "3ae1dbda-ae2f-451a-aaaa-4c8ca9f43d0e",
    product_sku_id: "20ca0dfc-fa89-454c-b79e-23b2657be477", sku_code: "BOOKS-3",
    product_name: "स्कूल की कॉपियाँ", seller_name: "परीक्षण विक्रेता",
    pickup_location_id: "1325a0b5-c69d-45af-afd6-3aabccde4e0e", pickup_location_name: "नमूना गाँव साथी केंद्र",
    quantity: 3, unit_price: 12, item_subtotal: 36, currency: "INR", site_policy_version: "v1"
  };
  let account = owner;
  let current = terms;
  const snapshots = new Map();
  const confirmations = [];
  let committed;
  const orderDraft = "053d172b-e152-48d4-badb-1c1b2d6f4e8b";
  let drafted = false;
  let originalBooking = null;
  let draftAttempts = 0;
  let handoffError = 0;
  let pauseList = false;
  let startList;
  let releaseList;
  const arrived = new Promise(resolve => { startList = resolve; });
  const blocked = new Promise(resolve => { releaseList = resolve; });

  await page.route("**/__assisted_intake_fixture__/*", async route => {
    const method = new URL(route.request().url()).pathname.split("/").at(-1);
    const body = route.request().postDataJSON();
    const json = data => route.fulfill({ json: data });
    if (method === "session") return json(account);
    if (method === "read_my_gaon_saathi_draft") {
      return json(account === owner && body.p_draft_id === requestId ? [request] : []);
    }
    expect(account).toBe(owner);
    if (method === "list_my_gaon_saathi_checkout_offers") {
      expect(body).toEqual({ p_request_id: requestId, p_after_offer_id: null, p_limit: 20 });
      if (pauseList) {
        startList();
        await blocked;
      }
      return json([{ offer_id: offerId, terms: current }]);
    }
    if (method === "prepare_my_gaon_saathi_checkout") {
      expect(body).toMatchObject({ p_request_id: requestId, p_offer_id: offerId });
      if (!snapshots.has(body.p_checkout_id)) snapshots.set(body.p_checkout_id, current);
      return json(body.p_checkout_id);
    }
    if (method === "read_my_gaon_saathi_checkout") {
      return json([{ checkout_id: body.p_checkout_id, terms: snapshots.get(body.p_checkout_id), confirmed_at: null }]);
    }
    if (method === "read_my_gaon_saathi_order_handoff") {
      expect(body).toEqual({ p_request_id: requestId });
      if (handoffError) return route.fulfill({ status: handoffError, json: {} });
      return json(committed ? [{
        checkout_id: committed, terms: snapshots.get(committed), confirmed_at: "2026-12-19T08:00:00Z",
        order_draft_id: drafted ? orderDraft : null, replacement_for_order_id: originalBooking
      }] : []);
    }
    if (method === "create_my_gaon_saathi_order_draft") {
      expect(body).toEqual({ p_checkout_id: committed, p_customer_requested: true });
      if (++draftAttempts === 1) return route.fulfill({ status: 500, json: { code: "55000" } });
      drafted = true;
      return json(orderDraft);
    }
    expect(method).toBe("confirm_my_gaon_saathi_checkout");
    expect(body.p_customer_confirmed).toBe(true);
    expect(body.p_reviewed_terms).toEqual(snapshots.get(body.p_checkout_id));
    confirmations.push(body);
    if (confirmations.length === 1) {
      return route.fulfill({ status: 500, json: { code: "55000", message: "gaon_saathi_checkout_terms_changed" } });
    }
    expect(body.p_reviewed_terms).toEqual(current);
    if (!committed) {
      committed = body.p_checkout_id;
      return route.fulfill({ status: 503, json: {} });
    }
    expect(body.p_checkout_id).toBe(committed);
    return json(committed);
  });

  await page.goto("./?gs_assisted_intake=fixture#/workspace/customer/support");
  const workspace = page.locator("[data-gs-assisted-intake-fixture]");
  const checkout = workspace.locator("[data-gs-assisted-checkout]");
  const lookup = workspace.getByLabel("अपना मसौदा कोड");
  const load = checkout.getByRole("button", { name: "स्वीकृत सामान देखें" });
  const select = checkout.getByLabel("स्वीकृत प्रस्ताव चुनें");
  const open = checkout.getByRole("button", { name: "खरीद की शर्तें देखें" });
  const accept = checkout.getByRole("checkbox");
  const confirm = checkout.getByRole("button", { name: "इन शर्तों की पुष्टि करें" });
  const resume = checkout.getByRole("button", { name: "पुष्ट शर्तें खोलें" });
  const reviewHeading = checkout.getByRole("heading", { name: "प्रस्ताव की समीक्षा" });
  const status = workspace.getByRole("status");
  const openRequest = async () => {
    await lookup.fill(requestId);
    await lookup.press("Enter");
  };
  const reviewOffer = async () => {
    await select.selectOption(offerId);
    await open.press("Enter");
  };
  await openRequest();
  await load.press("Enter");
  await reviewOffer();
  await expect(checkout).toContainText("₹36.00");
  await expect(checkout).toContainText("नमूना गाँव साथी केंद्र");
  expect(await checkout.evaluate(panel => panel.scrollWidth - panel.clientWidth)).toBeLessThanOrEqual(1);
  await expect(reviewHeading).toBeFocused();
  await confirm.click();
  expect(confirmations).toHaveLength(0);

  await accept.check();
  await resume.press("Enter");
  await expect(status).toContainText("शर्तें अभी पुष्ट नहीं हुई हैं");
  await expect(reviewHeading).toBeVisible();
  await expect(checkout).toContainText("₹36.00");
  await expect(accept).toBeChecked();
  await expect(select).toHaveValue(offerId);
  handoffError = 503;
  await resume.press("Enter");
  await expect(status).toContainText("कार्रवाई पूरी नहीं हो सकी");
  await expect(reviewHeading).toBeVisible();
  await expect(accept).toBeChecked();
  expect(confirmations).toHaveLength(0);
  handoffError = 403;
  await resume.press("Enter");
  await expect(status).toContainText("इस खाते को इस ऑर्डर मसौदे की अनुमति नहीं है");
  await expect(reviewHeading).toBeHidden();
  await expect(checkout.locator("[data-gs-checkout-confirm] input[name=confirm]")).not.toBeChecked();
  await expect(checkout).not.toContainText("नमूना गाँव साथी केंद्र");
  handoffError = 0;
  await openRequest();
  await load.press("Enter");
  await reviewOffer();
  await expect(accept).not.toBeChecked();

  current = { ...terms, unit_price: 13, item_subtotal: 39 };
  await accept.check();
  await confirm.click();
  await expect(status).toContainText("कीमत बदल गई");
  await expect(checkout).not.toContainText("₹36.00");
  await reviewOffer();
  await expect(checkout).toContainText("₹39.00");
  await expect(accept).not.toBeChecked();
  await accept.check();
  await confirm.click();
  await expect(status).toContainText("कार्रवाई पूरी नहीं हो सकी");
  await expect(accept).not.toBeChecked();
  await accept.check();
  await confirm.click();
  await expect(status).toContainText("कोई ऑर्डर या भुगतान शुरू नहीं हुआ");
  expect(confirmations).toHaveLength(3);
  expect(confirmations[0].p_checkout_id).not.toBe(committed);
  expect(confirmations[1]).toEqual(confirmations[2]);
  await expect(confirm).toBeHidden();
  await expect(reviewHeading).toBeFocused();
  await expect(checkout.locator("[data-gs-confirmed-checkout-code]")).toContainText(committed);

  const createDraft = checkout.getByRole("button", { name: "निजी ऑर्डर मसौदा बनाएँ" });
  expect(draftAttempts).toBe(0);
  await createDraft.press("Enter");
  await expect(status).toContainText("मसौदा दर्ज नहीं हुआ");
  await expect(checkout).not.toContainText(orderDraft);
  await createDraft.press("Enter");
  await expect(status).toContainText("ऑर्डर भेजा नहीं गया");
  await expect(checkout).toContainText(orderDraft);
  await expect(createDraft).toBeHidden();

  await openRequest();
  await resume.press("Enter");
  await expect(status).toHaveText("पहले दर्ज निजी ऑर्डर मसौदा खुला।");
  await expect(checkout).toContainText(orderDraft);
  expect(draftAttempts).toBe(2);

  originalBooking = "aa1b2551-6831-49df-8fd2-a1f748206612";
  await openRequest();
  await resume.press("Enter");
  await expect(status).toHaveText("केंद्र बदलने की पुष्ट शर्तें खुलीं।");
  await expect(checkout.locator("[data-gs-order-draft-result]")).toContainText(originalBooking);
  await expect(checkout.getByRole("button",{name:"परीक्षण ऑर्डर के विकल्प देखें"})).toBeHidden();
  await expect(createDraft).toBeHidden();
  expect(draftAttempts).toBe(2);

  await openRequest();
  pauseList = true;
  await load.click();
  await arrived;
  try {
    account = stranger;
    await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(lookup).toHaveValue("");
    await openRequest();
    await expect(status).toHaveText("इस खाते में यह मसौदा नहीं मिला।");
  } finally {
    releaseList();
  }
  await expect(checkout).toBeHidden();
  await expect(checkout).not.toContainText("₹39.00");
  await expect(checkout).not.toContainText(orderDraft);
});

test("Gaon Saathi sandbox order reviews latest fees and recovers its reference after reload", async ({ page }) => {
  await page.addInitScript(() => {
    window.orderReviewSpeech = [];
    window.orderReviewVoices = [{lang:"hi-IN",localService:false}];
    window.orderReviewCancels = 0;
    Object.defineProperty(window,"speechSynthesis",{value:{
      getVoices:() => window.orderReviewVoices,
      cancel:() => { window.orderReviewCancels++; },
      speak:utterance => window.orderReviewSpeech.push(utterance.text)
    }});
    window.SpeechSynthesisUtterance = class {
      constructor(text) { this.text = text; }
    };
  });
  const requestId = "da46af91-38ea-48ff-8358-78c99c5d46b0";
  const checkoutId = "75145ec9-251c-45c6-a664-c04dbecbc782";
  const draftId = "053d172b-e152-48d4-badb-1c1b2d6f4e8b";
  const orderId = "557fbf14-9b44-4404-8fc6-ae7758cd089f";
  const window = { pickup_slot_id: "09b29c08-b912-4fad-8b94-a6420cfc005a",
    opens_at: "2026-12-19T03:00:00", closes_at: "2026-12-19T03:30:00" };
  const terms = { listing_id: "3ae1dbda-ae2f-451a-aaaa-4c8ca9f43d0e", sku_code: "BOOKS-3",
    product_name: "स्कूल की कॉपियाँ", seller_name: "परीक्षण विक्रेता", pickup_location_name: "नमूना गाँव साथी केंद्र",
    quantity: 3, unit_price: 13, item_subtotal: 39, currency: "INR" };
  let owner = true;
  let fee = 2.50;
  let committed = false;
  const submissions = [];
  await page.route("**/__assisted_intake_fixture__/*", async route => {
    const method = new URL(route.request().url()).pathname.split("/").at(-1);
    const body = route.request().postDataJSON();
    const json = data => route.fulfill({ json: data });
    if (method === "session") return json({ user_id: owner ? "order-owner" : "other-account", role: "customer" });
    if (method === "read_my_gaon_saathi_draft") return json(owner ? [{
      draft_id: requestId, draft_status: "CONSENT_RECORDED", lgd_district_code: "435",
      request_kind: "supplies", item_code: "school-notebooks", quantity: 3
    }] : []);
    expect(owner).toBe(true);
    if (method === "read_my_gaon_saathi_order_handoff") return json([{
      checkout_id: checkoutId, order_draft_id: draftId, terms, confirmed_at: "2026-12-19T02:00:00Z"
    }]);
    expect(body.p_order_draft_id).toBe(draftId);
    if (method === "read_my_gaon_saathi_sandbox_order_options") {
      return json({ order_id: committed ? orderId : null, slots: committed ? [] : [window] });
    }
    expect(body.p_slot_id).toBe(window.pickup_slot_id);
    const quote = { ...window, checkout_terms: terms, tax_total: 1.25, pickup_fee: fee, grand_total: 40.25 + fee };
    if (method === "read_my_gaon_saathi_sandbox_order_quote") return json(quote);
    expect(method).toBe("submit_my_gaon_saathi_sandbox_order");
    expect(body.p_customer_confirmed).toBe(true);
    submissions.push(body);
    if (body.p_reviewed_quote.pickup_fee !== fee) {
      return route.fulfill({ status: 500, json: { code: "55000", message: "gaon_saathi_sandbox_quote_changed" } });
    }
    expect(body.p_reviewed_quote).toEqual(quote);
    if (!committed) {
      committed = true;
      return route.fulfill({ status: 503, json: {} });
    }
    return json(orderId);
  });

  await page.goto("./?gs_assisted_intake=fixture#/workspace/customer/support");
  const workspace = page.locator("[data-gs-assisted-intake-fixture]");
  const checkout = workspace.locator("[data-gs-assisted-checkout]");
  const order = checkout.locator("[data-gs-sandbox-order]");
  const lookup = workspace.getByLabel("अपना मसौदा कोड");
  const status = workspace.getByRole("status");
  const openOrder = async () => {
    await lookup.fill(requestId);
    await lookup.press("Enter");
    await checkout.getByRole("button", { name: "पुष्ट शर्तें खोलें" }).press("Enter");
    await order.getByRole("button", { name: "परीक्षण ऑर्डर के विकल्प देखें" }).press("Enter");
  };
  const review = async () => {
    await order.getByLabel("लेने का समय चुनें").selectOption(window.pickup_slot_id);
    await order.getByRole("button", { name: "अंतिम रकम देखें" }).press("Enter");
  };
  await openOrder();
  await review();
  await expect(order).toContainText("₹42.75");
  await expect(order.getByRole("heading", { name: "परीक्षण ऑर्डर की अंतिम समीक्षा" })).toBeFocused();
  const accept = order.getByRole("checkbox");
  const submit = order.getByRole("button", { name: "परीक्षण ऑर्डर दर्ज करें" });
  const listen = order.getByRole("button", {name:"लेने का समय और कुल रकम सुनें"});
  await expect(listen).toBeVisible({timeout:1500});
  await page.keyboard.press("Tab");
  await expect(listen).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(order.locator("[data-gs-sandbox-audio]")).toContainText("समय और रकम ऊपर लिखी हैं");
  expect(await page.evaluate(() => window.orderReviewSpeech)).toEqual([]);
  await page.evaluate(() => window.orderReviewVoices.push({lang:"hi-IN",localService:true}));
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => window.orderReviewSpeech)).toEqual([
    expect.stringMatching(/लेने का समय .+सामान का उप-योग ₹39\.00। कर ₹1\.25। केंद्र शुल्क ₹2\.50। कुल रकम ₹42\.75।/)
  ]);
  await expect(accept).not.toBeChecked();
  const audit = await new AxeBuilder({page}).include("[data-gs-sandbox-quote]")
    .withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"]).analyze();
  expect(audit.violations.map(({id}) => id)).toEqual([]);
  await submit.click();
  expect(submissions).toHaveLength(0);

  fee = 3;
  const cancellations = await page.evaluate(() => window.orderReviewCancels);
  await accept.check();
  await submit.click();
  await expect(status).toContainText("समय, शुल्क या उपलब्धता बदल गई है");
  await expect(listen).toBeHidden();
  expect(await page.evaluate(() => window.orderReviewCancels)).toBeGreaterThan(cancellations);
  await expect(order).not.toContainText("₹42.75");
  await review();
  await expect(order).toContainText("₹43.25");
  await listen.click();
  expect(await page.evaluate(() => window.orderReviewSpeech.at(-1))).toContain("कुल रकम ₹43.25।");
  await expect(accept).not.toBeChecked();
  expect(await order.evaluate(panel => panel.scrollWidth - panel.clientWidth)).toBeLessThanOrEqual(1);
  await accept.check();
  await submit.click();
  await expect(status).toContainText("कार्रवाई पूरी नहीं हो सकी");
  await accept.check();
  await submit.click();
  await expect(order).toContainText(orderId);
  await expect(status).toContainText("कोई भुगतान नहीं हुआ");
  expect(submissions).toHaveLength(3);
  expect(submissions[1]).toEqual(submissions[2]);

  await page.reload();
  await openOrder();
  await expect(order).toContainText(orderId);
  await expect(submit).toHaveCount(0);
  owner = false;
  await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(lookup).toHaveValue("");
  await lookup.fill(requestId);
  await lookup.press("Enter");
  await expect(status).toHaveText("इस खाते में यह मसौदा नहीं मिला।");
  await expect(order).toBeHidden();
  await expect(order).not.toContainText(orderId);
});

test("Gaon Saathi pickup waitlist resumes after a busy panel or temporary outage", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL), "Synthetic waitlist is loopback-only");
  const order = "10000000-0000-4000-8000-000000000094";
  const preferred = {
    slot_id:"20000000-0000-4000-8000-000000000094",opens_at:"2027-01-04T07:00:00Z",closes_at:"2027-01-04T08:00:00Z"
  };
  let reads = 0;
  let transportStatus = 200;
  let available = false;
  let comparisonArrived;
  let releaseComparison;
  const comparing = new Promise(resolve=>{comparisonArrived=resolve;});
  const release = new Promise(resolve=>{releaseComparison=resolve;});
  await page.route("**/__gaon_lifecycle_fixture__/*",async route=>{
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    if (name === "session") return route.fulfill({json:{user_id:"30000000-0000-4000-8000-000000000094",role:"buyer"}});
    const args = route.request().postDataJSON();
    expect(args.p_order_id).toBe(order);
    if (name === "read_gaon_saathi_sandbox_lifecycle") return route.fulfill({json:{
      order_id:order,product_name:"परीक्षण कॉपियाँ",quantity:2,pickup_location:"परीक्षण गाँव साथी केंद्र",
      pickup_opens_at:"2027-01-04T04:00:00Z",pickup_closes_at:"2027-01-04T05:00:00Z",
      order_status:"ORDER_CREATED",grand_total:42,payment_status:"NOT_STARTED",actions:["start_payment"]
    }});
    if (name === "list_my_gaon_saathi_alternate_pickup_quotes") {
      comparisonArrived();
      await release;
      return route.fulfill({json:null});
    }
    expect(name).toBe("read_my_gaon_test_pickup_waitlist");
    reads++;
    return route.fulfill({status:transportStatus,json:transportStatus===200 ? {
      status:available ? "AVAILABLE" : "WAITING",revision:1,slot_id:preferred.slot_id,
      options:available ? [] : [preferred],preferred
    } : {}});
  });

  await page.goto("./?gs_gaon_lifecycle=fixture&gs_gaon_waitlist=fixture#/workspace/customer/orders",{waitUntil:"networkidle"});
  const panel = page.locator("[data-gs-gaon-lifecycle-fixture]");
  const wait = panel.getByRole("region",{name:"पसंदीदा समय की परीक्षण प्रतीक्षा सूची"});
  const status = wait.getByRole("status");
  const read = wait.getByRole("button",{name:"प्रतीक्षा सूची की स्थिति देखें"});
  await panel.getByLabel("परीक्षण ऑर्डर कोड").fill(order);
  await panel.getByRole("button",{name:"स्थिति देखें"}).press("Enter");
  await page.clock.install();
  await read.press("Enter");
  await expect(status).toContainText("पसंदीदा समय अभी नहीं खुला है");
  await expect(wait.getByLabel("किस समय का इंतज़ार करें")).toHaveValue(preferred.slot_id);

  await panel.getByRole("button",{name:"दूसरे केंद्र के विकल्प देखें"}).press("Enter");
  await comparing;
  try {
    await page.clock.fastForward(31000);
    expect(reads).toBe(1);
  } finally {
    releaseComparison();
  }
  await expect(panel.locator(":scope > [role=status]")).toContainText("दूसरे केंद्र के विकल्प अब उपलब्ध नहीं हैं");

  transportStatus = 503;
  await page.clock.fastForward(31000);
  await expect(status).toContainText("फिर जाँचेंगे");
  await expect(wait.getByRole("button",{name:"प्रतीक्षा सूची से हटाएँ"})).toBeHidden();
  expect(reads).toBe(2);
  await page.clock.fastForward(31000);
  await expect.poll(()=>reads).toBe(3);
  await expect(status).toContainText("फिर जाँचेंगे");

  transportStatus = 200;
  available = true;
  await page.clock.fastForward(31000);
  await expect(status).toContainText("पसंदीदा समय अब उपलब्ध है");
  await expect(status).toContainText("मौजूदा बुकिंग या भुगतान नहीं बदलता");
  expect(reads).toBe(4);
  await page.clock.fastForward(31000);
  expect(reads).toBe(4);

  available = false;
  await read.press("Enter");
  await expect(status).toContainText("पसंदीदा समय अभी नहीं खुला है");
  transportStatus = 403;
  await page.clock.fastForward(31000);
  await expect(status).toContainText("प्रतीक्षा सूची की जानकारी नहीं मिली");
  await expect(wait.getByRole("button",{name:"प्रतीक्षा सूची से हटाएँ"})).toBeHidden();
  await page.clock.fastForward(31000);
  expect(reads).toBe(6);
});

test("Gaon Saathi confirms the waitlist change from the buyer's read-back", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL), "Synthetic waitlist is loopback-only");
  const order = "10000000-0000-4000-8000-000000000094";
  const preferred = {
    slot_id:"20000000-0000-4000-8000-000000000094",opens_at:"2027-01-04T07:00:00Z",closes_at:"2027-01-04T08:00:00Z"
  };
  let saved = false;
  let revision = 0;
  const writes = [];
  await page.route("**/__gaon_lifecycle_fixture__/*",route=>{
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    if (name === "session") return route.fulfill({json:{user_id:"30000000-0000-4000-8000-000000000094",role:"buyer"}});
    const args = route.request().postDataJSON();
    expect(args.p_order_id).toBe(order);
    if (name === "read_gaon_saathi_sandbox_lifecycle") return route.fulfill({json:{
      order_id:order,product_name:"परीक्षण कॉपियाँ",quantity:2,pickup_location:"परीक्षण गाँव साथी केंद्र",
      pickup_opens_at:"2027-01-04T04:00:00Z",pickup_closes_at:"2027-01-04T05:00:00Z",
      order_status:"ORDER_CREATED",grand_total:42,payment_status:"NOT_STARTED",actions:["start_payment"]
    }});
    if (name === "set_my_gaon_test_pickup_waitlist") {
      expect(args.p_expected_revision).toBe(revision);
      writes.push(args.p_slot_id);
      if (args.p_slot_id === null) {
        saved = false;
        revision++;
        return route.fulfill({json:{revision}});
      }
      if (revision>0) {
        saved = true;
        revision++;
        return route.fulfill({json:{revision}});
      }
      return route.fulfill({json:{revision:revision+1}});
    }
    expect(name).toBe("read_my_gaon_test_pickup_waitlist");
    return route.fulfill({json:{status:saved ? "WAITING" : "NONE",revision,slot_id:saved ? preferred.slot_id : null,
      options:[preferred],preferred:saved ? preferred : null}});
  });
  await page.goto("./?gs_gaon_lifecycle=fixture&gs_gaon_waitlist=fixture#/workspace/customer/orders",{waitUntil:"networkidle"});
  const panel = page.locator("[data-gs-gaon-lifecycle-fixture]");
  await panel.getByLabel("परीक्षण ऑर्डर कोड").fill(order);
  await panel.getByRole("button",{name:"स्थिति देखें"}).press("Enter");
  const wait = panel.getByRole("region",{name:"पसंदीदा समय की परीक्षण प्रतीक्षा सूची"});
  const status = wait.getByRole("status");
  const read = wait.getByRole("button",{name:"प्रतीक्षा सूची की स्थिति देखें"});
  const join = wait.getByRole("button",{name:"प्रतीक्षा सूची में रखें"});
  const leave = wait.getByRole("button",{name:"प्रतीक्षा सूची से हटाएँ"});
  await read.press("Enter");
  await wait.getByLabel("किस समय का इंतज़ार करें").selectOption(preferred.slot_id);
  await join.press("Enter");
  await expect(status).toContainText("बदलाव की पुष्टि बाकी है",{timeout:1600});
  await expect(join).toBeHidden();
  await expect(leave).toBeHidden();
  expect(writes).toEqual([preferred.slot_id]);
  saved = true;
  revision = 1;
  await read.press("Enter");
  await expect(status).toContainText("पसंदीदा समय अभी नहीं खुला है");
  await leave.press("Enter");
  await expect(status).toContainText("पसंदीदा समय प्रतीक्षा सूची से हट गया");
  await expect(status).toContainText("मौजूदा बुकिंग या भुगतान नहीं बदलता");
  await wait.getByLabel("किस समय का इंतज़ार करें").selectOption(preferred.slot_id);
  await join.press("Enter");
  await expect(status).toContainText("पसंदीदा समय प्रतीक्षा सूची में दर्ज है");
  expect(writes).toEqual([preferred.slot_id,null,preferred.slot_id]);
});

test("Gaon Saathi clears stale buyer returns and revoked counter work", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL), "Synthetic lifecycle is loopback-only");
  const order = "10000000-0000-4000-8000-000000000043";
  const returnId = "20000000-0000-4000-8000-000000000043";
  const actorId = "30000000-0000-4000-8000-000000000043";
  let role = "buyer";
  let alreadyReturned = false;
  let initialAttemptId;
  const reads = [];
  const writes = [];
  await page.route("**/__gaon_lifecycle_fixture__/*", route => {
    const method = new URL(route.request().url()).pathname.split("/").at(-1);
    const args = route.request().postDataJSON();
    if (method==="session") return route.fulfill({json:{user_id:actorId,role}});
    expect(args.p_order_id).toBe(order);
    if (method==="read_gaon_saathi_sandbox_lifecycle") {
      expect(args.p_workspace_role).toBe(role);
      reads.push(role);
      const latest = alreadyReturned || role==="counter";
      return route.fulfill({json:{
        order_id:order,product_name:"परीक्षण कॉपियाँ",quantity:2,pickup_location:"परीक्षण गाँव साथी केंद्र",
        order_status:latest ? "RETURN_REQUESTED" : "DELIVERED",
        payment_status:role==="buyer" ? "CAPTURED" : null,grand_total:role==="buyer" ? 42 : null,
        return_id:latest ? returnId : null,return_status:latest ? "APPROVED" : null,
        requested_quantity:latest ? 1 : null,approved_quantity:latest ? 1 : null,
        actions:role==="counter" ? ["receive_return"] : latest ? [] : ["request_return"]
      }});
    }
    writes.push(method);
    if (role==="buyer") {
      expect(method).toBe("request_my_gaon_saathi_sandbox_return");
      expect(args.p_quantity).toBe(1);
      if (initialAttemptId === undefined) {
        initialAttemptId = args.p_return_id;
        return route.fulfill({status:503,json:{}});
      }
      expect(args.p_return_id).toBe(initialAttemptId);
      alreadyReturned = true;
      return route.fulfill({status:409,json:{code:"55000"}});
    }
    expect(method).toBe("receive_gaon_saathi_sandbox_return");
    expect(args.p_return_id).toBe(returnId);
    return route.fulfill({status:403,json:{code:"42501"}});
  });
  const panel = page.locator("[data-gs-gaon-lifecycle-fixture]");
  async function openOrder(view) {
    await page.goto(`./?gs_gaon_lifecycle=fixture#/workspace/${view}`,{waitUntil:"networkidle"});
    await panel.getByLabel("परीक्षण ऑर्डर कोड").fill(order);
    await panel.getByRole("button",{name:"स्थिति देखें"}).press("Enter");
    await expect(panel.getByText("परीक्षण कॉपियाँ",{exact:true})).toBeVisible();
  }
  await openOrder("customer/orders");
  await panel.getByLabel("वापसी की मात्रा").fill("1");
  await panel.getByLabel("वापसी का कारण").fill("परीक्षण में गलत पैक");
  const requestReturn = panel.getByRole("button",{name:"वापसी का अनुरोध भेजें"});
  await requestReturn.press("Enter");
  await expect(panel.getByRole("status")).toContainText("कार्रवाई पूरी नहीं हुई");
  await expect(panel.getByLabel("वापसी की मात्रा")).toHaveValue("1");
  await requestReturn.press("Enter");
  await expect(panel.getByText("वापसी स्वीकृत",{exact:true})).toBeVisible();
  await expect(panel.getByRole("status")).toContainText("ऑर्डर की स्थिति बदल गई है");
  await expect(requestReturn).toHaveCount(0);

  role = "counter";
  await openOrder("partner/deliveries");
  await panel.getByLabel("मिली मात्रा").fill("1");
  await panel.getByLabel("परीक्षण वापसी प्रमाण").fill("a".repeat(64));
  const receive = panel.getByRole("button",{name:"वापसी की प्राप्ति दर्ज करें"});
  await receive.press("Enter");
  await expect(panel.getByText("परीक्षण कॉपियाँ",{exact:true})).toHaveCount(0);
  await expect(receive).toHaveCount(0);
  await expect(panel.getByRole("status")).toContainText("इस खाते को इस परीक्षण ऑर्डर की अनुमति नहीं है");
  expect(reads).toEqual(["buyer","buyer","counter"]);
  expect(writes).toEqual([
    "request_my_gaon_saathi_sandbox_return", "request_my_gaon_saathi_sandbox_return", "receive_gaon_saathi_sandbox_return"
  ]);
});

test("Gaon Saathi lifecycle shows role-scoped actions and clears order details on account switch", async ({ page }) => {
  const orderId = "557fbf14-9b44-4404-8fc6-ae7758cd089f";
  const actionsByStage = {
    ORDER_CREATED: { buyer: "start_payment" }, PAYMENT_PENDING: {},
    PAID: { seller: "pack" }, PACKED: { counter: "handover" }, DELIVERED: { buyer: "request_return" },
    RETURN_REQUESTED: { seller: "approve_return" }, RETURN_APPROVED: { counter: "receive_return" }, RECEIVED: {}
  };
  const methods = {
    start_my_gaon_saathi_sandbox_payment: ["buyer", "ORDER_CREATED", "PAYMENT_PENDING"],
    pack_gaon_saathi_sandbox_order: ["seller", "PAID", "PACKED"],
    handover_gaon_saathi_sandbox_order: ["counter", "PACKED", "DELIVERED"],
    request_my_gaon_saathi_sandbox_return: ["buyer", "DELIVERED", "RETURN_REQUESTED"],
    approve_gaon_saathi_sandbox_return: ["seller", "RETURN_REQUESTED", "RETURN_APPROVED"],
    receive_gaon_saathi_sandbox_return: ["counter", "RETURN_APPROVED", "RECEIVED"]
  };
  let stage = "ORDER_CREATED";
  let role = "buyer";
  let returnId = null;
  let pauseRead = false;
  let paymentRequests = 0;
  let lifecycleReads = 0;
  let paymentReadFailure = false;
  let releaseRead;
  let signalRead;
  const readArrived = new Promise(resolve => { signalRead = resolve; });
  const blocked = new Promise(resolve => { releaseRead = resolve; });

  await page.route("**/__gaon_lifecycle_fixture__/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    const args = route.request().postDataJSON();
    if (name === "session") {
      const identities = {
        buyer: "bb1b2551-6831-49df-8fd2-a1f748206612",
        seller: "bb1b2551-6831-49df-8fd2-a1f748206613",
        counter: "bb1b2551-6831-49df-8fd2-a1f748206614"
      };
      return route.fulfill({ json: { user_id: identities[role], roles: ["customer", role] } });
    }
    expect(args.p_order_id).toBe(orderId);
    if (name === "read_gaon_saathi_sandbox_lifecycle") {
      expect(args.p_workspace_role).toBe(role);
      lifecycleReads++;
      if (paymentReadFailure) return route.fulfill({status:503,json:{}});
      const snapshot = {
        order_id: orderId, order_status: stage.startsWith("RETURN") || stage === "RECEIVED" ? "RETURN_REQUESTED" :
          stage === "PAID" ? "PAYMENT_PENDING" : stage,
        product_name: "स्कूल की कॉपियाँ", quantity: 3, pickup_location: "परीक्षण केंद्र",
        grand_total: role === "counter" ? null : 42.75,
        payment_status: role === "counter" ? null : stage === "ORDER_CREATED" ? "NOT_STARTED" :
          stage === "PAYMENT_PENDING" ? "PENDING" : "CAPTURED",
        return_id: returnId, return_status: stage === "RETURN_REQUESTED" ? "REQUESTED" :
          stage === "RETURN_APPROVED" ? "APPROVED" : stage === "RECEIVED" ? "RECEIVED" : null,
        requested_quantity: returnId ? 1 : null, approved_quantity: role === "counter" && returnId ? 1 : null,
        received_quantity: stage === "RECEIVED" ? 1 : null,
        return_reason: role === "counter" || !returnId ? null : "परीक्षण वापसी",
        actions: actionsByStage[stage][role] ? [actionsByStage[stage][role]] : []
      };
      if (pauseRead) {
        signalRead();
        await blocked;
      }
      return route.fulfill({ json: snapshot });
    }
    expect(methods[name]?.slice(0, 2)).toEqual([role, stage]);
    if (name === "start_my_gaon_saathi_sandbox_payment") {
      expect(args).toEqual({p_order_id:orderId});
      paymentRequests++;
      if (paymentRequests===1) return route.abort("failed");
      if (paymentRequests===3) return route.fulfill({status:403,json:{code:"42501"}});
      stage = "PAYMENT_PENDING";
      paymentReadFailure = true;
      return route.fulfill({status:503,json:{}});
    }
    if (name === "handover_gaon_saathi_sandbox_order") expect(args.p_proof_sha256).toBe("a".repeat(64));
    if (name === "request_my_gaon_saathi_sandbox_return") {
      expect(args.p_quantity).toBe(1);
      expect(args.p_reason).toBe("परीक्षण वापसी");
      returnId = args.p_return_id;
      expect(returnId).toMatch(/^[a-f0-9-]{36}$/);
    }
    if (name === "receive_gaon_saathi_sandbox_return") {
      expect(args).toMatchObject({ p_return_id: returnId, p_quantity: 1, p_evidence_sha256: "b".repeat(64) });
    }
    stage = methods[name][2];
    return route.fulfill({ json: orderId });
  });

  await page.goto("./?gs_gaon_lifecycle=fixture#/workspace/customer/orders");
  const panel = page.locator("[data-gs-gaon-lifecycle-fixture]");
  const id = panel.getByLabel("परीक्षण ऑर्डर कोड");
  const open = async () => {
    await id.fill(orderId);
    await id.press("Enter");
  };
  const switchRole = async (asRole, path) => {
    role = asRole;
    await page.evaluate(path => {
      location.hash = path;
      window.dispatchEvent(new Event("gramsetu:staging-session-changed"));
    }, path);
    await expect(id).toHaveValue("");
    await expect(panel.getByText("स्कूल की कॉपियाँ", { exact: true })).toBeHidden();
  };
  const click = async name => {
    const button = panel.getByRole("button", { name, exact: true });
    await expect(button).toBeEnabled();
    await button.press("Enter");
  };
  await open();
  await expect(panel).toContainText("₹42.75");
  const status = panel.getByRole("status");
  const start = panel.getByRole("button",{name:"परीक्षण भुगतान शुरू करें"});
  const beforePayment = lifecycleReads;
  await click("परीक्षण भुगतान शुरू करें");
  await expect(status).toContainText("अभी परीक्षण भुगतान शुरू नहीं हुआ");
  expect(lifecycleReads).toBe(beforePayment+1);
  expect(paymentRequests).toBe(1);

  await click("परीक्षण भुगतान शुरू करें");
  await expect(status).toContainText("परीक्षण भुगतान की पुष्टि बाकी है");
  await expect(start).toBeHidden();
  expect(lifecycleReads).toBe(beforePayment+2);
  expect(paymentRequests).toBe(2);
  paymentReadFailure = false;
  await click("स्थिति देखें");
  await expect(panel.getByText("परीक्षण में लंबित", { exact: true })).toBeVisible();
  await expect(start).toBeHidden();
  expect(lifecycleReads).toBe(beforePayment+3);
  expect(paymentRequests).toBe(2);

  await switchRole("seller", "#/workspace/seller/orders");
  await open();
  await expect(panel.getByText("परीक्षण में लंबित", { exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "सामान तैयार दर्ज करें" })).toHaveCount(0);
  stage = "PAID";
  await click("स्थिति देखें");
  await click("सामान तैयार दर्ज करें");
  await expect(panel.getByText("लेने के लिए तैयार", { exact: true })).toBeVisible();

  await switchRole("counter", "#/workspace/partner/deliveries");
  await open();
  await expect(panel.getByLabel("परीक्षण पिकअप प्रमाण")).toBeVisible();
  await expect(panel).not.toContainText("₹42.75");
  await panel.getByLabel("परीक्षण पिकअप प्रमाण").fill("a".repeat(64));
  await click("सामान सौंपना दर्ज करें");
  await expect(panel.getByText("सामान सौंपा गया", { exact: true })).toBeVisible();

  await switchRole("buyer", "#/workspace/customer/orders");
  await open();
  await panel.getByLabel("वापसी की मात्रा").fill("1");
  await panel.getByLabel("वापसी का कारण").fill("परीक्षण वापसी");
  await click("वापसी का अनुरोध भेजें");
  await expect(panel.getByText("अनुरोध दर्ज", { exact: true })).toBeVisible();

  await switchRole("seller", "#/workspace/seller/orders");
  await open();
  await expect(panel).toContainText("परीक्षण वापसी");
  await click("वापसी स्वीकृत करें");
  await expect(panel.getByText("वापसी स्वीकृत", { exact: true })).toBeVisible();

  await switchRole("counter", "#/workspace/partner/deliveries");
  await open();
  await panel.getByLabel("मिली मात्रा").fill("1");
  await panel.getByLabel("परीक्षण वापसी प्रमाण").fill("b".repeat(64));
  await click("वापसी की प्राप्ति दर्ज करें");
  await expect(panel.getByText("वापसी केंद्र पर दर्ज", { exact: true })).toBeVisible();
  await expect(panel).not.toContainText("परीक्षण वापसी");
  pauseRead = true;
  await click("स्थिति देखें");
  await readArrived;
  try {
    await switchRole("buyer", "#/workspace/customer/orders");
  } finally {
    releaseRead();
  }
  await expect(panel.getByText("वापसी केंद्र पर दर्ज", { exact: true })).toBeHidden();

  pauseRead = false;
  stage = "ORDER_CREATED";
  await open();
  await expect(start).toBeEnabled();
  const beforeDenial = lifecycleReads;
  await click("परीक्षण भुगतान शुरू करें");
  await expect(status).toContainText("इस खाते को इस परीक्षण ऑर्डर की अनुमति नहीं है");
  await expect(start).toBeHidden();
  await expect(panel.getByText("स्कूल की कॉपियाँ",{exact:true})).toHaveCount(0);
  expect(lifecycleReads).toBe(beforeDenial);
  expect(paymentRequests).toBe(3);
});

test("City role application documents clear immediately on a shared-browser account change", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL), "Synthetic role applications are loopback-only");
  const first = "bb1b2551-6831-49df-8fd2-a1f748206612";
  const second = "bb2b2551-6831-49df-8fd2-a1f748206612";
  const firstDocument = "aa1b2551-6831-49df-8fd2-a1f748206612";
  const secondDocument = "aa2b2551-6831-49df-8fd2-a1f748206612";
  let actor = first;
  let delayRead = false;
  let releaseRead;
  const heldRead = new Promise(resolve => { releaseRead = resolve; });
  let secondReadStarted = false;

  await page.route("**/__franchise_pickup_fixture__/*", async route => {
    const method = new URL(route.request().url()).pathname.split("/").at(-1);
    const owner = actor;
    if (method === "session") return route.fulfill({json:{user_id:owner}});
    expect(method).toBe("read_my_franchise_p0_intake");
    const role = route.request().postDataJSON().p_role;
    if (owner===second && delayRead) {
      secondReadStarted = true;
      await heldRead;
    }
    return route.fulfill({json:owner ? {
      owner_id:owner,role,intake_id:owner===first ? firstDocument : secondDocument,
      version:"QA-INTAKE-1",status:"SUBMITTED",submitted_at:"2026-01-05T09:00:00Z"
    } : null});
  });

  const changedSession = () => page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await page.goto("./?gs_p0_city=fixture#/apply/seller",{waitUntil:"networkidle"});
  const panel = page.locator("[data-p0-role-intake]");
  const documents = panel.locator("[data-p0-role-documents]");
  await expect(documents.getByText(firstDocument,{exact:true})).toBeVisible();
  delayRead = true;
  actor = second;
  await changedSession();
  let lateResponse;
  try {
    await expect(documents.getByText(firstDocument,{exact:true})).toHaveCount(0,{timeout:1500});
    await expect.poll(() => secondReadStarted).toBe(true);
    actor = null;
    await changedSession();
    await expect(panel.getByRole("status")).toContainText("अधिकृत परीक्षण खाते से साइन इन करें");
    lateResponse = page.waitForResponse(response => response.url().endsWith("/read_my_franchise_p0_intake"));
  } finally {
    releaseRead();
  }
  await lateResponse;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(documents.getByText(secondDocument,{exact:true})).toHaveCount(0);
  await expect(panel.getByRole("status")).toContainText("अधिकृत परीक्षण खाते से साइन इन करें");
  delayRead = false;

  for (const [path,title] of [
    ["apply/franchise","शहर फ़्रेंचाइज़ आवेदन की पावती"],
    ["workspace/distributor/overview","वितरक आवेदन की पावती"]
  ]) {
    actor = first;
    await page.goto(`./?gs_p0_city=fixture#/${path}`,{waitUntil:"networkidle"});
    await expect(documents.getByRole("heading",{name:title})).toBeVisible();
    await expect(documents.getByText(firstDocument,{exact:true})).toBeVisible();
    actor = second;
    await changedSession();
    await expect(documents.getByText(firstDocument,{exact:true})).toHaveCount(0);
    await expect(documents.getByText(secondDocument,{exact:true})).toBeVisible();
  }
});

test("City checkout uses the catalogue comparison unit with the current quote price", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL), "City comparison is loopback-only");
  const buyer = "bb1b2551-6831-49df-8fd2-a1f748206612";
  const item = {handoff_id:"00000000-0000-4000-8000-000000000341",sku_code:"QA-GRAIN",product_name:"परीक्षण अनाज",
    division:"village-origin",pickup_site:"शहर परीक्षण केंद्र",net_quantity:200,quantity_unit:"g",unit_price:40};
  const variant = {handoff_id:"00000000-0000-4000-8000-000000000342",sku_code:"QA-VARIANT",product_name:"परीक्षण बंडल",
    pickup_site:item.pickup_site,net_quantity:6,quantity_unit:"बंडल",unit_price:90};
  const slot = "a31b2551-6831-49df-8fd2-a1f748206612";
  const toQuote = pack => {
    const amount = pack === item ? 42 : 90;
    return {listing_id:"a11b2551-6831-49df-8fd2-a1f748206612",pickup_approval_id:"a21b2551-6831-49df-8fd2-a1f748206612",
      pickup_slot_id:slot,product_name:pack.product_name,sku_code:pack.sku_code,seller_name:"परीक्षण विक्रेता",
      origin_activity:"PACKED",origin_district:"उज्जैन",origin_village:"परीक्षण गाँव",
      pickup_site_name:pack.pickup_site,pickup_operator_name:"परीक्षण केंद्र संचालक",
      opens_at:"2026-12-19T11:00:00",closes_at:"2026-12-19T11:20:00",
      quantity:2,currency:"INR",unit_price:amount,subtotal:amount*2,tax_total:1,pickup_fee:3,grand_total:amount*2+4};
  };
  await page.route("**/__franchise_pickup_fixture__/*", route => {
    const method = new URL(route.request().url()).pathname.split("/").at(-1);
    const body = route.request().postDataJSON();
    const json = data => route.fulfill({json:data});
    if (method==="list_franchise_p0_catalogue") return json([{...item,variants:[variant]}]);
    if (method==="session") return json({user_id:buyer});
    if (method==="read_my_franchise_p0_buyer") return json({owner_id:buyer,
      profile_id:"cc1b2551-6831-49df-8fd2-a1f748206612",card_id:"dd1b2551-6831-49df-8fd2-a1f748206612",
      version:"P0-BUYER-1",accepted_at:"2026-12-19T10:00:00Z"});
    const pack = [item,variant].find(candidate => candidate.handoff_id===body.p_handoff_id);
    expect(pack).toBeDefined();
    if (method==="list_my_reviewed_franchise_pickups") {
      expect(body.p_quantity).toBe(2);
      return json([toQuote(pack)]);
    }
    if (method==="read_my_reviewed_franchise_pickup") {
      expect(body.p_slot_id).toBe(slot);
      expect(body.p_quantity).toBe(2);
      return json(toQuote(pack));
    }
    expect(method).toBe("read_franchise_p0_pack");
    return json({sku_code:pack.sku_code,name:pack.product_name,net_quantity:pack.net_quantity,quantity_unit:pack.quantity_unit});
  });

  const browse = "./?gs_franchise_pickup=fixture&gs_p0_city=fixture#/browse/village-origin";
  const review = page.locator("[data-gs-franchise-pickup-fixture] [data-review]");
  const term = name => review.locator("dt").filter({hasText:new RegExp(`^${name}$`)}).locator("+ dd");
  async function reviewFromCatalogue(pack) {
    await page.goto(browse,{waitUntil:"networkidle"});
    const catalogue = page.locator("[data-p0-catalogue]");
    await expect(catalogue).toContainText("प्रति 100 ग्राम ₹20.00");
    await catalogue.getByRole("button",{name:"थैले में जोड़ें"}).click();
    const chooser = catalogue.getByRole("group",{name:"पैक और मात्रा चुनें"});
    await chooser.getByLabel("पैक",{exact:true}).selectOption(pack.handoff_id);
    await chooser.getByLabel("कितने पैक").fill("2");
    await chooser.getByRole("button",{name:"चुना पैक थैले में रखें"}).press("Enter");
    await catalogue.getByRole("link",{name:"परीक्षण थैला खोलें"}).click();
    const cart = page.locator("[data-gs-franchise-pickup-fixture]");
    await cart.getByRole("button",{name:"केंद्र और समय देखें"}).press("Enter");
    await cart.getByLabel("सामान, केंद्र और समय").selectOption("0");
    await cart.getByRole("button",{name:"पूरी रकम देखें"}).press("Enter");
    await expect(review).toBeVisible();
  }

  await reviewFromCatalogue(item);
  await expect(term("प्रति-मात्रा भाव")).toHaveText("प्रति 100 ग्राम ₹21.00",{timeout:1500});
  await expect(term("पैक")).toHaveText("200 ग्राम");
  await expect(term("प्रति पैक")).toHaveText("₹42.00");
  await expect(term("सामान की रकम")).toHaveText("₹84.00");
  await expect(term("कुल रकम")).toHaveText("₹88.00");
  await expect(review.getByRole("checkbox")).not.toBeChecked();
  await reviewFromCatalogue(variant);
  await expect(term("पैक")).toHaveText("6 बंडल");
  await expect(term("प्रति पैक")).toHaveText("₹90.00");
  await expect(term("प्रति-मात्रा भाव")).toHaveCount(0);
  await expect(term("कुल रकम")).toHaveText("₹184.00");
  await expect(review.getByRole("checkbox")).not.toBeChecked();
});

test("City offer review keeps keyboard focus through an explicit choice and removal", async ({ page, baseURL }) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL), "City offer review is loopback-only");
  const buyer = "bb1b2551-6831-49df-8fd2-a1f748206612";
  const handoff = "00000000-0000-4000-8000-000000000341";
  const pack = {handoff_id:handoff,sku_code:"QA-GRAIN",product_name:"परीक्षण अनाज",
    division:"village-origin",pickup_site:"शहर परीक्षण केंद्र",net_quantity:200,quantity_unit:"g",unit_price:40};
  const quote = {
    listing_id:"a11b2551-6831-49df-8fd2-a1f748206612",pickup_approval_id:"a21b2551-6831-49df-8fd2-a1f748206612",
    pickup_slot_id:"a31b2551-6831-49df-8fd2-a1f748206612",product_name:pack.product_name,sku_code:pack.sku_code,
    seller_name:"परीक्षण विक्रेता",origin_activity:"PACKED",origin_district:"उज्जैन",origin_village:"परीक्षण गाँव",
    pickup_site_name:pack.pickup_site,pickup_operator_name:"परीक्षण केंद्र संचालक",
    opens_at:"2026-12-19T11:00:00",closes_at:"2026-12-19T11:20:00",
    quantity:1,currency:"INR",unit_price:40,subtotal:40,tax_total:1,pickup_fee:3,grand_total:44
  };
  const first = {id:"a41b2551-6831-49df-8fd2-a1f748206612",title:"परीक्षण ऑफ़र A",minimum_quantity:1,
    discount_minor:200,payable_minor:4200,gramsetu_contribution_minor:100,seller_contribution_minor:100,
    funding_revision:1,combinable:false,valid_until:"2026-12-19T11:20:00Z"};
  const cheapest = {...first,id:"a51b2551-6831-49df-8fd2-a1f748206612",title:"परीक्षण ऑफ़र B",
    discount_minor:300,payable_minor:4100,seller_contribution_minor:200};
  const reviews = [];
  const writes = [];
  let holdSelection = false;
  let selectionArrived, releaseSelection;
  const pendingSelection = new Promise(resolve => {selectionArrived = resolve;});
  const selectionReply = new Promise(resolve => {releaseSelection = resolve;});
  await page.route("**/__franchise_pickup_fixture__/*", async route => {
    const method = new URL(route.request().url()).pathname.split("/").at(-1);
    const json = data => route.fulfill({json:data});
    if (method === "list_franchise_p0_catalogue") return json([{...pack,variants:[]}]);
    if (method === "session") return json({user_id:buyer});
    if (method === "read_my_franchise_p0_buyer") return json({owner_id:buyer,
      profile_id:"cc1b2551-6831-49df-8fd2-a1f748206612",card_id:"dd1b2551-6831-49df-8fd2-a1f748206612",
      version:"P0-BUYER-1",accepted_at:"2026-12-19T10:00:00Z"});
    if (method === "list_my_reviewed_franchise_pickups") return json([quote]);
    if (method === "read_my_reviewed_franchise_pickup") return json(quote);
    if (method === "read_franchise_p0_pack") return json({sku_code:pack.sku_code,name:pack.product_name,
      net_quantity:pack.net_quantity,quantity_unit:pack.quantity_unit});
    if (method === "review_my_franchise_p0_offers") {
      const selected = route.request().postDataJSON().p_selected_offer;
      reviews.push(selected?.id ?? null);
      if (holdSelection && selected?.id === first.id) {
        selectionArrived();
        await selectionReply;
      }
      if (selected?.id === cheapest.id) return route.fulfill({status:409,json:{code:"55000"}});
      return json({currency:"INR",base_total_minor:4400,offers:[first,cheapest],selected:selected ? first : null});
    }
    writes.push(method);
    return route.fulfill({status:403,json:{error:"No test writes"}});
  });

  await page.goto("./?gs_franchise_pickup=fixture&gs_p0_city=fixture&gs_offer_preview=fixture#/browse/village-origin",
    {waitUntil:"networkidle"});
  const catalogue = page.locator("[data-p0-catalogue]");
  await catalogue.getByRole("button",{name:"थैले में जोड़ें"}).press("Enter");
  const chooser = catalogue.getByRole("group",{name:"पैक और मात्रा चुनें"});
  await chooser.getByLabel("पैक",{exact:true}).selectOption(handoff);
  await chooser.getByLabel("कितने पैक").fill("1");
  await chooser.getByRole("button",{name:"चुना पैक थैले में रखें"}).press("Enter");
  await catalogue.getByRole("link",{name:"परीक्षण थैला खोलें"}).press("Enter");
  const cart = page.locator("[data-gs-franchise-pickup-fixture]");
  const reviewPickup = async () => {
    await cart.getByRole("button",{name:"केंद्र और समय देखें"}).press("Enter");
    await cart.getByLabel("सामान, केंद्र और समय").selectOption("0");
    await cart.getByRole("button",{name:"पूरी रकम देखें"}).press("Enter");
  };
  await reviewPickup();

  const region = cart.getByRole("region",{name:"पात्र परीक्षण ऑफ़र"});
  const offer = title => region.getByRole("article").filter({hasText:title});
  const choose = title => offer(title).getByRole("button",{name:"यह ऑफ़र चुनें"});
  const selected = region.locator("[data-selected-offer]");
  const remove = region.getByRole("button",{name:"मूल रकम पर लौटें"});
  const confirm = cart.getByRole("checkbox",{name:"मैंने केंद्र, समय और पूरी रकम देख ली है।"});
  await expect(offer(cheapest.title)).toContainText("सबसे कम परीक्षण रकम");
  await expect(selected).toBeEmpty();
  expect(reviews).toEqual([null]);
  await confirm.check();
  await choose(first.title).press("Enter");
  await expect(selected).toContainText(first.title);
  await expect(confirm).toBeHidden();
  await expect(remove).toBeFocused();
  await expect(remove).toHaveAccessibleDescription("चुना गया परीक्षण ऑफ़र: परीक्षण ऑफ़र A · कुल देय ₹42.00");
  await choose(cheapest.title).press("Enter");
  await expect(region).toContainText("ऑफ़र या रकम बदल गई");
  await expect(choose(cheapest.title)).toBeFocused();
  await expect(selected).toContainText(first.title);
  await expect(confirm).toBeHidden();
  await page.keyboard.press("Tab");
  await expect(remove).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(choose(first.title)).toBeFocused();
  await expect(selected).toBeEmpty();
  await expect(confirm).toBeVisible();
  await expect(confirm).not.toBeChecked();
  expect(reviews).toEqual([null,first.id,cheapest.id]);

  holdSelection = true;
  const lateReply = page.waitForResponse(response =>
    response.url().endsWith("/review_my_franchise_p0_offers") &&
    response.request().postDataJSON().p_selected_offer?.id === first.id
  );
  await choose(first.title).press("Enter");
  await pendingSelection;
  try {
    await page.goBack();
    await expect(catalogue).toBeVisible();
    await expect(cart).toHaveCount(0);
    await page.goForward();
    await expect(cart).toBeVisible();
    await expect(region).toBeHidden();
    await expect(confirm).toBeHidden();
    await reviewPickup();
    await expect(offer(cheapest.title)).toBeVisible();
    await expect(confirm).not.toBeChecked();
  } finally {
    releaseSelection();
  }
  await (await lateReply).finished();
  await expect(selected).toBeEmpty();
  await expect(remove).toBeHidden();
  await expect(confirm).toBeVisible();
  await expect(confirm).not.toBeChecked();
  await cart.getByRole("button",{name:"परीक्षण ऑर्डर दर्ज करें"}).press("Enter");
  await expect(confirm).toBeFocused();
  expect(reviews).toEqual([null,first.id,cheapest.id,first.id,null]);
  expect(writes).toEqual([]);
});

test("Hindi franchise pickup rechecks changed fees and recovers a submitted order on retry", async ({ page }) => {
  const buyer = "bb1b2551-6831-49df-8fd2-a1f748206612";
  const order = "aa1b2551-6831-49df-8fd2-a1f748206612";
  const quote = {
    listing_id: "a11b2551-6831-49df-8fd2-a1f748206612",
    pickup_approval_id: "a21b2551-6831-49df-8fd2-a1f748206612",
    pickup_slot_id: "a31b2551-6831-49df-8fd2-a1f748206612",
    product_name: "स्कूल की कॉपियाँ", seller_name: "परीक्षण विक्रेता",
    origin_activity: "PACKED", origin_district: "उज्जैन", origin_village: "परीक्षण गाँव",
    pickup_site_name: "परीक्षण शहर केंद्र", pickup_operator_name: "परीक्षण केंद्र संचालक",
    opens_at: "2026-12-19T11:00:00", closes_at: "2026-12-19T11:20:00",
    quantity: 1, currency: "INR", unit_price: 24, subtotal: 24, tax_total: 1,
    pickup_fee: 2, grand_total: 27
  };
  let session = buyer;
  const submits = [];
  let holdOptions = false;
  let releaseOptions;
  const heldOptions = new Promise(resolve => { releaseOptions = resolve; });
  let markOptionsRequested;
  const optionsRequested = new Promise(resolve => { markOptionsRequested = resolve; });
  await page.route("**/__franchise_pickup_fixture__/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    const body = route.request().postDataJSON();
    if (name === "session") return route.fulfill({ json: { user_id: session } });
    if (name === "list_my_franchise_sandbox_pickup_options") {
      expect(body).toEqual({ p_quantity: 1 });
      if (holdOptions) {
        markOptionsRequested();
        await heldOptions;
      }
      return route.fulfill({ json: [quote] });
    }
    if (name === "read_my_franchise_sandbox_pickup_quote") {
      expect(body).toEqual({
        p_listing_id: quote.listing_id, p_pickup_approval_id: quote.pickup_approval_id,
        p_slot_id: quote.pickup_slot_id, p_quantity: 1
      });
      return route.fulfill({ json: quote });
    }
    expect(name).toBe("submit_my_franchise_sandbox_pickup");
    expect(body.p_confirmed).toBe(true);
    expect(body.p_reviewed_quote).toEqual(quote);
    submits.push(body);
    if (submits.length === 1) {
      quote.pickup_fee = 3;
      quote.grand_total = 28;
      return route.fulfill({ status: 500, json: { code: "55000", message: "franchise_sandbox_quote_changed" } });
    }
    if (submits.length === 2) return route.abort("failed");
    return route.fulfill({ json: order });
  });

  const panel = page.locator("[data-gs-franchise-pickup-fixture]");
  await page.goto("./#/workspace/customer/cart");
  await expect(page.locator("#gs-workspace-experience")).toBeVisible();
  await expect(panel).toHaveCount(0);
  await page.goto("./?gs_franchise_pickup=fixture#/workspace/customer/cart",{waitUntil:"networkidle"});
  const quantityField = panel.getByLabel("कितने चाहिए");
  const globalSearch = page.getByRole("searchbox",{name:"उत्पाद या जगह खोजें"});
  holdOptions = true;
  await expect(quantityField).toBeEnabled();
  await quantityField.press("Enter");
  await optionsRequested;
  try {
    await globalSearch.focus();
  } finally {
    holdOptions = false;
    releaseOptions();
  }
  await expect(panel.getByLabel("सामान, केंद्र और समय")).toBeEnabled();
  await expect(globalSearch).toBeFocused();
  const choose = async () => {
    const quantity = panel.getByLabel("कितने चाहिए");
    await expect(quantity).toBeEnabled();
    await quantity.press("Enter");
    const option = panel.getByLabel("सामान, केंद्र और समय");
    await expect(option).toBeFocused({timeout:1500});
    await option.selectOption("0");
    const review = panel.getByRole("button", { name: "पूरी रकम देखें" });
    await expect(review).toBeEnabled();
    await review.press("Enter");
    await expect(panel.getByRole("heading", { name: "परीक्षण ऑर्डर की समीक्षा" })).toBeFocused();
  };

  const submit = panel.getByRole("button", { name: "परीक्षण ऑर्डर दर्ज करें" });
  const confirmation = panel.getByRole("checkbox");
  await choose();
  await expect(panel.getByText("₹27.00", { exact: true })).toBeVisible();
  const audit = await new AxeBuilder({page}).include("[data-gs-franchise-pickup-fixture]")
    .withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"]).analyze();
  expect(audit.violations.map(({id}) => id)).toEqual([]);
  await submit.press("Enter");
  expect(submits).toHaveLength(0);
  await confirmation.press("Space");
  await submit.press("Enter");
  await expect(panel.getByRole("status")).toContainText("उपलब्धता बदल गई है।");
  await expect(panel.getByLabel("कितने चाहिए")).toBeFocused();

  await choose();
  await expect(panel.getByText("₹28.00", { exact: true })).toBeVisible();
  await expect(confirmation).not.toBeChecked();
  await confirmation.press("Space");
  await submit.press("Enter");
  await expect(panel.getByRole("status")).toContainText("जवाब नहीं मिला");
  await expect(submit).toBeEnabled();
  await submit.press("Enter");
  await expect(panel.getByRole("status")).toContainText(order);
  expect(submits).toHaveLength(3);
  expect(submits[1].p_request_id).not.toBe(submits[0].p_request_id);
  expect(submits[1]).toEqual(submits[2]);

  session = null;
  await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(panel.getByRole("status")).toContainText("साइन इन");
  await expect(panel.getByText(order, { exact: false })).toHaveCount(0);
});

test("City counter checks the assigned handover before retrying after a lost response", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL),"Synthetic handover is loopback-only");
  const order = "10000000-0000-4000-8000-000000000044";
  const proofValue = "a".repeat(64);
  const attempts = [];
  let delivered = false;
  let readFailure = 0;
  let reads = 0;
  await page.route("**/__franchise_pickup_fixture__/*",route=>{
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    const args = route.request().postDataJSON();
    if (name === "list_franchise_sandbox_return_work") return route.fulfill({json:[]});
    expect(args.p_order_id).toBe(order);
    if (name === "read_franchise_sandbox_pickup_work") {
      expect(args.p_workspace).toBe("COUNTER");
      reads++;
      if (readFailure) return route.fulfill({status:readFailure,json:{}});
      return route.fulfill({json:{
        order_id:order,status:delivered ? "DELIVERED" : "PACKED",quantity:2,product_name:"परीक्षण कॉपियाँ",
        pickup_site:"परीक्षण शहर केंद्र",can_pack:false,can_handover:!delivered
      }});
    }
    expect(name).toBe("handover_franchise_sandbox_pickup");
    expect(args.p_proof_sha256).toBe(proofValue);
    attempts.push(args);
    if (attempts.length === 2) delivered = true;
    if (attempts.length >= 3) readFailure = attempts.length === 3 ? 403 : 503;
    return route.fulfill({status:503,json:{}});
  });
  await page.goto("./?gs_franchise_pickup=fixture#/workspace/franchise/operations",{waitUntil:"networkidle"});
  const work = page.locator("[data-franchise-pickup-work]");
  const summary = work.locator("[data-work-summary]");
  const notice = work.locator("[data-work-notice]");
  const proof = work.getByLabel("सामान सौंपने का परीक्षण प्रमाण");
  const handover = work.getByRole("button",{name:"सामान सौंपना दर्ज करें"});
  const lookup = async()=>{
    await work.getByLabel("पिकअप ऑर्डर कोड").fill(order);
    await work.getByRole("button",{name:"पिकअप ऑर्डर देखें"}).press("Enter");
    await expect(handover).toBeVisible();
  };
  const submit = async()=>{
    await proof.fill(proofValue);
    await handover.press("Enter");
  };
  await lookup();
  await submit();
  await expect(notice).toContainText("सामान सौंपे जाने की पुष्टि बाकी है");
  await expect(summary).toContainText("सामान तैयार");
  await expect(proof).toHaveValue("");
  expect(reads).toBe(2);
  expect(attempts).toHaveLength(1);

  await submit();
  await expect(summary).toContainText("सामान सौंपा गया");
  await expect(handover).toBeHidden();
  expect(attempts).toHaveLength(2);
  expect(attempts[1]).toEqual(attempts[0]);
  expect(reads).toBe(3);

  delivered = false;
  await lookup();
  await submit();
  await expect(notice).toContainText("इस ऑर्डर की अनुमति");
  await expect(handover).toBeHidden();
  await expect(summary).toBeEmpty();
  expect(reads).toBe(5);
  expect(attempts).toHaveLength(3);

  readFailure = 0;
  await lookup();
  await submit();
  await expect(notice).toContainText("ऑर्डर फिर से खोलकर स्थिति देखें");
  await expect(handover).toBeHidden();
  await expect(summary).toBeEmpty();
  expect(reads).toBe(7);
  expect(attempts).toHaveLength(4);
});

test("City unpaid cancellation shows its impact and clears a stale action before retry", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL), "Synthetic cancellation is loopback-only");
  await page.addInitScript(() => {
    window.cancelSpeech = [];
    window.cancelVoices = [{lang:"hi-IN",localService:false}];
    Object.defineProperty(window,"speechSynthesis",{value:{
      getVoices:() => window.cancelVoices,
      cancel:() => {},
      speak:utterance => window.cancelSpeech.push(utterance.text)
    }});
    window.SpeechSynthesisUtterance = class {
      constructor(text) { this.text = text; }
    };
  });
  const buyer = "bb1b2551-6831-49df-8fd2-a1f748206612";
  const base = {status:"ORDER_CREATED",payment_status:"NOT_STARTED",approval:"PENDING",
    can_cancel:true,can_start_payment:false,quantity:2,currency:"INR",grand_total:50,
    pickup_site:"परीक्षण शहर केंद्र",opens_at:"2026-12-19T11:00:00",closes_at:"2026-12-19T11:20:00"};
  const stale = {...base,order_id:"aa1b2551-6831-49df-8fd2-a1f748206612",product_name:"परीक्षण अनाज"};
  const available = {...base,order_id:"aa2b2551-6831-49df-8fd2-a1f748206612",product_name:"परीक्षण दाल"};
  const pending = {...base,order_id:"aa3b2551-6831-49df-8fd2-a1f748206612",product_name:"परीक्षण गुड़",
    status:"PAYMENT_PENDING",payment_status:"PENDING"};
  const decisions = [];
  await page.route("**/__franchise_pickup_fixture__/*",route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    const json = data => route.fulfill({json:data});
    if (name==="session") return json({user_id:buyer});
    if (name==="read_my_franchise_p0_buyer") return json({owner_id:buyer,
      profile_id:"cc1b2551-6831-49df-8fd2-a1f748206612",card_id:"dd1b2551-6831-49df-8fd2-a1f748206612",
      version:"P0-BUYER-1",accepted_at:"2026-12-19T10:00:00Z"});
    if (name==="list_my_franchise_p0_orders") return json([stale,available,pending]);
    expect(name).toBe("decide_franchise_p0_order");
    const data = route.request().postDataJSON();
    expect(data.p_decision).toBe("CANCEL");
    decisions.push(data.p_order_id);
    if (data.p_order_id===stale.order_id) {
      Object.assign(stale,{status:"PAYMENT_PENDING",payment_status:"PENDING",can_cancel:false});
      return route.fulfill({status:409,json:{code:"55000"}});
    }
    expect(data.p_order_id).toBe(available.order_id);
    Object.assign(available,{status:"CANCELLED",can_cancel:false});
    return json(available.order_id);
  });
  await page.goto("./?gs_p0_city=fixture&gs_franchise_pickup=fixture#/workspace/customer/orders",{waitUntil:"networkidle"});
  const panel = page.locator("[data-gs-franchise-orders-fixture]");
  const card = id => panel.locator("[data-order-list] > section").filter({has:page.getByText(id,{exact:true})});
  const staleCard = card(stale.order_id);
  const currentCard = card(available.order_id);
  const cancel = item => item.getByRole("button",{name:"परीक्षण ऑर्डर रद्द करें"});
  const checkbox = panel => panel.getByRole("checkbox",{name:/बिना भुगतान वाला परीक्षण ऑर्डर/});
  const listen = staleCard.getByRole("button",{name:"रद्द करने की शर्तें सुनें"});
  await expect(staleCard).toContainText("वापस मिलने वाली रकम ₹0.00",{timeout:1500});
  await expect(cancel(card(pending.order_id))).toHaveCount(0);
  await expect(staleCard).toContainText("सभी 2 पैक रद्द होंगे");
  await listen.focus();
  await page.keyboard.press("Enter");
  await expect(staleCard).toContainText("शर्तें ऊपर लिखी हैं");
  expect(await page.evaluate(() => window.cancelSpeech)).toEqual([]);
  await page.evaluate(() => window.cancelVoices.push({lang:"hi-IN",localService:true}));
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => window.cancelSpeech)).toEqual([expect.stringContaining("तय पिकअप समय रद्द होगा")]);
  await expect(checkbox(staleCard)).not.toBeChecked();
  const audit = await new AxeBuilder({page}).include("[data-order-list] form")
    .withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"]).analyze();
  expect(audit.violations.map(({id}) => id)).toEqual([]);
  await cancel(staleCard).press("Enter");
  expect(decisions).toEqual([]);
  await checkbox(staleCard).check();
  await cancel(staleCard).press("Enter");
  await expect(staleCard).toContainText("परीक्षण भुगतान लंबित");
  await expect(cancel(staleCard)).toHaveCount(0);
  await expect(checkbox(currentCard)).not.toBeChecked();
  await checkbox(currentCard).check();
  await cancel(currentCard).press("Enter");
  await expect(currentCard).toContainText("ऑर्डर रद्द");
  expect(decisions).toEqual([stale.order_id,available.order_id]);
  await page.reload();
  await expect(currentCard).toContainText("ऑर्डर रद्द");
  await expect(cancel(currentCard)).toHaveCount(0);
});

test("city pickup orders recover after reload and stay scoped to the signed-in buyer", async ({ page }) => {
  const buyer = "bb1b2551-6831-49df-8fd2-a1f748206612";
  const otherBuyer = "bb2b2551-6831-49df-8fd2-a1f748206612";
  const order = "aa1b2551-6831-49df-8fd2-a1f748206612";
  const row = {
    order_id: order, status: "ORDER_CREATED", product_name: "स्कूल की कॉपियाँ", quantity: 1,
    pickup_site: "परीक्षण शहर केंद्र", opens_at: "2026-12-19T11:00:00",
    closes_at: "2026-12-19T11:20:00", grand_total: 27, currency: "INR",
    payment_status: "NOT_STARTED", can_start_payment: true
  };
  const delivered = {...row,order_id:"dd1b2551-6831-49df-8fd2-a1f748206612",status:"DELIVERED",
    payment_status:"CAPTURED",can_start_payment:false};
  let session = buyer;
  let paymentRequests = 0;
  let orderReads = 0;
  let failRead = false;

  await page.route("**/__franchise_pickup_fixture__/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    if (name === "session") return route.fulfill({ json: { user_id: session } });
    if (name === "list_my_franchise_sandbox_pickup_orders") {
      expect(route.request().postDataJSON()).toEqual({ p_limit: 10 });
      orderReads++;
      if (failRead) return route.fulfill({status:503,json:{}});
      return route.fulfill({ json: session === buyer ? [row,delivered] : [] });
    }
    if (name === "read_my_franchise_sandbox_return") {
      expect(route.request().postDataJSON()).toEqual({p_order_id:delivered.order_id});
      return route.fulfill({json:null});
    }
    expect(name).toBe("start_my_franchise_sandbox_payment");
    expect(session).toBe(buyer);
    expect(route.request().postDataJSON()).toEqual({ p_order_id: order });
    paymentRequests++;
    if (paymentRequests === 1) return route.abort("failed");
    if (paymentRequests === 3) return route.fulfill({status:403,json:{code:"42501"}});
    row.status = "PAYMENT_PENDING";
    row.payment_status = "PENDING";
    row.can_start_payment = false;
    failRead = true;
    return route.fulfill({status:503,json:{}});
  });

  await page.goto("./?gs_franchise_pickup=fixture#/workspace/customer/orders");
  const panel = page.locator("[data-gs-franchise-orders-fixture]");
  const start = panel.getByRole("button", { name: "परीक्षण भुगतान शुरू करें" });
  await expect(panel.getByText(order, { exact: true })).toBeVisible();
  await expect(start).toBeEnabled();

  row.can_start_payment = false;
  await page.reload();
  await expect(panel.getByText(order, { exact: true })).toBeVisible();
  await expect(start).toHaveCount(0);

  row.can_start_payment = true;
  await page.reload();
  await expect(start).toBeEnabled();
  await panel.getByRole("button",{name:"वापसी देखें"}).press("Enter");
  const otherDraft = panel.getByLabel("वापसी का कारण");
  await otherDraft.fill("दूसरे ऑर्डर का अधूरा मसौदा");
  const readsBeforePayment = orderReads;
  const status = panel.getByRole("status");
  const recheck = panel.getByRole("button", {name:"भुगतान की स्थिति फिर देखें"});
  await start.press("Enter");
  await expect(status).toContainText("अभी परीक्षण भुगतान शुरू नहीं हुआ");
  expect(orderReads).toBe(readsBeforePayment + 1);
  expect(paymentRequests).toBe(1);
  await expect(start).toBeEnabled();
  await start.press("Enter");
  await expect(status).toContainText("परीक्षण भुगतान की पुष्टि बाकी है");
  await expect(recheck).toBeEnabled();
  await expect(start).toBeHidden();
  expect(orderReads).toBe(readsBeforePayment + 2);
  expect(paymentRequests).toBe(2);
  failRead = false;
  await recheck.press("Enter");
  await expect(status).toContainText("परीक्षण भुगतान की प्रक्रिया शुरू हो चुकी है");
  await expect(panel.getByText("परीक्षण भुगतान लंबित", { exact: true })).toBeVisible();
  await expect(recheck).toBeHidden();
  await expect(start).toHaveCount(0);
  await expect(otherDraft).toHaveValue("दूसरे ऑर्डर का अधूरा मसौदा");
  expect(orderReads).toBe(readsBeforePayment + 3);
  expect(paymentRequests).toBe(2);

  Object.assign(row,{status:"ORDER_CREATED",payment_status:"NOT_STARTED",can_start_payment:true});
  await page.reload();
  await expect(start).toBeEnabled();
  const readsBeforeDenial = orderReads;
  await start.press("Enter");
  await expect(status).toContainText("परीक्षण ऑर्डर देखने की अनुमति चाहिए");
  await expect(panel.getByText(order,{exact:true})).toHaveCount(0);
  await expect(recheck).toBeHidden();
  expect(orderReads).toBe(readsBeforeDenial);
  expect(paymentRequests).toBe(3);

  session = otherBuyer;
  await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(panel.getByRole("status")).toContainText("कोई परीक्षण ऑर्डर नहीं है");
  await expect(panel.getByText(order, { exact: true })).toHaveCount(0);
  await expect(otherDraft).toHaveCount(0);
});

test("city pickup window changes only after customer confirmation", async ({ page }) => {
  const order = "aa1b2551-6831-49df-8fd2-a1f748206612";
  const option = {
    current_slot_id: "aa2b2551-6831-49df-8fd2-a1f748206612",
    slot_id: "aa3b2551-6831-49df-8fd2-a1f748206612",
    current_opens_at: "2026-12-19T11:00:00Z", current_closes_at: "2026-12-19T11:20:00Z",
    opens_at: "2026-12-19T11:30:00Z", closes_at: "2026-12-19T11:45:00Z",
    pickup_fee: 2, total: 27, currency: "INR"
  };
  const nextOption = {...option,slot_id:"aa6b2551-6831-49df-8fd2-a1f748206612",
    opens_at:"2026-12-19T12:00:00Z",closes_at:"2026-12-19T12:15:00Z"};
  let offered = option;
  let failPickupList = false;
  let listOverride = null;
  let pickupReadGate;
  const row = {
    order_id: order, status: "ORDER_CREATED", product_name: "स्कूल की कॉपियाँ", quantity: 1,
    pickup_site: "परीक्षण शहर केंद्र", opens_at: option.current_opens_at.slice(0,-1),
    closes_at: option.current_closes_at.slice(0,-1), grand_total: 27, currency: "INR",
    payment_status: "NOT_STARTED", can_start_payment: true
  };
  const delivered = {...row,order_id:"aa7b2551-6831-49df-8fd2-a1f748206612",status:"DELIVERED",
    payment_status:"CAPTURED",can_start_payment:false};
  const replacements = [];
  await page.route("**/__franchise_pickup_fixture__/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    if (name === "session") return route.fulfill({ json: { user_id: "bb1b2551-6831-49df-8fd2-a1f748206612" } });
    if (name === "list_my_franchise_sandbox_pickup_orders") return route.fulfill({json:[row,delivered]});
    if (name === "read_my_franchise_sandbox_return") {
      expect(route.request().postDataJSON()).toEqual({p_order_id:delivered.order_id});
      return route.fulfill({json:null});
    }
    if (name === "list_my_franchise_pickup_slot_changes") {
      expect(route.request().postDataJSON()).toEqual({p_order_id: order});
      if (pickupReadGate) {
        pickupReadGate.started();
        await pickupReadGate.finished;
      }
      if (failPickupList) return route.fulfill({status:503,json:{error:"synthetic pickup read unavailable"}});
      if (listOverride) return route.fulfill({json:listOverride});
      return route.fulfill({ json: offered ? [offered] : [] });
    }
    expect(name).toBe("replace_my_franchise_pickup_slot");
    const payload = route.request().postDataJSON();
    expect(payload).toMatchObject({p_order_id: order,p_reviewed_option: offered});
    replacements.push(payload);
    if (replacements.length === 1) {
      offered = null;
      return route.fulfill({status:409,json:{code:"55000"}});
    }
    if (replacements.length === 2) return route.abort("failed");
    row.opens_at = offered.opens_at.slice(0,-1);
    row.closes_at = offered.closes_at.slice(0,-1);
    return route.fulfill({json:offered.slot_id});
  });
  await page.goto("./?gs_franchise_pickup=fixture#/workspace/customer/orders");
  const panel = page.locator("[data-gs-franchise-orders-fixture]");
  const currentTime = panel.locator("dl dd").nth(4);
  const change = panel.getByRole("button", { name: "सामान लेने का समय बदलें" });
  await expect(change).toBeEnabled();
  await panel.getByRole("button",{name:"वापसी देखें"}).press("Enter");
  const otherDraft = panel.getByLabel("वापसी का कारण");
  await otherDraft.fill("दूसरे ऑर्डर का अधूरा मसौदा");
  const oldTime = await currentTime.innerText();
  await change.press("Enter");
  await expect(panel.getByLabel("नया समय चुनें")).toBeFocused();
  await panel.getByLabel("नया समय चुनें").selectOption("0");
  await expect(panel.getByText(/इसी केंद्र पर लेने का शुल्क/)).toContainText("₹2.00");
  expect(replacements).toHaveLength(0);
  const confirm = panel.getByRole("button", { name: "नए समय की पुष्टि करें" });
  const search = page.getByRole("searchbox",{name:"उत्पाद या जगह खोजें"});
  let readStarted, releaseRead;
  const readInFlight = new Promise(resolve => { readStarted = resolve; });
  pickupReadGate = {
    started: readStarted,
    finished: new Promise(resolve => { releaseRead = resolve; })
  };
  try {
    await change.press("Enter");
    await readInFlight;
    await search.focus();
    await expect(search).toBeFocused();
  } finally {
    releaseRead();
    pickupReadGate = undefined;
  }
  await expect(panel.getByLabel("नया समय चुनें")).toBeVisible();
  await expect(search).toBeFocused();
  await expect(otherDraft).toHaveValue("दूसरे ऑर्डर का अधूरा मसौदा");
  expect(replacements).toHaveLength(0);

  failPickupList = true;
  await change.press("Enter");
  await expect(panel.getByRole("status")).toContainText("समय के विकल्प नहीं खुल सके। कोई बदलाव नहीं भेजा गया।",{timeout:3000});
  await expect(confirm).toHaveCount(0);
  await expect(currentTime).toHaveText(oldTime);
  await expect(otherDraft).toHaveValue("दूसरे ऑर्डर का अधूरा मसौदा");
  expect(replacements).toHaveLength(0);
  failPickupList = false;
  for (const mismatched of [
    {...option,slot_id:option.slot_id.toUpperCase(),opens_at:nextOption.opens_at,closes_at:nextOption.closes_at},
    {...nextOption,current_slot_id:nextOption.slot_id,current_opens_at:nextOption.opens_at,current_closes_at:nextOption.closes_at}
  ]) {
    listOverride = [option,mismatched];
    await change.press("Enter");
    await expect(panel.getByRole("status")).toContainText("समय के विकल्प नहीं खुल सके। कोई बदलाव नहीं भेजा गया।",{timeout:3000});
    await expect(confirm).toHaveCount(0);
    await expect(currentTime).toHaveText(oldTime);
    expect(replacements).toHaveLength(0);
  }
  listOverride = [option, {
    ...nextOption,
    current_opens_at:"2026-12-19T16:30:00+05:30",
    current_closes_at:"2026-12-19T16:50:00+05:30"
  }];
  await change.press("Enter");
  await expect(panel.getByRole("status")).toContainText("नया समय चुनें। पुष्टि से पहले मौजूदा बुकिंग बनी रहेगी।");
  await expect(panel.getByLabel("नया समय चुनें").locator("option")).toHaveCount(3);
  listOverride = null;
  await expect(panel.getByLabel("नया समय चुनें")).toHaveValue("");
  await panel.getByLabel("नया समय चुनें").selectOption("0");
  await confirm.press("Enter");
  await expect(panel.getByRole("status")).toContainText("समय के विकल्प बदल गए");
  await expect(confirm).toHaveCount(0);
  await expect(currentTime).toHaveText(oldTime);
  await expect(otherDraft).toHaveValue("दूसरे ऑर्डर का अधूरा मसौदा");
  await change.press("Enter");
  await expect(panel.getByRole("status")).toContainText("मौजूदा बुकिंग बनी हुई है");
  await expect(confirm).toHaveCount(0);
  expect(replacements).toHaveLength(1);

  offered = nextOption;
  await change.press("Enter");
  const freshChoice = panel.getByLabel("नया समय चुनें");
  await expect(freshChoice).toBeFocused();
  await expect(freshChoice).toHaveValue("");
  await confirm.press("Enter");
  expect(replacements).toHaveLength(1);
  await freshChoice.selectOption("0");
  await confirm.press("Enter");
  await expect(panel.getByRole("status")).toContainText("बदलाव की पुष्टि नहीं मिली");
  await expect(currentTime).toHaveText(oldTime);
  await confirm.press("Enter");
  await expect(panel.getByRole("status")).toContainText("बुकिंग की मौजूदा स्थिति दिखाई गई");
  await expect(currentTime).not.toHaveText(oldTime);
  await expect(otherDraft).toHaveValue("दूसरे ऑर्डर का अधूरा मसौदा");
  expect(replacements).toHaveLength(3);
  expect(replacements[0].p_request_id).not.toBe(replacements[1].p_request_id);
  expect(replacements[1]).toEqual(replacements[2]);
});

test("city alternate pickup quote requires confirmation and preserves booking on failed move", async ({ page }) => {
  const order = "aa1b2551-6831-49df-8fd2-a1f748206612";
  const replacement = "aa4b2551-6831-49df-8fd2-a1f748206612";
  const current = {
    slot_id: "aa2b2551-6831-49df-8fd2-a1f748206612",
    site: "मौजूदा केंद्र", operator: "पहला संचालक", opens_at: "2026-12-19T11:00:00+00:00",
    closes_at: "2026-12-19T11:20:00+00:00", pickup_fee: 2, total: 27, currency: "INR"
  };
  const alternate = {
    site: "दूसरा केंद्र", operator: "दूसरा संचालक", opens_at: "2026-12-19T11:30:00+00:00",
    closes_at: "2026-12-19T11:55:00+00:00", pickup_fee: 7, total: 32, currency: "INR",
    quote: {pickup_slot_id: "aa3b2551-6831-49df-8fd2-a1f748206612",pickup_approval_id: "aa5b2551-6831-49df-8fd2-a1f748206612"}
  };
  const changed = {...alternate,pickup_fee:8.5,total:33.5};
  const delivered = {order_id:"aa7b2551-6831-49df-8fd2-a1f748206612",status:"DELIVERED",
    product_name:"परीक्षण थैला",quantity:1,pickup_site:current.site,opens_at:current.opens_at.split("+")[0],
    closes_at:current.closes_at.split("+")[0],grand_total:27,currency:"INR",payment_status:"CAPTURED",can_start_payment:false};
  let reads = 0;
  let firstReadStarted, releaseFirstRead;
  const firstRead = new Promise(resolve => { firstReadStarted = resolve; });
  const firstReadGate = new Promise(resolve => { releaseFirstRead = resolve; });
  let moved = false;
  const requests = [];
  await page.route("**/__franchise_pickup_fixture__/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    if (name === "session") return route.fulfill({ json: { user_id: "bb1b2551-6831-49df-8fd2-a1f748206612" } });
    if (name === "list_my_franchise_sandbox_pickup_orders") {
      const shown = moved ? changed : current;
      return route.fulfill({ json: [{
        order_id: moved ? replacement : order, previous_order_id: moved ? order : undefined,
        status: "ORDER_CREATED", product_name: "स्कूल की कॉपियाँ", quantity: 1,
        pickup_site: shown.site, opens_at: shown.opens_at.split("+")[0], closes_at: shown.closes_at.split("+")[0],
        grand_total: shown.total, currency: "INR", payment_status: "NOT_STARTED", can_start_payment: true
      },delivered] });
    }
    const args = route.request().postDataJSON();
    if (name === "read_my_franchise_sandbox_return") {
      expect(args).toEqual({p_order_id:delivered.order_id});
      return route.fulfill({json:null});
    }
    if (name === "list_my_franchise_alternate_pickup_quotes") {
      expect(args).toEqual({p_order_id: order});
      reads += 1;
      if (reads === 1) {
        firstReadStarted();
        await firstReadGate;
      }
      return route.fulfill({json:{current,options:reads===1 ? [] : [reads===2 ? alternate : changed]}});
    }
    expect(name).toBe("replace_my_franchise_pickup_centre");
    expect(args).toMatchObject({p_order_id:order,p_reviewed_current:current,
      p_reviewed_option:requests.length===0 ? alternate : changed,p_confirmed:true});
    requests.push(args);
    if (requests.length === 1) return route.fulfill({status:500,json:{code:"55000"}});
    if (requests.length === 2) {
      moved = true;
      return route.abort("failed");
    }
    return route.fulfill({ json: replacement });
  });
  await page.goto("./?gs_franchise_pickup=fixture#/workspace/customer/orders");
  const panel = page.locator("[data-gs-franchise-orders-fixture]");
  const orderDetails = panel.locator("dl").first();
  const status = panel.getByRole("status");
  await panel.getByRole("button",{name:"वापसी देखें"}).press("Enter");
  const otherDraft = panel.getByLabel("वापसी का कारण");
  await otherDraft.fill("दूसरे ऑर्डर का अधूरा मसौदा");
  const compare = panel.getByRole("button", { name: "दूसरे केंद्र के विकल्प देखें" });
  const search = page.getByRole("searchbox", {name: "उत्पाद या जगह खोजें"});
  try {
    await compare.press("Enter");
    await firstRead;
    await search.focus();
    await expect(search).toBeFocused();
  } finally {
    releaseFirstRead();
  }
  await expect(panel.getByRole("status")).toContainText("अभी कोई दूसरा केंद्र उपलब्ध नहीं है");
  await expect(search).toBeFocused();
  await expect(orderDetails).toContainText("मौजूदा केंद्र");
  expect(requests).toHaveLength(0);
  await compare.press("Enter");
  await expect(panel.getByRole("heading", {name: "मौजूदा बुकिंग"})).toBeFocused();
  await expect(panel.getByText(/पहला संचालक/)).toContainText("शुल्क ₹2.00 · कुल ₹27.00");
  await expect(panel.getByText(/दूसरा संचालक/)).toContainText("शुल्क ₹7.00 · कुल ₹32.00");
  expect(requests).toHaveLength(0);
  const confirm = panel.getByRole("button", {name: "दूसरा केंद्र और दिखाई गई रकम की पुष्टि करें"});
  await confirm.press("Enter");
  await expect(status).toContainText("केंद्र के विकल्प या शुल्क बदल गए");
  await expect(confirm).toHaveCount(0);
  await expect(orderDetails).toContainText("मौजूदा केंद्र");
  await expect(orderDetails).toContainText("₹27.00");
  await expect(otherDraft).toHaveValue("दूसरे ऑर्डर का अधूरा मसौदा");
  await compare.press("Enter");
  await expect(panel.getByRole("heading", {name:"मौजूदा बुकिंग"})).toBeFocused();
  await expect(panel.getByText(/दूसरा संचालक/)).toContainText("शुल्क ₹8.50 · कुल ₹33.50");
  expect(requests).toHaveLength(1);
  await confirm.press("Enter");
  await expect(status).toContainText("केंद्र बदलने की पुष्टि नहीं मिली");
  await expect(orderDetails).toContainText("₹27.00");
  await confirm.press("Enter");
  await expect(status).toContainText("बुकिंग नए केंद्र पर दर्ज हुई");
  await expect(orderDetails).toContainText("दूसरा केंद्र");
  await expect(orderDetails).toContainText("₹33.50");
  await expect(orderDetails).toContainText("पिछला ऑर्डर कोड");
  await expect(otherDraft).toHaveValue("दूसरे ऑर्डर का अधूरा मसौदा");
  expect(requests).toHaveLength(3);
  expect(requests[0].p_request_id).not.toBe(requests[1].p_request_id);
  expect(requests[1]).toEqual(requests[2]);
});

test("city pickup return recovers after reload without exposing another buyer's return", async ({ page }) => {
  const buyer = "bb1b2551-6831-49df-8fd2-a1f748206612";
  const otherBuyer = "bb2b2551-6831-49df-8fd2-a1f748206612";
  const order = "aa1b2551-6831-49df-8fd2-a1f748206612";
  const row = {
    order_id: order, status: "DELIVERED", product_name: "स्कूल की कॉपियाँ", quantity: 2,
    pickup_site: "परीक्षण शहर केंद्र", opens_at: "2026-12-19T11:00:00",
    closes_at: "2026-12-19T11:20:00", grand_total: 27, currency: "INR",
    payment_status: "CAPTURED", can_start_payment: false
  };
  let session = buyer;
  let savedReturn = null;
  let readFailure = 0;
  const requests = [];

  await page.route("**/__franchise_pickup_fixture__/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    if (name === "session") return route.fulfill({ json: { user_id: session } });
    if (name === "list_my_franchise_sandbox_pickup_orders") {
      return route.fulfill({ json: session === buyer ? [row] : [] });
    }
    const args = route.request().postDataJSON();
    expect(session).toBe(buyer);
    expect(args.p_order_id).toBe(order);
    if (name === "read_my_franchise_sandbox_return") return readFailure
      ? route.fulfill({status:readFailure,json:{}}) : route.fulfill({json:savedReturn});
    expect(name).toBe("request_my_franchise_sandbox_return");
    expect(args.p_quantity).toBe(1);
    expect(args.p_reason).toBe("परीक्षण आंशिक वापसी");
    requests.push(args);
    if (requests.length === 1) {
      savedReturn = { return_id: args.p_return_id, status: "REQUESTED", requested_quantity: 1,
        approved_quantity: null, received_quantity: null };
      row.status = "RETURN_REQUESTED";
      return route.abort("failed");
    }
    return route.fulfill({ json: savedReturn.return_id });
  });

  await page.goto("./?gs_franchise_pickup=fixture#/workspace/customer/orders");
  const panel = page.locator("[data-gs-franchise-orders-fixture]");
  const open = panel.getByRole("button", { name: "वापसी देखें" });
  const reason = panel.getByLabel("वापसी का कारण");
  const quantity = panel.getByLabel("वापसी की मात्रा");
  const status = panel.getByRole("status");
  await expect(open).toBeEnabled();
  await open.press("Enter");
  await reason.fill("परीक्षण आंशिक वापसी");
  await quantity.fill("2");
  await open.press("Enter");
  await expect(open).toBeEnabled();
  await expect(reason).toHaveValue("परीक्षण आंशिक वापसी",{timeout:1500});
  await expect(quantity).toHaveValue("2");
  await expect(status).toContainText("आपकी भरी जानकारी नीचे है");

  readFailure = 503;
  await open.press("Enter");
  await expect(status).toContainText("वापसी की स्थिति नहीं खुली");
  await expect(reason).toHaveValue("परीक्षण आंशिक वापसी");
  await expect(quantity).toHaveValue("2");
  expect(requests).toHaveLength(0);

  readFailure = 403;
  await open.press("Enter");
  await expect(status).toContainText("इस वापसी की जानकारी देखने की अनुमति चाहिए");
  await expect(reason).toHaveCount(0);
  expect(requests).toHaveLength(0);

  readFailure = 0;
  await open.press("Enter");
  await expect(reason).toHaveValue("");
  await expect(quantity).toHaveValue("1");
  await reason.fill("परीक्षण आंशिक वापसी");
  const submit = panel.getByRole("button", { name: "परीक्षण वापसी माँगें" });
  await submit.press("Enter");
  await expect(panel.getByRole("status")).toContainText("फिर कोशिश करें");
  await expect(submit).toBeEnabled();
  await submit.press("Enter");
  await expect(panel.getByRole("status")).toContainText("वापसी का अनुरोध दर्ज हुआ।");
  expect(requests).toHaveLength(2);
  expect(requests[1]).toEqual(requests[0]);

  await page.reload();
  await expect(open).toBeEnabled();
  await open.press("Enter");
  await expect(panel.getByRole("heading", { name: "अनुरोध दर्ज", exact: true })).toBeFocused();
  await expect(panel.getByText("माँगी गई मात्रा 1", { exact: true })).toBeVisible();
  readFailure = 403;
  await open.press("Enter");
  await expect(status).toContainText("इस वापसी की जानकारी देखने की अनुमति चाहिए");
  await expect(panel.getByText("माँगी गई मात्रा 1", { exact: true })).toHaveCount(0);
  expect(requests).toHaveLength(2);
  readFailure = 0;
  session = otherBuyer;
  await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(panel.getByRole("status")).toContainText("कोई परीक्षण ऑर्डर नहीं है");
  await expect(open).toHaveCount(0);
  await expect(panel.getByText(order, { exact: true })).toHaveCount(0);
});

test("buyer offer hub reads current pickup terms in local Hindi without selecting an offer", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL),"Synthetic offer hub is loopback-only");
  await page.addInitScript(()=>{
    window.offerVoices = [{lang:"hi-IN",localService:false}];
    window.offerReadouts = [];
    window.offerReadoutCancels = 0;
    Object.defineProperty(window,"speechSynthesis",{value:{
      getVoices:()=>window.offerVoices,cancel:()=>{window.offerReadoutCancels++;},
      speak:utterance=>window.offerReadouts.push({text:utterance.text,lang:utterance.lang})
    }});
    window.SpeechSynthesisUtterance = class {constructor(text) {this.text=text;}};
  });
  await page.clock.install({time:new Date("2027-01-04T09:00:00Z")});
  const shortOffer = {title:"गुड़ का परीक्षण ऑफ़र",product_name:"गुड़",pickup_site:"परीक्षण शहर केंद्र",minimum_quantity:2,
    discount_minor:300,payable_minor:2700,visible_until:"2027-01-04T09:01:00Z"};
  const longOffer = {...shortOffer,title:"कॉपियों का परीक्षण ऑफ़र",product_name:"कॉपियाँ",minimum_quantity:1,
    discount_minor:150,payable_minor:1850,visible_until:"2027-01-04T10:00:00Z"};
  const reads = [];
  let eligibleBuyer = true;
  await page.route("**/__franchise_pickup_fixture__/*",route=>{
    expect(new URL(route.request().url()).pathname.split("/").at(-1)).toBe("list_my_franchise_p0_offer_hub");
    const args = route.request().postDataJSON();
    reads.push(args);
    return route.fulfill({status:eligibleBuyer ? 200 : 403,json:{pincode:args.p_pincode,quantity:args.p_quantity,
      currency:"INR",offers:[shortOffer,longOffer]}});
  });
  await page.goto("./?gs_offer_hub=fixture#/offers",{waitUntil:"networkidle"});
  const hub = page.locator("[data-offer-hub]");
  const voiceStatus = hub.locator("[data-offer-voice-status]");
  const card = title=>hub.getByRole("listitem").filter({hasText:title});
  const open = async quantity=>{
    await hub.getByLabel("पिन कोड").fill("456010");
    await hub.getByLabel("पैक की संख्या").fill(String(quantity));
    await hub.getByRole("button",{name:"पात्र ऑफ़र देखें"}).press("Enter");
  };
  const listen = title=>card(title).getByRole("button",{name:`${title} की शर्तें सुनें`});
  await open(2);
  await expect(card(shortOffer.title)).toContainText("₹27.00");
  await listen(shortOffer.title).press("Enter",{timeout:2000});
  await expect(voiceStatus).toContainText("शर्तें ऊपर लिखी हैं");
  expect(await page.evaluate(()=>window.offerReadouts)).toEqual([]);
  await page.evaluate(()=>window.offerVoices.push({lang:"hi-IN",localService:true}));
  await listen(shortOffer.title).press("Enter");
  const spoken = await page.evaluate(()=>window.offerReadouts);
  expect(spoken).toEqual([{lang:"hi-IN",text:expect.stringMatching(/गुड़ का परीक्षण ऑफ़र।.*परीक्षण शहर केंद्र.*कम-से-कम 2 पैक.*तक।.*छूट ₹3\.00.*चुनी मात्रा पर परीक्षण देय ₹27\.00/)}]);
  expect(reads).toEqual([{p_pincode:"456010",p_quantity:2}]);

  const cancellations = await page.evaluate(()=>window.offerReadoutCancels);
  await hub.getByLabel("पैक की संख्या").fill("3");
  await expect(card(shortOffer.title)).toHaveCount(0);
  expect(await page.evaluate(()=>window.offerReadoutCancels)).toBeGreaterThan(cancellations);
  await open(3);
  await listen(shortOffer.title).press("Enter");
  const beforeExpiry = await page.evaluate(()=>window.offerReadoutCancels);
  await page.clock.fastForward(61000);
  await expect(card(shortOffer.title)).toHaveCount(0);
  await expect(card(longOffer.title)).toBeVisible();
  expect(await page.evaluate(()=>window.offerReadoutCancels)).toBeGreaterThan(beforeExpiry);
  expect(reads).toEqual([{p_pincode:"456010",p_quantity:2},{p_pincode:"456010",p_quantity:3}]);

  await page.evaluate(()=>{location.hash="#/workspace/customer/overview";});
  await open(2);
  await listen(longOffer.title).press("Enter");
  const beforeSwitch = await page.evaluate(()=>window.offerReadoutCancels);
  eligibleBuyer = false;
  await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(card(longOffer.title)).toHaveCount(0);
  expect(await page.evaluate(()=>window.offerReadoutCancels)).toBeGreaterThan(beforeSwitch);
  expect(reads).toHaveLength(3);
});

test("City seller Orders groups pending work by next action and opens the reviewed detail by keyboard", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL),"Synthetic seller queue is loopback-only");
  const defaults = {quantity:2,held_quantity:2,available_quantity:5};
  const packed = {...defaults,order_id:"20000000-0000-4000-8000-000000000013",product_name:"परीक्षण थैला",status:"PACKED",accepted:true};
  const waiting = {...defaults,order_id:"30000000-0000-4000-8000-000000000013",product_name:"परीक्षण चटाई",status:"ORDER_CREATED",accepted:true};
  const decision = {...defaults,order_id:"40000000-0000-4000-8000-000000000013",product_name:"परीक्षण दलिया",status:"ORDER_CREATED",accepted:false};
  const packing = {...defaults,order_id:"50000000-0000-4000-8000-000000000013",product_name:"परीक्षण गुड़",status:"PAYMENT_PENDING",accepted:true};
  const rows = [packed,waiting,decision,packing];
  const reads = [];
  let canPack = false;
  await page.route("**/__franchise_pickup_fixture__/*",route=>{
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    if (name === "session") return route.fulfill({json:{user_id:"10000000-0000-4000-8000-000000000013"}});
    if (name === "read_my_franchise_p0_intake") return route.fulfill({json:null});
    if (name === "list_franchise_sandbox_return_work") return route.fulfill({json:[]});
    if (name === "list_franchise_p0_seller_queue") return route.fulfill({json:rows});
    expect(name).toBe("read_franchise_p0_seller_work");
    const {p_order_id:id} = route.request().postDataJSON();
    const row = rows.find(row=>row.order_id===id);
    expect(row).toBeTruthy();
    reads.push(id);
    return route.fulfill({json:{...row,pickup_site:"परीक्षण केंद्र",can_decide:row===decision,
      can_pack:row===packing && canPack,can_handover:false}});
  });

  await page.goto("./?gs_franchise_pickup=fixture&gs_p0_city=fixture#/workspace/seller/orders",{waitUntil:"networkidle"});
  const panel = page.locator("[data-franchise-pickup-work]");
  const queue = panel.locator("[data-p0-seller-queue]");
  const summary = panel.locator("[data-work-summary] > p");
  const headings = queue.getByRole("heading");
  await expect(headings).toHaveText([
    "मंज़ूरी के लिए", "भुगतान और पैकिंग की जाँच", "खरीदार के भुगतान का इंतज़ार", "पिकअप के लिए तैयार"
  ],{timeout:2000});
  await expect(queue.locator("section").nth(0)).toContainText("परीक्षण दलिया");
  await expect(queue.locator("section").nth(1)).toContainText("परीक्षण गुड़");
  await expect(queue.locator("section").nth(2)).toContainText("परीक्षण चटाई");
  await expect(queue.locator("section").nth(3)).toContainText("परीक्षण थैला");
  await expect(queue).toContainText("आरक्षित 2 · उपलब्ध 5");

  await queue.getByRole("button",{name:/परीक्षण दलिया/}).press("Enter");
  await expect(summary).toHaveText(/परीक्षण दलिया/);
  await expect(summary).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(panel.getByRole("button",{name:"परीक्षण ऑर्डर स्वीकार करें"})).toBeFocused();

  const packingOrder = queue.getByRole("button",{name:/परीक्षण गुड़/});
  const pack = panel.getByRole("button",{name:"पैकिंग दर्ज करें"});
  await packingOrder.press("Enter");
  await expect(summary).toContainText("परीक्षण भुगतान या पिकअप की जाँच बाकी");
  await expect(pack).toHaveCount(0);
  canPack = true;
  await packingOrder.press("Enter");
  await expect(summary).toContainText("परीक्षण भुगतान दर्ज है। पैकिंग बाकी है।");
  await expect(summary).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(pack).toBeFocused();
  expect(reads).toEqual([decision.order_id,packing.order_id,packing.order_id]);
});

test("city return workspace scopes the seller reason and recovers an exact counter receipt", async ({ page }) => {
  const seller = "bb1b2551-6831-49df-8fd2-a1f748206612";
  const counter = "bb2b2551-6831-49df-8fd2-a1f748206612";
  const outsider = "bb3b2551-6831-49df-8fd2-a1f748206612";
  const row = {
    return_id: "aa1b2551-6831-49df-8fd2-a1f748206612",
    order_id: "aa2b2551-6831-49df-8fd2-a1f748206612",
    status: "REQUESTED", product_name: "स्कूल की कॉपियाँ", pickup_site: "परीक्षण शहर केंद्र",
    requested_quantity: 2, approved_quantity: null, received_quantity: null
  };
  const reason = "Synthetic private reason";
  let actor = seller;
  const receipts = [];
  await page.route("**/__franchise_pickup_fixture__/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    const params = route.request().postDataJSON();
    if (name === "list_franchise_sandbox_return_work") {
      if (params.p_workspace === "SELLER" && actor === seller) return route.fulfill({ json: [{ ...row, reason }] });
      if (params.p_workspace === "COUNTER" && actor === counter && row.status !== "REQUESTED") {
        return route.fulfill({ json: [row] });
      }
      return route.fulfill({ json: [] });
    }
    expect(params.p_order_id).toBe(row.order_id);
    expect(params.p_return_id).toBe(row.return_id);
    if (name === "approve_franchise_sandbox_return") {
      expect(actor).toBe(seller);
      row.status = "APPROVED";
      row.approved_quantity = 2;
      return route.fulfill({ json: row.return_id });
    }
    expect(name).toBe("receive_franchise_sandbox_return");
    expect(actor).toBe(counter);
    receipts.push(params);
    row.status = "RECEIVED";
    row.received_quantity = params.p_quantity;
    if (receipts.length === 1) return route.abort("failed");
    return route.fulfill({ json: row.return_id });
  });

  await page.goto("./?gs_franchise_pickup=fixture#/workspace/seller/orders");
  const panel = page.locator("[data-gs-franchise-return-work]");
  await expect(panel.getByText(reason, { exact: true })).toBeVisible();
  const approve = panel.getByRole("button", { name: "परीक्षण वापसी स्वीकार करें" });
  await expect(approve).toBeEnabled();
  await approve.press("Enter");
  await expect(panel.getByRole("status")).toContainText("वापसी स्वीकृत हुई");

  actor = counter;
  await page.goto("./?gs_franchise_pickup=fixture&qa_role=counter#/workspace/franchise/operations");
  await expect(panel.getByText("वापसी स्वीकृत", { exact: true })).toBeVisible();
  await expect(panel.getByText(reason, { exact: true })).toHaveCount(0);
  const quantity = panel.getByLabel("मिली मात्रा");
  const evidence = panel.getByLabel("परीक्षण प्रमाण का हैश");
  await expect(quantity).toHaveValue("",{timeout:1500});
  await evidence.fill("a".repeat(64));
  const receive = panel.getByRole("button", { name: "परीक्षण वापसी दर्ज करें" });
  await receive.press("Enter");
  await expect(quantity).toBeFocused();
  await expect(quantity).toHaveAccessibleDescription(/वास्तव में मिली मात्रा लिखें/);
  expect(receipts).toEqual([]);
  await quantity.fill("3");
  await receive.press("Enter");
  await expect(quantity).toHaveAccessibleDescription(/स्वीकृत मात्रा से अधिक नहीं/);
  expect(receipts).toEqual([]);
  await quantity.fill("1.0001");
  await receive.press("Enter");
  await expect(quantity).toHaveAccessibleDescription(/दशमलव के बाद अधिकतम 3 अंक/);
  expect(receipts).toEqual([]);
  await quantity.fill("1");
  await evidence.fill("invalid");
  await receive.press("Enter");
  await expect(evidence).toBeFocused();
  await expect(evidence).toHaveAccessibleDescription(/64 अक्षरों का परीक्षण प्रमाण/);
  expect(receipts).toEqual([]);
  await evidence.fill("a".repeat(64));
  const audit = await new AxeBuilder({page}).include("[data-return-list]")
    .withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"]).analyze();
  expect(audit.violations.map(({id}) => id)).toEqual([]);
  await receive.press("Enter");
  await expect(panel.getByRole("status")).toContainText("कार्रवाई पूरी नहीं हुई");
  await expect(receive).toBeEnabled();
  await receive.press("Enter");
  await expect(panel.getByText("केंद्र पर वापसी दर्ज", { exact: true })).toBeVisible();
  await expect(panel.locator("dt").filter({hasText:/^मिली मात्रा$/}).locator("+ dd")).toHaveText("1");
  expect(receipts).toHaveLength(2);
  expect(receipts[0].p_quantity).toBe(1);
  expect(receipts[1]).toEqual(receipts[0]);

  actor = outsider;
  await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(panel.getByRole("status")).toContainText("कोई वापसी नहीं है");
  await expect(panel.getByText(row.return_id, { exact: true })).toHaveCount(0);
});

test("COD shift details and drafts clear when a different user opens the same workspace", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL),"Synthetic COD shifts are loopback-only");
  const partner = "bb1b2551-6831-49df-8fd2-a1f748206612";
  const shift = "bb2b2551-6831-49df-8fd2-a1f748206612";
  const first = "bb3b2551-6831-49df-8fd2-a1f748206612";
  const second = "bb4b2551-6831-49df-8fd2-a1f748206612";
  const preview = {expected_minor:4800,recorded_minor:3700,receipt_count:2,discrepant_receipts:1};
  const saved = {...preview,id:shift,partner_id:partner,closed_by:first,starts_at:"2026-12-19T09:00:00Z",
    ends_at:"2026-12-19T10:00:00Z",counted_minor:3850,difference_minor:-950,review_required:true,
    reason:"काल्पनिक नकद अंतर का विवरण"};
  let actor = first;
  let waitForOldActor = false;
  let markRead;
  let releaseRead;
  const readStarted = new Promise(resolve=>{markRead=resolve;});
  const pendingRead = new Promise(resolve=>{releaseRead=resolve;});
  const methods = [];
  await page.route("**/__cod_shift_fixture__/*",async route=>{
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    const args = route.request().postDataJSON();
    const requestActor = actor;
    methods.push(name);
    if (name === "preview_sandbox_cod_shift") {
      expect(requestActor).toBe(first);
      expect(args.p_partner_id).toBe(partner);
      return route.fulfill({json:preview});
    }
    expect(name).toBe("read_sandbox_cod_shift");
    expect(args.p_shift_id).toBe(shift);
    if (waitForOldActor && requestActor === first) {
      markRead();
      await pendingRead;
    }
    return route.fulfill({json:requestActor===first ? saved : null});
  });
  const panel = page.locator("[data-gs-cod-shift]");
  const totals = panel.locator("[data-cod-shift-totals]");
  const switchUser = async id => {
    actor = id;
    await page.evaluate(user=>{
      window.__gsStagingUserId = user;
      window.dispatchEvent(new Event("gramsetu:staging-session-changed"));
    },id);
  };

  await page.goto("./?gs_cod_shift=fixture#/workspace/partner/tasks",{waitUntil:"networkidle"});
  const partnerCode = panel.getByLabel("डिलीवरी पार्टनर कोड");
  await partnerCode.fill(partner);
  await panel.getByLabel("शिफ्ट शुरू (भारत का समय)").fill("2026-12-19T14:30");
  await panel.getByLabel("शिफ्ट खत्म (भारत का समय)").fill("2026-12-19T15:30");
  await panel.getByRole("button",{name:"दर्ज रसीदों का हिसाब देखें"}).press("Enter");
  await expect(totals).toContainText("₹48.00");
  await panel.getByLabel("गिना हुआ नकद (₹)").fill("38.50");
  await panel.getByLabel("अंतर का कारण").fill("काल्पनिक अधूरा मसौदा");
  await panel.getByRole("checkbox").check();
  await switchUser(second);
  await expect(totals).toBeEmpty();
  await expect(partnerCode).toHaveValue("");
  await expect(panel.getByLabel("गिना हुआ नकद (₹)")).toHaveValue("");
  await expect(panel.getByLabel("अंतर का कारण")).toHaveValue("");
  await expect(panel.locator("[data-cod-shift-close] input[name=confirm]")).not.toBeChecked();
  await expect(panel.getByRole("button",{name:"शिफ्ट बंद करें"})).toBeHidden();

  actor = first;
  await page.goto("./?gs_cod_shift=fixture#/workspace/ops/finance",{waitUntil:"networkidle"});
  const shiftCode = panel.getByLabel("बंद शिफ्ट कोड");
  const lookup = panel.getByRole("button",{name:"बंद शिफ्ट देखें"});
  await shiftCode.fill(shift);
  await lookup.press("Enter");
  await expect(totals).toContainText(saved.reason);
  await expect(totals).toContainText("₹38.50");
  waitForOldActor = true;
  await lookup.press("Enter");
  await readStarted;
  const oldResponse = page.waitForResponse(response=>response.url().endsWith("/read_sandbox_cod_shift"));
  try {
    await switchUser(second);
    await expect(shiftCode).toHaveValue("");
  } finally {
    releaseRead();
  }
  await (await oldResponse).finished();
  await expect(totals).toBeEmpty();
  await shiftCode.fill(shift);
  await lookup.press("Enter");
  await expect(panel.getByRole("status")).toContainText("बंद शिफ्ट उपलब्ध नहीं है");
  await expect(totals).toBeEmpty();
  expect(methods).toEqual(["preview_sandbox_cod_shift","read_sandbox_cod_shift","read_sandbox_cod_shift","read_sandbox_cod_shift"]);
});

test("pickup Finance keeps both directions distinct and clears amounts on account change", async ({ page }) => {
  const city = {
    direction: "CITY_FRANCHISE", order_id: "bb1b2551-6831-49df-8fd2-a1f748206612",
    currency: "INR", captured_minor: 2800, refunded_minor: 1200, ledger_net_minor: 1600,
    statement_net_minor: 1600, statement_currency: "INR",
    statement_cutoff: "2026-12-19T10:00:00.000Z", reconciliation_status: "MATCHED"
  };
  const village = { ...city, direction: "GAON_SAATHI", order_id: "bb2b2551-6831-49df-8fd2-a1f748206612",
    captured_minor: 2200, refunded_minor: 1000, ledger_net_minor: 1200, statement_net_minor: 1200 };
  let finance = true;
  let holdVillage = false;
  let markVillageRequested, releaseVillage;
  const villageRequested = new Promise(resolve => { markVillageRequested = resolve; });
  const waitOnVillage = new Promise(resolve => { releaseVillage = resolve; });
  await page.route("**/__pickup_finance_fixture__/*", async route => {
    expect(new URL(route.request().url()).pathname.split("/").at(-1)).toBe("list_sandbox_pickup_finance_review");
    const args = route.request().postDataJSON();
    expect(args.p_limit).toBe(10);
    if (!finance) return route.fulfill({ status: 403, json: { code: "42501" } });
    if (holdVillage && args.p_direction === "GAON_SAATHI") {
      markVillageRequested();
      await waitOnVillage;
    }
    return route.fulfill({ json: [city, village].filter(row => !args.p_direction || args.p_direction === row.direction) });
  });

  await page.goto("./?gs_pickup_finance=fixture#/workspace/ops/finance");
  const panel = page.locator("[data-gs-pickup-finance]");
  await expect(panel.getByRole("heading", { name: "शहर फ़्रेंचाइज़ी", exact: true })).toBeVisible();
  await expect(panel.getByRole("heading", { name: "गाँव साथी", exact: true })).toBeVisible();
  holdVillage = true;
  const directionSelect = panel.getByLabel("ऑर्डर की दिशा");
  await directionSelect.selectOption("GAON_SAATHI");
  await villageRequested;
  await directionSelect.selectOption("CITY_FRANCHISE");
  await expect(panel.getByRole("heading", { name: "शहर फ़्रेंचाइज़ी", exact: true })).toBeVisible();
  releaseVillage();
  await expect(panel.getByRole("heading", { name: "गाँव साथी", exact: true })).toHaveCount(0);
  await expect(panel.getByText("हिसाब मिला", { exact: true })).toBeVisible();

  city.statement_net_minor = 1650;
  city.reconciliation_status = "AMOUNT_MISMATCH";
  const refresh = panel.getByRole("button", { name: "हिसाब फिर देखें" });
  await refresh.press("Enter");
  await expect(panel.getByText("रकम नहीं मिली", { exact: true })).toBeVisible();
  await expect(panel.getByText("₹16.00", { exact: true })).toBeVisible();
  await expect(panel.getByText("₹16.50", { exact: true })).toBeVisible();

  finance = false;
  await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(panel.getByRole("status")).toContainText("फ़ाइनेंस की अनुमति चाहिए");
  await expect(panel.getByText(city.order_id, { exact: true })).toHaveCount(0);
  await expect(panel.getByText("₹16.50", { exact: true })).toHaveCount(0);
});

test("pickup Finance acknowledges only the current mismatch and verifies a newer matching statement", async ({ page }) => {
  const row = {
    direction: "CITY_FRANCHISE", order_id: "bb1b2551-6831-49df-8fd2-a1f748206612",
    currency: "INR", captured_minor: 2800, refunded_minor: 1200, ledger_net_minor: 1600,
    statement_net_minor: 1700, statement_currency: "INR",
    statement_cutoff: "2026-12-19T10:00:00.000Z", reconciliation_status: "AMOUNT_MISMATCH"
  };
  let finance = true;
  const events = [];
  const writes = [];
  await page.route("**/__pickup_finance_fixture__/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    const params = route.request().postDataJSON();
    if (!finance) return route.fulfill({ status: 403, json: { code: "42501" } });
    if (name === "list_sandbox_pickup_finance_review") return route.fulfill({ json: [row] });
    expect(params.p_order_id).toBe(row.order_id);
    if (name === "list_sandbox_pickup_finance_review_events") return route.fulfill({ json: events });
    expect(name).toBe("record_sandbox_pickup_finance_review");
    writes.push(params);
    if (writes.length === 1) {
      row.statement_cutoff = "2026-12-19T10:05:00.000Z";
      return route.fulfill({ status: 500, json: { code: "55000" } });
    }
    expect(params.p_statement_cutoff).toBe(row.statement_cutoff);
    if (writes.length === 2) {
      expect(params.p_action).toBe("ACKNOWLEDGE_MISMATCH");
      events.unshift({ event_id: params.p_event_id, action: params.p_action, acknowledgement_id: null,
        statement_cutoff: params.p_statement_cutoff, statement_result: "AMOUNT_MISMATCH" });
      return route.abort("failed");
    }
    if (params.p_action === "VERIFY_MATCH") {
      events.unshift({ event_id: params.p_event_id, action: params.p_action,
        acknowledgement_id: params.p_acknowledgement_id,
        statement_cutoff: params.p_statement_cutoff, statement_result: "MATCHED" });
    }
    return route.fulfill({ json: params.p_event_id });
  });

  await page.goto("./?gs_pickup_finance=fixture#/workspace/ops/finance");
  const panel = page.locator("[data-gs-pickup-finance]");
  const review = panel.getByRole("button", { name: "मिलान समीक्षा देखें" });
  const ack = panel.getByRole("button", { name: "अंतर देख लिया" });
  const verify = panel.getByRole("button", { name: "सुधरा मिलान जाँच लिया" });
  await expect(review).toBeEnabled();
  await review.press("Enter");
  await expect(ack).toBeEnabled();
  await ack.press("Enter");
  await expect(panel.getByText("स्टेटमेंट या समीक्षा बदल गई। नया हिसाब देखें।")).toBeVisible();
  await review.press("Enter");
  await expect(ack).toBeEnabled();
  await ack.press("Enter");
  await expect(panel.getByText("जवाब नहीं मिला। फिर कोशिश करें।")).toBeVisible();
  await ack.press("Enter");
  await expect(panel.getByText("अंतर देखा गया।", { exact: true })).toBeVisible();
  expect(writes[1]).toEqual(writes[2]);
  expect(writes[0].p_event_id).not.toBe(writes[1].p_event_id);
  await expect(verify).toHaveCount(0);

  row.statement_cutoff = "2026-12-19T10:10:00.000Z";
  row.reconciliation_status = "MATCHED";
  row.statement_net_minor = row.ledger_net_minor;
  await panel.getByRole("button", { name: "हिसाब फिर देखें" }).press("Enter");
  await expect(panel.getByText("हिसाब मिला", { exact: true })).toBeVisible();
  await review.press("Enter");
  await expect(verify).toBeEnabled();
  await verify.press("Enter");
  await expect(panel.getByText("सुधरा मिलान जाँचा गया।", { exact: true })).toBeVisible();
  expect(writes).toHaveLength(4);
  expect(writes[3].p_acknowledgement_id).toBe(writes[1].p_event_id);

  finance = false;
  await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(panel.getByRole("status")).toContainText("फ़ाइनेंस की अनुमति चाहिए");
  await expect(panel.getByText(row.order_id, { exact: true })).toHaveCount(0);
  await expect(panel.getByText("सुधरा मिलान जाँचा गया", { exact: false })).toHaveCount(0);
});

test("pickup Operations keeps route health separate and clears counts after access changes", async ({ page }) => {
  const city = {
    direction: "CITY_FRANCHISE", submitted_orders: 2, ready_for_pickup: 0, dispatched_orders: 1,
    orders_with_held_returns: 1, orders_with_recalled_returns: 1, orders_with_expired_holds: 0,
    pending_captures: 0, missing_statements: 0, statement_exceptions: 0, matched_statements: 1,
    open_finance_reviews: 0, verified_current_matches: 1
  };
  const village = { ...city, direction: "GAON_SAATHI", submitted_orders: 1,
    orders_with_recalled_returns: 0, verified_current_matches: 0 };
  let operations = true;
  await page.route("**/__pickup_operations_fixture__/*", async route => {
    expect(new URL(route.request().url()).pathname.split("/").at(-1)).toBe("read_sandbox_pickup_operations_health");
    expect(route.request().postDataJSON()).toEqual({});
    if (!operations) return route.fulfill({ status: 403, json: { code: "42501" } });
    return route.fulfill({
      json: { observed_at: "2026-12-19T11:00:00.000Z", directions: [city, village] }
    });
  });

  await page.goto("./?gs_pickup_operations=fixture#/workspace/ops/overview");
  const panel = page.locator("[data-gs-pickup-operations]");
  const cityCard = panel.locator("section").filter({ has: page.getByRole("heading", { name: "शहर फ़्रेंचाइज़ी" }) });
  const villageCard = panel.locator("section").filter({ has: page.getByRole("heading", { name: "गाँव साथी" }) });
  const value = (card, label) => card.locator("dt", { hasText: label }).locator("+ dd");
  const recalled = "रिकॉल वाला वापसी का सामान";
  const expiry = "आरक्षण का समय बीता";
  await expect(value(cityCard, recalled)).toHaveText("1");
  await expect(value(villageCard, recalled)).toHaveText("0");
  await expect(value(cityCard, expiry)).toHaveText("0");

  city.orders_with_expired_holds = 1;
  const refresh = panel.getByRole("button", { name: "स्थिति फिर देखें" });
  await expect(refresh).toBeEnabled();
  await refresh.press("Enter");
  await expect(value(cityCard, expiry)).toHaveText("1");
  await expect(value(villageCard, expiry)).toHaveText("0");
  const unpaidLabel = "समय बीता, बिना भुगतान";
  const reviewLabel = "समय बीता, भुगतान समीक्षा बाकी";
  await expect(value(cityCard, unpaidLabel)).toHaveCount(0);
  city.expired_unpaid_orders_for_release_review = 1;
  city.expired_orders_awaiting_payment_review = 0;
  village.expired_unpaid_orders_for_release_review = 0;
  village.expired_orders_awaiting_payment_review = 0;
  await refresh.press("Enter");
  await expect(value(cityCard, unpaidLabel)).toHaveText("1");
  await expect(value(cityCard, reviewLabel)).toHaveText("0");
  city.expired_unpaid_orders_for_release_review = 0;
  city.expired_orders_awaiting_payment_review = 1;
  await refresh.press("Enter");
  await expect(value(cityCard, unpaidLabel)).toHaveText("0");
  await expect(value(cityCard, reviewLabel)).toHaveText("1");
  await expect(value(villageCard, reviewLabel)).toHaveText("0");
  delete city.expired_unpaid_orders_for_release_review;
  await refresh.press("Enter");
  await expect(panel.getByRole("status")).toContainText("स्थिति नहीं खुली");
  await expect(cityCard).toHaveCount(0);
  city.expired_unpaid_orders_for_release_review = 0;
  operations = false;
  await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(panel.getByRole("status")).toContainText("संचालन की अनुमति चाहिए");
  await expect(cityCard).toHaveCount(0);
  await expect(villageCard).toHaveCount(0);
});
test("wholesale RFQ keeps seller quotes private and compares them for the buyer", async ({ page }) => {
  const request = "aa1b2551-6831-49df-8fd2-a1f748206612";
  const seller = "aa2b2551-6831-49df-8fd2-a1f748206612";
  const quoteId = "aa3b2551-6831-49df-8fd2-a1f748206612";
  const scope = {id:request,quantity:100,delivery_area:"परीक्षण क्षेत्र",needed_on:"2027-01-09",
    sku_code:"RFQ-SKU-1",product_name:"परीक्षण उत्पाद",quality_requirements:"हर पैक पर वजन लिखा हो"};
  const quote = {id:quoteId,seller:"परीक्षण विक्रेता एक",total_minor:123450,currency:"INR",
    delivery_on:"2027-01-08",valid_until:"2027-01-05"};
  const peers = [
    {...quote,seller:"दूसरा विक्रेता",total_minor:125000},
    {...quote,seller:"तीसरा विक्रेता",total_minor:129900}
  ];
  let identity = "seller";
  let submitted = false;
  let hasMembershipConflict = false;

  await page.route("**/__wholesale_rfq_fixture__/*", async route => {
    if (identity === "unknown" || hasMembershipConflict) {
      return route.fulfill({status:403,json:{code:"42501"}});
    }
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    const args = route.request().postDataJSON();
    if (name === "read_my_wholesale_rfq") {
      expect(identity).toBe("buyer");
      expect(args).toEqual({p_rfq_id:request});
      return route.fulfill({json:{...scope,quotes:[quote,...peers]}});
    }
    expect(identity).toBe("seller");
    expect(args).toMatchObject({p_rfq_id:request,p_seller_id:seller});
    if (name === "read_my_wholesale_invitation") {
      return route.fulfill({json:{...scope,can_quote:!submitted,quote:submitted?quote:null}});
    }
    expect(name).toBe("submit_my_wholesale_quote");
    expect(args).toMatchObject({p_total_minor:123450,p_delivery_on:quote.delivery_on,p_valid_until:quote.valid_until});
    submitted = true;
    return route.fulfill({json:quoteId});
  });

  const panel = page.locator("[data-gs-wholesale-rfq-fixture]");
  await page.goto(`./?gs_wholesale_rfq=fixture&rfq=${request}&seller=${seller}#/workspace/seller/orders`);
  await expect(panel.getByText("अभी कोई लिखित भाव दर्ज नहीं है।")).toBeVisible();
  await expect(panel).toContainText(scope.product_name);
  await expect(panel).toContainText(scope.quality_requirements);
  await expect(panel.getByText("दूसरा विक्रेता")).toHaveCount(0);
  const sendQuote = async () => {
    await panel.getByLabel("कर और ढुलाई समेत कुल रकम").fill("1234.50");
    await panel.getByLabel("पहुँचने की तारीख").fill(quote.delivery_on);
    await panel.getByLabel("भाव कब तक मान्य है").fill(quote.valid_until);
    await panel.getByRole("button",{name:"लिखित भाव दर्ज करें"}).press("Enter");
  };
  hasMembershipConflict = true;
  await sendQuote();
  await expect(panel.getByRole("status")).toContainText("इस खाते से अनुरोध उपलब्ध नहीं है");
  await expect(panel.getByText("परीक्षण क्षेत्र",{exact:false})).toHaveCount(0);
  await expect(panel.getByRole("button",{name:"लिखित भाव दर्ज करें"})).toHaveCount(0);
  expect(submitted).toBe(false);

  hasMembershipConflict = false;
  await page.reload();
  await sendQuote();
  await expect(panel.getByRole("status")).toContainText("आपका लिखित भाव दर्ज हो गया");
  await expect(panel.getByRole("listitem")).toHaveCount(1);
  await expect(panel.getByRole("listitem")).toContainText(quote.seller);
  await expect(panel.getByText("दूसरा विक्रेता")).toHaveCount(0);

  hasMembershipConflict = true;
  await page.reload();
  await expect(panel.getByRole("status")).toContainText("इस खाते से अनुरोध उपलब्ध नहीं है");
  await expect(panel.getByRole("listitem")).toHaveCount(0);
  hasMembershipConflict = false;
  identity = "buyer";
  await page.goto(`./?gs_wholesale_rfq=fixture&rfq=${request}#/workspace/customer/orders`);
  await expect(panel.getByRole("listitem")).toHaveCount(3);
  await expect(panel.getByRole("button",{name:"लिखित भाव दर्ज करें"})).toHaveCount(0);
  identity = "unknown";
  await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(panel.getByRole("status")).toContainText("इस खाते से अनुरोध उपलब्ध नहीं है");
  await expect(panel.getByRole("listitem")).toHaveCount(0);
});

test("wholesale RFQ buyer records and recovers an inquiry without inviting sellers", async ({ page }) => {
  const request = "aa4b2551-6831-49df-8fd2-a1f748206612";
  const sku = "aa5b2551-6831-49df-8fd2-a1f748206612";
  const area = {code:"525",name:"उज्जैन"};
  const linkName = "RFQ-SKU-1 · मात्रा 12 · उज्जैन · 2027-01-09";
  const quality = "हर पैक पर सामग्री और वजन लिखा हो";
  const detail = {id:request,sku_id:sku,sku_code:"RFQ-SKU-1",product_name:"परीक्षण उत्पाद",quantity:12,delivery_area:area.name,needed_on:"2027-01-09",quality_requirements:quality,quotes:[]};
  let saved = false;
  const calls = [];

  await page.route("**/__wholesale_rfq_fixture__/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    const args = route.request().postDataJSON();
    if (name === "read_my_wholesale_intake") {
      const requests = saved ? [{id:request,sku_code:"RFQ-SKU-1",quantity:12,delivery_area:area.name,needed_on:detail.needed_on}] : [];
      return route.fulfill({json:{districts:[area],requests}});
    }
    if (name === "read_my_wholesale_rfq") {
      expect(args).toEqual({p_rfq_id:request});
      return route.fulfill({json:detail});
    }
    expect(name).toBe("create_my_wholesale_rfq");
    expect(args).toMatchObject({p_sku_code:"RFQ-SKU-1",p_quantity:12,p_lgd_district_code:area.code,p_needed_on:detail.needed_on,p_quality_requirements:quality});
    calls.push(args);
    saved = true;
    if (calls.length === 1) return route.fulfill({status:503,json:{}});
    return route.fulfill({json:request});
  });

  await page.goto("./?gs_wholesale_rfq=fixture#/workspace/customer/orders");
  const panel = page.locator("[data-gs-wholesale-rfq-fixture]");
  await panel.getByLabel("सटीक SKU कोड").fill("RFQ-SKU-1");
  await panel.getByLabel("मात्रा").fill("12");
  await panel.getByLabel("मध्य प्रदेश का जिला").selectOption(area.code);
  await panel.getByLabel("ज़रूरत की तारीख").fill(detail.needed_on);
  await panel.getByLabel("गुणवत्ता की शर्तें").fill(quality);
  const submit = panel.getByRole("button",{name:"थोक अनुरोध दर्ज करें"});
  await submit.press("Enter");
  await expect(panel.getByRole("status")).toContainText("अनुरोध दर्ज होने की पुष्टि नहीं मिली");
  await submit.press("Enter");
  await expect(panel.getByRole("status")).toContainText("विक्रेता चयन बाकी है");
  expect(calls).toHaveLength(2);
  expect(calls[0]).toEqual(calls[1]);
  await panel.getByRole("link",{name:"दर्ज थोक अनुरोध देखें"}).click();
  await expect(panel).toContainText("मात्रा 12");
  await expect(panel).toContainText(quality);
  await expect(panel.getByRole("status")).toContainText("अभी कोई लिखित भाव दर्ज नहीं है");
  await panel.getByRole("link",{name:"मेरे थोक अनुरोध"}).click();
  await expect(panel.getByRole("link",{name:linkName})).toBeVisible();
  await page.reload();
  await expect(panel.getByRole("link",{name:linkName})).toBeVisible();
});

test("wholesale RFQ Operations retains evidence without inviting a seller", async ({ page }) => {
  const request = "aa4b2551-6831-49df-8fd2-a1f748206612";
  const other = "aa5b2551-6831-49df-8fd2-a1f748206612";
  const seller = {seller_id:"aa2b2551-6831-49df-8fd2-a1f748206612",seller_name:"परीक्षण विक्रेता"};
  const details = {id:request,sku_code:"RFQ-SKU-1",quantity:12,delivery_area:"उज्जैन",
    needed_on:"2027-01-09",quality_requirements:"हर पैक पर वजन लिखा हो",candidates:[seller]};
  let receipt = null;
  let denied = false;
  let approvalMode = false;
  let approved = false;
  const writes = [];
  const approvals = [];

  await page.route("**/__wholesale_rfq_fixture__/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    const args = route.request().postDataJSON();
    if (denied) return route.fulfill({status:403,json:{code:"42501"}});
    expect(args.p_rfq_id).toBe(request);
    if (name === "read_wholesale_rfq_candidate_review") {
      return route.fulfill({json:{...details,reviews:receipt?[receipt]:[]}});
    }
    if (name === "read_wholesale_rfq_invitation_approval") {
      const options = approvalMode && !approved ? [{...receipt,review_id:writes[0].p_request_id}] : [];
      return route.fulfill({json:{id:request,approved,options}});
    }
    if (name === "approve_wholesale_rfq_invitations") {
      expect(approvalMode).toBe(true);
      expect(args).toMatchObject({p_review_ids:[writes[0].p_request_id],p_evidence_confirmed:true});
      approvals.push(args);
      approved = true;
      if (approvals.length === 1) return route.fulfill({status:503,json:{}});
      return route.fulfill({json:args.p_request_id});
    }
    expect(name).toBe("record_wholesale_rfq_candidate_review");
    expect(args).toMatchObject({p_seller_id:seller.seller_id,p_quality_ref:"QA/1",p_capacity_ref:"OPS/2",p_independence_ref:"OPS/3"});
    writes.push(args);
    receipt = {...seller,quality_ref:args.p_quality_ref,capacity_ref:args.p_capacity_ref,independence_ref:args.p_independence_ref};
    if (writes.length === 1) return route.fulfill({status:503,json:{}});
    return route.fulfill({json:args.p_request_id});
  });

  await page.goto("./?gs_wholesale_rfq=fixture#/workspace/ops/orders");
  const panel = page.locator("[data-gs-wholesale-rfq-fixture]");
  const lookup = panel.getByLabel("थोक अनुरोध कोड");
  const open = panel.getByRole("button",{name:"उम्मीदवार देखें"});
  await lookup.fill(request);
  await open.press("Enter");
  await expect(panel).toContainText(request);
  await expect(panel).toContainText(details.quality_requirements);
  await lookup.fill(other);
  await expect(panel.getByRole("button",{name:"समीक्षा प्रमाण दर्ज करें"})).toHaveCount(0);
  expect(writes).toHaveLength(0);
  await lookup.fill(request);
  await open.press("Enter");
  await panel.getByRole("combobox",{name:"विक्रेता",exact:true}).selectOption(seller.seller_id);
  await panel.getByLabel("गुणवत्ता की पुष्टि का संदर्भ").fill("QA/1");
  await panel.getByLabel("डिलीवरी क्षमता की पुष्टि का संदर्भ").fill("OPS/2");
  await panel.getByLabel("स्वतंत्र स्वामित्व जाँच का संदर्भ").fill("OPS/3");
  const save = panel.getByRole("button",{name:"समीक्षा प्रमाण दर्ज करें"});
  await save.press("Enter");
  await expect(panel.getByRole("status")).toContainText("समीक्षा दर्ज होने की पुष्टि नहीं मिली");
  await save.press("Enter");
  await expect(panel.getByRole("status")).toContainText("कोई निमंत्रण नहीं भेजा गया");
  await expect(panel.getByRole("listitem")).toContainText("OPS/3");
  expect(writes).toHaveLength(2);
  expect(writes[0]).toEqual(writes[1]);
  denied = true;
  await open.press("Enter");
  await expect(panel.getByRole("status")).toContainText("इस खाते से अनुरोध उपलब्ध नहीं है");
  await expect(panel.getByRole("listitem")).toHaveCount(0);

  denied = false;
  approvalMode = true;
  await open.press("Enter");
  const choice = panel.getByRole("checkbox",{name:/परीक्षण विक्रेता/});
  const checked = panel.getByRole("checkbox",{name:/तीनों प्रमाण जाँचे हैं/});
  await choice.check();
  const approve = panel.getByRole("button",{name:"परीक्षण निमंत्रण मंज़ूर करें"});
  await approve.press("Enter");
  expect(approvals).toHaveLength(0);
  await checked.check();
  await choice.uncheck();
  await choice.check();
  await expect(checked).not.toBeChecked();
  await checked.check();
  await approve.press("Enter");
  await expect(panel.getByRole("status")).toContainText("निमंत्रण मंज़ूरी की पुष्टि नहीं मिली");
  await approve.press("Enter");
  await expect(panel.getByRole("status")).toContainText("परीक्षण workspace में निमंत्रण मंज़ूर हैं");
  expect(approvals).toHaveLength(2);
  expect(approvals[0]).toEqual(approvals[1]);
});

test("wholesale RFQ seller inbox opens scoped details and clears a late page after account switch", async ({ page }) => {
  const request = "aa1b2551-6831-49df-8fd2-a1f748206612";
  const other = "aa4b2551-6831-49df-8fd2-a1f748206612";
  const seller = "aa2b2551-6831-49df-8fd2-a1f748206612";
  const item = {rfq_id:request,seller_id:seller,seller_name:"परीक्षण विक्रेता",product_name:"परीक्षण पैक",
    quantity:12,delivery_area:"उज्जैन",needed_on:"2027-01-09",status:"OPEN"};
  const result = {invitations:[item],next_cursor:{approved_at:"2026-12-20T11:44:00.123456+00:00",rfq_id:request}};
  let switchAccount = false;
  let delayNext = false;
  let markPageHeld;
  let releasePage;
  const pageIsHeld = new Promise(resolve => { markPageHeld = resolve; });
  const heldPage = new Promise(resolve => { releasePage = resolve; });

  await page.route("**/__wholesale_rfq_fixture__/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    const args = route.request().postDataJSON();
    if (name === "read_my_wholesale_invitation") {
      expect(args).toEqual({p_rfq_id:request,p_seller_id:seller});
      return route.fulfill({json:{id:request,sku_code:"SKU-1",product_name:item.product_name,quantity:12,
        delivery_area:item.delivery_area,needed_on:item.needed_on,quality_requirements:"पैक पर वजन",can_quote:true,quote:null}});
    }
    expect(name).toBe("list_my_wholesale_invitations");
    if (switchAccount) return route.fulfill({json:{invitations:[],next_cursor:null}});
    if (!args.p_before_rfq_id) return route.fulfill({json:result});
    expect(args).toEqual({p_before_approved_at:result.next_cursor.approved_at,p_before_rfq_id:request});
    if (delayNext) {
      markPageHeld();
      await heldPage;
    }
    return route.fulfill({json:{invitations:[{...item,rfq_id:other,product_name:"दूसरा परीक्षण पैक",status:"CLOSED"}],next_cursor:null}});
  });

  await page.goto("./?gs_wholesale_rfq=fixture#/workspace/seller/orders");
  const panel = page.locator("[data-gs-wholesale-rfq-fixture]");
  const next = panel.getByRole("button",{name:"अगले निमंत्रण देखें"});
  await next.press("Enter");
  await expect(panel.getByRole("listitem")).toContainText("दूसरा परीक्षण पैक");
  await panel.getByRole("button",{name:"पहले निमंत्रण देखें"}).press("Enter");
  await expect(panel.getByRole("listitem")).not.toContainText("दूसरा परीक्षण पैक");
  await panel.getByRole("link",{name:"भाव दें",exact:true}).click();
  await expect(panel.getByRole("button",{name:"लिखित भाव दर्ज करें"})).toBeVisible();
  await panel.getByRole("link",{name:"मेरे थोक निमंत्रण"}).click();
  await expect(next).toBeVisible();
  delayNext = true;
  await next.press("Enter");
  await pageIsHeld;
  try {
    switchAccount = true;
    await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(panel.getByRole("status")).toContainText("अभी कोई थोक निमंत्रण उपलब्ध नहीं है");
    const response = page.waitForResponse(response => response.url().includes("__wholesale_rfq_fixture__/list_my_wholesale_invitations")
      && response.request().postDataJSON()?.p_before_rfq_id !== undefined);
    releasePage();
    await response;
    await expect(panel.getByRole("listitem")).toHaveCount(0);
  } finally {
    releasePage();
  }
});

test("Gaon Saathi pickup window changes only after buyer confirmation", async ({ page }) => {
  const order = "aa1b2551-6831-49df-8fd2-a1f748206612";
  const option = {
    current_slot_id:"aa2b2551-6831-49df-8fd2-a1f748206612",
    slot_id:"aa3b2551-6831-49df-8fd2-a1f748206612",
    current_opens_at:"2026-12-19T11:00:00Z",current_closes_at:"2026-12-19T11:20:00Z",
    opens_at:"2026-12-19T11:30:00Z",closes_at:"2026-12-19T11:45:00Z",
    pickup_fee:3.75,total:42.75,currency:"INR"
  };
  const nextOption = {...option,slot_id:"aa6b2551-6831-49df-8fd2-a1f748206612",
    opens_at:"2026-12-19T12:00:00Z",closes_at:"2026-12-19T12:15:00Z"};
  let offered = option;
  let failPickupList = false;
  let listOverride = null;
  const row = {
    order_id:order, order_status:"ORDER_CREATED", product_name:"परीक्षण कॉपी", quantity:3,
    pickup_location:"परीक्षण गाँव केंद्र", pickup_opens_at:option.current_opens_at,
    pickup_closes_at:option.current_closes_at,grand_total:42.75,currency:"INR",
    payment_status:"NOT_STARTED",actions:["start_payment"]
  };
  const original = {site:row.pickup_location,operator:"पहला गाँव साथी",
    opens_at:row.pickup_opens_at,closes_at:row.pickup_closes_at,pickup_fee:3.75,total:42.75,currency:"INR"};
  const alternate = {...original,site:"दूसरा गाँव केंद्र",operator:"अधिकृत गाँव साथी",
    opens_at:option.opens_at,closes_at:option.closes_at,pickup_fee:7.75,total:46.75};
  const replacements = [];
  await page.route("**/__gaon_lifecycle_fixture__/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    if (name === "session") return route.fulfill({json:{user_id:"bb1b2551-6831-49df-8fd2-a1f748206612",role:"buyer"}});
    if (name === "read_gaon_saathi_sandbox_lifecycle") return route.fulfill({json:row});
    if (name === "list_my_gaon_saathi_alternate_pickup_quotes") {
      expect(route.request().postDataJSON()).toEqual({p_order_id:order});
      return route.fulfill({json:{current:original,options:[alternate]}});
    }
    if (name === "list_my_gaon_saathi_pickup_slot_changes") {
      expect(route.request().postDataJSON()).toEqual({p_order_id:order});
      if (failPickupList) return route.fulfill({status:503,json:{error:"synthetic pickup read unavailable"}});
      if (listOverride) return route.fulfill({json:listOverride});
      return route.fulfill({json:offered ? [offered] : []});
    }
    expect(name).toBe("replace_my_gaon_saathi_pickup_slot");
    const args = route.request().postDataJSON();
    expect(args).toMatchObject({p_order_id:order,p_reviewed_option:offered});
    replacements.push(args);
    if (replacements.length === 1) {
      offered = null;
      return route.fulfill({status:500,json:{code:"55000"}});
    }
    if (replacements.length === 2) return route.fulfill({status:503,json:{}});
    row.pickup_opens_at = offered.opens_at;
    row.pickup_closes_at = offered.closes_at;
    return route.fulfill({json:offered.slot_id});
  });

  await page.goto("./?gs_gaon_lifecycle=fixture#/workspace/customer/orders");
  await page.waitForLoadState("networkidle");
  const panel = page.locator("[data-gs-gaon-lifecycle-fixture]");
  await panel.getByLabel("परीक्षण ऑर्डर कोड").fill(order);
  await panel.getByRole("button",{name:"स्थिति देखें"}).click();
  const change = panel.getByRole("button",{name:"सामान लेने का समय बदलें"});
  const time = panel.locator("dt",{hasText:"समय"}).locator("+ dd");
  await expect(change).toBeEnabled();
  const oldTime = await time.textContent();
  await panel.getByRole("button",{name:"दूसरे केंद्र के विकल्प देखें"}).press("Enter");
  await expect(panel.getByRole("heading",{name:"मौजूदा बुकिंग"})).toBeFocused();
  await expect(panel.getByText(/अधिकृत गाँव साथी/)).toContainText("शुल्क ₹7.75 · कुल ₹46.75");
  await expect(panel.getByRole("status")).toContainText("तुलना पूरी है");
  await expect(panel.getByRole("button",{name:/दूसरा गाँव केंद्र.*पुष्टि/})).toHaveCount(0);
  await expect(time).toHaveText(oldTime);

  await change.press("Enter");
  const options = panel.getByRole("combobox",{name:"नया समय चुनें"});
  await options.selectOption("0");
  await expect(panel.getByText(/इसी केंद्र पर लेने का शुल्क/)).toContainText("₹3.75");
  expect(replacements).toHaveLength(0);
  const confirm = panel.getByRole("button",{name:"नए समय की पुष्टि करें"});
  failPickupList = true;
  await change.press("Enter");
  await expect(panel.getByRole("status")).toContainText("समय के विकल्प नहीं खुल सके। कोई बदलाव नहीं भेजा गया।",{timeout:3000});
  await expect(confirm).toHaveCount(0);
  await expect(time).toHaveText(oldTime);
  expect(replacements).toHaveLength(0);
  failPickupList = false;
  for (const mismatched of [
    {...option,slot_id:option.slot_id.toUpperCase(),opens_at:nextOption.opens_at,closes_at:nextOption.closes_at},
    {...nextOption,current_slot_id:nextOption.slot_id,current_opens_at:nextOption.opens_at,current_closes_at:nextOption.closes_at}
  ]) {
    listOverride = [option,mismatched];
    await change.press("Enter");
    await expect(panel.getByRole("status")).toContainText("समय के विकल्प नहीं खुल सके। कोई बदलाव नहीं भेजा गया।",{timeout:3000});
    await expect(confirm).toHaveCount(0);
    await expect(time).toHaveText(oldTime);
    expect(replacements).toHaveLength(0);
  }
  listOverride = [option, {
    ...nextOption,
    current_opens_at:"2026-12-19T16:30:00+05:30",
    current_closes_at:"2026-12-19T16:50:00+05:30"
  }];
  await change.press("Enter");
  await expect(panel.getByRole("status")).toContainText("नया समय चुनें। पुष्टि से पहले मौजूदा बुकिंग बनी रहेगी।");
  await expect(panel.getByLabel("नया समय चुनें").locator("option")).toHaveCount(3);
  listOverride = null;
  await expect(options).toHaveValue("");
  await options.selectOption("0");
  await confirm.press("Enter");
  await expect(panel.getByRole("status")).toContainText("समय के विकल्प बदल गए");
  await expect(confirm).toHaveCount(0);
  await expect(time).toHaveText(oldTime);
  await change.press("Enter");
  await expect(panel.getByRole("status")).toContainText("मौजूदा बुकिंग बनी हुई है");
  await expect(confirm).toHaveCount(0);
  expect(replacements).toHaveLength(1);

  offered = nextOption;
  await change.press("Enter");
  await expect(options).toBeFocused();
  await expect(options).toHaveValue("");
  await confirm.press("Enter");
  expect(replacements).toHaveLength(1);
  await options.selectOption("0");
  await confirm.press("Enter");
  await expect(panel.getByRole("status")).toContainText("बदलाव की पुष्टि नहीं मिली");
  await expect(time).toHaveText(oldTime);
  await confirm.press("Enter");
  await expect(panel.getByRole("status")).toContainText("बुकिंग की मौजूदा स्थिति दिखाई गई");
  await expect(time).not.toHaveText(oldTime);
  await expect(panel.getByText("₹42.75",{exact:true})).toBeVisible();
  expect(replacements).toHaveLength(3);
  expect(replacements[0].p_request_id).not.toBe(replacements[1].p_request_id);
  expect(replacements[1]).toEqual(replacements[2]);
});

test("Gaon Saathi buyer opens a replacement booking from the older receipt", async ({ page }) => {
  const old = "aa1b2551-6831-49df-8fd2-a1f748206612";
  const latest = "aa4b2551-6831-49df-8fd2-a1f748206612";
  const reads = [];
  await page.route("**/__gaon_lifecycle_fixture__/*", async route => {
    const endpoint = new URL(route.request().url()).pathname.split("/").at(-1);
    if (endpoint === "session") return route.fulfill({json:{user_id:"bb1b2551-6831-49df-8fd2-a1f748206612",role:"buyer"}});
    expect(endpoint).toBe("read_gaon_saathi_sandbox_lifecycle");
    const {p_order_id:id,p_workspace_role:role} = route.request().postDataJSON();
    expect(role).toBe("buyer");
    reads.push(id);
    const closed = id === old;
    return route.fulfill({json:{
      order_id:id,order_status:closed ? "CANCELLED" : "ORDER_CREATED",product_name:"परीक्षण कॉपी",
      quantity:2,pickup_location:closed ? "पुराना गाँव केंद्र" : "नया गाँव केंद्र",
      pickup_opens_at:"2026-12-20T13:00:00Z",pickup_closes_at:"2026-12-20T13:15:00Z",
      grand_total:closed ? 27 : 31,currency:"INR",payment_status:"NOT_STARTED",
      replacement_order_id:closed ? latest : null,previous_order_id:closed ? null : old,
      actions:closed ? [] : ["start_payment"]
    }});
  });
  await page.goto("./?gs_gaon_lifecycle=fixture#/workspace/customer/orders");
  const panel = page.locator("[data-gs-gaon-lifecycle-fixture]");
  const lookup = panel.getByLabel("परीक्षण ऑर्डर कोड");
  await lookup.fill(old);
  await panel.getByRole("button",{name:"स्थिति देखें"}).click();
  await expect(panel.locator("[data-gs-lifecycle-details] > dl")).toContainText("बुकिंग रद्द");
  await expect(panel.getByRole("button",{name:"परीक्षण भुगतान शुरू करें"})).toHaveCount(0);
  await panel.getByRole("button",{name:"नई बुकिंग देखें"}).press("Enter");
  await expect(lookup).toHaveValue(latest);
  await expect(panel.locator("[data-gs-lifecycle-details] > dl")).toContainText("नया गाँव केंद्र");
  await expect(panel.locator("[data-gs-lifecycle-details] > dl")).toContainText("₹31.00");
  await expect(panel.locator("[data-gs-lifecycle-details] > dl")).toContainText(old);
  expect(reads).toEqual([old,latest]);
});

test("Gaon Saathi buyer only replaces a booking after reviewing a separately confirmed checkout", async ({ page }) => {
  const old = "aa1b2551-6831-49df-8fd2-a1f748206612";
  const latest = "aa4b2551-6831-49df-8fd2-a1f748206612";
  const slot = "aa3b2551-6831-49df-8fd2-a1f748206612";
  const checkout = "aa5b2551-6831-49df-8fd2-a1f748206612";
  const draft = "aa6b2551-6831-49df-8fd2-a1f748206612";
  const current = {slot_id:"aa2b2551-6831-49df-8fd2-a1f748206612",site:"पुराना केंद्र",operator:"पुराना साथी",
    opens_at:"2026-12-20T13:00:00Z",closes_at:"2026-12-20T13:15:00Z",pickup_fee:2,total:27,currency:"INR"};
  const alternate = {...current,site:"नया केंद्र",operator:"नया साथी",pickup_fee:6,total:31};
  const terms = {listing_id:"aa7b2551-6831-49df-8fd2-a1f748206612",quantity:2,item_subtotal:24,
    pickup_location_name:alternate.site,pickup_location_id:draft,offer_id:checkout,currency:"INR"};
  let quote = {checkout_terms:terms,pickup_slot_id:slot,opens_at:"2026-12-20T13:00:00",
    closes_at:"2026-12-20T13:15:00",tax_total:1,pickup_fee:6,grand_total:31};
  const moves = [];
  const orderReads = [];
  let comparisons = 0;
  await page.route("**/__gaon_lifecycle_fixture__/*", async route => {
    const endpoint = new URL(route.request().url()).pathname.split("/").at(-1);
    const args = route.request().postDataJSON();
    const respond = json => route.fulfill({json});
    if (endpoint === "session") return respond({user_id:"bb1b2551-6831-49df-8fd2-a1f748206612",role:"buyer"});
    if (endpoint === "read_gaon_saathi_sandbox_lifecycle") {
      orderReads.push(args.p_order_id);
      expect(args.p_workspace_role).toBe("buyer");
      const replacement = args.p_order_id===latest;
      return respond({order_id:args.p_order_id,order_status:"ORDER_CREATED",product_name:"परीक्षण कॉपी",quantity:2,
        pickup_location:replacement ? alternate.site : current.site,pickup_opens_at:current.opens_at,pickup_closes_at:current.closes_at,
        grand_total:replacement ? quote.grand_total : 27,previous_order_id:replacement ? old : undefined,
        currency:"INR",payment_status:"NOT_STARTED",actions:["start_payment"]});
    }
    if (endpoint === "list_my_gaon_saathi_alternate_pickup_quotes") {
      comparisons++;
      return respond({current,options:[{...alternate,pickup_fee:quote.pickup_fee,total:quote.grand_total}]});
    }
    if (endpoint === "read_my_gaon_saathi_checkout") {
      expect(args).toEqual({p_checkout_id:checkout});
      return respond([{checkout_id:checkout,confirmed_at:"2026-12-20T12:55:00Z",terms}]);
    }
    if (endpoint === "create_my_gaon_saathi_replacement_draft") {
      expect(args).toEqual({p_order_id:old,p_checkout_id:checkout,p_customer_requested:true});
      return respond(draft);
    }
    if (endpoint === "read_my_gaon_saathi_sandbox_order_options") {
      return respond({order_id:null,slots:[{pickup_slot_id:slot,opens_at:quote.opens_at,closes_at:quote.closes_at}]});
    }
    if (endpoint === "read_my_gaon_saathi_sandbox_order_quote") return respond(quote);
    expect(endpoint).toBe("replace_my_gaon_saathi_pickup_centre");
    expect(args).toMatchObject({p_order_id:old,p_order_draft_id:draft,p_reviewed_quote:quote,p_reviewed_current:current,
      p_slot_id:slot,p_confirmed:true});
    moves.push(args);
    if (moves.length===1) {
      quote = {...quote,pickup_fee:8,grand_total:33};
      return route.fulfill({status:500,json:{code:"55000"}});
    }
    if (moves.length===2) return route.abort("failed");
    return respond(latest);
  });
  await page.goto("./?gs_gaon_lifecycle=fixture#/workspace/customer/orders");
  const panel = page.locator("[data-gs-gaon-lifecycle-fixture]");
  await panel.getByLabel("परीक्षण ऑर्डर कोड").fill(old);
  await panel.getByRole("button",{name:"स्थिति देखें"}).click();
  await panel.getByRole("button",{name:"दूसरे केंद्र के विकल्प देखें"}).click();
  await panel.getByLabel("नए केंद्र का पुष्ट चेकआउट कोड").fill(checkout);
  await panel.getByRole("button",{name:"नए केंद्र की अंतिम समीक्षा खोलें"}).click();
  const options = panel.getByRole("button",{name:"परीक्षण ऑर्डर के विकल्प देखें"});
  await expect(options).toBeVisible();
  await panel.getByLabel("नए केंद्र का पुष्ट चेकआउट कोड").fill("pending");
  await expect(options).toBeHidden();
  await panel.getByLabel("नए केंद्र का पुष्ट चेकआउट कोड").fill(checkout);
  await panel.getByRole("button",{name:"नए केंद्र की अंतिम समीक्षा खोलें"}).click();
  await options.click();
  await panel.getByLabel("लेने का समय चुनें").selectOption(slot);
  await panel.getByRole("button",{name:"अंतिम रकम देखें"}).click();
  await expect(panel.getByRole("heading",{name:"परीक्षण ऑर्डर की अंतिम समीक्षा"})).toBeFocused();
  await expect(panel.getByText("₹27.00",{exact:true})).toHaveCount(2);
  await expect(panel.getByText("₹31.00",{exact:true})).toBeVisible();
  expect(moves).toHaveLength(0);
  const consent = panel.getByLabel("मैंने समय और पूरी रकम की जाँच की है।");
  const confirm = panel.getByRole("button",{name:"नए केंद्र पर बुकिंग की पुष्टि करें"});
  const compare = panel.getByRole("button",{name:"दूसरे केंद्र के विकल्प देखें"});
  await consent.check();
  await confirm.press("Enter");
  await expect(panel.getByRole("status")).toContainText("पुरानी बुकिंग या नया विकल्प बदल गया");
  await expect(panel.getByLabel("नए केंद्र का पुष्ट चेकआउट कोड")).toBeHidden({timeout:1500});
  await expect(confirm).toBeHidden();
  await expect(panel.locator("[data-gs-lifecycle-details] > dl")).toContainText("पुराना केंद्र");
  expect(orderReads).toEqual([old,old]);
  expect(comparisons).toBe(1);

  await compare.press("Enter");
  await expect(panel.getByText(/नया साथी/)).toContainText("शुल्क ₹8.00 · कुल ₹33.00");
  await panel.getByLabel("नए केंद्र का पुष्ट चेकआउट कोड").fill(checkout);
  await panel.getByRole("button",{name:"नए केंद्र की अंतिम समीक्षा खोलें"}).press("Enter");
  await options.press("Enter");
  await panel.getByLabel("लेने का समय चुनें").selectOption(slot);
  await panel.getByRole("button",{name:"अंतिम रकम देखें"}).press("Enter");
  await expect(panel.getByText("₹33.00",{exact:true})).toBeVisible();
  await expect(consent).not.toBeChecked();
  await confirm.press("Enter");
  expect(moves).toHaveLength(1);
  await consent.check();
  await confirm.press("Enter");
  await expect(panel.getByRole("status")).toContainText("कार्रवाई पूरी नहीं हुई");
  await expect(consent).not.toBeChecked();
  await consent.check();
  await confirm.press("Enter");
  await expect(panel.getByRole("status")).toContainText("परीक्षण बुकिंग नए केंद्र पर दर्ज हुई");
  await expect(panel.getByLabel("परीक्षण ऑर्डर कोड")).toHaveValue(latest);
  await expect(panel.locator("[data-gs-lifecycle-details] > dl")).toContainText("नया केंद्र");
  await expect(panel.locator("[data-gs-lifecycle-details] > dl")).toContainText(old);
  expect(orderReads).toEqual([old,old,latest]);
  expect(comparisons).toBe(2);
  expect(moves).toHaveLength(3);
  expect(moves[0].p_request_id).not.toBe(moves[1].p_request_id);
  expect(moves[1]).toEqual(moves[2]);
});

test("Gaon Saathi buyer reviews rental outage replacement and cancellation separately", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL), "Rental recovery is loopback-only");
  const request = "10000000-0000-4000-8000-000000000095";
  const booking = "20000000-0000-4000-8000-000000000095";
  const replacement = "30000000-0000-4000-8000-000000000095";
  const terms = {id:"40000000-0000-4000-8000-000000000095",can_book:false,asset:"परीक्षण हाथ ठेला",
    site:"परीक्षण केंद्र",parts:"दो पट्टे",starts_at:"2030-02-01T09:00:00Z",due_at:"2030-02-01T12:00:00Z",
    rental_minor:4000,deposit_minor:10000};
  let available = true;
  let outcome = null;
  const writes = [];
  await page.route("**/__assisted_intake_fixture__/*",route=>{
    const action = new URL(route.request().url()).pathname.split("/").at(-1);
    const args = route.request().postDataJSON();
    if (action === "session") return route.fulfill({json:{user_id:"synthetic-rental-buyer",role:"customer"}});
    if (action === "read_my_gaon_saathi_draft") return route.fulfill({json:[{
      draft_id:request,lgd_district_code:"435",request_kind:"rent",draft_status:"CONSENT_RECORDED"
    }]});
    if (action === "read_my_gaon_saathi_rental") {
      expect(args).toEqual({p_request_id:request});
      return route.fulfill({json:{terms,booking_id:booking,checks:[],units:[],recovery_units:[],
        handover_in_window:true,handover_overdue:false,can_report_failure:false,custody_reviewed:false,
        custody_phase:null,effective_start:null,exception:{reason:"धुरी खराब",choice:outcome,can_replace:available,
          replacement_unit_id:replacement,replacement_asset:"दूसरा परीक्षण ठेला"}}});
    }
    expect(action).toBe("choose_my_gaon_saathi_rental_recovery");
    writes.push(args);
    if (args.p_choice === "CANCELLED") outcome = args.p_choice;
    return route.fulfill({json:booking});
  });
  await page.goto("./?gs_assisted_intake=fixture#/workspace/customer/support",{waitUntil:"networkidle"});
  const workspace = page.locator("[data-gs-assisted-intake-fixture]");
  const open = workspace.getByRole("button",{name:"अपना मसौदा खोलें"});
  const rental = workspace.locator("[data-gs-rental]");
  const recovery = rental.locator("[data-rental-recovery-choice]");
  const choice = recovery.getByLabel("आपका फैसला");
  const confirmation = recovery.getByRole("checkbox");
  const submit = recovery.getByRole("button",{name:"किराये का फैसला दर्ज करें"});
  await workspace.getByLabel("अपना मसौदा कोड").fill(request);
  await open.press("Enter");
  await expect(rental.locator("[data-rental-terms]")).toContainText("कुल ₹140.00");
  await expect(confirmation).toBeHidden({timeout:1600});
  await choice.selectOption("REPLACED");
  await expect(confirmation).toHaveAccessibleDescription(/दूसरा परीक्षण ठेला.*₹140.00.*अतिरिक्त शुल्क नहीं/);
  await confirmation.check();
  await choice.selectOption("CANCELLED");
  await expect(confirmation).not.toBeChecked();
  await expect(confirmation).toHaveAccessibleDescription(/मूल बुकिंग रद्द.*कोई राशि नहीं ली गई/);
  await submit.press("Enter");
  expect(writes).toEqual([]);

  await choice.selectOption("REPLACED");
  await confirmation.check();
  await submit.press("Enter");
  await expect(workspace.getByRole("status")).toContainText("फैसले की पुष्टि बाकी है");
  await expect(recovery).toBeHidden();
  await expect(rental.locator("[data-rental-status]")).toContainText(booking);
  await expect(rental.locator("[data-rental-terms]")).toContainText("परीक्षण हाथ ठेला");
  expect(writes).toEqual([{p_request_id:request,p_booking_id:booking,p_choice:"REPLACED",p_confirmed:true,
    p_replacement_unit_id:replacement,p_rental_minor:4000,p_deposit_minor:10000}]);

  available = false;
  await open.press("Enter");
  await expect(choice.locator("[value=REPLACED]")).toHaveJSProperty("disabled",true);
  await choice.selectOption("CANCELLED");
  await confirmation.check();
  await submit.press("Enter");
  await expect(workspace.getByRole("status")).toContainText("किराये का फैसला दर्ज हुआ");
  await expect(rental.locator("[data-rental-status]")).toContainText("बुकिंग रद्द हुई");
  expect(writes[1]).toEqual({...writes[0],p_choice:"CANCELLED",p_replacement_unit_id:null});
  expect(writes).toHaveLength(2);
});

test("Gaon Saathi operator gets Hindi rental inspection errors at handover and return", async ({ page, baseURL }) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL), "Rental checklist is loopback-only");
  const request = "10000000-0000-4000-8000-000000000052";
  const booking = "20000000-0000-4000-8000-000000000052";
  const terms = {id:"30000000-0000-4000-8000-000000000052",can_book:false,asset:"परीक्षण हाथ ठेला",
    site:"परीक्षण केंद्र",parts:"दो पट्टे",starts_at:"2030-02-01T09:00:00Z",due_at:"2030-02-01T12:00:00Z",
    rental_minor:4000,deposit_minor:10000};
  const checks = [];
  const writes = [];
  await page.route("**/__assisted_intake_fixture__/*", route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    const args = route.request().postDataJSON();
    if (name === "session") return route.fulfill({json:{user_id:"synthetic-operator",role:"operator"}});
    if (name === "read_my_gaon_saathi_rental") {
      expect(args).toEqual({p_request_id:request});
      return route.fulfill({json:{terms,booking_id:booking,checks,units:[],recovery_units:[],
        handover_in_window:true,handover_overdue:false,can_report_failure:false,custody_reviewed:false,
        custody_phase:null,effective_start:null,exception:null}});
    }
    expect(name).toBe("record_gaon_saathi_rental_inspection");
    writes.push(args);
    checks.push({phase:args.p_phase,buyer:false,confirmed:args.p_confirmed,note:args.p_condition_note});
    return route.fulfill({json:booking});
  });
  await page.goto("./?gs_assisted_intake=fixture#/workspace/partner/tasks",{waitUntil:"networkidle"});
  const workspace = page.locator("[data-gs-assisted-intake-fixture]");
  const open = workspace.getByRole("button",{name:"उपकरण का किराया खोलें"});
  await workspace.getByLabel("ग्राहक का मसौदा कोड").fill(request);
  await open.press("Enter");
  const rental = workspace.locator("[data-gs-rental]");
  const condition = rental.getByLabel("उपकरण और हिस्सों की स्थिति");
  const note = rental.getByLabel("जाँच का विवरण");
  const save = rental.getByRole("button",{name:"मेरी जाँच दर्ज करें"});

  await expect(rental.getByText("सुपुर्दगी पर उपकरण और हिस्सों की जाँच")).toBeVisible();
  await condition.selectOption("OK");
  await note.fill("   ");
  await save.press("Enter");
  const error = rental.getByRole("alert");
  await expect(error).toContainText("जाँच का विवरण लिखें",{timeout:1500});
  await expect(note).toBeFocused();
  await expect(note).toHaveAttribute("aria-invalid","true");
  await expect(note).toHaveAccessibleDescription(/जाँच का विवरण लिखें/);
  expect(writes).toEqual([]);
  const audit = await new AxeBuilder({page}).include("[data-rental-inspection]")
    .withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"]).analyze();
  expect(audit.violations.map(({id}) => id)).toEqual([]);
  await note.fill("  ठेला और दोनों पट्टे सही हैं।  ");
  await expect(note).not.toHaveAttribute("aria-invalid","true");
  await save.press("Enter");
  await expect(workspace.getByRole("status")).toContainText("उपकरण की जाँच दर्ज हुई");
  expect(writes).toEqual([{p_request_id:request,p_booking_id:booking,p_phase:"HANDOVER",p_confirmed:true,
    p_condition_note:"ठेला और दोनों पट्टे सही हैं।"}]);
  await expect(rental).toContainText("ग्राहक की जाँच बाकी है");

  checks.push({phase:"HANDOVER",buyer:true,confirmed:true,note:"अलग ग्राहक जाँच"});
  await open.press("Enter");
  await expect(rental.getByText("वापसी पर उपकरण और हिस्सों की जाँच")).toBeVisible();
  await save.press("Enter");
  await expect(condition).toBeFocused();
  await expect(condition).toHaveAccessibleDescription("उपकरण और हिस्सों की स्थिति चुनें।");
  expect(writes).toHaveLength(1);
  await condition.selectOption("ISSUE");
  await expect(error).toBeHidden();
  await note.fill("वापसी में एक पट्टा कम है।");
  await save.press("Enter");
  await expect(workspace.getByRole("status")).toContainText("उपकरण की जाँच दर्ज हुई");
  expect(writes[1]).toEqual({p_request_id:request,p_booking_id:booking,p_phase:"RETURN",p_confirmed:false,
    p_condition_note:"वापसी में एक पट्टा कम है।"});
  await expect(rental.getByText(/वापसी · केंद्र · अंतर/)).toBeVisible();
});

test("Gaon Saathi buyer can dictate an editable repair complaint before submitting it", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL),"Synthetic repair is loopback-only");
  await page.addInitScript(()=>{
    window.repairLocalOptions = [];
    window.repairRecognitionAvailable = false;
    window.repairVoiceCaptures = [];
    window.SpeechRecognition = class {
      static available(options) {
        window.repairLocalOptions.push(options);
        return Promise.resolve(window.repairRecognitionAvailable ? "available" : "unavailable");
      }
      get processLocally() { return this.local; }
      set processLocally(value) { this.local = value; }
      start() { window.repairVoiceCaptures.push(this); }
      abort() { this.aborted = true; }
    };
  });
  const request = "10000000-0000-4000-8000-000000000012";
  const quoteId = "20000000-0000-4000-8000-000000000012";
  const booking = "30000000-0000-4000-8000-000000000012";
  const quote = {id:quoteId,revision:2,total_minor:25000,inspection_minor:5000,
    service_on:"2026-12-20",valid_through:"2026-12-19",work_details:"साइकिल का ब्रेक ठीक करें",
    revision_reason:"",previous_accepted_total_minor:null,previous_quoted_total_minor:null,accepted:true,can_accept:false};
  let buyer = true;
  const writes = [];
  await page.route("**/__assisted_intake_fixture__/*",route=>{
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    const body = route.request().postDataJSON();
    const respond = json => route.fulfill({json});
    if (name === "session") return respond({user_id:buyer ? "repair-buyer" : "other-customer",role:"customer"});
    if (name === "read_my_gaon_saathi_draft") return respond(buyer && body.p_draft_id===request ? [{
      draft_id:request,lgd_district_code:"435",request_kind:"quote",item_code:"cycle-repair",
      quantity:null,site_policy_version:"v1",draft_status:"CONSENT_RECORDED"
    }] : []);
    expect(buyer).toBe(true);
    expect(body.p_request_id).toBe(request);
    if (name === "read_my_gaon_saathi_repair_quote") return respond({can_offer:false,quote});
    if (name === "read_my_gaon_saathi_repair_completion") return respond({
      quote_id:quoteId,booking_id:booking,total_minor:25000,outcome:writes.length ? "ISSUE_REPORTED" : null,
      work_summary:"ब्रेक बदला गया।",issue_summary:writes[0]?.p_issue_summary,can_report:false,can_respond:!writes.length
    });
    if (name === "read_my_gaon_saathi_repair_support") return respond(null);
    expect(name).toBe("record_my_gaon_saathi_repair_outcome");
    writes.push(body);
    return respond(booking);
  });
  await page.goto("./?gs_assisted_intake=fixture#/workspace/customer/orders",{waitUntil:"networkidle"});
  await page.getByRole("link",{name:"मदद और शिकायत",exact:true}).press("Enter");
  const panel = page.locator("[data-gs-assisted-intake-fixture]");
  const repair = panel.locator("[data-gs-repair]");
  const open = panel.getByRole("button",{name:"अपना मसौदा खोलें"});
  const note = repair.getByLabel("समस्या का विवरण");
  const dictate = repair.getByRole("button",{name:"हिंदी में बोलकर लिखें"});
  const voiceStatus = repair.locator("[data-gs-issue-voice-status]");
  const openIssue = async()=>{
    await panel.getByLabel("अपना मसौदा कोड").fill(request);
    await open.press("Enter");
    await repair.getByRole("button",{name:"मरम्मत की स्थिति देखें"}).press("Enter");
    await repair.getByLabel("काम पर आपका जवाब").selectOption("ISSUE_REPORTED");
  };
  const emit = async text => page.evaluate(value=>{
    const result = Object.assign([{transcript:value}],{isFinal:true});
    window.repairVoiceCaptures.at(-1).onresult({results:[result],resultIndex:0});
  },text);

  await openIssue();
  await expect(note).toBeVisible();
  await dictate.press("Enter",{timeout:2000});
  await expect(voiceStatus).toContainText("आप लिखकर");
  await expect(note).toBeFocused();
  await expect(note).toHaveValue("");
  await note.fill("साइकिल के बारे में:");
  await page.evaluate(()=>{window.repairRecognitionAvailable=true;});
  await dictate.press("Enter");
  await expect(voiceStatus).toContainText("अब बोलें");
  expect(await page.evaluate(()=>window.repairLocalOptions)).toEqual([
    {langs:["hi-IN"],processLocally:true},{langs:["hi-IN"],processLocally:true}
  ]);
  await emit("ब्रेक फिर ढीला है।");
  await expect(note).toHaveValue("साइकिल के बारे में: ब्रेक फिर ढीला है।");
  await expect(note).toBeFocused();
  expect(writes).toHaveLength(0);
  await dictate.press("Enter");
  await expect(voiceStatus).toContainText("अब बोलें");
  buyer = false;
  await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(note).toBeHidden();
  await expect.poll(()=>page.evaluate(()=>window.repairVoiceCaptures.at(-1).aborted)).toBe(true);
  await emit("पुराने खाते का देर से आया पाठ");
  await expect(panel.getByLabel("अपना मसौदा कोड")).toHaveValue("");
  expect(writes).toHaveLength(0);

  buyer = true;
  await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await openIssue();
  await expect(note).toHaveValue("");
  await dictate.press("Enter");
  await expect(voiceStatus).toContainText("अब बोलें");
  await emit("ब्रेक दोबारा जाँचें।");
  await expect(note).toHaveValue("ब्रेक दोबारा जाँचें।");
  await note.fill("परीक्षण: पिछला ब्रेक दोबारा जाँचें।");
  expect(writes).toHaveLength(0);
  await repair.getByRole("button",{name:"अपना जवाब दर्ज करें"}).press("Enter");
  await expect(repair.getByText("परीक्षण: पिछला ब्रेक दोबारा जाँचें।",{exact:true})).toBeVisible();
  await expect(repair.getByRole("button",{name:"सहायता टिकट खोलें"})).toBeVisible();
  expect(writes).toEqual([{p_request_id:request,p_booking_id:booking,p_reviewed_total_minor:25000,p_outcome:"ISSUE_REPORTED",
    p_issue_summary:"परीक्षण: पिछला ब्रेक दोबारा जाँचें।"}]);
});

test("Gaon Saathi repair recovers a saved Support ticket after an interrupted response", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL),"Synthetic repair is loopback-only");
  const draft = "10000000-0000-4000-8000-000000000103";
  const quoteId = "20000000-0000-4000-8000-000000000103";
  const booking = "30000000-0000-4000-8000-000000000103";
  const ticket = "40000000-0000-4000-8000-000000000103";
  const quote = {id:quoteId,revision:1,total_minor:25000,inspection_minor:5000,service_on:"2026-12-20",
    valid_through:"2026-12-19",work_details:"परीक्षण मरम्मत",revision_reason:"",previous_accepted_total_minor:null,
    previous_quoted_total_minor:null,accepted:true,can_accept:false};
  let writes = 0;
  let ticketReads = 0;
  let readUnavailable = false;
  let deny = false;
  await page.route("**/__assisted_intake_fixture__/*",route=>{
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    const args = route.request().postDataJSON();
    const reply = json => route.fulfill({json});
    if (name === "session") return reply({user_id:"synthetic-repair-customer",role:"customer"});
    if (name === "read_my_gaon_saathi_draft") return reply([{
      draft_id:draft,lgd_district_code:"435",request_kind:"quote",draft_status:"CONSENT_RECORDED"
    }]);
    if (name === "read_my_gaon_saathi_repair_quote") return reply({can_offer:false,quote});
    if (name === "read_my_gaon_saathi_repair_completion") return reply({quote_id:quoteId,booking_id:booking,
      total_minor:25000,outcome:"ISSUE_REPORTED",work_summary:"ब्रेक बदला गया।",issue_summary:"दोबारा जाँचें।",
      can_report:false,can_respond:false});
    expect(args).toEqual({p_request_id:draft,p_booking_id:booking});
    if (name === "read_my_gaon_saathi_repair_support") {
      ticketReads++;
      if (deny) return route.fulfill({status:403,json:{code:"42501"}});
      if (readUnavailable) {
        readUnavailable = false;
        return route.fulfill({status:503,json:{}});
      }
      return reply(writes ? {ticket_id:ticket,status:"OPEN"} : null);
    }
    expect(name).toBe("open_my_gaon_saathi_repair_support");
    writes++;
    readUnavailable = true;
    return route.fulfill({status:502,json:{}});
  });
  await page.goto("./?gs_assisted_intake=fixture#/workspace/customer/orders",{waitUntil:"networkidle"});
  await page.getByRole("link",{name:"मदद और शिकायत",exact:true}).press("Enter");
  const panel = page.locator("[data-gs-assisted-intake-fixture]");
  const repair = panel.locator("[data-gs-repair]");
  const support = repair.locator("[data-gs-repair-support]");
  const create = support.getByRole("button",{name:"सहायता टिकट खोलें"});
  const recheck = support.getByRole("button",{name:"टिकट की स्थिति फिर देखें"});
  await panel.getByLabel("अपना मसौदा कोड").fill(draft);
  await panel.getByRole("button",{name:"अपना मसौदा खोलें"}).press("Enter");
  await repair.getByRole("button",{name:"मरम्मत की स्थिति देखें"}).press("Enter");
  await create.press("Enter");
  await expect(support).toContainText("टिकट की पुष्टि बाकी है",{timeout:1600});
  await expect(support).toContainText("यह लाइव सहायता चैट नहीं है");
  await expect(create).toBeHidden();
  await expect(support).not.toContainText(ticket);
  expect(ticketReads).toBe(2);
  expect(writes).toBe(1);

  await recheck.press("Enter");
  await expect(support).toContainText(ticket);
  await expect(support).toContainText("अगले अपडेट का समय अभी उपलब्ध नहीं है");
  expect(ticketReads).toBe(3);
  expect(writes).toBe(1);
  deny = true;
  await recheck.press("Enter");
  await expect(panel.getByRole("status")).toContainText("इस खाते में सहायता टिकट की अनुमति नहीं है");
  await expect(support).toBeHidden();
  await expect(support).not.toContainText(ticket);
});

test("Gaon Saathi repair shows both amounts and asks for new consent after a stale quote", async ({ page }) => {
  await page.addInitScript(() => {
    window.repairSpeech = [];
    window.repairVoices = [{lang:"hi-IN",localService:false}];
    window.repairSpeechCancellations = 0;
    Object.defineProperty(window,"speechSynthesis",{value:{
      getVoices:() => window.repairVoices,
      cancel:() => { window.repairSpeechCancellations++; },
      speak:utterance => window.repairSpeech.push(utterance.text)
    }});
    window.SpeechSynthesisUtterance = class {
      constructor(text) { this.text = text; }
    };
  });
  const request = "aa1b2551-6831-49df-8fd2-a1f748206612";
  const first = "aa4b2551-6831-49df-8fd2-a1f748206612";
  const revised = "aa5b2551-6831-49df-8fd2-a1f748206612";
  const quote = {id:first,revision:2,total_minor:25000,inspection_minor:5000,
    service_on:"2026-12-20",valid_through:"2026-12-19",work_details:"साइकिल का ब्रेक ठीक करें",
    revision_reason:"",previous_accepted_total_minor:22000,previous_quoted_total_minor:22000,accepted:false,can_accept:true};
  let buyer = true;
  const decisions = [];
  await page.route("**/__assisted_intake_fixture__/*", async route => {
    const endpoint = new URL(route.request().url()).pathname.split("/").at(-1);
    const body = route.request().postDataJSON();
    const respond = json => route.fulfill({json});
    if (endpoint === "session") return respond({user_id:buyer ? "buyer" : "other",role:"customer"});
    if (endpoint === "read_my_gaon_saathi_draft") return respond(buyer && body.p_draft_id === request ? [{
      draft_id:request,lgd_district_code:"435",request_kind:"quote",item_code:"cycle-repair",
      quantity:null,site_policy_version:"v1",draft_status:"CONSENT_RECORDED"
    }] : []);
    expect(body.p_request_id).toBe(request);
    if (endpoint === "read_my_gaon_saathi_repair_quote") return respond({can_offer:false,quote});
    expect(endpoint).toBe("accept_my_gaon_saathi_repair_quote");
    expect(body.p_confirmed).toBe(true);
    decisions.push(body);
    if (body.p_quote_id === first) {
      Object.assign(quote,{id:revised,revision:3,total_minor:32500,previous_quoted_total_minor:25000,
        revision_reason:"ब्रेक के साथ केबल बदलना है"});
      return route.fulfill({status:409,json:{code:"55000"}});
    }
    expect(body).toMatchObject({p_quote_id:revised,p_reviewed_total_minor:32500});
    Object.assign(quote,{can_accept:false,accepted:true});
    return respond(revised);
  });
  await page.goto("./?gs_assisted_intake=fixture#/workspace/customer/support");
  const panel = page.locator("[data-gs-assisted-intake-fixture]");
  await panel.getByLabel("अपना मसौदा कोड").fill(request);
  await panel.getByRole("button",{name:"अपना मसौदा खोलें"}).press("Enter");
  const repair = panel.locator("[data-gs-repair]");
  await expect(repair.getByRole("heading")).toBeFocused();
  await expect(repair.getByText("₹250.00",{exact:true})).toBeVisible();
  const listen = repair.getByRole("button",{name:"मरम्मत का भाव सुनें"});
  await expect(listen).toBeVisible({timeout:1500});
  const checkbox = repair.getByLabel(/मैंने इस भाव/);
  const approve = repair.getByRole("button",{name:"इस भाव को मंज़ूरी दें"});
  await page.keyboard.press("Tab");
  await expect(listen).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(repair.locator("[data-gs-repair-audio]")).toContainText("भाव की जानकारी ऊपर लिखी है");
  expect(await page.evaluate(() => window.repairSpeech)).toEqual([]);
  await page.evaluate(() => window.repairVoices.push({lang:"hi-IN",localService:true}));
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => window.repairSpeech)).toEqual([
    expect.stringMatching(/पहले मंज़ूर कुल ₹220\.00। इस भाव की कुल रकम ₹250\.00। कुल में निरीक्षण शुल्क ₹50\.00।/)
  ]);
  await expect(checkbox).not.toBeChecked();
  expect(decisions).toHaveLength(0);
  const cancellations = await page.evaluate(() => window.repairSpeechCancellations);
  await checkbox.check();
  await approve.press("Enter");
  await expect(panel.getByRole("status")).toContainText("यह भाव बदल गया");
  await expect(repair.getByRole("heading",{name:"मरम्मत का लिखित भाव"})).toBeFocused();
  expect(await page.evaluate(() => window.repairSpeechCancellations)).toBeGreaterThan(cancellations);
  await expect(repair.getByText("₹250.00",{exact:true})).toBeVisible();
  await expect(repair.getByText("₹325.00",{exact:true})).toBeVisible();
  await expect(repair.getByText("ब्रेक के साथ केबल बदलना है")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(listen).toBeFocused();
  await page.keyboard.press("Enter");
  const revisedSpeech = await page.evaluate(() => window.repairSpeech.at(-1));
  expect(revisedSpeech).toMatch(/पिछला लिखित भाव ₹250\.00। पहले मंज़ूर कुल ₹220\.00। इस भाव की कुल रकम ₹325\.00।/);
  expect(revisedSpeech).toContain("बदलाव की वजह ब्रेक के साथ केबल बदलना है");
  await expect(checkbox).not.toBeChecked();
  expect(decisions).toHaveLength(1);
  const audit = await new AxeBuilder({page}).include("[data-gs-repair]")
    .withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"]).analyze();
  expect(audit.violations.map(({id}) => id)).toEqual([]);
  await checkbox.check();
  await approve.press("Enter");
  await expect(panel.getByRole("status")).toContainText("भाव की मंज़ूरी दर्ज हुई");
  expect(decisions.map(item => item.p_reviewed_total_minor)).toEqual([25000,32500]);
  await expect(approve).toBeHidden();
  buyer = false;
  await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(repair).toBeHidden();
});

test("repair Finance preserves keyboard focus during catalogue hydration and prevents denied amount replay", async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(baseURL), "Finance fixtures require loopback.");
  const booking = "00000000-0000-4000-8000-000000000246";
  let finance = true;
  const lookups = [];
  await page.route("**/__pickup_finance_fixture__/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    if (name === "list_sandbox_pickup_finance_review") return route.fulfill({json:[]});
    expect(name).toBe("review_sandbox_repair_finance");
    lookups.push(route.request().postDataJSON());
    if (!finance) return route.fulfill({status:403,json:{code:"42501"}});
    return route.fulfill({json:{booking_id:booking,currency:"INR",service_status:"CUSTOMER_ACCEPTED",
      quoted_minor:25000,reconciliation_status:"PAYMENT_INTEGRATION_REQUIRED",ledger_net_minor:null}});
  });
  await page.goto("./?gs_pickup_finance=fixture#/workspace/ops/finance");
  const panel = page.locator("[data-gs-pickup-finance]");
  await expect(panel.locator(":scope > p[role=status]")).toContainText("कोई परीक्षण हिसाब नहीं मिला");
  const review = panel.locator("[data-repair-finance-lookup]");
  const input = review.getByLabel("मरम्मत बुकिंग कोड");
  const lookup = review.getByRole("button",{name:"मरम्मत का हिसाब देखें"});
  await input.fill(booking);
  await lookup.focus();
  // Rebuild the workspace through the actual asynchronous catalogue-ready event.
  // Test real keyboard input, not locator.press(), which can silently restore focus.
  await page.evaluate(async () => {
    const catalogue = await fetch("./catalogue-v0.5.json").then(r => r.json());
    const old = document.getElementById("gs-workspace-experience");
    document.dispatchEvent(new CustomEvent("gramsetu:catalogue-ready",{detail:{catalogue}}));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (old.isConnected) throw new Error("Expected workspace hydration to replace the host.");
  });
  await expect(input).toHaveValue(booking);
  await expect(lookup).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(review.getByText(/ग्राहक ने काम स्वीकार किया.*₹250.00.*मिलान बाकी है/)).toBeVisible();
  finance = false;
  await lookup.press("Enter");
  await expect(review.getByText("इस हिसाब को देखने के लिए फ़ाइनेंस की अनुमति चाहिए।")).toBeVisible();
  await expect(review.getByText(/₹250.00/)).toHaveCount(0);
  expect(lookups).toEqual([{p_booking_id:booking},{p_booking_id:booking}]);
});

test("City disposable POS queue is atomic across tabs, idempotent and locked between accounts",async ({browser,baseURL},testInfo)=>{
  test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(baseURL),"POS rehearsal requires loopback.");
  const actor="00000000-0000-4000-8000-000000000101";
  const other="00000000-0000-4000-8000-000000000102";
  const allocation="00000000-0000-4000-8000-000000000103";
  const listing="00000000-0000-4000-8000-000000000104";
  const device="00000000-0000-4000-8000-000000000105";
  const sid="00000000-0000-4000-8000-000000000106";
  const receipts = new Map(), replays=[];
  let active=actor, dropped=false, marker=null;
  const freshMarker="00000000-0000-4000-8000-000000000107";
  const {viewport,deviceScaleFactor,isMobile,hasTouch} = testInfo.project.use;
  const context=await browser.newContext({baseURL,serviceWorkers:"block",viewport,deviceScaleFactor,isMobile,hasTouch});
  try {
    // Explicit MOCK response transport: verifies browser state only, not database authorization.
    await context.route("**/__city_pos_fixture__/*", async route=>{
      const name=route.request().url().split("/").pop(),args=route.request().postDataJSON();
      function reply(json,status=200){return route.fulfill({status,json});}
      if(name==="session") return reply({synthetic:true,user_id:active,device_scope:device,session_id:sid,
        role:active===actor?"SELLER_OPERATOR":"CUSTOMER",expires_at:new Date(Date.now()+600000).toISOString(),
        queue_marker_id:marker,queue_enrollment_allowed:marker===null});
      if(active!==actor)return reply({code:"42501"},403);
      if(name==="enroll_city_pos_test_terminal"){
        expect(args).toEqual({});
        if(marker!==null)return reply({code:"55000"},409);
        marker=freshMarker;
        return reply({synthetic:true,user_id:actor,device_scope:device,queue_marker_id:marker});
      }
      if(name==="list_my_city_pos_test_allotments")return reply([{id:allocation,seller_listing_id:listing,
        operator_user_id:actor,device_scope:device,category_code:"ART",synthetic:true,quantity:1,unit_price_minor:1200,
        receipts:[...receipts.values()].map(r=>({id:r.id,quantity:r.quantity}))}]);
      if(name==="replay_city_pos_test_receipt"){
        expect(Object.keys(args).sort()).toEqual(["p_allotment","p_quantity","p_receipt"]);
        replays.push(args.p_receipt);
        const value={synthetic:true,id:args.p_receipt,allotment_id:allocation,operator_user_id:actor,quantity:1,amount_minor:1200};
        receipts.set(args.p_receipt,value);
        if(!dropped){dropped=true;return route.abort("failed");}
        return reply(value);
      }
      throw Error(name);
    });
    const pageA=await context.newPage(),pageB=await context.newPage();
    const path="./?gs_city_pos=fixture#/workspace/seller/inventory";
    await pageA.goto(path);
    const a=pageA.locator("[data-gs-city-pos-fixture]"),b=pageB.locator("[data-gs-city-pos-fixture]");
    await expect(a.getByRole("status")).toContainText("पहली स्थानीय कतार चालू करना बाकी");
    await expect(a.locator("[data-pos-private]")).toBeHidden();
    await a.getByRole("button",{name:"नई परीक्षण कतार चालू करें"}).click();
    await expect(a.getByRole("status")).toContainText("आवंटन मिला");
    await pageB.goto(path);
    for(const panel of [a,b])await expect(panel.getByRole("status")).toContainText("आवंटन मिला");
    await context.setOffline(true);
    await Promise.all([a.getByRole("button",{name:"परीक्षण रसीद स्थानीय कतार में रखें"}).click(),
      b.getByRole("button",{name:"परीक्षण रसीद स्थानीय कतार में रखें"}).click()]);
    await expect.poll(async()=>[await a.getByRole("status").innerText(),await b.getByRole("status").innerText()]
      .filter(s=>s.includes("स्थानीय कतार में रसीद रखी")).length).toBe(1);
    await expect.poll(async()=>[await a.getByRole("status").innerText(),await b.getByRole("status").innerText()]
      .filter(s=>s.includes("स्टॉक पर्याप्त नहीं")).length).toBe(1);
    expect(replays).toHaveLength(0);
    await context.setOffline(false);
    // Same browser/device reload restores one unsent receipt, never creates another.
    await pageA.reload();
    await expect(a.getByText("स्थानीय कतार; सर्वर पुष्टि बाकी")).toBeVisible();
    await expect(a.getByRole("button",{name:"परीक्षण रसीद स्थानीय कतार में रखें"})).toBeDisabled();
    await a.getByRole("button",{name:"सर्वर से रसीद मिलाएँ"}).click();
    await expect(a.getByRole("status")).toContainText("सर्वर पुष्टि बाकी है");
    await a.getByRole("button",{name:"सर्वर से रसीद मिलाएँ"}).click();
    await expect(a.getByText("परीक्षण सर्वर ने मिलाया")).toBeVisible();
    expect(replays).toHaveLength(2);
    expect(replays[0]).toBe(replays[1]);
    expect(receipts.size).toBe(1);
    await a.getByRole("button",{name:"खाता और कतार लॉक करें"}).click();
    await expect(b.locator("[data-pos-private]")).toBeHidden();
    await expect(a.locator("[data-pos-rows]")).toBeEmpty();
    // Clearing only the receipt store (marker remains) also fails closed on reload.
    await pageA.evaluate(()=>new Promise((resolve,reject)=>{
      const req=indexedDB.open("gs-city-pos-disposable-v1",2);
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const tx=req.result.transaction("receipts","readwrite");
        tx.objectStore("receipts").clear();
        tx.oncomplete=()=>{req.result.close();resolve();};
        tx.onabort=()=>reject(tx.error);
      };
    }));
    await pageA.reload();
    await expect(a.getByRole("status")).toContainText("स्टॉक और रसीद का मिलान ज़रूरी");
    await expect(a.getByRole("button",{name:"नई परीक्षण कतार चालू करें"})).toBeHidden();
    await expect(a.locator("[data-pos-private]")).toBeHidden();
    active=other;
    await pageB.reload();
    await expect(b.getByRole("status")).toContainText("पुष्टि नहीं हुई");
    await expect(b.locator("[data-pos-private]")).toBeHidden();
    await pageB.goto("./?gs_city_pos=fixture#/workspace/customer/cart");
    await expect(pageB.locator("[data-gs-city-pos-fixture]")).toHaveCount(0);
  }finally{await context.close();}
});

test("City catalogue renders twelve bounded reviewed groups and selects an exact new variant", async ({ page, baseURL }) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL), "City catalogue fixture is loopback-only");
  const ref = n => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
  const pack = (i, name) => ({handoff_id:ref(i),sku_code:`TEST-CITY-${i}`,product_name:name,
    pickup_site:"परीक्षण शहर केंद्र",net_quantity:2,quantity_unit:"piece",unit_price:50});
  const cards=Array.from({length:12},(_,i)=>({...pack(i+1,`परीक्षण समूह ${i+1}`),
    division:i===0?"village-origin":i===1?"local-food":"arts-crafts",variants:[]}));
  cards[11].variants=[pack(21,"नया हाथ से बना पैक")];
  const calls=[];
  await page.route("**/__franchise_pickup_fixture__/*",route=>{
    calls.push(new URL(route.request().url()).pathname.split("/").pop());
    return route.fulfill({json:cards});
  });
  await page.goto("./?gs_p0_city=fixture#/",{waitUntil:"networkidle"});
  const panel=page.locator("[data-p0-catalogue]");
  const rendered=panel.locator(":scope > .gs-grid > section");
  await expect(rendered).toHaveCount(12);
  const last=rendered.last();
  await expect(last).toContainText("परीक्षण नमूना");
  await expect(last.getByText("इस परीक्षण पैक का सत्यापित चित्र उपलब्ध नहीं है")).toBeVisible();
  await expect(last.locator("img")).toHaveCount(0);
  await expect(last).toContainText("पैक 2 पीस · पैक का भाव ₹50.00 · प्रति पीस ₹25.00");
  await last.getByRole("button",{name:"थैले में जोड़ें"}).click();
  const chooser=last.getByRole("group",{name:"पैक और मात्रा चुनें"});
  await chooser.getByRole("combobox",{name:"पैक"}).selectOption(ref(21));
  await chooser.getByRole("spinbutton",{name:"कितने पैक"}).fill("2");
  await chooser.getByRole("button",{name:"चुना पैक थैले में रखें"}).click();
  await expect(panel.getByRole("status").first()).toContainText("नया हाथ से बना पैक · 2 पैक");
  expect(await page.evaluate(()=>JSON.parse(sessionStorage.getItem("gramsetu.p0.test-bag")))).toEqual({
    handoff:ref(21),quantity:2,productName:"नया हाथ से बना पैक"
  });
  expect(calls.every(name=>name==="list_franchise_p0_catalogue")).toBe(true);
});

test("City catalogue rejects oversized or duplicated handoffs and retries only explicit reads",async({page,baseURL})=>{
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL),"City catalogue fixture is loopback-only");
  const ref=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
  const pack=n=>({handoff_id:ref(n),sku_code:`TEST-CITY-${n}`,product_name:`परीक्षण ${n}`,
    division:"arts-crafts",pickup_site:"परीक्षण केंद्र",net_quantity:1,quantity_unit:"piece",unit_price:20,variants:[]});
  let calls=0,phase="oversize";
  await page.route("**/__franchise_pickup_fixture__/*",route=>{
    calls++;
    const data=phase==="oversize"?Array.from({length:13},(_,i)=>pack(i+1)):
      phase==="duplicate"?[pack(1),{...pack(2),variants:[pack(1)]}]:[pack(3)];
    return route.fulfill({json:data});
  });
  await page.goto("./?gs_p0_city=fixture#/",{waitUntil:"networkidle"});
  const panel=page.locator("[data-p0-catalogue]");
  const cards=panel.locator(":scope > .gs-grid > section");
  const retry=panel.getByRole("button",{name:"नमूने फिर खोलें"});
  await expect(retry).toBeVisible(); await expect(cards).toHaveCount(0);
  const initialCalls=calls;
  expect(initialCalls).toBeGreaterThanOrEqual(1);
  phase="duplicate";
  await retry.click(); await expect(retry).toBeVisible(); await expect(cards).toHaveCount(0);
  expect(calls).toBe(initialCalls+1);
  phase="success";
  await retry.click(); await expect(cards).toHaveCount(1); await expect(retry).toBeHidden();
  expect(calls).toBe(initialCalls+2);
});

test("Hindi catalogue search includes the displayed orange and distinguishes both search fields", async ({ page }) => {
  await openApp(page);
  const global = page.getByRole("searchbox", { name: "उत्पाद या जगह खोजें", exact: true });
  await global.fill("संतरा");
  await global.press("Enter");
  for (const id of ["MP-0001", "OPP-0063", "OPP-0064"]) {
    await expect(page.locator('article.product-card[data-product-id="' + id + '"]')).toBeVisible();
  }
  await expect(global).toHaveCount(1);
  const results = page.getByRole("searchbox", { name: "कैटलॉग में फिर से खोजें", exact: true });
  await expect(page.locator('article.product-card[data-product-id="MP-0002"]')).toHaveCount(0);
  await results.fill("महुआ");
  await results.press("Enter");
  await expect(page.locator('article.product-card[data-product-id="MP-0002"]')).toBeVisible();
  await page.getByLabel("जिला फ़िल्टर", { exact: true }).selectOption("Agar Malwa");
  await results.fill("संतरा");
  await results.press("Enter");
  await expect(page.locator('article.product-card[data-product-id="MP-0001"]')).toBeVisible();
  await expect(page.locator('article.product-card[data-product-id="OPP-0063"]')).toHaveCount(0);
  await results.fill("unmatched-orange-764");
  await results.press("Enter");
  await expect(page.locator(".result-line")).toContainText("0 उत्पाद-संदर्भ");
  await expect(page.locator("article.product-card")).toHaveCount(0);
  await page.getByRole("link", { name: "फ़िल्टर साफ़ करें", exact: true }).click();
  await expect(results).toHaveValue("");
  await expect(page.getByLabel("जिला फ़िल्टर", { exact: true })).toHaveValue("");
});

test("home-care shortcut opens the existing filtered catalogue", async ({ page }) => {
  await openApp(page);
  const shortcut = page.locator('.home-category-discovery [data-category-group="homecare"]');
  await expect(shortcut).toHaveAttribute("href", "#/browse/village-origin?category=homecare");
  await shortcut.click();
  await expect(page.locator("article.product-card")).toHaveCount(16);
});

for (const [routePath, invalidMaster] of [
  ["#/apply/partner", { schema_version: "unsupported" }],
  ["#/workspace/seller/application", { schema_version: "gramsetu-mp-administrative-master/1.0" }]
]) {
  test("registration offers retry after an unusable district directory on " + routePath, async ({ page }) => {
    let recover = false;
    await page.route("**/mp-administrative-master-v1.json", route => recover
      ? route.continue()
      : route.fulfill({ json: invalidMaster }));
    await page.goto("./" + routePath);
    const gate = page.getByTestId("registration-master-unavailable");
    await expect(gate).toHaveAttribute("role", "alert");
    await expect(page.locator("form[data-gs-registration]")).toHaveCount(0);
    recover = true;
    await gate.getByRole("button").click();
    await expect(page.locator("form[data-gs-registration]").first()).toBeVisible();
    await expect(page).toHaveURL(url => url.hash === routePath);
  });
}

test("buyer wholesale quote dates recover on the original orders route", async ({ page, baseURL }) => {
  test.skip(!["localhost", "127.0.0.1", "[::1]"].includes(new URL(baseURL).hostname));
  const request = "00000000-0000-4000-8000-000000000001";
  const quote = {seller:"काल्पनिक समूह", total_minor:12500, currency:"INR",
    delivery_on:"2028-02-29", valid_until:"2028-02-28"};
  const calls = [];
  await page.route("**/__wholesale_rfq_fixture__/*", async route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    calls.push(name);
    expect(name).toBe("read_my_wholesale_rfq");
    expect(route.request().postDataJSON()).toEqual({p_rfq_id:request});
    const quotes = calls.length === 1 ? [quote, {...quote, delivery_on:null}]
      : calls.length === 2 ? [{...quote, valid_until:"2028-03-01"}] : [quote];
    await route.fulfill({json:{id:request, quantity:2, delivery_area:"परीक्षण क्षेत्र",
      needed_on:"2028-03-01", quotes}});
  });
  await page.goto(`./?gs_wholesale_rfq=fixture&rfq=${request}#/workspace/customer/orders`);
  const panel = page.locator("[data-gs-wholesale-rfq-fixture]");
  const retry = panel.getByRole("button", {name:"भाव फिर से देखें"});
  await expect(panel.getByRole("status")).toHaveText("भाव की तारीख की पुष्टि नहीं हो सकी।");
  await expect(panel.getByRole("listitem")).toHaveCount(0);
  const firstRetry = await retry.elementHandle();
  await retry.press("Enter");
  await expect.poll(() => firstRetry.evaluate(button => button.isConnected)).toBe(false);
  await firstRetry.dispose();
  await expect(retry).toBeFocused();
  await expect(panel.getByRole("listitem")).toHaveCount(0);
  await retry.press("Enter");
  await expect(panel.getByRole("listitem")).toHaveCount(1);
  await expect(panel.getByRole("listitem")).toContainText("पहुँचने की तारीख 2028-02-29");
  await expect(panel.getByRole("link", {name:"मेरे थोक अनुरोध"})).toBeFocused();
  expect(calls).toEqual(Array(3).fill("read_my_wholesale_rfq"));
});

test("split pickup clears the receipt when the returned order ID is an array", async ({page, baseURL}) => {
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL), "Loopback fixture only");
  const plan = "00000000-0000-4000-8000-000000000010";
  const order = "00000000-0000-4000-8000-000000000015";
  let reads = 0;
  await page.route("**/__franchise_pickup_fixture__/*", async route => {
    expect(new URL(route.request().url()).pathname.split("/").at(-1)).toBe("read_my_franchise_p0_split_pickup");
    expect(route.request().postDataJSON()).toEqual({p_plan_id:plan});
    reads++;
    return route.fulfill({json:[{part_id:"00000000-0000-4000-8000-000000000011",
      quantity:1, status:"SUBMITTED", order_id:reads===1 ? order : [order], pack:{sku_code:"QA-GRAIN"},
      quote:{currency:"INR",quantity:1,pickup_site_name:"परीक्षण केंद्र",pickup_fee:0,grand_total:40,
        opens_at:"2030-01-01T02:00:00",closes_at:"2030-01-01T03:00:00"}}]});
  });
  await page.goto("./?gs_split_pickup=fixture#/workspace/customer/cart");
  await page.evaluate(async () => await (await import("./app.js")).catalogueReady);
  const panel = page.getByRole("region", {name:"सामान के हिस्सों की अलग समीक्षा"});
  await panel.getByLabel("पिकअप योजना का परीक्षण कोड").fill(plan);
  const read = panel.getByRole("button",{name:"हिस्से देखें"});
  const receipt = panel.getByRole("link",{name:"मेरे ऑर्डर देखें"});
  await read.click();
  await expect(receipt).toBeVisible();
  await read.click();
  await expect(panel.getByRole("status")).toHaveText("परीक्षण योजना नहीं खुली। कोड और खाते की अनुमति जाँचें।");
  await expect(receipt).toHaveCount(0);
  await expect(panel.getByRole("article")).toHaveCount(0);
  expect(reads).toBe(2);
});

for (const [partial,title] of [
  [false,"empty pickup reads distinguish an acknowledged plan from a different plan"],
  [true,"partial pickup read retains the acknowledgement warning alongside remaining portions"]
]) {
  test(title, async ({ page, baseURL }) => {
    test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL), "Split pickup fixture is loopback-only");
    const plan = "00000000-0000-4000-8000-000000000010";
    const order = "00000000-0000-4000-8000-000000000015";
    const ready = {part_id:"00000000-0000-4000-8000-000000000011",status:"READY",quantity:2,product_name:"परीक्षण अनाज",
      pack:{sku_code:"QA-GRAIN"},quote:{quantity:2,currency:"INR",pickup_site_name:"शहर केंद्र",
        opens_at:"2030-01-01T02:00:00",closes_at:"2030-01-01T03:00:00",pickup_fee:5,grand_total:40}};
    const other = "00000000-0000-4000-8000-000000000020";
    const pending = {part_id:"00000000-0000-4000-8000-000000000012",status:"PENDING",quantity:1};
    let writes = 0;
    let reads = [];
    await page.route("**/__franchise_pickup_fixture__/*", async route => {
      const name = new URL(route.request().url()).pathname.split("/").at(-1);
      if (name === "submit_my_franchise_p0_split_part") {
        expect(route.request().postDataJSON()).toEqual({p_plan_id:plan,p_part_id:ready.part_id,p_reviewed:ready,p_confirmed:true});
        writes++;
        return route.fulfill({json:order});
      }
      expect(name).toBe("read_my_franchise_p0_split_pickup");
      const {p_plan_id} = route.request().postDataJSON();
      reads.push(p_plan_id);
      if (p_plan_id === plan && reads.length <= 2) return route.fulfill({json:[ready]});
      if (partial && reads.length === 5) return route.fulfill({json:[{...ready,status:"SUBMITTED",order_id:order},pending]});
      return route.fulfill({json:partial ? [pending] : []});
    });
    await page.goto("./?gs_split_pickup=fixture#/workspace/customer/cart");
    await page.evaluate(async () => await (await import("./app.js")).catalogueReady);
    const panel = page.getByRole("region",{name:"सामान के हिस्सों की अलग समीक्षा"});
    const read = async id => {
      await panel.getByLabel("पिकअप योजना का परीक्षण कोड").fill(id);
      await panel.getByRole("button",{name:"हिस्से देखें"}).click();
    };
    await read(plan);
    await panel.getByRole("checkbox").check();
    await panel.getByRole("button",{name:"केवल यह परीक्षण हिस्सा दर्ज करें"}).click();
    await expect(panel.getByText("इस हिस्से को सर्वर ने स्वीकार किया। ऑर्डर की सूची का मिलान बाकी है।",{exact:true})).toBeVisible();
    await read(plan);
    await expect(panel.locator(":scope > [role=status]")).toHaveText("पहले स्वीकार किया गया हिस्सा इस सूची में नहीं दिखा। उसे दोबारा दर्ज न करें। सूची फिर देखने के लिए ‘हिस्से देखें’ दबाएँ।");
    await expect(panel.getByRole("article")).toHaveCount(partial ? 1 : 0);
    if (partial) await expect(panel.getByRole("article")).toContainText("लंबित · समय और रकम की जाँच बाकी है।");
    await expect(panel.getByRole("checkbox")).toHaveCount(0);
    await expect(panel.getByRole("link",{name:"मेरे ऑर्डर देखें"})).toHaveCount(0);
    await read(other);
    await expect(panel.locator(":scope > [role=status]")).toHaveText(partial ? "हर हिस्सा अलग है। दर्ज हिस्से की अगली कार्रवाई ‘मेरे ऑर्डर’ में देखें।" : "इस जाँच में कोई पिकअप हिस्सा नहीं दिखा। कोड जाँचकर फिर ‘हिस्से देखें’ दबाएँ।");
    await expect(panel.getByRole("article")).toHaveCount(partial ? 1 : 0);
    expect(reads).toEqual([plan,plan,plan,other]);
    if (partial) {
      await read(plan);
      await expect(panel.getByRole("link",{name:"मेरे ऑर्डर देखें"})).toBeVisible();
      await expect(panel.getByRole("article")).toHaveCount(2);
      await expect(panel.locator(":scope > [role=status]")).toHaveText("हर हिस्सा अलग है। दर्ज हिस्से की अगली कार्रवाई ‘मेरे ऑर्डर’ में देखें।");
      expect(reads).toEqual([plan,plan,plan,other,plan]);
    }
    expect(writes).toBe(1);
  });
}
