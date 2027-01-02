const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createInterface } = require("node:readline");
const { chromium } = require("playwright");
const { expect } = require("@playwright/test");

// Private pipe, not a public server endpoint; only the disposable DB harness supplies session tokens.
const base = new URL(process.env.GRAMSETU_POS_BROWSER_FRONTEND);
assert.equal(base.protocol,"http:");
assert.equal(base.hostname,"127.0.0.1");
assert.ok(base.port && !base.username && !base.password && !base.search && !base.hash);
assert.equal(base.pathname,"/gramsetu/marketplace/");
const fixture = JSON.parse(process.env.GRAMSETU_POS_BROWSER_FIXTURE);
const prefix = base.pathname+"__city_pos_fixture__/";
const methods = new Set(["session","enroll_city_pos_test_terminal","list_my_city_pos_test_allotments","replay_city_pos_test_receipt"]);
const input = createInterface({input:process.stdin});
const pending = new Map();
input.on("line", line=>{
  const response=JSON.parse(line), deliver=pending.get(response.id);
  assert.ok(deliver,"Unexpected private test transport reply");
  pending.delete(response.id);
  deliver(response);
});
function request(token, method, args={}) {
  assert.ok(methods.has(method));
  const id=randomUUID();
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(id); reject(Error("Disposable DB pipe timed out"));},10000);
    pending.set(id,response=>{clearTimeout(timer); resolve(response);});
    process.stdout.write(JSON.stringify({id,token,method,args})+"\n");
  });
}
const panel = page=>page.locator("[data-gs-city-pos-fixture]");
let interrupted=false;
async function install(context,token,{dropResponse=false}={}) {
  await context.route("**/*",async route=>{
    const url=new URL(route.request().url());
    if (url.origin!==base.origin) return route.abort();
    if (!url.pathname.startsWith(prefix)) return route.continue();
    const name=url.pathname.slice(prefix.length);
    assert.ok(methods.has(name),name);
    const args=route.request().postDataJSON();
    const reply=await request(token,name,args);
    // Deliberately lose the response only AFTER real PostgreSQL accepted the receipt.
    if(dropResponse && name==="replay_city_pos_test_receipt" && reply.status===200 && !interrupted){
      interrupted=true;
      return route.abort("failed");
    }
    return route.fulfill({status:reply.status,json:reply.value});
  });
}
async function open(context,role="seller/inventory") {
  const page=await context.newPage(), url=new URL(base);
  url.search="gs_city_pos=fixture";
  url.hash="/workspace/"+role;
  await page.goto(url.href);
  return page;
}
async function enroll(page) {
  const p=panel(page);
  await expect(p.getByRole("status")).toContainText("पहली स्थानीय कतार चालू करना बाकी");
  await expect(p.locator("[data-pos-private]")).toBeHidden();
  await p.getByRole("button",{name:"नई परीक्षण कतार चालू करें"}).click();
  await expect(p.getByRole("status")).toContainText("आवंटन मिला");
}
async function raw(page,name,payload) {
  return page.evaluate(async ({path,payload})=>{
    const response=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
    return response.status;
  },{path:prefix+name,payload});
}

