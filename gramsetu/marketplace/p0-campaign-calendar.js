import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const flag = "gs_campaign_calendar";
const calendars = new Map([["FESTIVAL","त्योहार"],["WEEKEND","वीकेंड"],["MONTHLY","मासिक"],["CLEARANCE","सालाना क्लियरेंस"]]);
const states = new Map([["ACTIVE","परीक्षण में पात्र"],["UPCOMING","शुरू होने का समय बाकी"],
  ["ENDED","समाप्त"],["STOPPED","रुका हुआ"]]);
const reasons = new Map([["REVIEW","मंज़ूरी बाकी"],["TERMS","ऑफ़र की शर्तें बदल गईं"],
  ["FUNDING","विक्रेता के हिस्से की मंज़ूरी चाहिए"],["BUDGET","परीक्षण बजट कम है"],["LOT","पात्र बैच उपलब्ध नहीं है"]]);
const time = new Intl.DateTimeFormat("hi-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"});
const money = new Intl.NumberFormat("hi-IN",{style:"currency",currency:"INR"});
const amount = minor => money.format(minor/100);

export const campaignCalendarEnabled = path => fixtureEnabled(flag) && path==="/workspace/ops/orders";

export function renderCampaignCalendar() {
  return `<section class="gs-card" data-campaign-calendar aria-labelledby="campaign-calendar-heading">
    <h2 id="campaign-calendar-heading">परीक्षण अभियान कैलेंडर</h2>
    <button type="button" class="gs-action primary">अभियान की स्थिति देखें</button>
    <p role="status"></p><div class="gs-grid two" data-calendar-entries></div>
  </section><section class="gs-card" data-campaign-outcomes aria-labelledby="campaign-outcome-heading">
    <h2 id="campaign-outcome-heading">परीक्षण अभियानों के नतीजे</h2>
    <button type="button" class="gs-action primary">लक्ष्य और नतीजे देखें</button>
    <p role="status"></p><ul data-campaign-outcome-list></ul>
  </section>`;
}

function validCampaign(entry) {
  return calendars.has(entry?.calendar) && states.has(entry.status) && typeof entry.title==="string" &&
    (entry.reason===null || reasons.has(entry.reason)) &&
    Number.isFinite(Date.parse(entry.starts_at)) && Date.parse(entry.starts_at)<Date.parse(entry.ends_at) &&
    [entry.discount_minor,entry.budget_remaining_minor,entry.seller_contribution_minor]
      .every(minor=>Number.isSafeInteger(minor) && minor>=0) && entry.seller_contribution_minor<=entry.discount_minor;
}

export function mountCampaignCalendar(panel) {
  if (!panel) return;
  const button = panel.querySelector("button");
  const status = panel.querySelector("[role=status]");
  const results = panel.querySelector("[data-calendar-entries]");
  button.addEventListener("click",async()=>{
    button.disabled = true;
    results.replaceChildren();
    status.textContent = "मंज़ूर नियमों से स्थिति जाँच रहे हैं।";
    try {
      const campaigns = await callFixtureRpc(flag,"__franchise_pickup_fixture__","list_franchise_p0_test_campaigns",{});
      if (!panel.isConnected) return;
      if (!Array.isArray(campaigns) || campaigns.length>40 || !campaigns.every(validCampaign)) throw new Error("Invalid campaign calendar");
      for (const [key,label] of calendars) {
        const section = document.createElement("section");
        section.className = "gs-card";
        const title = document.createElement("h3");
        title.textContent = label;
        const list = document.createElement("ul");
        for (const entry of campaigns.filter(entry=>entry.calendar===key)) {
          const item = document.createElement("li");
          const schedule = time.formatRange(new Date(entry.starts_at),new Date(entry.ends_at));
          item.textContent = `${entry.title} · ${schedule} · ${states.get(entry.status)}${entry.reason ? `: ${reasons.get(entry.reason)}` : ""}। `+
            `छूट ${amount(entry.discount_minor)} · GramSetu ${amount(entry.discount_minor-entry.seller_contribution_minor)} · `+
            `विक्रेता ${amount(entry.seller_contribution_minor)} · बाकी परीक्षण बजट ${amount(entry.budget_remaining_minor)}।`;
          list.append(item);
        }
        if (list.children.length) section.append(title,list);
        else {
          const empty = document.createElement("p");
          empty.textContent = "इस कैलेंडर में कोई परीक्षण अभियान नहीं है।";
          section.append(title,empty);
        }
        results.append(section);
      }
      status.textContent = "परीक्षण अभियानों की अभी की स्थिति।";
    } catch (error) {
      if (panel.isConnected) status.textContent = [401,403].includes(error.status) ?
        "परीक्षण कैलेंडर के लिए संचालन की अनुमति चाहिए।" : "परीक्षण कैलेंडर नहीं खुला।";
    } finally {
      if (panel.isConnected) button.disabled = false;
    }
  });
}

