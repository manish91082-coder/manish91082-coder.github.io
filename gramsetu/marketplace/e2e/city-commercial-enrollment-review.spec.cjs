const {test,expect}=require("@playwright/test");
const id=n=>String(n).repeat(8)+"-"+String(n).repeat(4)+"-4"+String(n).repeat(3)+"-8"+String(n).repeat(3)+"-"+String(n).repeat(12);
const VER=id(1),OPS=id(2),OTHER=id(3),AS=id(4),EN=id(5);
async function boot(page,opts={}){
 await page.goto("/gramsetu/marketplace/");
 await page.evaluate(async({VER,OPS,OTHER,AS,EN,opts})=>{
  const m=await import("/gramsetu/marketplace/city-commercial-enrollment-review.js"),t=document.createElement("main");t.id="review-qa";document.body.append(t);
  const q=window.qa={user:opts.ops?OPS:VER,writes:[],attested:!!opts.ops,bound:false,active:false,proof:false,siteProof:false,fail:!!opts.fail};
  const rows=()=>q.user===OTHER?[]:[{assignment_id:AS,enrollment_id:EN,role:"SELLER",organisation_display_name:"QA seller",district:"Ujjain",pincode:"456001",application_status:opts.applicationStatus??(q.attested?"APPROVED_IN_PRINCIPLE":"SUBMITTED"),is_reviewer:q.user===VER,is_operations:q.user===OPS,attested:q.attested,pending_bound:q.bound,activation_recorded:q.active,capability_current:q.active,identity_ready:q.proof,site_ready:q.siteProof,can_attest:q.user===VER&&!q.attested,can_bind:q.user===OPS&&q.attested&&!q.bound,can_activate:q.user===OPS&&q.bound&&q.proof&&q.siteProof&&!q.active}];
  m.configureCityCommercialEnrollmentReview({enabled:opts.enabled!==false,getSession:async()=>({user:{id:q.user}}),callRpc:async(name,args)=>{
   if(name==="list_my_city_commercial_enrollment_review_work"){
    if(q.holdReads)return new Promise((resolve,reject)=>q.heldReads.push({resolve:()=>resolve(rows()),reject}));
    return rows();
   }
   if(name==="act_my_city_commercial_enrollment_review"){q.writes.push(args);if(args.p_action==="ATTEST"&&q.user===VER)q.attested=true;else if(args.p_action==="BIND_PENDING"&&q.user===OPS)q.bound=true;else if(args.p_action==="ACTIVATE"&&q.user===OPS&&q.proof&&q.siteProof)q.active=true;else throw Error("denied");if(q.fail)throw Error("unknown");return {assignment_id:AS,enrollment_id:EN,action:args.p_action,sale_ready:false};}
   throw Error("denied");
  }});
  await m.mountCityCommercialEnrollmentReview(opts.ops?"/workspace/operations/enrollment":"/workspace/verifier/enrollment",t);
 },{VER,OPS,OTHER,AS,EN,opts});return page.locator("#review-qa");
}
test("staff application states use readable Hindi without implying approval", async ({page}) => {
 const verifier = await boot(page);
 await expect(verifier.getByText("आवेदन: आवेदन दर्ज", {exact:true})).toBeVisible();

 const operations = await boot(page,{ops:true});
 await expect(operations.getByText("आवेदन: प्रारंभिक मंज़ूरी", {exact:true})).toBeVisible();
 await expect(operations.getByText("वर्तमान क्षमता सत्यापित", {exact:false})).toHaveCount(0);

 const futureState = await boot(page,{applicationStatus:"FUTURE_REVIEW_STATE"});
 await expect(futureState.getByText("आवेदन: स्थिति की पुष्टि बाकी", {exact:true})).toBeVisible();
 await expect(futureState.getByText("FUTURE_REVIEW_STATE", {exact:false})).toHaveCount(0);
 expect(await page.evaluate(() => qa.writes)).toEqual([]);
});
test("default off and exact reviewer explicit confirmation; no private keys",async({page})=>{
 let p=await boot(page,{enabled:false});await expect(p.locator("section")).toHaveCount(0);p=await boot(page);
 await expect(p.getByRole("button",{name:"लंबित संस्था दर्ज करें"})).toHaveCount(0);
 await p.getByRole("button",{name:"स्वतंत्र पुष्टि दर्ज करें"}).click();expect(await page.evaluate(()=>qa.writes.length)).toBe(0);
 await p.locator("input[type=checkbox]").check();await p.getByRole("button",{name:"स्वतंत्र पुष्टि दर्ज करें"}).click();await expect(p.getByText(/स्वतंत्र पुष्टि दर्ज,/)).toBeVisible();
 expect(await page.evaluate(()=>Object.keys(qa.writes[0]).sort())).toEqual(["p_action","p_assignment","p_confirmed","p_request_id"]);
 await page.evaluate(OTHER=>{qa.user=OTHER;window.dispatchEvent(new Event("gramsetu:staging-session-changed"));},OTHER);await expect(p.getByText(/QA seller/)).toHaveCount(0);
});
test("Ops rechecks the applicant site before showing or sending activation",async({page})=>{
 const p=await boot(page,{ops:true});
 const activate=p.getByRole("button",{name:"भूमिका क्षमता सत्यापित करें"});
 const refresh=p.getByRole("button",{name:"स्थिति फिर जाँचें"});
 const siteHint=p.getByText("आवेदन की जगह की पुष्टि बाकी है।",{exact:false});
 await p.locator("input[type=checkbox]").check();
 await p.getByRole("button",{name:"लंबित संस्था दर्ज करें"}).click();
 await expect(p.getByText(/प्रारंभिक संस्था लंबित/)).toBeVisible();
 await expect(activate).toHaveCount(0);

 await page.evaluate(()=>{qa.proof=true;});
 await refresh.click();
 await expect(siteHint).toBeVisible();
 await expect(activate).toHaveCount(0);
 expect(await page.evaluate(()=>qa.writes.map(x=>x.p_action))).toEqual(["BIND_PENDING"]);

 await page.evaluate(()=>{qa.siteProof=true;});
 await refresh.click();
 await expect(activate).toBeVisible();
 await expect(siteHint).toHaveCount(0);
 await p.locator("input[type=checkbox]").check();
 await page.evaluate(()=>{qa.siteProof=false;});
 await activate.click();
 await expect(siteHint).toBeVisible();
 await expect(activate).toHaveCount(0);
 expect(await page.evaluate(()=>qa.writes.map(x=>x.p_action))).toEqual(["BIND_PENDING"]);

 await page.evaluate(()=>{qa.siteProof=true;});
 await refresh.click();
 await p.locator("input[type=checkbox]").check();
 await activate.click();
 await expect(p.getByText(/वर्तमान क्षमता सत्यापित/)).toBeVisible();
 expect(await page.evaluate(()=>qa.writes.map(x=>x.p_action))).toEqual(["BIND_PENDING","ACTIVATE"]);
});
test("unknown response reconciles existing state without new write",async({page})=>{
 const p=await boot(page,{fail:true});await p.locator("input[type=checkbox]").check();await p.getByRole("button",{name:"स्वतंत्र पुष्टि दर्ज करें"}).click();await expect(p.getByRole("status")).toHaveText(/पुष्टि नहीं मिली/);await p.getByRole("button",{name:"स्वतंत्र पुष्टि दर्ज करें"}).click();await expect(p.getByText(/स्वतंत्र पुष्टि दर्ज,/)).toBeVisible();expect(await page.evaluate(()=>qa.writes.length)).toBe(1);
});

