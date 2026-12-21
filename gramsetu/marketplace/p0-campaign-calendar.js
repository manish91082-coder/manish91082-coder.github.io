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
