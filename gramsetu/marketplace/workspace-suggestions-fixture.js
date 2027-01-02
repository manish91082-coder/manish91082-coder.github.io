import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";
import { formatDemandPeriod, formatDemandSignal, validDemandSummary } from "./demand-signals-fixture.js";

const flag = "gs_workspace_suggestions";
const time = new Intl.DateTimeFormat("hi-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"});
const counts = (...values) => values.every(value=>Number.isSafeInteger(value) && value>=0);

export const workspaceSuggestionsEnabled = path => fixtureEnabled(flag) &&
  ["/workspace/seller/overview","/workspace/ops/ai"].includes(path);

export function renderWorkspaceSuggestions(seller) {
  return `<section class="gs-card" data-workspace-suggestions aria-labelledby="workspace-suggestion-title">
    <h2 id="workspace-suggestion-title">${seller ? "विक्रेता" : "संचालन"} के परीक्षण सुझाव</h2>
    <button type="button" class="gs-action primary">रिकॉर्ड से सुझाव देखें</button>
    <p role="status"></p><div data-suggestion-results></div>
  </section>`;
}

function list(title,entries) {
  const section = document.createElement("section");
  section.className = "gs-card";
  const heading = document.createElement("h3");
  heading.textContent = title;
  const items = document.createElement("ul");
  for (const entry of entries) {
    const item = document.createElement("li");
    item.textContent = entry;
    items.append(item);
  }
  section.append(heading,items);
  return section;
}

function sellerSuggestions(data) {
  if (!Array.isArray(data.sellers) || !data.sellers.every(row=>typeof row?.seller==="string" &&
      row.basis==="RECORDED_TEST_DATA" && counts(row.listed,row.low_stock,row.stock_unknown,row.awaiting,row.delivered))) {
    throw new Error("Invalid seller suggestions");
  }
  return data.sellers.map(row=>list(row.seller,[
    row.listed ? `तीन से कम इकाई वाला स्टॉक: ${row.low_stock} उत्पाद। स्टॉक का रिकॉर्ड गायब: ${row.stock_unknown} उत्पाद।` :
      "बिक्री के लिए दर्ज उत्पाद नहीं मिले। स्टॉक पर सुझाव देने के लिए जानकारी कम है।",
    `कार्रवाई के लिए देखें: ${row.awaiting} ऑर्डर अभी बनाए गए हैं या भुगतान की प्रतीक्षा में हैं।`,
    `पिछले 30 दिनों में बनाए गए ऑर्डरों में से ${row.delivered} डिलीवर हैं। रकम के मिलान की जानकारी यहाँ शामिल नहीं है।`
  ]));
}

function operationsSuggestions(data) {
  if (!validDemandSummary(data.demand) || !Array.isArray(data.districts) || !data.districts.every(row=>
      typeof row?.district==="string" && counts(row.open_slots) && (
        (row.basis==="NO_RECORDED_SLOTS" && row.open_slots===0 && row.remaining===null) ||
        (row.basis==="RECORDED_TEST_DATA" && row.open_slots>0 && counts(row.remaining))))) {
    throw new Error("Invalid Operations suggestions");
  }
  const capacity = data.districts.map(row=>row.basis==="NO_RECORDED_SLOTS" ?
    `${row.district} · अगले 24 घंटों के स्लॉट दर्ज नहीं हैं। क्षमता बताने के लिए जानकारी कम है।` :
    `${row.district} · ${row.open_slots} खुले पिकअप स्लॉट · ${row.remaining} जगह बाकी।${row.remaining===0 ? " क्षमता की समीक्षा करें।" : ""}`);
  const demand = data.demand.signals.map(formatDemandSignal);
  return [list("मेरे अधिकृत जिलों में पिकअप क्षमता",capacity),
    list(`अधूरी माँग के समूह-स्तर के संकेत · ${formatDemandPeriod(data.demand)}`,
      demand.length ? demand : ["इस अवधि में दिखाने योग्य परीक्षण संकेत नहीं हैं।"])];
}

export function mountWorkspaceSuggestions(panel,seller) {
  if (!panel) return;
  const button = panel.querySelector("button");
  const status = panel.querySelector("[role=status]");
  const results = panel.querySelector("[data-suggestion-results]");
  const rpc = seller ? "list_my_seller_test_suggestions" : "list_ops_test_workspace_suggestions";
  button.addEventListener("click",async()=>{
    button.disabled = true;
    results.replaceChildren();
    status.textContent = "परीक्षण रिकॉर्ड पढ़ रहे हैं।";
    try {
      const data = await callFixtureRpc(flag,"__franchise_pickup_fixture__",rpc,{});
      if (!panel.isConnected) return;
      if (!Number.isFinite(Date.parse(data?.observed_at))) throw new Error("No observation date");
      results.replaceChildren(...(seller ? sellerSuggestions(data) : operationsSuggestions(data)));
      status.textContent = `${time.format(new Date(data.observed_at))} के दर्ज परीक्षण रिकॉर्ड। इनसे कोई बदलाव या खर्च लागू नहीं हुआ।`;
    } catch (error) {
      if (panel.isConnected) status.textContent = [401,403].includes(error.status) ?
        "इन सुझावों के लिए इस खाते को अनुमति नहीं है।" : "परीक्षण सुझाव नहीं खुले।";
    } finally {
      if (panel.isConnected) button.disabled = false;
    }
  });
}
