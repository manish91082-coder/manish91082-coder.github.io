const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { expect } = require("@playwright/test");

const base = new URL(process.env.GRAMSETU_BROWSER_FRONTEND);
const gateway = new URL(process.env.GRAMSETU_BROWSER_POSTGREST);
for (const url of [base,gateway]) {
  assert.equal(url.protocol,"http:");
  assert.equal(url.hostname,"127.0.0.1");
  assert.ok(url.port && !url.username && !url.password && !url.search && !url.hash);
}
assert.equal(base.pathname,"/gramsetu/marketplace/");
assert.equal(gateway.pathname,"/");
const fixture = JSON.parse(process.env.GRAMSETU_RENTAL_BROWSER_FIXTURE);
const { indiaDatetimeInput } = require("./india-datetime-input.cjs");

async function open(context, actor, role, routeName, requestId = fixture.request) {
  const page = await context.newPage();
  const allowed = role === "operator" ? ["offer_gaon_saathi_rental","report_gaon_saathi_rental_failure"] :
    ["read_my_gaon_saathi_draft","book_my_gaon_saathi_rental","choose_my_gaon_saathi_rental_recovery"];
  allowed.push("read_my_gaon_saathi_rental","record_gaon_saathi_rental_inspection");
  await page.route("**/*",async route => {
    const url = new URL(route.request().url());
    if (url.origin !== base.origin) return route.abort();
    const prefix = base.pathname + "__assisted_intake_fixture__/";
    if (!url.pathname.startsWith(prefix)) return route.continue();
    const action = url.pathname.slice(prefix.length);
    const name = action === "session" ? "read_my_gaon_saathi_workspace_roles" : action;
    const args = route.request().postDataJSON();
    if (action !== "session") {
      assert.ok(allowed.includes(name));
      assert.equal(args.p_request_id ?? args.p_draft_id,requestId);
    }
    const response = await fetch(new URL("rpc/" + name,gateway),{
      method:"POST",headers:{"Content-Profile":"marketplace","Content-Type":"application/json",Authorization:"Bearer "+actor.token},
      body:JSON.stringify(args),redirect:"error",signal:AbortSignal.timeout(10000)
    });
    const body = await response.text();
    if (action === "session" && response.ok) {
      return route.fulfill({json:{user_id:actor.id,roles:JSON.parse(body)}});
    }
    return route.fulfill({status:response.status,contentType:"application/json",body});
  });
  await page.goto(new URL("?gs_assisted_intake=fixture#" + routeName,base).href);
  return page.locator("[data-gs-assisted-intake-fixture]");
}