for (const role of ["verifier", "operations"]) {
 test(`${role} enrollment refresh holds keyboard focus and retries a failed read once`, async ({page}) => {
  const panel = await boot(page, {ops:role === "operations"});
  const refresh = panel.getByRole("button", {name:"स्थिति फिर जाँचें"});
  const status = panel.getByRole("status");
  await page.evaluate(() => {
   qa.holdReads = true;
   qa.heldReads = [];
  });

  await refresh.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => qa.heldReads.length)).toBe(1);
  await expect(refresh).toBeFocused();
  await expect(refresh).toHaveAttribute("aria-disabled", "true");

  await page.evaluate(() => qa.heldReads.shift().reject(new Error("synthetic read failure")));
  await expect(status).toHaveText("आवंटित समीक्षा उपलब्ध नहीं।");
  await expect(refresh).not.toHaveAttribute("aria-disabled", "true");
  await expect(refresh).toBeFocused();

  await page.keyboard.press("Space");
  await expect.poll(() => page.evaluate(() => qa.heldReads.length)).toBe(1);
  await page.evaluate(() => qa.heldReads.shift().resolve());
  await expect(panel.getByRole("heading", {name:"विक्रेता · QA seller"})).toBeVisible();
  await expect(refresh).not.toHaveAttribute("aria-disabled", "true");
  await expect(refresh).toBeFocused();
  expect(await page.evaluate(() => qa.writes)).toEqual([]);
 });
}

for (const role of ["verifier", "operations"]) {
 test(`${role} enrollment confirmation keeps focus through uncertain readback`, async ({page}) => {
  const ops = role === "operations";
  const panel = await boot(page, {ops});
  const submit = panel.getByRole("button", {name:ops ? "लंबित संस्था दर्ज करें" : "स्वतंत्र पुष्टि दर्ज करें"});
  const refresh = panel.getByRole("button", {name:"स्थिति फिर जाँचें"});
  const status = panel.getByRole("status");
  const resolveRead = async () => {
   await expect.poll(() => page.evaluate(() => qa.heldReads.length)).toBe(1);
   await page.evaluate(() => qa.heldReads.shift().resolve());
  };

  await panel.getByRole("checkbox").check();
  await page.evaluate(() => {
   qa.holdReads = true;
   qa.heldReads = [];
  });
  await submit.focus();
  await page.keyboard.press("Enter");
  await expect(submit).toHaveAttribute("aria-disabled", "true", {timeout:2000});
  await expect(submit).toBeFocused();
  await page.keyboard.press("Space");
  await resolveRead();

  await expect.poll(() => page.evaluate(() => qa.heldReads.length)).toBe(1);
  await expect(submit).toBeFocused();
  await page.evaluate(() => qa.heldReads.shift().reject(new Error("synthetic readback failure")));
  await expect(status).toContainText("काम की पुष्टि नहीं मिली।");
  await expect(submit).not.toHaveAttribute("aria-disabled", "true");
  await expect(submit).toBeFocused();
  expect(await page.evaluate(() => qa.writes.map(x => x.p_action))).toEqual([ops ? "BIND_PENDING" : "ATTEST"]);

  await page.keyboard.press("Enter");
  if (ops) await refresh.focus();
  await resolveRead();
  await resolveRead();
  await expect(status).toHaveText("केवल आवंटित अधिकृत रिकॉर्ड।");
  await expect(submit).toHaveCount(0);
  await expect(ops ? refresh : status).toBeFocused();
  expect(await page.evaluate(() => qa.writes.length)).toBe(1);
 });
}
