// Actual Hindi rich shell with intercepted synthetic TEST routes.
const {chromium}=require("playwright");
const fs=require("node:fs");
const path=require("node:path");
const assert=require("node:assert/strict");
const {createHash}=require("node:crypto");
const root=path.resolve(__dirname,"..");
const origin="https://gs-made-to-order.invalid",base=origin+"/gramsetu/marketplace/";
const sourceSha=require("node:child_process").execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim();
const id=n=>String(n).padStart(8,"0")+"-1111-4111-8111-111111111111";
const BUYER=id(1),SELLER=id(2),OTHER=id(3),OPTION=id(4),ENQUIRY=id(5);
const operations={
 options:"list_city_test_make_to_order_options",enquiry:"submit_my_city_test_make_to_order",
 history:"list_my_city_test_make_to_order",estimate:"record_city_test_make_to_order_estimate",
};
const mime={".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".json":"application/json",".html":"text/html;charset=utf-8",".svg":"image/svg+xml",".webp":"image/webp"};

async function run(browser,width){
 const ctx=await browser.newContext({viewport:{width,height:860},serviceWorkers:"block"});
 let actor=BUYER,admit=false,lost=true,row=null,hold=null;
 const writes=[],calls=[],errors=[];
 const product={product_name:"जाँचा कारीगर उत्पाद",sku_code:"QA-MADE",seller_name:"जाँची दुकान"};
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
    if(name===operations.options)return json({value:actor===BUYER?[{...product,option_id:OPTION,max_quantity:5}]:[]});
    if(name===operations.history){
     const value=row&&((actor===BUYER&&args.p_role==="BUYER")||(actor===SELLER&&args.p_role==="SELLER"))?[row]:[];
     if(hold){const h=hold;hold=null;h.seen();await h.wait;}
     return json({value});
    }
    assert.equal(args.p_confirmed,true);
    writes.push({name,actor,args});
    if(name===operations.enquiry){
     assert.equal(actor,BUYER);assert.equal(args.p_option,OPTION);assert.equal(args.p_quantity,2);
     row={...product,enquiry_id:ENQUIRY,quantity:2,submitted_at:new Date().toISOString(),status:"ENQUIRED",estimate:null};
     if(lost){lost=false;return json({error:"unknown"},503);}
     return json({value:ENQUIRY});
    }
    assert.equal(actor,SELLER);assert.equal(args.p_enquiry,ENQUIRY);
    assert.equal(args.p_total_minor,4575);assert.equal(args.p_lead_days,8);
    const remaining=Date.parse(args.p_valid_until)-Date.now();
    assert(remaining<=15*60000&&remaining>14*60000,"seller validity remains 15 minutes");
    row={...row,status:"ESTIMATE_READY",estimate:{total_minor:args.p_total_minor,lead_days:args.p_lead_days,valid_until:args.p_valid_until,currency:"INR"}};
    return json({value:ENQUIRY});
   }
   const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,""))||"index.html";
   if(rel==="rich-city-build.js")return route.fulfill({contentType:"text/javascript",body:config()});
   const file=path.join(root,rel==="index.html"?"rich-city-index.html":rel);
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:""});
   return route.fulfill({contentType:mime[path.extname(file)]||"application/octet-stream",body:fs.readFileSync(file)});
  }catch(error){errors.push(error.message);return route.abort();}
 });
 const page=await ctx.newPage();page.on("pageerror",e=>errors.push(e.message));page.setDefaultTimeout(10000);
 const open=async role=>{await page.goto(base+"#/workspace/"+role+"/orders");await page.reload();};
 const buyer=page.locator("[data-city-made-to-order=BUYER]");
 const seller=page.locator("[data-city-made-to-order=SELLER]");
 const option=buyer.locator("[data-make-option]");
 await open("customer");
 await page.locator('[data-rich-city-panel]').waitFor();
 assert.equal(await buyer.count(),0);assert.equal(calls.length,0);
 admit=true;await open("customer");await option.waitFor();
 assert.equal(await buyer.getByRole("button",{name:/थैले|भुगतान/}).count(),0);
 await option.getByLabel("मात्रा").fill("2");
 await option.getByRole("button",{name:"सिर्फ़ पूछताछ भेजें"}).click();
 assert.equal(writes.length,0);
 await option.getByRole("checkbox").check();
 await option.getByRole("button",{name:"सिर्फ़ पूछताछ भेजें"}).click();
 await buyer.getByText(/सर्वर की पुष्टि अभी नहीं मिली/).waitFor();
 assert.equal(writes.length,1);
 await option.getByLabel("मात्रा").fill("3");
 await option.getByRole("checkbox").check();
 await option.getByRole("button",{name:"सिर्फ़ पूछताछ भेजें"}).click();
 await buyer.getByText(/पहले भेजे गए विवरण/).waitFor();
 assert.equal(writes.length,1);
 await option.getByLabel("मात्रा").fill("2");
 await option.getByRole("checkbox").check();
 await option.getByRole("button",{name:"सिर्फ़ पूछताछ भेजें"}).click();
 await buyer.getByText("आपकी पूछताछ सर्वर में दर्ज हुई।",{exact:true}).waitFor();
 assert.deepEqual(writes[0].args,writes[1].args);
 actor=SELLER;await open("seller");
 const reply=seller.locator("[data-make-enquiry]");
 const amount=reply.getByLabel("कुल रकम (रुपये)");
 await amount.fill("४५.७५६");
 const leadDays=reply.getByLabel("बनाने का अनुमानित समय (दिन)");
 const validity=reply.getByLabel("अनुमान कितने मिनट तक मान्य है?");
 const confirmEstimate=reply.getByRole("checkbox");
 const sendEstimate=reply.getByRole("button",{name:"अनुमान दर्ज करें"});
 await leadDays.fill("8");
 await validity.fill("15");
 await reply.getByRole("checkbox").check();
 await reply.getByRole("button",{name:"अनुमान दर्ज करें"}).click();
 assert.equal(await amount.evaluate(input=>input.validity.patternMismatch),true);
 assert.equal(writes.length,2);
 await amount.fill("४५.७५");
 assert.equal(await amount.evaluate(input=>input.validity.valid),true,"Hindi digits must be accepted as rupees and paise");
 for(const [days,minutes] of [["१८१","१५"],["८","१४४१"]]){
  await leadDays.fill(days);
  await validity.fill(minutes);
  await confirmEstimate.check();
  await sendEstimate.click();
  await reply.locator('input[type="checkbox"]:not(:checked)').waitFor({timeout:4000});
  await seller.getByText("रकम जाँचें। बनाने का समय 1 से 180 दिन और अनुमान की वैधता 1 से 1440 मिनट रखें। फिर पुष्टि करें।",{exact:true}).waitFor({timeout:4000});
  assert.equal(writes.length,2,"out-of-range duration sends no estimate");
  assert.equal(await confirmEstimate.isChecked(),false);
 }
 await leadDays.fill("८");
 await validity.fill("१५");
 assert.equal(await leadDays.inputValue(),"८");
 assert.equal(await validity.inputValue(),"१५");
 assert.equal(await confirmEstimate.isChecked(),false);
 await reply.getByRole("checkbox").check();
 await reply.getByRole("button",{name:"अनुमान दर्ज करें"}).click();
 await seller.getByText("लिखित अनुमान सर्वर में दर्ज हुआ।",{exact:true}).waitFor();
 assert.equal(writes.length,3);
 actor=BUYER;await open("customer");
 await buyer.getByText("₹45.75",{exact:true}).waitFor();
 await buyer.getByText("8 दिन",{exact:true}).waitFor();
 const refresh=buyer.getByRole("button",{name:"पूछताछ की स्थिति फिर देखें"});
 const initialHistoryReads=calls.filter(call=>call.name===operations.history).length;
 let refreshSeen,finishRefresh;
 const refreshStarted=new Promise(resolve=>{refreshSeen=resolve;});
 const refreshWait=new Promise(resolve=>{finishRefresh=resolve;});
 hold={seen:refreshSeen,wait:refreshWait};
 await refresh.press("Enter");
 await refreshStarted;
 try{
  assert.equal(await refresh.getAttribute("aria-disabled"),"true");
  assert.equal(await refresh.evaluate(button=>button===document.activeElement),true);
  await page.keyboard.press("Enter");
  assert.equal(await refresh.evaluate(button=>button===document.activeElement),true);
 }finally{finishRefresh();}
 await buyer.getByText("मौजूदा पूछताछ की स्थिति दिख रही है।",{exact:true}).waitFor();
 assert.equal(await refresh.getAttribute("aria-disabled"),null);
 assert.equal(await refresh.evaluate(button=>button===document.activeElement),true);
 assert.equal(calls.filter(call=>call.name===operations.history).length,initialHistoryReads+1);
 assert.equal(writes.length,3);
 await buyer.getByText("₹45.75",{exact:true}).waitFor();

 const enquiryCard=buyer.locator("[data-make-enquiry]");
 const previousEstimate=row.estimate;
 await enquiryCard.getByText("अनुमान की वैधता",{exact:true}).waitFor({timeout:4000});
 for(const history of [
  {status:"EXPIRED",validUntil:new Date(Date.now()-60000).toISOString(),message:"इस अनुमान की वैधता खत्म हो गई है।"},
  {status:"UNAVAILABLE",validUntil:previousEstimate.valid_until,message:"पूछताछ का यह विकल्प अभी उपलब्ध नहीं है।"},
 ]){
  row={...row,status:history.status,estimate:{...previousEstimate,valid_until:history.validUntil}};
  await refresh.click();
  await enquiryCard.getByText("पुराना अनुमान · अभी लागू नहीं",{exact:true}).waitFor({timeout:4000});
  await enquiryCard.getByText(history.message,{exact:true}).waitFor({timeout:4000});
  await enquiryCard.getByText("पहले दर्ज वैधता",{exact:true}).waitFor({timeout:4000});
  assert.equal(await enquiryCard.getByText("अनुमान की वैधता",{exact:true}).count(),0);
  await enquiryCard.getByText("₹45.75",{exact:true}).waitFor({timeout:4000});
  assert.equal(writes.length,3);
 }

 let seen,release;
 const started=new Promise(resolve=>{seen=resolve;});
 const wait=new Promise(resolve=>{release=resolve;});
 hold={seen,wait};
 await buyer.getByRole("button",{name:"पूछताछ की स्थिति फिर देखें"}).click();
 await started;
 actor=OTHER;
 await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));
 release();
 await open("customer");
 await buyer.getByText("अभी कोई पूछताछ दर्ज नहीं है।",{exact:true}).waitFor();
 assert.equal(await page.getByText("₹45.75",{exact:true}).count(),0);
 assert.equal(writes.length,3);
 assert.deepEqual(errors,[]);
 await ctx.close();
 console.log("PASS Hindi made-to-order shell, closed manifest, explicit confirmation, same-request retry, seller estimate, keyboard refresh, buyer reload and identity disposal",width);
}
(async()=>{
 assert.match(sourceSha,/^[a-f0-9]{40}$/);
 const browser=await chromium.launch({executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
 try{for(const width of [390,1440])await run(browser,width);}
 finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