async function verifyRecovery(context) {
  const operator = await open(context,fixture.operator,"operator","/workspace/partner/tasks");
  await operator.getByLabel("ग्राहक का मसौदा कोड").fill(fixture.request);
  await operator.getByRole("button",{name:"उपकरण का किराया खोलें"}).press("Enter");
  const failure = operator.locator("[data-rental-failure]");
  await failure.getByLabel("खराबी का विवरण").fill("Synthetic axle fault");
  await failure.getByLabel("बराबर उपकरण").selectOption(fixture.unit);
  await failure.getByRole("button",{name:"उपकरण की खराबी दर्ज करें"}).press("Enter");
  await expect(operator.getByRole("status")).toContainText("उपकरण की खराबी दर्ज हुई");

  const buyer = await open(context,fixture.buyer,"customer","/workspace/customer/support");
  async function loadBuyer() {
    await buyer.getByLabel("अपना मसौदा कोड").fill(fixture.request);
    await buyer.getByRole("button",{name:"अपना मसौदा खोलें"}).press("Enter");
  }
  await loadBuyer();
  const terms = buyer.locator("[data-rental-terms]");
  const recovery = buyer.locator("[data-rental-recovery-choice]");
  await expect(terms).toContainText("GS-RECOVERY-OLD");
  await expect(buyer.locator("[data-rental-recovery-status]")).toContainText("GS-RECOVERY-NEW");
  await expect(buyer.locator("[data-rental-recovery-status]")).toContainText("वह समय बीत चुका हो तो आपकी पुष्टि से");
  await recovery.getByLabel("आपका फैसला").selectOption("REPLACED");
  const confirmed = recovery.getByLabel("मैंने मूल शर्तें और यह विकल्प देख लिया है।");
  await expect(confirmed).not.toBeChecked();
  await confirmed.check();
  await recovery.getByRole("button",{name:"किराये का फैसला दर्ज करें"}).press("Enter");
  await expect(terms).toContainText("GS-RECOVERY-NEW");
  await expect(terms).toContainText("कुल ₹160.00");
  await buyer.page().reload();
  await loadBuyer();
  await expect(buyer.locator("[data-rental-status]")).toContainText(fixture.booking);
  await expect(terms).toContainText("GS-RECOVERY-NEW");
  console.log("PASS: restored Chromium records an equipment failure and confirms an equivalent rental at the original amount");

  const ops = await context.newPage();
  await ops.route("**/*",async route => {
    const url = new URL(route.request().url());
    if (url.origin !== base.origin) return route.abort();
    const prefix = base.pathname + "__support_triage_fixture__/";
    if (!url.pathname.startsWith(prefix)) return route.continue();
    const name = url.pathname.slice(prefix.length);
    if (name === "session") return route.fulfill({json:{user_id:fixture.ops.id,role:"OPERATIONS_ADMIN"}});
    assert.ok(["support_triage_queue","read_gaon_saathi_rental_custody_dispute","clear_gaon_saathi_rental_custody"].includes(name));
    const args = route.request().postDataJSON();
    if (name !== "support_triage_queue") {
      assert.ok([fixture.disputedBooking,fixture.handoverBooking,fixture.overdueBooking].includes(args.p_booking_id));
    }
    const response = await fetch(new URL("rpc/" + name,gateway),{
      method:"POST",headers:{"Content-Profile":"marketplace","Content-Type":"application/json",
        Authorization:"Bearer "+fixture.ops.token},
      body:JSON.stringify(args),redirect:"error",signal:AbortSignal.timeout(10000)
    });
    return route.fulfill({status:response.status,contentType:"application/json",body:await response.text()});
  });
  await ops.goto(new URL("?gs_support_triage=fixture#/workspace/ops/orders",base).href);
  const audit = ops.locator("[data-rental-custody-review]");
  await audit.getByLabel("किराये की बुकिंग का कोड").fill(fixture.disputedBooking);
  await audit.getByRole("button",{name:"सुपुर्दगी या वापसी की जाँच देखें"}).press("Enter");
  await expect(audit.locator("[data-rental-review-notes]")).toContainText("Synthetic strap missing");
  await audit.getByLabel("उपकरण की स्वतंत्र जाँच का कोड").fill("SYNTHETIC-RENTAL-PARTS-VERIFIED");
  await audit.getByLabel("मैंने पुष्टि की कि उपकरण केंद्र पर वापस है और इस्तेमाल के लिए सुरक्षित है।").check();
  await audit.getByRole("button",{name:"वापसी की समीक्षा दर्ज करें"}).press("Enter");
  await expect(audit.getByText("वापसी की स्वतंत्र समीक्षा दर्ज है।",{exact:true})).toBeVisible();
  console.log("PASS: restored Chromium reviews both rental return records and records independent clearance");
  await audit.getByLabel("किराये की बुकिंग का कोड").fill(fixture.handoverBooking);
  await audit.getByRole("button",{name:"सुपुर्दगी या वापसी की जाँच देखें"}).press("Enter");
  await expect(audit.locator("[data-rental-review-notes]")).toContainText("Synthetic buyer reports missing strap");
  await expect(audit.getByText("इस सुपुर्दगी विवाद की पुष्टि से किराये की बुकिंग रद्द होगी।")).toBeVisible();
  await audit.getByLabel("उपकरण की स्वतंत्र जाँच का कोड").fill("SYNTHETIC-NOT-ISSUED");
  await audit.getByLabel("उपकरण सुरक्षित रूप से केंद्र पर है। मैं इस किराये की बुकिंग रद्द करने की पुष्टि करता/करती हूँ।").check();
  await audit.getByRole("button",{name:"सुपुर्दगी की समीक्षा और बुकिंग रद्द करें"}).press("Enter");
  await expect(audit.getByText("सुपुर्दगी की स्वतंत्र समीक्षा दर्ज हुई। बुकिंग रद्द है।",{exact:true})).toBeVisible();
  console.log("PASS: restored Chromium reviews both handover assessments and closes a disputed booking");
  const overdueBuyer = await open(context,fixture.buyer,"customer","/workspace/customer/support",fixture.overdueRequest);
  async function loadOverdueBuyer() {
    await overdueBuyer.getByLabel("अपना मसौदा कोड").fill(fixture.overdueRequest);
    await overdueBuyer.getByRole("button",{name:"अपना मसौदा खोलें"}).press("Enter");
  }
  await loadOverdueBuyer();
  await expect(overdueBuyer.locator("[data-rental-status]")).toContainText("स्वतंत्र समीक्षा बाकी है।");
  await audit.getByLabel("किराये की बुकिंग का कोड").fill(fixture.overdueBooking);
  await audit.getByRole("button",{name:"सुपुर्दगी या वापसी की जाँच देखें"}).press("Enter");
  await expect(audit.locator("[data-rental-review-notes]")).toContainText("ग्राहक की सुपुर्दगी जाँच दर्ज नहीं है।");
  await expect(audit.locator("[data-rental-review-notes]")).toContainText("Synthetic counter ticket only");
  await audit.getByLabel("उपकरण की स्वतंत्र जाँच का कोड").fill("SYNTHETIC-OVERDUE-CART-AT-CENTRE");
  await audit.getByLabel("उपकरण सुरक्षित रूप से केंद्र पर है। मैं इस किराये की बुकिंग रद्द करने की पुष्टि करता/करती हूँ।").check();
  await audit.getByRole("button",{name:"सुपुर्दगी की समीक्षा और बुकिंग रद्द करें"}).press("Enter");
  await expect(audit.getByText("सुपुर्दगी की स्वतंत्र समीक्षा दर्ज हुई। बुकिंग रद्द है।",{exact:true})).toBeVisible();
  await overdueBuyer.page().reload();
  await loadOverdueBuyer();
  await expect(overdueBuyer.locator("[data-rental-status]")).toContainText("बुकिंग रद्द है।");
  console.log("PASS: restored Chromium resolves an overdue one-sided handover and reloads the buyer cancellation");

}

