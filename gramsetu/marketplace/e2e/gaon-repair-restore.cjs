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
const fixture = JSON.parse(process.env.GRAMSETU_REPAIR_BROWSER_FIXTURE);

async function open(context, actor, role, routeName, requestId = fixture.request, {dropTicketAcknowledgement = false} = {}) {
  const page = await context.newPage();
  let ticketAcknowledgementDropped = false;
  const allowed = role === "operator"
    ? ["read_my_gaon_saathi_repair_quote","offer_gaon_saathi_repair_quote",
       "read_my_gaon_saathi_repair_completion","report_gaon_saathi_repair_completed"]
    : ["read_my_gaon_saathi_draft","read_my_gaon_saathi_repair_quote","accept_my_gaon_saathi_repair_quote",
       "read_my_gaon_saathi_repair_booking","book_my_gaon_saathi_repair",
       "read_my_gaon_saathi_repair_completion","record_my_gaon_saathi_repair_outcome",
       "open_my_gaon_saathi_repair_support","read_my_gaon_saathi_repair_support"];
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== base.origin) return route.abort();
    const prefix = base.pathname + "__assisted_intake_fixture__/";
    if (!url.pathname.startsWith(prefix)) return route.continue();
    const action = url.pathname.slice(prefix.length);
    const endpoint = action === "session" ? "read_my_gaon_saathi_workspace_roles" : action;
    const args = route.request().postDataJSON();
    if (action !== "session") {
      assert.ok(allowed.includes(endpoint));
      assert.equal(args.p_request_id ?? args.p_draft_id,requestId);
    }
    const response = await fetch(new URL("rpc/" + endpoint,gateway),{
      method:"POST",headers:{"Content-Profile":"marketplace","Content-Type":"application/json",Authorization:"Bearer "+actor.token},
      body:JSON.stringify(args),redirect:"error",signal:AbortSignal.timeout(10000)
    });
    const body = await response.text();
    if (endpoint === "open_my_gaon_saathi_repair_support" && dropTicketAcknowledgement && response.ok) {
      assert.equal(ticketAcknowledgementDropped,false,"Browser must not retry the ticket write");
      ticketAcknowledgementDropped = true;
      return route.abort("failed");
    }
    if (action === "session" && response.ok) {
      return route.fulfill({json:{user_id:actor.id,roles:JSON.parse(body)}});
    }
    return route.fulfill({status:response.status,contentType:"application/json",body});
  });
  await page.goto(new URL("?gs_assisted_intake=fixture#" + routeName,base).href);
  return page.locator("[data-gs-assisted-intake-fixture]");
}

async function verifyRepairSupport(context) {
  const buyer = await open(context,fixture.buyer,"customer","/workspace/customer/support",fixture.request,
    {dropTicketAcknowledgement:true});
  async function showStatus() {
    await buyer.getByLabel("अपना मसौदा कोड").fill(fixture.request);
    await buyer.getByRole("button",{name:"अपना मसौदा खोलें"}).press("Enter");
    await buyer.getByRole("button",{name:"मरम्मत की स्थिति देखें"}).press("Enter");
  }
  await showStatus();
  const support = buyer.locator("[data-gs-repair-support]");
  const newTicket = support.getByRole("button",{name:"सहायता टिकट खोलें"});
  await expect(newTicket).toBeVisible();
  await newTicket.press("Enter");
  await expect(support.getByText(/सहायता टिकट [0-9a-f-]{36} · खुला/)).toBeVisible();
  await expect(support.getByText("अगले अपडेट का समय अभी उपलब्ध नहीं है।",{exact:true})).toBeVisible();
  const ticket = (await support.innerText()).match(/[0-9a-f-]{36}/)?.[0];
  assert.ok(ticket);
  await expect(newTicket).toBeHidden();

  const {staff,card} = await openSupport(context,ticket);
  const details = card.getByRole("button",{name:"मरम्मत की शिकायत देखें"});
  await expect(card.getByRole("button",{name:"टिकट अपने नाम लें"})).toBeVisible();
  await expect(details).toHaveCount(0);
  await card.getByRole("button",{name:"टिकट अपने नाम लें"}).press("Enter");
  await details.press("Enter");
  await expect(card.locator("[data-gs-repair-support-detail]")).toHaveText("Synthetic reported wobble");
  const dismiss = card.getByRole("button",{name:"मरम्मत की शिकायत छिपाएँ"});
  await expect(dismiss).toHaveAttribute("aria-expanded","true");
  await dismiss.press("Escape");
  await expect(card.locator("[data-gs-repair-support-detail]")).toBeEmpty();
  await expect(details).toBeFocused();
  await details.press("Enter");
  await expect(card.locator("[data-gs-repair-support-detail]")).toHaveText("Synthetic reported wobble");
  await staff.locator("[data-gs-support-triage-fixture]").getByRole("button",{name:"कतार फिर लोड करें"}).press("Enter");
  await expect(card.locator("[data-gs-repair-support-detail]")).toBeHidden();
  await buyer.page().reload();
  await showStatus();
  await expect(support.getByText(`सहायता टिकट ${ticket} · सौंपा गया।`,{exact:true})).toBeVisible();
  console.log("PASS: restored Chromium recovers a repair ticket after its response is lost, verifies assigned staff disclosure and retains the buyer ticket on reload");
}

