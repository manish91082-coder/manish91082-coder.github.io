const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { expect } = require("@playwright/test");

const base = new URL(process.env.GRAMSETU_BROWSER_FRONTEND);
const gateway = new URL(process.env.GRAMSETU_BROWSER_POSTGREST);
for (const endpoint of [base,gateway]) {
  assert.equal(endpoint.protocol,"http:");
  assert.equal(endpoint.hostname,"127.0.0.1");
  assert.ok(endpoint.port && !endpoint.username && !endpoint.password && !endpoint.search && !endpoint.hash);
}
assert.equal(base.pathname,"/gramsetu/marketplace/");
assert.equal(gateway.pathname,"/");
const fixture = JSON.parse(process.env.GRAMSETU_P0_CITY_FIXTURE);
const checkout = ["list_franchise_p0_catalogue","read_my_franchise_p0_buyer","register_my_franchise_p0_buyer","list_my_reviewed_franchise_pickups",
  "read_my_reviewed_franchise_pickup","read_franchise_p0_pack","review_my_franchise_p0_offers","submit_my_franchise_p0_pickup","list_my_franchise_p0_orders"];

async function open(context,view,token,allowed,actorId = fixture.buyerId) {
  const page = await context.newPage();
  await page.route("**/*",async route => {
    const url = new URL(route.request().url());
    if (url.origin !== base.origin) return route.abort();
    const prefix = base.pathname + "__franchise_pickup_fixture__/";
    if (!url.pathname.startsWith(prefix)) return route.continue();
    const name = url.pathname.slice(prefix.length);
    if (name === "session") return route.fulfill({json:{user_id:typeof actorId === "function" ? actorId() : actorId,role:"synthetic"}});
    assert.ok(allowed.includes(name),name);
    const payload = route.request().postDataJSON();
    if (payload.p_order_id) assert.equal(payload.p_order_id,fixture.order);
    if (payload.p_handoff_id) assert.equal(payload.p_handoff_id,fixture.handoff);
    const sessionToken = typeof token === "function" ? token() : token;
    const response = await fetch(new URL("rpc/"+name,gateway),{
      method:"POST",headers:{"Content-Profile":"marketplace","Content-Type":"application/json",
        ...(name !== "list_franchise_p0_catalogue" && sessionToken ? {Authorization:"Bearer "+sessionToken} : {})},
      body:JSON.stringify(payload),redirect:"error",signal:AbortSignal.timeout(10000)
    });
    return route.fulfill({status:response.status,contentType:"application/json",body:await response.text()});
  });
  const url = new URL(base);
  url.search = fixture.phase === "pilot-availability" ? "gs_pilot_pickup=fixture" :
    fixture.phase === "stock-interest" ? "gs_pilot_pickup=fixture&gs_city_stock_interest=fixture" :
    fixture.phase === "offer-hub" ? "gs_offer_hub=fixture" :
    fixture.phase === "demand-signals" ? "gs_demand_signals=fixture" :
    fixture.phase === "suggested-boxes" ? "gs_p0_boxes=fixture&gs_p0_city=fixture&gs_franchise_pickup=fixture" :
    fixture.phase === "offer-funding" ? "gs_offer_funding=fixture" :
    ["campaign-calendar","campaign-outcomes"].includes(fixture.phase) ? "gs_campaign_calendar=fixture" :
    fixture.phase === "workspace-suggestions" ? "gs_workspace_suggestions=fixture" :
    ["gaon-walkin","partner-coverage"].includes(fixture.phase) ? "gs_gaon_walkin=fixture" :
    fixture.phase === "split-pickup" ? "gs_split_pickup=fixture" :
    fixture.phase === "pickup-ratings" ? "gs_pickup_ratings=fixture" :
      "gs_franchise_pickup=fixture&gs_p0_city=fixture&gs_offer_preview=fixture&gs_pickup_notice=fixture&gs_customer_data_requests=fixture";
  url.hash = view?.startsWith("/") ? view : view ? "/workspace/"+view : "/";
  await page.goto(url.href);
  return page;
}

async function openWork(page) {
  const panel = page.locator("[data-franchise-pickup-work]");
  await panel.getByLabel("पिकअप ऑर्डर कोड").fill(fixture.order);
  await panel.getByRole("button",{name:"पिकअप ऑर्डर देखें"}).press("Enter");
  return panel;
}

function orderCard(page) {
  return page.locator("[data-gs-franchise-orders-fixture] [data-order-list] > section")
    .filter({has:page.getByText(fixture.order,{exact:true})});
}

