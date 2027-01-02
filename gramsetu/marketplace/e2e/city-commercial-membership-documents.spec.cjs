const {test,expect}=require("@playwright/test");
const {createHash}=require("node:crypto");const fs=require("node:fs/promises");
const sha=x=>createHash("sha256").update(x).digest("hex");
const id=n=>String(n).repeat(8)+"-"+String(n).repeat(4)+"-4"+String(n).repeat(3)+"-8"+String(n).repeat(3)+"-"+String(n).repeat(12);
const U=id(1),OTHER=id(2),EN=id(3),POL=id(4),DP=id(5),DOC=id(6);
const TEMPLATE="QA अनुमोदित प्रारूप <script>alert('unsafe')</script>",TERMS="QA स्वीकार की गई शर्तें";
async function boot(page,opts={}){
 await page.goto("/gramsetu/marketplace/");
 await page.evaluate(async({U,OTHER,EN,POL,DP,DOC,TEMPLATE,TERMS,opts})=>{
  const mod=await import("/gramsetu/marketplace/city-commercial-membership-documents.js"),target=document.createElement("main");target.id="docs-qa";document.body.append(target);
  const t={document_policy_id:DP,kind:opts.kind||"AGREEMENT_RECEIPT",template_version:"QA-DOC-1",template_sha256:opts.temSha,can_issue:!opts.pendingCertificate,document_id:opts.existing?DOC:null};
  const row={enrollment_id:EN,policy_id:POL,role:opts.role||"BUYER",accepted_at:"2026-12-24T12:00:00Z",terms_version:"QA-1",terms_sha256:opts.termSha,privacy_version:"QA-PRIVACY",role_current:!opts.pendingCertificate,templates:[t]};
  const otherRow={...row,enrollment_id:"77777777-7777-4777-8777-777777777777",policy_id:"88888888-8888-4888-8888-888888888888",role:opts.extraRole,templates:[{...t,document_policy_id:"99999999-9999-4999-8999-999999999999",document_id:null}]};
  const qa=window.qa={user:U,calls:[],row,t,opts,doc:t.document_id,revoked:false,metadataOverride:{}};
  mod.configureCityCommercialMembershipDocuments({enabled:opts.enabled!==false,membershipRole:opts.membershipRole,getSession:async()=>{
    if(qa.sessionWait)await qa.sessionWait;
    return {user:{id:qa.user}};
  },loadApprovedDocumentTemplate:async()=>opts.badTemplate?"wrong":TEMPLATE,
    loadApprovedAgreementTerms:async()=>opts.badTerms?"wrong":TERMS,callRpc:async(name,args={})=>{
      qa.calls.push({name,args});
      if(name==="list_my_city_commercial_membership_documents"){
       if(qa.readList)return qa.readList(qa.user);
       if(qa.listGate)await qa.listGate;
       if(qa.listFails)throw Error("Synthetic list read failed");
       return qa.user===U?(opts.extraRole?[qa.row,otherRow]:[qa.row]):[];
      }
      if(name==="issue_my_city_commercial_membership_document"){qa.doc=DOC;qa.t.document_id=DOC;return DOC;}
      if(name==="read_my_city_commercial_membership_document")return qa.user===U?{document_id:DOC,kind:t.kind,template_version:t.template_version,template_sha256:t.template_sha256,role:row.role,issued_at:"2026-12-24T12:10:00Z",accepted_at:row.accepted_at,organisation_display_name:opts.role==="SELLER"?"QA public seller":null,policy_id:POL,terms_version:row.terms_version,terms_sha256:row.terms_sha256,privacy_version:row.privacy_version,status:qa.revoked?"INACTIVE":t.kind==="AGREEMENT_RECEIPT"?"ACCEPTANCE_RECEIPT":"CURRENT_GRAMSETU_ROLE",official_government_credential:false,digital_signature:false,...qa.metadataOverride}:null;
      throw Error("denied");
    }});
  mod.mountCityCommercialMembershipDocuments(opts.path||"/membership/documents",target);
 },{U,OTHER,EN,POL,DP,DOC,TEMPLATE,TERMS,opts:{...opts,temSha:sha(TEMPLATE),termSha:sha(TERMS)}});
 return page.locator("#docs-qa");
}
test("default-off and pending card/certificate never available",async({page})=>{
 let p=await boot(page,{enabled:false});await expect(p.locator("[data-city-commercial-membership-documents]")).toHaveCount(0);
 p=await boot(page,{kind:"MEMBERSHIP_CERTIFICATE",pendingCertificate:true});await expect(p.getByText(/भूमिका लंबित/)).toBeVisible();await expect(p.getByRole("button",{name:"दस्तावेज़ जारी करें"})).toHaveCount(0);
});
test("inactive role blocks a stale card or certificate while a historical agreement can open",async({page})=>{
 for(const [kind,existing] of [["ROLE_CARD",true],["MEMBERSHIP_CERTIFICATE",false]]){
  const panel=await boot(page,{kind,existing});
  await page.evaluate(()=>{qa.row.role_current=false;});
  await panel.getByRole("button",{name:"स्थिति फिर जाँचें"}).click();
  await expect(panel.getByText("यह दस्तावेज़ वर्तमान मंज़ूरी में उपलब्ध नहीं है।",{exact:true})).toBeVisible();
  await expect(panel.getByRole("button",{name:"दस्तावेज़ खोलें"})).toHaveCount(0);
  await expect(panel.getByRole("button",{name:"दस्तावेज़ जारी करें"})).toHaveCount(0);
  expect(await page.evaluate(()=>qa.calls.filter(call=>!call.name.startsWith("list_")))).toEqual([]);
 }
 const history=await boot(page,{existing:true});
 await page.evaluate(()=>{qa.row.role_current=false;});
 await history.getByRole("button",{name:"स्थिति फिर जाँचें"}).click();
 await expect(history.getByText(/भूमिका लंबित या वर्तमान नहीं/)).toBeVisible();
 await history.getByRole("button",{name:"दस्तावेज़ खोलें"}).click();
 await expect(history.getByText(TERMS,{exact:true})).toBeVisible();
 const download=page.waitForEvent("download");
 await history.getByRole("button",{name:"प्रिंट योग्य HTML डाउनलोड करें"}).click();
 const html=await fs.readFile(await (await download).path(),"utf8");
 expect(html).toContain("स्वीकृति की पावती; भूमिका मंज़ूरी का प्रमाण नहीं");
 expect(html).not.toContain("ग्रामसेतु की वर्तमान भूमिका जाँची गई");
});
test("keyboard status refresh keeps retry available and clears stale cards",async({page})=>{
 const panel=await boot(page,{kind:"ROLE_CARD",existing:true});
 const refresh=panel.getByRole("button",{name:"स्थिति फिर जाँचें"});
 const open=panel.getByRole("button",{name:"दस्तावेज़ खोलें"});
 await expect(open).toBeVisible();
 await page.evaluate(()=>{
  qa.listFails=true;
  qa.listGate=new Promise(resolve=>{qa.releaseList=resolve;});
 });
 await refresh.focus();
 await page.keyboard.press("Enter");
 await expect(panel.getByRole("status")).toHaveText("दस्तावेज़ जाँचे जा रहे हैं…");
 await expect(refresh).toBeFocused();
 await expect(refresh).toHaveAttribute("aria-disabled","true");
 await expect(open).toHaveCount(0);
 await page.keyboard.press("Enter");
 expect(await page.evaluate(()=>qa.calls.length)).toBe(2);

 await page.evaluate(()=>qa.releaseList());
 await expect(panel.getByRole("status")).toHaveText("अनुमोदित दस्तावेज़ अभी उपलब्ध नहीं हैं।");
 await expect(refresh).toBeFocused();
 await expect(refresh).toBeEnabled();
 await expect(open).toHaveCount(0);

 await page.evaluate(()=>{
  qa.listGate=null;qa.listFails=false;qa.row.role_current=false;
 });
 await page.keyboard.press("Enter");
 await expect(panel.getByText("यह दस्तावेज़ वर्तमान मंज़ूरी में उपलब्ध नहीं है।",{exact:true})).toBeVisible();
 await expect(refresh).toBeFocused();
 await expect(open).toHaveCount(0);
 expect(await page.evaluate(()=>qa.calls.map(call=>call.name))).toEqual(Array(3).fill("list_my_city_commercial_membership_documents"));
});
test("a late list response keeps the current account refresh pending",async({page})=>{
 const panel=await boot(page,{kind:"ROLE_CARD",existing:true});
 const refresh=panel.getByRole("button",{name:"स्थिति फिर जाँचें"});
 const status=panel.getByRole("status");
 const reference=panel.locator("[data-enrollment-reference]");
 await expect(reference).toHaveText(EN);

 await page.evaluate(({U,OTHER})=>{
  const currentRow={...qa.row,enrollment_id:OTHER,role_current:false};
  const waitForOld=new Promise(resolve=>{qa.finishOldList=resolve;});
  const waitForCurrent=new Promise(resolve=>{qa.finishCurrentList=resolve;});
  qa.readList=async actor=>{
   if(actor===U){
    qa.oldListStarted=true;
    await waitForOld;
    qa.oldListEnded=true;
    return [qa.row];
   }
   qa.currentListStarted=true;
   await waitForCurrent;
   return [currentRow];
  };
 },{U,OTHER});

 await refresh.focus();
 await page.keyboard.press("Enter");
 await page.waitForFunction(()=>qa.oldListStarted);
 await page.evaluate(other=>{
  qa.user=other;
  window.dispatchEvent(new Event("gramsetu:staging-session-changed"));
 },OTHER);
 await page.waitForFunction(()=>qa.currentListStarted);
 await page.evaluate(()=>qa.finishOldList());
 await page.waitForFunction(()=>qa.oldListEnded);
 await expect(status).toHaveText("दस्तावेज़ जाँचे जा रहे हैं…");
 await expect(refresh).toBeFocused();
 await expect(refresh).toHaveAttribute("aria-disabled","true");
 await expect(reference).toHaveCount(0);
 await page.keyboard.press("Enter");
 expect(await page.evaluate(()=>qa.calls.length)).toBe(3);

 await page.evaluate(()=>qa.finishCurrentList());
 await expect(reference).toHaveText(OTHER);
 await expect(status).toHaveText("अपने खाते की स्थिति सर्वर से जाँची गई।");
 await expect(refresh).toBeEnabled();
 await expect(panel.getByRole("button",{name:"दस्तावेज़ खोलें"})).toHaveCount(0);
 expect(await page.evaluate(()=>qa.calls.map(call=>call.name))).toEqual(Array(3).fill("list_my_city_commercial_membership_documents"));
});
test("actual-shaped approved agreement receipt downloads safe printable HTML; owner switch clears",async({page})=>{
 const p=await boot(page);
 await expect(p.locator("[data-enrollment-reference]")).toHaveText(EN);
 await p.getByRole("button",{name:"दस्तावेज़ जारी करें"}).click();
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith("issue_")).length)).toBe(0);
 await p.locator("input[type=checkbox]").check();await p.getByRole("button",{name:"दस्तावेज़ जारी करें"}).click();
 await expect(p.getByText(TEMPLATE,{exact:true})).toBeVisible();await expect(p.getByText(TERMS,{exact:true})).toBeVisible();
 const download=page.waitForEvent("download");await p.getByRole("button",{name:"प्रिंट योग्य HTML डाउनलोड करें"}).click();const file=await download;
 const html=await fs.readFile(await file.path(),"utf8");
 expect(html).toContain("यह सरकारी प्रमाणपत्र");expect(html).toContain(DOC);expect(html).toContain(TERMS);expect(html).toContain("&lt;script&gt;");
 expect(html).not.toContain("<script>");expect(html).not.toContain(U);expect(html).not.toContain(EN);expect(html).not.toContain(POL);
 await page.evaluate(({OTHER})=>{qa.user=OTHER;window.dispatchEvent(new Event("gramsetu:staging-session-changed"));},{OTHER});await expect(p.getByText(TERMS,{exact:true})).toHaveCount(0);
 await expect(p.locator("[data-enrollment-reference]")).toHaveCount(0);
});
test("keyboard open puts focus on the restored document and Tab reaches print",async({page})=>{
 const panel=await boot(page,{existing:true,role:"SELLER",kind:"ROLE_CARD",path:"/workspace/seller/documents"});
 const open=panel.getByRole("button",{name:"दस्तावेज़ खोलें"});
 await open.focus();
 await page.keyboard.press("Enter");
 const print=panel.getByRole("button",{name:"प्रिंट योग्य HTML डाउनलोड करें"});
 await expect(print).toBeVisible();
 await expect(panel.getByRole("heading",{name:"ग्रामसेतु भूमिका कार्ड",exact:true})).toBeFocused();
 await page.keyboard.press("Tab");
 await expect(print).toBeFocused();
 const download=page.waitForEvent("download");
 await page.keyboard.press("Enter");
 const html=await fs.readFile(await (await download).path(),"utf8");
 expect(html).toContain("QA public seller");
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith("issue_")).length)).toBe(0);
});

