const {test,expect}=require("@playwright/test");
const {createHash}=require("node:crypto");
const sha=x=>createHash("sha256").update(x).digest("hex");
const U="11111111-1111-4111-8111-111111111111",OTHER="22222222-2222-4222-8222-222222222222",P="33333333-3333-4333-8333-333333333333",E="44444444-4444-4444-8444-444444444444",A="55555555-5555-4555-8555-555555555555",C="66666666-6666-4666-8666-666666666666";
const TERMS="केवल काल्पनिक QA शर्तें — कानूनी दस्तावेज़ नहीं।",PRIVACY="केवल काल्पनिक QA निजता सूचना।";
async function boot(page,role="BUYER",mode="ready",route="/apply/"+role.toLowerCase()){
 await page.goto("/gramsetu/marketplace/");
 const policy={policy_id:P,role,terms_version:"QA-SYNTHETIC",terms_sha256:sha(TERMS),privacy_version:"GRAMSETU-REGISTRATION-PRIVACY-1.0",privacy_sha256:sha(PRIVACY)};
 await page.evaluate(async({U,OTHER,P,E,A,C,TERMS,PRIVACY,policy,mode,route})=>{
   const module=await import("/gramsetu/marketplace/city-commercial-enrollment.js");
   const target=document.createElement("main");target.id="commercial-qa";document.body.append(target);
   const state=window.qa={calls:[],user:U,policy:mode==="closed"?null:policy,enrollments:mode==="registered"?[{role:policy.role,enrollment_id:E,policy_id:P,policy_current:true,intake_status:null}]:[],activations:[],mod:module,target,mode};
   const config={enabled:mode!=="disabled",getSession:async()=>({user:{id:state.user}}),loadApprovedArtifacts:async()=>({termsText:mode==="mismatch"?"wrong":TERMS,privacyText:PRIVACY}),callRpc:async(name,args={})=>{
     state.calls.push({name,args});
     if(name==="read_city_commercial_enrollment_policy")return state.policy;
     if(name==="read_my_city_commercial_enrollments"){
       const rows=state.user===U&&!state.staleEnrollment?state.enrollments:[];
       if(state.holdEnrollmentRead){
         state.holdEnrollmentRead=false;
         await new Promise(resolve=>{state.releaseEnrollmentRead=resolve;});
       }
       return rows;
     }
     if(name==="read_my_city_commercial_actor_activations")return state.user===U?state.activations:[];
     if(name==="submit_city_commercial_enrollment"){
       if(state.mode==="unknown"){state.mode="ready";throw Error("transport");}
       state.enrollments=[{role:policy.role,enrollment_id:E,policy_id:P,policy_current:true,intake_status:policy.role==="BUYER"?null:"SUBMITTED"}];return E;
     }
     if(name==="activate_my_city_commercial_buyer"){
       if(state.mode==="proof-missing")throw Error("identity missing");
       state.activations=[{role:"BUYER",enrollment_id:E,activation_id:A,customer_profile_id:C,capability_current:true}];return C;
     }
     throw Error("unexpected RPC");
   }};
   state.config=config;
   module.configureCityCommercialEnrollment(config);
   await module.renderCityCommercialEnrollment(route,target);
 },{U,OTHER,P,E,A,C,TERMS,PRIVACY,policy,mode,route});
 return page.locator("#commercial-qa");
}
async function agree(panel){for(const name of ["terms","processing","accuracy","boundary"])await panel.locator('[name="'+name+'"]').check();}
test("commercial route default-off, closed or unhashed policy cannot submit",async({page})=>{
 let p=await boot(page,"BUYER","disabled");await expect(p.locator("[data-city-commercial-enrollment]")).toHaveCount(0);
 p=await boot(page,"BUYER","closed");await expect(p.getByRole("status")).toHaveText(/बंद/);await expect(p.locator("form")).toHaveCount(0);
 p=await boot(page,"BUYER","mismatch");await expect(p.getByRole("status")).toHaveText(/उपलब्ध नहीं/);await expect(p.locator("form")).toHaveCount(0);
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith("submit_")))).toEqual([]);
});
test("buyer accepts exact approved text separately, actual server read then own activation; account switch clears",async({page})=>{
 const p=await boot(page);
 await expect(p.locator("[data-terms]")).toHaveText(TERMS);
 await expect(p.locator("[data-privacy]")).toHaveText(PRIVACY);
 await p.getByRole("button",{name:"पुष्टि करके आवेदन भेजें"}).click();
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith("submit_")))).toHaveLength(0);
 await agree(p);await p.getByRole("button",{name:"पुष्टि करके आवेदन भेजें"}).click();
 await expect(p.getByText(/शर्तें दर्ज हैं/)).toBeVisible();
 const submit=await page.evaluate(()=>qa.calls.find(x=>x.name==="submit_city_commercial_enrollment").args);
 expect(submit).toMatchObject({p_role:"BUYER",p_policy_id:P,p_terms_sha256:sha(TERMS),p_privacy_sha256:sha(PRIVACY),p_payload:null,p_confirmed:true,p_consent:{privacy_notice_version:"GRAMSETU-REGISTRATION-PRIVACY-1.0",application_processing:true,accuracy_declaration:true,approval_boundary_acknowledged:true}});
 await p.locator("form input").check();await p.getByRole("button",{name:"खरीदार प्रोफ़ाइल बनाएँ"}).click();
 await expect(p.getByText(/क्षमता की वर्तमान जाँच पास/)).toBeVisible();
 await page.evaluate(({OTHER})=>{qa.user=OTHER;window.dispatchEvent(new Event("gramsetu:staging-session-changed"));},{OTHER});
 await expect(p.getByText(/क्षमता की वर्तमान जाँच पास/)).toHaveCount(0);await expect(p.locator("[name=terms]")).toBeVisible();
});
test("acknowledged buyer enrollment waits for the matching server record without resubmitting",async({page})=>{
 const panel=await boot(page);
 await agree(panel);
 await page.evaluate(()=>{qa.staleEnrollment=true;});
 await panel.getByRole("button",{name:"पुष्टि करके आवेदन भेजें"}).click();
 const waiting="सर्वर ने आवेदन स्वीकार किया। अपना रिकॉर्ड मिलना बाकी है। स्थिति फिर जाँचें।";
 await expect(panel.getByRole("status")).toHaveText(waiting);
 await expect(panel.locator("form")).toHaveCount(0);
 await page.evaluate(({A})=>{qa.staleEnrollment=false;qa.enrollments[0].enrollment_id=A;},{A});
 await panel.getByRole("button",{name:"स्थिति फिर जाँचें"}).click();
 await expect(panel.getByRole("status")).toHaveText(waiting);
 await expect(panel.locator("form")).toHaveCount(0);
 await page.evaluate(({E})=>{qa.enrollments[0].enrollment_id=E;},{E});
 await panel.getByRole("button",{name:"स्थिति फिर जाँचें"}).click();
 await expect(panel.locator("[data-enrollment-reference]")).toHaveText(E);
 await expect(panel.getByRole("button",{name:"खरीदार प्रोफ़ाइल बनाएँ"})).toBeVisible();
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith("submit_")))).toHaveLength(1);
 const fresh=await boot(page,"BUYER","registered");
 await expect(fresh.locator("[data-enrollment-reference]")).toHaveText(E);
 await expect(fresh.locator("[name=terms]")).toHaveCount(0);
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith("submit_")))).toHaveLength(0);
});
test("seller exact payload and no automatic role promotion, unknown result explicit read then same ID retry",async({page})=>{
 const p=await boot(page,"SELLER","unknown");
 async function fill(){
  await p.locator("[name=kind]").selectOption("SELLER");
  for(const [key,value] of Object.entries({public_name:"QA synthetic",representative_name:"QA synthetic",site_name:"QA site",village:"QA village",district:"Ujjain",pincode:"456001"}))
    await p.locator('[name="'+key+'"]').fill(value);
  await agree(p);
 }
 await fill();await p.getByRole("button",{name:"पुष्टि करके आवेदन भेजें"}).click();
 await expect(p.getByRole("status")).toHaveText(/परिणाम अभी सत्यापित नहीं/);
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name==="submit_city_commercial_enrollment").length)).toBe(1);
 await p.getByRole("button",{name:"स्थिति फिर जाँचें"}).click();await fill();
 await p.getByRole("button",{name:"पुष्टि करके आवेदन भेजें"}).click();await expect(p.getByText(/स्वतंत्र समीक्षा/)).toBeVisible();
 const writes=await page.evaluate(()=>qa.calls.filter(x=>x.name==="submit_city_commercial_enrollment"));
 expect(writes).toHaveLength(2);expect(writes[0].args).toEqual(writes[1].args);
 expect(writes[0].args.p_payload).toMatchObject({application_type:"SELLER",organisation:{organisation_type:"SELLER",public_name:"QA synthetic"},operating_site:{state:"Madhya Pradesh",district:"Ujjain",pincode:"456001"},evidence:{upload_status:"NOT_ENABLED_PRIVATE_EVIDENCE_REQUIRED"}});
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith("activate_")))).toEqual([]);
});
test("role readback distinguishes intake decisions from terms and activation",async({page})=>{
 const panel=await boot(page,"PRODUCER","ready","/workspace/producer/overview");
 const records=panel.locator("[data-records]");
 const refresh=panel.getByRole("button",{name:"स्थिति फिर जाँचें"});
 for(const [status,expected,current] of [
  ["SUBMITTED","आवेदन दर्ज। स्वतंत्र समीक्षा और अधिकृत संचालन पुष्टि बाकी।",true],
  ["UNDER_REVIEW","आवेदन की समीक्षा चल रही है।",true],
  ["NEEDS_INFORMATION","समीक्षा के लिए और जानकारी माँगी गई है।",true],
  ["APPROVED_IN_PRINCIPLE","आवेदन को प्रारंभिक मंज़ूरी मिली है।",true],
  ["REJECTED","आवेदन अस्वीकृत हुआ।",false],
  ["WITHDRAWN","आवेदन वापस लिया गया।",false],
  ["SUBMITTED","आवेदन दर्ज। स्वतंत्र समीक्षा और अधिकृत संचालन पुष्टि बाकी।",false],
  [null,"आवेदन की स्थिति की पुष्टि नहीं मिली।",true],
 ]){
  await page.evaluate(({E,P,A,status,current})=>{
   qa.enrollments=[{role:"PRODUCER",enrollment_id:E,policy_id:P,policy_current:current,intake_status:status}];
   qa.activations=status==='REJECTED'?[{role:'PRODUCER',enrollment_id:E,activation_id:A,capability_current:true}]:[];
  },{E,P,A,status,current});
  await refresh.click();
  await expect(records.getByText(expected,{exact:true})).toBeVisible({timeout:4000});
  await expect(panel.getByRole("button",{name:"पुष्टि करके आवेदन भेजें"})).toHaveCount(0);
  await expect(records.getByText(/क्षमता की वर्तमान जाँच पास/)).toHaveCount(0);
  await expect(records.getByText(/स्वीकृत शर्तों का संस्करण अब चालू नहीं/)).toHaveCount(!current&&status==="SUBMITTED"?1:0);
 }
 await page.evaluate(({OTHER})=>{qa.user=OTHER;window.dispatchEvent(new Event("gramsetu:staging-session-changed"));},{OTHER});
 await expect(records.locator("p")).toHaveCount(0);
 expect(await page.evaluate(()=>qa.calls.filter(x=>/^(submit|activate)_/.test(x.name)))).toEqual([]);
});
test("producer, franchise and distributor send distinct actual contract role and site forms",async({page})=>{
 for(const role of ["PRODUCER","FRANCHISE","DISTRIBUTOR"]){
   const p=await boot(page,role);
   if(role==="PRODUCER"){await p.locator("[name=kind]").selectOption("SHG");await p.locator("[name=activities][value=MADE]").check();}
   for(const [key,value] of Object.entries({public_name:"QA synthetic",representative_name:"QA synthetic",site_name:"QA site",village:"QA village",district:"Ujjain",pincode:"456001"}))
     await p.locator('[name="'+key+'"]').fill(value);
   await agree(p);await p.getByRole("button",{name:"पुष्टि करके आवेदन भेजें"}).click();await expect(p.getByText(/स्वतंत्र समीक्षा/)).toBeVisible();
   const args=await page.evaluate(()=>qa.calls.find(x=>x.name==="submit_city_commercial_enrollment").args);
   expect(args.p_role).toBe(role);
   expect(args.p_payload.application_type).toBe(role==="DISTRIBUTOR"?"PARTNER":role);
   expect(args.p_payload.organisation.organisation_type).toBe({PRODUCER:"SHG",FRANCHISE:"FRANCHISE_OPERATOR",DISTRIBUTOR:"LOCAL_PARTNER"}[role]);
   expect(args.p_payload.profile).toEqual(role==="PRODUCER"?{producer_type:"SHG",activity_types:["MADE"]}:role==="DISTRIBUTOR"?{partner_type:"DISTRIBUTOR"}:{});
   expect(await page.evaluate(()=>qa.calls.every(x=>!x.name.startsWith("activate_")))).toBe(true);
 }
});

