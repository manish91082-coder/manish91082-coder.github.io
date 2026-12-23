const assert=require("node:assert/strict");
const {randomUUID}=require("node:crypto");
const {chromium}=require("playwright");
const {expect}=require("@playwright/test");
const base=new URL(process.env.GRAMSETU_BROWSER_FRONTEND),gateway=new URL(process.env.GRAMSETU_BROWSER_POSTGREST);
for(const endpoint of [base,gateway]){
  assert.equal(endpoint.protocol,"http:");assert.equal(endpoint.hostname,"127.0.0.1");
  assert.ok(endpoint.port&&!endpoint.username&&!endpoint.password&&!endpoint.search&&!endpoint.hash);
}
assert.equal(base.pathname,"/gramsetu/marketplace/");assert.equal(gateway.pathname,"/");
const fixture=JSON.parse(process.env.GRAMSETU_CITY_INBOUND_FIXTURE);
const prefix=base.pathname+"__city_inbound_fixture__/";
const methods=new Set(["list_city_p0_test_inbound_work","receive_city_p0_test_inventory","inspect_city_p0_test_inventory"]);
const receiveRequests=[],inspectRequests=[];
const panel=page=>page.locator("[data-gs-city-inbound-fixture]");
async function open(context,view,actor,{
  loseReceive=false,loseInspection=false
}={}){
  const page=await context.newPage();
  let receiveLost=false,inspectionLost=false;
  await page.route("**/*",async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==base.origin)return route.abort();
    if(!url.pathname.startsWith(prefix))return route.continue();
    const name=url.pathname.slice(prefix.length),current=typeof actor==="function"?actor():actor;
    if(name==="session")return route.fulfill({json:{user_id:current.id}});
    assert.ok(methods.has(name),name);
    const payload=route.request().postDataJSON();
    const response=await fetch(new URL("rpc/"+name,gateway),{method:"POST",
      headers:{"Content-Profile":"marketplace","Content-Type":"application/json",Authorization:"Bearer "+current.token},
      body:JSON.stringify(payload),redirect:"error",signal:AbortSignal.timeout(10000)});
    const body=await response.text();
    if(response.ok&&name==="receive_city_p0_test_inventory"){
      receiveRequests.push(payload);
      if(loseReceive&&!receiveLost){receiveLost=true;return route.fulfill({status:503,json:{code:"SIMULATED_LOST_RESPONSE"}});}
    }
    if(response.ok&&name==="inspect_city_p0_test_inventory"){
      inspectRequests.push(payload);
      if(loseInspection&&!inspectionLost){inspectionLost=true;return route.fulfill({status:503,json:{code:"SIMULATED_LOST_RESPONSE"}});}
    }
    return route.fulfill({status:response.status,contentType:"application/json",body});
  });
  const url=new URL(base);url.search="gs_city_inbound=fixture";url.hash="/workspace/"+view;
  await page.goto(url.href); return page;
}
async function raw(page,method,payload){
  return page.evaluate(async({path,payload})=>{
    const response=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
    return response.status;
  },{path:prefix+method,payload});
}
async function run(){
  const browser=await chromium.launch(process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE?{
    executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE,args:["--no-sandbox"]}:{});
  try{
    const desktop=await browser.newContext({serviceWorkers:"block",viewport:{width:1365,height:900}});
    const mobile=await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
    const seller=await open(desktop,"seller/inventory",fixture.seller,{loseReceive:true}),s=panel(seller);
    await expect(s.getByRole("status")).toContainText("अधिकृत परीक्षण सूची मिली");
    const form=s.locator("form");
    async function fillReceipt(shipment,quantity,evidence){
      await form.getByLabel("समीक्षित परीक्षण उत्पाद और केंद्र").selectOption(fixture.listing);
      await form.getByLabel("नमूना शिपमेंट लाइन संदर्भ (QA-)").fill(shipment);
      await form.getByLabel("प्राप्त पैक की गिनती").fill(String(quantity));
      await form.getByLabel("प्राप्ति प्रमाण का परीक्षण संदर्भ (QA-)").fill(evidence);
    }
    const confirm=form.getByRole("checkbox"),send=form.getByRole("button",{name:"प्राप्त परीक्षण माल अलग रखें"});
    await fillReceipt("QA-INBOUND-A",3,"QA-RECEIVE-LOT-A");
    await confirm.check();
    await form.getByLabel("प्राप्ति प्रमाण का परीक्षण संदर्भ (QA-)").fill("QA-RECEIVE-LOT-A-CHECKED");
    await expect(confirm).not.toBeChecked(); // editing after confirmation must require a new confirmation
    await send.click();assert.equal(receiveRequests.length,0);
    await confirm.check();await send.click();
    await expect(s.getByRole("status")).toContainText("सर्वर पुष्टि बाकी");
    await expect(form.getByLabel("प्राप्त पैक की गिनती")).toHaveValue("3");
    await expect(confirm).not.toBeChecked();
    await confirm.check();await send.click();
    await expect(s.getByRole("status")).toContainText("ऑनलाइन स्टॉक नहीं बढ़ा");
    await expect(s.locator("[data-inbound-records] li")).toHaveCount(1);
    assert.deepEqual(receiveRequests[0],receiveRequests[1]);
    await fillReceipt("QA-INBOUND-B",2,"QA-RECEIVE-LOT-B");await confirm.check();await send.click();
    await expect(s.locator("[data-inbound-records] li")).toHaveCount(2);
    // Seller cannot inspect, even by direct RPC rather than dashboard navigation.
    const receiptA=await s.locator("[data-inbound-records] li").filter({hasText:"प्राप्त: 3"}).getAttribute("data-receipt-id");
    const receiptB=await s.locator("[data-inbound-records] li").filter({hasText:"प्राप्त: 2"}).getAttribute("data-receipt-id");
    assert.ok(receiptA&&receiptB&&receiptA!==receiptB);
    const fake={p_receipt:receiptA,p_inspection:randomUUID(),p_counted:3,p_accepted:3,p_evidence_sha256:"b".repeat(64),p_confirmed:true};
    assert.equal(await raw(seller,"inspect_city_p0_test_inventory",fake),403);
    let reviewerActor=fixture.reviewer;
    const reviewer=await open(mobile,"ops/verification",()=>reviewerActor,{loseInspection:true}),r=panel(reviewer);
    await expect(r.getByRole("status")).toContainText("अधिकृत परीक्षण सूची मिली");
    const review=r.locator("form"),select=review.getByLabel("जाँच के लिए प्राप्त माल"),count=review.getByLabel("मेरे सामने गिने पैक"),
      accepted=review.getByLabel("ठीक मिले और स्वीकृत पैक"),proof=review.getByLabel("स्वतंत्र जाँच का परीक्षण प्रमाण (QA-)"),
      checked=review.getByRole("checkbox"),inspect=review.getByRole("button",{name:"परीक्षण जाँच की पुष्टि करें"});
    await select.selectOption(receiptA);
    await expect(count).toHaveValue("");await expect(accepted).toHaveValue("0");
    await count.fill("3");await expect(accepted).toHaveValue("0"); // count never auto-accepts
    await accepted.fill("2");await proof.fill("QA-INSPECT-LOT-A");
    await reviewer.evaluate(async()=>{
      const el=document.querySelector("[data-gs-city-inbound-fixture] input[name=confirmed]");
      const head=document.querySelector(".site-header").getBoundingClientRect();
      // Mobile scroll plus actual asynchronous catalogue hydration: preserve focus
      // and keep the confirmation control outside persistent top/bottom navigation.
      window.scrollBy({top:el.getBoundingClientRect().top-head.bottom+15,behavior:"instant"});
      const catalogue=await fetch("./catalogue-v0.5.json").then(r=>r.json());
      const old=document.getElementById("gs-workspace-experience");
      document.dispatchEvent(new CustomEvent("gramsetu:catalogue-ready",{detail:{catalogue}}));
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      if(old.isConnected)throw Error("Expected catalogue hydration to reparent workspace");
    });
    await expect(proof).toBeFocused();
    await expect.poll(()=>checked.evaluate(el=>{
      const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return hit===el||el.contains(hit);
    }),{timeout:3000}).toBe(true);
    await checked.check();await inspect.click();
    await expect(r.getByRole("status")).toContainText("सर्वर पुष्टि बाकी");
    await expect(accepted).toHaveValue("2");
    await checked.check();await inspect.click();
    await expect(r.getByRole("status")).toContainText("कुछ मात्रा स्वीकृत");
    assert.deepEqual(inspectRequests[0],inspectRequests[1]);
    await expect(r.locator("[data-inbound-records] li").filter({hasText:"प्राप्त: 3"})).toContainText("स्वीकृत: 2 · अलग: 1");
    await select.selectOption(receiptB);await count.fill("1");await expect(accepted).toBeDisabled();await expect(accepted).toHaveValue("0");
    await proof.fill("QA-INSPECT-LOT-B");await checked.check();await inspect.click();
    await expect(r.getByRole("status")).toContainText("गिनती नहीं मिली");
    await expect(r.locator("[data-inbound-records] li").filter({hasText:"प्राप्त: 2"})).toContainText("स्वीकृत: 0 · अलग: 2");
    assert.equal(receiveRequests.length,3);assert.equal(inspectRequests.length,3);
    await s.getByRole("button",{name:"प्राप्त माल की सूची जाँचें"}).click();
    await expect(s.locator("[data-inbound-records] li").filter({hasText:"प्राप्त: 3"})).toContainText("स्वीकृत: 2 · अलग: 1");
    reviewerActor=fixture.other;
    await reviewer.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
    await expect(r.getByRole("status")).toContainText("अनुमति नहीं मिली");
    await expect(r.locator("[data-inbound-private]")).toBeHidden();
    assert.equal(await raw(reviewer,"inspect_city_p0_test_inventory",fake),403);
    await mobile.close();await desktop.close();
    console.log("PASS: actual City inbound seller desktop and verifier mobile, response-loss exact receipt/inspection replay, explicit count, partial acceptance, mismatch hold, account denial");
  }finally{await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
