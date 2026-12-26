const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { chromium } = require("playwright");
const { getJobIdentity, origin, sourceSha, marketplace } = require("./city-preview-oidc-smoke.cjs");

const authHash = "d3c1d11ffa79531e610cb74fc9d13a3460b8e342fbf59d27d8d83cb6751219a9";
const dataHash = "bada99b048e1351f80e8e624c417deb79622d9dd91fc2ae10ab1c6f09b7958c5";
const assetOrigins = new Set(["https://esm.sh", "https://fonts.googleapis.com", "https://fonts.gstatic.com"]);
const authReads = new Set(["get-session", "token", "token/anonymous"]);
const dataReads = new Set(["read_my_franchise_p0_buyer", "list_my_franchise_p0_orders"]);
const receiptRead = "read_my_franchise_p0_receipt";
const orderPattern = /^f7d97841(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const loginRoute = "#/apply/producer";
const ordersRoute = "#/workspace/customer/orders";
const requiredBindings = [
  "CITY_QA_AUTH_URL", "CITY_QA_DATA_URL",
  "CITY_QA_BUYER_EMAIL", "CITY_QA_BUYER_PASSWORD",
  "CITY_QA_OTHER_BUYER_EMAIL", "CITY_QA_OTHER_BUYER_PASSWORD"
];

function readActors(env) {
  const account = prefix => ({
    email: env[`${prefix}_EMAIL`],
    password: env[`${prefix}_PASSWORD`]
  });
  const actors = [account("CITY_QA_BUYER"), account("CITY_QA_OTHER_BUYER")];
  assert(actors.every(({ email, password }) =>
    /^[^@\s]+@example\.test$/iu.test(email ?? "") && typeof password === "string" && password.length >= 10));
  assert.notEqual(actors[0].email.toLowerCase(), actors[1].email.toLowerCase());
  return actors;
}

function readEndpoints(env) {
  const exact = (value, expected) => {
    assert(typeof value === "string" && createHash("sha256").update(value).digest("hex") === expected);
    return value;
  };
  return { auth: exact(env.CITY_QA_AUTH_URL, authHash), data: exact(env.CITY_QA_DATA_URL, dataHash) };
}

function endpoint(url, root) {
  const base = new URL(root);
  const prefix = base.pathname + "/";
  return url.origin === base.origin && url.pathname.startsWith(prefix)
    ? url.pathname.slice(prefix.length) : null;
}

function classify(request, actor, state, { auth, data }) {
  const url = new URL(request.url());
  const method = request.method();
  const safeMethod = method === "GET" || method === "HEAD";
  if (url.origin === origin) return safeMethod && url.pathname.startsWith(marketplace) ? "preview" : "deny";
  if (assetOrigins.has(url.origin)) return safeMethod ? "public asset" : "deny";
  const authPath = endpoint(url, auth);
  if (authPath !== null) {
    if (authReads.has(authPath) && (safeMethod || method === "OPTIONS")) return "auth";
    if (authPath === "sign-out" && (method === "POST" || method === "OPTIONS")) return "auth";
    if (authPath === "sign-in/email") {
      if (method === "OPTIONS") return "auth";
      if (method !== "POST") return "deny";
      const body = request.postDataJSON();
      if (body?.email === actor.email && body?.password === actor.password) return "auth";
    }
    return "deny";
  }
  const dataPath = endpoint(url, data);
  if (dataPath?.startsWith("rpc/")) {
    const name = dataPath.slice(4);
    if (dataReads.has(name) && (method === "POST" || method === "OPTIONS")) return "data";
    if (name === receiptRead && orderPattern.test(state.orderId ?? "") &&
      (method === "OPTIONS" || method === "POST" && request.postDataJSON()?.p_order_id === state.orderId)) return "data";
  }
  return "deny";
}

function waitRpc(page, data, name) {
  return page.waitForResponse(response =>
    endpoint(new URL(response.url()), data) === "rpc/" + name && response.request().method() === "POST",
  { timeout: 16000 });
}

function loginSession(page) {
  return page.locator("[data-gs-staging-session]");
}

function receiptOrders(page) {
  return page.locator("[data-gs-franchise-orders-fixture]");
}

async function openOrders(page, data, name) {
  const [response] = await Promise.all([waitRpc(page, data, name), page.goto(origin + marketplace + ordersRoute)]);
  assert(response.ok());
}

async function openReceipt(page, state, data) {
  const orders = receiptOrders(page);
  const match = orders.getByText(orderPattern, { exact: true });
  await match.waitFor({ state: "visible" });
  assert.equal(await match.count(), 1);
  const id = (await match.innerText()).trim();
  assert(orderPattern.test(id) && (!state.orderId || state.orderId === id));
  state.orderId = id;
  const card = orders.locator("[data-order-list] > section").filter({
    has: page.getByText(id, { exact: true })
  });
  const control = card.getByRole("button", { name: "परीक्षण रसीद देखें", exact: true });
  const [response] = await Promise.all([waitRpc(page, data, receiptRead), control.click()]);
  assert(response.ok());
  const proof = await response.json();
  assert(proof?.order_id === id && proof.status === "DELIVERED" &&
    proof.currency === "INR" && proof.quantity === 2 && Number(proof.grand_total) === 75 &&
    proof.pack?.sku_code === "P0-VILLAGE-BAG");
  const visible = card.getByRole("region", { name: "शहर पिकअप की परीक्षण रसीद", exact: true });
  await visible.getByText("परीक्षण रसीद / वैध प्राधिकरण नहीं", { exact: true }).waitFor();
  assert((await visible.innerText()).includes(id));
}

async function installRoutes(context, actor, state, identity, endpoints) {
  await context.route("**/*", async route => {
    try {
      const request = route.request();
      const kind = classify(request, actor, state, endpoints);
      if (kind === "deny") {
        const url = new URL(request.url());
        // An unrequested Neon call is a scope failure even if the browser recovered.
        if (url.hostname.endsWith(".neon.tech") || !["GET", "HEAD"].includes(request.method())) {
          state.scopeFailure = true;
        }
        await route.abort();
        return;
      }
      if (kind === "public asset") {
        await route.continue();
        return;
      }
      const upstream = await route.fetch({
        ...(kind === "preview" && { headers: { ...request.headers(), "x-vercel-trusted-oidc-idp-token": identity } }),
        maxRedirects: 0,
        timeout: 15000
      });
      if (upstream.status() >= 300 && upstream.status() < 400) {
        state.scopeFailure = true;
        await route.abort();
        return;
      }
      await route.fulfill({ response: upstream });
    } catch {
      await route.abort().catch(() => {});
    }
  });
}

async function checkActor(browser, actor, state, identity, endpoints, step) {
  const { auth, data } = endpoints;
  const context = await browser.newContext({ serviceWorkers: "block" });
  let page;
  let signedIn = false;
  try {
    await installRoutes(context, actor, state, identity, endpoints);
    page = await context.newPage();
    page.setDefaultTimeout(15000);
    step("managed test-account sign-in");
    await page.goto(origin + marketplace + loginRoute);
    const login = page.locator("[data-gs-staging-login]");
    await login.waitFor({ state: "visible" });
    assert.equal(await page.locator("[data-gs-staging-signup]").count(), 0);
    await login.locator("[name=email]").fill(actor.email);
    await login.locator("[name=password]").fill(actor.password);
    await login.getByRole("button", { name: "Login", exact: true }).click();
    await loginSession(page).filter({ hasText: actor.email }).waitFor({ state: "visible" });
    signedIn = true;

    if (state.owner) {
      step("buyer receipt before and after reload");
      await openOrders(page, data, "list_my_franchise_p0_orders");
      await openReceipt(page, state, data);
      const [response] = await Promise.all([waitRpc(page, data, "list_my_franchise_p0_orders"), page.reload()]);
      assert(response.ok());
      await openReceipt(page, state, data);
    } else {
      step("other buyer isolation");
      await openOrders(page, data, "read_my_franchise_p0_buyer");
      const panel = receiptOrders(page);
      const empty = panel.getByText(/इस खाते में कोई परीक्षण ऑर्डर नहीं है|पहले परीक्षण खरीदार पंजीकरण करें/u);
      const ownOrder = panel.locator("[data-order-list] > section").first();
      await empty.or(ownOrder).waitFor({ state: "visible" });
      assert.equal(await panel.getByText(orderPattern, { exact: true }).count(), 0);
      // The unrelated browser has no receipt button. Exercise the same read through its native SDK and observe the actual response.
      const [response] = await Promise.all([
        waitRpc(page, data, receiptRead),
        page.evaluate(async orderId => {
          const { callHostedP0Rpc } = await import("./backend.js");
          await callHostedP0Rpc("read_my_franchise_p0_receipt", { p_order_id: orderId });
        }, state.orderId)
      ]);
      assert(response.ok() && await response.json() === null);
    }
  } finally {
    try {
      if (signedIn) {
        await page.goto(origin + marketplace + loginRoute);
        const session = loginSession(page);
        await session.filter({ hasText: actor.email }).waitFor({ state: "visible" });
        const [signout] = await Promise.all([
          page.waitForResponse(response =>
            endpoint(new URL(response.url()), auth) === "sign-out" && response.request().method() === "POST",
          { timeout: 16000 }),
          page.locator("[data-gs-staging-signout]").click()
        ]);
        assert(signout.ok());
        const signedOut = session.filter({ hasText: /^अभी sign in नहीं है$/u });
        await signedOut.waitFor({ state: "visible" });
        await page.reload();
        await signedOut.waitFor({ state: "visible" });
        await page.goto(origin + marketplace + ordersRoute);
        const orders = receiptOrders(page);
        await orders.getByText("परीक्षण ग्राहक खाते से साइन इन करें।", { exact: true }).waitFor();
        assert.equal(await orders.getByText(orderPattern, { exact: true }).count(), 0);
      }
    } finally {
      try {
        await context.unrouteAll({ behavior: "wait" });
      } finally {
        await context.close();
      }
    }
  }
  assert(!state.scopeFailure);
}

async function replay() {
  const missing = requiredBindings.filter(name => !process.env[name]?.trim());
  if (missing.length) {
    console.error(`Missing protected City QA bindings: ${missing.join(", ")}.`);
    process.exitCode = 1;
    return;
  }
  let stage = "protected QA environment credentials";
  let browser;
  try {
    const [buyer, other] = readActors(process.env);
    const endpoints = readEndpoints(process.env);
    stage = "exact Vercel build gate";
    const identity = await getJobIdentity();
    const metadata = await fetch(origin + marketplace + "city-tester-build.json", {
      headers: { "x-vercel-trusted-oidc-idp-token": identity },
      redirect: "error",
      signal: AbortSignal.timeout(15000)
    });
    assert(metadata.ok);
    const build = await metadata.json();
    assert(build.sourceSha === sourceSha && build.origin === origin && build.enrolment === "managed");
    browser = await chromium.launch();
    const updateStage = next => { stage = next; };
    const ownerState = { owner: true };
    await checkActor(browser, buyer, ownerState, identity, endpoints, updateStage);
    await checkActor(browser, other, { owner: false, orderId: ownerState.orderId }, identity, endpoints, updateStage);
    console.log(`PASS: ${sourceSha}, existing receipt f7d97841 reopens after reload; separate buyer denied and both signed out. No commerce writes.`);
  } catch {
    console.error(`Protected City receipt replay did not complete at: ${stage}.`);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
  }
}

module.exports = { classify, readActors, readEndpoints };

if (require.main === module) {
  replay().catch(() => {
    console.error("Protected City receipt replay did not complete.");
    process.exitCode = 1;
  });
}
