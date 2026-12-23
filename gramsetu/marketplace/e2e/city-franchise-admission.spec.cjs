const {test,expect}=require("@playwright/test");
test("protected synthetic franchise intake requires explicit terms, independent review and pending Operations admission",async({page,baseURL})=>{
 test.skip(!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(baseURL),"Loopback fixture only");
 const ids={applicant:"00000000-0000-4000-8000-000000000101",reviewer:"00000000-0000-4000-8000-000000000102",ops:"00000000-0000-4000-8000-000000000103",outsider:"00000000-0000-4000-8000-000000000104"};
 const intake="00000000-0000-4000-8000-000000000201",org="00000000-0000-4000-8000-000000000202",partner="00000000-0000-4000-8000-000000000203",site="00000000-0000-4000-8000-000000000204";
 let role="applicant",status="SUBMITTED",accepted=false,admitted=false,submitted=false;const writes=[];
 const date="2026-12-23T10:00:00Z";
 const fixture=route=>route.fulfill({json:null});
 await page.route("**/__franchise_pickup_fixture__/*",async route=>{
  const n=new URL(route.request().url()).pathname.split("/").pop(),b=route.request().postDataJSON();
  if(n==="session")return route.fulfill({json:{user_id:ids[role]}});
  if(n==="read_my_franchise_p0_intake"){
   if(b.p_role==="FRANCHISE"&&role==="applicant"&&submitted)return route.fulfill({json:{owner_id:ids.applicant,role:"FRANCHISE",intake_id:intake,status,version:"gramsetu-registration/1.2",submitted_at:date}});
   return fixture(route);
  }
  if(n==="submit_my_franchise_p0_intake"){expect(role).toBe("applicant");expect(b.p_role).toBe("FRANCHISE");expect(b.p_confirmed).toBe(true);submitted=true;writes.push(n);return route.fulfill({json:{owner_id:ids.applicant,role:"FRANCHISE",intake_id:intake,status,version:"gramsetu-registration/1.2",submitted_at:date}});}
  if(n==="start_franchise_p0_intake_review"){expect(role).toBe("reviewer");expect(b.p_intake_id).toBe(intake);status="UNDER_REVIEW";writes.push(n);return route.fulfill({json:{}});}
  if(n==="list_franchise_p0_intake_queue"){
   if(!["reviewer","ops"].includes(role))return route.fulfill({status:403,json:{code:"42501"}});
   return route.fulfill({json:[{intake_id:intake,role:"FRANCHISE",status,can_start_review:status==="SUBMITTED",can_preliminary_approve:false,can_admit:false,can_reject:false,admission_state:"NOT_ADMITTED"}]});
  }
  return route.fulfill({json:[]});
 });
 await page.route("**/__city_franchise_fixture__/*",async route=>{
  const n=new URL(route.request().url()).pathname.split("/").pop(),b=route.request().postDataJSON();
  const record=()=>({intake_id:intake,intake_status:status,terms_version:accepted?"P0-FRANCHISE-1":null,terms_accepted_at:accepted?date:null,organisation_id:admitted?org:null,partner_profile_id:admitted?partner:null,location_id:admitted?site:null,organisation_status:admitted?(status==="REJECTED"?"SUSPENDED":"UNDER_REVIEW"):null,membership_status:admitted?(status==="REJECTED"?"SUSPENDED":"INVITED"):null,partner_status:admitted?(status==="REJECTED"?"SUSPENDED":"PENDING"):null,location_status:admitted?(status==="REJECTED"?"SUSPENDED":"PENDING"):null,synthetic_only:true});
  if(n==="read_my_city_p0_franchise_admission")return route.fulfill({json:role==="applicant"&&submitted?record():null});
  if(n==="accept_my_city_p0_test_franchise_terms"){expect(role).toBe("applicant");expect(b).toEqual({p_intake_id:intake,p_version:"P0-FRANCHISE-1",p_confirmed:true});accepted=true;writes.push(n);return route.fulfill({json:record()});}
  if(n==="list_city_p0_test_franchise_queue"){
   if(!["reviewer","ops"].includes(role))return route.fulfill({status:403,json:{code:"42501"}});
   return route.fulfill({json:[{intake_id:intake,status,can_start_review:role==="reviewer"&&status==="SUBMITTED",can_preliminary_approve:role==="reviewer"&&status==="UNDER_REVIEW",can_admit:role==="ops"&&status==="APPROVED_IN_PRINCIPLE"&&accepted&&!admitted,can_reject:role==="reviewer"&&["UNDER_REVIEW","APPROVED_IN_PRINCIPLE"].includes(status),franchise_state:status==="REJECTED"?"FRANCHISE_SUSPENDED":admitted?"FRANCHISE_PENDING":status==="APPROVED_IN_PRINCIPLE"?(accepted?"FRANCHISE_OPERATIONS_PENDING":"FRANCHISE_TERMS_PENDING"):"FRANCHISE_NOT_ADMITTED"}]});
  }
  if(n==="review_city_p0_test_franchise"){expect(role).toBe("reviewer");expect(b.p_confirmed).toBe(true);status=b.p_action==="APPROVE"?"APPROVED_IN_PRINCIPLE":"REJECTED";writes.push(n);return route.fulfill({json:{}});}
  if(n==="admit_city_p0_test_franchise"){expect(role).toBe("ops");expect(status).toBe("APPROVED_IN_PRINCIPLE");expect(accepted).toBe(true);expect(b.p_confirmed).toBe(true);admitted=true;writes.push(n);return route.fulfill({json:{synthetic_only:true,activation_pending:true}});}
  throw Error("Unexpected franchise method "+n);
 });
 const go=async(path)=>page.goto("./?gs_p0_city=fixture&gs_city_franchise=fixture#/"+path,{waitUntil:"networkidle"});
 const intakePanel=page.locator("[data-p0-role-intake]"),queue=page.locator("[data-p0-intake-queue]");
 async function confirm(panel,button){const form=panel.locator("form").filter({has:page.getByRole("button",{name:button,exact:true})});await form.getByRole("checkbox").check();await form.getByRole("button",{name:button,exact:true}).click();}
 await go("apply/franchise");await confirm(intakePanel,"परीक्षण आवेदन जमा करें");
 await expect(intakePanel.getByRole("button",{name:"परीक्षण समझौता स्वीकार करें"})).toBeVisible();
 await expect(intakePanel).toContainText("केंद्र लंबित रहेगा");
 await confirm(intakePanel,"परीक्षण समझौता स्वीकार करें");await expect(intakePanel).toContainText("P0-FRANCHISE-1");
 role="reviewer";await go("workspace/ops/verification");await queue.getByRole("button",{name:"परीक्षण समीक्षा शुरू करें"}).click();await confirm(queue,"प्रारंभिक फ़्रेंचाइज़ समीक्षा मंज़ूर करें");await expect(queue).toContainText("अलग संचालन अधिकारी की मंज़ूरी बाकी");await expect(queue.getByRole("button",{name:"परीक्षण फ़्रेंचाइज़ लंबित मंज़ूरी दें"})).toHaveCount(0);
 role="ops";await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));await confirm(queue,"परीक्षण फ़्रेंचाइज़ लंबित मंज़ूरी दें");await expect(queue).toContainText("संचालक, स्टोर और केंद्र लंबित");
 role="applicant";await go("workspace/franchise/operations");await expect(intakePanel).toContainText("संचालन सक्रिय नहीं है");await expect(intakePanel.getByRole("button",{name:"परीक्षण समझौता स्वीकार करें"})).toBeHidden();
 role="outsider";await page.evaluate(()=>window.dispatchEvent(new Event("gramsetu:staging-session-changed")));await expect(intakePanel).not.toContainText(intake);await expect(intakePanel).not.toContainText("संचालन सक्रिय नहीं है");
 role="reviewer";await go("workspace/ops/verification");await confirm(queue,"परीक्षण फ़्रेंचाइज़ आवेदन अस्वीकार करें");await expect(queue).toContainText("परीक्षण फ़्रेंचाइज़ आवेदन निलंबित");
 role="applicant";await go("workspace/franchise/operations");await expect(intakePanel).toContainText("संचालन उपलब्ध नहीं");
 expect(writes).toEqual(["submit_my_franchise_p0_intake","accept_my_city_p0_test_franchise_terms","start_franchise_p0_intake_review","review_city_p0_test_franchise","admit_city_p0_test_franchise","review_city_p0_test_franchise"]);
});
