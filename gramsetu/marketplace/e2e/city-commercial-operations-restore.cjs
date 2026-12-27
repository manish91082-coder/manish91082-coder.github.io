const assert=require("node:assert/strict");
const {chromium}=require("playwright");const {expect}=require("@playwright/test");
const base=new URL(process.env.GRAMSETU_COMMERCIAL_OPS_FRONTEND),gateway=new URL(process.env.GRAMSETU_COMMERCIAL_OPS_GATEWAY);
for(const endpoint of [base,gateway])assert(endpoint.protocol==="http:"&&endpoint.hostname==="127.0.0.1"&&endpoint.port&&!endpoint.username&&!endpoint.password&&!endpoint.search&&!endpoint.hash);
const fixture=JSON.parse(process.env.GRAMSETU_COMMERCIAL_OPS_FIXTURE),stage=process.env.GRAMSETU_COMMERCIAL_OPS_STAGE;
const methods=new Set(["session","list_my_city_commercial_operations_work","accept_city_commercial_pickup_order","pack_city_commercial_pickup","handover_city_commercial_pickup"]);
const changes=[];
const stalePackQueue=stage==="FULFIL_STALE_PACK_QUEUE";
async function open(browser,actor,role,tab,mobile=false,dropMethod=null){
 const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile});
 const page=await ctx.newPage();let switchTo=null,drop=dropMethod;
 let previousPackRow=null,staleReadsRemaining=0;
 await page.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!==base.origin){return route.abort();}
  if(req.method()==="GET"&&["/","/city-commercial-operations.js","/ops-route-arg-shapes-0227.mjs","/ops-route-arg-shapes-0212.mjs"].includes(url.pathname))return route.continue();
  if(req.method()!=="POST"||!url.pathname.startsWith("/rpc/"))return route.abort();
  const method=url.pathname.slice(5);if(!methods.has(method))return route.abort();
  const args=req.postDataJSON();if(method!=="session"&&method!=="list_my_city_commercial_operations_work"){
    const key=args.p_request_id??args.p_handover_id;changes.push({method,key});assert.equal(args.p_order_id,fixture.order);
  }
  // Route only exact allowed loopback endpoints; private test actor identity is
  // pinned by this test harness, not supplied by app requests.
  const response=await route.fetch({url:new URL(method,gateway).href,headers:{"content-type":"application/json","x-fixture-actor":switchTo??actor},maxRedirects:0});
  if(method===drop&&response.ok()){drop=null;return route.fulfill({status:503,body:"{}","contentType":"application/json"});}
  if(stalePackQueue&&role==="seller"&&actor===fixture.seller&&response.ok()){
   if(method==="pack_city_commercial_pickup"){
    const saved=await response.json();
    assert.equal(saved.order_id,fixture.order);
    assert.equal(saved.request_id,args.p_request_id);
    assert.equal(saved.pack_recorded,true);
    staleReadsRemaining=2;
   }
   if(method==="list_my_city_commercial_operations_work"&&args.p_operation==="PACK"){
    const queue=await response.json();
    if(staleReadsRemaining){
     assert(previousPackRow);
     assert.equal(queue.rows.length,0,"the canonical queue must no longer offer a completed pack");
     staleReadsRemaining--;
     return route.fulfill({response,json:{...queue,rows:[previousPackRow]}});
    }
    previousPackRow=queue.rows.find(row=>row.order_id===fixture.order)??previousPackRow;
   }
  }
  return route.fulfill({response});
 });
 const mount=()=>page.evaluate(async({role,tab})=>{
  const {mountCityCommercialOperations}=await import("/city-commercial-operations.js");
  const rpc=async(name,args={})=>{const r=await fetch("/rpc/"+name,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(args),cache:"no-store",redirect:"error"});if(!r.ok)throw Error("request failed");return r.json();};
  window.ops=mountCityCommercialOperations(document.querySelector("#commercial"),role,tab,{enabled:true,mode:"test",getSession:()=>rpc("session"),callRpc:rpc});
 },{role,tab});
 await page.goto(base.href);
 await page.evaluate(async()=>{const m=await import("/city-commercial-operations.js");const el=document.querySelector("#commercial");m.mountCityCommercialOperations(el,"seller","orders",{enabled:false,mode:"test",getSession:()=>{throw Error("unexpected");},callRpc:()=>{throw Error("unexpected");}});if(el.childElementCount)throw Error("disabled module rendered");});
 await mount();
 await expect(page.getByText("सर्वर के वर्तमान रिकॉर्ड दिख रहे हैं।")).toBeVisible();
 return {ctx,page,mount,close:async()=>{await page.unrouteAll({behavior:"wait"});await ctx.close();},switchActor:uid=>{switchTo=uid;}};
}
const card=(page,op)=>page.locator("[data-commercial-operation='"+op+"'] [data-commercial-order='"+fixture.order+"']");
(async()=>{
 const executablePath=process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE||undefined;
 const browser=await chromium.launch({headless:true,executablePath,args:["--no-sandbox"]});
 try{
  const outsider=await open(browser,fixture.other,"seller","orders");
  await expect(outsider.page.locator("[data-commercial-order]")).toHaveCount(0);
  await outsider.close();
  if(stage==="ACCEPT"){
    const x=await open(browser,fixture.seller,"seller","orders",false,"accept_city_commercial_pickup_order");
    const accept=card(x.page,"ACCEPT");await expect(accept).toBeVisible();
    await expect(accept.getByText("ऑर्डर और रखे गए माल की सर्वर जाँच पास")).toBeVisible();
    await expect(x.page.locator("[data-commercial-operation=PACK] [data-commercial-order]")).toHaveCount(0);
    await accept.locator("input[name=confirmed]").check();await accept.getByRole("button",{name:"ऑर्डर स्वीकार करें"}).click();
    await expect(accept.getByText(/सर्वर की पुष्टि नहीं मिली/)).toBeVisible();
    await expect(accept.locator("input[name=confirmed]")).not.toBeChecked();
    await accept.locator("input[name=confirmed]").check();await accept.getByRole("button",{name:"ऑर्डर स्वीकार करें"}).click();
    await expect(accept).toHaveCount(0);
    const calls=changes.filter(c=>c.method==="accept_city_commercial_pickup_order");assert.equal(calls.length,2);assert.equal(calls[0].key,calls[1].key);
    await expect(x.page.getByText("काम सर्वर पर दर्ज हुआ। नया रिकॉर्ड ऊपर है।")).toBeVisible();
    await x.page.reload();await x.mount();await expect(x.page.getByText("सर्वर के वर्तमान रिकॉर्ड दिख रहे हैं।")).toBeVisible();await expect(card(x.page,"ACCEPT")).toHaveCount(0);await x.close();
    console.log("PASS actual commercial seller acceptance via browser, lost response exact retry, cross-role denial");
  }else if(stage==="FULFIL"||stalePackQueue){
    const x=await open(browser,fixture.seller,"seller","orders",false,stalePackQueue?null:"pack_city_commercial_pickup");
    const pack=card(x.page,"PACK");await expect(pack).toBeVisible();await expect(pack.getByText("भुगतान और मौजूदा माल की सर्वर जाँच पास")).toBeVisible();
    await pack.locator("input[name=evidence]").fill("f".repeat(64));await pack.locator("input[name=confirmed]").check();
    await pack.locator("input[name=evidence]").fill("a".repeat(64));await expect(pack.locator("input[name=confirmed]")).not.toBeChecked();
    await pack.locator("input[name=confirmed]").check();await pack.getByRole("button",{name:"पैकिंग दर्ज करें"}).click();
    const refresh=x.page.getByRole("button",{name:"काम फिर देखें"});
    if(stalePackQueue){
      const readback=x.page.getByText("सर्वर ने पैकिंग की पुष्टि की। कार्यसूची का मिलान बाकी है। काम फिर देखें।",{exact:true});
      await expect(readback).toBeVisible();
      await expect(pack.locator("form")).toHaveCount(0);
      await refresh.click();
      await expect(readback).toBeVisible();
      await expect(pack.getByRole("button",{name:"पैकिंग दर्ज करें"})).toHaveCount(0);
    }else{
      await expect(pack.getByText(/सर्वर की पुष्टि नहीं मिली/)).toBeVisible();
      await expect(pack.getByRole("button",{name:"पैकिंग दर्ज करें"})).toBeDisabled();
      await expect(refresh).toBeFocused();
    }
    await refresh.click();
    await expect(pack).toHaveCount(0);
    const calls=changes.filter(c=>c.method==="pack_city_commercial_pickup");
    assert.equal(calls.length,1);
    if(!stalePackQueue)await expect(x.page.getByText(/पहले अनुरोध की अंतिम पुष्टि अलग से बाकी हो सकती है/)).toBeVisible();
    else console.log("PASS PostgreSQL acknowledged one pack; delayed copies of the previous queue offered no write");
    await x.close();
    const c=await open(browser,fixture.counter,"franchise","operations",true,"handover_city_commercial_pickup");
    const hand=card(c.page,"HANDOVER");await expect(hand).toBeVisible();
    c.switchActor(fixture.other);await c.page.locator("[data-commercial-refresh]").click();
    await expect(c.page.getByText("सर्वर के वर्तमान रिकॉर्ड दिख रहे हैं।")).toBeVisible();await expect(hand).toHaveCount(0);
    c.switchActor(fixture.counter);await c.page.locator("[data-commercial-refresh]").click();await expect(hand).toBeVisible();
    const proof=hand.locator("input[name=proof]");await expect(proof).toHaveAttribute("type","password");
    await expect(hand.getByText("भुगतान और मौजूदा माल की सर्वर जाँच पास")).toBeVisible();
    await proof.fill(fixture.hash);await hand.locator("input[name=confirmed]").check();await hand.getByRole("button",{name:"सामान सौंपना दर्ज करें"}).click();
    await expect(hand.getByText(/सर्वर की पुष्टि नहीं मिली/)).toBeVisible();await expect(proof).toHaveValue("");
    const handoverRefresh=c.page.getByRole("button",{name:"काम फिर देखें"});
    await handoverRefresh.click();
    await proof.fill(fixture.secret);await hand.locator("input[name=confirmed]").check();await hand.getByRole("button",{name:"सामान सौंपना दर्ज करें"}).click();
    await expect(hand.getByText(/सर्वर की पुष्टि नहीं मिली/)).toBeVisible();await expect(proof).toHaveValue("");
    await handoverRefresh.click();
    await expect(hand).toHaveCount(0);
    const hs=changes.filter(c=>c.method==="handover_city_commercial_pickup");
    assert.equal(hs.length,2);assert.equal(hs[0].key,hs[1].key);
    await expect(c.page.getByText(/पहले अनुरोध की अंतिम पुष्टि अलग से बाकी हो सकती है/)).toBeVisible();
    assert.equal(await c.page.evaluate(()=>localStorage.length+sessionStorage.length),0);
    // Account switch while same panel remains mounted must clear stale records.
    c.switchActor(fixture.other);await c.page.locator("[data-commercial-refresh]").click();
    await expect(c.page.getByText("सर्वर के वर्तमान रिकॉर्ड दिख रहे हैं।")).toBeVisible();await expect(c.page.locator("[data-commercial-order]")).toHaveCount(0);await c.close();
    console.log(stalePackQueue?
      "PASS actual desktop paid pack with stale queue + mobile independent handover, scoped proof and no persistence":
      "PASS actual commercial desktop paid pack with lost response and fresh queue + mobile independent raw-proof handover, hash denied, exact retry, no proof persistence, role scope");
  }else throw Error("bad stage");
 }finally{await browser.close();}
})().catch(e=>{console.error(String(e?.message??e).slice(0,500));process.exit(1);});