test("a delayed document open preserves focus moved elsewhere",async({page})=>{
 const panel=await boot(page,{existing:true});
 const open=panel.getByRole("button",{name:"दस्तावेज़ खोलें"});
 const refresh=panel.getByRole("button",{name:"स्थिति फिर जाँचें"});
 await page.evaluate(()=>{qa.sessionWait=new Promise(resolve=>{qa.releaseSession=resolve;});});
 await open.focus();
 await page.keyboard.press("Enter");
 await refresh.focus();
 await page.evaluate(()=>{qa.releaseSession();qa.sessionWait=null;});
 await expect(panel.getByRole("button",{name:"प्रिंट योग्य HTML डाउनलोड करें"})).toBeVisible();
 await expect(refresh).toBeFocused();
});

test("rapid printable activation rechecks and downloads once",async({page})=>{
 const panel=await boot(page,{existing:true});
 await panel.getByRole("button",{name:"दस्तावेज़ खोलें"}).click();
 const control=panel.getByRole("button",{name:"प्रिंट योग्य HTML डाउनलोड करें"});
 await expect(control).toBeVisible();
 const reads=()=>page.evaluate(()=>qa.calls.filter(entry=>entry.name==="read_my_city_commercial_membership_document").length);
 const before=await reads();
 const downloads=[];
 page.on("download",file=>downloads.push(file.suggestedFilename()));
 const downloaded=page.waitForEvent("download");
 await control.evaluate(button=>{
  qa.sessionWait=new Promise(resolve=>{qa.releaseSession=resolve;});
  button.click();
  button.click();
  qa.releaseSession();
  qa.sessionWait=null;
 });
 await downloaded;
 await expect(panel.getByRole("status")).toHaveText(/प्रिंट योग्य निजी दस्तावेज़ डाउनलोड हुआ/);
 expect(await reads(),"duplicate activation must perform only one fresh document read").toBe(before+1);
 expect(downloads).toHaveLength(1);
 expect(await control.getAttribute("aria-disabled")).toBeNull();
});

