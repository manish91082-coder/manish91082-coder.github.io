// Actual Hindi rich shell with intercepted synthetic TEST routes.
const {chromium}=require("playwright");
const fs=require("node:fs");
const path=require("node:path");
const assert=require("node:assert/strict");
const {createHash}=require("node:crypto");
const root=path.resolve(__dirname,"..");
const origin="https://gs-pickup-shortage.invalid",base=origin+"/gramsetu/marketplace/";
const sourceSha=require("node:child_process").execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim();
const id=n=>String(n).padStart(8,"0")+"-1111-4111-8111-111111111111";
const BUYER=id(1),FINANCE=id(2),OTHER=id(3),ORDER=id(4),DEFAULT=id(5);
const operations={list:"list_my_city_test_pickup_shortages",choose:"choose_my_city_test_pickup_shortage"};
const mime={".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".json":"application/json",".html":"text/html;charset=utf-8",".svg":"image/svg+xml",".webp":"image/webp"};

async function run(browser,width){
 const ctx=await browser.newContext({viewport:{width,height:860},serviceWorkers:"block"});
 let actor=BUYER,admit=false,lost=true,revoked=false,hold=null,holdChoice=null,failList=false;
 const writes=[],calls=[],errors=[];
 const prefix={expected_units:3,counted_units:1,product_name:"सिंथेटिक कपड़ा",buyer_choice:null};
 let row={...prefix,order_id:ORDER,order_number:"QA-CHOICE",choice_until:new Date(Date.now()+120000).toISOString(),status:"CHOICE_PENDING"};
 const expired={...prefix,order_id:DEFAULT,order_number:"QA-EXPIRED",choice_until:new Date(Date.now()-60000).toISOString(),status:"REFUND_REVIEW"};
 const liveExpiry={...prefix,order_id:id(6),order_number:"QA-LIVE-EXPIRY",choice_until:new Date(Date.now()+120000).toISOString(),status:"CHOICE_PENDING"};
 const config=()=>{
  const manifest={version:"GS_VILLAGE_CITY_ROUTE_MANIFEST_V8",mode:"test",origin,sourceSha,audience:"full_synthetic",reviewSha256:"b".repeat(64),
   routes:{guest:[],private:["list_my_city_commercial_orders"],operations:admit?Object.values(operations):[],auth:["session"],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}};
  const raw=JSON.stringify(manifest),digest=createHash("sha256").update(raw).digest("hex");
  return fs.readFileSync(path.join(root,"rich-city-build.js"),"utf8").replace("export const RICH_CITY_BUILD=null;","export const RICH_CITY_BUILD="+JSON.stringify({enabled:true,rpcMode:"same_origin_village_city_v8",mode:"test",origin,sourceSha,authUrl:origin+"/api/gramsetu/auth",routeManifestJson:raw,routeManifestSha256:digest})+";");
 };
 await ctx.route("**/*",async route=>{
  const q=route.request(),u=new URL(q.url());
  if(u.origin!==origin)return route.abort();
  const json=(data,status=200)=>route.fulfill({status,contentType:"application/json",body:JSON.stringify(data)});
  try{
   if(u.pathname.startsWith("/api/")){
    if(u.pathname==="/api/gramsetu/auth/session")return json({userId:actor,expiresAtMs:Date.now()+60000});
    const headers=await q.allHeaders(),name=u.pathname.split("/").at(-1),args=q.postDataJSON();
    assert.equal(headers["x-gramsetu-expected-actor"],actor);
    assert.equal(headers.authorization,undefined);
    if(name==="list_my_city_commercial_orders")return json({value:[]});
    assert.equal(u.pathname,"/api/gramsetu/ops/private/"+name);
    assert(Object.values(operations).includes(name));
    calls.push({name,actor});
    if(name===operations.list){
     assert.equal(args.p_limit,20);
     const value=actor===BUYER&&args.p_role==="BUYER"?[row,expired,liveExpiry]:
      actor===FINANCE&&args.p_role==="FINANCE"?(revoked?[]:[expired]):[];
     if(hold){const h=hold;hold=null;h.seen();await h.wait;}
     if(failList){failList=false;return json({error:"synthetic unavailable"},503);}
     return json({value});
    }
    assert.equal(name,operations.choose);
    assert.equal(actor,BUYER);assert.equal(args.p_confirmed,true);assert.equal(args.p_order,ORDER);
    assert.equal(args.p_choice,"WAIT_FOR_FULL_ORDER");
    writes.push(args);
    if(holdChoice){const h=holdChoice;holdChoice=null;h.seen();await h.wait;}
    if(lost){lost=false;return json({error:"unknown"},503);}
    row={...row,buyer_choice:args.p_choice,status:args.p_choice};
    return json({value:ORDER});
   }
   const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,""))||"index.html";
   if(rel==="rich-city-build.js")return route.fulfill({contentType:"text/javascript",body:config()});
   const file=path.join(root,rel==="index.html"?"rich-city-index.html":rel);
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:""});
   return route.fulfill({contentType:mime[path.extname(file)]||"application/octet-stream",body:fs.readFileSync(file)});
  }catch(error){errors.push(error.message);return route.abort();}
 });
 const page=await ctx.newPage();page.on("pageerror",e=>errors.push(e.message));page.setDefaultTimeout(10000);
 const open=async route=>{await page.goto(base+"#"+route);await page.reload();};
 const buyer=page.locator("[data-city-pickup-shortage=BUYER]");
 const finance=page.locator("[data-city-pickup-shortage=FINANCE]");
 const choice=buyer.locator("[data-shortage-order='"+ORDER+"']");
 const defaulted=buyer.locator("[data-shortage-order='"+DEFAULT+"']");
 const changing=buyer.locator("[data-shortage-order='"+id(6)+"']");
 await open("/workspace/customer/orders");
 await page.locator("[data-rich-city-panel]").waitFor();
 assert.equal(await buyer.count(),0);assert.equal(calls.length,0);
 admit=true;await open("/workspace/customer/orders");
 await choice.getByText("ऑर्डर में 3 इकाइयाँ · पिकअप पर 1 गिनी गईं",{exact:true}).waitFor();
 await defaulted.getByText(/धनवापसी जारी होने की पुष्टि बाकी/).waitFor();
 assert.equal(await defaulted.getByRole("button").count(),0);
 const refreshBuyer=buyer.getByRole("button",{name:"कम सामान की स्थिति फिर देखें"});
 const initialReads=calls.length;
 let refreshSeen,finishRefresh;
 const refreshStarted=new Promise(resolve=>{refreshSeen=resolve;});
 hold={seen:refreshSeen,wait:new Promise(resolve=>{finishRefresh=resolve;})};
 failList=true;
 try{
  await refreshBuyer.press("Enter");await refreshStarted;
  assert.equal(await refreshBuyer.getAttribute("aria-disabled"),"true");
  assert(await refreshBuyer.evaluate(el=>el===document.activeElement));
  assert.equal(await choice.getByRole("button",{name:"पसंद दर्ज करें"}).isDisabled(),true);
  await refreshBuyer.press("Enter");
  assert.equal(calls.length,initialReads+1);
 }finally{finishRefresh();}
 await buyer.getByText(/कम सामान की मौजूदा स्थिति की पुष्टि नहीं मिली/).waitFor();
 assert(await refreshBuyer.evaluate(el=>el===document.activeElement));
 assert.equal(await buyer.locator("form").count(),0);
 assert.equal(writes.length,0);
 await refreshBuyer.press("Enter");
 await choice.getByRole("button",{name:"पसंद दर्ज करें"}).waitFor();
 assert.equal(await choice.getByRole("checkbox").isChecked(),false);
 assert.equal(calls.length,initialReads+2);
 console.log("PASS failed shortage refresh removes stale choices and an explicit read restores an unconfirmed form",width);
 liveExpiry.choice_until=new Date(Date.now()+1200).toISOString();
 await buyer.getByRole("button",{name:"कम सामान की स्थिति फिर देखें"}).click();
 await changing.getByRole("button",{name:"पसंद दर्ज करें"}).waitFor();
 liveExpiry.status="REFUND_REVIEW";
 await changing.getByText(/धनवापसी जारी होने की पुष्टि बाकी/).waitFor();
 assert.equal(writes.length,0);
 const select=choice.getByLabel("पसंद",{exact:true});
 const submit=choice.getByRole("button",{name:"पसंद दर्ज करें"});
 const check=choice.getByRole("checkbox");
 await select.selectOption("WAIT_FOR_FULL_ORDER");await submit.click();assert.equal(writes.length,0);
 for(const mode of ["failed","reconnect","changed selection"]){
  let seen,release;
  const started=new Promise(resolve=>{seen=resolve;});
  hold={seen,wait:new Promise(resolve=>{release=resolve;})};
  await select.selectOption("WAIT_FOR_FULL_ORDER");await check.check();await submit.press("Enter");await started;
  try{
   if(mode==="failed")failList=true;
   if(mode==="reconnect")await page.evaluate(()=>{window.dispatchEvent(new Event("offline"));window.dispatchEvent(new Event("online"));});
   if(mode==="changed selection")await select.evaluate(el=>{el.value="REFUND_REVIEW";});
  }finally{release();}
  await buyer.getByText(/नई सूची खोलें/).waitFor({timeout:5000});
  assert.equal(writes.length,0,mode);
  assert.equal(await submit.count(),0);
  await refreshBuyer.click();await submit.waitFor();
 }
 console.log("PASS delayed shortage read failure, reconnect or changed selection sends no choice",width);
 const original=row;
 for(const changed of [{counted_units:2},{expected_units:4},{product_name:"QA changed"},{order_number:"QA-other"},
   {choice_until:new Date(Date.now()+60000).toISOString()},{choice_until:"2096-02-30T00:00:00Z"},
   {choice_until:new Date(Date.now()-1000).toISOString()},{status:"WAIT_FOR_FULL_ORDER",buyer_choice:"WAIT_FOR_FULL_ORDER"},
   {status:"WAIT_FOR_FULL_ORDER",buyer_choice:null},{order_id:[ORDER]},{order_id:id(9)}]){
  row={...original,...changed};
  await select.selectOption("WAIT_FOR_FULL_ORDER");await check.check();await submit.press("Enter");

  await buyer.getByText(/नई सूची खोलें|पसंद दर्ज होने की पुष्टि नहीं मिली/).first().waitFor({timeout:5000});
  assert.equal(writes.length,0,"changed shortage must not dispatch "+Object.keys(changed)[0]);
  assert.equal(await submit.count(),0);
  assert(await refreshBuyer.evaluate(el=>el===document.activeElement));
  row=original;await refreshBuyer.press("Enter");await submit.waitFor();
 }
 await select.selectOption("WAIT_FOR_FULL_ORDER");
 console.log("PASS changed pickup quantities, identity, deadline and status require fresh consent",width);
 let choiceSeen,finishChoice;
 const choiceStarted=new Promise(resolve=>{choiceSeen=resolve;});
 holdChoice={seen:choiceSeen,wait:new Promise(resolve=>{finishChoice=resolve;})};
 const callsBeforeChoice=calls.length;
 try{
  await check.check();await submit.press("Enter");await choiceStarted;
  assert(await refreshBuyer.evaluate(el=>el===document.activeElement));
  assert.equal(await refreshBuyer.getAttribute("aria-disabled"),"true");
  await refreshBuyer.press("Enter");
  assert.deepEqual(calls.slice(callsBeforeChoice).map(c=>c.name),[operations.list,operations.choose],"one fresh read and one choice despite repeated Enter");
 }finally{finishChoice();}
 await buyer.getByText(/पसंद दर्ज होने की पुष्टि नहीं मिली/).waitFor();
 assert(await refreshBuyer.evaluate(el=>el===document.activeElement),"uncertain choice must leave focus on the shortage refresh");
 assert.equal(writes.length,1);
 await select.selectOption("REFUND_REVIEW");await check.check();await submit.click();
 await buyer.getByText(/वही पसंद चुनें/).waitFor();assert.equal(writes.length,1);
 await select.selectOption("WAIT_FOR_FULL_ORDER");await check.check();await submit.press("Enter");
 await buyer.getByText("आपकी पसंद सर्वर पर दर्ज हुई।",{exact:true}).waitFor();
 assert(await refreshBuyer.evaluate(el=>el===document.activeElement),"saved choice must leave focus on the shortage refresh");
 assert.deepEqual(writes[0],writes[1]);assert.equal(await submit.count(),0);
 const recorded=row;row=original;await refreshBuyer.click();
 await buyer.getByText(/नई सूची खोलें/).waitFor({timeout:5000});
 assert.equal(await submit.count(),0);
 row=recorded;await refreshBuyer.click();
 await choice.getByText(/पूरा सामान मिलने तक इंतज़ार चुना/).waitFor();
 await open("/workspace/customer/orders");
 await choice.getByText(/पूरा सामान मिलने तक इंतज़ार चुना/).waitFor();

 actor=FINANCE;await open("/workspace/finance/refund-status");
 await finance.getByText("ऑर्डर QA-EXPIRED",{exact:true}).waitFor();
 assert.equal(await finance.locator("form").count(),0);
 assert.equal(await finance.getByText("ऑर्डर QA-CHOICE",{exact:true}).count(),0);
 assert.equal(await finance.getByRole("button").count(),1);
 revoked=true;await finance.getByRole("button").click();
 await finance.getByText("अभी कोई मामला नहीं मिला।",{exact:true}).waitFor();
 revoked=false;
 let seen,release;
 const started=new Promise(resolve=>{seen=resolve;});const wait=new Promise(resolve=>{release=resolve;});
 hold={seen,wait};
 await finance.getByRole("button").click();await started;
 actor=OTHER;
 await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
 release();
 await open("/workspace/finance/refund-status");
 await finance.getByText("अभी कोई मामला नहीं मिला।",{exact:true}).waitFor();
 assert.equal(await page.getByText("ऑर्डर QA-EXPIRED",{exact:true}).count(),0);
 assert.equal(writes.length,2);assert.deepEqual(errors,[]);
 // Direct adapter intentionally returns the same mutable object on every read.
 await page.route(base+"shortage-component",r=>r.fulfill({contentType:"text/html",body:"<main></main>"}));
 await page.goto(base+"shortage-component");
 const outcome=await page.evaluate(async({actor,entry,operations})=>{
  const {mountCityPickupShortage}=await import("./city-commercial-operations.js");
  const panel=document.querySelector("main"),writes=[];
  let pause=false,release,readback=false,pauseOwner=false,finishOwner,unknown=false;
  const mount=mountCityPickupShortage(panel,{actor,role:"BUYER",isCurrent:()=>true,getSession:async()=>{
   if(pauseOwner){pauseOwner=false;await new Promise(resolve=>{finishOwner=resolve;});}
   return {user:{id:actor}};
  },
   callRpc:async(name,args)=>{
    if(name===operations.choose){
     writes.push(args);if(unknown)throw Error("lost");entry.status=entry.buyer_choice=args.p_choice;pause=readback;return args.p_order;
    }
    if(name!==operations.list)throw Error(name);
    if(pause){pause=false;await new Promise(resolve=>{release=resolve;});}
    return [entry];
   }});
  const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
  const refresh=async()=>{panel.querySelector("button").click();await tick();};
  const submit=async()=>{
   panel.querySelector("select").value="WAIT_FOR_FULL_ORDER";
   panel.querySelector("input").checked=true;
   panel.querySelector("form button").click();await tick();
  };
  const hide=()=>{
   window.dispatchEvent(new Event("pagehide"));window.dispatchEvent(new Event("pageshow"));
  };
  await tick();pause=true;await submit();entry.counted_units=2;release();await tick();
  if(writes.length)return {unexpected:writes.length};
  const suppressed=!panel.querySelector("form");
  for(const offset of ["+14:59","-14:01"]){
   entry.choice_until="2099-01-01T12:00:00"+offset;await refresh();
   if(panel.querySelector("form"))throw Error("invalid offset accepted");
  }
  entry.choice_until="2099-01-01T12:00:00+14:00";
  pause=true;await refresh();hide();release();await tick();
  const lateList=!panel.querySelector("article");
  await refresh();readback=true;await submit();hide();release();await tick();
  const lateSaved=!panel.querySelector("article");
  const recorded={...entry};
  entry.status="CHOICE_PENDING";entry.buyer_choice=null;await refresh();
  const noReplay=!panel.querySelector("form");
  Object.assign(entry,recorded);await refresh();
  const confirmed=panel.textContent.includes("पूरा सामान मिलने तक इंतज़ार चुना");
  const hiddenOwner=async()=>{
   pauseOwner=true;await refresh();
   Object.defineProperty(document,"hidden",{configurable:true,value:true});
   document.dispatchEvent(new Event("visibilitychange"));
   finishOwner();await tick();
   delete document.hidden;document.dispatchEvent(new Event("visibilitychange"));await tick();
   if(panel.querySelector("article"))throw Error("late hidden owner repainted");
   await refresh();
  };
  entry.status="CHOICE_PENDING";entry.buyer_choice=null;
  await hiddenOwner();
  if(panel.querySelector("form")||!panel.querySelector("button"))throw Error("hidden owner lost acknowledged state");
  const acknowledgedWrites=writes.length;
  entry.order_id=actor;unknown=true;await refresh();await submit();
  await hiddenOwner();await submit();
  if(writes.length!==3||JSON.stringify(writes[1])!==JSON.stringify(writes[2]))throw Error("hidden owner lost unknown request");
  mount.dispose();
  return {suppressed,lateList,lateSaved,noReplay,confirmed,writes:acknowledgedWrites};
 },{actor:BUYER,entry:original,operations});
 assert.deepEqual(outcome,{suppressed:true,lateList:true,lateSaved:true,noReplay:true,confirmed:true,writes:1});
 console.log("PASS mutable shortage adapter, offset limits and interrupted list/acknowledged readback",width);
 await ctx.close();
 console.log("PASS Hindi shortage count, deadline/server default, confirmation, exact retry, finance read-only, revocation and account disposal",width);
}
(async()=>{
 assert.match(sourceSha,/^[a-f0-9]{40}$/);
 const browser=await chromium.launch({executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
 try{for(const width of [390,1440])await run(browser,width);}
 finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
