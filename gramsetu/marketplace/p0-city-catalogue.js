import { isHostedP0Enabled } from "./backend.js";
import { readWithLocalHindiVoice } from "./local-hindi-speech.js";
import { callP0PickupRpc, p0PickupEnabled } from "./p0-pickup-transport.js";

const flag = "gs_p0_city";
function bagKey() {
  return isHostedP0Enabled() ? "gramsetu.p0.hosted-bag" : "gramsetu.p0.test-bag";
}
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const money = new Intl.NumberFormat("hi-IN",{style:"currency",currency:"INR"});
const comparisonUnits = new Map([
  ["g", ["ग्राम", 100, "100 ग्राम"]], ["ग्राम", ["ग्राम", 100, "100 ग्राम"]],
  ["kg", ["किलोग्राम", 0.1, "100 ग्राम"]], ["किग्रा", ["किलोग्राम", 0.1, "100 ग्राम"]],
  ["किलोग्राम", ["किलोग्राम", 0.1, "100 ग्राम"]],
  ["ml", ["मिलीलीटर", 100, "100 मिलीलीटर"]], ["मिलीलीटर", ["मिलीलीटर", 100, "100 मिलीलीटर"]],
  ["l", ["लीटर", 0.1, "100 मिलीलीटर"]], ["लीटर", ["लीटर", 0.1, "100 मिलीलीटर"]],
  ["piece", ["पीस", 1, "पीस"]], ["पीस", ["पीस", 1, "पीस"]]
]);
const maxQuantity = 2147483647;
const maxCatalogueCards = 12;
const maxCatalogueVariants = 4;
const divisions = {
  "village-origin":"गाँव में उगे, बने या पैक हुए उत्पाद",
  "local-food":"मध्य प्रदेश की स्थानीय विशेषताएँ",
  "arts-crafts":"कला, हस्तशिल्प और हैंडलूम"
};
const sampleImages = {
  "P0-VILLAGE-BAG": ["village-tote.webp", "village-origin", "बिना छपाई का सूती थैला"],
  "P0-MP-DECOR": ["clay-decor.webp", "local-food", "मिट्टी की सजावट का नमूना"],
  "P0-ARTS-WEAVE": ["woven-pack.webp", "arts-crafts", "मुड़ा हुआ बुना कपड़ा"]
};

function appendSampleImage(card, item) {
  const known = isHostedP0Enabled() && Object.hasOwn(sampleImages, item.sku_code)
    ? sampleImages[item.sku_code] : null;
  // Host-approved illustrative assets are mapped by exact original SKU AND its
  // division. Do not reuse a generic collection picture for newly reviewed stock.
  function placeholder() {
    const note = document.createElement("p");
    note.className = "gs-p0-sample-placeholder";
    note.textContent = "इस परीक्षण पैक का सत्यापित चित्र उपलब्ध नहीं है";
    return note;
  }
  if (!known || item.division !== known[1]) {
    card.append(placeholder());
    return;
  }
  const [file, , alt] = known;

  const figure = document.createElement("figure");
  figure.className = "gs-p0-sample-image";
  const image = document.createElement("img");
  image.width = 720;
  image.height = 540;
  image.loading = "lazy";
  image.alt = alt;
  image.addEventListener("error", () => figure.replaceWith(placeholder()), {once: true});
  image.src = `./city-sample-images/${file}`;
  const caption = document.createElement("figcaption");
  caption.textContent = "AI-निर्मित परीक्षण चित्र (दिखाए गए मुख्य नमूने का, चुने गए दूसरे पैक का नहीं)";
  figure.append(image, caption);
  card.append(figure);
}

