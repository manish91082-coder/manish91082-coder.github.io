import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";
import {callCityMvpRpc} from "./city-mvp-transport.js";
import { mountP0TestDocuments } from "./p0-test-documents.js";

const flag = "gs_p0_city";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const roles = {
  "/apply/seller":"SELLER",
  "/workspace/seller/orders":"SELLER",
  "/apply/franchise":"FRANCHISE",
  "/workspace/franchise/operations":"FRANCHISE",
  "/apply/distributor":"DISTRIBUTOR",
  "/workspace/distributor/overview":"DISTRIBUTOR"
};
const titles = { SELLER:"परीक्षण विक्रेता आवेदन",FRANCHISE:"परीक्षण शहर फ़्रेंचाइज़ आवेदन",DISTRIBUTOR:"परीक्षण वितरक आवेदन" };
const sellerTerms = {
  version:"P0-SELLER-1",
  text:"यह परीक्षण समझौता है। इससे दुकान, बिक्री, वसूली, भुगतान या कानूनी अधिकार सक्रिय नहीं होता। परीक्षण ऑर्डर से पहले मात्रा और पिकअप समय जाँचें।"
};
const franchiseTerms = {
  version:"P0-FRANCHISE-1",
  text:"यह केवल काल्पनिक परीक्षण फ़्रेंचाइज़ आवेदन की शर्तें हैं। संचालन, केंद्र, स्टॉक, भुगतान, क्षेत्र या कानूनी अधिकार सक्रिय नहीं होंगे। अलग समीक्षा और संचालन अधिकारी की मंज़ूरी के बाद भी केंद्र लंबित रहेगा।"
};
const distributorTerms = {
  version:"P0-DISTRIBUTOR-1",
  text:"यह काल्पनिक परीक्षण वितरक आवेदन की शर्तें हैं। थोक खरीद, वितरण, स्टॉक हस्तांतरण, भुगतान या कानूनी अधिकार सक्रिय नहीं होंगे। संस्था की अलग समीक्षा के बाद भी वितरक की संचालन क्षमता लंबित रहेगी।"
};
const distributorRpc=(name,args={})=>callCityMvpRpc("gs_city_distributor","__city_distributor_fixture__",name,args);
const franchiseRpc=(name,args={})=>callCityMvpRpc("gs_city_franchise","__city_franchise_fixture__",name,args);
const fixtureTransport = {
  async getUserId() {
    return (await callFixtureRpc(flag,"__franchise_pickup_fixture__","session"))?.user_id;
  },
  callRpc: (name,args) => callFixtureRpc(flag,"__franchise_pickup_fixture__",name,args)
};
const routes = { SELLER:"#/workspace/seller/orders",FRANCHISE:"#/workspace/franchise/operations",DISTRIBUTOR:"#/workspace/distributor/overview" };
const refreshPanels = new WeakMap();
let hostedTransport;

window.addEventListener("gramsetu:staging-session-changed",() => {
  for (const panel of document.querySelectorAll("[data-p0-role-intake]")) {
    void refreshPanels.get(panel)?.();
  }
});

export function configureP0HostedRoleIntake({getSession,callRpc,operationalMvp=false}) {
  hostedTransport = {async getUserId() { return (await getSession())?.user?.id; },callRpc,operationalMvp};
}

export function p0IntakeEnabled(path) {
  return Object.hasOwn(roles,path) && (Boolean(hostedTransport) || fixtureEnabled(flag));
}