async function run(context) {
  if (fixture.phase === "counter-readback") {
    assert.ok(fixture.counterId && fixture.counterId !== fixture.buyerId);
    const page = await open(context, "franchise/operations", fixture.counterToken,
      ["read_my_franchise_p0_intake", "list_franchise_sandbox_return_work", "read_franchise_sandbox_pickup_work"], fixture.counterId);
    for (const width of [390, 1440]) {
      await page.setViewportSize({width, height:900});
      await page.reload();
      assert.equal(new URL(page.url()).hash, "#/workspace/franchise/operations");
      assert.equal(await page.evaluate(() => innerWidth), width);
      const [response, panel] = await Promise.all([
        page.waitForResponse(r => r.url().endsWith("/read_franchise_sandbox_pickup_work") &&
          r.request().postDataJSON()?.p_order_id === fixture.order),
        openWork(page)
      ]);
      assert.equal(response.status(), 200);
      assert.deepEqual(response.request().postDataJSON(), {p_order_id:fixture.order, p_workspace:"COUNTER"});
      const row = await response.json();
      assert.equal(row.order_id, fixture.order);
      assert.equal(row.status, "DELIVERED");
      assert.equal(row.can_handover, false);
      await expect(panel.locator("[data-work-summary]")).toContainText(row.product_name+" · मात्रा "+row.quantity+" · "+row.pickup_site+" · सामान सौंपा गया");
      await expect(panel.getByRole("button",{name:"सामान सौंपना दर्ज करें"})).toHaveCount(0);
      console.log("PASS original franchise operations assigned delivered order readback "+width);
    }
    return;
  }
  if (fixture.phase === "pickup-ratings") {
    let token = fixture.buyerToken;
    const page = await open(context,"customer/orders",()=>token,
      ["read_my_verified_pickup_rating_panel","record_my_verified_pickup_rating"]);
    const panel = page.getByRole("region",{name:"पिकअप पर निजी राय"});
    const code = panel.getByLabel("परीक्षण ऑर्डर कोड");
    const read = panel.getByRole("button",{name:"राय देने के विकल्प देखें"});
    const product = panel.getByRole("group",{name:/^सामान ·/});
    const service = panel.getByRole("group",{name:/^केंद्र की सेवा ·/});
    const status = panel.getByRole("status");
    async function show() {
      await code.fill(fixture.order);
      const [response] = await Promise.all([
        page.waitForResponse(value => value.url().endsWith("/read_my_verified_pickup_rating_panel"), {timeout:10000}),
        read.click()
      ]);
      expect(response.status()).toBe(200);
    }
    await show();
    await product.getByLabel("अंक").selectOption("1");
    await product.getByLabel("लिखित राय (वैकल्पिक)").fill("सामान के बारे में पहला पाठ");
    const confirmed = product.getByRole("checkbox");
    await confirmed.check();
    const text = "सामान के बारे में मंज़ूर लिखित राय";
    await product.getByLabel("लिखित राय (वैकल्पिक)").fill(text);
    await expect(confirmed).not.toBeChecked();
    await product.getByRole("button",{name:"निजी राय दर्ज करें"}).press("Enter");
    await expect(status).toContainText("पुष्टि करें");
    await confirmed.check();
    await product.getByRole("button",{name:"निजी राय दर्ज करें"}).press("Enter");
    await expect(panel).toContainText(`1/5 · ${text}`);
    await expect(product).toHaveCount(0);
    await service.getByLabel("अंक").selectOption("5");
    await service.getByRole("button",{name:"निजी राय दर्ज करें"}).press("Enter");
    await expect(panel).toContainText("5/5");
    await page.reload();
    await expect(code).toHaveValue("");
    await show();
    await expect(panel).toContainText(`1/5 · ${text}`);
    await expect(panel).toContainText("5/5");
    token = fixture.otherBuyerToken;
    await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(code).toHaveValue("");
    await expect(panel).not.toContainText(text);
    await show();
    await expect(status).toContainText("इस खाते में राय देने के लिए पूरा पिकअप नहीं मिला।");
    await expect(panel.getByRole("group")).toHaveCount(0);
    const standardWorkspace = new URL(page.url());
    standardWorkspace.searchParams.delete("gs_pickup_ratings");
    await page.goto(standardWorkspace.href);
    await expect(page.locator("#gs-workspace-experience")).toBeVisible();
    await expect(panel).toHaveCount(0);
    console.log("PASS: restored Chromium separates private pickup ratings, confirms edited text and protects scores after a buyer switch");
    return;
  }
  if (fixture.phase === "split-pickup") {
    const page = await open(context,"customer/cart",fixture.splitToken,
      ["read_my_franchise_p0_split_pickup","submit_my_franchise_p0_split_part"]);
    await page.waitForLoadState("networkidle");
    const panel = page.getByRole("region",{name:"सामान के हिस्सों की अलग समीक्षा"});
    const input = panel.getByLabel("पिकअप योजना का परीक्षण कोड");
    const read = panel.getByRole("button",{name:"हिस्से देखें"});
    const parts = panel.getByRole("article");
    await input.fill(fixture.splitPlan);
    await read.press("Enter");
    await expect(parts).toHaveCount(2);
    await expect(parts.first()).toContainText("समीक्षा के लिए तैयार");
    await expect(parts.first()).toContainText("देय ₹40.00");
    await expect(parts.nth(1)).toContainText("अनुमानित देय ₹95.00");
    await expect(parts.nth(1).getByRole("button",{name:"केवल यह परीक्षण हिस्सा दर्ज करें"})).toHaveCount(0);
    const accept = parts.first().getByLabel("मैंने इस हिस्से का समय, जगह और पूरी रकम समझ ली है।");
    await expect(accept).not.toBeChecked();
    await accept.check();
    await parts.first().getByRole("button",{name:"केवल यह परीक्षण हिस्सा दर्ज करें"}).press("Enter");
    await expect(parts.first()).toContainText("परीक्षण ऑर्डर दर्ज");
    await expect(parts.nth(1)).toContainText("लंबित");
    await page.reload();
    await page.waitForLoadState("networkidle");
    await input.fill(fixture.splitPlan);
    await read.click();
    await expect(parts.first().getByRole("link",{name:"मेरे ऑर्डर देखें"})).toBeVisible();
    await expect(parts.nth(1)).toContainText("लंबित");
    console.log("PASS: one confirmed pickup portion becomes an order while the other quote stays pending after reload");
    return;
  }
  if (fixture.phase === "partner-coverage") {
    const read = "list_my_gaon_test_walkin_slots";
    let token = fixture.operatorToken;
    let actor = fixture.operatorId;
    assert.ok(actor && actor !== fixture.deniedId && fixture.deniedId);
    const page = await open(context,"partner/coverage",()=>token,[read],()=>actor);
    const panel = page.getByRole("region",{name:"मेरे पिकअप केंद्रों की परीक्षण क्षमता"});
    async function readRows() {
      const [response] = await Promise.all([
        page.waitForResponse(r=>r.url().endsWith("/"+read) && r.request().method()==="POST"),
        panel.getByRole("button",{name:"केंद्र और क्षमता देखें"}).press("Enter")
      ]);
      assert.deepEqual(response.request().postDataJSON(),{});
      return response;
    }
    for (const width of [390,1365]) {
      token = fixture.operatorToken;
      actor = fixture.operatorId;
      await page.setViewportSize({width,height:900});
      await page.reload();
      assert.equal(new URL(page.url()).hash,"#/workspace/partner/coverage");
      assert.equal(await page.evaluate(()=>innerWidth),width);
      const response = await readRows();
      assert.equal(response.status(),200);
      const rows = await response.json();
      const matches = rows.filter(row=>row.slot_id===fixture.walkinSlot);
      assert.equal(matches.length,1);
      const [row] = matches;
      assert.deepEqual([row.remaining,row.walkin_remaining,row.public_remaining],[1,1,0]);
      await expect(panel.getByRole("listitem")).toHaveCount(rows.length);
      await expect(panel.getByRole("listitem").filter({hasText:row.site})
        .filter({hasText:"केंद्र पर आने के लिए खाली स्थान: 1 · सामान्य खाली स्थान: 0"})).toHaveCount(1);
      await expect(panel.getByRole("button")).toHaveCount(1);
      for (const [id,key,status] of [[fixture.deniedId,fixture.buyerToken,403],[null,null,401]]) {
        actor = id;
        token = key;
        await page.reload();
        await expect(panel.getByRole("listitem")).toHaveCount(0);
        assert.equal((await readRows()).status(),status);
        await expect(panel.getByRole("status")).toContainText("क्षमता उपलब्ध नहीं है");
        await expect(panel.getByRole("listitem")).toHaveCount(0);
      }
      console.log("PARTNER_COVERAGE_READBACK " + width);
    }
    return;
  }
  if (fixture.phase === "gaon-walkin") {
    let actor = fixture.operatorId;
    assert.ok(actor && actor !== fixture.deniedId && fixture.deniedId);
    let token = fixture.operatorToken;
    const page = await open(context,"partner/tasks",()=>token,
      ["list_my_gaon_test_walkin_slots","confirm_my_gaon_test_walkin_visit"],()=>actor);
    await page.waitForLoadState("networkidle");
    const panel = page.getByRole("region",{name:"सीधे केंद्र आने वालों के परीक्षण स्लॉट"});
    const read = panel.getByRole("button",{name:"मेरे केंद्र के स्लॉट देखें"});
    const items = panel.getByRole("listitem");
    for (const width of [390,1440]) {
      await page.setViewportSize({width,height:900});
      await page.reload();
      assert.equal(new URL(page.url()).hash,"#/workspace/partner/tasks");
      assert.equal(await page.evaluate(()=>innerWidth),width);
      const [response]=await Promise.all([
        page.waitForResponse(r=>r.url().endsWith("/list_my_gaon_test_walkin_slots") && r.request().method()==="POST"),
        read.press("Enter")
      ]);
      assert.equal(response.status(),200);
      assert.deepEqual(response.request().postDataJSON(),{});
      const data=await response.json();
      const matching=data.filter(row=>row.slot_id===fixture.walkinSlot);
      assert.equal(matching.length,1);
      const row=matching[0];
      assert.deepEqual([row.remaining,row.walkin_remaining,row.public_remaining],[1,1,0]);
      await expect(items.filter({hasText:row.site}).filter({hasText:"कुल खाली 1 · केंद्र आने वालों के लिए 1 · सभी के लिए 0"})).toHaveCount(1);
      console.log("PARTNER_TASKS_READBACK "+width);
    }
    await read.press("Enter");
    await expect(panel).toContainText("कुल खाली 1 · केंद्र आने वालों के लिए 1 · सभी के लिए 0");
    await expect(panel).toContainText("कुल खाली 1 · केंद्र आने वालों के लिए 0 · सभी के लिए 1");
    await panel.getByLabel("केंद्र और समय").selectOption(fixture.walkinSlot);
    await expect(panel.getByLabel("ग्राहक ने केंद्र का यह समय मंज़ूर किया है।")).not.toBeChecked();
    await panel.getByLabel("ग्राहक ने केंद्र का यह समय मंज़ूर किया है।").check();
    await panel.getByRole("button",{name:"परीक्षण केंद्र-भेंट दर्ज करें"}).click();
    await expect(panel.getByRole("status")).toContainText("परीक्षण केंद्र-भेंट दर्ज हुई");
    await expect(panel).not.toContainText("कुल खाली 1 · केंद्र आने वालों के लिए 1");
    await page.reload();
    await page.waitForLoadState("networkidle");
    await read.click();
    await expect(items).toHaveCount(3);
    actor = fixture.deniedId;
    token = fixture.buyerToken;
    await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(items).toHaveCount(0);
    await read.click();
    await expect(panel.getByRole("status")).toContainText("खाते की अनुमति फिर जाँचें");
    console.log("PASS: assigned centre operator confirms a walk-in visit, shared capacity survives reload and buyer access is denied");
    return;
  }
  if (fixture.phase === "campaign-outcomes") {
    let token = fixture.opsToken;
    let actor = fixture.opsId;
    assert.ok(actor && fixture.buyerId && actor !== fixture.buyerId);
    const method = "list_ops_test_campaign_outcomes";
    const page = await open(context,"ops/orders",()=>token,[method],()=>actor);
    const panel = page.getByRole("region",{name:"परीक्षण अभियानों के नतीजे"});
    const refresh = panel.getByRole("button",{name:"लक्ष्य और नतीजे देखें"});
    const items = panel.getByRole("listitem");
    const expected = [
      ["नई खरीद का लक्ष्य","TARGET_MET","लक्ष्य और सुरक्षा जाँच पूरी"],
      ["दोबारा खरीद का लक्ष्य","TARGET_BELOW","लक्ष्य से कम"],
      ["सुरक्षित निकासी का लक्ष्य","SAFETY_BLOCKED","खाद्य सुरक्षा, विक्रेता का हिसाब"],
      ["कोटेशन का लक्ष्य","EVIDENCE_MISSING","साक्ष्य अधूरे"]
    ];
    async function read() {
      const [response] = await Promise.all([
        page.waitForResponse(r => r.url().endsWith("/"+method) && r.request().method()==="POST"),
        refresh.press("Enter")
      ]);
      assert.deepEqual(response.request().postDataJSON(),{});
      return response;
    }
    for (const width of [390,1440]) {
      await page.setViewportSize({width,height:900});
      for (let pass=0; pass<2; pass++) {
        await page.reload();
        assert.equal(new URL(page.url()).hash,"#/workspace/ops/orders");
        assert.equal(await page.evaluate(()=>innerWidth),width);
        const response = await read();
        assert.equal(response.status(),200);
        const rows = await response.json();
        assert.equal(rows.length,expected.length);
        await expect(items).toHaveCount(expected.length);
        for (const [title,state,label] of expected) {
          assert.equal(rows.find(row=>row.title===title)?.status,state);
          await expect(items.filter({hasText:title})).toContainText(label);
        }
      }
      token=fixture.buyerToken;
      actor=fixture.buyerId;
      await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
      await expect(items).toHaveCount(0);
      assert.equal((await read()).status(),403);
      await expect(panel.getByRole("status")).toContainText("संचालन की अनुमति चाहिए");
      await expect(items).toHaveCount(0);
      console.log("OPS_ORDERS_READBACK "+width);
      token=fixture.opsToken;
      actor=fixture.opsId;
    }
    console.log("PASS: campaign outcomes separate categories, show failed safety checks and clear on account change");
    return;
  }
  if (fixture.phase === "workspace-suggestions") {
    assert.ok([fixture.sellerId,fixture.otherId,fixture.opsId].every(Boolean));
    assert.equal(new Set([fixture.sellerId,fixture.otherId,fixture.opsId]).size,3);
    let actor = fixture.sellerId;
    let token = fixture.sellerToken;
    const page = await open(context,"seller/overview",()=>token,
      ["list_my_seller_test_suggestions","list_ops_test_workspace_suggestions"],()=>actor);
    await page.waitForLoadState("networkidle");
    const seller = page.getByRole("region",{name:"विक्रेता के परीक्षण सुझाव"});
    const ops = page.getByRole("region",{name:"संचालन के परीक्षण सुझाव"});
    const button = panel => panel.getByRole("button",{name:"रिकॉर्ड से सुझाव देखें"});
    const switchSession = () => page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await button(seller).press("Enter");
    await expect(seller.getByRole("heading",{name:"पहला परीक्षण विक्रेता"})).toBeVisible();
    await expect(seller).toContainText("तीन से कम इकाई वाला स्टॉक: 1 उत्पाद");
    await expect(seller).not.toContainText("दूसरा परीक्षण विक्रेता");
    await expect(seller).not.toContainText("अधूरी माँग");
    actor = fixture.otherId;
    token = fixture.otherToken;
    await switchSession();
    await expect(seller.getByRole("heading",{name:"पहला परीक्षण विक्रेता"})).toHaveCount(0);
    await button(seller).click();
    await expect(seller.getByRole("heading",{name:"दूसरा परीक्षण विक्रेता"})).toBeVisible();
    await expect(seller).toContainText("कार्रवाई के लिए देखें: 2 ऑर्डर");
    await page.evaluate(()=>{ location.hash = "#/workspace/ops/ai"; });
    await button(ops).click();
    await expect(ops.getByRole("status")).toContainText("इस खाते को अनुमति नहीं है");
    actor = fixture.opsId;
    token = fixture.opsToken;
    await switchSession();
    await button(ops).click();
    await expect(ops).toContainText("उज्जैन · 1 खुले पिकअप स्लॉट · 0 जगह बाकी");
    await expect(ops).toContainText("भोपाल · अगले 24 घंटों के स्लॉट दर्ज नहीं हैं");
    await expect(ops).toContainText("परिवारों के संकेत");
    await expect(ops).not.toContainText("इंदौर");
    await expect(ops).not.toContainText("परीक्षण विक्रेता");
    await page.reload();
    await page.waitForLoadState("networkidle");
    await button(ops).press("Enter");
    await expect(ops).toContainText("उज्जैन");
    async function readAt(width,path,record,method) {
      await page.setViewportSize({width,height:900});
      await page.evaluate(hash=>{location.hash=hash;},path);
      await page.reload();
      assert.equal(new URL(page.url()).hash,"#"+path);
      assert.equal(await page.evaluate(()=>innerWidth),width);
      const [response]=await Promise.all([
        page.waitForResponse(r=>r.url().endsWith("/"+method) && r.request().method()==="POST"),
        button(record).press("Enter")
      ]);
      assert.deepEqual(response.request().postDataJSON(),{});
      return response;
    }
    for (const width of [390,1440]) {
      for (const [id,session,title,stock,awaiting] of [
        [fixture.sellerId,fixture.sellerToken,"पहला परीक्षण विक्रेता",1,1],
        [fixture.otherId,fixture.otherToken,"दूसरा परीक्षण विक्रेता",0,2]
      ]) {
        actor=id; token=session;
        const response=await readAt(width,"/workspace/seller/overview",seller,"list_my_seller_test_suggestions");
        assert.equal(response.status(),200);
        const {sellers}=await response.json();
        assert.equal(sellers.length,1);
        assert.deepEqual([sellers[0].seller,sellers[0].low_stock,sellers[0].awaiting],[title,stock,awaiting]);
        await expect(seller.getByRole("heading",{name:title})).toBeVisible();
        await expect(seller.getByRole("heading",{name:id===fixture.sellerId?"दूसरा परीक्षण विक्रेता":"पहला परीक्षण विक्रेता"})).toHaveCount(0);
        await expect(seller).toContainText(stock?"तीन से कम इकाई वाला स्टॉक: 1 उत्पाद":"कार्रवाई के लिए देखें: 2 ऑर्डर");
      }
      console.log("SELLER_OVERVIEW_READBACK "+width);
      const denied=await readAt(width,"/workspace/ops/ai",ops,"list_ops_test_workspace_suggestions");
      assert.equal(denied.status(),403);
      await expect(ops.getByRole("status")).toContainText("इस खाते को अनुमति नहीं है");
      actor=fixture.opsId; token=fixture.opsToken;
      const response=await readAt(width,"/workspace/ops/ai",ops,"list_ops_test_workspace_suggestions");
      assert.equal(response.status(),200);
      const {districts}=await response.json();
      assert.deepEqual(districts.map(d=>[d.district,d.open_slots,d.remaining]),[["भोपाल",0,null],["उज्जैन",1,0]]);
      await expect(ops).toContainText("उज्जैन · 1 खुले पिकअप स्लॉट · 0 जगह बाकी");
      await expect(ops).toContainText("भोपाल · अगले 24 घंटों के स्लॉट दर्ज नहीं हैं");
      await expect(ops).not.toContainText("इंदौर");
      await expect(ops).not.toContainText("परीक्षण विक्रेता");
      console.log("OPS_AI_READBACK "+width);
    }
    console.log("PASS: seller account switch clears old suggestions; Operations sees assigned capacity and aggregate demand only");
    return;
  }
  if (fixture.phase === "campaign-calendar") {
    let token = fixture.opsToken;
    const page = await open(context,"ops/orders",()=>token,["list_franchise_p0_test_campaigns"],fixture.opsId);
    await page.waitForLoadState("networkidle");
    const panel = page.getByRole("region",{name:"परीक्षण अभियान कैलेंडर"});
    const refresh = panel.getByRole("button",{name:"अभियान की स्थिति देखें"});
    const status = panel.getByRole("status");
    await refresh.press("Enter");
    await expect(panel.getByRole("listitem")).toHaveCount(4);
    await expect(panel.getByRole("listitem").filter({hasText:"परीक्षण त्योहार अभियान"})).toContainText("परीक्षण में पात्र");
    await expect(panel.getByRole("listitem").filter({hasText:"परीक्षण वीकेंड अभियान"})).toContainText("शुरू होने का समय बाकी");
    await expect(panel.getByRole("listitem").filter({hasText:"परीक्षण मासिक अभियान"})).toContainText("मंज़ूरी बाकी");
    await expect(panel.getByRole("listitem").filter({hasText:"परीक्षण सालाना अभियान"})).toContainText("समाप्त");
    await page.reload();
    await page.waitForLoadState("networkidle");
    await refresh.click();
    await expect(panel.getByRole("listitem")).toHaveCount(4);
    token = fixture.buyerToken;
    await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(panel.getByRole("listitem")).toHaveCount(0);
    await refresh.click();
    await expect(status).toContainText("संचालन की अनुमति चाहिए");
    await expect(panel.getByRole("listitem")).toHaveCount(0);
    console.log("PASS: Operations reads four campaign calendars; reload is read-only and the buyer session clears protected entries");
    return;
  }
  if (fixture.phase === "offer-funding") {
    const read = "read_franchise_p0_offer_funding";
    const set = "set_my_franchise_p0_seller_funding";
    assert.ok(fixture.sellerUserId && fixture.sellerUserId !== fixture.buyerId);
    const seller = await open(context,"seller/billing",fixture.sellerToken,[read,set],fixture.sellerUserId);
    const decisions=[];
    seller.on("request", req => {
      if (new URL(req.url()).pathname.endsWith("/"+set)) decisions.push(req.postDataJSON());
    });
    async function observeSeller(state, message) {
      for (const width of [390,1440]) {
        await seller.setViewportSize({width,height:900});
        await seller.reload();
        assert.equal(new URL(seller.url()).hash,"#/workspace/seller/billing");
        assert.equal(await seller.evaluate(()=>innerWidth),width);
        const [response,panel]=await Promise.all([
          seller.waitForResponse(r=>r.url().endsWith("/"+read) && r.request().method()==="POST"),
          funding(seller)
        ]);
        assert.deepEqual(response.request().postDataJSON(),{p_offer_id:fixture.fundingOffer});
        assert.equal(response.status(),200);
        const row=await response.json();
        assert.equal(row.terms.id,fixture.fundingOffer);
        assert.equal(row.funding_status,state);
        assert.deepEqual([row.terms.currency,row.terms.seller_contribution_minor],["INR",200]);
        await expect(panel.getByRole("status")).toHaveText(message);
        console.log("SELLER_BILLING "+state+" "+width);
      }
    }
    assert.ok(fixture.financeId && fixture.financeId !== fixture.buyerId);
    let financeToken = fixture.financeToken;
    let financeActor = fixture.financeId;
    const finance = await open(context,"ops/finance",()=>financeToken,[read],()=>financeActor);
    async function funding(page) {
      await page.waitForLoadState("networkidle");
      const panel = page.getByRole("region",{name:"परीक्षण ऑफ़र की छूट का हिसाब"});
      await panel.getByLabel("ऑफ़र का परीक्षण कोड").fill(fixture.fundingOffer);
      await panel.getByRole("button",{name:"छूट का हिसाब देखें"}).press("Enter");
      await expect(panel).toContainText("GramSetu का हिस्सा ₹3.00");
      await expect(panel).toContainText("विक्रेता का हिस्सा ₹2.00");
      return panel;
    }
    const review = await funding(seller);
    await expect(review.getByRole("status")).toHaveText("विक्रेता की मंज़ूरी चाहिए");
    await review.getByRole("button",{name:"इस ऑफ़र में अपना हिस्सा मंज़ूर करें"}).press("Enter");
    await expect(review.getByRole("status")).toHaveText("विक्रेता की मंज़ूरी दर्ज है");
    await observeSeller("SELLER_APPROVED","विक्रेता की मंज़ूरी दर्ज है");
    await finance.reload();
    const audit = await funding(finance);
    await expect(audit.getByRole("status")).toHaveText("विक्रेता की मंज़ूरी दर्ज है");
    await expect(audit.getByRole("button",{name:/अपना हिस्सा मंज़ूर/})).toHaveCount(0);
    await review.getByRole("button",{name:"इस ऑफ़र की मंज़ूरी वापस लें"}).click();
    await expect(review.getByRole("status")).toHaveText("विक्रेता की मंज़ूरी वापस ली गई है");
    await finance.reload();
    await expect((await funding(finance)).getByRole("status")).toHaveText("विक्रेता की मंज़ूरी वापस ली गई है");
    await observeSeller("SELLER_REVOKED","विक्रेता की मंज़ूरी वापस ली गई है");
    assert.deepEqual(decisions.map(d=>[d.p_offer_id,d.p_approved]),[
      [fixture.fundingOffer,true],[fixture.fundingOffer,false]
    ]);
    assert.deepEqual(decisions[0].p_reviewed_terms,decisions[1].p_reviewed_terms);
    const panel = finance.getByRole("region",{name:"परीक्षण ऑफ़र की छूट का हिसाब"});
    async function readFunding() {
      await panel.getByLabel("ऑफ़र का परीक्षण कोड").fill(fixture.fundingOffer);
      const [response] = await Promise.all([
        finance.waitForResponse(r => r.url().endsWith("/"+read) && r.request().method()==="POST"),
        panel.getByRole("button",{name:"छूट का हिसाब देखें"}).click()
      ]);
      assert.deepEqual(response.request().postDataJSON(),{p_offer_id:fixture.fundingOffer});
      return response;
    }
    for (const width of [390,1440]) {
      await finance.setViewportSize({width,height:900});
      for (let pass=0; pass<2; pass++) {
        await finance.reload();
        assert.equal(new URL(finance.url()).hash,"#/workspace/ops/finance");
        assert.equal(await finance.evaluate(()=>innerWidth),width);
        const response=await readFunding();
        assert.equal(response.status(),200);
        const record=await response.json();
        assert.equal(record.terms.id,fixture.fundingOffer);
        assert.equal(record.funding_status,"SELLER_REVOKED");
        assert.deepEqual([record.terms.currency,record.terms.discount_minor,
          record.terms.gramsetu_contribution_minor,record.terms.seller_contribution_minor],["INR",500,300,200]);
        await expect(panel).toContainText(record.terms.title);
        await expect(panel).toContainText("GramSetu का हिस्सा ₹3.00");
        await expect(panel).toContainText("विक्रेता का हिस्सा ₹2.00");
        await expect(panel.getByRole("status")).toHaveText("विक्रेता की मंज़ूरी वापस ली गई है");
        await expect(panel.locator("[data-approve], [data-revoke]")).toHaveCount(0);
      }
      financeToken=fixture.buyerToken;
      financeActor=fixture.buyerId;
      await finance.reload();
      assert.equal((await readFunding()).status(),403);
      await expect(panel.getByRole("status")).toContainText("अनुमति जाँचें");
      await expect(panel).not.toContainText("₹3.00");
      console.log("OPS_FINANCE_READBACK "+width);
      financeToken=fixture.financeToken;
      financeActor=fixture.financeId;
    }
    console.log("PASS: seller approves exact offer funding and Finance sees the split and revocation after reload");
    return;
  }
  if (fixture.phase === "suggested-boxes") {
    const rpcName = "list_my_franchise_p0_boxes";
    const page = await open(context,"/box-suggestions",fixture.offerToken,[rpcName,"read_my_franchise_p0_buyer"],fixture.boxBuyerId);
    await page.waitForLoadState("networkidle");
    const panel = page.getByRole("region",{name:"शहर पिकअप के सुझाए गए परीक्षण बॉक्स"});
    const status = panel.getByRole("status");
    const cards = panel.getByRole("article");
    const quantity = panel.getByLabel("पैकों की संख्या");
    const check = panel.getByRole("button",{name:"पात्र बॉक्स देखें"});
    const bag = () => page.evaluate(() => JSON.parse(sessionStorage.getItem("gramsetu.p0.test-bag")));
    await panel.getByLabel("पिन कोड").fill("456001");
    await check.press("Enter");
    await expect(cards).toHaveCount(3);
    await expect(cards.first()).toContainText("परीक्षण चेतावनी");
    await expect(cards.first()).toContainText("कुल ₹40.00");
    await expect(cards.nth(1)).toContainText("स्थानीय खासियत");
    await page.evaluate(() => {
      Object.defineProperty(window,"speechSynthesis",{configurable:true,value:{
        getVoices:()=>[{lang:"hi-IN",localService:true}],cancel:()=>{},
        speak:utterance=>{ window.boxSpoken = utterance.text; }
      }});
      window.SpeechSynthesisUtterance = function (text) { this.text = text; };
    });
    await cards.first().getByRole("button",{name:"पैक की जानकारी सुनें"}).click();
    assert.match(await page.evaluate(() => window.boxSpoken), /परीक्षण चेतावनी.*₹40\.00/);
    assert.equal(await bag(),null);
    await quantity.fill("99");
    await expect(cards).toHaveCount(0);
    await check.click();
    await expect(status).toContainText("पात्र परीक्षण बॉक्स नहीं हैं");
    await quantity.fill("2");
    const response = page.waitForResponse(url=>url.url().endsWith(rpcName));
    await check.click();
    const current = await (await response).json();
    await expect(cards).toHaveCount(3);
    await expect(cards.first()).toContainText("कुल ₹75.00");
    const choose = cards.first().getByRole("button",{name:"इस पैक से परीक्षण थैला बदलें"});
    const rpcPath = `**/${rpcName}`;
    const changed = route => route.fulfill({json:{...current,boxes:current.boxes.map((box,index)=>
      index===0 ? {...box,total:box.total+1} : box)}});
    await page.route(rpcPath,changed,{times:1});
    await choose.press("Enter");
    await expect(status).toContainText("बॉक्स की शर्तें बदल गई हैं");
    await expect(cards).toHaveCount(0);
    assert.equal(await bag(),null);
    await check.click();
    await choose.click();
    await expect(status).toHaveText("चुना हुआ पैक परीक्षण थैले में रखा गया।");
    assert.deepEqual(await bag(),{handoff:fixture.box,quantity:2});
    await page.reload();
    await expect(page.locator("#gs-cart-count")).toHaveText("2");
    await expect(cards).toHaveCount(0);
    await panel.getByRole("link",{name:"परीक्षण थैला खोलें"}).click();
    const checkout = page.locator("[data-gs-franchise-pickup-fixture]");
    await expect(checkout.getByLabel("स्वीकृत परीक्षण लिस्टिंग का कोड")).toHaveValue(fixture.box);
    await expect(checkout.getByLabel("कितने चाहिए")).toHaveValue("2");
    await expect(checkout.getByRole("button",{name:"परीक्षण ऑर्डर दर्ज करें"})).toBeHidden();
    console.log("PASS: editable pickup boxes show reviewed warnings and totals, reject changed terms and update only the explicitly chosen test bag");
    return;
  }
  if (fixture.phase === "demand-signals") {
    let actor = fixture.operatorId;
    assert.ok(actor && actor !== fixture.deniedId && fixture.deniedId);
    let token = fixture.operatorToken;
    const page = await open(context,"ops/overview",()=>token,["list_ops_test_demand_signals"],()=>actor);
    await page.waitForLoadState("networkidle");
    const panel = page.getByRole("region",{name:"अधूरी माँग के परीक्षण संकेत"});
    const read = panel.getByRole("button",{name:"मेरे संचालन क्षेत्र के संकेत देखें"});
    const rows = panel.getByRole("listitem");
    const status = panel.getByRole("status");
    for (const width of [390,1440]) {
      await page.setViewportSize({width,height:900});
      await page.reload();
      assert.equal(new URL(page.url()).hash,"#/workspace/ops/overview");
      assert.equal(await page.evaluate(()=>innerWidth),width);
      const [response]=await Promise.all([
        page.waitForResponse(r=>r.url().endsWith("/list_ops_test_demand_signals") && r.request().method()==="POST"),
        read.press("Enter")
      ]);
      assert.equal(response.status(),200);
      assert.deepEqual(response.request().postDataJSON(),{});
      const data=await response.json();
      assert.deepEqual(data.signals,[
        {district:"उज्जैन",reason:"SERVICE",band:"10–19"},
        {district:"उज्जैन",reason:"STOCK",band:"5–9"}
      ]);
      await expect(rows).toHaveText(["उज्जैन · सेवा उपलब्ध नहीं थी · 10–19 परिवारों के संकेत",
        "उज्जैन · सामान उपलब्ध नहीं था · 5–9 परिवारों के संकेत"]);
      console.log("OPS_OVERVIEW_READBACK "+width);
    }
    await read.click();
    await expect(rows).toHaveText([
      "उज्जैन · सेवा उपलब्ध नहीं थी · 10–19 परिवारों के संकेत",
      "उज्जैन · सामान उपलब्ध नहीं था · 5–9 परिवारों के संकेत"
    ]);
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(rows).toHaveCount(0);
    await read.press("Enter");
    await expect(rows).toHaveCount(2);
    actor = fixture.deniedId;
    token = fixture.sellerToken;
    await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(rows).toHaveCount(0);
    await read.click();
    await expect(status).toHaveText("इन संकेतों के लिए संचालन की अनुमति चाहिए।");
    await expect(rows).toHaveCount(0);
    await page.evaluate(() => { location.hash = "#/workspace/seller/overview"; });
    await expect(panel).toHaveCount(0);
    actor = null;
    token = null;
    await page.evaluate(() => { location.hash = "#/workspace/ops/overview"; });
    await read.click();
    await expect(status).toHaveText("इन संकेतों के लिए संचालन की अनुमति चाहिए।");
    await expect(rows).toHaveCount(0);
    console.log("PASS: operations demand panel reloads scoped bands and clears them on account change; seller and guest are denied");
    return;
  }
  if (fixture.phase === "offer-hub") {
    assert.ok(fixture.offerBuyerId && fixture.offerBuyerId !== fixture.buyerId);
    let token = fixture.offerToken;
    const page = await open(context,"/browse/arts-crafts",()=>token,["list_my_franchise_p0_offer_hub"],()=>token ? fixture.offerBuyerId : null);
    await page.locator(".product-card").first().waitFor();
    await page.getByRole("link",{name:"परीक्षण ऑफ़र",exact:true}).click();
    await expect(page).toHaveURL(/#\/offers$/);
    const panel = page.getByRole("region",{name:"आपके पिकअप के परीक्षण ऑफ़र"});
    const pin = panel.getByLabel("पिन कोड");
    const quantity = panel.getByLabel("पैक की संख्या");
    const search = panel.getByRole("button",{name:"पात्र ऑफ़र देखें"});
    await pin.fill("456001");
    await search.press("Enter");
    await expect(panel.getByRole("listitem")).toHaveCount(2);
    await expect(panel.getByRole("heading",{name:"एक पैक से लागू",exact:true})).toBeVisible();
    await expect(panel.getByText("दो पैक का परीक्षण ऑफ़र",{exact:true})).toHaveCount(0);
    await quantity.fill("2");
    await expect(panel.getByRole("listitem")).toHaveCount(0);
    await search.press("Enter");
    await expect(panel.getByRole("heading",{name:"एक से ज़्यादा पैक पर लागू",exact:true})).toBeVisible();
    await expect(panel.getByText("दो पैक का परीक्षण ऑफ़र",{exact:true})).toBeVisible();
    await expect(panel.getByText("समाप्त ऑफ़र",{exact:true})).toHaveCount(0);

    await page.evaluate(() => { location.hash = "#/workspace/customer/overview"; });
    await panel.getByLabel("पिन कोड").fill("462001");
    await search.press("Enter");
    await expect(panel.getByRole("status")).toHaveText("अभी कोई पात्र परीक्षण ऑफ़र नहीं है।");
    await expect(panel.getByRole("listitem")).toHaveCount(0);
    await pin.fill("456001");
    await search.press("Enter");
    await expect(panel.getByText("परीक्षण ऑफ़र A",{exact:true})).toBeVisible();
    await expect(panel.getByRole("link",{name:"अलग ऑफ़र पेज खोलें"})).toBeVisible();

    for (const width of [390,1440]) {
      await page.setViewportSize({width,height:900});
      await page.reload();
      assert.equal(new URL(page.url()).hash,"#/workspace/customer/overview");
      assert.equal(await page.evaluate(()=>innerWidth),width);
      for (const code of ["462001","456001"]) {
        await pin.fill(code);
        await quantity.fill("1");
        const [response]=await Promise.all([
          page.waitForResponse(r=>r.url().endsWith("/list_my_franchise_p0_offer_hub") && r.request().method()==="POST"),
          search.press("Enter")
        ]);
        assert.equal(response.status(),200);
        assert.deepEqual(response.request().postDataJSON(),{p_pincode:code,p_quantity:1});
        const data=await response.json();
        const titles=code==="456001"?["परीक्षण ऑफ़र A","परीक्षण ऑफ़र B"]:[];
        assert.equal(data.pincode,code);
        assert.equal(data.quantity,1);
        assert.deepEqual(data.offers.map(row=>row.title).sort(),titles);
        await expect(panel.getByRole("listitem")).toHaveCount(titles.length);
        for (const title of titles) await expect(panel.getByText(title,{exact:true})).toBeVisible();
      }
      console.log("CUSTOMER_OVERVIEW_OFFERS "+width);
    }
    token = null;
    await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(panel.getByRole("listitem")).toHaveCount(0);
    await pin.fill("456001");
    await search.press("Enter");
    await expect(panel.getByRole("status")).toContainText("अपना परीक्षण खरीदार खाता जाँचें");
    await expect(panel.getByRole("listitem")).toHaveCount(0);
    console.log("PASS: offer hub and buyer dashboard show current eligible offers by category and clear them on scope or session change");
    return;
  }
  if (fixture.phase === "pilot-availability") {
    const guest = await open(context,"/browse/village-origin",null,["check_pilot_pickup_availability"]);
    await expect(guest.locator(".product-card").first()).toBeVisible();
    await guest.getByRole("link",{name:"पिकअप क्षेत्र की जाँच"}).click();
    const panel = guest.getByRole("region",{name:"पिकअप क्षेत्र की जाँच"});
    const pin = panel.getByLabel("पिन कोड");
    const checks = panel.getByRole("listitem");
    const outside = "इस पिन कोड में अभी ऑर्डर नहीं ले रहे";
    const ready = "परीक्षण में पात्र";
    for (const [code,city,village] of [["456001",ready,outside],["456550",outside,ready],["462001",outside,outside]]) {
      await pin.fill(code);
      await panel.getByRole("button",{name:"क्षेत्र की जाँच करें"}).press("Enter");
      await expect(checks.nth(0)).toHaveText(`शहर फ़्रेंचाइज़ पिकअप · ${city}`);
      await expect(checks.nth(1)).toHaveText(`गाँव साथी सामान पिकअप · ${village}`);
    }
    await panel.getByRole("link",{name:"कैटलॉग देखें"}).click();
    await expect(guest.locator(".product-card").first()).toBeVisible();
    await guest.reload();
    await expect(guest.locator(".product-card").first()).toBeVisible();
    console.log("PASS: anonymous Chromium compares city and village test eligibility and returns to the open catalogue outside both PINs");
    return;
  }
  if (fixture.phase === "stock-interest") {
    let token = fixture.buyerToken;
    const page = await open(context,"/browse/village-origin",()=>token,[
      "check_pilot_pickup_availability","read_my_city_stock_interest_for_pin","review_my_city_stock_interest"
    ]);
    await page.getByRole("link",{name:"पिकअप क्षेत्र की जाँच"}).press("Enter");
    const panel = page.getByRole("region",{name:"पिकअप क्षेत्र की जाँच"});
    const interest = panel.getByRole("region",{name:"स्टॉक आने की परीक्षण सूचना"});
    const status = interest.getByRole("status");
    const consent = interest.getByRole("checkbox");
    const save = interest.getByRole("button",{name:"चुनाव सहेजें"});
    const withdraw = interest.getByRole("button",{name:"चुनाव वापस लें"});
    async function lookup() {
      await panel.getByLabel("पिन कोड").fill(fixture.pin);
      await panel.getByRole("button",{name:"क्षेत्र की जाँच करें"}).press("Enter");
    }
    async function changeSession(next) {
      token = next;
      await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
      await expect(interest).toHaveCount(0);
      await lookup();
    }
    await lookup();
    await expect(interest.getByRole("heading",{name:fixture.productName})).toBeVisible();
    await consent.check();
    await save.press("Enter");
    await expect(status).toContainText("इस उत्पाद का चुनाव सहेजा गया");
    await page.reload();
    await lookup();
    await expect(withdraw).toBeVisible();
    await changeSession(fixture.otherToken);
    await expect(save).toBeVisible();
    await expect(withdraw).toHaveCount(0);
    await changeSession(null);
    await expect(status).toContainText("अपने खरीदार खाते से साइन इन करें");
    await expect(consent).toHaveCount(0);
    await changeSession(fixture.buyerToken);
    await consent.check();
    await withdraw.press("Enter");
    await expect(status).toContainText("इस उत्पाद का चुनाव वापस लिया गया");
    await page.reload();
    await lookup();
    await expect(save).toBeVisible();
    console.log("PASS: restored Chromium follows and withdraws the exact City PIN/product, reloads state, and clears it for another buyer or sign-out");
    return;
  }
  if (fixture.phase === "data-requests") {
    let token = fixture.buyerToken;
    const page = await open(context,"/help",() => token,["list_my_customer_data_requests","submit_my_customer_data_request"]);
    await page.getByRole("link",{name:"मेरे डेटा के अनुरोध"}).click();
    const panel = page.getByRole("region",{name:"मेरे परीक्षण डेटा अनुरोध"});
    const kind = panel.getByLabel("अनुरोध का प्रकार");
    const confirmation = panel.getByRole("checkbox");
    const submit = panel.getByRole("button",{name:"परीक्षण अनुरोध भेजें"});
    const receipts = panel.getByRole("listitem");
    await expect(panel.getByRole("status")).toHaveText("आपका कोई अनुरोध दर्ज नहीं है।");
    for (const [index,[value,label]] of [
      ["COPY","डेटा की कॉपी"],["CORRECTION","डेटा में सुधार"],["DELETION","डेटा हटाने का अनुरोध"]
    ].entries()) {
      await kind.selectOption(value);
      await confirmation.check();
      await submit.press("Enter");
      await expect(receipts).toHaveCount(index+1);
      await expect(receipts.filter({hasText:label})).toContainText("अनुरोध मिला");
    }
    const saved = await receipts.allTextContents();
    await page.reload();
    await expect(receipts).toHaveText(saved);

    token = fixture.nextCustomerToken;
    await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(panel.getByRole("status")).toHaveText("आपका कोई अनुरोध दर्ज नहीं है।");
    await expect(receipts).toHaveCount(0);
    token = null;
    await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(panel.getByRole("status")).toContainText("अपना ग्राहक खाता जाँचें");
    await expect(submit).toBeDisabled();

    const centre = await open(context,"/help",fixture.privacyOperatorToken,["list_my_customer_data_requests"]);
    await centre.getByRole("link",{name:"केंद्र पर डेटा अनुरोध की मदद"}).click();
    await expect(centre.getByRole("heading",{name:"साझा केंद्र पर सुरक्षित मदद"})).toBeVisible();
    await expect(centre.getByText(/अपना फ़ोन उपलब्ध नहीं है/)).toBeVisible();
    await expect(centre.getByRole("button",{name:"परीक्षण अनुरोध भेजें"})).toHaveCount(0);
    await centre.getByRole("link",{name:"सहायता केंद्र खोलें"}).click();
    await centre.getByRole("link",{name:"मेरे डेटा के अनुरोध"}).click();
    await expect(centre.getByRole("status").filter({hasText:"अपना ग्राहक खाता जाँचें"})).toBeVisible();
    await expect(centre.getByRole("button",{name:"परीक्षण अनुरोध भेजें"})).toBeDisabled();
    await expect(centre.locator("[data-request-receipts] li")).toHaveCount(0);
    console.log("PASS: restored Chromium files and reloads all three owner-only privacy receipts, with shared browser and centre guidance isolation");
    return;
  }
  if (fixture.phase === "notice-privacy") {
    let activeToken = fixture.noticeToken;
    const page = await open(context,"/help",() => activeToken,["preview_my_pickup_notice"]);
    await page.getByRole("link",{name:"पिकअप सूचना की निजता"}).click();
    const channel = page.getByLabel("सूचना कहाँ दिखेगी");
    const detail = page.getByLabel("इस जगह पिकअप तैयार होने की स्थिति दिखाएँ");
    const save = page.getByRole("button",{name:"इस जगह का चुनाव सहेजें"});
    const sample = page.locator("[data-notice-sample]");
    const status = page.locator("[data-pickup-notice]").getByRole("status");
    const generic = "GramSetu: नया अपडेट है। विवरण ऐप में देखें।";
    const pickupReady = "GramSetu: पिकअप तैयार है। विवरण ऐप में देखें।";

    await expect(sample).toHaveText(generic);
    await detail.check();
    await save.press("Enter");
    await expect(status).toContainText("इस जगह का चुनाव सहेजा गया");
    await expect(sample).toHaveText(pickupReady);
    await channel.selectOption("WHATSAPP");
    await expect(sample).toHaveText(generic);
    await expect(detail).not.toBeChecked();
    await channel.selectOption("LOCK_SCREEN");
    await expect(sample).toHaveText(generic);
    await page.reload();
    await expect(sample).toHaveText(pickupReady);

    activeToken = null;
    await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(sample).toBeEmpty();
    await expect(page.locator("[data-pickup-notice]").getByRole("status")).toContainText("परीक्षण सूचना उपलब्ध नहीं है");
    await expect(save).toBeDisabled();

    activeToken = fixture.nextNoticeToken;
    await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(sample).toHaveText(generic);
    await expect(detail).not.toBeChecked();

    activeToken = fixture.noticeToken;
    await page.evaluate(() => window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(sample).toHaveText(pickupReady);
    await detail.uncheck();
    await save.press("Enter");
    await expect(status).toContainText("इस जगह का चुनाव सहेजा गया");
    await expect(sample).toHaveText(generic);
    await page.reload();
    await expect(sample).toHaveText(generic);
    console.log("PASS: restored Chromium keeps pickup notice detail to one selected channel and clears it when a shared browser changes customer");
    return;
  }
  if (fixture.phase === "applications") {
    const documents = {SELLER:"विक्रेता ग्रामसेतु कार्ड",FRANCHISE:"शहर फ़्रेंचाइज़ आवेदन की पावती",DISTRIBUTOR:"वितरक आवेदन की पावती"};
    for (const [role,actor] of Object.entries(fixture.applicants)) {
      const applicant = await open(context,"/apply/"+role.toLowerCase(),actor.token,
        ["read_my_franchise_p0_intake","submit_my_franchise_p0_intake","accept_my_franchise_p0_seller_agreement",
          "list_franchise_sandbox_return_work","list_franchise_p0_seller_queue"],actor.id);
      const panel = applicant.locator("[data-p0-role-intake]");
      await panel.getByLabel("मैं काल्पनिक आवेदन जमा करने की पुष्टि करता/करती हूँ।").check();
      await panel.getByRole("button",{name:"परीक्षण आवेदन जमा करें"}).press("Enter");
      await expect(panel.getByRole("heading",{name:documents[role]})).toBeVisible();
      await expect(panel.getByText("परीक्षण / वैध प्राधिकरण नहीं",{exact:true}).first()).toBeVisible();
      if (role === "SELLER") {
        await panel.getByLabel("मैं परीक्षण समझौते की शर्तें स्वीकार करता/करती हूँ।").check();
        await panel.getByRole("button",{name:"परीक्षण समझौता स्वीकार करें"}).press("Enter");
        await expect(panel.getByText("परीक्षण शर्तें स्वीकार की गईं",{exact:true})).toBeVisible();
      }
      await applicant.reload();
      await expect(panel.getByRole("heading",{name:documents[role]})).toBeVisible();
      await panel.getByRole("link",{name:"अपना कार्यक्षेत्र देखें"}).click();
      await expect(applicant).toHaveURL(/workspace\/(seller\/orders|franchise\/operations|distributor\/overview)$/);
      await expect(panel.getByRole("heading",{name:documents[role]})).toBeVisible();
      await applicant.reload();
      await expect(panel.getByRole("heading",{name:documents[role]})).toBeVisible();
      if (role === "DISTRIBUTOR") await expect(panel.getByText("वितरक का काम · अभी कोई काम नहीं।")).toBeVisible();
      await applicant.close();
    }
    console.log("PASS: P0 Chromium submits the separate role applications and reloads the owner-scoped test documents");
    return;
  }
  if (fixture.phase === "admin") {
    const reviewer = await open(context,"ops/verification",fixture.reviewerToken,
      ["list_franchise_p0_intake_queue","start_franchise_p0_intake_review"]);
    const panel = reviewer.locator("[data-p0-intake-queue]");
    const record = panel.locator("li").filter({hasText:fixture.intake});
    await expect(panel.locator("li")).toHaveCount(3);
    await record.getByRole("button",{name:"परीक्षण समीक्षा शुरू करें"}).click();
    await expect(record).toContainText("समीक्षा जारी");
    await reviewer.reload();
    await expect(record).toContainText("समीक्षा जारी");
    console.log("PASS: P0 Chromium opens the synthetic reviewer queue and restores the review after reload");
    return;
  }
  if (fixture.phase === "seller-admission") {
    const reviewerAllowed = ["list_franchise_p0_intake_queue","start_franchise_p0_intake_review","review_city_p0_test_seller"];
    const opsAllowed = ["list_franchise_p0_intake_queue","admit_city_p0_test_seller"];
    const sellerAllowed = ["read_my_franchise_p0_intake","read_my_city_p0_seller_admission",
      "list_franchise_sandbox_return_work","list_franchise_p0_seller_queue"];
    const reviewer = await open(context,"ops/verification",fixture.reviewerToken,reviewerAllowed,fixture.reviewerId);
    const record = page => page.locator("[data-p0-intake-queue] li").filter({hasText:fixture.intake});
    await expect(record(reviewer)).toContainText("समीक्षा जारी");
    await expect(record(reviewer).getByRole("button",{name:"परीक्षण विक्रेता भूमिका मंज़ूर करें"})).toHaveCount(0);
    const approve = record(reviewer).getByRole("button",{name:"प्रारंभिक परीक्षण समीक्षा मंज़ूर करें"});
    await expect(approve).toBeVisible();
    await approve.click();
    await expect(approve).toBeVisible();
    await record(reviewer).getByLabel("मैंने इस काल्पनिक आवेदन की प्रारंभिक समीक्षा पूरी की है।").check();
    await approve.press("Enter");
    await expect(record(reviewer)).toContainText("अलग संचालन अधिकारी की मंज़ूरी बाकी");
    await expect(record(reviewer).getByRole("button",{name:"परीक्षण विक्रेता भूमिका मंज़ूर करें"})).toHaveCount(0);
    let actor = fixture.sellerApplicant;
    const seller = await open(context,"seller/orders",()=>actor.token,sellerAllowed,()=>actor.id);
    const own = seller.locator("[data-p0-role-intake]");
    await expect(own.locator("[data-p0-admission-status]")).toContainText("अलग संचालन अधिकारी की मंज़ूरी बाकी");
    await expect(own).not.toContainText("परीक्षण कार्ड जारी");
    let opsToken = fixture.operationsToken;
    const operations = await open(context,"ops/verification",()=>opsToken,opsAllowed,fixture.operationsId);
    const admit = record(operations).getByRole("button",{name:"परीक्षण विक्रेता भूमिका मंज़ूर करें"});
    await expect(admit).toBeVisible();
    await expect(record(operations).getByRole("button",{name:"प्रारंभिक परीक्षण समीक्षा मंज़ूर करें"})).toHaveCount(0);
    await admit.click();
    await expect(admit).toBeVisible();
    await record(operations).getByLabel("अलग Reviewer की समीक्षा और विक्रेता की परीक्षण शर्तें जाँची हैं।").check();
    await admit.press("Enter");
    await expect(record(operations)).toContainText("परीक्षण विक्रेता भूमिका स्वीकृत");
    await operations.reload();
    await expect(record(operations)).toContainText("परीक्षण विक्रेता भूमिका स्वीकृत");
    await expect(admit).toHaveCount(0);
    await seller.reload();
    await expect(own.locator("[data-p0-admission-status]")).toContainText("परीक्षण विक्रेता भूमिका स्वीकृत");
    await expect(own).toContainText("परीक्षण कार्ड जारी");
    await expect(own).toContainText("परीक्षण / वैध प्राधिकरण नहीं");
    // A signed-out/other token must never retrieve the admitted owner's documents.
    actor = {id:fixture.otherId,token:fixture.otherToken};
    await seller.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(own).toContainText("इस खाते से परीक्षण आवेदन दर्ज नहीं है।");
    await expect(own.getByText(fixture.intake,{exact:true})).toHaveCount(0);
    await expect(own.locator("[data-p0-admission-status]")).toBeHidden();
    actor = fixture.sellerApplicant;
    await seller.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(own).toContainText("परीक्षण कार्ड जारी");
    opsToken = fixture.otherToken;
    await operations.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(record(operations)).toHaveCount(0);
    await expect(operations.locator("[data-p0-intake-queue] [role=status]")).toContainText("अनुमति जाँचें");
    await reviewer.reload();
    await expect(record(reviewer)).toContainText("परीक्षण विक्रेता भूमिका स्वीकृत");
    await record(reviewer).getByLabel("मैं यह काल्पनिक आवेदन अस्वीकार करने और जारी भूमिका निलंबित करने की पुष्टि करता/करती हूँ।").check();
    await record(reviewer).getByRole("button",{name:"परीक्षण आवेदन अस्वीकार करें"}).press("Enter");
    await expect(record(reviewer)).toContainText("परीक्षण विक्रेता भूमिका निलंबित");
    await seller.reload();
    await expect(own.locator("[data-p0-admission-status]")).toContainText("निलंबित");
    await expect(own).not.toContainText("परीक्षण कार्ड जारी");
    console.log("PASS: restored Chromium applies independent seller review/admission, rejects unconfirmed actions, protects private card, and suspends after reviewer rejection");
    return;
  }
  if (fixture.phase === "checkout") {
    const buyer = await open(context,null,fixture.buyerToken,checkout);
    await buyer.waitForLoadState("networkidle");
    const catalogue = buyer.locator("[data-p0-catalogue]");
    await expect(catalogue.getByRole("button",{name:"थैले में जोड़ें"})).toHaveCount(3);
    const seed = catalogue.locator("section").filter({has:buyer.getByRole("heading",{name:fixture.productName,exact:true})});
    await expect(seed).toContainText("पैक 0.5 किलोग्राम");
    await expect(seed).toContainText("पैक का भाव ₹13.00");
    await expect(seed).toContainText("शहर पिकअप उपलब्ध");
    await expect(seed).toContainText("प्रति 100 ग्राम ₹2.60");
    await expect(seed).toContainText("सूखा रखें।");
    const requests = [];
    buyer.on("request",request => {
      if (request.url().includes("__franchise_pickup_fixture__/")) requests.push(new URL(request.url()).pathname);
    });
    await seed.getByRole("button",{name:"थैले में जोड़ें"}).click();
    const choicePack = seed.getByLabel("पैक",{exact:true});
    const choiceQuantity = seed.getByLabel("कितने पैक",{exact:true});
    const keep = seed.getByRole("button",{name:"चुना पैक थैले में रखें"});
    await expect(choicePack).toHaveValue("");
    await expect(choiceQuantity).toHaveValue("");
    await keep.press("Enter");
    expect(await buyer.evaluate(() => sessionStorage.getItem("gramsetu.p0.test-bag"))).toBeNull();
    await choicePack.selectOption(fixture.variant);
    await expect(seed).toContainText("बड़े पैक को नमी से बचाएँ।");
    await expect(seed).toContainText("सूखा रखें।");
    await choiceQuantity.fill("2");
    await keep.press("Enter");
    await expect(catalogue.locator(":scope > [role=status]")).toContainText("2 पैक परीक्षण थैले में रखे गए।");
    await expect(buyer.locator("#gs-cart-count")).toHaveText("2");
    expect(await buyer.evaluate(() => JSON.parse(sessionStorage.getItem("gramsetu.p0.test-bag"))))
      .toMatchObject({handoff:fixture.variant,quantity:2});
    expect(requests.filter(path => /submit|payment|checkout/.test(path))).toEqual([]);
    await expect(buyer).not.toHaveURL(/workspace\/customer\/cart$/);
    await catalogue.getByRole("link",{name:"किराया या मरम्मत का अनुरोध"}).click();
    await expect(buyer.locator("[data-gs-assisted-request]")).toBeVisible();
    await expect(buyer.locator("[data-gs-assisted-request]").getByRole("button",{name:"थैले में जोड़ें"})).toHaveCount(0);
    await buyer.getByRole("navigation",{name:"मुख्य काम",exact:true}).getByRole("link",{name:"मेरा थैला"}).click();
    await expect(buyer).toHaveURL(/workspace\/customer\/cart$/);
    await buyer.reload({waitUntil:"networkidle"});
    const panel = buyer.locator("[data-gs-franchise-pickup-fixture]");
    await panel.getByLabel("मैंने ये परीक्षण शर्तें पढ़ीं और स्वीकार कीं।").check();
    await panel.getByRole("button",{name:"परीक्षण खरीदार पंजीकरण करें"}).press("Enter");
    await expect(panel.getByRole("status")).toContainText("पंजीकरण दर्ज हुआ");
    await expect(panel.getByLabel("स्वीकृत परीक्षण लिस्टिंग का कोड")).toHaveValue(fixture.variant);
    await expect(panel.getByLabel("कितने चाहिए")).toHaveValue("2");
    await expect(panel.getByLabel("कितने चाहिए")).toBeFocused();
    await buyer.getByRole("navigation",{name:"मुख्य काम",exact:true}).getByRole("link",{name:"शुरुआत"}).click();
    await seed.getByRole("button",{name:"थैले में जोड़ें"}).click();
    await choicePack.selectOption(fixture.handoff);
    await choiceQuantity.fill("1");
    await keep.press("Enter");
    await catalogue.getByRole("link",{name:"परीक्षण थैला खोलें"}).click();
    await expect(panel.getByLabel("स्वीकृत परीक्षण लिस्टिंग का कोड")).toHaveValue(fixture.handoff);
    await expect(panel.getByLabel("कितने चाहिए")).toHaveValue("1");
    console.log("PASS: P0 Chromium chooses a pack explicitly on its card with safety warnings, keeps the selected quantity and leaves services as requests");
    await panel.getByRole("button",{name:"केंद्र और समय देखें"}).press("Enter");
    const option = panel.getByLabel("सामान, केंद्र और समय");
    await expect(option.locator("option").nth(1)).toBeAttached();
    await expect(option).toBeFocused();
    await option.selectOption({index:fixture.slotIndex+1});
    await panel.getByRole("button",{name:"पूरी रकम देखें"}).press("Enter");
    const review = panel.locator("[data-review]");
    await expect(review.locator("dt",{hasText:"प्रति-मात्रा भाव"}).locator("+ dd")).toHaveText(/^प्रति 100 ग्राम ₹/);
    await expect(review.locator("dt").filter({hasText:/^पैक$/}).locator("+ dd")).toHaveText("0.5 किलोग्राम");
    const offerPanel = review.getByRole("region",{name:"पात्र परीक्षण ऑफ़र"});
    const offerA = offerPanel.locator("article").filter({hasText:"परीक्षण ऑफ़र A"});
    await expect(offerA).toContainText("ऑफ़र के बाद कुल देय");
    await expect(offerPanel.locator("article")).toHaveCount(2);
    const placeOrder = review.getByRole("button",{name:"परीक्षण ऑर्डर दर्ज करें"});
    await expect(placeOrder).toBeVisible();
    await offerA.getByRole("button",{name:"यह ऑफ़र चुनें"}).press("Enter");
    await expect(offerPanel.locator("[data-selected-offer]")).toContainText("परीक्षण ऑफ़र A");
    await expect(placeOrder).toBeHidden();
    await offerPanel.getByRole("button",{name:"मूल रकम पर लौटें"}).press("Enter");
    await expect(placeOrder).toBeVisible();
    await expect(review.getByLabel("मैंने केंद्र, समय और पूरी रकम देख ली है।")).not.toBeChecked();
    await offerA.getByRole("button",{name:"यह ऑफ़र चुनें"}).press("Enter");
    await expect(placeOrder).toBeHidden();
    await option.selectOption({index:0});
    await expect(review).toBeHidden();
    await option.selectOption({index:fixture.slotIndex+1});
    await panel.getByRole("button",{name:"पूरी रकम देखें"}).press("Enter");
    await expect(offerA).toBeVisible();
    await expect(offerPanel.locator("[data-selected-offer]")).toBeEmpty();
    await expect(placeOrder).toBeVisible();
    console.log("PASS: P0 Chromium previews a buyer's chosen offer and clears it on removal or a new pickup review");

    await panel.getByLabel("मैंने केंद्र, समय और पूरी रकम देख ली है।").check();
    await panel.getByRole("button",{name:"परीक्षण ऑर्डर दर्ज करें"}).press("Enter");
    await expect(panel.getByRole("status")).toContainText("विक्रेता की पुष्टि बाकी है");
    const shortcuts = buyer.getByRole("navigation",{name:"मुख्य काम",exact:true});
    await shortcuts.getByRole("link",{name:"मेरा ऑर्डर"}).click();
    await expect(buyer.getByRole("heading",{name:"खरीदार का पंजीकरण कार्ड"})).toBeVisible();
    await expect(buyer.getByRole("heading",{name:"खरीदार की स्वीकार की गई शर्तें"})).toBeVisible();
    await expect(buyer.getByText("विक्रेता की पुष्टि बाकी है।",{exact:true})).toBeVisible();
    await buyer.reload();
    await expect(buyer.getByRole("heading",{name:"खरीदार का पंजीकरण कार्ड"})).toBeVisible();
    await expect(buyer.getByText("विक्रेता की पुष्टि बाकी है।",{exact:true})).toBeVisible();
    console.log("PASS: P0 Chromium registers the test buyer, records reviewed pack and pickup, and reloads the same pending order and terms");
    return;
  }

  const buyerRead = ["read_my_franchise_p0_buyer","list_my_franchise_p0_orders"];
  if (fixture.phase === "decline") {
    const seller = await open(context,"seller/orders",fixture.sellerToken,
      ["read_my_franchise_p0_intake","list_franchise_sandbox_return_work","list_franchise_p0_seller_queue",
        "read_franchise_p0_seller_work","decide_franchise_p0_order"]);
    const panel = await openWork(seller);
    await panel.getByRole("button",{name:"परीक्षण ऑर्डर अस्वीकार करें"}).press("Enter");
    await expect(panel.locator("[data-work-summary]")).toContainText("विक्रेता ने अस्वीकार किया");
    await seller.reload({waitUntil:"networkidle"});
    await openWork(seller);
    await expect(panel.locator("[data-work-summary]")).toContainText("विक्रेता ने अस्वीकार किया");
    console.log("PASS: P0 Chromium declines the unpaid order and reloads the seller decision");
    return;
  }
  if (fixture.phase === "cancel") {
    const buyer = await open(context,"customer/orders",fixture.cancelToken,
      [...buyerRead,"decide_franchise_p0_order"],fixture.cancelActor);
    const card = orderCard(buyer);
    await card.getByLabel("मैं यह बिना भुगतान वाला परीक्षण ऑर्डर रद्द करना चाहता/चाहती हूँ।").check();
    await card.getByRole("button",{name:"परीक्षण ऑर्डर रद्द करें"}).press("Enter");
    await expect(card.getByText("ऑर्डर रद्द",{exact:true})).toBeVisible();
    await buyer.reload();
    await expect(card.getByText("ऑर्डर रद्द",{exact:true})).toBeVisible();
    console.log("PASS: P0 Chromium cancels the unpaid order and reloads its terminal state");
    return;
  }
  if (fixture.phase === "accept") {
    const seller = await open(context,"seller/orders",fixture.sellerToken,
      ["read_my_franchise_p0_intake","list_franchise_sandbox_return_work","list_franchise_p0_seller_queue","read_franchise_p0_seller_work","decide_franchise_p0_order"]);
    const panel = seller.locator("[data-franchise-pickup-work]");
    const queue = panel.locator("[data-p0-seller-queue]");
    await queue.getByRole("button",{name:/आरक्षित 1 · उपलब्ध 0/}).click();
    await panel.getByRole("button",{name:"परीक्षण ऑर्डर स्वीकार करें"}).press("Enter");
    await expect(panel.getByRole("button",{name:"परीक्षण ऑर्डर स्वीकार करें"})).toHaveCount(0);
    await seller.reload();
    await queue.getByRole("button",{name:/विक्रेता ने स्वीकार किया/}).click();
    await expect(panel.locator("[data-work-summary]")).toContainText("विक्रेता ने स्वीकार किया");
    const buyer = await open(context,"customer/orders",fixture.buyerToken,[...buyerRead,"start_my_franchise_sandbox_payment"]);
    await orderCard(buyer).getByRole("button",{name:"परीक्षण भुगतान शुरू करें"}).press("Enter");
    await expect(orderCard(buyer)).toContainText("परीक्षण भुगतान लंबित");
    return;
  }

  assert.equal(fixture.phase,"handover");
  const seller = await open(context,"seller/orders",fixture.sellerToken,
    ["read_my_franchise_p0_intake","list_franchise_sandbox_return_work","list_franchise_p0_seller_queue","read_franchise_p0_seller_work","pack_franchise_sandbox_pickup"]);
  const sellerPanel = await openWork(seller);
  await sellerPanel.getByRole("button",{name:"पैकिंग दर्ज करें"}).press("Enter");
  await expect(sellerPanel.locator("[data-work-summary]")).toContainText("सामान तैयार");
  const counter = await open(context,"franchise/operations",fixture.counterToken,
    ["read_my_franchise_p0_intake","list_franchise_sandbox_return_work","read_franchise_sandbox_pickup_work","handover_franchise_sandbox_pickup"]);
  const counterPanel = await openWork(counter);
  await counterPanel.getByLabel("सामान सौंपने का परीक्षण प्रमाण").fill(fixture.pickupProof);
  await counterPanel.getByRole("button",{name:"सामान सौंपना दर्ज करें"}).press("Enter");
  await expect(counterPanel.locator("[data-work-summary]")).toContainText("सामान सौंपा गया");
  const buyer = await open(context,"customer/orders",fixture.buyerToken,[...buyerRead,"read_my_franchise_p0_receipt"]);
  const showReceipt = orderCard(buyer).getByRole("button",{name:"परीक्षण रसीद देखें"});
  await showReceipt.press("Enter");
  await expect(orderCard(buyer).getByRole("region",{name:"शहर पिकअप की परीक्षण रसीद"})).toContainText(fixture.order);
  await buyer.reload();
  await showReceipt.press("Enter");
  await expect(orderCard(buyer).getByText("परीक्षण रसीद / वैध प्राधिकरण नहीं",{exact:true})).toBeVisible();
  console.log("PASS: P0 Chromium records seller packing and assigned city handover, then reloads the owner-only buyer receipt");
}

async function main() {
  const executablePath = process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(executablePath ? {executablePath} : {});
  try {
    await run(await browser.newContext({serviceWorkers:"block",viewport:process.env.GRAMSETU_TEST_DESKTOP==="1" ? {width:1365,height:900} : {width:390,height:844}}));
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode=1; });
