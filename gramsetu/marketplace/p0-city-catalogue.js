import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const flag = "gs_p0_city";
const bagKey = "gramsetu.p0.test-bag";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const money = new Intl.NumberFormat("hi-IN",{style:"currency",currency:"INR"});
const divisions = {
  "village-origin":"गाँव में उगे, बने या पैक हुए उत्पाद",
  "local-food":"मध्य प्रदेश की स्थानीय विशेषताएँ",
  "arts-crafts":"कला, हस्तशिल्प और हैंडलूम"
};

export function readP0Bag() {
  if (!fixtureEnabled(flag)) return "";
  try {
    const handoff = sessionStorage.getItem(bagKey);
    return uuid.test(handoff) ? handoff : "";
  } catch {
    return "";
  }
}

export function clearP0Bag(handoff) {
  if (readP0Bag() === handoff) {
    try { sessionStorage.removeItem(bagKey); } catch {}
  }
}

export async function renderP0CityCatalogue(path) {
  if (!fixtureEnabled(flag)) return;
  const division = path.split("/")[2];
  const target = path === "/" ? document.querySelector(".home-product-discovery") :
    path.startsWith("/browse/") ? document.querySelector(".page-shell") : null;
  if (!target || (path !== "/" && !Object.hasOwn(divisions,division)) || target.querySelector("section[data-p0-catalogue]")) return;
  const panel = document.createElement("section");
  panel.className = "gs-card";
  panel.setAttribute("data-p0-catalogue","");
  const heading = document.createElement("h3");
  heading.textContent = "शहर से लेने वाले परीक्षण नमूने";
  const status = document.createElement("p");
  status.setAttribute("role","status");
  const list = document.createElement("div");
  list.className = "gs-grid";
  panel.append(heading,status,list);
  target.append(panel);
  try {
    const items = await callFixtureRpc(flag,"__franchise_pickup_fixture__","list_franchise_p0_catalogue",{});
    if (!panel.isConnected) return;
    if (!Array.isArray(items) || items.length > 3) throw new Error("Invalid catalogue");
    for (const item of items.filter(item => path === "/" || item.division === division)) {
      if (!Object.hasOwn(divisions,item.division) || !uuid.test(item.handoff_id) ||
          ![item.sku_code,item.product_name].every(value => typeof value === "string" && value.trim())) {
        throw new Error("Invalid catalogue item");
      }
      const card = document.createElement("section");
      card.className = "gs-card";
      const title = document.createElement("h4");
      title.textContent = item.product_name;
      const description = document.createElement("p");
      const measured = Number.isFinite(item.net_quantity) && item.net_quantity > 0 &&
        typeof item.quantity_unit === "string" && item.quantity_unit.trim();
      const pack = measured ? item.net_quantity+" "+item.quantity_unit : "एक बिक्री इकाई";
      const available = typeof item.pickup_site === "string" && item.pickup_site &&
        Number.isFinite(item.unit_price) && item.unit_price > 0;
      description.textContent = ["परीक्षण नमूना",divisions[item.division],"पैक "+pack,
        ...(available ? [money.format(item.unit_price)+" / पैक",
          ...(measured ? [money.format(item.unit_price/item.net_quantity)+" / "+item.quantity_unit] : []),
          "शहर पिकअप उपलब्ध · "+item.pickup_site] : ["अभी शहर पिकअप उपलब्ध नहीं है"]),
        ...(typeof item.safety_label === "string" && item.safety_label ? [item.safety_label] : [])].join(" · ");
      card.append(title,description);
      if (available) {
        const add = document.createElement("button");
        add.className = "gs-action";
        add.type = "button";
        add.textContent = "थैले में जोड़ें";
        add.addEventListener("click",() => {
          try {
            sessionStorage.setItem(bagKey,item.handoff_id);
            location.hash = "/workspace/customer/cart";
          } catch {
            status.textContent = "इस ब्राउज़र में परीक्षण थैला नहीं खुला।";
          }
        });
        card.append(add);
      }
      list.append(card);
    }
    if (!list.children.length) status.textContent = "इस हिस्से में अभी कोई परीक्षण नमूना नहीं है।";
  } catch {
    if (!panel.isConnected) return;
    list.replaceChildren();
    status.textContent = "परीक्षण नमूने नहीं खुले।";
  }
}