export function readP0Bag() {
  if (!p0PickupEnabled(flag)) return null;
  try {
    // A bag contains only a synthetic pack reference, label and quantity. A
    // guest can carry it to the same-origin sign-in page in another tab.
    const hosted = isHostedP0Enabled();
    const local = hosted ? localStorage.getItem(bagKey()) : null;
    const stored = local ?? sessionStorage.getItem(bagKey());
    const entry = uuid.test(stored) ? {handoff:stored,quantity:1} : JSON.parse(stored);
    if (!uuid.test(entry?.handoff) || !validQuantity(entry.quantity)) return null;
    if (hosted && local === null) {
      try {
        localStorage.setItem(bagKey(),JSON.stringify(entry));
        sessionStorage.removeItem(bagKey());
      } catch {}
    }
    return entry;
  } catch {
    return null;
  }
}

export function clearP0Bag(handoff,quantity) {
  const bag = readP0Bag();
  if (bag?.handoff === handoff && bag.quantity === quantity) {
    try {
      if (isHostedP0Enabled()) localStorage.removeItem(bagKey());
      sessionStorage.removeItem(bagKey());
      document.dispatchEvent(new Event("gramsetu:cart-updated"));
    } catch {}
  }
}

function validQuantity(quantity) {
  return Number.isInteger(quantity) && quantity>=1 && quantity<=maxQuantity;
}

export function setP0Bag(handoff,quantity,productName) {
  if (!p0PickupEnabled(flag) || !uuid.test(handoff) || !validQuantity(quantity)) return false;
  try {
    const storage = isHostedP0Enabled() ? localStorage : sessionStorage;
    const entry = {handoff,quantity};
    if (typeof productName === "string" && productName.trim()) entry.productName = productName.trim().slice(0,160);
    storage.setItem(bagKey(),JSON.stringify(entry));
    document.dispatchEvent(new Event("gramsetu:cart-updated"));
    return true;
  } catch {
    return false;
  }
}

function validPack(item) {
  return uuid.test(item?.handoff_id) && [item.sku_code,item.product_name]
    .every(value => typeof value === "string" && value.trim());
}

function validCatalogue(items) {
  if (!Array.isArray(items) || items.length > maxCatalogueCards) return false;
  const references = new Set();
  return items.every(item => {
    if (!validPack(item) || !Object.hasOwn(divisions,item.division) ||
        !Array.isArray(item.variants) || item.variants.length > maxCatalogueVariants ||
        !item.variants.every(validPack)) return false;
    return [item,...item.variants].every(pack => {
      const ref = pack.handoff_id.toLowerCase();
      if (references.has(ref)) return false;
      references.add(ref);
      return true;
    });
  });
}

function availablePack(item) {
  return typeof item.pickup_site === "string" && item.pickup_site.trim() &&
    Number.isFinite(item.unit_price) && item.unit_price > 0;
}

export function describeP0PackPrice(item, packPrice) {
  const declaredUnit = typeof item.quantity_unit === "string" ? item.quantity_unit.trim() : "";
  const measured = declaredUnit && Number.isFinite(item.net_quantity) && item.net_quantity>0;
  const unit = measured ? comparisonUnits.get(declaredUnit.toLowerCase()) : null;
  const size = measured ? `${item.net_quantity} ${unit?.[0] || declaredUnit}` : "";
  if (!unit || (unit[2] === "पीस" && !Number.isSafeInteger(item.net_quantity)) ||
      !Number.isFinite(packPrice) || packPrice<0) return {size,comparison:""};
  const [, baseQuantity, baseLabel] = unit;
  const amount = packPrice * (baseQuantity / item.net_quantity);
  if (!Number.isFinite(amount)) return {size,comparison:""};
  const price = amount>0 && amount<0.005 ? `${money.format(0.01)} से कम` : money.format(amount);
  return {size,comparison:`प्रति ${baseLabel} ${price}`};
}

function packLabel(item) {
  const {size,comparison} = describeP0PackPrice(item,item.unit_price);
  const pack = size ? `पैक ${size}` : "एक बिक्री इकाई";
  if (!availablePack(item)) return `${pack} · अभी शहर पिकअप उपलब्ध नहीं है`;
  const terms = [pack, `पैक का भाव ${money.format(item.unit_price)}`];
  if (comparison) terms.push(comparison);
  terms.push(`शहर पिकअप उपलब्ध · ${item.pickup_site}`);
  return terms.join(" · ");
}

