const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i,hash=/^[0-9a-f]{64}$/;
const routes=new Set(["/workspace/seller/catalogue","/workspace/producer/catalogue","/workspace/operations/catalogue","/workspace/verifier/catalogue","/catalogue/commercial"]);
const allowed=new Set(["read_my_city_commercial_actor_activations","read_my_city_commercial_catalogue_context","list_my_city_commercial_catalogue_work","read_my_city_commercial_catalogue_permissions","read_city_commercial_catalogue_review_evidence","submit_city_commercial_catalogue_draft","confirm_city_commercial_catalogue_producer","review_city_commercial_catalogue","publish_city_commercial_catalogue"]);
const panels=new WeakMap();
const cataloguePublished=row=>row.producer_confirmed===true&&row.reviewed===true&&
 uuid.test(row.sku_id||"")&&uuid.test(row.listing_id||"");
// Current controlled seller authoring only. A same-document fence is scoped
// to the authenticated actor and one exact draft ID. Store no form text or
// local/session-storage records; a hard reload is NOT durable recovery.
const sellerDraftUnresolved=new Map(),sellerDraftFenceLimit=32;
const catalogueWorkLimit=30;
const catalogueFamilyLimit=30;
const pgSpaceTrim=v=>typeof v==='string'?v.replace(/^ +| +$/g,''):null;
const sellerDraftTuple=p=>JSON.stringify([p.p_policy,pgSpaceTrim(p.p_name),pgSpaceTrim(p.p_variant),p.p_quantity,p.p_unit,p.p_price_minor,p.p_activity,pgSpaceTrim(p.p_materials)]);
const ownDraftTuple=(row,permission)=>JSON.stringify([row.policy_id,row.product_name,row.variant_name,row.pack_quantity,row.pack_unit,row.price_minor,row.activity_claim,permission.materials]);
const unknownDraftMessage="पिछले प्रारूप की वर्तमान पुष्टि नहीं मिली। पहले अपने सर्वर रिकॉर्ड जाँचें; दूसरी कार्रवाई बंद है।";
let adapter;
export function configureCityCommercialCatalogue({enabled=false,getSession,callRpc,loadApprovedSupplyTerms,loadReviewedEvidence,ops0212=false,allowedActions=[],sellerDraft=false,roleProjection=null,actionDraft=null,sellerNextWork}={}){
 adapter=enabled===true&&typeof getSession==="function"&&typeof callRpc==="function"?{getSession,callRpc,loadApprovedSupplyTerms,loadReviewedEvidence,ops0212,sellerDraft,roleProjection,actionDraft,sellerNextWork,allowedActions:new Set(allowedActions)}:undefined;
}
export function cityCommercialCatalogueEnabled(path){return Boolean(adapter)&&routes.has(path);}
async function digest(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");}
async function exactText(text,expected){
 if(typeof text!=="string"||!text.trim()||text.length>256000||!hash.test(expected)||await digest(new TextEncoder().encode(text))!==expected)throw Error("ARTIFACT_MISMATCH");
 return text;
}
function node(tag,content){const el=document.createElement(tag);el.textContent=String(content??"");return el;}
function exactId(v){if(!uuid.test(v||""))throw Error("CATALOGUE_SCOPE_INVALID");return v;}
function selectOptions(select,entries,id,label){select.replaceChildren(new Option("चुनें",""));for(const entry of entries)select.append(new Option(label(entry),exactId(entry[id])));}
function reviewedFamilies(entries){
 if(!Array.isArray(entries)||entries.length>catalogueFamilyLimit)throw Error("CATALOGUE_FAMILY_SCOPE_INVALID");
 const ids=new Set();
 for(const family of entries){
  const id=exactId(family?.family_id).toLowerCase();
  if(ids.has(id)||typeof family.family_name!=="string"||!family.family_name.trim())throw Error("CATALOGUE_FAMILY_SCOPE_INVALID");
  ids.add(id);
 }
 return entries;
}
async function renderedEvidence(meta,loader){
 if(!meta||typeof loader!=="function"||!uuid.test(meta.draft_id)||!uuid.test(meta.manifest_id)||!meta.compliance_sha256||typeof meta.compliance_sha256!=="object")throw Error("EVIDENCE_UNAVAILABLE");
 const e=await loader({draftId:meta.draft_id,manifestId:meta.manifest_id,manifestSha256:meta.manifest_sha256});
 const doc=document.createElement("div");
 function add(title,text){doc.append(node("h4",title));const p=node("pre",text);p.style.whiteSpace="pre-wrap";p.style.overflowWrap="anywhere";doc.append(p);}
 add("जाँचा मैनिफेस्ट",await exactText(e?.manifestText,meta.manifest_sha256));
 add("उत्पत्ति का प्रमाण",await exactText(e?.originText,meta.origin_sha256));
 add("चित्र उपयोग का अधिकार",await exactText(e?.rightsText,meta.rights_sha256));
 if(!e?.complianceTexts||Object.keys(e.complianceTexts).sort().join("|")!==Object.keys(meta.compliance_sha256).sort().join("|"))throw Error("COMPLIANCE_MISMATCH");
 for(const k of Object.keys(meta.compliance_sha256))add(k,await exactText(e.complianceTexts[k],meta.compliance_sha256[k]));
 // Only verified actual image bytes; never remote image/HTML from evidence.
 const bytes=e?.mediaBytes instanceof Uint8Array?e.mediaBytes:null;
 if(!bytes||!bytes.byteLength||bytes.byteLength>8*1024*1024||!["image/png","image/jpeg","image/webp"].includes(e.mediaType)||!hash.test(meta.media_sha256)||await digest(bytes)!==meta.media_sha256)throw Error("MEDIA_MISMATCH");
 const blob=new Blob([bytes],{type:e.mediaType});
 // Decode before granting review authority; broken/unsupported content denies.
 const bitmap=await createImageBitmap(blob);bitmap.close();
 const fr=new FileReader();
 const data=await new Promise((ok,no)=>{fr.onload=()=>ok(fr.result);fr.onerror=no;fr.readAsDataURL(blob);});
 const img=document.createElement("img");img.src=data;img.alt="जाँचा वास्तविक उत्पाद चित्र";img.style.maxWidth="100%";doc.append(img);
 return doc;
}
export async function renderCityCommercialCatalogue(path,target=document.querySelector(".page-shell")){
 if(!cityCommercialCatalogueEnabled(path)||!target||target.querySelector("[data-city-commercial-catalogue]"))return;
 const a=adapter;if(a.roleProjection!==null&&(!["seller","producer"].includes(a.roleProjection)||path!=="/workspace/"+a.roleProjection+"/catalogue"||a.ops0212!==true))return;const section=document.createElement("section");section.dataset.cityCommercialCatalogue="true";section.className="gs-card";
 section.innerHTML='<h2>उत्पाद सूची की स्वतंत्र जाँच</h2><p role="status" aria-live="polite" tabindex="-1"></p><button class="gs-action" type="button" data-refresh>स्थिति फिर जाँचें</button><div data-author></div><div data-work></div>';
 target.append(section);
 if(a.roleProjection)section.append(node("p",a.roleProjection==="seller"?"इस अधिकृत पन्ने पर सिर्फ़ अपने बनाए उत्पाद प्रारूप। अन्य भूमिका के रिकॉर्ड यहाँ नहीं दिखेंगे।":"इस अधिकृत पन्ने पर सिर्फ़ अपने वर्तमान उत्पादक संबंध वाले आपूर्ति प्रारूप, पहले दी गई सहमति सहित। यह ग्राहक ऑर्डर की सूची नहीं।"));
 const status=section.querySelector("[role=status]"),author=section.querySelector("[data-author]"),work=section.querySelector("[data-work]");
 const refreshButton=section.querySelector("[data-refresh]");
 let epoch=0,user=null,busy=false,pending=null;
 const live=v=>section.isConnected&&v===epoch&&adapter===a;
 const session=async()=>{const id=(await a.getSession())?.user?.id;return uuid.test(id||"")?id:null;};
 const capability=name=>!a.ops0212||a.allowedActions.has(name);
 const authorRoleAllowed=a.roleProjection===null||a.roleProjection==="seller"&&a.sellerDraft===true;
 const rpc=(name,args={})=>{if(!allowed.has(name)||!capability(name)||!authorRoleAllowed&&["read_my_city_commercial_catalogue_context","submit_city_commercial_catalogue_draft"].includes(name))throw Error("RPC_DENIED");return a.callRpc(name,args);};
 async function currentSeller(){const rows=await rpc("read_my_city_commercial_actor_activations");return Array.isArray(rows)&&rows.some(r=>r?.role==="SELLER"&&r.capability_current===true&&uuid.test(r.activation_id||""));}
 async function mutate(version,key,payload,search=""){
  if(busy||!live(version)||!user)return;busy=true;refreshButton.disabled=true;
  try{
   if(await session()!==user||!live(version))return;
   if(a.sellerDraft&&key==="submit_city_commercial_catalogue_draft"){
    const actor=user;
    if(sellerDraftUnresolved.has(actor)){status.textContent=unknownDraftMessage;return;}
    if(!await currentSeller()||!live(version)||await session()!==actor||user!==actor||!live(version))throw Error("SELLER_SCOPE");
    const fresh=await rpc("read_my_city_commercial_catalogue_context",{p_category:"ART",p_search:search,p_limit:catalogueFamilyLimit});if(!live(version)||await session()!==actor||user!==actor||!live(version))return;
    if(fresh?.policy?.policy_id!==payload.p_policy||!Array.isArray(fresh.seller_sites)||!fresh.seller_sites.some(r=>r.location_id===payload.p_location)||!Array.isArray(fresh.sources)||!fresh.sources.some(r=>r.location_id===payload.p_location&&r.producer_site_id===payload.p_producer_site&&Array.isArray(r.activity_types)&&r.activity_types.includes(payload.p_activity)))throw Error("CATALOGUE_SCOPE_CHANGED");
    try{
     if(!reviewedFamilies(fresh.families).some(r=>r.family_id===payload.p_family))return "family-review-required";
    }catch{return "family-review-required";}
    const tupleSha=await digest(new TextEncoder().encode(sellerDraftTuple(payload)));
    if(!live(version)||await session()!==actor||user!==actor||!live(version))return;
    if(sellerDraftUnresolved.has(actor)||sellerDraftUnresolved.size>=sellerDraftFenceLimit){status.textContent=unknownDraftMessage;return;}
    const draftId=crypto.randomUUID();
    // Fence before dispatch: both successful acknowledgement and unknown outcome
    // require an independently correlated own read before another mutation.
    sellerDraftUnresolved.set(actor,Object.freeze({draftId,tupleSha}));
    const out=await rpc(key,{...payload,p_confirmed:true,p_draft:draftId});
    if(!live(version))return;
    if(out!==draftId)throw Error("DRAFT_RESPONSE_MISMATCH");
    await refresh();return;
   }
   const signature=JSON.stringify({key,payload});
   if(pending&&pending.signature!==signature){status.textContent="पिछले काम का परिणाम स्पष्ट नहीं। पहले स्थिति जाँचें और वही विवरण रखें।";return;}
   if(pending?.publication){status.textContent="सूची दर्ज होने की सर्वर पुष्टि मिली। ताज़ा सूची फिर जाँचें।";return;}
   if(!pending)pending={signature,request:crypto.randomUUID()};
   const args={...payload,p_confirmed:true};
   if(key==="submit_city_commercial_catalogue_draft")args.p_draft=pending.request;
   else args.p_request=pending.request;
   const out=await rpc(key,args);
   if(!live(version))return;
   if(a.sellerDraft&&key==="submit_city_commercial_catalogue_draft"&&out!==args.p_draft)throw Error("DRAFT_RESPONSE_MISMATCH");
   if(key==="publish_city_commercial_catalogue"){
    if(!out||!uuid.test(out.sku_id)||!uuid.test(out.listing_id)||out.sale_ready!==false)throw Error("UNVERIFIED_RESULT");
    pending.publication={sku:out.sku_id,listing:out.listing_id};
   }else{
    if(typeof out!=="string"||!uuid.test(out))throw Error("UNVERIFIED_RESULT");
    pending=null;
   }
   await refresh();
  }catch{if(live(version)){author.replaceChildren();work.replaceChildren();status.textContent="काम की पुष्टि नहीं मिली। पहले स्थिति फिर जाँचें; अपने आप दोबारा नहीं भेजा जाएगा।";}}
  finally{busy=false;if(section.isConnected)refreshButton.disabled=false;}
 }
 function confirmForm(label,button,fn,{followStatus=false}={}){
  const f=document.createElement("form"),l=node("label",label),c=document.createElement("input");c.type="checkbox";c.required=true;l.prepend(c);f.append(l);
  const b=node("button",button);b.type="submit";b.className="gs-action";f.append(b);
  f.addEventListener("submit",e=>{
   e.preventDefault();
   if(!c.checked||busy)return;
   if(followStatus){
    status.textContent="उत्पादक की पुष्टि जाँची जा रही है…";
    if(f.contains(document.activeElement))status.focus();
   }
   f.inert=true;
   void fn().finally(()=>{
    if(f.isConnected)f.inert=false;
    if(followStatus&&section.isConnected&&document.activeElement===status)refreshButton.focus();
   });
  });
  return f;
 }
 async function refresh(){
  const version=++epoch;refreshButton.setAttribute("aria-disabled","true");
  author.replaceChildren();work.replaceChildren();status.textContent="स्थिति जाँची जा रही है…";
  try{
   const uid=await session();if(!live(version))return;if(uid!==user){user=uid;pending=null;}
   if(!uid){status.textContent="अपना अधिकृत खाता खोलें।";return;}
   if(a.sellerDraft&&(!await currentSeller()||!live(version)||await session()!==user||!live(version)))throw Error("SELLER_SCOPE");
   const context=authorRoleAllowed&&capability("submit_city_commercial_catalogue_draft")?await rpc("read_my_city_commercial_catalogue_context",{p_category:"ART",p_search:"",p_limit:catalogueFamilyLimit}):{policy:null,seller_sites:[],sources:[],families:[]};
   const rows=await rpc("list_my_city_commercial_catalogue_work",{p_limit:catalogueWorkLimit});
   if(!live(version)||await session()!==user||!live(version))return;
   if(!context||!Array.isArray(context.seller_sites)||!Array.isArray(context.sources)||!Array.isArray(context.families)||!Array.isArray(rows))throw Error("SCOPED_READ_INVALID");
   if(rows.length>catalogueWorkLimit)throw Error("CATALOGUE_WORK_LIMIT");
   const draftIds=new Set(rows.map(row=>exactId(row?.draft_id).toLowerCase()));
   if(draftIds.size!==rows.length)throw Error("CATALOGUE_WORK_DUPLICATE");
   // Resolve unknown writes only through actual own queue after explicit read.
   if(pending&&!a.roleProjection){
    const old=JSON.parse(pending.signature);
    const matches=rows.filter(row=>row?.draft_id===(old.payload.p_draft||pending.request));
    const matching=matches.length===1?matches[0]:null;
    if(matching&&(old.key==="submit_city_commercial_catalogue_draft"||
       old.key==="confirm_city_commercial_catalogue_producer"&&matching.producer_confirmed===true||
       old.key==="review_city_commercial_catalogue"&&matching.reviewed===true))pending=null;
   }
   // A bounded current queue may omit a committed record. Absence or a
   // full/ambiguous queue is not proof of non-commit and never releases a fence.
   if(a.sellerDraft&&sellerDraftUnresolved.has(uid)){
    const fence=sellerDraftUnresolved.get(uid),matching=rows.filter(r=>r?.draft_id===fence.draftId);
    if(rows.length<catalogueWorkLimit&&matching.length===1){
     const row=matching[0],permit=await rpc("read_my_city_commercial_catalogue_permissions",{p_draft:fence.draftId});
     if(!live(version)||await session()!==uid||user!==uid||!live(version))return;
     if(permit?.draft_id===fence.draftId&&permit.is_author===true&&
       await digest(new TextEncoder().encode(ownDraftTuple(row,permit)))===fence.tupleSha&&
       await currentSeller()&&live(version)&&await session()===uid&&user===uid&&live(version)&&sellerDraftUnresolved.get(uid)===fence)sellerDraftUnresolved.delete(uid);
    }
   }
   if(authorRoleAllowed&&(!a.sellerDraft||!sellerDraftUnresolved.has(uid))&&context.policy&&context.seller_sites.length&&context.sources.length){
    const form=document.createElement("form");
    form.innerHTML='<h3>नया कला / गैर-खाद्य उत्पाद</h3><label>आपका अधिकृत स्थान<select name="site" required></select></label><label>अधिकृत उत्पादक<select name="source" required></select></label><label>उत्पाद परिवार खोजें<input name="family_search" maxlength="100"></label><button type="button" data-family-search>परिवार खोजें</button><p role="status" data-family-search-status></p><label>उत्पाद परिवार<select name="family" required></select></label><label>नाम<input name="name" required maxlength="160"></label><label>प्रकार / रंग<input name="variant" required maxlength="80"></label><label>सामग्री<textarea name="materials" required maxlength="500"></textarea></label><label>पैक मात्रा<input name="quantity" type="number" min="1" max="1000" step="1" required></label><label>इकाई<select name="unit"><option value="piece">नग</option><option value="set">सेट</option></select></label><label>उत्पत्ति का काम<select name="activity" required></select></label><label>पैक का दाम ₹<input name="price" inputmode="decimal" required pattern="[0-9]+([.][0-9]{1,2})?"></label><p>स्रोत/निजी दस्तावेज़ केवल अलग अधिकृत सेवा में। यहाँ खरीद या बिक्री शुरू नहीं होगी।</p><label><input name="confirm" type="checkbox" required>सही विवरण की पुष्टि करता/करती हूँ।</label><button class="gs-action" type="submit">उत्पाद प्रारूप भेजें</button>';
    const site=form.elements.site,source=form.elements.source,activity=form.elements.activity,family=form.elements.family;
    const queryInput=form.elements.family_search;
    const searchButton=form.querySelector("[data-family-search]");
    const searchStatus=form.querySelector("[data-family-search-status]");
    let visibleFamilies=context.families,familyQuery="",searchVersion=0,searchPending=false;
    function renderFamilies(entries){
     visibleFamilies=reviewedFamilies(entries);
     selectOptions(family,visibleFamilies,"family_id",x=>x.family_name);
    }
    selectOptions(site,context.seller_sites,"location_id",x=>x.location_name);
    renderFamilies(visibleFamilies);
    queryInput.addEventListener("input",()=>{
     searchVersion++;
     renderFamilies([]);
     searchStatus.textContent="नई खोज के लिए परिवार खोजें दबाएँ।";
    });
    queryInput.addEventListener("keydown",event=>{
     if(event.key!=="Enter"||event.isComposing||event.keyCode===229)return;
     event.preventDefault();
     searchButton.click();
    });
    searchButton.addEventListener("click",async()=>{
     if(searchPending||busy)return;
     const query=queryInput.value.trim(),search=++searchVersion;
     const current=()=>form.isConnected&&live(version)&&user===uid&&search===searchVersion&&queryInput.value.trim()===query;
     searchPending=true;
     searchButton.setAttribute("aria-disabled","true");
     renderFamilies([]);
     searchStatus.textContent="अधिकृत उत्पाद परिवार खोज रहे हैं…";
     try{
      const found=await rpc("read_my_city_commercial_catalogue_context",{p_category:"ART",p_search:query,p_limit:catalogueFamilyLimit});
      if(!current()||await session()!==uid||!current())return;
      if(found?.policy?.policy_id!==context.policy.policy_id||!Array.isArray(found.families))throw Error("POLICY_CHANGED");
      renderFamilies(found.families);
      familyQuery=query;
      searchStatus.textContent=visibleFamilies.length?"मिले परिवारों में से एक चुनें।":"इस खोज में कोई अधिकृत परिवार नहीं मिला।";
     }catch{
      if(current()){
       renderFamilies([]);
       searchStatus.textContent="अभी अधिकृत परिवारों की खोज पूरी नहीं हो सकी। फिर खोजें।";
      }
     }finally{
      searchPending=false;
      searchButton.removeAttribute("aria-disabled");
     }
    });
    function sourceOptions(){selectOptions(source,context.sources.filter(x=>x.location_id===site.value),"producer_site_id",x=>x.public_name+" · "+x.site_name+" · "+x.district);activityOptions();}
    function activityOptions(){activity.replaceChildren(new Option("चुनें",""));const src=context.sources.find(x=>x.location_id===site.value&&x.producer_site_id===source.value);for(const k of src?.activity_types||[])if(["MADE","PROCESSED","PACKED","ASSEMBLED"].includes(k))activity.append(new Option({MADE:"बनाया",PROCESSED:"प्रसंस्करण",PACKED:"पैक किया",ASSEMBLED:"जोड़ा"}[k],k));}
    site.addEventListener("change",sourceOptions);source.addEventListener("change",activityOptions);sourceOptions();
    form.addEventListener("submit",async e=>{e.preventDefault();if(!form.checkValidity()||busy)return;
     const src=context.sources.find(x=>x.location_id===site.value&&x.producer_site_id===source.value);
     const [whole,fraction=""]=form.elements.price.value.split(".");const price=Number(whole)*100+Number(fraction.padEnd(2,"0"));
     if(!src||queryInput.value.trim()!==familyQuery||!context.seller_sites.some(x=>x.location_id===site.value)||!visibleFamilies.some(x=>x.family_id===family.value)||!src.activity_types.includes(activity.value)||!Number.isSafeInteger(price)||price<100||price>999999999){status.textContent="सही अधिकृत स्रोत, परिवार और दाम चुनें।";return;}
     form.inert=true;
     let result;
     try{
      result=await mutate(version,"submit_city_commercial_catalogue_draft",{p_policy:exactId(context.policy.policy_id),p_location:site.value,p_family:family.value,p_producer_site:source.value,p_name:form.elements.name.value,p_variant:form.elements.variant.value,p_quantity:Number(form.elements.quantity.value),p_unit:form.elements.unit.value,p_materials:form.elements.materials.value,p_activity:activity.value,p_price_minor:price},familyQuery);
     }finally{if(form.isConnected)form.inert=false;}
     if(result==="family-review-required"&&form.isConnected&&live(version)){
      renderFamilies([]);
      form.elements.confirm.checked=false;
      searchStatus.textContent="प्रारूप नहीं भेजा गया। अधिकृत परिवार फिर खोजें।";
      queryInput.focus();
     }
    });author.append(form);
   }else if(authorRoleAllowed)author.append(node("p",a.sellerDraft&&sellerDraftUnresolved.has(uid)?unknownDraftMessage:"नया उत्पाद जोड़ने के लिए चालू नीति, अपना सत्यापित स्थान और अधिकृत स्रोत आवश्यक हैं।"));
   let displayed=0,publishedDraft=null;
   for(const row of rows){
    const permissions=await rpc("read_my_city_commercial_catalogue_permissions",{p_draft:row.draft_id});
    if(!live(version)||await session()!==user||!live(version))return;
    if(!permissions||permissions.draft_id!==row.draft_id)continue;
    // Canonical 0212 permission booleans are per-draft; producer capability
    // reflects current independent association even after recorded consent.
    // Never infer role from labels or the actor's other approved rows.
    if(a.roleProjection==="seller"&&permissions.is_author!==true||a.roleProjection==="producer"&&permissions.can_producer_confirm!==true)continue;
    if(a.roleProjection==="seller"&&pending){const old=JSON.parse(pending.signature);if(old.key==="submit_city_commercial_catalogue_draft"&&row.draft_id===pending.request)pending=null;}
    displayed++;
    const waiting=pending&&!a.roleProjection?JSON.parse(pending.signature):null;
    const waitingForPublication=waiting?.key==="publish_city_commercial_catalogue"&&waiting.payload.p_draft===row.draft_id;
    const receipt=waitingForPublication?pending.publication:null;
    const validPublication=cataloguePublished(row)&&(!receipt||receipt.listing===row.listing_id&&receipt.sku===row.sku_id);
    if(waitingForPublication&&validPublication&&rows.filter(candidate=>candidate?.draft_id===row.draft_id).length===1)pending=null;
    if(a.roleProjection==='seller'&&permissions.is_author===true&&validPublication)publishedDraft=row.draft_id;
    const card=document.createElement("article");card.className="gs-card";card.append(node("h3",row.product_name+" · "+row.variant_name),node("p",row.producer_name+" → "+row.seller_name),node("p","पैक: "+row.pack_quantity+" "+row.pack_unit+" · ₹"+Number(row.price_minor)/100));
    if(typeof permissions.materials==="string")card.append(node("p","सामग्री: "+permissions.materials),node("p","उत्पत्ति: "+permissions.producer_site_name+" · "+permissions.activity_claim));
    card.append(node("p",(row.listing_id||row.sku_id)&&!validPublication?"सूची की पूर्ण पुष्टि नहीं मिली। स्टॉक या बिक्री की मंज़ूरी नहीं।":validPublication?"सूची तैयार है। स्टॉक, मार्ग, ऑफ़र और बिक्री की अलग मंज़ूरी बाकी।":row.reviewed?"स्वतंत्र जाँच पूरी। अलग संचालन मंज़ूरी बाकी।":row.producer_confirmed?"उत्पादक की पुष्टि दर्ज। प्रमाण की स्वतंत्र जाँच बाकी।":"उत्पादक की पुष्टि बाकी।"));
    work.append(card);
    if((a.actionDraft===null||a.actionDraft===row.draft_id)&&capability("confirm_city_commercial_catalogue_producer")&&permissions.can_producer_confirm===true&&!row.producer_confirmed){
     const show=node("button","स्वीकृत आपूर्ति शर्तें पढ़ें"),termsStatus=node("p","");
     show.type="button";
     termsStatus.setAttribute("role","status");
     card.append(show,termsStatus);
     show.addEventListener("click",async()=>{
      if(!live(version)||show.hasAttribute("aria-disabled"))return;
      show.setAttribute("aria-disabled","true");
      termsStatus.textContent="आपूर्ति शर्तें खोली जा रही हैं…";
      try{
       if(typeof a.loadApprovedSupplyTerms!=="function")throw Error("TERMS_UNAVAILABLE");
       const text=await exactText(await a.loadApprovedSupplyTerms({policyId:exactId(row.policy_id),termsSha256:row.supply_terms_sha256}),row.supply_terms_sha256);
       if(!live(version)||await session()!==user||!live(version))return;
       const pre=node("pre",text);
       pre.style.whiteSpace="pre-wrap";
       card.append(pre,confirmForm("मैं ये जाँची हुई आपूर्ति शर्तें स्वीकार करता/करती हूँ।","उत्पादक पुष्टि दर्ज करें",()=>mutate(version,"confirm_city_commercial_catalogue_producer",{p_draft:row.draft_id,...(a.ops0212?{}:{p_terms_sha256:row.supply_terms_sha256})}),{followStatus:true}));
       termsStatus.textContent="स्वीकृत आपूर्ति शर्तें खुल गईं।";
      }catch{
       if(live(version)){
        termsStatus.textContent="स्वीकृत शर्तें नहीं मिलीं। पुष्टि बंद है।";
        show.removeAttribute("aria-disabled");
       }
      }
     });
    }
    if((a.actionDraft===null||a.actionDraft===row.draft_id)&&capability("review_city_commercial_catalogue")&&permissions.can_review===true&&row.producer_confirmed&&!row.reviewed&&uuid.test(row.manifest_id||"")){
     const show=node("button","वास्तविक प्रमाण खोलें");show.type="button";card.append(show);
     show.addEventListener("click",async()=>{show.disabled=true;try{
      const meta=await rpc("read_city_commercial_catalogue_review_evidence",{p_draft:row.draft_id,p_manifest:row.manifest_id});
      if(meta?.draft_id!==row.draft_id||meta?.manifest_id!==row.manifest_id)throw Error("WRONG_EVIDENCE");
      const rendered=await renderedEvidence(meta,a.loadReviewedEvidence);
      if(!live(version)||await session()!==user||!live(version))return;
      card.append(rendered,confirmForm("उत्पत्ति, वास्तविक चित्र, अधिकार और श्रेणी की जाँच कर ली है।","स्वतंत्र समीक्षा दर्ज करें",()=>mutate(version,"review_city_commercial_catalogue",{p_draft:row.draft_id,p_manifest:row.manifest_id})));
     }catch{if(live(version)){card.append(node("p","वास्तविक प्रमाण सत्यापित नहीं हुए। समीक्षा बंद है।"));show.disabled=false;}}});
    }
    if((a.actionDraft===null||a.actionDraft===row.draft_id)&&capability("publish_city_commercial_catalogue")&&permissions.can_publish===true&&row.reviewed===true&&!row.listing_id&&!row.sku_id)card.append(confirmForm("स्वतंत्र समीक्षा के आधार पर सूची तैयार करें; बिक्री स्वतः चालू नहीं होगी।","संचालन सूची मंज़ूर करें",()=>mutate(version,"publish_city_commercial_catalogue",{p_draft:row.draft_id})));
   }
   // These are independent work queues, not a claim of stock or an allocation for this listing.
   if(publishedDraft&&typeof a.sellerNextWork==='function'){
    const latest=await rpc('read_my_city_commercial_catalogue_permissions',{p_draft:publishedDraft});
    if(!live(version)||await session()!==user||!live(version))return;
    if(latest?.draft_id===publishedDraft&&latest.is_author===true){const nav=a.sellerNextWork();if(nav)work.append(nav);}
   }
   if(a.roleProjection&&!displayed)work.append(node("p","प्राप्त सीमित सर्वर सूची में इस भूमिका से जुड़ा कोई जाँचा उत्पाद प्रारूप नहीं मिला।"));
   status.textContent=a.sellerDraft&&sellerDraftUnresolved.has(uid)?unknownDraftMessage:"अपने खाते की स्थिति सर्वर से जाँची गई।";
  }catch{if(live(version)){author.replaceChildren();work.replaceChildren();status.textContent="अधिकृत सूची उपलब्ध नहीं। कोई काम नहीं भेजा गया।";}}
  finally{if(live(version))refreshButton.removeAttribute("aria-disabled");}
 }
 panels.set(section,refresh);refreshButton.addEventListener("click",()=>{
  if(!busy&&refreshButton.getAttribute("aria-disabled")!=="true")void refresh();
 });await refresh();
}
if(typeof window!=="undefined")window.addEventListener("gramsetu:staging-session-changed",()=>{for(const panel of document.querySelectorAll("[data-city-commercial-catalogue]"))void panels.get(panel)?.();});
