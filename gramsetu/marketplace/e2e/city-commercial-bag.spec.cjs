const {test,expect}=require("@playwright/test");
const {createHash}=require("node:crypto");
const sha=x=>createHash("sha256").update(x).digest("hex");
const id=n=>String(n).repeat(8)+"-"+String(n).repeat(4)+"-4"+String(n).repeat(3)+"-8"+String(n).repeat(3)+"-"+String(n).repeat(12);
const U=id(1),OTHER=id(2),S1=id(3),S2=id(4),L1=id(5),L2=id(6),MER1=id(7),MER2=id(8),SITE=id(9);
const TERMS="QA approved terms only";
const offer=(scope,name,model,fee)=>({id:scope,mode:"test",sale_model:model,product_name:name,public_name:"QA seller "+name,max_quantity:5,unit_price_minor:2500,tax_per_unit_minor:0,pickup_fee_minor:fee});
const offers=[offer(S1,"QA woven","INDEPENDENT_SELLER_ONLINE",500),offer(S2,"QA retail","FRANCHISE_RETAIL_OWNED",0)];
async function boot(page,options={}){
 await page.goto("/gramsetu/marketplace/");
 await page.evaluate(async ({offers,TERMS,U,OTHER,S1,S2,L1,L2,MER1,MER2,SITE,options})=>{
  const mod=await import("/gramsetu/marketplace/city-commercial-bag.js"),target=document.createElement("main");target.id="bag-qa";document.body.append(target);
  const state=window.qa={user:U,calls:[],mod,target,options,receipt:null,submitted:null,quoteVersion:1,quoteUnavailable:false,quoteTimeChanged:false};
  const config={enabled:options.enabled!==false,mode:"test",getSession:async()=>{
    if(state.holdSession){state.holdSession=false;await new Promise(resolve=>{state.releaseSession=resolve;});}
    return {user:{id:state.user}};
   },loadApprovedOfferTerms:async()=>options.badTerms?"wrong":TERMS,
   callRpc:async(name,args={})=>{
    state.calls.push({name,args:JSON.parse(JSON.stringify(args))});
    const moved=args.p_scope===S1&&state.quoteTimeChanged;
    const window=moved?{opens_at:"2026-12-24T14:00:00Z",closes_at:"2026-12-24T15:00:00Z"}:
     {opens_at:"2026-12-24T12:00:00Z",closes_at:"2026-12-24T13:00:00Z"};
    if(name==="list_my_city_commercial_pickup_slots")return [{slot_id:args.p_scope===S1?L1:L2,...window}];
    if(name==="read_my_city_commercial_pickup_quote"){
     if(state.quoteUnavailable||state.unavailableScope===args.p_scope)throw Error("offer unavailable");
     const o=offers.find(x=>x.id===args.p_scope),seller=o.id===S1?MER1:MER2;
     const price=o.unit_price_minor+(o.id===S1&&state.quoteVersion===2?500:0);
     return {offer_scope_id:o.id,pickup_slot_id:args.p_slot,quantity:args.p_quantity,mode:"test",sale_model:o.sale_model,
      seller_id:seller,seller_of_record_id:seller,stock_owner_id:seller,invoice_issuer_id:seller,refund_owner_id:seller,sku_id:o.id,pickup_location_id:o.id===S1&&state.quoteSiteChanged?OTHER:SITE,
      terms_sha256:options.sha,revision:state.quoteVersion,currency:"INR",unit_price_minor:price,subtotal_minor:price*args.p_quantity,tax_minor:0,pickup_fee_minor:o.pickup_fee_minor,total_minor:price*args.p_quantity+o.pickup_fee_minor,
      ...(options.boundFood&&o.id===S1?{food_label_present_hi:state.label.present_hi,food_label_may_contact_hi:state.label.may_contact_hi}:{}),
      product_name:o.product_name,seller_name:o.public_name,pickup_site_name:"QA counter",...window};
    }
    if(name==="submit_my_city_commercial_pickup_batch"){
     if(state.options.unknownFirst&&!state.submitted){state.submitted=args;throw Error("unknown");}
     const rows=args.p_entries.map((e,i)=>({order_id:i===0?"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",entry_request_id:e.request_id,offer_scope_id:e.offer_scope_id,seller_id:e.reviewed_quote.seller_id,pickup_slot_id:e.pickup_slot_id,total_minor:e.reviewed_quote.total_minor,pickup_fee_minor:e.reviewed_quote.pickup_fee_minor,separate_payment_obligation:true}));
     const result={batch_id:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",batch_request_id:args.p_batch_request_id,order_count:rows.length,total_minor:rows.reduce((n,x)=>n+x.total_minor,0),total_pickup_fee_minor:rows.reduce((n,x)=>n+x.pickup_fee_minor,0),currency:"INR",mode:"test",payment_model:"SEPARATE_CANONICAL_ORDER_PAYMENTS",orders:rows};
     state.receipt=state.options.badReceipt?{...result,total_minor:1}:result;return state.receipt;
    }
    if(name==="read_my_city_commercial_pickup_batch"){
     if(state.holdReadback){
      state.holdReadback=false;
      await new Promise(resolve=>{state.releaseReadback=resolve;});
     }
     if(state.failReadback)throw Error("receipt read unavailable");
     return state.receipt;
    }
    if(name==="list_my_city_commercial_orders"){
     if(state.user!==U||!state.options.packed||!state.receipt)return [];
     const rows=state.receipt.orders.map(x=>{
      const entry=state.calls.find(c=>c.name==="submit_my_city_commercial_pickup_batch").args.p_entries.find(e=>e.request_id===x.entry_request_id);
      const {quantity,sale_model,pickup_site_name,opens_at,closes_at}=entry.reviewed_quote;
      return {order_id:x.order_id,mode:"test",order_status:"PACKED",payment_status:"CAPTURED",pickup_site_active:!state.closedPickup,
       seller_of_record_id:x.seller_id,amount_minor:x.total_minor,currency:"INR",quantity,sale_model,pickup_site_name,opens_at,closes_at};
     });
     if(state.proofPatch)Object.assign(rows[0],state.proofPatch);
     if(state.omitActive)delete rows[0].pickup_site_active;
     if(state.holdProof)await new Promise(resolve=>{state.releaseProof=resolve;});
     if(state.duplicatePickup)rows.push({...rows[0],order_status:"CANCELLED"});
     return rows;
    }
    throw Error("unexpected RPC");
   }};
  if(options.reviewedFood){
   state.label={status:"REVIEWED_NOTICE",present_hi:"दूध",may_contact_hi:"मूंगफली"};
   state.labelReads=[];
   config.readFoodLabel=async(scope,revision)=>{state.labelReads.push({scope,revision});return state.label;};
  }
  mod.configureCityCommercialBag(config);
  state.offers=offers;
  if(options.enabled!==false){for(const o of offers)await mod.addCityCommercialOfferToBag(o);}
  state.mount=mod.mountCityCommercialBag("/workspace/customer/cart",target);
 },{offers:options.food?[{...offers[0],category_class:"VILLAGE_FOOD"},offers[1]]:offers,TERMS,U,OTHER,S1,S2,L1,L2,MER1,MER2,SITE,options:{...options,sha:sha(TERMS)}});
 return page.locator("#bag-qa");
}
async function review(p){
 for(const card of await p.locator("[data-commercial-bag-entry]").all()){
  await card.getByRole("button",{name:"केंद्र के समय जाँचें"}).click();
  await card.locator("select").selectOption({index:1});
 }
 await p.getByRole("button",{name:"सभी दाम और शर्तें जाँचें"}).click();
}
test("default off, two in-memory items survive route mount and clear on account switch",async({page})=>{
 let p=await boot(page,{enabled:false});await expect(p.locator("[data-city-commercial-bag]")).toHaveCount(0);
 p=await boot(page);await expect(p.locator("[data-commercial-bag-entry]")).toHaveCount(2);
 await page.evaluate(()=>{qa.mount.dispose();qa.mount=qa.mod.mountCityCommercialBag("/workspace/customer/cart",qa.target);});
 await expect(p.locator("[data-commercial-bag-entry]")).toHaveCount(2);
 await page.evaluate(({OTHER})=>{qa.user=OTHER;window.dispatchEvent(new Event("gramsetu:staging-session-changed"));},{OTHER});
 await expect(p.locator("[data-commercial-bag-entry]")).toHaveCount(0);await expect(p.getByText(/थैला खाली/)).toBeVisible();
});
test("keyboard focus moves to the remaining item or the empty bag action after removal",async({page})=>{
 const p=await boot(page);
 const first=p.locator(`[data-commercial-bag-entry="${S1}"]`);
 const second=p.locator(`[data-commercial-bag-entry="${S2}"]`);
 await first.getByRole("button",{name:"थैले से हटाएँ"}).press("Enter");
 await expect(first).toHaveCount(0);
 await expect(second.getByRole("spinbutton")).toBeFocused({timeout:2500});
 await second.getByRole("button",{name:"थैले से हटाएँ"}).press("Enter");
 await expect(second).toHaveCount(0);
 await expect(p.getByRole("link",{name:"सामान खोजें"})).toBeFocused();
 expect(await page.evaluate(()=>qa.calls.filter(call=>call.name.startsWith("submit_")))).toHaveLength(0);
});
test("keyboard review guides the buyer to the missing pickup choice",async({page})=>{
 const p=await boot(page);
 const first=p.locator(`[data-commercial-bag-entry="${S1}"]`);
 const second=p.locator(`[data-commercial-bag-entry="${S2}"]`);
 const reviewButton=p.getByRole("button",{name:"सभी दाम और शर्तें जाँचें"});
 const checkTimes=card=>card.getByRole("button",{name:"केंद्र के समय जाँचें"});
 const slot=card=>card.getByRole("combobox");

 await reviewButton.press("Enter");
 await expect(p.getByRole("status")).toHaveText("QA woven के लिए पहले लेने का समय चुनें।");
 await expect(checkTimes(first)).toBeFocused({timeout:2500});
 await checkTimes(first).press("Enter");
 await slot(first).selectOption({index:1});
 await checkTimes(second).press("Enter");

 await reviewButton.press("Enter");
 await expect(p.getByRole("status")).toHaveText("QA retail के लिए पहले लेने का समय चुनें।");
 await expect(slot(second)).toBeFocused({timeout:2500});
 await expect(slot(first)).toHaveValue(L1);
 expect(await page.evaluate(()=>qa.calls.filter(call=>call.name.includes("pickup_quote")||call.name.startsWith("submit_")))).toHaveLength(0);

 await slot(second).selectOption({index:1});
 await reviewButton.press("Enter");
 await expect(p.getByRole("heading",{name:/2 अलग ऑर्डर/})).toBeFocused();
 expect(await page.evaluate(()=>qa.calls.filter(call=>call.name.startsWith("submit_")))).toHaveLength(0);
});
test("keyboard focus follows an unsuccessful or completed bag review without submitting",async({page})=>{
 const p=await boot(page);
 for(const card of await p.locator("[data-commercial-bag-entry]").all()){
  await card.getByRole("button",{name:"केंद्र के समय जाँचें"}).click();
  await card.locator("select").selectOption({index:1});
 }
 const reviewButton=p.getByRole("button",{name:"सभी दाम और शर्तें जाँचें"});
 await page.evaluate(()=>{qa.quoteUnavailable=true;});
 await reviewButton.press("Enter");
 await expect(p.getByRole("status")).toHaveText(/QA woven के ताज़ा दाम और समय की पुष्टि नहीं मिली/);
 await expect(reviewButton).toBeFocused({timeout:2500});
 await page.evaluate(()=>{qa.quoteUnavailable=false;});
 await page.keyboard.press("Enter");
 const reviewed=p.locator("[data-commercial-batch-reviewed]");
 await expect(reviewed.getByRole("heading",{name:/2 अलग ऑर्डर/})).toBeFocused();
 await expect(reviewed.getByRole("checkbox")).not.toBeChecked();
 await reviewed.getByRole("checkbox").check();
 await reviewed.getByRole("button",{name:"थैले में बदलाव करें"}).press("Enter");
 await expect(reviewed).toHaveCount(0);
 await expect(reviewButton).toBeFocused({timeout:2500});
 await page.keyboard.press("Enter");
 await expect(reviewed.getByRole("heading",{name:/2 अलग ऑर्डर/})).toBeFocused();
 await expect(reviewed.getByRole("checkbox")).not.toBeChecked();
 expect(await page.evaluate(()=>qa.calls.filter(call=>call.name.startsWith("submit_")))).toHaveLength(0);
});
test("separate exact quote/terms, explicit confirmation, no charge, receipt and proof only packed owner",async({page})=>{
 const p=await boot(page);await review(p);
 await expect(p.locator("[data-commercial-batch-reviewed]")).toBeVisible();await expect(p.getByText(TERMS,{exact:true})).toHaveCount(2);
 await expect(p.getByText(/कुल केंद्र शुल्क/)).toBeVisible();
 await p.getByRole("button",{name:"सभी ऑर्डर एक साथ पुष्टि करें"}).click();
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith("submit_")).length)).toBe(0);
 await p.locator('[data-commercial-batch-reviewed] input[type=checkbox]').check();
 await p.getByRole("button",{name:"सभी ऑर्डर एक साथ पुष्टि करें"}).press("Enter");
 const receipt=p.locator("[data-commercial-batch-receipt]");
 await expect(receipt).toBeVisible();
 await expect(receipt.getByRole("heading",{name:"सर्वर पर दर्ज खरीदारी"})).toBeFocused({timeout:2500});
 const payload=await page.evaluate(()=>qa.calls.find(x=>x.name==="submit_my_city_commercial_pickup_batch").args);
 expect(payload.p_entries).toHaveLength(2);expect(new Set(payload.p_entries.map(x=>x.proof_sha256)).size).toBe(2);
 expect(payload.p_entries.every(x=>/^[a-f0-9]{64}$/.test(x.proof_sha256)&&!("raw" in x))).toBe(true);
 expect(await page.evaluate(()=>qa.calls.every(x=>!x.name.includes("payment")))).toBe(true);
 const denied=await page.evaluate(()=>qa.mod.readCityCommercialBagPickupProof(qa.receipt.orders[0].order_id));expect(denied).toBeNull();
 for(const state of ["duplicatePickup","closedPickup","omitActive"]){
  const withheld=await page.evaluate(async state=>{
   qa.options.packed=true;qa[state]=true;
   try{return (await qa.mod.readCityCommercialBagPickupProof(qa.receipt.orders[0].order_id))===null;}
   finally{qa[state]=false;}
  },state);
  expect(withheld,state).toBe(true);
 }
 for(const patch of [{pickup_site_active:null},{pickup_site_active:"false"},{seller_of_record_id:OTHER},
  {currency:"USD"},{amount_minor:1},{quantity:99},{sale_model:"INVALID"},{pickup_site_name:"another centre"},
  {opens_at:"2026-12-24T12:00:00.000001Z"},{closes_at:"invalid"},{order_status:"DELIVERED"},{payment_status:"REFUNDED"}]){
  expect(await page.evaluate(async patch=>{
   qa.proofPatch=patch;
   try{return (await qa.mod.readCityCommercialBagPickupProof(qa.receipt.orders[0].order_id))===null;}
   finally{qa.proofPatch=null;}
  },patch),Object.keys(patch)[0]).toBe(true);
 }
 const verified=await page.evaluate(async()=>{qa.options.packed=true;const raw=await qa.mod.readCityCommercialBagPickupProof(qa.receipt.orders[0].order_id);return raw?Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw))),x=>x.toString(16).padStart(2,"0")).join(""):null;});
 expect(verified).toBe(payload.p_entries[0].proof_sha256);
 await page.evaluate(()=>{
  qa.holdProof=true;
  qa.pendingProof=qa.mod.readCityCommercialBagPickupProof(qa.receipt.orders[0].order_id).then(value=>value===null);
 });
 await page.waitForFunction(()=>Boolean(qa.releaseProof));
 expect(await page.evaluate(async other=>{
  qa.user=other;qa.releaseProof();
  return await qa.pendingProof;
 },OTHER)).toBe(true);
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith("submit_")).length)).toBe(1);
});
test("a recalled pack invalidates confirmation and the other pack can still be ordered",async({page})=>{
 const p=await boot(page,{food:true,reviewedFood:true,boundFood:true});
 await review(p);
 const reviewed=p.locator("[data-commercial-batch-reviewed]");
 await reviewed.getByRole("checkbox").check();
 await page.evaluate(scope=>{qa.unavailableScope=scope;},S1);
 await reviewed.getByRole("button",{name:"सभी ऑर्डर एक साथ पुष्टि करें"}).click();
 await expect(p.getByText(/पैक उपलब्ध न हो तो उसे थैले से हटाकर बाकी सामान की खरीद जारी रखें।/)).toBeVisible();
 await expect(reviewed).toHaveCount(0);
 expect(await page.evaluate(()=>qa.calls.filter(call=>call.name.startsWith("submit_")))).toHaveLength(0);

 await p.locator(`[data-commercial-bag-entry="${S1}"]`).getByRole("button",{name:"थैले से हटाएँ"}).click();
 await expect(p.locator(`[data-commercial-bag-entry="${S2}"] select`)).toHaveValue(L2);
 await p.getByRole("button",{name:"सभी दाम और शर्तें जाँचें"}).click();
 await reviewed.getByRole("checkbox").check();
 await reviewed.getByRole("button",{name:"सभी ऑर्डर एक साथ पुष्टि करें"}).click();
 await expect(confirmedReceipt(p)).toBeVisible();
 const submitted=await page.evaluate(()=>qa.calls.filter(call=>call.name.startsWith("submit_")));
 expect(submitted).toHaveLength(1);
 expect(submitted[0].args.p_entries.map(entry=>entry.offer_scope_id)).toEqual([S2]);
});

