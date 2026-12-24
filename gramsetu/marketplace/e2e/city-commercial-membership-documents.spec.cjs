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
  const qa=window.qa={user:U,calls:[],row,t,opts,doc:t.document_id,revoked:false,metadataOverride:{}};
  mod.configureCityCommercialMembershipDocuments({enabled:opts.enabled!==false,getSession:async()=>({user:{id:qa.user}}),loadApprovedDocumentTemplate:async()=>opts.badTemplate?"wrong":TEMPLATE,
    loadApprovedAgreementTerms:async()=>opts.badTerms?"wrong":TERMS,callRpc:async(name,args={})=>{
      qa.calls.push({name,args});if(name==="list_my_city_commercial_membership_documents")return qa.user===U?[qa.row]:[];
      if(name==="issue_my_city_commercial_membership_document"){qa.doc=DOC;qa.t.document_id=DOC;return DOC;}
      if(name==="read_my_city_commercial_membership_document")return qa.user===U?{document_id:DOC,kind:t.kind,template_version:t.template_version,template_sha256:t.template_sha256,role:row.role,issued_at:"2026-12-24T12:10:00Z",accepted_at:row.accepted_at,organisation_display_name:opts.role==="SELLER"?"QA public seller":null,policy_id:POL,terms_version:row.terms_version,terms_sha256:row.terms_sha256,privacy_version:row.privacy_version,status:qa.revoked?"INACTIVE":t.kind==="AGREEMENT_RECEIPT"?"ACCEPTANCE_RECEIPT":"CURRENT_GRAMSETU_ROLE",official_government_credential:false,digital_signature:false,...qa.metadataOverride}:null;
      throw Error("denied");
    }});
  mod.mountCityCommercialMembershipDocuments("/membership/documents",target);
 },{U,OTHER,EN,POL,DP,DOC,TEMPLATE,TERMS,opts:{...opts,temSha:sha(TEMPLATE),termSha:sha(TERMS)}});
 return page.locator("#docs-qa");
}
test("default-off and pending card/certificate never available",async({page})=>{
 let p=await boot(page,{enabled:false});await expect(p.locator("[data-city-commercial-membership-documents]")).toHaveCount(0);
 p=await boot(page,{kind:"MEMBERSHIP_CERTIFICATE",pendingCertificate:true});await expect(p.getByText(/भूमिका लंबित/)).toBeVisible();await expect(p.getByRole("button",{name:"दस्तावेज़ जारी करें"})).toHaveCount(0);
});
test("actual-shaped approved agreement receipt downloads safe printable HTML; owner switch clears",async({page})=>{
 const p=await boot(page);await p.getByRole("button",{name:"दस्तावेज़ जारी करें"}).click();
 expect(await page.evaluate(()=>qa.calls.filter(x=>x.name.startsWith("issue_")).length)).toBe(0);
 await p.locator("input[type=checkbox]").check();await p.getByRole("button",{name:"दस्तावेज़ जारी करें"}).click();
 await expect(p.getByText(TEMPLATE,{exact:true})).toBeVisible();await expect(p.getByText(TERMS,{exact:true})).toBeVisible();
 const download=page.waitForEvent("download");await p.getByRole("button",{name:"प्रिंट योग्य HTML डाउनलोड करें"}).click();const file=await download;
 const html=await fs.readFile(await file.path(),"utf8");
 expect(html).toContain("यह सरकारी प्रमाणपत्र");expect(html).toContain(DOC);expect(html).toContain(TERMS);expect(html).toContain("&lt;script&gt;");
 expect(html).not.toContain("<script>");expect(html).not.toContain(U);expect(html).not.toContain(EN);expect(html).not.toContain(POL);
 await page.evaluate(({OTHER})=>{qa.user=OTHER;window.dispatchEvent(new Event("gramsetu:staging-session-changed"));},{OTHER});await expect(p.getByText(TERMS,{exact:true})).toHaveCount(0);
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