async function verifyRentalFinance(context, booking) {
  const page = await context.newPage();
  let token = fixture.financeToken;
  await page.route("**/*",async route => {
    const url = new URL(route.request().url());
    if (url.origin !== base.origin) return route.abort();
    const prefix = base.pathname + "__pickup_finance_fixture__/";
    if (!url.pathname.startsWith(prefix)) return route.continue();
    const endpoint = url.pathname.slice(prefix.length);
    const args = route.request().postDataJSON();
    if (endpoint === "review_sandbox_gaon_rental_finance") assert.equal(args.p_booking_id,booking);
    else assert.equal(endpoint,"list_sandbox_pickup_finance_review");
    const response = await fetch(new URL("rpc/" + endpoint,gateway),{
      method:"POST",headers:{"Content-Profile":"marketplace","Content-Type":"application/json",Authorization:"Bearer "+token},
      body:JSON.stringify(args),redirect:"error",signal:AbortSignal.timeout(10000)
    });
    return route.fulfill({status:response.status,contentType:"application/json",body:await response.text()});
  });
  await page.goto(new URL("?gs_pickup_finance=fixture#/workspace/ops/finance",base).href);
  const panel = page.locator("[data-gs-pickup-finance]");
  const form = panel.locator("[data-rental-finance-lookup]");
  const result = form.locator("[aria-live=polite]");
  async function lookup(expectedStatus) {
    await expect(panel.locator(":scope > p[role=status]")).toHaveText(/परीक्षण हिसाब खुला|कोई परीक्षण हिसाब नहीं मिला/);
    await form.getByLabel("किराया बुकिंग कोड").fill(booking);
    const [response] = await Promise.all([
      page.waitForResponse(value => new URL(value.url()).pathname.endsWith("/review_sandbox_gaon_rental_finance"), {timeout:10000}),
      form.getByRole("button",{name:"किराये का हिसाब देखें"}).press("Enter")
    ]);
    expect(response.status()).toBe(expectedStatus);
  }
  await lookup(200);
  await expect(result).toContainText("वापसी की दोनों पुष्टियाँ दर्ज हैं");
  await expect(result).toContainText("भुगतान का रिकॉर्ड उपलब्ध नहीं है। मिलान बाकी है।");
  await page.reload();
  await lookup(200);
  await expect(result).toContainText("वापसी की दोनों पुष्टियाँ दर्ज हैं");
  token = fixture.buyer.token;
  await lookup(403);
  await expect(result).toHaveText("इस हिसाब को देखने के लिए फ़ाइनेंस की अनुमति चाहिए।");
  await page.close();
}