test("stale reviewed price keeps the bag and needs a fresh review and confirmation",async({page})=>{
 const p=await boot(page);
 const pack=p.getByRole("spinbutton",{name:"पैक की संख्या QA woven"});
 const confirm=p.getByRole("button",{name:"सभी ऑर्डर एक साथ पुष्टि करें"});
 const check=p.locator('[data-commercial-batch-reviewed] input[type=checkbox]');
 const reviewed=p.locator("[data-commercial-batch-reviewed]");
 const slot=p.getByRole("combobox",{name:"केंद्र का समय QA woven"});
 await pack.fill("2");
 await pack.press("Tab");
 await review(p);
 await expect(reviewed).toContainText(/₹80(?:[.,]00)?/);
 await check.check();
 await page.evaluate(()=>{qa.quoteVersion=2;});
 await confirm.click();
 await expect(p.getByRole("status")).toHaveText(/पुराने दाम या समय की पुष्टि नहीं हुई/);
 await expect(confirmedReceipt(p)).toHaveCount(0);
 await expect(pack).toHaveValue("2");
 await expect(slot).toHaveValue(L1);
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith("submit_")))).toHaveLength(0);

 await page.evaluate(()=>{qa.quoteUnavailable=true;});
 await p.getByRole("button",{name:"सभी दाम और शर्तें जाँचें"}).click();
 await expect(p.getByRole("status")).toHaveText(/QA woven के ताज़ा दाम और समय की पुष्टि नहीं मिली/);
 await expect(pack).toHaveValue("2");
 await page.evaluate(()=>{qa.quoteUnavailable=false;});
 await p.getByRole("button",{name:"सभी दाम और शर्तें जाँचें"}).click();
 await expect(reviewed).toContainText(/₹90(?:[.,]00)?/);
 await expect(check).not.toBeChecked();
 await confirm.click();
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith("submit_")))).toHaveLength(0);
 await check.check();
 await confirm.click();
 await expect(confirmedReceipt(p)).toBeVisible();
 const writes=await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith("submit_")));
 expect(writes).toHaveLength(1);
 expect(writes[0].args.p_entries[0]).toMatchObject({offer_scope_id:S1,pickup_slot_id:L1,quantity:2,reviewed_quote:{total_minor:6500,revision:2}});
});
async function assertChangedPickup(page,change){
 const p=await boot(page);
 const pack=p.getByRole("spinbutton",{name:"पैक की संख्या QA woven"});
 const changed=p.getByRole("combobox",{name:"केंद्र का समय QA woven"});
 const unchanged=p.getByRole("combobox",{name:"केंद्र का समय QA retail"});
 const confirm=p.getByRole("button",{name:"सभी ऑर्डर एक साथ पुष्टि करें"});
 const check=p.locator('[data-commercial-batch-reviewed] input[type=checkbox]');
 const writes=()=>page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith("submit_")));
 await pack.fill("2");
 await pack.press("Tab");
 await review(p);
 await check.check();
 await page.evaluate(flag=>{qa[flag]=true;},change.flag);
 await confirm.click();
 await expect(p.getByRole("status")).toHaveText(/केंद्र या समय बदल गया/);
 await expect(changed).toHaveValue("");
 await expect(changed.locator("option")).toHaveCount(1);
 await expect(unchanged).toHaveValue(L2);
 await expect(pack).toHaveValue("2");
 expect(await writes()).toHaveLength(0);
 const card=p.locator('[data-commercial-bag-entry="'+S1+'"]');
 await card.getByRole("button",{name:"केंद्र के समय जाँचें"}).click();
 await changed.selectOption(L1);
 await p.getByRole("button",{name:"सभी दाम और शर्तें जाँचें"}).click();
 await expect(check).not.toBeChecked();
 await confirm.click();
 expect(await writes()).toHaveLength(0);
 await check.check();
 await confirm.click();
 await expect(confirmedReceipt(p)).toBeVisible();
 const sent=await writes();
 expect(sent).toHaveLength(1);
 expect(sent[0].args.p_entries).toEqual(expect.arrayContaining([
  expect.objectContaining({offer_scope_id:S1,quantity:2,reviewed_quote:expect.objectContaining({opens_at:change.opens,pickup_location_id:change.site})}),
  expect.objectContaining({offer_scope_id:S2,pickup_slot_id:L2})
 ]));
}
test("changed pickup window clears only the affected choice before fresh checkout confirmation",({page})=>
 assertChangedPickup(page,{flag:"quoteTimeChanged",opens:"2026-12-24T14:00:00Z",site:SITE}));
