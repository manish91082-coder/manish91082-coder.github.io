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
const rpc = (name,args = {}) => callFixtureRpc(flag,"__franchise_pickup_fixture__",name,args);
const routes = { SELLER:"#/workspace/seller/orders",FRANCHISE:"#/workspace/franchise/operations",DISTRIBUTOR:"#/workspace/distributor/overview" };

export function p0IntakeEnabled(path) {
  return fixtureEnabled(flag) && Object.hasOwn(roles,path);
}

export async function renderP0RoleIntake(path, target = document.querySelector(".page-shell")) {
  if (!p0IntakeEnabled(path)) return;
  const role = roles[path];
  if (!target || target.querySelector("[data-p0-role-intake]")) return;
  const panel = document.createElement("section");
  panel.className = "gs-card";
  panel.setAttribute("data-p0-role-intake",role);
  panel.innerHTML = '<h3></h3><p role="status"></p>' +
    '<form data-p0-application hidden><label><input name="confirmed" type="checkbox" required> मैं काल्पनिक आवेदन जमा करने की पुष्टि करता/करती हूँ।</label>' +
    '<button class="gs-action" type="submit">परीक्षण आवेदन जमा करें</button></form><div data-p0-role-documents></div>' +
    '<form data-p0-agreement hidden><p></p><label><input type="checkbox" required> मैं परीक्षण समझौते की शर्तें स्वीकार करता/करती हूँ।</label>' +
    '<button class="gs-action" type="submit">परीक्षण समझौता स्वीकार करें</button></form>';
  panel.querySelector("h3").textContent = titles[role];
  const status = panel.querySelector("[role=status]");
  const docs = panel.querySelector("[data-p0-role-documents]");
  const apply = panel.querySelector("[data-p0-application]");
  const agreement = panel.querySelector("[data-p0-agreement]");
  agreement.querySelector("p").textContent = sellerTerms.text;
  const requestId = crypto.randomUUID();
  let userId;
  let intakeId;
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

  function show(data) {
    if (!panel.isConnected) return;
    apply.hidden = Boolean(data) || !path.startsWith("/apply/");
    agreement.hidden = true;
    docs.replaceChildren();
    if (!data) {
      status.textContent = "इस खाते से परीक्षण आवेदन दर्ज नहीं है।";
      return;
    }
    if (data.owner_id !== userId || data.role !== role || !uuid.test(data.intake_id) ||
        !Number.isFinite(Date.parse(data.submitted_at))) throw new Error("Invalid applicant scope");
    intakeId = data.intake_id;
    const base = {synthetic:true,ownerId:userId,role,id:intakeId,issuedAt:data.submitted_at,version:data.version};
    const records = role === "SELLER" ? [
      {...base,kind:"REGISTRATION_CARD",status:"DRAFT"},
      {...base,id:intakeId+"-agreement",kind:"SELLER_AGREEMENT",version:sellerTerms.version,
        status:data.agreement_accepted_at ? "ACCEPTED" : "DRAFT",acceptedAt:data.agreement_accepted_at,text:sellerTerms.text}
    ] : [{...base,kind:"APPLICATION_ACKNOWLEDGMENT",status:data.status}];
    mountP0TestDocuments(docs,{viewer:{id:userId,role},records});
    agreement.hidden = role !== "SELLER" || Boolean(data.agreement_accepted_at);
    status.textContent = "परीक्षण आवेदन का रिकॉर्ड उपलब्ध है।";
  }

  async function run(operation) {
    if (busy) return;
    busy = true;
    apply.inert = agreement.inert = true;
    try { show(await operation()); }
    catch { if (panel.isConnected) status.textContent = "परीक्षण रिकॉर्ड नहीं खुला। खाता जाँचकर फिर कोशिश करें।"; }
    finally {
      apply.inert = agreement.inert = false;
      busy = false;
    }
  }

  apply.addEventListener("submit",event => {
    event.preventDefault();
    void run(() => rpc("submit_my_franchise_p0_intake",{p_role:role,p_request_id:requestId,p_confirmed:true}));
  });
  agreement.addEventListener("submit",event => {
    event.preventDefault();
    void run(() => rpc("accept_my_franchise_p0_seller_agreement",{
      p_intake_id:intakeId,p_version:sellerTerms.version,p_confirmed:true
    }));
  });
  try {
    const session = await rpc("session");
    if (!panel.isConnected) return;
    if (!uuid.test(session?.user_id)) {
      status.textContent = "अधिकृत परीक्षण खाते से साइन इन करें।";
      return;
    }
    userId = session.user_id;
    await run(() => rpc("read_my_franchise_p0_intake",{p_role:role}));
  } catch {
    if (panel.isConnected) status.textContent = "परीक्षण खाता उपलब्ध नहीं है।";
  }
}
