import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";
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
  agreement.querySelector("p").textContent = sellerTerms.text;
  let requestId;
  let userId;
  let intakeId;
  let sessionVersion = 0;
  let busy = false;
  if (role === "DISTRIBUTOR" && path.startsWith("/workspace/")) {
    const work = document.createElement("p");
    work.textContent = "वितरक का काम · अभी कोई काम नहीं।";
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
    const records = role === "SELLER" ? [
      {...base,kind:"REGISTRATION_CARD",status:issued ? "ISSUED" : "DRAFT",
        issuedAt:issued ? admission.admitted_at : base.issuedAt},
      {...base,id:intakeId+"-agreement",kind:"SELLER_AGREEMENT",version:sellerTerms.version,
        status:data.agreement_accepted_at ? "ACCEPTED" : "DRAFT",acceptedAt:data.agreement_accepted_at,text:sellerTerms.text}
    ] : [{...base,kind:"APPLICATION_ACKNOWLEDGMENT",status:data.status}];
    mountP0TestDocuments(docs,{viewer:{id:userId,role},records});
    agreement.hidden = role !== "SELLER" || Boolean(data.agreement_accepted_at) || ["REJECTED","WITHDRAWN"].includes(data.status);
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
      const admission = (!hosted || transport.operationalMvp) && role==="SELLER" && data &&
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
    void run(() => transport.callRpc("accept_my_franchise_p0_seller_agreement",{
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