test("changed pickup centre identity clears only the affected choice before fresh checkout confirmation",({page})=>
 assertChangedPickup(page,{flag:"quoteSiteChanged",opens:"2026-12-24T12:00:00Z",site:OTHER}));
function confirmedReceipt(panel){return panel.locator("[data-commercial-batch-receipt]");}
test("unknown outcome requires explicit read then byte-identical retry, no new request",async({page})=>{
 const p=await boot(page,{unknownFirst:true});await review(p);await p.locator('[data-commercial-batch-reviewed] input[type=checkbox]').check();
 await p.getByRole("button",{name:"सभी ऑर्डर एक साथ पुष्टि करें"}).press("Enter");
 const checkStatus=p.getByRole("button",{name:"सर्वर से खरीदारी जाँचें"});
 await expect(checkStatus).toBeFocused();
 await expect(p.getByRole("button",{name:"वही अनुरोध फिर भेजें"})).toHaveCount(0);
 await page.evaluate(()=>{qa.holdReadback=true;});
 await page.keyboard.press("Enter");
 await page.waitForFunction(()=>Boolean(qa.releaseReadback));
 try{
  await expect(p.getByRole("status")).toContainText("सर्वर से खरीदारी की स्थिति जाँची जा रही है…",{timeout:2500});
  await expect(checkStatus).toBeFocused();
  await expect(checkStatus).toHaveAttribute("aria-disabled","true");
  await page.keyboard.press("Enter");
  expect(await page.evaluate(()=>qa.calls.filter(x=>x.name==="read_my_city_commercial_pickup_batch"))).toHaveLength(1);
 }finally{await page.evaluate(()=>qa.releaseReadback());}
 const retry=p.getByRole("button",{name:"वही अनुरोध फिर भेजें"});
 await expect(retry).toBeVisible();
 await expect(checkStatus).toBeFocused();
 await page.evaluate(()=>{qa.failReadback=true;});
 await checkStatus.press("Enter");
 await expect(p.getByRole("status")).toContainText("काम की स्थिति अभी स्पष्ट नहीं।");
 await expect(retry).toHaveCount(0);
 await expect(checkStatus).toBeFocused();
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name==="submit_my_city_commercial_pickup_batch"))).toHaveLength(1);
 await page.evaluate(()=>{qa.failReadback=false;});
 await checkStatus.press("Enter");
 await expect(retry).toBeVisible();
 await retry.press("Enter");
 await expect(p.locator("[data-commercial-batch-receipt]").getByRole("heading",{name:"सर्वर पर दर्ज खरीदारी"})).toBeFocused();
 const writes=await page.evaluate(()=>qa.calls.filter(x=>x.name==="submit_my_city_commercial_pickup_batch"));expect(writes).toHaveLength(2);expect(writes[0].args).toEqual(writes[1].args);
});
test("incorrect artifact terms or malformed receipt never shows committed order",async({page})=>{
 let p=await boot(page,{badTerms:true});await review(p);await expect(p.locator("[data-commercial-batch-reviewed]")).toHaveCount(0);
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith("submit_")).length)).toBe(0);
 p=await boot(page,{badReceipt:true});await review(p);await p.locator('[data-commercial-batch-reviewed] input[type=checkbox]').check();await p.getByRole("button",{name:"सभी ऑर्डर एक साथ पुष्टि करें"}).click();
 await expect(p.getByRole("button",{name:"सर्वर से खरीदारी जाँचें"})).toBeVisible();await expect(p.locator("[data-commercial-batch-receipt]")).toHaveCount(0);
});
const ACTUAL=process.env.GS_BAG_ACTUAL_FIXTURE?JSON.parse(process.env.GS_BAG_ACTUAL_FIXTURE):null;
test("actual disposable SQL bridge multi-item legal seller cart and exact fee receipt",async({page})=>{
 test.skip(!ACTUAL,"explicit local disposable bridge required");
 const qaOrigin=new URL(process.env.GRAMSETU_BASE_URL||"http://invalid.invalid");
 expect(qaOrigin.protocol).toBe("http:");expect(qaOrigin.hostname).toBe("127.0.0.1");expect(qaOrigin.port).not.toBe("");expect(qaOrigin.pathname).toBe("/");
 await page.route("**/*",route=>new URL(route.request().url()).origin===qaOrigin.origin?route.continue():route.abort("blockedbyclient"));
 const bootResponse=await page.goto("/gramsetu/marketplace/");expect(bootResponse.headers()["content-security-policy"]).toContain("default-src 'none'");
 expect(bootResponse.headers()["content-security-policy"]).toContain("script-src 'self'");expect(bootResponse.headers()["content-security-policy"]).toContain("connect-src 'self'");
 await page.evaluate(async f=>{
   const mod=await import("/gramsetu/marketplace/city-commercial-bag.js");const target=document.createElement("main");target.id="bag-actual";document.body.append(target);
   const rpc=async(name,args={})=>{const r=await fetch("/qa/bag-rpc",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,args})});if(!r.ok)throw Error("RPC failure");return r.json();};
   mod.configureCityCommercialBag({enabled:true,mode:"test",getSession:async()=>({user:{id:f.user}}),callRpc:rpc,loadApprovedOfferTerms:async({scopeId})=>f.terms[scopeId]});
   const actual=await rpc("list_city_commercial_pickup_offers",{p_pin:"456001",p_limit:12});
   for(const o of actual)await mod.addCityCommercialOfferToBag(o);
   mod.mountCityCommercialBag("/workspace/customer/cart",target);
 },ACTUAL);
 const p=page.locator("#bag-actual");await expect(p.locator("[data-commercial-bag-entry]")).toHaveCount(2);
 // Choose different actual slots, each capacity one.
 for(const card of await p.locator("[data-commercial-bag-entry]").all()){
   await card.getByRole("button",{name:"केंद्र के समय जाँचें"}).click();
   const scope=await card.getAttribute("data-commercial-bag-entry");
   await card.locator("select").selectOption(ACTUAL.slots[scope]);
 }
 await p.getByRole("button",{name:"सभी दाम और शर्तें जाँचें"}).click();
 await expect(p.locator("[data-commercial-batch-reviewed]")).toBeVisible();
 await p.locator('[data-commercial-batch-reviewed] input[type=checkbox]').check();await p.getByRole("button",{name:"सभी ऑर्डर एक साथ पुष्टि करें"}).click();
 await expect(p.locator("[data-commercial-batch-receipt]")).toBeVisible();await expect(p.getByRole("link",{name:"मेरे ऑर्डर और अलग रसीदें खोलें"})).toBeVisible();
});

