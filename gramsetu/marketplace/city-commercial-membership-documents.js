// Actual owner-private commercial membership documents; no government or
// digitally signed credential claims. No persistence, external AI or uploads.
const ID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,SHA=/^[0-9a-f]{64}$/;
const kinds={AGREEMENT_RECEIPT:"स्वीकृत समझौते की पावती",ROLE_CARD:"ग्रामसेतु भूमिका कार्ड",MEMBERSHIP_CERTIFICATE:"ग्रामसेतु सदस्यता पुष्टि-पत्र"};
const roles={BUYER:"खरीदार",SELLER:"विक्रेता",PRODUCER:"उत्पादक",FRANCHISE:"फ़्रेंचाइज़",DISTRIBUTOR:"वितरक",DELIVERY:"डिलीवरी पार्टनर"};
const roleRoutes=Object.freeze({"/workspace/customer/documents":"BUYER","/workspace/seller/documents":"SELLER","/workspace/producer/documents":"PRODUCER","/workspace/franchise/documents":"FRANCHISE","/workspace/distributor/documents":"DISTRIBUTOR","/workspace/delivery/documents":"DELIVERY"});
const routes=new Set([...Object.keys(roleRoutes),"/membership/documents"]);
const allowed=new Set(["list_my_city_commercial_membership_documents","issue_my_city_commercial_membership_document","read_my_city_commercial_membership_document"]);
let cfg;
export function configureCityCommercialMembershipDocuments(options={}){
 cfg=options.enabled===true&&typeof options.getSession==="function"&&typeof options.callRpc==="function"?Object.freeze({...options}):undefined;
}
export const cityCommercialMembershipDocumentsEnabled=path=>Boolean(cfg)&&routes.has(path);
function el(tag,value,attrs={}){const n=document.createElement(tag);if(value!==null)n.textContent=String(value);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;}
function btn(text,fn){const b=el("button",text,{type:"button",class:"gs-action"});b.addEventListener("click",fn);return b;}
const stamp=v=>{const d=new Date(v);return Number.isFinite(d.valueOf())?new Intl.DateTimeFormat("hi-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(d):"उपलब्ध नहीं";};
async function exactText(text,hash){
 if(typeof text!=="string"||!text.trim()||text.length>256000||!SHA.test(hash||""))throw Error("APPROVED_ARTIFACT_UNAVAILABLE");
 const got=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))),x=>x.toString(16).padStart(2,"0")).join("");
 if(got!==hash)throw Error("APPROVED_ARTIFACT_MISMATCH");return text;
}
// PostgreSQL timestamptz includes an offset. Validate the calendar before parsing.
const documentTimestamp=/^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.(\d{1,6}))?(?:Z|[+-]\d{2}:[0-5]\d)$/;
function documentTime(value){
 const parts=typeof value==="string"?documentTimestamp.exec(value):null;
 if(!parts||parts[1]==="0000")return NaN;
 const [,year,month,day,fraction=""]=parts;
 const monthEnd=new Date(0);
 monthEnd.setUTCFullYear(Number(year),Number(month),0);
 if(Number(day)>monthEnd.getUTCDate())return NaN;
 // Keep PostgreSQL microseconds when comparing these operational timestamps.
 return Date.parse(value)*1000+Number(fraction.padEnd(6,"0").slice(3));
}
function validRecord(m,id,t,row){
 const issued=documentTime(m?.issued_at),accepted=documentTime(m?.accepted_at);
 return m&&m.document_id===id&&m.kind===t.kind&&m.role===row.role&&m.template_version===t.template_version&&m.template_sha256===t.template_sha256&&m.policy_id===row.policy_id&&m.terms_sha256===row.terms_sha256&&m.official_government_credential===false&&m.digital_signature===false
 &&["ACCEPTANCE_RECEIPT","CURRENT_GRAMSETU_ROLE","INACTIVE"].includes(m.status)
 &&typeof row.terms_version==="string"&&row.terms_version.trim().length>0&&m.terms_version===row.terms_version
 &&typeof row.privacy_version==="string"&&row.privacy_version.trim().length>0&&m.privacy_version===row.privacy_version
 &&Number.isFinite(issued)&&Number.isFinite(accepted)&&issued>=accepted&&accepted===documentTime(row.accepted_at);
}
function downloadable(m,template,terms){
 // Construct detached document using textContent, not concatenated untrusted HTML.
 const doc=document.implementation.createHTMLDocument("ग्रामसेतु निजी दस्तावेज़");doc.documentElement.lang="hi";
 doc.head.append(el("meta",null,{charset:"utf-8"}),el("meta",null,{name:"viewport",content:"width=device-width,initial-scale=1"}),el("meta",null,{name:"referrer",content:"no-referrer"}));
 const style=el("style","body{font-family:system-ui,sans-serif;max-width:760px;margin:auto;padding:24px;line-height:1.6;color:#182c21}header{border-bottom:3px solid #277342}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}dt{font-weight:700}@media print{body{padding:0;max-width:none}a{color:inherit}}");
 doc.head.append(style);
 const header=el("header",null);header.append(el("h1",kinds[m.kind]),el("p","ग्रामसेतु · निजी खाता दस्तावेज़"));doc.body.append(header);
 doc.body.append(el("p","यह सरकारी प्रमाणपत्र, लाइसेंस या डिजिटल हस्ताक्षर नहीं है। इससे बिक्री, भुगतान, संचालन या कानूनी अनुमति स्वतः नहीं मिलती।"));
 const dl=el("dl",null);for(const [k,v] of [["दस्तावेज़ संख्या",m.document_id],["भूमिका",roles[m.role]],["स्थिति",m.status==="CURRENT_GRAMSETU_ROLE"?"ग्रामसेतु की वर्तमान भूमिका जाँची गई": "स्वीकृति की पावती; भूमिका मंज़ूरी का प्रमाण नहीं"],["जारी किया",stamp(m.issued_at)],["स्वीकृति समय",stamp(m.accepted_at)],["प्रारूप संस्करण",m.template_version],["शर्तों का संस्करण",m.terms_version],["निजता सूचना संस्करण",m.privacy_version],["स्थिति जाँची",stamp(new Date().toISOString())]]){
  dl.append(el("dt",k),el("dd",v));
 }
 if(m.organisation_display_name)dl.append(el("dt","संस्था का सार्वजनिक नाम"),el("dd",m.organisation_display_name));
 doc.body.append(dl,el("p","वर्तमान स्थिति बाद में बदल सकती है। उपयोग से पहले अपने ग्रामसेतु खाते में फिर जाँचें।"),el("h2","स्वीकृत दस्तावेज़ प्रारूप"),el("pre",template));
 if(terms!==null)doc.body.append(el("h2","स्वीकार की गई शर्तें"),el("pre",terms));
 doc.body.append(el("p","प्रिंट या PDF बनाने के लिए ब्राउज़र का Print विकल्प उपयोग करें। निजी दस्तावेज़ केवल अपनी ज़रूरत पर साझा करें।"));
 return "<!doctype html>\n"+doc.documentElement.outerHTML;
}
export function mountCityCommercialMembershipDocuments(path,target){
 if(!cityCommercialMembershipDocumentsEnabled(path)||!target)return{dispose(){}};
 const c=cfg,section=el("section",null,{class:"gs-card","data-city-commercial-membership-documents":"true"}),status=el("p","",{role:"status","aria-live":"polite"}),body=el("div",null);
 section.append(el("h2","मेरे ग्रामसेतु दस्तावेज़"),el("p","यह निजी खाता दस्तावेज़ हैं; सरकारी प्रमाणपत्र या डिजिटल हस्ताक्षर नहीं। प्रमाण की स्थिति बदल सकती है।"),status,body);
 target.replaceChildren(section);
 const routeRole=Object.hasOwn(roleRoutes,path)?roleRoutes[path]:null,configuredRole=c.membershipRole||null;
 // A dedicated workspace never offers an unrelated role, even for the same
 // signed-in owner. The general account route retains all own roles.
 if(configuredRole&&(!Object.hasOwn(roles,configuredRole)||routeRole&&configuredRole!==routeRole)){status.textContent="भूमिका का चयन मेल नहीं खाता। दस्तावेज़ अभी उपलब्ध नहीं हैं।";return{dispose(){section.remove();}};}
 const selectedRole=routeRole||configuredRole;
 if(selectedRole)section.insertBefore(el("p","दस्तावेज़ भूमिका: "+roles[selectedRole]),status);
 let disposed=false,epoch=0,user=null,busy=false,refreshing=false,pending=null;const urls=new Set();
 const reload=btn("स्थिति फिर जाँचें",()=>{if(!busy&&!refreshing)void refresh();});
 section.append(reload);
 const live=v=>!disposed&&section.isConnected&&epoch===v&&cfg===c;
 const issuedDocumentKeys=c.issuedDocumentKeys??new Set();
 const issueKey=(id,row,t)=>[id,row.enrollment_id,t.document_policy_id].join(":");
 const rpc=(name,args={})=>{if(!allowed.has(name))throw Error("DOCUMENT_RPC_DENIED");return c.callRpc(name,args);};
 const session=async()=>{const id=(await c.getSession())?.user?.id;return ID.test(id||"")?id:null;};
 const same=async(v,id)=>live(v)&&await session()===id&&live(v);
 const clearUrls=()=>{for(const u of urls)URL.revokeObjectURL(u);urls.clear();};
 const notice=s=>{if(!disposed)status.textContent=s;};
 async function refresh(){
  const v=++epoch;refreshing=true;
  reload.setAttribute("aria-disabled","true");reload.setAttribute("aria-busy","true");
  clearUrls();body.replaceChildren();notice("दस्तावेज़ जाँचे जा रहे हैं…");
  try{
   const id=await session();if(!live(v))return;if(id!==user){user=id;pending=null;}
   if(!id){notice("अपने सुरक्षित खाते में साइन इन करें।");return;}
   const allRows=await rpc("list_my_city_commercial_membership_documents");
   if(!await same(v,id))return;if(!Array.isArray(allRows)||allRows.some(r=>!ID.test(r.enrollment_id||"")||!ID.test(r.policy_id||"")||!Object.hasOwn(roles,r.role)||!Array.isArray(r.templates)))throw Error("DOCUMENT_READ_INVALID");
   const rows=selectedRole?allRows.filter(r=>r.role===selectedRole):allRows;
   if(!rows.length)body.append(el("p",selectedRole?"इस भूमिका का स्वीकृत पंजीकरण अभी नहीं मिला।":"अभी कोई स्वीकृत पंजीकरण नहीं मिला।"));
   for(const row of rows){
    const card=el("article",null,{class:"gs-card"});card.append(el("h3",roles[row.role]),el("p",row.role_current===true?"ग्रामसेतु की भूमिका वर्तमान में जाँची गई।":"भूमिका लंबित या वर्तमान नहीं। सिर्फ शर्तों की पावती उपलब्ध हो सकती है।"),el("p","शर्तों का संस्करण: "+row.terms_version));
    const reference=el("p",row.role==="BUYER"?"खरीदार पंजीकरण संदर्भ: ":"आवेदन संदर्भ: ");
    reference.append(el("bdi",row.enrollment_id,{dir:"ltr","data-enrollment-reference":""}));
    card.append(reference);
    for(const t of row.templates){
     if(!ID.test(t.document_policy_id||"")||!Object.hasOwn(kinds,t.kind)||!SHA.test(t.template_sha256||"")||typeof t.template_version!=="string")throw Error("TEMPLATE_INVALID");
     const item=el("div",null,{"data-membership-kind":t.kind});item.append(el("h4",kinds[t.kind]),el("p","प्रारूप: "+t.template_version));
     if(t.document_id&&!ID.test(t.document_id))throw Error("DOCUMENT_ID_INVALID");
     const key=issueKey(id,row,t);
     if(t.document_id){
      issuedDocumentKeys.add(key);
      if(pending?.key===key)pending=null;
     }
     if(t.can_issue!==true||(t.kind!=="AGREEMENT_RECEIPT"&&row.role_current!==true)){
      item.append(el("p","यह दस्तावेज़ वर्तमान मंज़ूरी में उपलब्ध नहीं है।"));
      card.append(item);continue;
     }
     if(!t.document_id&&issuedDocumentKeys.has(key)){
      item.append(el("p","पहले जारी दस्तावेज़ नई सूची में नहीं मिला। नया दस्तावेज़ न माँगें। स्थिति फिर जाँचें।"));
     }else if(!t.document_id&&c.membershipReadOnly===true){item.append(el("p","नया दस्तावेज़ जारी करना अभी उपलब्ध नहीं है।"));}
     else if(!t.document_id){const f=el("form",null),check=el("input",null,{type:"checkbox",required:""}),lab=el("label","मैं यह निजी ग्रामसेतु दस्तावेज़ माँगता/माँगती हूँ।");lab.prepend(check);f.append(lab,el("button","दस्तावेज़ जारी करें",{type:"submit",class:"gs-action"}));item.append(f);
      f.addEventListener("submit",ev=>{ev.preventDefault();if(!check.checked||busy)return;void open(v,id,row,t,item,true);});
     }else item.append(btn("दस्तावेज़ खोलें",()=>{if(!busy)void open(v,id,row,t,item,false);}));
     card.append(item);
    }
    if(!row.templates.length)card.append(el("p","मंज़ूर दस्तावेज़ प्रारूप अभी नहीं है।"));
    body.append(card);
   }
   body.append(el("p","निजी पहचान या बैंक दस्तावेज़ यहाँ अपलोड न करें। अपने फ़ोन के कीबोर्ड से बोलकर लिख सकते हैं; ऐप कोई आवाज़ रिकॉर्ड नहीं करता। OCR या फोटो पढ़ने के लिए सिर्फ अलग स्वीकृत सुरक्षित स्थानीय प्रक्रिया का उपयोग करें; बाहरी AI को निजी दस्तावेज़ न दें।"));
   notice("अपने खाते की स्थिति सर्वर से जाँची गई।");
  }catch{if(live(v)){body.replaceChildren();notice("अनुमोदित दस्तावेज़ अभी उपलब्ध नहीं हैं।");}}
  finally{
   if(live(v)){
    refreshing=false;reload.removeAttribute("aria-disabled");reload.removeAttribute("aria-busy");
   }
  }
 }
 async function open(v,id,row,t,item,issue){
  if(busy||!live(v)||issue&&c.membershipReadOnly===true)return;busy=true;
  try{
   if(typeof c.loadApprovedDocumentTemplate!=="function")throw Error("TEMPLATE_UNAVAILABLE");
   const template=await exactText(await c.loadApprovedDocumentTemplate({documentPolicyId:t.document_policy_id,templateVersion:t.template_version,sha256:t.template_sha256}),t.template_sha256);
   let terms=null;
   if(t.kind==="AGREEMENT_RECEIPT"){
    if(typeof c.loadApprovedAgreementTerms!=="function")throw Error("TERMS_UNAVAILABLE");
    terms=await exactText(await c.loadApprovedAgreementTerms({policyId:row.policy_id,termsVersion:row.terms_version,sha256:row.terms_sha256}),row.terms_sha256);
   }
   if(!await same(v,id))return;
   const key=issueKey(id,row,t);
   let docId=t.document_id;
   if(issue){
    if(issuedDocumentKeys.has(key)){notice("पहले जारी दस्तावेज़ के लिए स्थिति फिर जाँचें।");return;}
    if(pending&&pending.key!==key){notice("पिछला अनुरोध पहले स्थिति जाँचकर पूरा करें।");return;}
    pending??={key,request:crypto.randomUUID()};
    docId=await rpc("issue_my_city_commercial_membership_document",{p_enrollment_id:row.enrollment_id,p_document_policy_id:t.document_policy_id,p_request_id:pending.request,p_confirmed:true});
    if(!ID.test(docId||""))throw Error("ISSUE_UNKNOWN");
   }
   if(!await same(v,id))return;
   if(issue)issuedDocumentKeys.add(key);
   const m=await rpc("read_my_city_commercial_membership_document",{p_document_id:docId});
   if(!await same(v,id)||!validRecord(m,docId,t,row))throw Error("DOCUMENT_SCOPE_INVALID");
   if(pending?.key===key)pending=null;
   if(m.status==="INACTIVE"||(m.kind==="AGREEMENT_RECEIPT"?m.status!=="ACCEPTANCE_RECEIPT":m.status!=="CURRENT_GRAMSETU_ROLE")){notice("दस्तावेज़ वर्तमान मंज़ूरी में नहीं है। डाउनलोड बंद है।");return;}
   // Recheck dynamic status immediately before generating a file on explicit
   // download. No object URL created until the current read succeeds.
   const moveFocus=item.contains(document.activeElement);
   const heading=el("h4",kinds[m.kind],{tabindex:"-1"});
   item.replaceChildren(heading,el("p","दस्तावेज़ "+m.document_id+" · "+stamp(m.issued_at)),el("p","यह सरकारी प्रमाणपत्र या डिजिटल हस्ताक्षर नहीं।"),el("pre",template,{style:"white-space:pre-wrap;overflow-wrap:anywhere"}));
   if(terms!==null)item.append(el("h5","स्वीकृत शर्तें"),el("pre",terms,{style:"white-space:pre-wrap;overflow-wrap:anywhere"}));
   const download=btn("प्रिंट योग्य HTML डाउनलोड करें",async()=>{
    if(busy||!live(v))return;
    busy=true;
    download.setAttribute("aria-disabled","true");
    try{
     if(!await same(v,id))return;
     const fresh=await rpc("read_my_city_commercial_membership_document",{p_document_id:docId});
     if(!await same(v,id)||!validRecord(fresh,docId,t,row)||fresh.status!==m.status||fresh.status==="INACTIVE")throw Error("DOCUMENT_NO_LONGER_CURRENT");
     const url=URL.createObjectURL(new Blob([downloadable(fresh,template,terms)],{type:"text/html;charset=utf-8"}));urls.add(url);
     const link=el("a",null,{href:url,download:"gramsetu-"+fresh.kind.toLowerCase()+"-"+fresh.document_id+".html"});
     item.append(link);link.click();link.remove();notice("प्रिंट योग्य निजी दस्तावेज़ डाउनलोड हुआ। ब्राउज़र Print → PDF चुन सकते हैं।");
    }catch{if(live(v))notice("दस्तावेज़ की वर्तमान मंज़ूरी नहीं मिली। डाउनलोड नहीं हुआ।");}
    finally{busy=false;download.removeAttribute("aria-disabled");}
   });
   item.append(download);
   if(moveFocus)heading.focus();
   notice("मंज़ूर सामग्री और सर्वर दस्तावेज़ की जाँच हुई।");
  }catch{if(live(v)){notice("स्वीकृत सामग्री या दस्तावेज़ का परिणाम सत्यापित नहीं हुआ। पहले स्थिति फिर जाँचें।");}}
  finally{busy=false;}
 }
 const changed=()=>{pending=null;user=null;epoch++;clearUrls();body.replaceChildren();void refresh();};
 window.addEventListener("gramsetu:staging-session-changed",changed);void refresh();
 return{dispose(){disposed=true;epoch++;pending=null;clearUrls();window.removeEventListener("gramsetu:staging-session-changed",changed);section.remove();}};
}