test("keyboard refresh coalesces repeated reads and yields to an account switch",async({page})=>{
 const panel=await boot(page,"BUYER","registered");
 const reference=panel.locator("[data-enrollment-reference]");
 const refresh=panel.getByRole("button",{name:"स्थिति फिर जाँचें"});
 const reads=()=>page.evaluate(()=>qa.calls.filter(x=>x.name==="read_my_city_commercial_enrollments").length);
 await expect(reference).toHaveText(E);
 await page.evaluate(()=>{qa.holdEnrollmentRead=true;});
 await refresh.focus();
 await page.keyboard.press("Enter");
 await expect.poll(reads).toBe(2);
 await page.keyboard.press("Enter");
 await page.keyboard.press("Space");
 expect(await reads()).toBe(2);
 await expect(refresh).toBeFocused();
 await expect(refresh).toHaveAttribute("aria-disabled","true");
 await expect(reference).toHaveCount(0);
 await page.evaluate(()=>qa.releaseEnrollmentRead());
 await expect(reference).toHaveText(E);
 await expect(refresh).toBeEnabled();

 await page.evaluate(()=>{qa.holdEnrollmentRead=true;});
 await page.keyboard.press("Enter");
 await expect.poll(reads).toBe(3);
 await page.evaluate(other=>{
   qa.user=other;
   window.dispatchEvent(new Event("gramsetu:staging-session-changed"));
 },OTHER);
 await expect(panel.locator("[name=terms]")).toBeVisible();
 await expect(refresh).toBeEnabled();
 await page.evaluate(()=>qa.releaseEnrollmentRead());
 await expect(reference).toHaveCount(0);
 expect(await reads()).toBe(4);
 expect(await page.evaluate(()=>qa.calls.filter(x=>/^(submit|activate)_/.test(x.name)))).toEqual([]);
});
