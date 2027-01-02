import {cityMvpTransportEnabled as fixtureEnabled,callCityMvpRpc as callFixtureRpc} from "./city-mvp-transport.js";

const flag = "gs_p0_city";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const roles = {SELLER:"विक्रेता",FRANCHISE:"शहर फ़्रेंचाइज़",DISTRIBUTOR:"वितरक"};
const names = {
  SUBMITTED:"आवेदन प्राप्त",UNDER_REVIEW:"समीक्षा जारी",NEEDS_INFORMATION:"अतिरिक्त जानकारी चाहिए",
  APPROVED_IN_PRINCIPLE:"प्रारंभिक समीक्षा पूरी",REJECTED:"आवेदन अस्वीकृत",WITHDRAWN:"आवेदन वापस"
};
const admissions = {NOT_ADMITTED:"परीक्षण भूमिका अभी नहीं मिली",AGREEMENT_PENDING:"विक्रेता की शर्तों की स्वीकृति बाकी",
  OPERATIONS_PENDING:"अलग संचालन अधिकारी की मंज़ूरी बाकी",ADMITTED:"परीक्षण विक्रेता भूमिका स्वीकृत",
  SUSPENDED:"परीक्षण विक्रेता भूमिका निलंबित"};
const sites = {SITE_UNAVAILABLE:"परीक्षण प्रारूप केंद्र अभी उपलब्ध नहीं",SITE_PENDING:"प्रारूप केंद्र की अलग मंज़ूरी बाकी",
  SITE_ACTIVE:"परीक्षण लिस्टिंग प्रारूप केंद्र स्वीकृत",SITE_SUSPENDED:"प्रारूप केंद्र निलंबित"};
const distributorStates={DISTRIBUTOR_NOT_ADMITTED:"परीक्षण वितरक भूमिका नहीं मिली",DISTRIBUTOR_TERMS_PENDING:"परीक्षण वितरक शर्तें बाकी",DISTRIBUTOR_OPERATIONS_PENDING:"अलग संचालन अधिकारी की मंज़ूरी बाकी",DISTRIBUTOR_PENDING:"परीक्षण संस्था समीक्षा में; संचालक आमंत्रित और वितरक क्षमता लंबित",DISTRIBUTOR_SUSPENDED:"परीक्षण वितरक आवेदन निलंबित"};
const distributorFlag="gs_city_distributor";
const distributorRpc=(name,args={})=>callFixtureRpc(distributorFlag,"__city_distributor_fixture__",name,args);
const franchiseStates={FRANCHISE_NOT_ADMITTED:"परीक्षण फ़्रेंचाइज़ भूमिका नहीं मिली",FRANCHISE_TERMS_PENDING:"परीक्षण फ़्रेंचाइज़ शर्तें बाकी",FRANCHISE_OPERATIONS_PENDING:"अलग संचालन अधिकारी की मंज़ूरी बाकी",FRANCHISE_PENDING:"परीक्षण संस्था समीक्षा में; संचालक, स्टोर और केंद्र लंबित",FRANCHISE_SUSPENDED:"परीक्षण फ़्रेंचाइज़ आवेदन निलंबित"};
const franchiseFlag="gs_city_franchise";
const franchiseRpc=(name,args={})=>callFixtureRpc(franchiseFlag,"__city_franchise_fixture__",name,args);
const rpc = (name,args = {}) => callFixtureRpc(flag,"__franchise_pickup_fixture__",name,args);
const refreshPanels = new WeakMap();
window.addEventListener("gramsetu:staging-session-changed",() => {
  for (const panel of document.querySelectorAll("[data-p0-intake-queue]")) void refreshPanels.get(panel)?.();
});

