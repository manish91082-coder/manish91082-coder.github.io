import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const flag = "gs_demand_signals";
const opsOverview = ["/workspace/ops", "/workspace/ops/overview"];
const reasons = new Map([
  ["STOCK", "सामान उपलब्ध नहीं था"],
  ["PICKUP", "पिकअप समय नहीं मिला"],
  ["SERVICE", "सेवा उपलब्ध नहीं थी"]
]);
const bands = new Set(["5–9", "10–19", "20+"]);
const dateFormat = new Intl.DateTimeFormat("hi-IN",{dateStyle:"medium",timeZone:"UTC"});
const isDate = value => typeof value==="string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));

export function validDemandSummary(data) {
  return isDate(data?.week_start) && isDate(data.week_end) && Array.isArray(data.signals) && data.signals.every(group=>
    typeof group?.district==="string" && reasons.has(group.reason) && bands.has(group.band));
}

export function formatDemandSignal(group) {
  return `${group.district} · ${reasons.get(group.reason)} · ${group.band} परिवारों के संकेत`;
}

export function formatDemandPeriod(data) {
  return dateFormat.formatRange(new Date(data.week_start),new Date(data.week_end));
}

export function demandSignalsEnabled(path) {
  return fixtureEnabled(flag) && opsOverview.includes(path);
}

export function renderDemandSignals() {
  return `<section class="gs-card" data-demand-signals aria-labelledby="demand-signals-heading">
    <h2 id="demand-signals-heading">अधूरी माँग के परीक्षण संकेत</h2>
    <p>पिछले पूरे हफ़्ते में सामान, पिकअप या सेवा न मिलने के संकेत। ये बिक्री या पक्के ऑर्डर नहीं हैं।</p>
    <button type="button" class="gs-action primary">मेरे संचालन क्षेत्र के संकेत देखें</button>
    <p role="status"></p>
    <ul data-demand-signal-groups></ul>
  </section>`;
}

export function mountDemandSignals(panel) {
  if (!panel) return;
  const button = panel.querySelector("button");
  const status = panel.querySelector("[role=status]");
  const results = panel.querySelector("[data-demand-signal-groups]");

  button.addEventListener("click",async()=>{
    button.disabled = true;
    results.replaceChildren();
    status.textContent = "परीक्षण संकेत देख रहे हैं।";
    try {
      const data = await callFixtureRpc(flag,"__franchise_pickup_fixture__","list_ops_test_demand_signals",{});
      if (!panel.isConnected) return;
      if (!validDemandSummary(data)) {
        throw new Error("Invalid demand signal summary");
      }
      const period = formatDemandPeriod(data);
      results.replaceChildren(...data.signals.map(group=>{
        const item = document.createElement("li");
        item.textContent = formatDemandSignal(group);
        return item;
      }));
      status.textContent = data.signals.length ? `${period} के परीक्षण संकेत।` : `${period} में दिखाने योग्य परीक्षण संकेत नहीं हैं।`;
    } catch (error) {
      if (panel.isConnected) status.textContent = [401,403].includes(error.status) ?
        "इन संकेतों के लिए संचालन की अनुमति चाहिए।" : "परीक्षण संकेत नहीं खुले। फिर कोशिश करें।";
    } finally {
      if (panel.isConnected) button.disabled = false;
    }
  });
}