test("food label status remains visible before batch consent and uses only a local Hindi voice",async({page})=>{
 await page.addInitScript(()=>{
  const local={lang:"hi-IN",localService:true},remote={lang:"hi-IN",localService:false};
  window.foodSpeech={local:false,heard:[]};
  window.SpeechSynthesisUtterance=class {constructor(text){this.text=text;}};
  Object.defineProperty(window,"speechSynthesis",{value:{
   getVoices:()=>window.foodSpeech.local?[remote,local]:[remote],
   cancel(){},
   speak(utterance){window.foodSpeech.heard.push({text:utterance.text,local:utterance.voice.localService});}
  }});
 });
 const p=await boot(page,{food:true});
 const note=p.locator("[data-city-food-label-status=unknown]");
 await expect(note).toHaveCount(1);
 await expect(note).toContainText("इस पैक की सामग्री और एलर्जी की जानकारी यहाँ सत्यापित नहीं है");
 await review(p);
 const reviewed=p.locator("[data-commercial-batch-reviewed]");
 await expect(reviewed.locator("[data-city-food-label-status=unknown]")).toHaveCount(1);
 const listen=reviewed.getByRole("button",{name:"एलर्जी की जानकारी सुनें"});
 await listen.click();
 await expect(reviewed.getByText("इस डिवाइस पर स्थानीय हिंदी आवाज़ उपलब्ध नहीं है। संदेश ऊपर लिखा है।")).toBeVisible();
 expect(await page.evaluate(()=>foodSpeech.heard)).toEqual([]);
 await page.evaluate(()=>{foodSpeech.local=true;});
 await listen.click();
 await expect.poll(()=>page.evaluate(()=>foodSpeech.heard)).toEqual([{text:"इस पैक की सामग्री और एलर्जी की जानकारी यहाँ सत्यापित नहीं है। खरीदने से पहले इसी पैक का जाँचा हुआ लेबल देखें।",local:true}]);
 expect(await page.evaluate(()=>qa.calls.some(x=>x.name.startsWith("submit_")))).toBe(false);
});


