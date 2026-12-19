import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const flag = "gs_franchise_pickup";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const digest = /^[0-9a-f]{64}$/i;
const returnStates = { REQUESTED:"अनुरोध दर्ज", APPROVED:"वापसी स्वीकृत", RECEIVED:"केंद्र पर वापसी दर्ज" };

export function franchiseReturnWorkFixtureEnabled(role, tab) {
  return fixtureEnabled(flag) &&
    ((role === "seller" && tab === "orders") || (role === "franchise" && tab === "operations"));
}

export function mountFranchiseReturnWorkFixture(panel, role) {
  const workspace = role === "seller" ? "SELLER" : "COUNTER";
  const seller = workspace === "SELLER";
  const rpc = (name, args = {}) => callFixtureRpc(flag, "__franchise_pickup_fixture__", name, args);
  panel.innerHTML = `
    <h3>${seller ? "शहर के केंद्र से वापसी की समीक्षा" : "शहर के केंद्र पर वापसी दर्ज करें"}</h3>
    <p role="status"></p>
    <button class="gs-action" type="button" data-refresh>वापसी सूची फिर देखें</button>
    <div data-return-list></div>`;
  const status = panel.querySelector("[role=status]");
  const list = panel.querySelector("[data-return-list]");
  let pending = false;

  function validRow(row) {
    return uuid.test(row?.return_id) && uuid.test(row.order_id) && Object.hasOwn(returnStates,row.status) &&
      [row.product_name,row.pickup_site].every(value => typeof value === "string" && value.trim()) &&
      Number.isFinite(row.requested_quantity) && row.requested_quantity > 0 &&
      [row.approved_quantity,row.received_quantity].every(value => value === null ||
        (Number.isFinite(value) && value > 0 && value <= row.requested_quantity)) &&
      (seller ? typeof row.reason === "string" : !Object.hasOwn(row,"reason")) &&
      (row.status !== "APPROVED" || row.approved_quantity !== null);
  }

  async function refresh() {
    const rows = await rpc("list_franchise_sandbox_return_work", {p_workspace: workspace,p_limit: 10});
    if (!panel.isConnected) return "";
    if (!Array.isArray(rows) || rows.length > 10 || rows.some(row => !validRow(row))) {
      throw new Error("Invalid return work");
    }
    list.replaceChildren(...rows.map(makeCard));
    return rows.length ? "वापसी सूची खुली।" : "इस खाते में कोई वापसी नहीं है।";
  }

  async function run(task) {
    if (pending || !panel.isConnected) return;
    pending = true;
    const controls = [...panel.querySelectorAll("button,input")];
    controls.forEach(control => { control.disabled = true; });
    try {
      const message = await task();
      if (panel.isConnected && message) status.textContent = message;
    } catch {
      if (panel.isConnected) status.textContent = "कार्रवाई पूरी नहीं हुई। सूची देखें या फिर कोशिश करें।";
    } finally {
      pending = false;
      controls.forEach(control => { control.disabled = false; });
    }
  }

  function makeCard(row) {
    const card = document.createElement("section");
    const title = document.createElement("h4");
    title.textContent = row.product_name;
    card.append(title);
    const details = document.createElement("dl");
    const pairs = [["वापसी कोड",row.return_id],["केंद्र",row.pickup_site],["स्थिति",returnStates[row.status]],
      ["माँगी गई मात्रा",row.requested_quantity],["स्वीकृत मात्रा",row.approved_quantity],
      ["मिली मात्रा",row.received_quantity]];
    if (seller) pairs.push(["कारण",row.reason]);
    for (const [name,value] of pairs) {
      if (value === null) continue;
      const label = document.createElement("dt");
      const item = document.createElement("dd");
      label.textContent = name;
      item.textContent = value;
      details.append(label,item);
    }
    card.append(details);
    const args = { p_order_id: row.order_id,p_return_id: row.return_id };

    if (seller && row.status === "REQUESTED") {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gs-action primary";
      button.textContent = "परीक्षण वापसी स्वीकार करें";
      button.addEventListener("click", () => run(async () => {
        const result = await rpc("approve_franchise_sandbox_return", args);
        if (!panel.isConnected) return "";
        if (result !== row.return_id) throw new Error("Invalid return approval");
        await refresh();
        return "वापसी स्वीकृत हुई।";
      }));
      card.append(button);
    }

    if (!seller && row.status === "APPROVED") {
      const form = document.createElement("form");
      form.innerHTML = `
        <label>मिली मात्रा <input name="quantity" type="number" min="0.001" step="0.001" required></label>
        <label>परीक्षण प्रमाण का हैश <input name="evidence" type="text" required maxlength="64" autocomplete="off"></label>
        <button class="gs-action primary" type="submit">परीक्षण वापसी दर्ज करें</button>`;
      form.elements.quantity.max = String(row.approved_quantity);
      form.elements.quantity.value = String(row.approved_quantity);
      form.addEventListener("submit", event => {
        event.preventDefault();
        const quantity = form.elements.quantity.valueAsNumber;
        const evidence = form.elements.evidence.value.trim().toLowerCase();
        if (!Number.isFinite(quantity) || quantity <= 0 || quantity > row.approved_quantity || !digest.test(evidence)) {
          status.textContent = "मिली मात्रा और 64 अक्षरों वाला परीक्षण हैश जाँचें।";
          return;
        }
        run(async () => {
          const result = await rpc("receive_franchise_sandbox_return", {
            ...args,p_quantity: quantity,p_evidence_sha256: evidence
          });
          if (!panel.isConnected) return "";
          if (result !== row.return_id) throw new Error("Invalid return receipt");
          await refresh();
          return "मिली मात्रा अलग रखी गई।";
        });
      });
      card.append(form);
    }
    return card;
  }
  panel.querySelector("[data-refresh]").addEventListener("click", () => run(refresh));
  run(refresh);
}
