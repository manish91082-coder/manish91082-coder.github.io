const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const {expect}=require("@playwright/test");
const base=new URL(process.env.GRAMSETU_BROWSER_FRONTEND),gateway=new URL(process.env.GRAMSETU_STATEMENT_GATEWAY);
for(const endpoint of [base,gateway])assert(endpoint.protocol==="http:"&&endpoint.hostname==="127.0.0.1"&&endpoint.port&&!endpoint.username&&!endpoint.password&&!endpoint.search&&!endpoint.hash);
assert.equal(base.pathname,"/gramsetu/marketplace/"); assert.equal(gateway.pathname,"/");
const {order,buyer,other}=JSON.parse(process.env.GRAMSETU_STATEMENT_FIXTURE);
const methods=new Set(["session","read_my_franchise_p0_buyer","list_my_franchise_p0_orders","read_my_franchise_p0_receipt","read_my_city_p0_test_payment_statement"]);
const namespace=base.pathname+"__franchise_pickup_fixture__/";
const calls=[];
async function testViewport(browser,mobile){
 const context=await browser.newContext({serviceWorkers:"block",viewport:mobile?{width:390,height:844}:{width:1365,height:900},isMobile:mobile,hasTouch:mobile});
 let actor=buyer;
 const page=await context.newPage();
 await page.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!==base.origin)return route.abort();
  if(!url.pathname.startsWith(namespace))return req.method()==="GET"?route.continue():route.abort();
  const name=url.pathname.slice(namespace.length);assert(methods.has(name));const current=actor;
  const payload=req.postDataJSON()??{};
  if(name!=="session")calls.push({name,payload});
  const response=await fetch(new URL(name,gateway),{method:"POST",headers:{"Content-Type":"application/json","X-QA-Actor":current},body:JSON.stringify(payload),redirect:"error",signal:AbortSignal.timeout(10000)});
  return route.fulfill({status:response.status,contentType:"application/json",body:await response.text()});
 });
 const url=new URL(base);url.search="gs_franchise_pickup=fixture&gs_p0_city=fixture&gs_city_payment_statement=fixture";url.hash="/workspace/customer/orders";
 const panel=page.locator("[data-gs-franchise-orders-fixture]");
 const card=panel.locator("[data-order-list] > section").filter({has:page.getByText(order,{exact:true})});
 async function show(){
  await expect(card).toBeVisible();
  await card.getByRole("button",{name:"परीक्षण भुगतान का हिसाब देखें"}).click();
  const region=card.getByRole("region",{name:"परीक्षण भुगतान और वापसी का हिसाब"});
  await expect(region).toBeVisible();
  await expect(region).toContainText("परीक्षण हिसाब — वास्तविक भुगतान या कर चालान नहीं");
  await expect(region.locator("dd")).toHaveText(["₹25.00","₹5.00","₹30.00","₹30.00","₹25.00","₹5.00"]);
  await expect(region).toContainText("सत्यापित परीक्षण प्रविष्टियाँ");
  return region;
 }
 try{
  await page.goto(url.href);
  const first=await show();
  await page.reload();
  await expect(first).toBeHidden();
  await show();
  // Account switch explicitly clears the already visible private statement.
  actor=other;
  await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
  await expect(card.getByRole("region",{name:"परीक्षण भुगतान और वापसी का हिसाब"})).toHaveCount(0);
  await page.reload();
  await expect(panel.getByText("इस खाते में कोई परीक्षण ऑर्डर नहीं है।").or(panel.getByText("थैले में जाकर पहले परीक्षण खरीदार पंजीकरण करें।"))).toBeVisible();
  const denied=await page.evaluate(async({order,method})=>(await fetch(method,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({p_order_id:order})})).status,{order,method:namespace+"read_my_city_p0_test_payment_statement"});
  assert.equal(denied,403);
  await expect(panel.getByText("परीक्षण हिसाब — वास्तविक भुगतान या कर चालान नहीं")).toHaveCount(0);
 }finally{await context.close();}
}
(async()=>{
 const browser=await chromium.launch(process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE?{executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE,args:["--no-sandbox"]}:{});
 try{await testViewport(browser,false);await testViewport(browser,true);
  assert(calls.filter(c=>c.name==="read_my_city_p0_test_payment_statement").every(c=>Object.keys(c.payload).join()==="p_order_id"&&c.payload.p_order_id===order));
  console.log("PASS actual database read-only synthetic payment UI: ₹30 capture, ₹25 refund, ₹5 net, desktop/mobile reload and actor switch, other actor RPC denied");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