test("reviewed food notice changes invalidate the exact bag approval without a write",async({page})=>{
 const p=await boot(page,{food:true,reviewedFood:true});
 await review(p);
 const reviewed=p.locator("[data-commercial-batch-reviewed]");
 const label=reviewed.locator("[data-city-food-label-status=reviewed]");
 await expect(label).toContainText("मौजूद है: दूध");
 await expect(label).toContainText("संपर्क में आ सकता है: मूंगफली");
 expect(await page.evaluate(()=>qa.labelReads)).toEqual([{scope:S1,revision:1}]);
 await reviewed.getByRole("checkbox").check();
 await page.evaluate(()=>{qa.label={status:"UNKNOWN",present_hi:null,may_contact_hi:null};});
 await reviewed.getByRole("button",{name:"सभी ऑर्डर एक साथ पुष्टि करें"}).click();
 await expect(p.getByText(/एलर्जी की जानकारी बदली/)).toBeVisible();
 await expect(reviewed).toHaveCount(0);
 await expect(p.locator("[data-commercial-bag-entry]")).toHaveCount(2);
 await p.getByRole("button",{name:"सभी दाम और शर्तें जाँचें"}).click();
 await expect(p.getByText(/जाँची एलर्जी जानकारी नहीं मिली/)).toBeVisible();
 expect(await page.evaluate(()=>qa.calls.some(x=>x.name.startsWith("submit_")))).toBe(false);
});