async function run() {
  const executablePath = process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(executablePath ? {executablePath} : {});
  try {
    const context = await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844}});
    if (fixture.phase === "recovery") return await verifyRecovery(context);
    const operator = await open(context,fixture.operator,"operator","/workspace/partner/tasks");
    const buyer = await open(context,fixture.buyer,"customer","/workspace/customer/support");
    async function showOperator() {
      await operator.getByLabel("ग्राहक का मसौदा कोड").fill(fixture.request);
      await operator.getByRole("button",{name:"उपकरण का किराया खोलें"}).press("Enter");
    }
    async function showBuyer() {
      await buyer.getByLabel("अपना मसौदा कोड").fill(fixture.request);
      await buyer.getByRole("button",{name:"अपना मसौदा खोलें"}).press("Enter");
    }
    await showOperator();
    const rent = operator.locator("[data-gs-rental]");
    await rent.getByLabel("उपकरण चुनें").selectOption(fixture.unit);
    const starts = Date.now()+22_000;
    await rent.getByLabel("लेने का समय · भारत").fill(indiaDatetimeInput(starts));
    await rent.getByLabel("लौटाने का समय · भारत").fill(indiaDatetimeInput(starts+120_000));
    await rent.getByLabel("किराया (₹)",{exact:true}).fill("40");
    await rent.getByLabel("अलग जमा (₹)").fill("120");
    await rent.getByRole("button",{name:"किराये का भाव दर्ज करें"}).press("Enter");
    await expect(operator.getByRole("status")).toContainText("किराये का भाव दर्ज हुआ");
    await showBuyer();
    const review = buyer.locator("[data-gs-rental]");
    await expect(review.getByText(/GS-CART-1.*strap.*किराया ₹40.00.*जमा ₹120.00.*कुल ₹160.00/)).toBeVisible();
    const agreed = review.getByLabel("मैंने उपकरण, हिस्से, समय, किराया और जमा देख लिया है।");
    await expect(agreed).not.toBeChecked();
    await agreed.check();
    await review.getByRole("button",{name:"परीक्षण किराया बुक करें"}).press("Enter");
    await expect(buyer.getByRole("status")).toContainText("परीक्षण किराया बुक हुआ");
    const receipt = await review.locator("[data-rental-status]").innerText();
    const booking = receipt.match(/[0-9a-f-]{36}/)?.[0];
    assert.ok(booking);
    const delay = Math.max(0,starts-Date.now()+50);
    await new Promise(resolve => setTimeout(resolve,delay));
    await showOperator();

    async function check(panel, message) {
      const form = panel.locator("[data-rental-inspection]");
      await form.getByLabel("उपकरण और हिस्सों की स्थिति").selectOption("OK");
      await form.getByLabel("जाँच का विवरण").fill(message);
      await form.getByRole("button",{name:"मेरी जाँच दर्ज करें"}).press("Enter");
      await expect(panel.getByText(message,{exact:false})).toBeVisible();
    }
    await check(rent,"Synthetic operator checked cart and strap out");
    await showBuyer();
    await check(review,"Synthetic buyer checked cart and strap out");
    await expect(review.locator("[data-rental-status]")).toContainText("दोनों पक्षों ने सुपुर्दगी की पुष्टि की");
    await showOperator();
    await check(rent,"Synthetic operator checked cart and strap in");
    await showBuyer();
    await check(review,"Synthetic buyer checked cart and strap in");
    await expect(review.locator("[data-rental-status]")).toContainText("दोनों पक्षों ने वापसी की पुष्टि की");
    await buyer.page().reload();
    await showBuyer();
    await expect(review.locator("[data-rental-status]")).toContainText(booking);
    await expect(review.locator("[data-rental-checks] li")).toHaveCount(4);
    console.log("PASS: restored Chromium books one identified rental asset and records both parties' handover and return checks");
    await verifyRentalFinance(context,booking);
    console.log("PASS: restored Chromium rental Finance reload separates confirmed custody from unrecorded payment and denies the buyer");
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