test("wrong approved artifacts refuse issuance; revoked card cannot be downloaded",async({page})=>{
 let p=await boot(page,{badTerms:true});await p.locator("input[type=checkbox]").check();await p.getByRole("button",{name:"दस्तावेज़ जारी करें"}).click();await expect(p.getByRole("status")).toHaveText(/सत्यापित नहीं/);
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith("issue_")).length)).toBe(0);
 p=await boot(page,{existing:true,role:"SELLER",kind:"ROLE_CARD"});await p.getByRole("button",{name:"दस्तावेज़ खोलें"}).click();await expect(p.getByRole("button",{name:"प्रिंट योग्य HTML डाउनलोड करें"})).toBeVisible();
 await page.evaluate(()=>qa.revoked=true);await p.getByRole("button",{name:"प्रिंट योग्य HTML डाउनलोड करें"}).click();await expect(p.getByRole("status")).toHaveText(/डाउनलोड नहीं हुआ/);
});

test("immutable document metadata mismatches refuse preview and download",async({page})=>{
 for(const override of [{terms_version:"WRONG"},{privacy_version:null},{accepted_at:"2026-12-24T12:01:00Z"}]){
  const p=await boot(page,{existing:true,role:"FRANCHISE",kind:"MEMBERSHIP_CERTIFICATE"});
  await page.evaluate(v=>qa.metadataOverride=v,override);await p.getByRole("button",{name:"दस्तावेज़ खोलें"}).click();
  await expect(p.getByRole("status")).toHaveText(/सत्यापित नहीं/);await expect(p.getByRole("button",{name:"प्रिंट योग्य HTML डाउनलोड करें"})).toHaveCount(0);
 }
 const p=await boot(page,{existing:true,role:"DISTRIBUTOR",kind:"ROLE_CARD"});
 await p.getByRole("button",{name:"दस्तावेज़ खोलें"}).click();await expect(p.getByRole("button",{name:"प्रिंट योग्य HTML डाउनलोड करें"})).toBeVisible();
 await page.evaluate(()=>qa.metadataOverride={terms_version:"WRONG"});await p.getByRole("button",{name:"प्रिंट योग्य HTML डाउनलोड करें"}).click();await expect(p.getByRole("status")).toHaveText(/डाउनलोड नहीं हुआ/);
 await page.evaluate(()=>qa.metadataOverride={accepted_at:"2026-12-24T17:30:00+05:30"});const download=page.waitForEvent("download");await p.getByRole("button",{name:"प्रिंट योग्य HTML डाउनलोड करें"}).click();const file=await download;const html=await fs.readFile(await file.path(),"utf8");expect(html).toContain("वितरक");expect(html).toContain("QA-1");expect(html).toContain("QA-PRIVACY");
});

