import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const flag = "gs_pickup_finance";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const direction = { CITY_FRANCHISE:"शहर फ़्रेंचाइज़ी", GAON_SAATHI:"गाँव साथी" };
const state = {
  MATCHED:"हिसाब मिला", NO_PAYMENT_ATTEMPT:"भुगतान शुरू नहीं हुआ", PENDING_CAPTURE:"रकम दर्ज होने का इंतज़ार",
  CAPTURE_REVIEW:"भुगतान की जाँच चाहिए", MISSING_STATEMENT:"स्टेटमेंट नहीं मिला",
  CURRENCY_MISMATCH:"मुद्रा अलग है", AMOUNT_MISMATCH:"रकम नहीं मिली",
  UNJOURNALED_REFUND:"वापसी की रकम खाते में दर्ज नहीं है", STALE_REFUND_ACTIVITY:"नई वापसी के बाद स्टेटमेंट पुराना है"
};
const money = new Intl.NumberFormat("hi-IN", { style:"currency", currency:"INR" });
const time = new Intl.DateTimeFormat("hi-IN", {
  timeZone:"Asia/Kolkata", dateStyle:"medium", timeStyle:"short"
});

export function pickupFinanceFixtureEnabled(role, tab) {
  return role === "ops" && tab === "finance" && fixtureEnabled(flag);
}

function formatAmount(minor, currency = "INR") {
  if (minor === null) return "दर्ज नहीं";
  if (currency === "INR") return money.format(minor / 100);
  const formatter = new Intl.NumberFormat("hi-IN", { style:"currency", currency });
  return formatter.format(minor / (10 ** formatter.resolvedOptions().maximumFractionDigits));
}

export function mountPickupFinanceFixture(panel) {
  panel.innerHTML = `
    <h3>परीक्षण भुगतान का मिलान</h3>
    <label>ऑर्डर की दिशा
      <select><option value="">दोनों दिशाएँ</option><option value="CITY_FRANCHISE">शहर फ़्रेंचाइज़ी</option>
        <option value="GAON_SAATHI">गाँव साथी</option></select>
    </label>
    <button class="gs-action" type="button">हिसाब फिर देखें</button>
    <p role="status"></p>
    <div data-pickup-finance-entries></div>`;
  const status = panel.querySelector("[role=status]");
  const select = panel.querySelector("select");
  const refresh = panel.querySelector("button");
  const list = panel.querySelector("[data-pickup-finance-entries]");
  let request = 0;

  async function load() {
    const current = ++request;
    const scope = select.value || null;
    list.replaceChildren();
    status.textContent = "हिसाब देखा जा रहा है।";
    try {
      const rows = await callFixtureRpc(flag,"__pickup_finance_fixture__","list_sandbox_pickup_finance_review", {
        p_direction:scope,p_limit:10
      });
      if (!panel.isConnected || current !== request) return;
      if (!Array.isArray(rows) || rows.length > 10 || rows.some(row => !validRow(row,scope))) {
        throw new Error("Invalid reconciliation data");
      }
      list.replaceChildren(...rows.map(makeCard));
      status.textContent = rows.length ? "परीक्षण हिसाब खुला।" : "इस दिशा में कोई परीक्षण हिसाब नहीं मिला।";
    } catch (error) {
      if (!panel.isConnected || current !== request) return;
      status.textContent = error.status === 401 || error.status === 403
        ? "इस हिसाब को देखने के लिए फ़ाइनेंस की अनुमति चाहिए।" : "हिसाब नहीं खुला। फिर कोशिश करें।";
    }
  }

  function validRow(row, scope) {
    return uuid.test(row?.order_id) && Object.hasOwn(direction,row.direction) && (!scope || row.direction === scope) &&
      row.currency === "INR" && Object.hasOwn(state,row.reconciliation_status) &&
      (row.statement_currency === null || /^[A-Z]{3}$/.test(row.statement_currency)) &&
      (row.statement_cutoff === null || (typeof row.statement_cutoff === "string" && Number.isFinite(Date.parse(row.statement_cutoff)))) &&
      ["captured_minor","refunded_minor","ledger_net_minor","statement_net_minor"].every(
        key => row[key] === null || Number.isSafeInteger(row[key])
      ) && row.refunded_minor >= 0 && (row.captured_minor === null || row.captured_minor >= row.refunded_minor) &&
      row.ledger_net_minor === (row.captured_minor === null ? null : row.captured_minor - row.refunded_minor) &&
      (row.statement_net_minor === null) === (row.statement_currency === null);
  }

  function makeCard(row) {
    const card = document.createElement("section");
    const title = document.createElement("h4");
    title.textContent = direction[row.direction];
    const details = document.createElement("dl");
    for (const [label,value] of [
      ["ऑर्डर कोड",row.order_id],["मिलान की स्थिति",state[row.reconciliation_status]],
      ["दर्ज भुगतान",formatAmount(row.captured_minor)],["लौटाई रकम",formatAmount(row.refunded_minor)],
      ["खाते में शेष रकम",formatAmount(row.ledger_net_minor)],
      ["स्टेटमेंट की रकम",formatAmount(row.statement_net_minor,row.statement_currency)],
      ["स्टेटमेंट का समय",row.statement_cutoff ? time.format(new Date(row.statement_cutoff)) : "दर्ज नहीं"]
    ]) {
      const key = document.createElement("dt");
      const valueNode = document.createElement("dd");
      key.textContent = label;
      valueNode.textContent = value;
      details.append(key,valueNode);
    }
    card.append(title,details);
    return card;
  }

  select.addEventListener("change", load);
  refresh.addEventListener("click", load);
  load();
}
