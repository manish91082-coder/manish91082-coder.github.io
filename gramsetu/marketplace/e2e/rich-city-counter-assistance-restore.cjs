// Actual rich shell with separate synthetic buyer and counter browser contexts.
const {chromium}=require("playwright");
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {createHash}=require("node:crypto"),{execFileSync}=require("node:child_process");
const root=path.resolve(__dirname,"..");
const sourceSha=execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim();
const origin="https://gs-counter-assistance.invalid",base=origin+"/gramsetu/marketplace/";
const id=n=>String(n).padStart(8,"0")+"-1111-4111-8111-111111111111";
const A=id(1),C=id(2),X=id(3),S=id(4),SL=id(5),D=id(6),O=id(7),SELLER=id(8);
const sha=s=>createHash("sha256").update(s).digest("hex");
const terms="मंज़ूर कृत्रिम खरीद और वापसी शर्तें";
const ops={start:"start_my_city_test_counter_order",read:"read_city_test_counter_order",review:"review_city_test_counter_order",submit:"submit_my_city_test_counter_order"};
const regular=["list_my_city_commercial_pickup_slots","read_my_city_commercial_pickup_quote","submit_my_city_commercial_pickup","list_my_city_commercial_orders"];
const mime={".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".json":"application/json",".html":"text/html;charset=utf-8",".svg":"image/svg+xml",".webp":"image/webp"};
async function run(browser,width){
 const offer={id:S,sku_code:"QA-COUNTER",mode:"test",sale_model:"INDEPENDENT_SELLER_ONLINE",product_name:"कपड़ा",
  public_name:"कारीगर",district:"उज्जैन",village:"गाँव",net_quantity:1,quantity_unit:"piece",unit_price_minor:2500,
  tax_per_unit_minor:0,pickup_fee_minor:500,max_quantity:2,location_name:"जाँचा केंद्र"};
 const now=Date.now(),opens=new Date(now-10000).toISOString(),closes=new Date(now+1200000).toISOString();
 const quote={offer_scope_id:S,pickup_slot_id:SL,sku_code:offer.sku_code,mode:"test",sale_model:offer.sale_model,revision:1,
  terms_sha256:sha(terms),quantity:1,currency:"INR",unit_price_minor:2500,subtotal_minor:2500,tax_minor:0,
  pickup_fee_minor:500,total_minor:3000,pickup_site_name:offer.location_name,opens_at:opens,closes_at:closes,
  seller_of_record_id:SELLER,stock_owner_id:SELLER,invoice_issuer_id:SELLER,refund_owner_id:SELLER};
 const events=[],errors=[];
 let admitted=false,started=false,reviewed=false,placed=false,lost=true,startLost=true,staffRevoked=false;
 let releaseCounterRead;
 const counterReadGate=new Promise(resolve=>{releaseCounterRead=resolve;});
 let counterReadLost=true;
 let heldBuyerRead,heldBuyerSession;
 const config=()=>{
  const manifest={version:"GS_VILLAGE_CITY_ROUTE_MANIFEST_V8",mode:"test",origin,sourceSha,audience:"full_synthetic",reviewSha256:"b".repeat(64),
   routes:{guest:["list_city_commercial_pickup_offers"],private:regular,operations:admitted?Object.values(ops):[],auth:["session"],
    payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{[S]:{sha256:sha(terms),revision:1}}};
  const raw=JSON.stringify(manifest),build={enabled:true,rpcMode:"same_origin_village_city_v8",mode:"test",origin,sourceSha,
   authUrl:origin+"/api/gramsetu/auth",routeManifestJson:raw,routeManifestSha256:sha(raw)};
  return fs.readFileSync(path.join(root,"rich-city-build.js"),"utf8").replace("export const RICH_CITY_BUILD=null;","export const RICH_CITY_BUILD="+JSON.stringify(build)+";");
 };
 async function pageFor(actor){
  const ctx=await browser.newContext({viewport:{width,height:860},serviceWorkers:"block"});
  await ctx.route("**/*",async route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.origin!==origin)return route.abort();
   const j=(data,status=200)=>route.fulfill({status,contentType:"application/json",body:JSON.stringify(data)});
   try{
    if(u.pathname.startsWith("/api/")){
     if(u.pathname==="/api/gramsetu/auth/session"){
      if(actor===A&&heldBuyerSession){
       const gate=heldBuyerSession;heldBuyerSession=null;
       gate.started();await gate.released;
      }
      return j({userId:actor,expiresAtMs:Date.now()+60000});
     }
     const name=u.pathname.split("/").at(-1),args=request.postDataJSON(),headers=await request.allHeaders();
     if(name==="list_city_commercial_pickup_offers")return j({value:[offer]});
     assert.equal(headers["x-gramsetu-expected-actor"],actor);
     assert.equal(headers.authorization,undefined);
     if(name===regular[0])return j({value:[{slot_id:SL,opens_at:opens,closes_at:closes}]});
     if(name===regular[1])return j({value:quote});
     if(name===regular[3])return j({value:placed&&actor===A?[{...offer,quantity:1,order_id:O,order_number:"QA-CITY-COUNTER",amount_minor:3000,
      currency:"INR",order_status:"ORDER_CREATED",payment_status:"NOT_STARTED",seller_name:"कारीगर",pickup_site_name:offer.location_name}]:[]});
     assert.equal(u.pathname,"/api/gramsetu/ops/private/"+name);
     assert(Object.values(ops).includes(name));
     events.push({name,actor,args});
     if(name===ops.read){
      assert.equal(args.p_draft,D);
      if(args.p_role==="BUYER"?actor!==A:actor!==C||staffRevoked)return j({code:"AUTH_REQUIRED"},403);
      if(args.p_role==="COUNTER"&&counterReadLost){
       counterReadLost=false;await counterReadGate;return j({code:"unknown"},503);
      }
      if(actor===A&&heldBuyerRead){
       const gate=heldBuyerRead;heldBuyerRead=null;
       gate.started();await gate.released;
      }
      assert(started);
      const row={draft_id:D,status:placed?"ORDER_PLACED":reviewed?"COUNTER_REVIEWED":"AWAITING_COUNTER_REVIEW",
       quantity:1,product_name:"कपड़ा",seller_name:"कारीगर",pickup_site_name:offer.location_name,
       currency:"INR",total_minor:3000,opens_at:opens,closes_at:closes,expires_at:closes};
      return j({value:args.p_role==="BUYER"?{...row,reviewed_quote:quote,order_id:placed?O:null}:row});
     }
     assert.equal(args.p_confirmed,true);
     if(name===ops.start){
      assert.equal(actor,A);assert.deepEqual(args.p_reviewed_quote,quote);
      started=true;
      if(startLost){startLost=false;return j({code:"unknown"},503);}
      return j({value:D});
     }
     if(name===ops.review){
      assert.equal(actor,C);assert.equal(args.p_draft,D);
      reviewed=true;return j({code:"unknown"},503);
     }
     assert.equal(actor,A);assert(reviewed);assert.equal(args.p_draft,D);
     assert.deepEqual(args.p_reviewed_quote,quote);assert.match(args.p_proof_sha256,/^[a-f0-9]{64}$/);
     placed=true;
     if(lost){lost=false;return j({code:"unknown"},503);}
     return j({value:O});
    }
    const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,""))||"index.html";
    if(rel==="rich-city-build.js")return route.fulfill({contentType:"text/javascript",body:config()});
    if(rel==="commercial-artifacts/"+sha(terms)+".txt")return route.fulfill({contentType:"text/plain",body:terms});
    const file=path.join(root,rel==="index.html"?"rich-city-index.html":rel);
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:""});
    return route.fulfill({contentType:mime[path.extname(file)]||"application/octet-stream",body:fs.readFileSync(file)});
   }catch(error){errors.push(error.message);return route.abort();}
  });
  const page=await ctx.newPage();page.on("pageerror",e=>errors.push(e.message));page.setDefaultTimeout(12000);
  return {ctx,page};
 }
 const buyer=await pageFor(A),counter=await pageFor(C),other=await pageFor(X);
 const open=async (page,route)=>{await page.goto(base+"#"+route);await page.reload();};
 const b=buyer.page,c=counter.page,x=other.page;
 const review=c.locator("[data-city-counter-assist-review]");
 const assist=b.locator("[data-city-counter-assist-buyer]");
 const gate=()=>{
  let started,release;
  const observed=new Promise(resolve=>{started=resolve;});
  const released=new Promise(resolve=>{release=resolve;});
  return {started,release,observed,released};
 };
 await open(b,"/workspace/customer/orders");
 await b.locator("[data-rich-city-panel]").waitFor();
 assert.equal(await assist.count(),0);assert.equal(events.length,0);
 admitted=true;await open(b,"/commercial-city");
 await b.getByLabel("अपना पिन कोड").fill("456001");
 await b.getByRole("button",{name:"सामान खोजें",exact:true}).click();
 await b.getByRole("button",{name:"थैले में जोड़ें",exact:true}).click();
 await b.getByRole("button",{name:"कुल दाम और शर्तें देखें"}).click();
 await b.getByText(terms,{exact:true}).waitFor();
 const start=b.getByRole("button",{name:"काउंटर सहायता का मसौदा बनाएँ"});
 assert.equal(await b.getByRole("button",{name:"ऑर्डर भेजें",exact:true}).count(),1);
 await start.click();await b.getByText(/पहले दाम और शर्तों की पुष्टि/).waitFor();
 assert.equal(events.length,0);
 const startConsent=b.getByRole("checkbox");
 await startConsent.check();
 const delayedStart=heldBuyerSession=gate();
 await start.click();
 try{
  await delayedStart.observed;
  await startConsent.uncheck();
  await startConsent.check();
 }finally{delayedStart.release();}
 await b.getByText(/मसौदे की पुष्टि बदल गई|मसौदे की पुष्टि नहीं मिली/).waitFor();
 assert.equal(events.filter(e=>e.name===ops.start).length,0,'changed consent during the session check must not create a draft');
 assert.equal(await startConsent.isChecked(),false);
 await startConsent.check();
 await start.click();
 await b.getByText(/मसौदे की पुष्टि नहीं मिली/).waitFor();
 await start.click();await assist.waitFor();
 const starts=events.filter(e=>e.name===ops.start);
 assert.deepEqual(starts[0].args,starts[1].args);
 assert.equal(await assist.getByLabel("काउंटर मसौदे की पहचान").inputValue(),D);
 assert.equal(await b.getByRole("button",{name:"ऑर्डर भेजें",exact:true}).count(),0);

 await open(c,"/workspace/franchise/pickup-proof");
 await review.getByLabel("खरीदार से मिली मसौदे की पहचान").fill(D);
 const lookup=review.getByRole("button",{name:"मसौदा खोलें"});
 const counterReads=()=>events.filter(e=>e.name===ops.read&&e.actor===C).length;
 await lookup.focus();
 await c.keyboard.press("Enter");
 await c.waitForFunction(()=> {
  const button=document.querySelector('[data-city-counter-assist-review] form button');
  return button?.disabled||button?.getAttribute('aria-disabled')==='true';
 });
 assert.equal(await lookup.evaluate(el=>el===document.activeElement),true);
 assert.equal(await lookup.getAttribute("aria-disabled"),"true");
 await review.getByText(/मसौदा सर्वर से खुल रहा है/).waitFor();
 await c.keyboard.press("Enter");
 releaseCounterRead();
 await review.getByText(/यह मसौदा अभी नहीं खुला/).waitFor();
 assert.equal(counterReads(),1);
 assert.equal(await lookup.evaluate(el=>el===document.activeElement),true);
 await c.keyboard.press("Enter");
 await review.getByText("कपड़ा",{exact:true}).waitFor();
 assert.equal(await review.locator("input[type=tel],input[type=email]").count(),0);
 await review.getByRole("button",{name:"काउंटर समीक्षा दर्ज करें"}).click();
 assert.equal(events.filter(e=>e.name===ops.review).length,0);
 await review.getByRole("checkbox").check();
 const confirm=review.getByRole("button",{name:"काउंटर समीक्षा दर्ज करें"});
 await confirm.focus();
 await c.keyboard.press("Enter");
 await review.getByText(/समीक्षा की पुष्टि नहीं मिली/).waitFor();
 assert.equal(await lookup.evaluate(el=>el===document.activeElement),true);
 await c.keyboard.press("Enter");
 await review.getByText(/काउंटर की समीक्षा दर्ज है/).waitFor();
 assert.equal(events.filter(e=>e.name===ops.review).length,1);
 assert.equal(await lookup.evaluate(el=>el===document.activeElement),true);
 assert.equal(placed,false);
 staffRevoked=true;await review.getByRole("button",{name:"मसौदा खोलें"}).click();
 await review.getByText("कपड़ा",{exact:true}).waitFor({state:"detached"});
 staffRevoked=false;

 await open(x,"/workspace/customer/orders");
 const foreign=x.locator("[data-city-counter-assist-buyer]");
 await foreign.getByLabel("काउंटर मसौदे की पहचान").fill(D);
 await foreign.getByRole("button",{name:"काउंटर मसौदा जाँचें"}).click();
 await foreign.waitFor({state:"detached"});
 assert.equal(await x.getByText(terms,{exact:true}).count(),0);

 await open(b,"/workspace/customer/orders");
 const buyerDraft=assist.getByLabel("काउंटर मसौदे की पहचान");
 const buyerRead=assist.getByRole("button",{name:"काउंटर मसौदा जाँचें"});
 const buyerSend=assist.getByRole("button",{name:"अपने खाते से ऑर्डर भेजें"});
 const buyerConfirm=assist.getByRole("checkbox");
 const settled=()=>b.waitForFunction(()=>!Array.from(document.querySelectorAll("button")).find(
  button=>button.textContent==="स्थिति फिर जाँचें"
 )?.hasAttribute("aria-disabled"));
 await buyerDraft.fill(D);
 const delayedDraft=heldBuyerRead=gate();
 await buyerRead.click();
 try{
  await delayedDraft.observed;
  await buyerDraft.fill(X);
  await buyerDraft.fill(D);
 }finally{delayedDraft.release();}
 await settled();
 assert.equal(await assist.getByText(terms,{exact:true}).count(),0,'editing and restoring the draft must invalidate the in-flight read');
 assert.equal(await buyerSend.count(),0);
 await buyerRead.click();
 await assist.getByText(terms,{exact:true}).waitFor();
 await buyerSend.click();
 assert.equal(events.filter(e=>e.name===ops.submit).length,0);
 await buyerConfirm.check();
 const delayedSession=heldBuyerSession=gate();
 await buyerSend.click();
 try{
  await delayedSession.observed;
  await buyerConfirm.uncheck();
  await buyerConfirm.check();
 }finally{delayedSession.release();}
 await settled();
 assert.equal(events.filter(e=>e.name===ops.submit).length,0,'consent edited during session verification must require a new explicit submit');
 assert.equal(await buyerConfirm.isChecked(),false);
 await buyerConfirm.check();
 await assist.getByRole("button",{name:"अपने खाते से ऑर्डर भेजें"}).click();
 await assist.getByText(/ऑर्डर की पुष्टि अभी नहीं मिली/).waitFor();
 await assist.getByRole("button",{name:"काउंटर मसौदा जाँचें"}).click();
 await assist.getByRole("checkbox").check();
 await assist.getByRole("button",{name:"उसी ऑर्डर की पुष्टि फिर जाँचें"}).click();
 await b.getByText(/विक्रेता की मंज़ूरी बाकी · QA-CITY-COUNTER/).waitFor();
 const submissions=events.filter(e=>e.name===ops.submit);
 assert.equal(submissions.length,2);assert.deepEqual(submissions[0].args,submissions[1].args);
 assert.deepEqual(errors,[]);
 await Promise.all([buyer.ctx.close(),counter.ctx.close(),other.ctx.close()]);
 console.log("PASS counter assisted draft, independent buyer/staff browser sessions, no phone, revoked/foreign denial, exact retry and reload",width);
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
 try{for(const width of [390,1440])await run(browser,width);}
 finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
