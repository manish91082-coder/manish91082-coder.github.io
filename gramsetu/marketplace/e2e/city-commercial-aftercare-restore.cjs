const assert=require("node:assert/strict");
const {chromium}=require("playwright");const {expect}=require("@playwright/test");
const base=new URL(process.env.GRAMSETU_COMMERCIAL_AFTERCARE_FRONTEND),gateway=new URL(process.env.GRAMSETU_COMMERCIAL_AFTERCARE_GATEWAY);
for(const endpoint of [base,gateway])assert(endpoint.protocol==="http:"&&endpoint.hostname==="127.0.0.1"&&endpoint.port&&!endpoint.username&&!endpoint.password&&!endpoint.search&&!endpoint.hash);
const fixture=JSON.parse(process.env.GRAMSETU_COMMERCIAL_AFTERCARE_FIXTURE);
const methods=new Set(["session","list_my_city_commercial_return_work","request_my_city_commercial_return","approve_city_commercial_return","receive_city_commercial_return"]);
const changes=[];
async function open(browser,initialActor,role,tab,mobile=false,dropMethod=null){
 const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile});const page=await ctx.newPage();
 let actor=initialActor,drop=dropMethod;
 await page.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url());if(url.origin!==base.origin)return route.abort();
  if(req.method()==="GET"&&["/","/city-commercial-aftercare.js"].includes(url.pathname))return route.continue();
  if(req.method()!=="POST"||!url.pathname.startsWith("/rpc/"))return route.abort();
  const method=url.pathname.slice(5);if(!methods.has(method))return route.abort();
  const args=req.postDataJSON();if(method!=="session"&&method!=="list_my_city_commercial_return_work"){assert.equal(args.p_order_id,fixture.order);changes.push({method,key:args.p_request_id??args.p_return_id});}
  const response=await route.fetch({url:new URL(method,gateway).href,headers:{"content-type":"application/json","x-fixture-actor":actor},maxRedirects:0});
  if(method===drop&&response.ok()){drop=null;return route.fulfill({status:503,body:"{}","contentType":"application/json"});}
  return route.fulfill({response});
 });
 const mount=()=>page.evaluate(async({role,tab})=>{
  const m=await import("/city-commercial-aftercare.js"),panel=document.querySelector("#aftercare");
  m.mountCityCommercialAftercare(panel,role,tab,{enabled:false,mode:"test",getSession:()=>{throw Error("unexpected");},callRpc:()=>{throw Error("unexpected");}});
  if(panel.childElementCount)throw Error("disabled mount rendered");
  const rpc=async(name,args={})=>{const r=await fetch("/rpc/"+name,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(args),cache:"no-store",redirect:"error"});if(!r.ok)throw Error("request failed");return r.json();};
  window.aftercare=m.mountCityCommercialAftercare(panel,role,tab,{enabled:true,mode:"test",getSession:()=>rpc("session"),callRpc:rpc});
 },{role,tab});
 await page.goto(base.href);await mount();await expect(page.getByText("सर्वर के वर्तमान वापसी रिकॉर्ड दिख रहे हैं।")).toBeVisible();
 return {page,ctx,mount,close:async()=>{await page.unrouteAll({behavior:"wait"});await ctx.close();},switchActor:id=>{actor=id;}};
}
const card=page=>page.locator("[data-aftercare-order='"+fixture.order+"']");
const ack=page=>expect(page.getByText("काम सर्वर पर दर्ज हुआ। नया वापसी रिकॉर्ड ऊपर है।")).toBeVisible();
const ready=page=>expect(page.getByText("सर्वर के वर्तमान वापसी रिकॉर्ड दिख रहे हैं।")).toBeVisible();
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE||undefined,args:["--no-sandbox"]});
 try{
  if(process.env.GRAMSETU_COMMERCIAL_AFTERCARE_STAGE==="REFUND_READBACK"){
   const fresh=await open(browser,fixture.buyer,"customer","orders",true);
   await expect(card(fresh.page).getByText("वापसी का मामला बंद")).toBeVisible();
   await expect(card(fresh.page).getByText("सर्वर पर धनवापसी सत्यापित")).toBeVisible();
   await expect(card(fresh.page).locator("form")).toHaveCount(0);
   await fresh.close();console.log("PASS actual verified 0153 refund journal readback in mobile buyer aftercare; no finance browser authority");return;
  }
  const outsider=await open(browser,fixture.other,"customer","orders");
  await expect(card(outsider.page)).toHaveCount(0);await outsider.close();
  const buyer=await open(browser,fixture.buyer,"customer","orders",false,"request_my_city_commercial_return");
  let b=card(buyer.page);await expect(b).toBeVisible();
  await b.locator("select[name=reason]").selectOption("WRONG_ITEM");await b.locator("input[name=quantity]").fill("1");
  await b.locator("input[name=confirmed]").check();await b.getByRole("button",{name:"वापसी का अनुरोध भेजें"}).click();
  await expect(b.getByText(/सर्वर की पुष्टि नहीं मिली/)).toBeVisible();await expect(b.locator("input[name=confirmed]")).not.toBeChecked();
  await b.locator("input[name=confirmed]").check();await b.getByRole("button",{name:"वापसी का अनुरोध भेजें"}).click();await ack(buyer.page);
  await expect(b.getByText("वापसी का अनुरोध दर्ज है")).toBeVisible();await expect(b.getByRole("button",{name:"वापसी का अनुरोध भेजें"})).toHaveCount(0);
  let requests=changes.filter(c=>c.method==="request_my_city_commercial_return");assert.equal(requests.length,2);assert.equal(requests[0].key,requests[1].key);
  await buyer.page.reload();await buyer.mount();await ready(buyer.page);await expect(card(buyer.page).getByText("वापसी का अनुरोध दर्ज है")).toBeVisible();await buyer.close();
  const seller=await open(browser,fixture.seller,"seller","orders",false,"approve_city_commercial_return");
  let s=card(seller.page);await expect(s).toBeVisible();
  await s.locator("input[name=evidence]").fill("f".repeat(64));await s.locator("input[name=confirmed]").check();
  await s.locator("input[name=evidence]").fill("a".repeat(64));await expect(s.locator("input[name=confirmed]")).not.toBeChecked();
  await s.locator("input[name=confirmed]").check();await s.getByRole("button",{name:"वापसी मंज़ूर करें"}).click();
  await expect(s.getByText(/सर्वर की पुष्टि नहीं मिली/)).toBeVisible();await s.locator("input[name=confirmed]").check();
  await s.getByRole("button",{name:"वापसी मंज़ूर करें"}).click();await ack(seller.page);await expect(s).toHaveCount(0);
  const reviews=changes.filter(c=>c.method==="approve_city_commercial_return");assert.equal(reviews.length,2);assert.equal(reviews[0].key,reviews[1].key);await seller.close();
  const counter=await open(browser,fixture.counter,"franchise","operations",true,"receive_city_commercial_return");
  let c=card(counter.page);await expect(c).toBeVisible();
  counter.switchActor(fixture.other);await counter.page.locator("[data-aftercare-refresh]").click();await ready(counter.page);await expect(c).toHaveCount(0);
  counter.switchActor(fixture.counter);await counter.page.locator("[data-aftercare-refresh]").click();await ready(counter.page);await expect(c).toBeVisible();
  await c.locator("input[name=quantity]").fill("2");await c.locator("input[name=evidence]").fill("b".repeat(64));
  await c.locator("select[name=condition]").selectOption("WRONG_ITEM");await c.locator("input[name=confirmed]").check();
  await c.getByRole("button",{name:"वापस मिला सामान अलग दर्ज करें"}).click();await expect(c.getByText(/गिनती स्वीकृत मात्रा से अलग/)).toBeVisible();
  assert.equal(changes.filter(x=>x.method==="receive_city_commercial_return").length,0);
  await c.locator("input[name=quantity]").fill("1");await c.locator("input[name=confirmed]").check();await c.getByRole("button",{name:"वापस मिला सामान अलग दर्ज करें"}).click();
  await expect(c.getByText(/सर्वर की पुष्टि नहीं मिली/)).toBeVisible();await c.locator("input[name=confirmed]").check();await c.getByRole("button",{name:"वापस मिला सामान अलग दर्ज करें"}).click();
  await ack(counter.page);await expect(c).toHaveCount(0);
  const receipts=changes.filter(x=>x.method==="receive_city_commercial_return");assert.equal(receipts.length,2);assert.equal(receipts[0].key,receipts[1].key);await counter.close();
  const fresh=await open(browser,fixture.buyer,"customer","orders",true);
  await expect(card(fresh.page).getByText("सामान अलग रखा गया; बिक्री के लिए नहीं")).toBeVisible();
  await expect(card(fresh.page).getByText("धनवापसी की अलग जाँच होगी")).toBeVisible();
  await expect(card(fresh.page).locator("form")).toHaveCount(0);
  assert.equal(await fresh.page.evaluate(()=>localStorage.length+sessionStorage.length),0);await fresh.close();
  console.log("PASS actual commercial return component desktop/mobile: no-photo buyer request, independent seller/counter, count discrepancy, exact lost-response retries, account switch/reload, quarantine without refund");
 }finally{await browser.close();}
})().catch(e=>{console.error(String(e?.message??e).slice(0,500));process.exit(1);});
