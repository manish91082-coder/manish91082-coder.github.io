// Protected, default-off commercial enrollment; no synthetic success or client policy grants.
const routes = Object.freeze({
  "/apply/buyer":"BUYER", "/apply/producer":"PRODUCER", "/apply/seller":"SELLER",
  "/apply/franchise":"FRANCHISE", "/apply/distributor":"DISTRIBUTOR", "/apply/delivery":"DELIVERY",
  "/workspace/customer":"BUYER", "/workspace/customer/overview":"BUYER",
  "/workspace/seller/orders":"SELLER", "/workspace/franchise/operations":"FRANCHISE",
  "/workspace/distributor/overview":"DISTRIBUTOR", "/workspace/producer/overview":"PRODUCER", "/workspace/delivery/overview":"DELIVERY"
});
const titles={BUYER:"खरीदार",PRODUCER:"उत्पादक",SELLER:"विक्रेता",FRANCHISE:"शहर फ़्रेंचाइज़",DISTRIBUTOR:"वितरक",DELIVERY:"डिलीवरी पार्टनर"};
const intakeLabels={
  SUBMITTED:"आवेदन दर्ज। स्वतंत्र समीक्षा और अधिकृत संचालन पुष्टि बाकी।",
  UNDER_REVIEW:"आवेदन की समीक्षा चल रही है।",
  NEEDS_INFORMATION:"समीक्षा के लिए और जानकारी माँगी गई है।",
  APPROVED_IN_PRINCIPLE:"आवेदन को प्रारंभिक मंज़ूरी मिली है।",
  REJECTED:"आवेदन अस्वीकृत हुआ।",
  WITHDRAWN:"आवेदन वापस लिया गया।"
};
const ids=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const hashes=/^[0-9a-f]{64}$/;
// Same Hindi keyboard convenience as guest/checkout, without changing the exact PIN.
// Do not remove spaces, letters, punctuation or a leading zero.
const canonicalHindiPin=value=>value.replace(/[०-९]/g,d=>String(d.charCodeAt(0)-0x0966));
const verbs={
  read_city_commercial_enrollment_policy:1,read_my_city_commercial_enrollments:1,
  read_my_city_commercial_actor_activations:1,submit_city_commercial_enrollment:1,
  activate_my_city_commercial_buyer:1,submit_city_commercial_delivery_enrollment:1,read_my_city_commercial_delivery_status:1
};
const panels=new WeakMap();
// An absent activation read cannot disprove a dispatch. Keep this document's
// actor/enrollment boundary across remounts, without persisting identity data.
const buyerDispatches=new Set();
let transport;
export function configureCityCommercialEnrollment({enabled=false,mode="live",getSession,callRpc,loadApprovedArtifacts,deliveryDedicated=false,verifiedEnrollmentPolicies=new Set()}={}){
  // This configuration is only for the trusted compiled deployment adapter.
  // No URL option, storage switch, fixture flag, or runtime self-enable.
  transport=enabled===true&&typeof getSession==="function"&&typeof callRpc==="function"
    ?{mode,getSession,callRpc,loadApprovedArtifacts,deliveryDedicated,verifiedEnrollmentPolicies}:undefined;
}
export function cityCommercialEnrollmentEnabled(path){return Boolean(transport)&&Object.hasOwn(routes,path);}
export async function verifiedCommercialArtifacts(policy,load){
  if(!policy||typeof load!=="function"||!ids.test(policy.policy_id)||!hashes.test(policy.terms_sha256)||!hashes.test(policy.privacy_sha256)
     ||typeof policy.terms_version!=="string"||!policy.terms_version||typeof policy.privacy_version!=="string"||!policy.privacy_version)
    throw Error("COMMERCIAL_POLICY_UNAVAILABLE");
  const actual=await load({role:policy.role,policyId:policy.policy_id,termsVersion:policy.terms_version,privacyVersion:policy.privacy_version});
  async function hash(text){
    if(typeof text!=="string"||!text.trim()||text.length>256000)throw Error("COMMERCIAL_ARTIFACT_INVALID");
    return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,"0")).join("");
  }
  if(!actual||await hash(actual.termsText)!==policy.terms_sha256||await hash(actual.privacyText)!==policy.privacy_sha256)
    throw Error("COMMERCIAL_ARTIFACT_MISMATCH");
  return {termsText:actual.termsText,privacyText:actual.privacyText};
}
function field(label,name,max=160,attrs=""){
  return '<label>'+label+'<input required type="text" name="'+name+'" maxlength="'+max+'" '+attrs+'></label>';
}
function businessForm(role){
  const kind=role==="PRODUCER"?'<label>उत्पादक प्रकार<select name="kind" required><option value="">चुनें</option><option value="FARMER">किसान</option><option value="SHG">स्वयं सहायता समूह</option><option value="FPO">कृषक उत्पादक संस्था</option><option value="ARTISAN">कारीगर</option><option value="WEAVER">बुनकर</option><option value="FOOD_MAKER">खाद्य निर्माता</option><option value="VILLAGE_MANUFACTURER">गाँव का निर्माता</option><option value="HOME_ENTERPRISE">घरेलू उद्यम</option><option value="OTHER">अन्य उत्पादक</option></select></label><fieldset><legend>काम का प्रकार</legend><label><input name="activities" value="GROWN" type="checkbox">उगाया</label><label><input name="activities" value="HARVESTED" type="checkbox">फसल काटी</label><label><input name="activities" value="MADE" type="checkbox">बनाया</label><label><input name="activities" value="PACKED" type="checkbox">पैक किया</label><label><input name="activities" value="PROCESSED" type="checkbox">प्रसंस्करण</label><label><input name="activities" value="ASSEMBLED" type="checkbox">जोड़ा / तैयार किया</label></fieldset>'
    :role==="SELLER"?'<label>संस्था का प्रकार<select name="kind" required><option value="">चुनें</option><option value="SELLER">विक्रेता</option><option value="MANUFACTURER">निर्माता</option><option value="FPO">कृषक उत्पादक संस्था</option><option value="SHG">स्वयं सहायता समूह</option></select></label>':"";
  return kind+field("संस्था का सार्वजनिक नाम","public_name")+field("अधिकृत प्रतिनिधि का नाम","representative_name")+field("काम की जगह का नाम","site_name")+field("गाँव / शहर","village")+field("मध्य प्रदेश का जिला","district")+field("पिन कोड","pincode",6,'inputmode="numeric" pattern="[1-9][0-9]{5}"')+
    '<p>निजी पहचान दस्तावेज़, बैंक विवरण या प्रमाण यहाँ न दें। केवल अलग अधिकृत सुरक्षित प्रक्रिया से जाँच होगी। प्रचार या सार्वजनिक प्रोफ़ाइल की सहमति यहाँ नहीं ली जाती।</p>';
}
function buildPayload(role,form,privacyVersion){
  const data=new FormData(form),s=k=>String(data.get(k)||"").trim();
  const producerKind=s("kind");
  const kind=role==="FRANCHISE"?"FRANCHISE_OPERATOR":["DISTRIBUTOR","DELIVERY"].includes(role)?"LOCAL_PARTNER":role==="PRODUCER"?({SHG:"SHG",FPO:"FPO",VILLAGE_MANUFACTURER:"MANUFACTURER"}[producerKind]||"PRODUCER"):s("kind");
  const activities=data.getAll("activities").map(String);
  const profile=role==="PRODUCER"?{producer_type:producerKind,activity_types:activities}:["DISTRIBUTOR","DELIVERY"].includes(role)?{partner_type:role}:{};
  if(!kind||s("public_name").length<2||!s("representative_name")||!s("site_name")||!s("village")||!s("district")||
     !/^[1-9][0-9]{5}$/.test(s("pincode"))||(role==="PRODUCER"&&(!producerKind||!activities.length)))throw Error("APPLICATION_INCOMPLETE");
  return {application_type:role==="DISTRIBUTOR"?"PARTNER":role,schema_version:"gramsetu-registration/1.2",client_state:"SUBMITTED",
    organisation:{organisation_type:kind,public_name:s("public_name")},applicant:{representative_name:s("representative_name")},
    operating_site:{site_name:s("site_name"),village:s("village"),state:"Madhya Pradesh",district:s("district"),pincode:s("pincode")},
    profile,evidence:{upload_status:"NOT_ENABLED_PRIVATE_EVIDENCE_REQUIRED"},
    consent:{notice_version:privacyVersion,application_processing:true,accuracy_declaration:true,approval_boundary_acknowledged:true}};
}
function ownRows(rows,role){
  if(!Array.isArray(rows)||rows.some(r=>!r||!ids.test(r.enrollment_id)||!Object.hasOwn(titles,r.role)))throw Error("COMMERCIAL_READ_INVALID");
  return rows.filter(r=>r.role===role);
}
export async function renderCityCommercialEnrollment(path,target=document.querySelector(".page-shell")){
  if(!cityCommercialEnrollmentEnabled(path)||!target)return;
  const adapter=transport,role=routes[path];
  if(target.querySelector("[data-city-commercial-enrollment]"))return;
  const section=document.createElement("section");
  section.className="gs-card";
  section.dataset.cityCommercialEnrollment=role;
  section.innerHTML='<h2></h2><p role="status" aria-live="polite" tabindex="-1"></p><button type="button" class="gs-action" data-refresh>स्थिति फिर जाँचें</button><div data-records></div><div data-body></div>';
  section.querySelector("h2").textContent=titles[role]+(adapter.mode==="test"?" का नियंत्रित परीक्षण पंजीकरण":" का वास्तविक पंजीकरण");
  target.append(section);
  const status=section.querySelector("[role=status]"),records=section.querySelector("[data-records]"),body=section.querySelector("[data-body]");
  const refreshButton=section.querySelector("[data-refresh]");
  let epoch=0,user=null,busy=false,pending=null;
  const safe=version=>section.isConnected&&version===epoch&&adapter===transport;
  const rpc=(name,args={})=>{if(!Object.hasOwn(verbs,name))throw Error("COMMERCIAL_RPC_NOT_ALLOWED");return adapter.callRpc(name,args);};
  const currentUser=async()=>{const id=(await adapter.getSession())?.user?.id;return ids.test(id||"")?id:null;};
  const enrollmentKey=policyId=>[user.toLowerCase(),role,policyId.toLowerCase()].join(":");
  function showRow(e,a){
    const row=document.createElement("div");
    const addText=text=>{
      const line=document.createElement("p");
      line.textContent=text;
      row.append(line);
    };
    const reference=document.createElement("p"), identifier=document.createElement("bdi");
    identifier.dir="ltr";
    identifier.dataset.enrollmentReference="";
    identifier.textContent=e.enrollment_id;
    reference.append(role==="BUYER"?"खरीदार पंजीकरण संदर्भ: ":"आवेदन संदर्भ: ",identifier);
    row.append(reference);
    records.append(row);
    if(role!=="BUYER"){
      const known=Object.hasOwn(intakeLabels,e.intake_status);
      addText(known?intakeLabels[e.intake_status]:"आवेदन की स्थिति की पुष्टि नहीं मिली।");
      if(!known||e.intake_status==="REJECTED"||e.intake_status==="WITHDRAWN")return;
    }
    const active=Boolean(adapter.deliveryDedicated&&role==="DELIVERY"?a?.admission_current===true:a?.capability_current===true);
    if(active)addText("इस खाते की "+titles[role]+" क्षमता की वर्तमान जाँच पास। बिक्री/स्टॉक/मार्ग/भुगतान की अलग स्वीकृति आवश्यक है।");
    else if(a&&(role!=="DELIVERY"||!adapter.deliveryDedicated||a.admission_id))addText("पहले की क्षमता अभी मान्य नहीं। दोबारा अधिकृत जाँच ज़रूरी।");
    else if(e.policy_current!==true)addText("स्वीकृत शर्तों का संस्करण अब चालू नहीं। नई जाँच आवश्यक।");
    else if(role==="BUYER")addText("शर्तें दर्ज हैं। सुरक्षित पहचान की पुष्टि के बाद खरीदार प्रोफ़ाइल बनेगी।");
    else if(e.intake_status==="APPROVED_IN_PRINCIPLE")addText("पहचान, स्थल और स्वतंत्र संचालन पुष्टि बाकी।");
  }
  async function refresh(){
    const version=++epoch;
    refreshButton.setAttribute("aria-disabled","true");
    body.replaceChildren();records.replaceChildren();status.textContent="स्थिति जाँची जा रही है…";
    try{
      const next=await currentUser();if(!safe(version))return;
      if(next!==user){user=next;pending=null;}
      if(!user){status.textContent="अपना अधिकृत खाता खोलें। निजी रिकॉर्ड साइन-इन के बाद ही दिखेंगे।";return;}
      const [policy,rawE,rawA]=await Promise.all([rpc("read_city_commercial_enrollment_policy",{p_role:role}),rpc("read_my_city_commercial_enrollments"),rpc(adapter.deliveryDedicated&&role==="DELIVERY"?"read_my_city_commercial_delivery_status":"read_my_city_commercial_actor_activations")]);
      if(!safe(version)||await currentUser()!==user||!safe(version))return;
      const enrolled=ownRows(rawE,role);
      const enrollmentIds=new Set(enrolled.map(row=>row.enrollment_id.toLowerCase()));
      if(enrollmentIds.size!==enrolled.length)throw Error("COMMERCIAL_ENROLLMENT_DUPLICATE");
      const dedicated=adapter.deliveryDedicated&&role==="DELIVERY",active=dedicated?rawA:ownRows(rawA,role);
      if(!Array.isArray(active)||active.some(a=>!a||!enrolled.some(e=>e.enrollment_id===a.enrollment_id)||(dedicated?typeof a.admission_current!=="boolean"||a.home_delivery_active!==false||(a.admission_id!==null&&!ids.test(a.admission_id))||(a.admission_current&&!ids.test(a.admission_id)):!ids.test(a.activation_id)||typeof a.capability_current!=="boolean")))throw Error("COMMERCIAL_ACTIVATION_INVALID");
      if(role==="BUYER"){
        for(const a of active){
          buyerDispatches.add(user.toLowerCase()+":"+a.enrollment_id.toLowerCase());
          const row=enrolled.find(e=>e.enrollment_id===a.enrollment_id);
          if(typeof row.policy_id==="string")buyerDispatches.add(enrollmentKey(row.policy_id));
        }
      }
      for(const e of enrolled){
        if(ids.test(e.policy_id||""))adapter.verifiedEnrollmentPolicies.add(enrollmentKey(e.policy_id));
        showRow(e,active.find(a=>a.enrollment_id===e.enrollment_id));
      }
      if(pending){
        const recorded=enrolled.some(e=>e.policy_id===pending.policyId&&
          (!pending.acknowledgedId||e.enrollment_id.toLowerCase()===pending.acknowledgedId));
        if(recorded)pending=null;
        else if(pending.acknowledgedId){
          status.textContent="सर्वर ने आवेदन स्वीकार किया। अपना रिकॉर्ड मिलना बाकी है। स्थिति फिर जाँचें।";
          return;
        }
      }
      if(!policy||policy.role!==role){status.textContent=adapter.mode==="test"?"इस भूमिका का नियंत्रित परीक्षण पंजीकरण अभी बंद है।":"इस भूमिका का वास्तविक पंजीकरण अभी बंद है।";return;}
      if(!ids.test(policy.policy_id)||!hashes.test(policy.terms_sha256)||!hashes.test(policy.privacy_sha256)||typeof policy.terms_version!=="string"||!policy.terms_version||typeof policy.privacy_version!=="string"||!policy.privacy_version)throw Error("COMMERCIAL_POLICY_INVALID");
      const existing=enrolled.find(e=>e.policy_id===policy.policy_id);
      if(existing){
        status.textContent="सर्वर से अपना आवेदन मिल गया।";
        if(role==="BUYER"&&existing.policy_current===true&&!active.some(a=>a.enrollment_id===existing.enrollment_id)){
          const key=user.toLowerCase()+":"+existing.enrollment_id.toLowerCase();
          if(buyerDispatches.has(key)||buyerDispatches.has(enrollmentKey(policy.policy_id))){
            status.textContent="खरीदार प्रोफ़ाइल की पुष्टि बाकी है। स्थिति फिर जाँचें। नया अनुरोध न भेजें।";
            return;
          }
          const f=document.createElement("form");f.innerHTML='<label><input required type="checkbox">पहचान की अधिकृत पुष्टि उपलब्ध होने पर अपना खरीदार प्रोफ़ाइल बनाएँ।</label><button class="gs-action" type="submit">खरीदार प्रोफ़ाइल बनाएँ</button>';
          body.append(f);let request=crypto.randomUUID();
          f.addEventListener("submit",async event=>{event.preventDefault();if(!f.checkValidity())return;await mutate(version,f,()=>{
            if(buyerDispatches.has(key)||buyerDispatches.has(enrollmentKey(policy.policy_id)))throw Error("BUYER_ACTIVATION_READ_ONLY");
            buyerDispatches.add(key);
            buyerDispatches.add(enrollmentKey(policy.policy_id));
            return rpc("activate_my_city_commercial_buyer",{p_enrollment_id:existing.enrollment_id,p_request_id:request,p_confirmed:true});},"खरीदार प्रोफ़ाइल की सर्वर से दोबारा जाँच की जा रही है।");});
        }
        return;
      }
      if(adapter.verifiedEnrollmentPolicies.has(enrollmentKey(policy.policy_id))||buyerDispatches.has(enrollmentKey(policy.policy_id))){
        status.textContent="पहले दर्ज आवेदन नई सूची में नहीं मिला। नया आवेदन न भेजें। स्थिति फिर जाँचें।";
        return;
      }
      // Do not silently substitute a local template or accept hashes without contents.
      const approved=await verifiedCommercialArtifacts(policy,adapter.loadApprovedArtifacts);
      if(!safe(version)||await currentUser()!==user||!safe(version))return;
      if(role!=="BUYER"&&policy.privacy_version!=="GRAMSETU-REGISTRATION-PRIVACY-1.0")throw Error("COMMERCIAL_NOTICE_UNSUPPORTED");
      status.textContent="जाँची शर्तें उपलब्ध हैं। पढ़कर अलग-अलग पुष्टि करें।";
      const f=document.createElement("form");
      f.innerHTML='<h3>स्वीकृत शर्तें</h3><p data-terms-version></p><pre data-terms style="white-space:pre-wrap;overflow-wrap:anywhere"></pre><h3>निजता सूचना</h3><p data-privacy-version></p><pre data-privacy style="white-space:pre-wrap;overflow-wrap:anywhere"></pre>'+
       (role==="BUYER"?"":businessForm(role))+
       '<p>यह सहमति आवेदन पर कार्रवाई के लिए है। कॉल या संदेश के लिए अलग सहमति चाहिए।</p>'+
       '<label><input required type="checkbox" name="terms">मैं ऊपर दिए हुए शर्तों के संस्करण को स्वीकार करता/करती हूँ।</label><label><input required type="checkbox" name="processing">आवेदन के लिए निजता सूचना के अनुसार आवश्यक डेटा की प्रक्रिया स्वीकार है।</label><label><input required type="checkbox" name="accuracy">दी गई जानकारी सही है।</label><label><input required type="checkbox" name="boundary">यह पंजीकरण स्वयं बिक्री, भुगतान या संचालन की मंज़ूरी नहीं है।</label><button class="gs-action" type="submit">पुष्टि करके आवेदन भेजें</button>';
      f.querySelector("[data-terms-version]").textContent=policy.terms_version;
      f.querySelector("[data-privacy-version]").textContent=policy.privacy_version;
      f.querySelector("[data-terms]").textContent=approved.termsText;
      f.querySelector("[data-privacy]").textContent=approved.privacyText;
      body.append(f);
      // Normalize only Hindi decimal digits before native form pattern validation.
      // Preserve caret and all other input; invalid PINs remain invalid.
      const pinField=f.elements.namedItem("pincode");
      if(pinField){const normalizePin=()=>{const before=pinField.value,after=canonicalHindiPin(before);if(after===before)return;const start=pinField.selectionStart,end=pinField.selectionEnd;pinField.value=after;if(start!==null&&end!==null)pinField.setSelectionRange(start,end);};pinField.addEventListener("input",normalizePin);pinField.addEventListener("change",normalizePin);}
      f.addEventListener("submit",async event=>{
        event.preventDefault();if(!f.checkValidity()||busy||!safe(version))return;
        let payload;try{payload=role==="BUYER"?null:buildPayload(role,f,policy.privacy_version);}catch{status.textContent="सभी जरूरी जानकारी भरें।";return;}
        const consent={privacy_notice_version:policy.privacy_version,application_processing:true,accuracy_declaration:true,approval_boundary_acknowledged:true};
        const snapshot=JSON.stringify({payload,consent});
        if(pending&&pending.policyId===policy.policy_id&&pending.snapshot!==snapshot){status.textContent="पिछले आवेदन की स्थिति स्पष्ट नहीं। विवरण बदलकर दोबारा न भेजें; अधिकृत सहायता लें।";return;}
        const attempt=pending??{policyId:policy.policy_id,snapshot,request:crypto.randomUUID()};
        if(attempt.policyId!==policy.policy_id){status.textContent="शर्तें बदली हैं; पहले पुराने आवेदन की स्थिति स्पष्ट करें।";return;}

        await mutate(version,f,()=>{pending=attempt;return rpc(role==="DELIVERY"?"submit_city_commercial_delivery_enrollment":"submit_city_commercial_enrollment",{...(role==="DELIVERY"?{}:{p_role:role}),p_policy_id:policy.policy_id,p_terms_sha256:policy.terms_sha256,p_privacy_sha256:policy.privacy_sha256,p_payload:payload,p_consent:consent,p_request_id:attempt.request,p_confirmed:true});},"आवेदन की सर्वर से दोबारा जाँच की जा रही है।",
          response=>{attempt.acknowledgedId=response.toLowerCase();});
      });
    }catch{if(safe(version)){body.replaceChildren();status.textContent="जाँची हुई शर्तें या निजी रिकॉर्ड उपलब्ध नहीं हैं। अभी आवेदन नहीं भेजा जा सकता।";}}
    finally{if(safe(version))refreshButton.removeAttribute("aria-disabled");}
  }
  async function mutate(version,f,operation,label,onAcknowledged){
    if(busy||!safe(version)||!user)return;
    busy=true;
    const recoverFocus=f.contains(document.activeElement);
    status.textContent="सर्वर की पुष्टि का इंतज़ार है…";
    if(recoverFocus)status.focus();
    f.inert=true;refreshButton.disabled=true;
    try{
      // A reconnect cannot confirm a click made before connectivity was lost.
      // Only the pre-dispatch session read is interruptible.
      const hidden=()=>document.hidden||document.visibilityState==="hidden";
      let left=hidden(),interrupted=navigator.onLine===false;
      const leave=()=>{left=true;};
      const visibility=()=>{if(hidden())leave();};
      window.addEventListener("pagehide",leave);
      document.addEventListener("visibilitychange",visibility);
      const interrupt=()=>{interrupted=true;};
      window.addEventListener("offline",interrupt);
      let actor;
      try{if(!left&&!interrupted)actor=await currentUser();}
      catch{actor=null;}
      finally{
        window.removeEventListener("offline",interrupt);
        window.removeEventListener("pagehide",leave);
        document.removeEventListener("visibilitychange",visibility);
      }
      if(!safe(version))return;
      if(left||hidden()){
        status.textContent="पेज छिपने पर अनुरोध रोक दिया गया। विवरण जाँचकर फिर पुष्टि करें।";
        return;
      }
      if(interrupted||navigator.onLine===false){
        status.textContent=onAcknowledged?"कनेक्शन टूट गया। आवेदन नहीं भेजा गया। इंटरनेट जुड़ने पर विवरण जाँचकर फिर पुष्टि करें।":"कनेक्शन टूट गया। प्रोफ़ाइल बनाने का अनुरोध नहीं भेजा गया। इंटरनेट जुड़ने पर फिर पुष्टि करें।";
        return;
      }
      if(actor!==user){
        body.replaceChildren();
        status.textContent="खाते की पुष्टि नहीं हुई। स्थिति फिर जाँचें।";
        return;
      }
      const response=await operation();
      if(!safe(version))return;
      if(!ids.test(response))throw Error("UNVERIFIED_MUTATION_RESPONSE");
      if(onAcknowledged){
        if(await currentUser()!==user||!safe(version))return;
        onAcknowledged(response);
      }
      status.textContent=label;
      await refresh();
    }catch{
      // Unknown outcome: do not automatically retry or claim success. Explicit
      // refresh checks existing server record before enabling a manual retry.
      if(safe(version)){body.replaceChildren();status.textContent="काम का परिणाम अभी सत्यापित नहीं हुआ। पहले स्थिति फिर जाँचें। बिना जाँच दोबारा आवेदन या भुगतान न करें।";}
    }finally{
      if(section.isConnected){
        busy=false;refreshButton.disabled=false;
        if(f.isConnected)f.inert=false;
        if(recoverFocus&&adapter===transport&&document.activeElement===status)refreshButton.focus();
      }
    }
  }
  panels.set(section,refresh);
  refreshButton.addEventListener("click",()=>{
    if(!busy&&refreshButton.getAttribute("aria-disabled")!=="true")void refresh();
  });
  await refresh();
}
if(typeof window!=="undefined")window.addEventListener("gramsetu:staging-session-changed",()=>{
  for(const panel of document.querySelectorAll("[data-city-commercial-enrollment]"))void panels.get(panel)?.();
});