const metrics = new Map([["REPEAT_BUYERS","दोबारा खरीदने वाले ग्राहक"],["NEW_BUYERS","पहली बार खरीदने वाले ग्राहक"],
  ["SAFE_UNITS_ROTATED","सुरक्षित तरीके से निकाली गई इकाइयाँ"],["SUCCESSFUL_QUOTES","सफल कोटेशन"]]);
const outcomeStates = new Map([["TARGET_MET","लक्ष्य और सुरक्षा जाँच पूरी"],["TARGET_BELOW","लक्ष्य से कम"],
  ["IN_PROGRESS","अभियान अवधि बाकी"],["EVIDENCE_MISSING","साक्ष्य अधूरे"],
  ["SAFETY_BLOCKED","सुरक्षा या हिसाब की जाँच में रुका"],["PLAN_CHANGED","तय शर्तें बदल गईं"],
  ["PLAN_WITHDRAWN","मंज़ूरी उपलब्ध नहीं है"]]);
const outcomeChecks = new Map([["PRICE","दाम"],["FEES","शुल्क"],["FOOD","खाद्य सुरक्षा"],
  ["COMPLAINTS","शिकायतें"],["SELLER_ACCOUNTING","विक्रेता का हिसाब"]]);

export function mountCampaignOutcomes(panel) {
  if (!panel) return;
  const button = panel.querySelector("button");
  const status = panel.querySelector("[role=status]");
  const list = panel.querySelector("[data-campaign-outcome-list]");
  button.addEventListener("click",async()=>{
    button.disabled = true;
    list.replaceChildren();
    status.textContent = "परीक्षण लक्ष्यों और रिकॉर्ड की जाँच कर रहे हैं।";
    try {
      const result = await callFixtureRpc(flag,"__franchise_pickup_fixture__","list_ops_test_campaign_outcomes",{});
      if (!panel.isConnected) return;
      if (!Array.isArray(result) || result.length>40 || !result.every(entry=>typeof entry?.title==="string" &&
          metrics.has(entry.metric) && outcomeStates.has(entry.status) && Number.isFinite(Date.parse(entry.approved_at)) &&
          Number.isSafeInteger(entry.target_count) && entry.target_count>0 &&
          (entry.actual_count===null || (Number.isSafeInteger(entry.actual_count) && entry.actual_count>=0)) &&
          Array.isArray(entry.failed_checks) && entry.failed_checks.every(check=>outcomeChecks.has(check)))) {
        throw new Error("Invalid campaign outcomes");
      }
      list.replaceChildren(...result.map(entry=>{
        const item = document.createElement("li");
        const failed = entry.failed_checks.map(check=>outcomeChecks.get(check)).join(", ");
        item.textContent = `${entry.title} · ${metrics.get(entry.metric)} · मंज़ूर लक्ष्य ${entry.target_count} · `+
          `मंज़ूरी ${time.format(new Date(entry.approved_at))} · दर्ज नतीजा ${entry.actual_count ?? "उपलब्ध नहीं"} · `+
          `${outcomeStates.get(entry.status)}${failed ? `। जाँच: ${failed}` : ""}।`;
        return item;
      }));
      status.textContent = result.length ? "दर्ज परीक्षण लक्ष्य और नतीजे।" : "अभी कोई परीक्षण लक्ष्य दर्ज नहीं है।";
    } catch (error) {
      if (panel.isConnected) status.textContent = [401,403].includes(error.status) ?
        "परीक्षण नतीजों के लिए संचालन की अनुमति चाहिए।" : "परीक्षण नतीजे नहीं खुले।";
    } finally {
      if (panel.isConnected) button.disabled = false;
    }
  });
}
