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
const fixture = JSON.parse(process.env.GRAMSETU_FRANCHISE_HANDOFF_FIXTURE);

async function open(context,namespace,routeName,token,handlers) {
  const page = await context.newPage();
  await page.route("**/*",async route => {
    const url = new URL(route.request().url());
    if (url.origin !== base.origin) return route.abort();
    const prefix = base.pathname + "__" + namespace + "_fixture__/";
    if (!url.pathname.startsWith(prefix)) return route.continue();
    const endpoint = url.pathname.slice(prefix.length);
    const handler = handlers[endpoint];
    assert.ok(Object.hasOwn(handlers,endpoint));
    const args = route.request().postDataJSON();
    if (endpoint === "session") return route.fulfill({json:{user_id:fixture.buyerId,role:"buyer"}});
    handler(args);
    const response = await fetch(new URL("rpc/" + endpoint,gateway),{
      method:"POST",headers:{"Content-Profile":"marketplace","Content-Type":"application/json",Authorization:"Bearer "+token},
      body:JSON.stringify(args),redirect:"error",signal:AbortSignal.timeout(10000)
    });
    return route.fulfill({status:response.status,contentType:"application/json",body:await response.text()});
  });
  await page.goto(new URL("?gs_" + namespace + "=fixture#" + routeName,base).href);
  return page;
}

function buyerOrders(context, handlers = {}) {
  return open(context,"franchise_pickup","/workspace/customer/orders",fixture.buyerToken,{
    session: () => {},
    list_my_franchise_sandbox_pickup_orders: args => assert.equal(args.p_limit,10),
    ...handlers
  });
}

function buyerOrderCard(page,order) {
  return page.locator("[data-gs-franchise-orders-fixture] [data-order-list] > section").filter({
    has:page.getByText(order,{exact:true})
  });
}

async function fulfil(context) {
  const orderArgs = args => assert.equal(args.p_order_id,fixture.order);
  const staff = (role,route,token,handlers) => open(context,"franchise_pickup",route,token,{
    read_franchise_sandbox_pickup_work: args => {
      orderArgs(args);
      assert.equal(args.p_workspace,role);
    },
    list_franchise_sandbox_return_work: args => assert.equal(args.p_workspace,role),
    ...handlers
  });
  const seller = await staff("SELLER","/workspace/seller/orders",fixture.sellerToken,{
    pack_franchise_sandbox_pickup: orderArgs,
    approve_franchise_sandbox_return: orderArgs
  });
  const counter = await staff("COUNTER","/workspace/franchise/operations",fixture.counterToken,{
    handover_franchise_sandbox_pickup: args => {
      orderArgs(args);
      assert.ok([fixture.pickupProof,"0".repeat(64)].includes(args.p_proof_sha256),"Only this test order's proof inputs are permitted");
    },
    receive_franchise_sandbox_return: args => {
      orderArgs(args);
      assert.equal(args.p_quantity,1);
    }
  });
  async function work(page) {
    const panel = page.locator("[data-franchise-pickup-work]");
    await panel.getByLabel("पिकअप ऑर्डर कोड").fill(fixture.order);
    await panel.getByRole("button",{name:"पिकअप ऑर्डर देखें"}).press("Enter");
    return panel;
  }
  const sellerWork = await work(seller);
  await sellerWork.getByRole("button",{name:"पैकिंग दर्ज करें"}).press("Enter");
  await expect(sellerWork.getByText(/सामान तैयार/)).toBeVisible();
  const counterWork = await work(counter);
  await counterWork.getByLabel("सामान सौंपने का परीक्षण प्रमाण").fill("0".repeat(64));
  await counterWork.getByRole("button",{name:"सामान सौंपना दर्ज करें"}).press("Enter");
  await expect(counterWork.getByText("इस ऑर्डर की अनुमति या परीक्षण प्रमाण जाँचें।")).toBeVisible();
  await work(counter);
  await expect(counterWork.getByText(/सामान तैयार/)).toBeVisible();
  await counterWork.getByLabel("सामान सौंपने का परीक्षण प्रमाण").fill(fixture.pickupProof);
  await counterWork.getByRole("button",{name:"सामान सौंपना दर्ज करें"}).press("Enter");
  await expect(counterWork.getByText(/सामान सौंपा गया/)).toBeVisible();

  let returnId;
  const buyer = await buyerOrders(context,{
    read_my_franchise_sandbox_return: orderArgs,
    request_my_franchise_sandbox_return: args => {
      orderArgs(args);
      assert.equal(args.p_quantity,1);
      returnId = args.p_return_id;
    }
  });
  const buyerCard = buyerOrderCard(buyer,fixture.order);
  await buyerCard.getByRole("button",{name:"वापसी देखें"}).press("Enter");
  await buyerCard.getByLabel("वापसी की मात्रा").fill("1");
  await buyerCard.getByLabel("वापसी का कारण").fill("Synthetic reviewed listing partial return");
  await buyerCard.getByRole("button",{name:"परीक्षण वापसी माँगें"}).press("Enter");
  await expect(buyerCard.getByRole("heading",{name:"अनुरोध दर्ज"})).toBeVisible();
  assert.match(returnId,/^[0-9a-f-]{36}$/);

  for (const page of [seller,counter]) {
    await page.locator("[data-gs-franchise-return-work]").getByRole("button",{name:"वापसी सूची फिर देखें"}).press("Enter");
    const item = page.locator("[data-return-list] > section").filter({has:page.getByText(returnId,{exact:true})});
    if (page === seller) {
      await item.getByRole("button",{name:"परीक्षण वापसी स्वीकार करें"}).press("Enter");
      await expect(item.getByText("वापसी स्वीकृत",{exact:true})).toBeVisible();
    } else {
      await item.getByLabel("मिली मात्रा").fill("1");
      await item.getByLabel("परीक्षण प्रमाण का हैश").fill(fixture.returnEvidence);
      await item.getByRole("button",{name:"परीक्षण वापसी दर्ज करें"}).press("Enter");
      await expect(item.getByText("केंद्र पर वापसी दर्ज",{exact:true})).toBeVisible();
    }
  }
  await buyer.reload();
  await buyerCard.getByRole("button",{name:"वापसी देखें"}).press("Enter");
  await expect(buyerCard.getByRole("heading",{name:"केंद्र पर वापसी दर्ज"})).toBeVisible();
  console.log("PASS: restored Chromium packs, hands over and receives a partial return on the same reviewed order");
}

