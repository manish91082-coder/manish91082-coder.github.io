import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";
import { setP0Bag } from "./p0-city-catalogue.js";
import { readWithLocalHindiVoice } from "./local-hindi-speech.js";

const flag = "gs_p0_boxes";
const kinds = new Map([["BUDGET","कम खर्च"],["LOCAL","स्थानीय खासियत"],["EARLY","दूसरा जल्द पिकअप विकल्प"]]);
const money = new Intl.NumberFormat("hi-IN",{style:"currency",currency:"INR"});
const time = new Intl.DateTimeFormat("hi-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"});

export const boxSuggestionsEnabled = () => fixtureEnabled(flag) && fixtureEnabled("gs_p0_city") && fixtureEnabled("gs_franchise_pickup");

export function renderBoxSuggestions() {
  return `<div class="page-shell"><section class="gs-card" data-p0-boxes aria-labelledby="p0-box-heading">
    <h1 id="p0-box-heading">शहर पिकअप के सुझाए गए परीक्षण बॉक्स</h1>
    <p>हर सुझाव एक उत्पाद का है। पैकों की संख्या बदलकर नए विकल्प देखें।</p>
    <form class="gs-form-grid">
      <div class="gs-form-field"><label for="p0-box-pin">पिन कोड</label>
       <input class="gs-field" id="p0-box-pin" name="pincode" inputmode="numeric" pattern="[1-9][0-9]{5}" maxlength="6" required></div>
      <div class="gs-form-field"><label for="p0-box-quantity">पैकों की संख्या</label>
       <input class="gs-field" id="p0-box-quantity" name="quantity" type="number" min="1" max="99" step="1" value="1" required></div>
      <div class="gs-action-row"><button class="gs-action primary" type="submit">पात्र बॉक्स देखें</button></div>
    </form>
    <p role="status"></p><div class="gs-grid three" data-box-results></div>
    <a href="#/workspace/customer/cart">परीक्षण थैला खोलें</a>
  </section></div>`;
}

function validBox(box) {
  return kinds.has(box?.kind) && [box.handoff_id,box.sku_code,box.product_name,box.pack_unit,
    box.pickup_site,box.slot_id,box.safety_label].every(value=>typeof value==="string" && value.trim()) &&
    [box.pack_size,box.total].every(value=>Number.isFinite(value) && value>0) &&
    [box.opens_at,box.closes_at,box.expires_at].every(value=>Number.isFinite(Date.parse(value))) &&
    Date.parse(box.opens_at)<Date.parse(box.closes_at) &&
    Array.isArray(box.allergens) && box.allergens.every(value=>typeof value==="string" && value.trim());
}

async function readBoxes(pincode,quantity) {
  const data = await callFixtureRpc(flag,"__franchise_pickup_fixture__","list_my_franchise_p0_boxes",
    {p_pincode:pincode,p_quantity:quantity});
  if (data?.pincode!==pincode || data.quantity!==quantity || !Array.isArray(data.boxes) || data.boxes.length>3 ||
      !data.boxes.every(validBox) || new Set(data.boxes.map(box=>box.sku_code)).size!==data.boxes.length) {
    throw new Error("Invalid box suggestions");
  }
  return data.boxes.filter(box=>Date.parse(box.expires_at)>Date.now());
}

export function mountBoxSuggestions(panel) {
  if (!panel) return;
  const form = panel.querySelector("form");
  const status = panel.querySelector("[role=status]");
  const results = panel.querySelector("[data-box-results]");
  let version = 0;
  let expiry;

  function clear() {
    version++;
    clearTimeout(expiry);
    window.speechSynthesis?.cancel();
    results.replaceChildren();
    status.textContent = "";
  }

  form.addEventListener("input",clear);
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    clear();
    const request = version;
    const pincode = form.elements.pincode.value;
    const quantity = form.elements.quantity.valueAsNumber;
    const current = () => panel.isConnected && request===version;
    status.textContent = "पात्र टेस्ट बॉक्स देख रहे हैं।";
    try {
      const boxes = await readBoxes(pincode,quantity);
      if (!current()) return;
      status.textContent = boxes.length ? "चुनने से पहले पैक, चेतावनी और पिकअप समय देखें।" : "इस पिन और मात्रा के लिए पात्र परीक्षण बॉक्स नहीं हैं।";
      if (!boxes.length) return;
      expiry = setTimeout(()=>{
        if (!current()) return;
        clear();
        status.textContent = "पिकअप की जानकारी की अवधि पूरी हुई। फिर जाँचें।";
      },Math.max(0,Math.min(...boxes.map(box=>Date.parse(box.expires_at)))-Date.now()));

      for (const box of boxes) {
        const card = document.createElement("article");
        card.className = "gs-card";
        const name = document.createElement("h2");
        name.textContent = `${kinds.get(box.kind)} · ${box.product_name}`;
        const detail = document.createElement("p");
        const allergens = box.allergens.length ? `पैक की एलर्जी चेतावनी: ${box.allergens.join(", ")}।` : "इस टेस्ट पैक में एलर्जी सूची दर्ज नहीं है।";
        detail.textContent = `${quantity} पैक · हर पैक ${box.pack_size} ${box.pack_unit}। ${box.safety_label} ${allergens} कुल ${money.format(box.total)}। ${box.pickup_site} पर ${time.formatRange(new Date(box.opens_at),new Date(box.closes_at))}।`;
        const listen = document.createElement("button");
        listen.type = "button";
        listen.className = "gs-action";
        listen.textContent = "पैक की जानकारी सुनें";
        listen.addEventListener("click",()=>{
          if (!readWithLocalHindiVoice(`${name.textContent}। ${detail.textContent}`)) {
            status.textContent = "इस डिवाइस पर हिंदी आवाज़ उपलब्ध नहीं है। ऊपर पैक की जानकारी पढ़ें।";
          }
        });
        const choose = document.createElement("button");
        choose.type = "button";
        choose.className = "gs-action primary";
        choose.textContent = "इस पैक से परीक्षण थैला बदलें";
        choose.addEventListener("click",async()=>{
          for (const button of results.querySelectorAll("button")) button.disabled = true;
          try {
            const fresh = (await readBoxes(pincode,quantity)).find(option=>option.handoff_id===box.handoff_id);
            if (!current()) return;
            if (JSON.stringify(fresh)!==JSON.stringify(box)) {
              clear();
              status.textContent = "बॉक्स की शर्तें बदल गई हैं। नए विकल्प देखकर फिर चुनें।";
              return;
            }
            status.textContent = setP0Bag(box.handoff_id,quantity) ? "चुना हुआ पैक परीक्षण थैले में रखा गया।" : "परीक्षण थैला नहीं खुला।";
          } catch {
            if (!current()) return;
            clear();
            status.textContent = "बॉक्स की फिर से जाँच नहीं हो सकी।";
          } finally {
            if (current()) for (const button of results.querySelectorAll("button")) button.disabled = false;
          }
        });
        card.append(name,detail,listen,choose);
        results.append(card);
      }
    } catch {
      if (current()) status.textContent = "परीक्षण बॉक्स नहीं खुले। अपने परीक्षण खरीदार खाते की जाँच करें।";
    }
  });
}
