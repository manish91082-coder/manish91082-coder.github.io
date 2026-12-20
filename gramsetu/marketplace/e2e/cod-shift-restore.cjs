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
const fixture = JSON.parse(process.env.GRAMSETU_COD_SHIFT_BROWSER_FIXTURE);
const indiaTime = value => new Date(Date.parse(value)+330*60*1000).toISOString().slice(0,19).replace(/:00$/, "");

async function open(browser, actor, view, allowed) {
  const context = await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844}});
  const page = await context.newPage();
  await page.route("**/*",async route => {
    const url = new URL(route.request().url());
    if (url.origin !== base.origin) return route.abort();
    const prefix = base.pathname + "__cod_shift_fixture__/";
    if (!url.pathname.startsWith(prefix)) return route.continue();
    const name = url.pathname.slice(prefix.length);
    assert.ok(allowed.includes(name));
    async function forward() {
      return fetch(new URL("rpc/"+name,gateway),{
        method:"POST",headers:{"Content-Profile":"marketplace","Content-Type":"application/json",Authorization:"Bearer "+actor},
        body:route.request().postData(),redirect:"error",signal:AbortSignal.timeout(10000)
      });
    }
    const [response,replay] = await Promise.all([forward(), name === "close_sandbox_cod_shift" ? forward() : null]);
    const body = await response.text();
    if (replay) {
      assert.equal(response.status,200);
      assert.equal(replay.status,200);
      assert.equal(await replay.text(),body);
      return route.abort("failed");
    }
    return route.fulfill({status:response.status,contentType:"application/json",body});
  });
  await page.goto(new URL("?gs_cod_shift=fixture#/workspace/"+view,base).href);
  return page.locator("[data-gs-cod-shift]");
}

async function run() {
  const executablePath = process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(executablePath ? {executablePath} : {});
  try {
    const operator = await open(browser,fixture.operator,"partner/tasks",
      ["preview_sandbox_cod_shift","close_sandbox_cod_shift","read_sandbox_cod_shift"]);
    await operator.getByLabel("डिलीवरी पार्टनर कोड").fill(fixture.partner);
    await operator.getByLabel("शिफ्ट शुरू (भारत का समय)").fill(indiaTime(fixture.starts));
    await operator.getByLabel("शिफ्ट खत्म (भारत का समय)").fill(indiaTime(fixture.ends));
    await operator.getByRole("button",{name:"दर्ज रसीदों का हिसाब देखें"}).press("Enter");
    await expect(operator.locator("[data-cod-shift-totals]")).toContainText("₹48.00");
    await expect(operator.locator("[data-cod-shift-totals]")).toContainText("₹37.00");
    await operator.getByLabel("गिना हुआ नकद (₹)").fill("38.50");
    await operator.getByRole("checkbox").check();
    await operator.getByRole("button",{name:"शिफ्ट बंद करें"}).press("Enter");
    await expect(operator.getByRole("status")).toHaveText("अंतर का कारण दर्ज करें।");
    await operator.getByLabel("अंतर का कारण").fill("Synthetic cash count variance");
    await operator.getByRole("button",{name:"शिफ्ट बंद करें"}).press("Enter");
    await expect(operator.getByRole("status")).toContainText("पुष्टि का जवाब नहीं मिला");
    const shift = await operator.getByLabel("बंद शिफ्ट कोड").inputValue();
    assert.match(shift,/^[0-9a-f-]{36}$/);
    await operator.getByRole("button",{name:"बंद शिफ्ट देखें"}).press("Enter");
    await expect(operator.getByRole("status")).toHaveText("शिफ्ट बंद है। नकद के अंतर की समीक्षा बाकी है।");
    await operator.page().evaluate(() => { location.hash = "#/workspace/ops/finance"; });
    await expect(operator).toHaveAttribute("data-gs-cod-shift","ops");
    await expect(operator.locator("[data-cod-shift-close]")).toHaveCount(0);
    await expect(operator.locator("[data-cod-shift-totals]")).toBeEmpty();
    const finance = await open(browser,fixture.finance,"ops/finance",["read_sandbox_cod_shift"]);
    await finance.getByLabel("बंद शिफ्ट कोड").fill(shift);
    await finance.getByRole("button",{name:"बंद शिफ्ट देखें"}).press("Enter");
    await expect(finance.locator("[data-cod-shift-totals]")).toContainText("₹38.50");
    await expect(finance.locator("[data-cod-shift-totals]")).toContainText("-₹9.50");
    await expect(finance.getByRole("status")).toContainText("समीक्षा बाकी है");
    await finance.page().reload({waitUntil:"networkidle"});
    await finance.getByLabel("बंद शिफ्ट कोड").fill(shift);
    await finance.getByRole("button",{name:"बंद शिफ्ट देखें"}).press("Enter");
    await expect(finance.locator("[data-cod-shift-totals]")).toContainText("Synthetic cash count variance");
    console.log("PASS: restored Chromium closes a synthetic COD shift once, recovers after a lost response, exposes the variance to Finance and reloads it");
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
