const {test,expect}=require("@playwright/test");
const id=n=>String(n).repeat(8)+"-"+String(n).repeat(4)+"-4"+String(n).repeat(3)+"-8"+String(n).repeat(3)+"-"+String(n).repeat(12);
const U=id(1),OTHER=id(2),EN=id(3),DRAFT=id(4),INTENT=id(5),RECEIPT=id(6);
async function boot(page,enabled=true){
 await page.goto("/gramsetu/marketplace/");
 await page.evaluate(async({U,OTHER,EN,DRAFT,INTENT,RECEIPT,enabled})=>{
  const m=await import("/gramsetu/marketplace/city-commercial-evidence-intake.js"),target=document.createElement("main");target.id="evidence-qa";document.body.append(target);
  const q=window.qa={user:U,rows:[],calls:[],uploads:0,fail:false};
  m.configureCityCommercialEvidenceIntake({enabled,getSession:async()=>({user:{id:q.user}}),callRpc:async(name,args)=>{
   q.calls.push({name,args});if(q.user!==U)return [];
   if(name==="read_my_city_commercial_enrollments")return [{enrollment_id:EN,role:"BUYER",policy_current:true}];
   if(name==="list_my_city_commercial_catalogue_work")return [{draft_id:DRAFT,product_name:"QA कला",reviewed:false}];
   if(name==="read_my_city_commercial_catalogue_permissions")return {draft_id:DRAFT,is_author:false,can_review:true};
   if(name==="list_my_city_commercial_evidence_uploads")return q.rows;
   if(name==="create_my_city_commercial_evidence_upload_intent"){q.rows=[{intent_id:INTENT,file_kind:args.p_file_kind,status:"AWAITING_PRIVATE_UPLOAD"}];return {intentId:INTENT,status:"AWAITING_PRIVATE_UPLOAD"};}
   throw Error("denied");
  },uploadPrivateEvidence:async({intentId,mime,bytes})=>{
   q.uploads++;q.rows=[{intent_id:intentId,file_kind:"IDENTITY_DOCUMENT",status:"PENDING_REVIEW",receipt_id:RECEIPT}];if(q.fail)throw Error("unknown transport");return {intentId,receiptId:RECEIPT,status:"PENDING_REVIEW"};
  }});
  await m.mountCityCommercialEvidenceIntake("/membership/documents",target);
 },{U,OTHER,EN,DRAFT,INTENT,RECEIPT,enabled});
 return page.locator("#evidence-qa");
}
async function choose(p){await p.locator("input[type=file]").setInputFiles({name:"private-QA.pdf",mimeType:"application/pdf",buffer:Buffer.from("%PDF-1.7\nQA")});await p.locator("input[type=checkbox]").check();}
test("default off; owner only target and pending receipt, hash-only RPC",async({page})=>{
 let p=await boot(page,false);await expect(p.locator("form")).toHaveCount(0);p=await boot(page);
 await expect(p.locator("select[name=target] option")).toHaveCount(1);await choose(p);await p.getByRole("button",{name:"निजी प्रमाण भेजें"}).click();await expect(p.getByRole("status")).toHaveText(/प्रमाण प्राप्त/);
 const calls=await page.evaluate(()=>qa.calls);const request=calls.find(x=>x.name.startsWith("create_my_"));expect(request.args.p_target_id).toBe(EN);expect(request.args.p_sha256).toMatch(/^[a-f0-9]{64}$/);expect(JSON.stringify(request)).not.toContain("private-QA.pdf");
 await page.evaluate(OTHER=>{qa.user=OTHER;window.dispatchEvent(new Event("gramsetu:staging-session-changed"));},OTHER);await expect(p.getByRole("status")).toHaveText(/योग्य आवेदन/);await expect(p.getByText(RECEIPT,{exact:false})).toHaveCount(0);
});
test("unknown result recovered by owner receipt read without duplicate upload",async({page})=>{
 const p=await boot(page);await choose(p);await page.evaluate(()=>qa.fail=true);await p.getByRole("button",{name:"निजी प्रमाण भेजें"}).click();await expect(p.getByRole("status")).toHaveText(/प्राप्ति की पुष्टि नहीं/);await p.getByRole("button",{name:"निजी प्रमाण भेजें"}).click();await expect(p.getByRole("status")).toHaveText(/प्रमाण प्राप्त/);expect(await page.evaluate(()=>qa.uploads)).toBe(1);
});
test("offline suspends explicit upload; no automatic replay",async({page,context})=>{
 const p=await boot(page);await choose(p);await context.setOffline(true);await p.getByRole("button",{name:"निजी प्रमाण भेजें"}).click();await expect(p.getByRole("status")).toHaveText(/ऑफ़लाइन/);await context.setOffline(false);expect(await page.evaluate(()=>qa.uploads)).toBe(0);await p.getByRole("button",{name:"निजी प्रमाण भेजें"}).click();await expect(p.getByRole("status")).toHaveText(/प्रमाण प्राप्त/);
});