test("food consent displays both canonical quote fields and rejects a changed quote",async({page})=>{
 const p=await boot(page,{food:true,reviewedFood:true,boundFood:true});
 await review(p);
 const reviewed=p.locator("[data-commercial-batch-reviewed]");
 const label=reviewed.locator("[data-city-food-label-status=reviewed]");
 await expect(label).toContainText("मौजूद है: दूध");
 await expect(label).toContainText("संपर्क में आ सकता है: मूंगफली");
 expect(await page.evaluate(()=>qa.labelReads)).toEqual([]);
 await reviewed.getByRole("checkbox").check();
 await page.evaluate(()=>{qa.label.may_contact_hi="सोया";});
 await reviewed.getByRole("button",{name:"सभी ऑर्डर एक साथ पुष्टि करें"}).click();
 await expect(p.getByText(/एलर्जी की जानकारी बदली है या पुष्टि नहीं मिली/)).toBeVisible();
 await expect(p.locator("[data-commercial-bag-entry]")).toHaveCount(2);
 await p.getByRole("button",{name:"सभी दाम और शर्तें जाँचें"}).click();
 await expect(label).toContainText("संपर्क में आ सकता है: सोया");
 await expect(reviewed.getByRole("checkbox")).not.toBeChecked();
 expect(await page.evaluate(()=>qa.calls.some(x=>x.name.startsWith("submit_")))).toBe(false);
});

test("an invalidated selection cannot join the bag after its delayed session check",async({page})=>{
 await boot(page);
 await page.evaluate(()=>{
  qa.holdSession=true;
  qa.selectionCurrent=true;
  qa.pendingAdd=qa.mod.addCityCommercialOfferToBag(qa.offers[0],1,()=>qa.selectionCurrent);
 });
 await page.waitForFunction(()=>typeof qa.releaseSession==="function");
 const result=await page.evaluate(async()=>{
  qa.selectionCurrent=false;qa.releaseSession();
  const added=await qa.pendingAdd;
  return {added,count:qa.mod.cityCommercialBagCount(),calls:qa.calls};
 });
 expect(result).toEqual({added:false,count:2,calls:[]});
});
