import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";
import { readWithLocalHindiVoice } from "./local-hindi-speech.js";

const flag = "gs_offer_hub";
const categories = [
  {name:"एक पैक से लागू", includes:offer=>offer.minimum_quantity===1},
  {name:"एक से ज़्यादा पैक पर लागू", includes:offer=>offer.minimum_quantity>1}
];
const money = new Intl.NumberFormat("hi-IN",{style:"currency",currency:"INR"});
const deadline = new Intl.DateTimeFormat("hi-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"});
export const offerHubEnabled = () => fixtureEnabled(flag);

export function renderOfferHub(dashboard) {
  const suffix = dashboard ? "dashboard" : "page";
  const heading = dashboard ? "h2" : "h1";
  return `<section class="gs-card" data-offer-hub aria-labelledby="offer-hub-heading-${suffix}">
    <${heading} id="offer-hub-heading-${suffix}">आपके पिकअप के परीक्षण ऑफ़र</${heading}>
    <p>पिन कोड और पैकों की संख्या से अभी पात्र ऑफ़र देखें।</p>
    <form class="gs-form-grid">
      <div class="gs-form-field">
        <label for="offer-hub-pin-${suffix}">पिन कोड</label>
        <input class="gs-field" id="offer-hub-pin-${suffix}" name="pincode" inputmode="numeric" pattern="[1-9][0-9]{5}" maxlength="6" required>
      </div>
      <div class="gs-form-field">
        <label for="offer-hub-quantity-${suffix}">पैक की संख्या</label>
        <input class="gs-field" id="offer-hub-quantity-${suffix}" name="quantity" type="number" min="1" max="2147483647" step="1" value="1" required>
      </div>
      <div class="gs-action-row"><button type="submit" class="gs-action primary">पात्र ऑफ़र देखें</button></div>
    </form>
    <p role="status"></p>
    <p data-offer-voice-status aria-live="polite"></p>
    <div data-offer-hub-results></div>
    ${dashboard ? '<a href="#/offers">अलग ऑफ़र पेज खोलें</a>' : ''}
  </section>`;
}

function offerIsValid(offer,quantity) {
  return [offer?.title,offer?.product_name,offer?.pickup_site].every(value=>typeof value==="string" && value.trim()) &&
    Number.isSafeInteger(offer.minimum_quantity) && offer.minimum_quantity>0 && offer.minimum_quantity<=quantity &&
    Number.isSafeInteger(offer.discount_minor) && offer.discount_minor>0 &&
    Number.isSafeInteger(offer.payable_minor) && offer.payable_minor>0 && Number.isFinite(Date.parse(offer.visible_until));
}

function makeOffer(offer, read) {
  const item = document.createElement("li");
  const name = document.createElement("strong");
  name.textContent = offer.title;
  const terms = document.createElement("p");
  terms.textContent = `${offer.product_name} · ${offer.pickup_site} · कम-से-कम ${offer.minimum_quantity} पैक · ${deadline.format(new Date(offer.visible_until))} तक`;
  const amounts = document.createElement("p");
  amounts.textContent = `छूट ${money.format(offer.discount_minor/100)} · चुनी मात्रा पर परीक्षण देय ${money.format(offer.payable_minor/100)}`;
  const listen = document.createElement("button");
  listen.type = "button";
  listen.className = "gs-action";
  listen.textContent = "शर्तें सुनें";
  listen.setAttribute("aria-label",`${offer.title} की शर्तें सुनें`);
  listen.addEventListener("click",()=>read([name.textContent,terms.textContent,amounts.textContent].join("। ").replaceAll(" · ","। ")));
  item.append(name,terms,amounts,listen);
  return item;
}

export function mountOfferHub(panel) {
  if (!panel || !offerHubEnabled()) return;
  const form = panel.querySelector("form");
  const status = panel.querySelector("[role=status]");
  const voiceStatus = panel.querySelector("[data-offer-voice-status]");
  const results = panel.querySelector("[data-offer-hub-results]");
  let generation = 0;
  let expiration;
  let readout;

  function stopReadout() {
    const spoken = readout;
    if (!spoken) return;
    readout = null;
    spoken.listeners.abort();
    window.speechSynthesis?.cancel();
  }

  function readOffer(offer,text,request) {
    if (!panel.isConnected || request!==generation || Date.parse(offer.visible_until)<=Date.now()) return;
    stopReadout();
    const spoken = {offer,listeners:new AbortController()};
    readout = spoken;
    const finish = () => {
      if (readout !== spoken) return;
      readout = null;
      spoken.listeners.abort();
    };
    if (!readWithLocalHindiVoice(text,finish)) {
      finish();
      voiceStatus.textContent = "इस डिवाइस पर हिंदी आवाज़ उपलब्ध नहीं है। शर्तें ऊपर लिखी हैं।";
      return;
    }
    voiceStatus.textContent = "";
    for (const event of ["gramsetu:staging-session-changed","hashchange","pagehide"]) {
      window.addEventListener(event,stopReadout,{signal:spoken.listeners.signal});
    }
  }

  function invalidate() {
    generation++;
    clearTimeout(expiration);
    stopReadout();
    results.replaceChildren();
    status.textContent = "";
    voiceStatus.textContent = "";
  }

  function show(offers, request) {
    if (!panel.isConnected || request!==generation) return;
    const now = Date.now();
    const active = offers.filter(offer=>Date.parse(offer.visible_until)>now);
    if (readout && !active.includes(readout.offer)) stopReadout();
    const sections = categories.flatMap(category=>{
      const matches = active.filter(category.includes);
      if (!matches.length) return [];
      const section = document.createElement("section");
      const heading = document.createElement("h3");
      heading.textContent = category.name;
      const list = document.createElement("ul");
      list.append(...matches.map(offer=>makeOffer(offer,text=>readOffer(offer,text,request))));
      section.append(heading,list);
      return [section];
    });
    results.replaceChildren(...sections);
    status.textContent = active.length ? "इस मात्रा और पिन कोड के पात्र परीक्षण ऑफ़र।" : "अभी कोई पात्र परीक्षण ऑफ़र नहीं है।";
    if (active.length) {
      const next = Math.min(...active.map(offer=>Date.parse(offer.visible_until)));
      expiration = setTimeout(()=>show(active,request),Math.min(next-now,2147483647));
    }
  }

  form.addEventListener("input",invalidate);
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    invalidate();
    const request = generation;
    const pin = form.elements.pincode.value;
    const quantity = form.elements.quantity.valueAsNumber;
    status.textContent = "पात्र ऑफ़र देख रहे हैं।";
    try {
      const data = await callFixtureRpc(flag,"__franchise_pickup_fixture__","list_my_franchise_p0_offer_hub",
        {p_pincode:pin,p_quantity:quantity});
      if (!panel.isConnected || request!==generation) return;
      if (data?.pincode!==pin || data.quantity!==quantity || data.currency!=="INR" ||
          !Array.isArray(data.offers) || data.offers.length>8 || !data.offers.every(offer=>offerIsValid(offer,quantity))) {
        throw new Error("Invalid offer hub response");
      }
      show(data.offers,request);
    } catch {
      if (panel.isConnected && request===generation) status.textContent = "पात्र ऑफ़र नहीं खुले। अपना परीक्षण खरीदार खाता जाँचें और फिर कोशिश करें।";
    }
  });
}
