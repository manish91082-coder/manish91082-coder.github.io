import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const flag = "gs_pickup_operations";
const directions = { CITY_FRANCHISE:"शहर फ़्रेंचाइज़ी", GAON_SAATHI:"गाँव साथी" };
const expiryFields = {
  expired_unpaid_orders_for_release_review:"समय बीता, बिना भुगतान",
  expired_orders_awaiting_payment_review:"समय बीता, भुगतान समीक्षा बाकी"
};
const fields = {
  submitted_orders:"दर्ज ऑर्डर",
  ready_for_pickup:"लेने के लिए तैयार",
  dispatched_orders:"सामान सौंपा गया",
  orders_with_held_returns:"वापसी का सामान अलग रखा गया",
  orders_with_recalled_returns:"रिकॉल वाला वापसी का सामान",
  orders_with_expired_holds:"आरक्षण का समय बीता",
  ...expiryFields,
  pending_captures:"भुगतान दर्ज होने का इंतज़ार",
  missing_statements:"स्टेटमेंट नहीं मिला",
  statement_exceptions:"स्टेटमेंट की जाँच बाकी",
  matched_statements:"हिसाब मिला",
  open_finance_reviews:"फ़ाइनेंस समीक्षा खुली",
  verified_current_matches:"ताज़ा मिलान की पुष्टि"
};
const count = new Intl.NumberFormat("hi-IN");
const time = new Intl.DateTimeFormat("hi-IN", {
  timeZone:"Asia/Kolkata", dateStyle:"medium", timeStyle:"short"
});

export function pickupOperationsFixtureEnabled(role, tab) {
  return role === "ops" && tab === "overview" && fixtureEnabled(flag);
}

export function mountPickupOperationsFixture(panel) {
  panel.innerHTML = `
    <h3>पिकअप संचालन की परीक्षण स्थिति</h3>
    <button class="gs-action" type="button">स्थिति फिर देखें</button>
    <p role="status"></p>
    <div data-pickup-health></div>`;
  const button = panel.querySelector("button");
  const status = panel.querySelector("[role=status]");
  const health = panel.querySelector("[data-pickup-health]");

  async function load() {
    button.disabled = true;
    health.replaceChildren();
    status.textContent = "स्थिति जाँची जा रही है।";
    try {
      const response = await callFixtureRpc(flag,"__pickup_operations_fixture__","read_sandbox_pickup_operations_health",{});
      if (!panel.isConnected) return;
      const observed = new Date(response?.observed_at);
      if (!response?.observed_at || !Number.isFinite(observed.getTime()) || !validDirections(response.directions)) {
        throw new Error("Invalid Operations summary");
      }
      health.replaceChildren(...response.directions.map(makeCard));
      status.textContent = `स्थिति देखी गई · ${time.format(observed)} (भारत)`;
    } catch (error) {
      if (!panel.isConnected) return;
      status.textContent = error.status === 401 || error.status === 403
        ? "इस स्थिति को देखने के लिए संचालन की अनुमति चाहिए।" : "स्थिति नहीं खुली। फिर कोशिश करें।";
    } finally {
      button.disabled = false;
    }
  }

  function validDirections(rows) {
    return Array.isArray(rows) && rows.length === 2 && new Set(rows.map(row => row?.direction)).size === 2 &&
      rows.every(row => Object.hasOwn(directions,row?.direction) &&
        Object.keys(fields).every(key => Object.hasOwn(expiryFields,key) ||
          (Number.isSafeInteger(row[key]) && row[key] >= 0)) && validExpiryCounts(row));
  }

  function validExpiryCounts(row) {
    const values = Object.keys(expiryFields).map(key => row[key]);
    return values.every(value => value === undefined) ||
      (values.every(value => Number.isSafeInteger(value) && value >= 0) &&
        values[0] + values[1] <= row.orders_with_expired_holds);
  }

  function makeCard(row) {
    const card = document.createElement("section");
    const title = document.createElement("h4");
    title.textContent = directions[row.direction];
    const details = document.createElement("dl");
    for (const [key,label] of Object.entries(fields)) {
      if (row[key] === undefined) continue;
      const term = document.createElement("dt");
      const value = document.createElement("dd");
      term.textContent = label;
      value.textContent = count.format(row[key]);
      details.append(term,value);
    }
    card.append(title,details);
    return card;
  }

  button.addEventListener("click",load);
  load();
}
