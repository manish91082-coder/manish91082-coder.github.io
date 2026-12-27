const assert=require("node:assert/strict");
const {chromium}=require("playwright");const {expect}=require("@playwright/test");
const base=new URL(process.env.GRAMSETU_COMMERCIAL_STOCK_FRONTEND),gateway=new URL(process.env.GRAMSETU_COMMERCIAL_STOCK_GATEWAY);
for(const e of [base,gateway])assert(e.protocol==="http:"&&e.hostname==="127.0.0.1"&&e.port&&!e.username&&!e.password&&!e.search&&!e.hash);
const fixture=JSON.parse(process.env.GRAMSETU_COMMERCIAL_STOCK_FIXTURE),stage=process.env.GRAMSETU_COMMERCIAL_STOCK_STAGE;
const methods=new Set(["session","list_my_city_commercial_stock_dashboard","dispatch_city_inventory_custody","receive_city_inventory_custody"]);const changes=[];
async function open(browser,initialActor,role,tab,mobile=false,dropMethod=null,delayReceiptHistory=false){
 const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile});const page=await ctx.newPage();let actor=initialActor,drop=dropMethod;let staleReceipt=null,withholdReceiptHistory=false;
 await page.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url());if(url.origin!==base.origin)return route.abort();
  if(req.method()==="GET"&&["/","/city-commercial-stock.js"].includes(url.pathname))return route.continue();
  if(req.method()!=="POST"||!url.pathname.startsWith("/rpc/"))return route.abort();
  const method=url.pathname.slice(5);if(!methods.has(method))return route.abort();
  const args=req.postDataJSON();if(method==="dispatch_city_inventory_custody"||method==="receive_city_inventory_custody"){changes.push({method,id:args.p_transfer_id,args});if(method==="dispatch_city_inventory_custody")assert.equal(args.p_route_id,fixture.route);}
  const response=await route.fetch({url:new URL(method,gateway).href,headers:{"content-type":"application/json","x-fixture-actor":actor},maxRedirects:0});
  if(method===drop&&response.ok()){
   if(delayReceiptHistory&&method==="receive_city_inventory_custody")withholdReceiptHistory=true;
   drop=null;return route.fulfill({status:503,body:"{}","contentType":"application/json"});
  }
  if(delayReceiptHistory&&actor===initialActor&&response.ok()){
   if(method==="receive_city_inventory_custody")withholdReceiptHistory=true;
   if(method==="list_my_city_commercial_stock_dashboard"){
    const dashboard=await response.json();
    if(dashboard.receive.length&&dashboard.receive[0].transfer_id)staleReceipt=dashboard.receive[0];
    if(withholdReceiptHistory){
     assert(staleReceipt&&dashboard.history.some(row=>row.transfer_id===staleReceipt.transfer_id));
     withholdReceiptHistory=false;
     dashboard.receive=[staleReceipt];
     dashboard.history=dashboard.history.filter(row=>row.transfer_id!==staleReceipt.transfer_id);
     return route.fulfill({response,json:dashboard});
    }
   }
  }
  return route.fulfill({response});
 });
 const mount=()=>page.evaluate(async({role,tab})=>{
  const m=await import("/city-commercial-stock.js"),panel=document.querySelector("#stock");
  m.mountCityCommercialStock(panel,role,tab,{enabled:false,mode:"test",getSession:()=>{throw Error("unexpected");},callRpc:()=>{throw Error("unexpected");}});
  if(panel.childElementCount)throw Error("disabled mount rendered");
  const rpc=async(name,args={})=>{const r=await fetch("/rpc/"+name,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(args),cache:"no-store",redirect:"error"});if(!r.ok)throw Error("request failed");return r.json();};
  window.stock=m.mountCityCommercialStock(panel,role,tab,{enabled:true,mode:"test",getSession:()=>rpc("session"),callRpc:rpc});
 },{role,tab});
 await page.goto(base.href);await mount();await expect(page.getByText("सर्वर के वर्तमान स्टॉक रिकॉर्ड दिख रहे हैं।")).toBeVisible();
 return {page,mount,close:async()=>{await page.unrouteAll({behavior:"wait"});await ctx.close();},switchActor:id=>{actor=id;}};
}
const lot=(page,id)=>page.locator("[data-commercial-stock-lot='"+id+"']");
const ready=page=>expect(page.getByText("सर्वर के वर्तमान स्टॉक रिकॉर्ड दिख रहे हैं।")).toBeVisible();
const ack=page=>expect(page.getByText("आवाजाही सर्वर पर दर्ज हुई। नया रिकॉर्ड ऊपर है।")).toBeVisible();
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE||undefined,args:["--no-sandbox"]});
 try{
  if(["TRANSFER","SHORT_TRANSFER","DAMAGED_TRANSFER"].includes(stage)){
   const isShort=stage==="SHORT_TRANSFER",isDamaged=stage==="DAMAGED_TRANSFER",isHeld=isShort||isDamaged;
   const outsider=await open(browser,fixture.other,"seller","inventory");await expect(outsider.page.locator("[data-commercial-stock-lot]")).toHaveCount(0);await expect(outsider.page.locator("[data-commercial-stock-work]")).toHaveCount(0);await outsider.close();
   const seller=await open(browser,fixture.seller,"seller","inventory",false,"dispatch_city_inventory_custody");
   await expect(lot(seller.page,fixture.source)).toBeVisible();
   const work=seller.page.locator("[data-commercial-stock-section=dispatch] [data-commercial-stock-work='"+fixture.source+"']");
   await expect(work).toBeVisible();await work.locator("input[name=quantity]").fill(isShort?"2":"1");await work.locator("input[name=evidence]").fill("a".repeat(64));await work.locator("input[name=confirmed]").check();
   await work.locator("input[name=evidence]").fill("b".repeat(64));await expect(work.locator("input[name=confirmed]")).not.toBeChecked();await work.locator("input[name=confirmed]").check();
   await work.getByRole("button",{name:"माल भेजना दर्ज करें"}).click();await expect(work.getByText(/सर्वर की पुष्टि नहीं मिली/)).toBeVisible();
   await work.locator("input[name=confirmed]").check();await work.getByRole("button",{name:"माल भेजना दर्ज करें"}).click();await ack(seller.page);
   const ds=changes.filter(x=>x.method==="dispatch_city_inventory_custody");assert.equal(ds.length,2);assert.equal(ds[0].id,ds[1].id);const transfer=ds[0].id;await seller.close();
   const counter=await open(browser,fixture.counter,"franchise","operations",true,"receive_city_inventory_custody",isShort);
   const receive=counter.page.locator("[data-commercial-stock-section=receive] [data-commercial-stock-work='"+transfer+"']");await expect(receive).toBeVisible();
   counter.switchActor(fixture.other);await counter.page.locator("[data-commercial-stock-refresh]").click();await ready(counter.page);await expect(receive).toHaveCount(0);
   counter.switchActor(fixture.counter);await counter.page.locator("[data-commercial-stock-refresh]").click();await ready(counter.page);await expect(receive).toBeVisible();
   await receive.locator("input[name=quantity]").fill(isShort?"3":"2");await receive.locator("input[name=evidence]").fill("c".repeat(64));await receive.locator("select[name=condition]").selectOption("INTACT");
   await receive.locator("input[name=confirmed]").check();await receive.getByRole("button",{name:"माल प्राप्त करना दर्ज करें"}).click();
   await expect(receive.getByText(/मात्रा भेजे गए रिकॉर्ड से ज्यादा/)).toBeVisible();
   assert.equal(changes.filter(x=>x.method==="receive_city_inventory_custody").length,0);
   await receive.locator("input[name=quantity]").fill("1");
   if(isShort){
    await receive.locator("input[name=confirmed]").check();await receive.getByRole("button",{name:"माल प्राप्त करना दर्ज करें"}).click();
    await expect(receive.getByText(/कम मात्रा को पूरी और ठीक न मानें/)).toBeVisible();
    assert.equal(changes.filter(x=>x.method==="receive_city_inventory_custody").length,0);
   }
   if(isHeld)await receive.locator("select[name=condition]").selectOption("NOT_INTACT");await receive.locator("input[name=confirmed]").check();
   const receiveButton=receive.getByRole("button",{name:"माल प्राप्त करना दर्ज करें"});
   await receiveButton.click();await expect(receive.getByText(/सर्वर की पुष्टि नहीं मिली/)).toBeVisible();
   await expect(receiveButton).toBeDisabled();
   await counter.page.locator("[data-commercial-stock-refresh]").click();
   if(isShort){
    await expect(receive.getByText(/यही मात्रा, हालत और प्रमाण फिर पक्का करें/)).toBeVisible();
    await receive.locator("input[name=confirmed]").check();await receiveButton.click();
    await expect(counter.page.getByText("प्राप्ति की पुष्टि मिली। दर्ज मात्रा का मिलान अभी बाकी है। स्टॉक फिर देखें।",{exact:true})).toBeVisible();
    await expect(receive.getByRole("button",{name:"माल प्राप्त करना दर्ज करें"})).toBeDisabled();
    await expect(receive.locator("[name=quantity]")).toHaveValue("1");
    await expect(counter.page.locator("[data-commercial-stock-history='"+transfer+"']")).toHaveCount(0);
    await counter.page.locator("[data-commercial-stock-refresh]").click();
    console.log("PASS acknowledged short receipt stayed read-only while the latest dashboard did not yet have its history row");
   }else{
    await ready(counter.page);
    await expect(counter.page.getByText("आवाजाही सर्वर पर दर्ज हुई। नया रिकॉर्ड ऊपर है।",{exact:true})).toHaveCount(0);
   }
   await expect(receive).toHaveCount(0);
   const rs=changes.filter(x=>x.method==="receive_city_inventory_custody");
   assert.equal(rs.length,isShort?2:1);
   if(isShort)assert.deepEqual(rs[0].args,rs[1].args);
   const receipt=counter.page.locator("[data-commercial-stock-history='"+transfer+"']");
   const quantityAfter=label=>receipt.getByText(label,{exact:true}).locator("+ dd");
   await expect(quantityAfter("प्राप्त मात्रा")).toHaveText("1");
   await expect(quantityAfter("प्राप्ति पर स्वीकार")).toHaveText(isHeld?"0":"1");
   await expect(quantityAfter("प्राप्ति पर अलग रखी")).toHaveText(isHeld?"1":"0");
   await expect(quantityAfter("कम मात्रा")).toHaveText(isShort?"1":"0");
   const state=isShort?"मात्रा कम — अलग रखा माल":isDamaged?"अलग रखा माल — बिक्री नहीं":"प्राप्ति दर्ज — बिक्री की अलग जाँच";
   await expect(receipt.getByText(state,{exact:true})).toBeVisible();
   if(isHeld)await expect(counter.page.locator("[data-commercial-stock-lot]").getByText("जाँच के लिए अलग",{exact:true})).toBeVisible();
   await counter.page.reload();await counter.mount();await ready(counter.page);
   await expect(quantityAfter("प्राप्ति पर अलग रखी")).toHaveText(isHeld?"1":"0");
   counter.switchActor(fixture.other);await counter.page.locator("[data-commercial-stock-refresh]").click();await ready(counter.page);
   await expect(receipt).toHaveCount(0);
   await counter.close();
   console.log("PASS exact "+stage+" receipt totals, lost response recovery, surplus rejection, reload and wrong-actor denial");
  }else{
   const seller=await open(browser,fixture.seller,"seller","inventory");
   await expect(lot(seller.page,fixture.independent)).toBeVisible();await expect(lot(seller.page,fixture.child)).toHaveCount(0);
   await expect(lot(seller.page,fixture.titleSource).getByText("बैच बंद")).toBeVisible();
   await expect(lot(seller.page,fixture.titleSource).getByText("मालिकाना हस्तांतरण में गई मात्रा")).toBeVisible();
   if(stage==="PURCHASE_REVOKED"){
    await expect(lot(seller.page,fixture.independent).getByText("इस समय सूची और बैच की सर्वर जाँच पास; ऑर्डर पर फिर जाँच होगी")).toBeVisible();
   }
   await seller.close();
   const retailer=await open(browser,fixture.retailer,"seller","inventory",true);
   await expect(lot(retailer.page,fixture.child).getByText("जाँची थोक खरीद का मालिकाना रिकॉर्ड")).toBeVisible();
   await expect(lot(retailer.page,fixture.independent)).toHaveCount(0);
   await expect(lot(retailer.page,fixture.child).getByText((stage==="REVOKED"||stage==="PURCHASE_REVOKED")?"बिक्री की पुष्टि बाकी — सिर्फ़ स्टॉक रिकॉर्ड":"इस समय सूची और बैच की सर्वर जाँच पास; ऑर्डर पर फिर जाँच होगी")).toBeVisible();
   await expect(retailer.page.locator("[data-commercial-stock-work]")).toHaveCount(0);
   await retailer.close();
   const counter=await open(browser,fixture.counter,"franchise","operations",true);
   await expect(lot(counter.page,fixture.independent).getByText("केवल माल रखने/सौंपने की जिम्मेदारी — बिक्री का अधिकार नहीं")).toBeVisible();
   await expect(lot(counter.page,fixture.child)).toHaveCount(0);await counter.close();
   console.log("PASS actual 0156/0159 distinct seller-owned custody/title-child inventory visibility; "+stage+" sale gate");
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(String(e?.message??e).slice(0,500));process.exit(1);});
