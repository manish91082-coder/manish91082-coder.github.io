const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const {expect}=require("@playwright/test");
const base=new URL(process.env.GRAMSETU_POS_REVIEW_FRONTEND),gateway=new URL(process.env.GRAMSETU_POS_REVIEW_GATEWAY);
for(const endpoint of [base,gateway])assert(endpoint.protocol==="http:"&&endpoint.hostname==="127.0.0.1"&&endpoint.port&&!endpoint.username&&!endpoint.password&&!endpoint.search&&!endpoint.hash);
assert.equal(base.pathname,"/gramsetu/marketplace/");assert.equal(gateway.pathname,"/");
const fixture=JSON.parse(process.env.GRAMSETU_POS_REVIEW_FIXTURE);
const prefix=base.pathname+"__city_pos_review_fixture__/";
const methods=new Set(["session","list_city_pos_test_reconciliation_work","confirm_city_pos_test_reconciliation"]);
const attempts=[];
const panel=page=>page.locator("[data-gs-city-pos-review]");
const card=(page,id)=>panel(page).locator("[data-pos-review-allotment='"+id+"']");
async function open(ctx,view,actor,lose=false){
 let lost=false;
 const page=await ctx.newPage();
 await page.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!==base.origin)return route.abort();
  if(!url.pathname.startsWith(prefix))return req.method()==="GET"?route.continue():route.abort();
  const name=url.pathname.slice(prefix.length);assert(methods.has(name),name);
  const current=typeof actor==="function"?actor():actor,payload=req.postDataJSON()??{};
  const response=await fetch(new URL(name,gateway),{method:"POST",headers:{"Content-Type":"application/json","X-QA-Actor":current},body:JSON.stringify(payload),redirect:"error",signal:AbortSignal.timeout(10000)});
  const body=await response.text();
  if(name==="confirm_city_pos_test_reconciliation"&&response.ok){
   attempts.push(payload);
   if(lose&&!lost){lost=true;return route.fulfill({status:503,json:{code:"SIMULATED_LOST_RESPONSE"}});}
  }
  return route.fulfill({status:response.status,contentType:"application/json",body});
 });
 const url=new URL(base);url.search="gs_city_pos_review=fixture";url.hash="/workspace/"+view;
 await page.goto(url.href);
 return page;
}
(async()=>{
 const browser=await chromium.launch(process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE?{executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE,args:["--no-sandbox"]}:{});
 try{
   const desktop=await browser.newContext({serviceWorkers:"block",viewport:{width:1365,height:900}}),mobile=await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844},isMobile:true,hasTouch:true});
   const seller=await open(desktop,"seller/inventory",fixture.seller),sp=panel(seller),readySeller=card(seller,fixture.ready);
   await expect(readySeller).toBeVisible();await expect(readySeller).toContainText("स्वतंत्र भौतिक गिनती बाकी");
   await expect(readySeller.locator("dd")).toHaveText(["स्वतंत्र भौतिक गिनती बाकी","2","1","1","0"]);
   await expect(sp.getByRole("button",{name:"परीक्षण स्टॉक का मिलान बंद करें"})).toHaveCount(0);
   await expect(card(seller,fixture.noenrol)).toContainText("टर्मिनल प्रमाण की जाँच बाकी");
   let current=fixture.ops;
   const ops=await open(mobile,"ops/verification",()=>current,true),op=panel(ops),readyOps=card(ops,fixture.ready);
   await expect(readyOps).toBeVisible();
   await expect(card(ops,fixture.noenrol).locator("form")).toHaveCount(0);
   const form=readyOps.locator("form"),count=form.getByLabel("मेरे सामने गिने बचे पैक"),evidence=form.getByLabel("स्वतंत्र परीक्षण प्रमाण का UUID"),confirm=form.getByRole("checkbox"),submit=form.getByRole("button",{name:"परीक्षण स्टॉक का मिलान बंद करें"});
   await expect(count).toHaveValue("");await expect(evidence).toHaveValue("");
   await count.fill("1");await evidence.fill("00000000-0000-4000-8000-000000000142");
   await confirm.check();await evidence.fill("00000000-0000-4000-8000-000000000143");
   await expect(confirm).not.toBeChecked();await confirm.check();
   await submit.click();await expect(form.getByRole("status")).toContainText("मिलान की पुष्टि नहीं मिली");
   await expect(confirm).not.toBeChecked();await expect(count).toHaveValue("1");
   await confirm.check();await submit.click();
   await expect(readyOps).toContainText("परीक्षण मिलान बंद");
   await expect(readyOps.locator("dd")).toHaveText(["परीक्षण मिलान बंद","2","1","0","1"]);
   assert.equal(attempts.length,2);assert.deepEqual(attempts[0],attempts[1]);
   await expect(card(ops,fixture.missing)).toContainText("स्वतंत्र भौतिक गिनती बाकी");
   await sp.getByRole("button",{name:"परीक्षण स्थिति फिर देखें"}).click();
   await expect(readySeller).toContainText("परीक्षण मिलान बंद");
   await seller.reload();await expect(readySeller).toContainText("परीक्षण मिलान बंद");
   current=fixture.other;await ops.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
   await expect(op.getByRole("status")).toContainText("अनुमति या कनेक्शन जाँचें");
   await expect(op.locator("[data-pos-review-allotment]")).toHaveCount(0);
   console.log("PASS actual POS seller inventory + independent Ops mobile count/review, lost response exact close retry, stale confirmation reset, held missing receipt/marker, account switch denial");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
