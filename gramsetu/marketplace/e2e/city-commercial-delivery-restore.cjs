const assert=require("node:assert/strict");const {chromium}=require("playwright");const {expect}=require("@playwright/test");
const base=new URL(process.env.GRAMSETU_DELIVERY_FRONTEND),gateway=new URL(process.env.GRAMSETU_DELIVERY_GATEWAY);
for(const e of [base,gateway])assert(e.protocol==="http:"&&e.hostname==="127.0.0.1"&&e.port&&!e.username&&!e.password&&!e.search&&!e.hash);
const fixture=JSON.parse(process.env.GRAMSETU_DELIVERY_FIXTURE),stage=process.env.GRAMSETU_DELIVERY_STAGE;
(async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"],executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE||undefined});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});const page=await ctx.newPage();let actor=fixture.owner,holdRefresh=false,reads=0;
  let notifyRefresh,releaseRefresh;
  const refreshStarted=new Promise(resolve=>{notifyRefresh=resolve;});
  const refreshReleased=new Promise(resolve=>{releaseRefresh=resolve;});
  await page.route("**/*",async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==base.origin)return route.abort();
   if(req.method()==="GET"&&["/","/city-commercial-delivery.js"].includes(url.pathname))return route.continue();
   if(req.method()!=="POST"||!["/rpc/session","/rpc/read_my_city_commercial_delivery_status"].includes(url.pathname))return route.abort();
   assert.deepEqual(req.postDataJSON(),{});
   if(url.pathname==="/rpc/read_my_city_commercial_delivery_status"){
    reads++;
    if(holdRefresh){notifyRefresh();await refreshReleased;}
   }
   return route.fulfill({response:await route.fetch({url:new URL(url.pathname.slice(5),gateway).href,headers:{"content-type":"application/json","x-fixture-actor":actor},maxRedirects:0})});
  });
  await page.goto(base.href);
  const mount=()=>page.evaluate(async()=>{
   const module=await import("/city-commercial-delivery.js"),panel=document.querySelector("#delivery");
   module.mountCityCommercialDelivery(panel,"delivery","overview",{enabled:false,mode:"test",getSession(){throw Error("unexpected")},callRpc(){throw Error("unexpected")}});
   if(panel.childElementCount)throw Error("disabled mount rendered");
   const rpc=async(name,args={})=>{const r=await fetch("/rpc/"+name,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(args),cache:"no-store",redirect:"error"});if(!r.ok)throw Error("request failed");return r.json();};
   window.delivery=module.mountCityCommercialDelivery(panel,"delivery","overview",{enabled:true,mode:"test",getSession:()=>rpc("session"),callRpc:rpc});
  });
  await mount();
  const card=page.locator("[data-delivery-enrollment='"+fixture.enrollment+"']");
  await expect(card).toBeVisible();
  if(stage==="VERIFIED"){
   await expect(card.getByText("डिलीवरी साथी की क्षमता सत्यापित; सेवा शुरू नहीं।")).toBeVisible();
   await expect(card.locator("[data-delivery-pin='456001']").getByText("क्षेत्र की समीक्षा पास, सेवा शुरू नहीं")).toBeVisible();
   await expect(card.getByText("सत्यापित परिवहन प्रकार",{exact:true})).toBeVisible();
  }else if(stage==="REVOKED"){
   await expect(card.getByText("पुरानी क्षमता की नई जाँच जरूरी; सेवा शुरू नहीं।")).toBeVisible();
   await expect(card.locator("[data-delivery-pin='456001']").getByText("नई जाँच जरूरी")).toBeVisible();
  }else{
   const rejected=stage==="REJECTED";
   assert(rejected||stage==="WITHDRAWN");
   const heading=rejected?"आवेदन मंज़ूर नहीं":"आवेदन वापस";
   const message=rejected?"आवेदन की समीक्षा पूरी हुई। डिलीवरी सेवा शुरू नहीं हुई।":"आवेदन वापस लिया गया है। डिलीवरी सेवा शुरू नहीं हुई।";
   async function checkTerminalState(){
    await expect(card.getByRole("heading",{name:heading,exact:true})).toBeVisible();
    await expect(card.getByText(message,{exact:true})).toBeVisible();
    await expect(card.getByText(/प्रमाण की मंज़ूरी बाकी|पुरानी क्षमता की नई जाँच जरूरी/)).toHaveCount(0);
   }
   await checkTerminalState();
   await page.reload();
   await mount();
   await checkTerminalState();
  }
  if(stage==="REVOKED"||stage==="WITHDRAWN"){
   assert.equal(await card.getByText("सत्यापित परिवहन प्रकार",{exact:true}).count(),0);
   await expect(card.getByText("पिछली जाँच का परिवहन प्रकार",{exact:true})).toBeVisible();
   await expect(card.getByText("पिछली जाँच में दर्ज दैनिक क्षमता",{exact:true})).toBeVisible();
   await expect(card.locator("[data-delivery-pin='456001']").getByText("पिछली जाँच की दैनिक क्षमता: 6 (सेवा का वादा नहीं)",{exact:true})).toBeVisible();
  }
  const refresh=page.getByRole("button",{name:"स्थिति फिर देखें"});
  const before=reads;
  holdRefresh=true;
  await refresh.press("Enter");
  await refreshStarted;
  try{
   await expect(refresh).toBeFocused();
   await expect(refresh).toHaveAttribute("aria-disabled","true");
   await expect(card).toHaveCount(0);
   await page.keyboard.press("Enter");
  }finally{holdRefresh=false;releaseRefresh();}
  await expect(card).toBeVisible();
  await expect(refresh).toBeFocused();
  await expect(refresh).toBeEnabled();
  assert.equal(reads,before+1);
  actor=fixture.other;await refresh.click();
  await expect(page.getByText("आपके खाते में डिलीवरी साथी का आवेदन नहीं मिला।")).toBeVisible();await expect(card).toHaveCount(0);
  await page.unrouteAll({behavior:"wait"});await ctx.close();
  console.log("PASS mobile Chromium delivery status "+stage+", keyboard refresh, no home delivery claim, account switch clears");
 }finally{await browser.close();}
})().catch(e=>{console.error(String(e?.message??e).slice(0,500));process.exit(1);});