function packPriceAudio(label, currentPack, status) {
  const listen = document.createElement("button");
  listen.type = "button";
  listen.className = "gs-action";
  listen.textContent = label;
  listen.addEventListener("click", () => {
    const pack = currentPack();
    if (!pack) return;
    status.textContent = readWithLocalHindiVoice(`${pack.product_name}। ${packLabel(pack)}।`)
      ? ""
      : "इस डिवाइस पर हिंदी आवाज़ उपलब्ध नहीं है। पैक का भाव ऊपर लिखा है।";
  });
  return listen;
}

function mountPackChooser(card,item,status) {
  const packs = [item,...item.variants].filter(availablePack);
  if (!packs.length) return;
  const open = document.createElement("button");
  open.type = "button";
  open.className = "gs-action";
  open.textContent = "थैले में जोड़ें";
  open.setAttribute("aria-expanded","false");
  const form = document.createElement("form");
  form.className = "gs-p0-pack-chooser";
  form.hidden = true;
  const packId = `p0-pack-${item.handoff_id}`;
  const quantityId = `p0-quantity-${item.handoff_id}`;
  const warningId = `p0-pack-warning-${item.handoff_id}`;
  form.innerHTML = `<fieldset><legend>पैक और मात्रा चुनें</legend>
    <label for="${packId}">पैक</label> <select class="gs-field" id="${packId}" name="pack" aria-describedby="${warningId}" required></select>
    <label for="${quantityId}">कितने पैक</label> <input class="gs-field" id="${quantityId}" name="quantity" type="number" inputmode="numeric" min="1" max="${maxQuantity}" step="1" required>
    <p id="${warningId}" data-pack-warning aria-live="polite"></p>
    <p>उपलब्धता और पूरी रकम ऑर्डर से पहले फिर जाँची जाएगी।</p>
    <button class="gs-action primary" type="submit">चुना पैक थैले में रखें</button>
    <button class="gs-action" type="button" data-cancel-pack>बंद करें</button>
    </fieldset>`;
  const select = form.elements.pack;
  select.add(new Option("पैक चुनें",""));
  for (const pack of packs) select.add(new Option(`${pack.product_name} · ${packLabel(pack)}`,pack.handoff_id));
  const warning = form.querySelector("[data-pack-warning]");
  const currentPack = () => packs.find(pack => pack.handoff_id === select.value);
  const priceStatus = document.createElement("p");
  priceStatus.setAttribute("role", "status");
  const listen = packPriceAudio("चुने पैक का भाव सुनें", currentPack, priceStatus);
  listen.hidden = true;
  warning.after(listen, priceStatus);

  function close() {
    window.speechSynthesis?.cancel();
    form.hidden = true;
    form.reset();
    warning.textContent = "";
    priceStatus.textContent = "";
    listen.hidden = true;
    open.setAttribute("aria-expanded","false");
    open.focus();
  }

  open.addEventListener("click",() => {
    if (!form.hidden) return close();
    form.hidden = false;
    open.setAttribute("aria-expanded","true");
    select.focus();
  });
  form.querySelector("[data-cancel-pack]").addEventListener("click",close);
  form.addEventListener("keydown",event => { if (event.key === "Escape") close(); });
  select.addEventListener("change",() => {
    window.speechSynthesis?.cancel();
    const pack = currentPack();
    warning.textContent = pack?.safety_label && pack.safety_label!==item.safety_label ? pack.safety_label : "";
    priceStatus.textContent = "";
    listen.hidden = !pack;
  });
  form.addEventListener("submit",event => {
    event.preventDefault();
    const quantity = form.elements.quantity.valueAsNumber;
    const pack = currentPack();
    if (!pack || !validQuantity(quantity)) return;
    if (setP0Bag(pack.handoff_id,quantity,pack.product_name)) {
      status.textContent = `${pack.product_name} · ${quantity} पैक ${isHostedP0Enabled() ? "इस ब्राउज़र के " : ""}परीक्षण थैले में रखे गए।`;
      close();
    } else {
      status.textContent = "इस ब्राउज़र में परीक्षण थैला नहीं खुला।";
    }
  });
  card.append(open,form);
}