export async function renderP0RoleIntake(path, target = document.querySelector(".page-shell")) {
  if (!p0IntakeEnabled(path)) return;
  const transport = hostedTransport ?? fixtureTransport;
  const hosted = transport === hostedTransport;
  const role = roles[path];
  const distributorFeature=role==="DISTRIBUTOR" && (hosted ? transport.operationalMvp : fixtureEnabled("gs_city_distributor"));
  const franchiseFeature=role==="FRANCHISE" && (hosted ? transport.operationalMvp : fixtureEnabled("gs_city_franchise"));
  if (!target || target.querySelector("[data-p0-role-intake]")) return;
  const panel = document.createElement("section");
  panel.className = "gs-card";
  panel.setAttribute("data-p0-role-intake",role);
  panel.innerHTML = '<h3></h3><p role="status"></p>' +
    '<form data-p0-application hidden><label><input name="confirmed" type="checkbox" required> मैं काल्पनिक आवेदन जमा करने की पुष्टि करता/करती हूँ।</label>' +
    '<button class="gs-action" type="submit">परीक्षण आवेदन जमा करें</button></form><p data-p0-admission-status hidden></p><div data-p0-role-documents></div>' +
    '<form data-p0-agreement hidden><p></p><label><input type="checkbox" required> मैं परीक्षण समझौते की शर्तें स्वीकार करता/करती हूँ।</label>' +
    '<button class="gs-action" type="submit">परीक्षण समझौता स्वीकार करें</button></form>';
  panel.querySelector("h3").textContent = titles[role];
  const status = panel.querySelector("[role=status]");
  const docs = panel.querySelector("[data-p0-role-documents]");
  const admissionStatus = panel.querySelector("[data-p0-admission-status]");
  const apply = panel.querySelector("[data-p0-application]");
  const agreement = panel.querySelector("[data-p0-agreement]");
  const login = document.createElement("a");
  login.className = "gs-action";
  login.href = "#/apply/producer";
  login.textContent = "परीक्षण खाते में साइन इन करें";
  login.hidden = true;
  if (hosted) status.after(login);
  agreement.querySelector("p").textContent = distributorFeature ? distributorTerms.text : franchiseFeature ? franchiseTerms.text : sellerTerms.text;
  let requestId;
  let userId;
  let intakeId;
  let sessionVersion = 0;
  let busy = false;
  if (role === "DISTRIBUTOR" && path.startsWith("/workspace/")) {
    const work = document.createElement("p");
    work.textContent = distributorFeature ? "वितरक संचालन अभी उपलब्ध नहीं। क्षमता, स्थान और मार्ग की अलग स्वीकृति चाहिए।" : "वितरक का काम · अभी कोई काम नहीं।";
    panel.append(work);
  } else if (path.startsWith("/apply/")) {
    const dashboard = document.createElement("a");
    dashboard.className = "gs-action";
    dashboard.href = routes[role];
    dashboard.textContent = "अपना कार्यक्षेत्र देखें";
    panel.append(dashboard);
  }
  target.append(panel);

  function show(data, admission = null) {
    apply.hidden = Boolean(data) || !path.startsWith("/apply/");
    agreement.hidden = true;
    docs.replaceChildren();
    admissionStatus.hidden = true;
    admissionStatus.textContent = "";
    if (!data) {
      status.textContent = "इस खाते से परीक्षण आवेदन दर्ज नहीं है।";
      return;
    }
    if (data.owner_id !== userId || data.role !== role || !uuid.test(data.intake_id) ||
        !Number.isFinite(Date.parse(data.submitted_at))) throw new Error("Invalid applicant scope");
    intakeId = data.intake_id;
    const base = {synthetic:true,ownerId:userId,role,id:intakeId,issuedAt:data.submitted_at,version:data.version};
    let issued = false;
    if ((!hosted || transport.operationalMvp) && role === "SELLER" && ["APPROVED_IN_PRINCIPLE","REJECTED","WITHDRAWN"].includes(data.status)) {
      admissionStatus.hidden = false;
      if (admission !== null && (
          admission.synthetic_only !== true || admission.intake_id !== intakeId ||
          !uuid.test(admission.organisation_id) || admission.intake_status !== data.status ||
          !Number.isFinite(Date.parse(admission.admitted_at)))) throw new Error("Invalid admission");
      issued = Boolean(admission && data.status==="APPROVED_IN_PRINCIPLE" &&
        admission.organisation_status==="VERIFIED" && admission.seller_status==="VERIFIED" &&
        admission.membership_status==="ACTIVE" && data.agreement_accepted_at);
      admissionStatus.textContent = issued ? "परीक्षण विक्रेता भूमिका स्वीकृत। वास्तविक बिक्री या वैध प्राधिकरण नहीं।" :
        ["REJECTED","WITHDRAWN"].includes(data.status) ? "परीक्षण विक्रेता भूमिका निलंबित / उपलब्ध नहीं।" :
        "प्रारंभिक समीक्षा पूरी। अलग संचालन अधिकारी की मंज़ूरी बाकी।";
    }
    if(franchiseFeature){
      if(!admission || admission.synthetic_only!==true || admission.intake_id!==intakeId || admission.intake_status!==data.status ||
        (admission.terms_version!==null && (admission.terms_version!==franchiseTerms.version || !Number.isFinite(Date.parse(admission.terms_accepted_at)))))throw Error("Invalid franchise scope");
      admissionStatus.hidden=false;
      const hasBinding=admission.organisation_id!==null;
      if(hasBinding && (!uuid.test(admission.organisation_id)||!uuid.test(admission.partner_profile_id)||!uuid.test(admission.location_id)))throw Error("Invalid pending franchise binding");
      if(!hasBinding && (admission.partner_profile_id!==null||admission.location_id!==null))throw Error("Invalid partial franchise binding");
      if(hasBinding && data.status==="APPROVED_IN_PRINCIPLE"){
        if(admission.organisation_status!=="UNDER_REVIEW"||admission.membership_status!=="INVITED"||admission.partner_status!=="PENDING"||admission.location_status!=="PENDING")throw Error("Invalid pending franchise states");
        admissionStatus.textContent="परीक्षण संस्था समीक्षा में · संचालक आमंत्रित · स्टोर और केंद्र लंबित। संचालन सक्रिय नहीं है। परीक्षण / वैध प्राधिकरण नहीं।";
      }else if(["REJECTED","WITHDRAWN"].includes(data.status)){
        if(hasBinding&&[admission.organisation_status,admission.membership_status,admission.partner_status,admission.location_status].some(v=>v!=="SUSPENDED"))throw Error("Invalid suspended franchise states");
        admissionStatus.textContent="परीक्षण आवेदन अस्वीकृत / वापस। संचालन उपलब्ध नहीं।";
      }else{
        admissionStatus.textContent=data.status==="APPROVED_IN_PRINCIPLE"?
          (admission.terms_version===franchiseTerms.version?"प्रारंभिक समीक्षा पूरी। अलग संचालन अधिकारी की मंज़ूरी बाकी।":"प्रारंभिक समीक्षा पूरी। शर्तें और अलग संचालन अधिकारी की मंज़ूरी बाकी।"):
          "परीक्षण आवेदन की स्वतंत्र समीक्षा बाकी।";
      }
      if(admission.terms_version===franchiseTerms.version)admissionStatus.append(" · परीक्षण शर्तें स्वीकृत: "+franchiseTerms.version);
    }
    if(distributorFeature){
      if(!admission || admission.synthetic_only!==true || admission.distributor_capability_pending!==true ||
        admission.intake_id!==intakeId || admission.intake_status!==data.status ||
        (admission.terms_version!==null && (admission.terms_version!==distributorTerms.version || !Number.isFinite(Date.parse(admission.terms_accepted_at)))))throw Error("Invalid distributor scope");
      admissionStatus.hidden=false;
      const hasBinding=admission.organisation_id!==null;
      if(hasBinding&&!uuid.test(admission.organisation_id))throw Error("Invalid pending distributor binding");
      if(hasBinding && data.status==="APPROVED_IN_PRINCIPLE"){
        if(admission.organisation_status!=="UNDER_REVIEW"||admission.membership_status!=="INVITED")throw Error("Invalid pending distributor states");
        admissionStatus.textContent="परीक्षण संस्था समीक्षा में · संचालक आमंत्रित · वितरक की क्षमता लंबित। कोई संचालन, केंद्र, स्टॉक या वैध प्राधिकरण नहीं।";
      }else if(["REJECTED","WITHDRAWN"].includes(data.status)){
        if(hasBinding&&[admission.organisation_status,admission.membership_status].some(v=>v!=="SUSPENDED"))throw Error("Invalid suspended distributor states");
        admissionStatus.textContent="परीक्षण वितरक आवेदन अस्वीकृत / वापस। संचालन उपलब्ध नहीं।";
      }else{
        admissionStatus.textContent=data.status==="APPROVED_IN_PRINCIPLE"?
          (admission.terms_version===distributorTerms.version?"प्रारंभिक समीक्षा पूरी। अलग संचालन अधिकारी की मंज़ूरी बाकी।":"प्रारंभिक समीक्षा पूरी। शर्तें और अलग संचालन अधिकारी की मंज़ूरी बाकी।"):
          "परीक्षण वितरक आवेदन की स्वतंत्र समीक्षा बाकी।";
      }
      if(admission.terms_version===distributorTerms.version)admissionStatus.append(" · परीक्षण शर्तें स्वीकृत: "+distributorTerms.version);
    }
    const records = role === "SELLER" ? [
      {...base,kind:"REGISTRATION_CARD",status:issued ? "ISSUED" : "DRAFT",
        issuedAt:issued ? admission.admitted_at : base.issuedAt},
      {...base,id:intakeId+"-agreement",kind:"SELLER_AGREEMENT",version:sellerTerms.version,
        status:data.agreement_accepted_at ? "ACCEPTED" : "DRAFT",acceptedAt:data.agreement_accepted_at,text:sellerTerms.text}
    ] : [{...base,kind:"APPLICATION_ACKNOWLEDGMENT",status:data.status}];
    mountP0TestDocuments(docs,{viewer:{id:userId,role},records});
    agreement.hidden = (franchiseFeature||distributorFeature) ? Boolean(admission.terms_version)||["REJECTED","WITHDRAWN"].includes(data.status) :
      role !== "SELLER" || Boolean(data.agreement_accepted_at) || ["REJECTED","WITHDRAWN"].includes(data.status);
    status.textContent = "परीक्षण आवेदन का रिकॉर्ड उपलब्ध है।";
  }

  async function run(operation, {checkSession = false} = {}) {
    if (busy || !userId) return;
    const version = sessionVersion;
    const owner = userId;
    const isCurrent = () => panel.isConnected && version === sessionVersion;
    busy = true;
    apply.inert = agreement.inert = true;
    try {
      if (checkSession && await transport.getUserId() !== owner) {
        if (isCurrent()) await restoreSession();
        return;
      }
      if (!isCurrent()) return;
      const data = await operation();
      if (!isCurrent()) return;
      // The new role admission is an isolated disposable contract: hosted P0
      // retains its existing draft-card behaviour until separately deployed.
      const admission = distributorFeature && data ? await distributorRpc("read_my_city_p0_distributor_admission") :
        franchiseFeature && data ? await franchiseRpc("read_my_city_p0_franchise_admission") :
        (!hosted || transport.operationalMvp) && role==="SELLER" && data &&
        ["APPROVED_IN_PRINCIPLE","REJECTED","WITHDRAWN"].includes(data.status)
        ? await transport.callRpc("read_my_city_p0_seller_admission",{}) : null;
      if (!isCurrent()) return;
      if (await transport.getUserId() !== owner) {
        if (isCurrent()) await restoreSession();
        return;
      }
      if (isCurrent()) show(data,admission);
    }
    catch { if (isCurrent()) {
      docs.replaceChildren();
      admissionStatus.hidden = true;
      admissionStatus.textContent = "";
      apply.hidden = agreement.hidden = true;
      status.textContent = "परीक्षण रिकॉर्ड नहीं खुला। खाता जाँचकर फिर कोशिश करें।";
    } }
    finally {
      if (isCurrent()) {
        apply.inert = agreement.inert = false;
        busy = false;
      }
    }
  }

  apply.addEventListener("submit",event => {
    event.preventDefault();
    if (apply.hidden || !apply.reportValidity()) return;
    void run(() => transport.callRpc("submit_my_franchise_p0_intake",{
      p_role:role,p_request_id:requestId,p_confirmed:true
    }),{checkSession:true});
  });
  agreement.addEventListener("submit",event => {
    event.preventDefault();
    if (agreement.hidden || !agreement.reportValidity() || !intakeId) return;
    if(distributorFeature){
      const expectedIntake=intakeId, owner=userId;
      void run(async()=>{
        const accepted=await distributorRpc("accept_my_city_p0_test_distributor_terms",{p_intake_id:expectedIntake,p_version:distributorTerms.version,p_confirmed:true});
        if(accepted?.intake_id!==expectedIntake||accepted?.terms_version!==distributorTerms.version||await transport.getUserId()!==owner)throw Error("Distributor terms not verified");
        return transport.callRpc("read_my_franchise_p0_intake",{p_role:role});
      },{checkSession:true});
    }else if(franchiseFeature){
      const expectedIntake=intakeId, owner=userId;
      void run(async()=>{
        const accepted=await franchiseRpc("accept_my_city_p0_test_franchise_terms",{p_intake_id:expectedIntake,p_version:franchiseTerms.version,p_confirmed:true});
        if(accepted?.intake_id!==expectedIntake||accepted?.terms_version!==franchiseTerms.version||await transport.getUserId()!==owner)throw Error("Franchise terms not verified");
        return transport.callRpc("read_my_franchise_p0_intake",{p_role:role});
      },{checkSession:true});
    }else void run(() => transport.callRpc("accept_my_franchise_p0_seller_agreement",{
      p_intake_id:intakeId,p_version:sellerTerms.version,p_confirmed:true
    }),{checkSession:true});
  });

  async function restoreSession() {
    const version = ++sessionVersion;
    userId = intakeId = undefined;
    busy = false;
    apply.hidden = agreement.hidden = true;
    login.hidden = true;
    apply.reset();
    agreement.reset();
    docs.replaceChildren();
    admissionStatus.hidden = true;
    admissionStatus.textContent = "";
    status.textContent = "परीक्षण खाते की जाँच जारी है…";
    try {
      const id = await transport.getUserId();
      if (!panel.isConnected || version !== sessionVersion) return;
      if (!uuid.test(id)) {
        status.textContent = "अधिकृत परीक्षण खाते से साइन इन करें।";
        login.hidden = false;
        return;
      }
      userId = id;
      requestId = crypto.randomUUID();
      await run(() => transport.callRpc("read_my_franchise_p0_intake",{p_role:role}));
    } catch {
      if (panel.isConnected && version === sessionVersion) status.textContent = "परीक्षण खाता उपलब्ध नहीं है।";
    }
  }

  refreshPanels.set(panel,restoreSession);
  await restoreSession();
}
