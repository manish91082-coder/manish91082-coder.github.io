import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const flag = "gs_p0_city";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const roles = {SELLER:"विक्रेता",FRANCHISE:"शहर फ़्रेंचाइज़",DISTRIBUTOR:"वितरक"};
const names = {
  SUBMITTED:"आवेदन प्राप्त",UNDER_REVIEW:"समीक्षा जारी",NEEDS_INFORMATION:"अतिरिक्त जानकारी चाहिए",
  APPROVED_IN_PRINCIPLE:"प्रारंभिक समीक्षा पूरी",REJECTED:"आवेदन अस्वीकृत",WITHDRAWN:"आवेदन वापस"
};
const rpc = (name,args = {}) => callFixtureRpc(flag,"__franchise_pickup_fixture__",name,args);

export async function renderP0IntakeQueue(path, host) {
  if (!fixtureEnabled(flag) || path !== "/workspace/ops/verification") return;
  if (!host || host.querySelector("[data-p0-intake-queue]")) return;
  const panel = document.createElement("section");
  panel.className = "gs-card";
  panel.setAttribute("data-p0-intake-queue","");
  panel.innerHTML = '<h3>परीक्षण आवेदन और समीक्षा कतार</h3><p role="status"></p>' +
    '<button type="button" class="gs-action">परीक्षण कतार फिर देखें</button><ul></ul>';
  const refresh = panel.querySelector("button");
  const status = panel.querySelector("[role=status]");
  const list = panel.querySelector("ul");
  let pending = false;
  const requests = new Map();
  host.append(panel);

  async function load() {
    const rows = await rpc("list_franchise_p0_intake_queue");
    if (!panel.isConnected) return;
    if (!Array.isArray(rows) || rows.length > 20 || rows.some(row =>
      !uuid.test(row.intake_id) || !Object.hasOwn(roles,row.role) || !Object.hasOwn(names,row.status))) {
      throw new Error("Invalid intake queue");
    }
    list.replaceChildren();
    for (const row of rows) {
      const item = document.createElement("li");
      const description = document.createElement("p");
      description.textContent = roles[row.role]+" · "+row.intake_id+" · "+names[row.status];
      item.append(description);
      if (row.status === "SUBMITTED") {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "gs-action";
        button.textContent = "परीक्षण समीक्षा शुरू करें";
        button.addEventListener("click",() => run(async () => {
          if (!requests.has(row.intake_id)) requests.set(row.intake_id,crypto.randomUUID());
          await rpc("start_franchise_p0_intake_review",{p_intake_id:row.intake_id,p_request_id:requests.get(row.intake_id)});
          await load();
        }));
        item.append(button);
      }
      list.append(item);
    }
    status.textContent = rows.length ? "भूमिका से अनुमति मिली। परीक्षण कतार खुली।" : "समीक्षा के लिए कोई परीक्षण आवेदन नहीं मिला।";
  }

  async function run(action) {
    if (pending) return;
    pending = true;
    panel.inert = true;
    try { await action(); }
    catch {
      if (panel.isConnected) {
        list.replaceChildren();
        status.textContent = "परीक्षण कतार नहीं खुली। Reviewer की अनुमति जाँचें।";
      }
    } finally {
      panel.inert = false;
      pending = false;
    }
  }

  refresh.addEventListener("click",() => run(load));
  await run(load);
}
