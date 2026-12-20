import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const flag = "gs_local_discovery";
const price = new Intl.NumberFormat("hi-IN", {style:"currency",currency:"INR"});
const pincodePattern = /^[1-9][0-9]{5}$/;

export const localDiscoveryEnabled = () => fixtureEnabled(flag);

export function mountLocalDiscovery(panel) {
  if (!panel || !localDiscoveryEnabled()) return;
  const form = panel.querySelector("form");
  const fields = form.querySelector("fieldset");
  const status = panel.querySelector("[role=status]");
  const results = panel.querySelector("[data-local-results]");

  function makeCard(row) {
    if (!row || ![row.product_name,row.seller_name,row.sku_code,row.origin_district].every(
      value => typeof value === "string" && value.trim()
    ) || !Number.isFinite(row.unit_price) || row.unit_price <= 0 || row.currency !== "INR") {
      throw new Error("Invalid local discovery result");
    }
    const card = document.createElement("article");
    card.className = "gs-card";
    const name = document.createElement("h2");
    name.textContent = row.product_name;
    const information = document.createElement("p");
    information.textContent = [row.seller_name,row.origin_district,row.sku_code].join(" · ");
    const amount = document.createElement("p");
    amount.textContent = price.format(row.unit_price) + " प्रति बिक्री इकाई";
    card.append(name,information,amount);
    return card;
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (fields.disabled) return;
    const pincode = form.elements.pincode.value.trim();
    if (!pincodePattern.test(pincode)) {
      status.textContent = "छह अंकों का सही पिन कोड डालें।";
      return;
    }
    fields.disabled = true;
    results.replaceChildren();
    status.textContent = "इस पिन कोड के लिए उत्पाद देख रहे हैं।";
    try {
      const rows = await callFixtureRpc(flag,"__local_discovery_fixture__","list_new_local_discovery",{
        p_pincode:pincode,p_limit:6
      });
      if (!panel.isConnected) return;
      if (!Array.isArray(rows) || rows.length > 6) throw new Error("Invalid local discovery list");
      results.replaceChildren(...rows.map(makeCard));
      status.textContent = rows.length
        ? "इस पिन कोड के लिए पात्र परीक्षण उत्पाद।"
        : "इस पिन कोड के लिए अभी कोई पात्र परीक्षण उत्पाद उपलब्ध नहीं है।";
    } catch {
      if (panel.isConnected) status.textContent = "उत्पादों की जाँच नहीं हो सकी। फिर से खोजें।";
    } finally {
      fields.disabled = false;
    }
  });
}