export async function renderP0IntakeQueue(path, host) {
  if (!fixtureEnabled(flag) || path !== "/workspace/ops/verification") return;
  if (!host || host.querySelector("[data-p0-intake-queue]")) return;
  const panel = document.createElement("section");
  panel.className = "gs-card";
  panel.setAttribute("data-p0-intake-queue","");
  panel.innerHTML = '<h3>परीक्षण आवेदन और समीक्षा कतार</h3><p>प्रारंभिक समीक्षा और अंतिम परीक्षण भूमिका की मंज़ूरी अलग अधिकारियों से होगी। यह वास्तविक बिक्री या सरकारी प्रमाणन नहीं है।</p><p role="status"></p>' +
    '<button type="button" class="gs-action">परीक्षण कतार फिर देखें</button><ul></ul>';
  const refresh = panel.querySelector("button");
  const status = panel.querySelector("[role=status]");
  const list = panel.querySelector("ul");
  let pending = false;
  let version = 0;
  let actor;
  const requests = new Map();
  host.append(panel);

  function requestId(row,action) {
    const key = row.intake_id+":"+action;
    if (!requests.has(key)) requests.set(key,crypto.randomUUID());
    return requests.get(key);
  }
  function confirmedAction(item,row,action,label,buttonLabel) {
    const form = document.createElement("form");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.required = true;
    const text = document.createElement("label");
    text.append(checkbox," "+label);
    const button = document.createElement("button");
    button.type = "submit";
    button.className = "gs-action";
    button.textContent = buttonLabel;
    form.append(text,button);
    form.addEventListener("submit",event => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const args = {p_intake_id:row.intake_id,p_request_id:requestId(row,action),p_confirmed:true};
      void run(async current => {
        if(row.role==="DISTRIBUTOR"){
          if(!fixtureEnabled(distributorFlag)||action==="SITE")throw Error("Distributor action unavailable");
          await distributorRpc(action==="ADMIT"?"admit_city_p0_test_distributor":"review_city_p0_test_distributor",
            action==="ADMIT"?args:{...args,p_action:action});
        }else if(row.role==="FRANCHISE"){
          if(!fixtureEnabled(franchiseFlag)||action==="SITE")throw Error("Franchise action unavailable");
          await franchiseRpc(action==="ADMIT"?"admit_city_p0_test_franchise":"review_city_p0_test_franchise",
            action==="ADMIT"?args:{...args,p_action:action});
        }else await rpc(action==="ADMIT" ? "admit_city_p0_test_seller" :
          action==="SITE" ? "approve_city_p0_test_seller_draft_site" : "review_city_p0_test_seller",
          ["ADMIT","SITE"].includes(action) ? args : {...args,p_action:action});
        await load(current);
      });
    });
    item.append(form);
  }

  async function load(current) {
    if (!current()) return;
    const rows = await rpc("list_franchise_p0_intake_queue");
    if (!current()) return;
    if (!Array.isArray(rows) || rows.length > 20 || rows.some(row =>
      !uuid.test(row.intake_id) || !Object.hasOwn(roles,row.role) || !Object.hasOwn(names,row.status) ||
      !Object.hasOwn(admissions,row.admission_state) ||
      (row.site_state!==undefined && (!Object.hasOwn(sites,row.site_state) || typeof row.can_approve_site!=="boolean")) ||
      ["can_start_review","can_preliminary_approve","can_admit","can_reject"].some(key=>typeof row[key]!=="boolean"))) {
      throw new Error("Invalid intake queue");
    }
    const extension=fixtureEnabled(franchiseFlag)?await franchiseRpc("list_city_p0_test_franchise_queue"):[];
    if(!current())return;
    if(!Array.isArray(extension)||extension.length>20||new Set(extension.map(r=>r.intake_id)).size!==extension.length||extension.some(r=>
      !uuid.test(r.intake_id)||!Object.hasOwn(names,r.status)||!Object.hasOwn(franchiseStates,r.franchise_state)||
      ["can_start_review","can_preliminary_approve","can_admit","can_reject"].some(k=>typeof r[k]!=="boolean")))throw Error("Invalid franchise queue");
    const franchiseRows=new Map(extension.map(r=>[r.intake_id,r]));
    const distributors=fixtureEnabled(distributorFlag)?await distributorRpc("list_city_p0_test_distributor_queue"):[];
    if(!current())return;
    if(!Array.isArray(distributors)||distributors.length>20||new Set(distributors.map(r=>r.intake_id)).size!==distributors.length||distributors.some(r=>
      !uuid.test(r.intake_id)||!Object.hasOwn(names,r.status)||!Object.hasOwn(distributorStates,r.distributor_state)||
      ["can_start_review","can_preliminary_approve","can_admit","can_reject"].some(k=>typeof r[k]!=="boolean")))throw Error("Invalid distributor queue");
    const distributorRows=new Map(distributors.map(r=>[r.intake_id,r]));
    list.replaceChildren();
    for (const baseRow of rows) {
      const scoped=baseRow.role==="FRANCHISE"?franchiseRows.get(baseRow.intake_id):
        baseRow.role==="DISTRIBUTOR"?distributorRows.get(baseRow.intake_id):null;
      if(scoped&&scoped.status!==baseRow.status)throw Error("Franchise state changed; refresh");
      const row=scoped?{...baseRow,can_start_review:scoped.can_start_review,
        can_preliminary_approve:scoped.can_preliminary_approve,can_admit:scoped.can_admit,can_reject:scoped.can_reject}:baseRow;
      const item = document.createElement("li");
      const description = document.createElement("p");
      description.style.overflowWrap = "anywhere";
      description.textContent = roles[row.role]+" · "+row.intake_id+" · "+names[row.status];
      item.append(description);
      if (row.role === "SELLER") {
        const admission = document.createElement("p");
        admission.textContent = admissions[row.admission_state];
        item.append(admission);
        if (row.site_state!==undefined) {
          const site = document.createElement("p");
          site.textContent = sites[row.site_state];
          item.append(site);
        }
      }
      if(scoped){
        const pending=document.createElement("p");
        pending.textContent=(row.role==="DISTRIBUTOR"?distributorStates[scoped.distributor_state]:franchiseStates[scoped.franchise_state])+" · परीक्षण / वैध प्राधिकरण नहीं।";
        item.append(pending);
      }
      if (row.can_start_review && row.status === "SUBMITTED" && (row.role!=="FRANCHISE"||Boolean(scoped)||!fixtureEnabled(franchiseFlag)) && (row.role!=="DISTRIBUTOR"||Boolean(scoped)||!fixtureEnabled(distributorFlag))) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "gs-action";
        button.textContent = "परीक्षण समीक्षा शुरू करें";
        button.addEventListener("click",() => run(async current => {
          await rpc("start_franchise_p0_intake_review",{p_intake_id:row.intake_id,p_request_id:requestId(row,"START")});
          await load(current);
        }));
        item.append(button);
      }
      if (row.role==="SELLER" && row.can_preliminary_approve) confirmedAction(item,row,"APPROVE",
        "मैंने इस काल्पनिक आवेदन की प्रारंभिक समीक्षा पूरी की है।","प्रारंभिक परीक्षण समीक्षा मंज़ूर करें");
      if (row.role==="SELLER" && row.can_admit) confirmedAction(item,row,"ADMIT",
        "अलग Reviewer की समीक्षा और विक्रेता की परीक्षण शर्तें जाँची हैं।","परीक्षण विक्रेता भूमिका मंज़ूर करें");
      if (row.role==="SELLER" && row.can_approve_site === true && row.site_state==="SITE_PENDING") confirmedAction(item,row,"SITE",
        "मैंने परीक्षण केंद्र और अलग Reviewer की भूमिका जाँची है। केवल लिस्टिंग का प्रारूप बनाने की अनुमति दें।","परीक्षण प्रारूप केंद्र मंज़ूर करें");
      if(scoped&&row.role==="FRANCHISE"&&row.can_preliminary_approve)confirmedAction(item,row,"APPROVE",
        "मैंने इस काल्पनिक फ़्रेंचाइज़ आवेदन की अलग प्रारंभिक समीक्षा पूरी की है।","प्रारंभिक फ़्रेंचाइज़ समीक्षा मंज़ूर करें");
      if(scoped&&row.role==="FRANCHISE"&&row.can_admit)confirmedAction(item,row,"ADMIT",
        "मैंने अलग Reviewer और परीक्षण शर्तें जाँची हैं। केवल लंबित संस्था और केंद्र बनाएँ; संचालन सक्रिय नहीं होगा।","परीक्षण फ़्रेंचाइज़ लंबित मंज़ूरी दें");
      if(scoped&&row.role==="FRANCHISE"&&row.can_reject)confirmedAction(item,row,"REJECT",
        "मैं परीक्षण फ़्रेंचाइज़ आवेदन अस्वीकार और लंबित संस्था निलंबित करता/करती हूँ।","परीक्षण फ़्रेंचाइज़ आवेदन अस्वीकार करें");
      if(scoped&&row.role==="DISTRIBUTOR"&&row.can_preliminary_approve)confirmedAction(item,row,"APPROVE",
        "मैंने इस काल्पनिक वितरक आवेदन की अलग प्रारंभिक समीक्षा पूरी की है।","प्रारंभिक वितरक समीक्षा मंज़ूर करें");
      if(scoped&&row.role==="DISTRIBUTOR"&&row.can_admit)confirmedAction(item,row,"ADMIT",
        "मैंने अलग Reviewer और परीक्षण शर्तें जाँची हैं। केवल लंबित संस्था बनाएँ; वितरक क्षमता और संचालन सक्रिय नहीं होंगे।","परीक्षण वितरक लंबित मंज़ूरी दें");
      if(scoped&&row.role==="DISTRIBUTOR"&&row.can_reject)confirmedAction(item,row,"REJECT",
        "मैं परीक्षण वितरक आवेदन अस्वीकार और लंबित संस्था निलंबित करता/करती हूँ।","परीक्षण वितरक आवेदन अस्वीकार करें");
      if (row.role==="SELLER" && row.can_reject) confirmedAction(item,row,"REJECT",
        "मैं यह काल्पनिक आवेदन अस्वीकार करने और जारी भूमिका निलंबित करने की पुष्टि करता/करती हूँ।","परीक्षण आवेदन अस्वीकार करें");
      list.append(item);
    }
    status.textContent = rows.length ? "भूमिका से अनुमति मिली। परीक्षण कतार खुली।" : "समीक्षा के लिए कोई परीक्षण आवेदन नहीं मिला।";
  }
  async function run(action) {
    if (pending || !actor) return;
    const runVersion = version;
    const expectedActor = actor;
    const current = () => panel.isConnected && runVersion===version;
    pending = true;
    panel.inert = true;
    try {
      if ((await rpc("session"))?.user_id !== expectedActor) {
        if (current()) await restore();
        return;
      }
      if (current()) await action(current);
    } catch {
      if (current()) {
        list.replaceChildren();
        status.textContent = "परीक्षण कतार नहीं खुली। Reviewer / संचालन भूमिका और खाते की अनुमति जाँचें।";
      }
    } finally {
      if (current()) {
        panel.inert = false;
        pending = false;
      }
    }
  }
  async function restore() {
    const runVersion = ++version;
    pending = false;
    actor = undefined;
    requests.clear();
    list.replaceChildren();
    panel.inert = false;
    status.textContent = "परीक्षण खाते की जाँच जारी है…";
    try {
      const session = await rpc("session");
      if (!panel.isConnected || runVersion!==version) return;
      if (!uuid.test(session?.user_id)) throw new Error("Session required");
      actor = session.user_id;
      await run(load);
    } catch {
      if (panel.isConnected && runVersion===version) status.textContent = "अधिकृत परीक्षण खाते से साइन इन करें।";
    }
  }
  refresh.addEventListener("click",() => actor ? run(load) : restore());
  refreshPanels.set(panel,restore);
  await restore();
}
