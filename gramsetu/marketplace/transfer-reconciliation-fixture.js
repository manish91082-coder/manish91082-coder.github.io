import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const fixtureFlag = "gs_transfer_reconciliation";
const pageSize = 50;
const directions = { INBOUND: "आया", OUTBOUND: "भेजा" };
const statuses = {
  IN_TRANSIT: "रास्ते में", RECEIVED: "पूरा मिला", QUARANTINED: "जाँच के लिए अलग",
  SHORT: "कम मिला", MISSING: "नहीं मिला"
};
const dispatchTime = new Intl.DateTimeFormat("hi-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata"
});

export function transferReconciliationFixtureEnabled() {
  return fixtureEnabled(fixtureFlag);
}

export function mountTransferReconciliationFixture(host) {
  const rpc = (name, args = {}) => callFixtureRpc(fixtureFlag, "__transfer_reconciliation_fixture__", name, args);
  host.classList.add("gs-card", "gs-assisted-request");
  host.innerHTML = `
    <h3>भेजे और मिले माल का मिलान</h3>
    <p class="gs-form-note">स्थानीय परीक्षण के आँकड़े। इस स्क्रीन से स्टॉक या भुगतान नहीं बदलते।</p>
    <p role="status"></p>
    <form hidden>
      <div class="gs-form-grid">
        <div class="gs-form-field"><label for="gs-transfer-site">अपना केंद्र</label><select id="gs-transfer-site" required></select></div>
        <div class="gs-form-field"><label for="gs-transfer-day">भेजने की तारीख</label><input id="gs-transfer-day" type="date" required></div>
      </div>
      <button class="gs-action" type="submit">मिलान देखें</button>
    </form>
    <ul data-gs-transfer-rows></ul>
    <button class="gs-action" type="button" data-gs-transfer-next hidden>अगले रिकॉर्ड देखें</button>`;
  const form = host.querySelector("form");
  const site = form.querySelector("select");
  const date = form.querySelector("input");
  const status = host.querySelector("[role='status']");
  const results = host.querySelector("ul");
  const next = host.querySelector("[data-gs-transfer-next]");
  let requestNumber = 0;
  let cursor = null;

  function clearRows() {
    requestNumber += 1;
    results.replaceChildren();
    cursor = null;
    next.hidden = true;
  }

  function describeFailure(error) {
    status.textContent = error.status === 401 || error.status === 403
      ? "इस खाते को केंद्र का मिलान देखने की अनुमति नहीं है।"
      : "मिलान अभी उपलब्ध नहीं है। फिर कोशिश करें।";
  }

  function createRow(row) {
    const { transfer_id, product_sku_id, dispatched_at, direction, receipt_status, dispatched_quantity, received_quantity,
      quarantined_at_receipt_quantity, missing_quantity, in_transit_quantity } = row;
    const quantities = [dispatched_quantity, received_quantity, quarantined_at_receipt_quantity,
      missing_quantity, in_transit_quantity];
    if (typeof transfer_id !== "string" || typeof product_sku_id !== "string" ||
        typeof dispatched_at !== "string" || !Number.isFinite(Date.parse(dispatched_at)) ||
        !Object.hasOwn(directions, direction) ||
        !Object.hasOwn(statuses, receipt_status) || quantities.some(value =>
          !["number", "string"].includes(typeof value) || String(value).trim() === "" ||
          !Number.isFinite(Number(value)) || Number(value) < 0)) {
      throw new Error("Invalid reconciliation response");
    }
    const item = document.createElement("li");
    item.textContent = `${transfer_id} · SKU ${product_sku_id} · ${dispatchTime.format(new Date(dispatched_at))} · ` +
      `${directions[direction]} · ${statuses[receipt_status]} · रवाना ${dispatched_quantity} · मिला ${received_quantity} · ` +
      `प्राप्ति पर अलग ${quarantined_at_receipt_quantity} · गायब ${missing_quantity} · रास्ते में ${in_transit_quantity}`;
    return item;
  }

  form.addEventListener("input", () => {
    clearRows();
    status.textContent = "चुने हुए केंद्र और तारीख का मिलान देखें।";
  });
  async function load(nextPage = false) {
    if (!nextPage) clearRows();
    const current = ++requestNumber;
    const parameters = { p_location_id: site.value, p_dispatch_day: date.value, p_limit: pageSize };
    if (nextPage) Object.assign(parameters, cursor);
    next.hidden = true;
    status.textContent = "मिलान लोड हो रहा है…";
    try {
      const rows = await rpc("read_inventory_transfer_reconciliation", parameters);
      if (!host.isConnected || current !== requestNumber) return;
      if (!Array.isArray(rows) || rows.length > pageSize) throw new Error("Invalid reconciliation response");
      const items = rows.map(createRow);
      if (rows.length === pageSize) {
        const last = rows.at(-1);
        cursor = { p_before_dispatched_at: last.dispatched_at, p_before_transfer_id: last.transfer_id };
      } else {
        cursor = null;
      }
      results.append(...items);
      next.hidden = cursor === null;
      status.textContent = results.childElementCount ? "चुनी हुई तारीख का मिलान तैयार है।" : "इस तारीख पर कोई माल रवाना नहीं हुआ।";
    } catch (error) {
      if (host.isConnected && current === requestNumber) {
        if (error.status === 401 || error.status === 403) clearRows();
        else next.hidden = cursor === null;
        describeFailure(error);
      }
    }
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    load();
  });
  next.addEventListener("click", () => { if (cursor) load(true); });

  status.textContent = "आपके परीक्षण केंद्र लोड हो रहे हैं…";
  rpc("list_assigned_reconciliation_sites").then(sites => {
    if (!host.isConnected) return;
    if (!Array.isArray(sites) || sites.some(item =>
      typeof item?.location_id !== "string" || typeof item.location_name !== "string")) {
      throw new Error("Invalid site list");
    }
    site.replaceChildren(...sites.map(item => new Option(item.location_name, item.location_id)));
    form.hidden = sites.length === 0;
    status.textContent = sites.length ? "केंद्र और तारीख चुनें।" : "इस खाते को कोई परीक्षण केंद्र नहीं सौंपा गया है।";
  }).catch(error => {
    if (host.isConnected) describeFailure(error);
  });
}