test("dedicated role document workspaces show and issue only that owner's selected role",async({page})=>{
 const p=await boot(page,{role:"SELLER",extraRole:"BUYER",kind:"ROLE_CARD",path:"/workspace/seller/documents"});
 await expect(p.getByRole("heading",{name:"विक्रेता",exact:true})).toBeVisible();
 await expect(p.getByRole("heading",{name:"खरीदार",exact:true})).toHaveCount(0);
 await expect(p.locator("[data-enrollment-reference]")).toHaveText([EN]);
 await expect(p.getByRole("button",{name:"दस्तावेज़ जारी करें"})).toHaveCount(1);
 await p.locator("input[type=checkbox]").check();await p.getByRole("button",{name:"दस्तावेज़ जारी करें"}).click();
 await expect(p.getByRole("button",{name:"प्रिंट योग्य HTML डाउनलोड करें"})).toBeVisible();
 const issued=await page.evaluate(()=>qa.calls.filter(x=>x.name==="issue_my_city_commercial_membership_document"));
 expect(issued).toHaveLength(1);expect(issued[0].args.p_enrollment_id).toBe(EN);expect(issued[0].args.p_document_policy_id).toBe(DP);
 for(const [route,role,label] of [["customer","BUYER","खरीदार"],["seller","SELLER","विक्रेता"],["producer","PRODUCER","उत्पादक"],["franchise","FRANCHISE","फ़्रेंचाइज़"],["distributor","DISTRIBUTOR","वितरक"],["delivery","DELIVERY","डिलीवरी पार्टनर"]]){
  const otherRole=role==="BUYER"?"SELLER":"BUYER",otherLabel=otherRole==="BUYER"?"खरीदार":"विक्रेता";const scoped=await boot(page,{role,extraRole:otherRole,path:"/workspace/"+route+"/documents"});await expect(scoped.getByRole("heading",{name:label,exact:true})).toBeVisible();await expect(scoped.getByRole("heading",{name:otherLabel,exact:true})).toHaveCount(0);await expect(scoped.getByRole("button",{name:"दस्तावेज़ जारी करें"})).toHaveCount(1);
 }
 const missing=await boot(page,{role:"SELLER",extraRole:"BUYER",path:"/workspace/franchise/documents"});
 await expect(missing.getByText(/इस भूमिका का स्वीकृत पंजीकरण/)).toBeVisible();await expect(missing.getByRole("button",{name:"दस्तावेज़ जारी करें"})).toHaveCount(0);
 await expect(missing.locator("[data-enrollment-reference]")).toHaveCount(0);
 const combined=await boot(page,{role:"SELLER",extraRole:"BUYER"});await expect(combined.getByRole("heading",{name:"विक्रेता",exact:true})).toBeVisible();await expect(combined.getByRole("heading",{name:"खरीदार",exact:true})).toBeVisible();
 const mismatch=await boot(page,{role:"SELLER",extraRole:"BUYER",path:"/workspace/seller/documents",membershipRole:"BUYER"});await expect(mismatch.getByRole("status")).toHaveText(/भूमिका का चयन मेल नहीं/);expect(await page.evaluate(()=>qa.calls)).toHaveLength(0);
});