async function openSupport(context,ticket) {
  const staff = await context.newPage();
  await staff.route("**/*",async route => {
    const url = new URL(route.request().url());
    if (url.origin !== base.origin) return route.abort();
    const prefix = base.pathname + "__support_triage_fixture__/";
    if (!url.pathname.startsWith(prefix)) return route.continue();
    const name = url.pathname.slice(prefix.length);
    if (name === "session") return route.fulfill({json:{user_id:fixture.agent.id,role:"SUPPORT"}});
    const args = route.request().postDataJSON();
    assert.ok(["support_triage_queue","record_support_triage_action","read_assigned_gaon_saathi_repair_issue"].includes(name));
    if (name !== "support_triage_queue") assert.equal(args.p_ticket_id,ticket);
    const response = await fetch(new URL("rpc/" + name,gateway),{
      method:"POST",headers:{"Content-Profile":"marketplace","Content-Type":"application/json",
        Authorization:"Bearer "+fixture.agent.token},body:JSON.stringify(args),redirect:"error",signal:AbortSignal.timeout(10000)
    });
    return route.fulfill({status:response.status,contentType:"application/json",body:await response.text()});
  });
  await staff.goto(new URL("?gs_support_triage=fixture#/workspace/ops/orders",base).href);
  const card = staff.locator("[data-gs-support-queue] article").filter({has:staff.getByRole("heading",{name:"टिकट "+ticket})});
  return {staff,card};
}

async function verifyRepairResolution(context) {
  const {staff,card} = await openSupport(context,fixture.ticket);
  await card.getByRole("button",{name:"काम शुरू करें"}).press("Enter");
  const checkbox = card.getByLabel("मैंने मूल शिकायत का समाधान जाँच लिया है।");
  const resolve = card.getByRole("button",{name:"समाधान दर्ज करें"});
  await resolve.press("Enter");
  await expect(checkbox).not.toBeChecked();
  await checkbox.check();
  await resolve.press("Enter");
  await expect(staff.locator("[data-gs-support-status]")).toContainText("टिकट का समाधान दर्ज हुआ");
  await staff.reload();
  await expect(card.getByText(/समाधान दर्ज.*आपके पास/)).toBeVisible();
  await expect(card.getByRole("button",{name:"टिकट बंद करें"})).toBeVisible();
  console.log("PASS: restored Chromium records an explicitly reviewed repair resolution, matches the ticket revision and reloads it");
}