async function reconcile(context) {
  const accountant = await open(context,"pickup_finance","/workspace/ops/finance",fixture.financeToken,{
    list_sandbox_pickup_finance_review: args => assert.equal(args.p_limit,10)
  });
  await accountant.locator("[data-gs-pickup-finance]").getByLabel("ऑर्डर की दिशा").selectOption("CITY_FRANCHISE");
  const card = accountant.locator("[data-pickup-finance-entries] > section").filter({
    has:accountant.getByText(fixture.order,{exact:true})
  });
  const renderMinor = value => new Intl.NumberFormat("hi-IN",{style:"currency",currency:"INR"}).format(value/100);
  await expect(card.getByText("हिसाब मिला",{exact:true})).toBeVisible();
  for (const [label,amount] of [["दर्ज भुगतान",fixture.captured],["लौटाई रकम",fixture.refunded],
                                 ["खाते में शेष रकम",fixture.net],["स्टेटमेंट की रकम",fixture.net]]) {
    await expect(card.locator("dt",{hasText:label}).locator("+ dd")).toHaveText(renderMinor(amount));
  }
  console.log("PASS: restored Chromium Finance matches the same reviewed order capture, partial refund and statement");
}

async function main() {
  const executablePath = process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(executablePath ? {executablePath} : {});
  try {
    const context = await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844}});
    if (fixture.phase === "fulfil") return await fulfil(context);
    if (fixture.phase === "finance") return await reconcile(context);
    const operator = await open(context,"listing_queue","/workspace/ops/verification",fixture.operatorToken,{
      list_my_listing_draft_sites: args => assert.equal(args.p_capability,"REVIEWER"),
      approve_franchise_reviewed_listing: args => assert.deepEqual(args,fixture.approval)
    });
    const link = operator.locator("[data-gs-franchise-listing-handoff]");
    await link.getByLabel("समीक्षित ड्राफ़्ट कोड").fill(fixture.approval.p_draft_id);
    await link.getByLabel("समीक्षित संस्करण").fill(String(fixture.approval.p_revision));
    await link.getByLabel("मौजूदा ऑफ़र कोड").fill(fixture.approval.p_listing_id);
    await link.getByLabel("जाँचे गए SKU का कोड").fill(fixture.approval.p_reviewed_sku_id);
    await link.getByLabel("पिकअप केंद्र की मंज़ूरी का कोड").fill(fixture.approval.p_pickup_approval_id);
    const approvedTerms = link.getByLabel("मैंने समीक्षा, SKU और केंद्र की मंज़ूरी मिलाई है।");
    await expect(approvedTerms).not.toBeChecked();
    await approvedTerms.check();
    await link.getByRole("button",{name:"परीक्षण लिस्टिंग जोड़ें"}).press("Enter");
    await expect(link.getByText(new RegExp(fixture.handoff))).toBeVisible();

    let selectedIndex = null;
    let orderId;
    const buyer = await open(context,"franchise_pickup","/workspace/customer/cart",fixture.buyerToken,{
      session: () => {},
      list_my_reviewed_franchise_pickups: args => assert.deepEqual(args,{p_handoff_id:fixture.handoff,p_quantity:fixture.quantity}),
      read_my_reviewed_franchise_pickup: args => {
        assert.equal(args.p_handoff_id,fixture.handoff);
        assert.equal(args.p_quantity,fixture.quantity);
        selectedIndex = args.p_slot_id;
      },
      submit_my_reviewed_franchise_pickup: args => {
        assert.equal(args.p_handoff_id,fixture.handoff);
        assert.equal(args.p_reviewed_quote.pickup_slot_id,selectedIndex);
        assert.equal(args.p_reviewed_quote.listing_id,fixture.approval.p_listing_id);
        assert.equal(args.p_reviewed_quote.product_sku_id,fixture.approval.p_reviewed_sku_id);
        assert.equal(args.p_reviewed_quote.grand_total,fixture.grandTotal);
        assert.equal(args.p_confirmed,true);
      }
    });
    const panel = buyer.locator("[data-gs-franchise-pickup-fixture]");
    await panel.getByLabel("स्वीकृत लिस्टिंग का कोड").fill(fixture.handoff);
    await panel.getByLabel("कितने चाहिए").fill(String(fixture.quantity));
    await panel.getByRole("button",{name:"केंद्र और समय देखें"}).press("Enter");
    const options = panel.getByLabel("सामान, केंद्र और समय");
    await expect(options.getByRole("option").filter({hasText:fixture.item}).first()).toBeAttached();
    await options.selectOption({index:fixture.slotIndex + 1});
    await panel.getByRole("button",{name:"पूरी रकम देखें"}).press("Enter");
    await expect(panel.getByRole("heading",{name:"परीक्षण ऑर्डर की समीक्षा"})).toBeFocused();
    assert.equal(selectedIndex,fixture.slot);
    await expect(panel.getByText(fixture.pickupSite,{exact:true})).toBeVisible();
    const terms = panel.getByLabel("मैंने केंद्र, समय और पूरी रकम देख ली है।");
    await expect(terms).not.toBeChecked();
    await terms.check();
    await panel.getByRole("button",{name:"परीक्षण ऑर्डर दर्ज करें"}).press("Enter");
    await expect(panel.getByRole("status")).toContainText("परीक्षण ऑर्डर दर्ज हुआ");
    orderId = (await panel.getByRole("status").innerText()).match(/[0-9a-f-]{36}/)?.[0];
    assert.ok(orderId);
    let paymentStarts = 0;
    let orderReads = 0;
    const orders = await buyerOrders(context,{
      list_my_franchise_sandbox_pickup_orders: args => {
        assert.equal(args.p_limit,10);
        orderReads++;
      },
      start_my_franchise_sandbox_payment: args => {
        assert.equal(args.p_order_id,orderId);
        paymentStarts++;
      }
    });
    const orderCard = buyerOrderCard(orders,orderId);
    const startPayment = orderCard.getByRole("button",{name:"परीक्षण भुगतान शुरू करें"});
    await startPayment.press("Enter");
    await expect(orders.locator("[data-gs-franchise-orders-fixture]").getByRole("status")).toContainText(
      "परीक्षण भुगतान की प्रक्रिया शुरू हो चुकी है। इसकी पुष्टि बाकी है।"
    );
    await expect(orderCard.getByText("परीक्षण भुगतान लंबित",{exact:true})).toBeVisible();
    await expect(startPayment).toHaveCount(0);
    assert.equal(paymentStarts,1);
    assert.equal(orderReads,2);
    console.log("PASS: restored Chromium follows the independently reviewed maker SKU to its exact city pickup order and initiates sandbox payment");
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