test("membership document rejects impossible and ambiguous server timestamps", async ({page})=>{
 const p=await boot(page,{existing:true,role:"SELLER",kind:"ROLE_CARD"});
 const open=p.getByRole("button",{name:"दस्तावेज़ खोलें"});
 const download=p.getByRole("button",{name:"प्रिंट योग्य HTML डाउनलोड करें"});
 const downloads=[];
 page.on("download",file=>downloads.push(file.suggestedFilename()));
 for(const issued_at of ["2026-02-30T12:00:00Z","2026-12-24T12:10:00","2026-12-24T11:59:59Z"]){
  await page.evaluate(value=>{qa.metadataOverride={issued_at:value};},issued_at);
  await open.click();
  await expect(p.getByRole("status")).toHaveText(/सत्यापित नहीं/,{timeout:3000});
  await expect(download).toHaveCount(0);
 }
 await page.evaluate(()=>{
  qa.row.accepted_at="2026-03-02T12:00:00Z";
  qa.metadataOverride={accepted_at:"2026-02-30T12:00:00Z",issued_at:"2026-03-02T12:10:00Z"};
 });
 await open.click();
 await expect(p.getByRole("status")).toHaveText(/सत्यापित नहीं/);
 await page.evaluate(()=>{qa.metadataOverride={accepted_at:"2026-03-02T17:30:00+05:30",issued_at:"2026-03-02T12:10:00Z"};});
 await open.click();
 await expect(download).toBeVisible();
 await page.evaluate(()=>{qa.metadataOverride.issued_at="2026-02-30T12:10:00Z";});
 await download.click();
 await expect(p.getByRole("status")).toHaveText(/डाउनलोड नहीं हुआ/);
 expect(downloads).toEqual([]);
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith("issue_")))).toEqual([]);
});