async function run() {
  const browser=await chromium.launch(process.env.GRAMSETU_POS_CHROMIUM ? {
    executablePath:process.env.GRAMSETU_POS_CHROMIUM,args:["--no-sandbox"]
  } : {});
  try {
    const seller=await browser.newContext({serviceWorkers:"block",viewport:{width:1365,height:900}});
    await install(seller,fixture.tokens.sellerA,{dropResponse:true});
    const pageA=await open(seller);
    await enroll(pageA);
    const pageB=await open(seller), a=panel(pageA), b=panel(pageB);
    for(const p of [a,b]) {
      await expect(p.getByRole("status")).toContainText("आवंटन मिला");
      await expect(p.locator("select")).toHaveValue(fixture.allocation);
    }
    await seller.setOffline(true);
    await Promise.all([a.getByRole("button",{name:"परीक्षण रसीद स्थानीय कतार में रखें"}).click(),
      b.getByRole("button",{name:"परीक्षण रसीद स्थानीय कतार में रखें"}).click()]);
    await expect.poll(async()=>[await a.getByRole("status").innerText(),await b.getByRole("status").innerText()]
      .filter(s=>s.includes("स्थानीय कतार में रसीद रखी")).length).toBe(1);
    await expect.poll(async()=>[await a.getByRole("status").innerText(),await b.getByRole("status").innerText()]
      .filter(s=>s.includes("स्टॉक पर्याप्त नहीं")).length).toBe(1);
    await seller.setOffline(false);
    await pageA.reload();
    await expect(a.getByText("स्थानीय कतार; सर्वर पुष्टि बाकी")).toBeVisible();
    await expect(a.getByRole("button",{name:"परीक्षण रसीद स्थानीय कतार में रखें"})).toBeDisabled();
    await a.getByRole("button",{name:"सर्वर से रसीद मिलाएँ"}).click();
    await expect(a.getByRole("status")).toContainText("सर्वर पुष्टि बाकी है");
    await a.getByRole("button",{name:"सर्वर से रसीद मिलाएँ"}).click();
    await expect(a.getByText("परीक्षण सर्वर ने मिलाया")).toBeVisible();
    assert.equal(interrupted,true);
    const wrongTerminal=await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844}});
    await install(wrongTerminal,fixture.tokens.sellerB);
    const terminalPage=await open(wrongTerminal), terminalPanel=panel(terminalPage);
    await enroll(terminalPage);
    await expect(terminalPanel.getByRole("status")).toContainText("आवंटन मिला");
    await expect(terminalPanel.locator("[data-pos-balance]")).toContainText("कोई पात्र आवंटन नहीं");
    const fakeReceipt={p_receipt:randomUUID(),p_allotment:fixture.allocation,p_quantity:1};
    assert.equal(await raw(terminalPage,"replay_city_pos_test_receipt",fakeReceipt),403,"Foreign terminal must be rejected by DB");
    assert.equal(await raw(pageA,"replay_city_pos_test_receipt",{...fakeReceipt,p_operator:randomUUID()}),400,
      "Caller cannot supply operator");
    assert.equal(await raw(pageA,"replay_city_pos_test_receipt",{...fakeReceipt,p_terminal:randomUUID()}),400,
      "Caller cannot supply terminal");
    const buyer=await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844}});
    await install(buyer,fixture.tokens.buyer);
    const buyerPage=await open(buyer);
    await expect(panel(buyerPage).getByRole("status")).toContainText("पुष्टि नहीं हुई");
    await expect(panel(buyerPage).locator("[data-pos-private]")).toBeHidden();
    assert.equal(await raw(buyerPage,"list_my_city_pos_test_allotments",{}),403);
    assert.equal(await raw(buyerPage,"replay_city_pos_test_receipt",fakeReceipt),403);
    assert.equal((await request("invalid-token","session")).status,401);
    await a.getByRole("button",{name:"खाता और कतार लॉक करें"}).click();
    await expect(b.locator("[data-pos-private]")).toBeHidden();
    await expect(a.locator("[data-pos-rows]")).toBeEmpty();
    await pageA.reload();
    await expect(a.getByText("परीक्षण सर्वर ने मिलाया")).toBeVisible();
    // A separate terminal simulates a sale recorded offline before any upload. Delete its
    // entire IndexedDB, then use the still-open tab whose stale view showed an available unit.
    const lost=await browser.newContext({serviceWorkers:"block",viewport:{width:1280,height:800}});
    await install(lost,fixture.tokens.sellerLost);
    const lostA=await open(lost);
    await enroll(lostA);
    const lostB=await open(lost), first=panel(lostA), stale=panel(lostB);
    await expect(stale.getByRole("status")).toContainText("आवंटन मिला");
    for(const p of [first,stale]) await expect(p.locator("select")).toHaveValue(fixture.lost_allocation);
    await lost.setOffline(true);
    await first.getByRole("button",{name:"परीक्षण रसीद स्थानीय कतार में रखें"}).click();
    await expect(first.getByText("स्थानीय कतार; सर्वर पुष्टि बाकी")).toBeVisible();
    await lostA.evaluate(()=>new Promise((resolve,reject)=>{
      const request=indexedDB.deleteDatabase("gs-city-pos-disposable-v1");
      request.onsuccess=()=>resolve();
      request.onerror=()=>reject(request.error);
      request.onblocked=()=>reject(Error("IDB eviction blocked"));
    }));
    await stale.getByRole("button",{name:"परीक्षण रसीद स्थानीय कतार में रखें"}).click();
    await expect(stale.getByRole("status")).toContainText("स्टॉक और रसीद का मिलान ज़रूरी");
    await expect(stale.locator("[data-pos-private]")).toBeHidden();
    await expect(stale.getByRole("button",{name:"नई परीक्षण कतार चालू करें"})).toBeHidden();
    await expect(first.locator("[data-pos-private]")).toBeHidden();
    await lost.setOffline(false);
    await lostA.reload();
    await expect(first.getByRole("status")).toContainText("स्टॉक और रसीद का मिलान ज़रूरी");
    await expect(first.locator("[data-pos-private]")).toBeHidden();
    await expect(first.getByRole("button",{name:"नई परीक्षण कतार चालू करें"})).toBeHidden();
    // Even bypassing UI enrollment control, DB must reject a second enrollment.
    assert.equal(await raw(lostA,"enroll_city_pos_test_terminal",{}),409);
    await first.getByRole("button",{name:"परीक्षण खाता और आवंटन जाँचें"}).click();
    await expect(first.getByRole("status")).toContainText("स्टॉक और रसीद का मिलान ज़रूरी");
    // Re-authentication of harness terminal A can inspect recorded receipt; this is not lost-device recovery.
    await lost.close();await seller.close();await wrongTerminal.close();await buyer.close();
    console.error("PASS: Actual database-backed POS browser path, offline concurrent tabs, lost response retry, terminal and buyer denial; erased IDB locks unsynced terminal");
  }finally{await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{input.close();process.stdin.pause();});
