import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";
import { normalizePickupPincode } from "./pickup-pincode.js";
import { cityStockInterestMarkup, mountCityStockInterest } from "./city-stock-interest-fixture.js";

const flag = "gs_pilot_pickup";
export const pilotPickupEnabled = () => fixtureEnabled(flag);

export function renderPilotPickupAvailability() {
  return `<div class="page-shell">
    <section class="gs-card" data-pilot-pickup aria-labelledby="pilot-pickup-title">
      <h1 id="pilot-pickup-title">पिकअप क्षेत्र की जाँच</h1>
      <p>यह उपलब्धता का परीक्षण है। यहाँ अभी असली ऑर्डर नहीं ले रहे।</p>
      <form novalidate>
        <div class="gs-form-field">
          <label for="pilot-pickup-pin">पिन कोड</label>
          <input class="gs-field" id="pilot-pickup-pin" name="pincode" inputmode="numeric"
            autocomplete="postal-code" maxlength="6" aria-describedby="pilot-pickup-status" required>
        </div>
        <button class="gs-action primary" type="submit">क्षेत्र की जाँच करें</button>
      </form>
      <p id="pilot-pickup-status" role="status"></p>
      <ul data-pilot-pickup-results hidden>
        <li>शहर फ़्रेंचाइज़ पिकअप · <strong data-city></strong></li>
        <li>गाँव साथी सामान पिकअप · <strong data-village></strong></li>
      </ul>
      ${cityStockInterestMarkup()}
      <a href="#/browse/village-origin">कैटलॉग देखें</a>
    </section>
  </div>`;
}

export function mountPilotPickupAvailability(panel) {
  if (!panel || !pilotPickupEnabled()) return;
  const form = panel.querySelector("form");
  const pincode = form.elements.pincode;
  const submit = form.querySelector("button");
  const status = panel.querySelector("[role=status]");
  const results = panel.querySelector("[data-pilot-pickup-results]");
  const stockInterest = mountCityStockInterest(panel.querySelector("[data-city-stock-interest]"));
  const label = available => available ? "परीक्षण में पात्र" : "इस पिन कोड में अभी ऑर्डर नहीं ले रहे";
  let version = 0;

  function setWaiting(waiting) {
    if (waiting) submit.setAttribute("aria-disabled","true");
    else submit.removeAttribute("aria-disabled");
  }

  pincode.addEventListener("input", () => {
    version++;
    stockInterest?.clear();
    setWaiting(false);
    pincode.removeAttribute("aria-invalid");
    results.hidden = true;
    status.textContent = "";
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.getAttribute("aria-disabled") === "true") return;
    const pin = normalizePickupPincode(pincode.value);
    if (!pin) {
      pincode.setAttribute("aria-invalid","true");
      status.textContent = "छह अंकों का सही पिन कोड डालें।";
      pincode.focus();
      return;
    }
    const request = ++version;
    stockInterest?.clear();
    results.hidden = true;
    setWaiting(true);
    status.textContent = "क्षेत्र की जाँच हो रही है।";
    try {
      const response = await callFixtureRpc(flag,"__franchise_pickup_fixture__","check_pilot_pickup_availability",{p_pincode:pin});
      if (!panel.isConnected || version !== request) return;
      if (response?.pincode !== pin || response.orders_open !== false ||
          typeof response.city_pickup !== "boolean" || typeof response.village_supplies !== "boolean") {
        throw new Error("Invalid pilot availability");
      }
      results.querySelector("[data-city]").textContent = label(response.city_pickup);
      results.querySelector("[data-village]").textContent = label(response.village_supplies);
      results.hidden = false;
      status.textContent = "इस पिन कोड की परीक्षण जाँच पूरी हुई।";
      void stockInterest?.review(pin);
    } catch {
      if (panel.isConnected && version === request) status.textContent = "अभी उपलब्धता की पुष्टि नहीं हो पाई। फिर कोशिश करें।";
    } finally {
      if (panel.isConnected && version === request) setWaiting(false);
    }
  });
}