async function main() {
  const executablePath = process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(executablePath ? {executablePath} : {});
  try {
    const context = await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844}});
    if (fixture.phase === "support") return await verifyRepairSupport(context);
    if (fixture.phase === "resolution") return await verifyRepairResolution(context);
    const partner = await open(context,fixture.operator,"operator","/workspace/partner/tasks");
    await partner.getByLabel("ग्राहक का मसौदा कोड").fill(fixture.request);
    await partner.getByRole("button",{name:"मरम्मत का भाव खोलें"}).press("Enter");
    const offer = partner.locator("[data-gs-repair-offer]");
    await offer.getByLabel("कुल रकम (₹)",{exact:true}).fill("325");
    await offer.getByLabel("कुल में शामिल निरीक्षण शुल्क (₹)",{exact:true}).fill("50");
    await offer.getByLabel("सेवा की तारीख").fill(fixture.service);
    await offer.getByLabel("भाव मान्य है इस तारीख तक").fill(fixture.valid);
    await offer.getByLabel("मरम्मत का काम").fill("Synthetic repaired brake and housing");
    await offer.getByLabel("बदले भाव की वजह").fill("Synthetic tested seal replacement");
    await offer.getByRole("button",{name:"लिखित भाव दर्ज करें"}).press("Enter");
    await expect(partner.getByRole("status")).toContainText("लिखित भाव दर्ज हुआ");

    const buyer = await open(context,fixture.buyer,"customer","/workspace/customer/support");
    await buyer.getByLabel("अपना मसौदा कोड").fill(fixture.request);
    await buyer.getByRole("button",{name:"अपना मसौदा खोलें"}).press("Enter");
    const repair = buyer.locator("[data-gs-repair]");
    await expect(repair.getByRole("heading")).toBeFocused();
    await expect(repair.getByText("₹325.00",{exact:true})).toBeVisible();
    await expect(repair.getByText("₹300.00",{exact:true})).toHaveCount(2);
    await expect(repair.getByText("Synthetic tested seal replacement")).toBeVisible();
    await expect(repair.getByLabel(/मैंने इस भाव/)).not.toBeChecked();
    await repair.getByLabel(/मैंने इस भाव/).check();
    await repair.getByRole("button",{name:"इस भाव को मंज़ूरी दें"}).press("Enter");
    await expect(buyer.getByRole("status")).toContainText("भाव की मंज़ूरी दर्ज हुई");
    await expect(repair.getByRole("button",{name:"इस भाव को मंज़ूरी दें"})).toBeHidden();
    await repair.getByRole("button",{name:"मरम्मत का समय देखें"}).press("Enter");
    const booking = repair.locator("[data-gs-repair-booking]");
    await expect(booking.getByRole("heading")).toBeFocused();
    await expect(booking.getByText("मंज़ूर कुल ₹325.00।")).toBeVisible();
    await booking.getByLabel("केंद्र और समय चुनें").selectOption({index:1});
    await expect(booking.getByLabel(/मैंने केंद्र/)).not.toBeChecked();
    await booking.getByLabel(/मैंने केंद्र/).check();
    await booking.getByLabel("केंद्र और समय चुनें").selectOption({index:2});
    await expect(booking.getByLabel(/मैंने केंद्र/)).not.toBeChecked();
    await booking.getByLabel(/मैंने केंद्र/).check();
    await booking.getByRole("button",{name:"मरम्मत का समय पक्का करें"}).press("Enter");
    await expect(buyer.getByRole("status")).toContainText("मरम्मत का समय पक्का हुआ");
    const reference = await booking.locator("[data-gs-repair-receipt]").innerText();
    assert.match(reference,/बुकिंग कोड [0-9a-f-]{36}/);
    await buyer.page().reload();
    await buyer.getByLabel("अपना मसौदा कोड").fill(fixture.request);
    await buyer.getByRole("button",{name:"अपना मसौदा खोलें"}).press("Enter");
    await repair.getByRole("button",{name:"मरम्मत का समय देखें"}).press("Enter");
    await expect(booking.locator("[data-gs-repair-receipt]")).toHaveText(reference);
    console.log("PASS: restored Chromium repair quote, revised consent, separate booking and reload through PostgREST");
    const technician = await open(context,fixture.operator,"operator","/workspace/partner/tasks",fixture.pastRequest);
    await technician.getByLabel("ग्राहक का मसौदा कोड").fill(fixture.pastRequest);
    await technician.getByRole("button",{name:"मरम्मत का भाव खोलें"}).press("Enter");
    await technician.getByRole("button",{name:"मरम्मत की स्थिति देखें"}).press("Enter");
    const report = technician.locator("[data-gs-repair-result]");
    await expect(report.getByRole("heading")).toBeFocused();
    await report.getByLabel("किए गए काम का विवरण").fill("Synthetic brake adjustment verified");
    await report.getByRole("button",{name:"काम पूरा होने की सूचना दर्ज करें"}).press("Enter");
    await expect(technician.getByRole("status")).toContainText("काम की सूचना दर्ज हुई");
    await expect(report.getByText("ग्राहक का जवाब बाकी है",{exact:false})).toBeVisible();

    const recipient = await open(context,fixture.buyer,"customer","/workspace/customer/support",fixture.pastRequest);
    async function showService() {
      await recipient.getByLabel("अपना मसौदा कोड").fill(fixture.pastRequest);
      await recipient.getByRole("button",{name:"अपना मसौदा खोलें"}).press("Enter");
      await recipient.getByRole("button",{name:"मरम्मत की स्थिति देखें"}).press("Enter");
    }
    await showService();
    const outcome = recipient.locator("[data-gs-repair-result]");
    await expect(outcome.getByText("Synthetic brake adjustment verified")).toBeVisible();
    await expect(outcome.getByText(/₹250.00/)).toBeVisible();
    await expect(outcome.getByLabel("काम पर आपका जवाब")).toHaveValue("");
    await outcome.getByLabel("काम पर आपका जवाब").selectOption("ISSUE_REPORTED");
    await expect(outcome.getByLabel("समस्या का विवरण")).toBeVisible();
    await outcome.getByLabel("काम पर आपका जवाब").selectOption("ACCEPTED");
    await expect(outcome.getByLabel("समस्या का विवरण")).toBeHidden();
    await outcome.getByRole("button",{name:"अपना जवाब दर्ज करें"}).press("Enter");
    await expect(recipient.getByRole("status")).toContainText("आपका जवाब दर्ज हुआ");
    await recipient.page().reload();
    await showService();
    await expect(outcome.getByText(/ग्राहक ने काम स्वीकार किया/)).toBeVisible();
    await expect(outcome.getByRole("button",{name:"अपना जवाब दर्ज करें"})).toBeHidden();
    console.log("PASS: restored Chromium reports a past repair, records buyer acceptance and reloads the outcome");
    const finance = await context.newPage();
    let financeToken = fixture.financeToken;
    await finance.route("**/*",async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base.origin) return route.abort();
      const prefix = base.pathname + "__pickup_finance_fixture__/";
      if (!url.pathname.startsWith(prefix)) return route.continue();
      const name = url.pathname.slice(prefix.length);
      assert.ok(["list_sandbox_pickup_finance_review","review_sandbox_repair_finance"].includes(name));
      const args = route.request().postDataJSON();
      if (name === "review_sandbox_repair_finance") assert.equal(args.p_booking_id,fixture.pastBooking);
      const response = await fetch(new URL("rpc/" + name,gateway),{
        method:"POST",headers:{"Content-Profile":"marketplace","Content-Type":"application/json",Authorization:"Bearer "+financeToken},
        body:JSON.stringify(args),redirect:"error",signal:AbortSignal.timeout(10000)
      });
      return route.fulfill({status:response.status,contentType:"application/json",body:await response.text()});
    });
    await finance.goto(new URL("?gs_pickup_finance=fixture#/workspace/ops/finance",base).href);
    const financePanel = finance.locator("[data-gs-pickup-finance]");
    await expect(financePanel.locator(":scope > p[role=status]")).toHaveText(/परीक्षण हिसाब खुला|कोई परीक्षण हिसाब नहीं मिला/);
    const review = financePanel.locator("[data-repair-finance-lookup]");
    await review.getByLabel("मरम्मत बुकिंग कोड").fill(fixture.pastBooking);
    const lookup = review.getByRole("button",{name:"मरम्मत का हिसाब देखें"});
    const financeRead = finance.waitForResponse(response => response.url().endsWith("/review_sandbox_repair_finance"));
    await lookup.press("Enter");
    expect((await financeRead).status()).toBe(200);
    await expect(review.getByText(/ग्राहक ने काम स्वीकार किया.*₹250.00.*मिलान बाकी है/)).toBeVisible();
    financeToken = fixture.buyer.token;
    await lookup.press("Enter");
    await expect(review.getByText("इस हिसाब को देखने के लिए फ़ाइनेंस की अनुमति चाहिए।")).toBeVisible();
    await expect(review.getByText(/₹250.00/)).toHaveCount(0);
    console.log("PASS: restored Chromium verifies scoped repair Finance lookup without fictitious settlement");
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