export async function renderP0CityCatalogue(path) {
  if (!p0PickupEnabled(flag)) return;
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
  const cart = document.createElement("a");
  cart.href = "#/workspace/customer/cart";
  cart.textContent = "परीक्षण थैला खोलें";
  const assisted = document.createElement("a");
  assisted.href = "#/workspace/partner/tasks";
  assisted.textContent = "किराया या मरम्मत का अनुरोध";
  const actions = document.createElement("div");
  actions.className = "gs-action-row";
  const retry = document.createElement("button");
  retry.type = "button";
  retry.textContent = "नमूने फिर खोलें";
  retry.hidden = true;
  actions.append(cart,assisted,retry);
  panel.append(heading,status,list,actions);
  target.append(panel);
  // One initial read and at most two explicit retries per mounted panel.
  // Never retry writes, and never surface provider request details or tokens.
  let attempts = 0;
  let pending = false;
  async function load() {
    if (pending || attempts >= 3 || !panel.isConnected) return;
    pending = true;
    attempts++;
    retry.hidden = true;
    retry.disabled = true;
    status.textContent = "परीक्षण नमूने खुल रहे हैं…";
    let stage = "rpc";
    try {
      const items = await callP0PickupRpc(flag,"list_franchise_p0_catalogue");
      if (!panel.isConnected) return;
      stage = "response";
      if (!validCatalogue(items)) throw new Error("Invalid catalogue");
      stage = "card";
      for (const item of items.filter(item => path === "/" || item.division === division)) {
        stage = "render";
        const card = document.createElement("section");
        card.className = "gs-card";
        appendSampleImage(card, item);
        const title = document.createElement("h4");
        title.textContent = item.product_name;
        const description = document.createElement("p");
        description.textContent = ["परीक्षण नमूना",divisions[item.division],packLabel(item),
          ...(typeof item.safety_label === "string" && item.safety_label ? [item.safety_label] : [])].join(" · ");
        card.append(title,description);
        if (availablePack(item)) {
          const priceStatus = document.createElement("p");
          priceStatus.setAttribute("role", "status");
          card.append(packPriceAudio("पैक का भाव सुनें", () => item, priceStatus), priceStatus);
        }
        mountPackChooser(card,item,status);
        list.append(card);
        stage = "card";
      }
      status.textContent = list.children.length ? "" : "इस हिस्से में अभी कोई परीक्षण नमूना नहीं है।";
    } catch (error) {
      if (!panel.isConnected) return;
      list.replaceChildren();
      const rawCode = error?.code;
      const code = typeof rawCode === "string" &&
        (["42501","28000","55000","57014","25006","XX000","08006","NEON_REQUEST_FAILED",
          "CITY_TESTER_RPC_UNAVAILABLE","NEON_SDK_LOAD_FAILED"].includes(rawCode) || /^PGRST[0-9]{3}$/.test(rawCode)) ? rawCode : "UNKNOWN";
      const safeStatus = Number.isInteger(error?.status) && error.status >= 100 &&
        error.status <= 599 ? error.status : null;
      // A stable stage, bounded status and known error code only. Never log
      // arbitrary provider messages, request payload, token or user identity.
      const diagnostic = {stage,code,status:safeStatus,attempt:attempts};
      console.warn("GramSetu City catalogue read failed " + JSON.stringify(diagnostic), diagnostic);
      status.textContent = attempts < 3 ? "परीक्षण नमूने नहीं खुले। फिर कोशिश कर सकते हैं।" :
        "परीक्षण नमूने नहीं खुले। कुछ देर बाद पेज फिर खोलें।";
      retry.hidden = attempts >= 3;
    } finally {
      pending = false;
      retry.disabled = false;
    }
  }
  retry.addEventListener("click", () => { void load(); });
  await load();
}
