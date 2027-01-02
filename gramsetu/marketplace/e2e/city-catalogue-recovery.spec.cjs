const {test,expect}=require("@playwright/test");

test("City catalogue read recovery is explicit, bounded and does not expose provider details",async({page,baseURL})=>{
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL),"Loopback fixture only");
  const item={handoff_id:"00000000-0000-4000-8000-000000000341",sku_code:"QA-PACK",product_name:"परीक्षण पैक",
    division:"village-origin",pickup_site:"शहर परीक्षण केंद्र",net_quantity:200,quantity_unit:"g",unit_price:40,variants:[]};
  const calls=[]; const warnings=[]; const visibleDiagnostics=[]; let phase="transport";
  page.on("console",message=>{if(message.type()==="warning"&&message.text().startsWith("GramSetu City catalogue read failed")){
    warnings.push(message.args()[1].jsonValue()); visibleDiagnostics.push(message.args()[0].jsonValue());
  }});
  await page.route("**/__franchise_pickup_fixture__/*",async route=>{
    const method=new URL(route.request().url()).pathname.split("/").pop();
    calls.push(method);
    expect(method).toBe("list_franchise_p0_catalogue");
    expect(route.request().postDataJSON()).toEqual({});
    if(phase==="transport")return route.fulfill({status:503,json:{code:"FAKESECRET",message:"PRIVATE_PROVIDER_DETAIL"}});
    if(phase==="malformed")return route.fulfill({json:{malformed:true}});
    return route.fulfill({json:[item]});
  });
  await page.goto("./?gs_p0_city=fixture#/",{waitUntil:"networkidle"});
  const panel=page.locator("[data-p0-catalogue]");
  const retry=panel.getByRole("button",{name:"नमूने फिर खोलें"});
  await expect(retry).toBeVisible();
  const initialCalls=calls.length;
  const initialWarnings=warnings.length;
  expect(initialCalls).toBeGreaterThanOrEqual(1);
  await expect(panel).toContainText("परीक्षण नमूने नहीं खुले");
  phase="malformed";
  await retry.click();
  await expect(retry).toBeVisible();
  expect(calls).toHaveLength(initialCalls+1);
  phase="success";
  await retry.click();
  await expect(panel.getByRole("heading",{name:item.product_name,exact:true})).toBeVisible();
  await expect(retry).toBeHidden();
  expect(calls).toHaveLength(initialCalls+2);
  expect(warnings).toHaveLength(initialWarnings+1);
  const data=await Promise.all(warnings);
  expect(data[initialWarnings-1]).toEqual({stage:"rpc",code:"UNKNOWN",status:503,attempt:1});
  expect(data[initialWarnings]).toEqual({stage:"response",code:"UNKNOWN",status:null,attempt:2});
  const visible=await Promise.all(visibleDiagnostics);
  expect(visible[initialWarnings-1]).toBe('GramSetu City catalogue read failed {"stage":"rpc","code":"UNKNOWN","status":503,"attempt":1}');
  expect(visible[initialWarnings]).toBe('GramSetu City catalogue read failed {"stage":"response","code":"UNKNOWN","status":null,"attempt":2}');
  expect(JSON.stringify([data,visible])).not.toMatch(/PRIVATE_PROVIDER_DETAIL|FAKESECRET/);
  expect(await page.evaluate(()=>sessionStorage.getItem("gramsetu.p0.test-bag"))).toBeNull();
});

test("City catalogue retry budget is exhausted without automatic retries",async({page,baseURL})=>{
  test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL),"Loopback fixture only");
  let calls=0;
  await page.route("**/__franchise_pickup_fixture__/*",route=>{
    expect(new URL(route.request().url()).pathname.split("/").pop()).toBe("list_franchise_p0_catalogue");
    calls++;
    return route.fulfill({status:503,json:{code:"57014"}});
  });
  await page.goto("./?gs_p0_city=fixture#/",{waitUntil:"networkidle"});
  const panel=page.locator("[data-p0-catalogue]");
  const retry=panel.getByRole("button",{name:"नमूने फिर खोलें"});
  await expect(retry).toBeVisible();
  const initialCalls=calls;
  await retry.click();
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(panel).toContainText("कुछ देर बाद पेज फिर खोलें");
  await expect(retry).toBeHidden();
  expect(calls).toBe(initialCalls+2);
});

for (const [path, result] of [
  ["search?q=Indore", ".product-card"],
  ["search?q=zzzz-no-match", ".empty-state"],
  ["product/MP-0001", "[data-gs-action=cart-add-reference]"],
  ["browse/local-food", ".product-card"],
  ["district?name=Ujjain", ".product-card"],
  ["districts", "[data-directory-district=Ujjain]"],
  ["search?q=invalid", "[data-testid=catalogue-recovery-panel]"],
  ["search?q=offline", "[data-testid=catalogue-recovery-panel]"]
]) test("catalogue arrival on " + path, async ({page,baseURL}) => {
  test.skip(!/^http:\/\/(localhost|127\.0\.0\.1):/.test(baseURL), "Loopback only");
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route("**/catalogue-v0.5.json", async route => {
    await gate;
    if (path.endsWith("invalid")) {
      const data = await (await route.fetch()).json();
      data.district_directory[0] = null;
      return route.fulfill({json:data});
    }
    return path.endsWith("offline") ? route.abort("internetdisconnected") : route.continue();
  });
  await page.goto("./#/" + path, {waitUntil:"domcontentloaded"});
  const input = page.locator("#global-search");
  await input.fill("Ujjain");
  await input.press("ArrowLeft");
  const main = page.locator("#app-main");
  expect.soft(await main.innerText()).toContain("कैटलॉग खुल रहा है");
  expect.soft(await main.locator(".empty-state,.catalogue-range").count()).toBe(0);
  release();
  await expect(main.locator(result).first()).toBeVisible();
  expect.soft(await input.evaluate(el => [el.value,el===document.activeElement,el.selectionStart])).toEqual(["Ujjain",true,5]);
  if (path==="search?q=Indore") {
    await input.press("Enter");
    await expect(page).toHaveURL(/#\/search\?q=Ujjain$/);
    await expect(main.locator("#search-page-form input")).toHaveValue("Ujjain");
  }
});

test("catalogue arrival leaves a direct delivery application link in the legacy directory", async ({page}) => {
  await page.goto("./");
  await page.goto("./#/workspaces");
  await page.locator('#app-main a[href="#/apply/delivery"]').click();
  await expect(page).toHaveURL(/#\/apply\/delivery$/);
  await expect(page.locator("#app-main")).toContainText("डिलीवरी पार्टनर");
});
