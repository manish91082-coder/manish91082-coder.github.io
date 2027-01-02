import { areHostedGaonCollectiveQuotesEnabled, isHostedGaonEnabled } from "./backend.js";
import { callGaonSuppliesRpc } from "./gaon-supplies-transport.js";
import { fixtureEnabled } from "./fixture-api.js";

const flag = "gs_gaon_collective_quotes";
const route = "__gaon_collective_quotes_fixture__";
const money = new Intl.NumberFormat("hi-IN", {style:"currency",currency:"INR"});
const schedule = new Intl.DateTimeFormat("hi-IN", {dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"});
const items = {"school-notebooks":"स्कूल की कॉपियाँ","cleaning-brush":"सफाई का ब्रश","cloth-bag":"कपड़े का थैला"};
const labels = {OFFERED:"आपकी मंज़ूरी बाकी है",ACCEPTED:"आपकी मंज़ूरी दर्ज है",EXPIRED:"भाव की वैधता खत्म हो गई",UNAVAILABLE:"यह भाव अभी उपलब्ध नहीं है"};

export function gaonCollectiveQuotesEnabled(role, tab) {
  const routeMatches = (role === "partner" && tab === "tasks") || (role === "customer" && tab === "support");
  return routeMatches && (isHostedGaonEnabled() ? areHostedGaonCollectiveQuotesEnabled() : fixtureEnabled(flag));
}

function rpc(name, args) {
  return callGaonSuppliesRpc(flag,route,name,args);
}

function timeInIndia(value) {
  return new Date(value + "+05:30").toISOString();
}

export function mountGaonCollectiveQuotes(host, role) {
  const centre = role === "partner";
  host.dataset.collectiveRole = role;
  host.innerHTML = `
    <h3>गाँव साथी · सामूहिक माँग का लिखित भाव</h3>
    <p>यहाँ केवल भाव और अलग-अलग मंज़ूरी दर्ज होती है। इससे ऑर्डर, स्टॉक की बुकिंग या भुगतान शुरू नहीं होता।</p>
    <a class="gs-action" href="#/apply/producer">परीक्षण खाते में साइन इन करें</a>
    <button type="button" class="gs-action" data-collective-refresh>भाव फिर देखें</button>
    <p role="status"></p><div data-collective-content></div>`;
  const status = host.querySelector("[role=status]");
  const content = host.querySelector("[data-collective-content]");
  const refresh = host.querySelector("[data-collective-refresh]");
  let busy = false;
  let expiry;

  async function run(action, message = "") {
    if (busy) return;
    busy = true;
    refresh.setAttribute("aria-disabled", "true");
    status.textContent = "लिखित भाव जाँच रहे हैं…";
    try {
      if (action) await action();
      await load();
      status.textContent = message;
    } catch (error) {
      if (action) {
        try { await load(); } catch { content.replaceChildren(); }
      } else {
        content.replaceChildren();
      }
      status.textContent = error?.code === "22023"
        ? "भाव या समय बदल गया है। नई जानकारी देखकर फिर पुष्टि करें।"
        : "भाव उपलब्ध नहीं है। खाते और केंद्र की अनुमति जाँचकर फिर देखें।";
    } finally {
      busy = false;
      refresh.removeAttribute("aria-disabled");
    }
  }

  async function load() {
    clearTimeout(expiry);
    content.replaceChildren();
    const session = await rpc("session");
    if (!host.isConnected) return;
    if (!session?.user_id) {
      content.textContent = "अपना लिखित भाव देखने के लिए साइन इन करें।";
      return;
    }
    if (centre) {
      const inputs = await rpc("list_gaon_collective_centre_inputs");
      if (host.isConnected) renderCentre(inputs);
      return;
    }
    const quotes = await rpc("list_my_gaon_collective_quotes");
    if (host.isConnected) renderFarmer(quotes);
  }

  function renderCentre({drafts,suppliers,quotes}) {
    if (drafts.length < 2 || !suppliers.length) {
      content.textContent = "एक ही केंद्र और सामान की दो मंज़ूर माँगें और एक सत्यापित सप्लायर चाहिए।";
      return;
    }
    content.innerHTML = `
      <form class="gs-form" data-collective-form>
        <label for="gaon-collective-draftA">पहली माँग</label><select id="gaon-collective-draftA" name="draftA" required></select>
        <label>पहली माँग का पूरा भाव (₹)<input name="totalA" type="number" min="0.01" max="21474836.47" step="0.01" required></label>
        <label>पहली माँग का पिकअप (IST)<input name="pickupA" type="datetime-local" required></label>
        <label for="gaon-collective-draftB">दूसरी माँग</label><select id="gaon-collective-draftB" name="draftB" required></select>
        <label>दूसरी माँग का पूरा भाव (₹)<input name="totalB" type="number" min="0.01" max="21474836.47" step="0.01" required></label>
        <label>दूसरी माँग का पिकअप (IST)<input name="pickupB" type="datetime-local" required></label>
        <label for="gaon-collective-supplier">सत्यापित सप्लायर</label><select id="gaon-collective-supplier" name="supplier" required></select>
        <label>सप्लायर के लिखित भाव का संदर्भ<input name="reference" maxlength="120" required></label>
        <label>भाव कब तक मान्य है (IST)<input name="validUntil" type="datetime-local" required></label>
        <button class="gs-action primary" type="submit">लिखित भाव दर्ज करें</button>
      </form>`;
    const form = content.querySelector("form");
    for (const name of ["draftA","draftB"]) {
      const select = form.elements.namedItem(name);
      select.add(new Option("माँग चुनें",""));
      for (const draft of drafts) {
        select.add(new Option(`${items[draft.item_code] ?? "सामान"} · ${draft.quantity} · ${draft.pickup_site} · ${draft.id.slice(0,8)}`,draft.id));
      }
    }
    const supplier = form.elements.namedItem("supplier");
    supplier.add(new Option("सप्लायर चुनें",""));
    for (const row of suppliers) supplier.add(new Option(row.legal_name || row.id.slice(0,8),row.id));
    form.addEventListener("submit",event => {
      event.preventDefault();
      if (busy) return;
      const data = new FormData(form);
      const demands = ["A","B"].map(key => ({
        id:data.get("draft" + key),
        total:Math.round(Number(data.get("total" + key)) * 100),
        pickup:timeInIndia(data.get("pickup" + key))
      })).sort((left,right) => left.id.localeCompare(right.id));
      const [a,b] = demands;
      if (a.id === b.id) {
        status.textContent = "दो अलग माँगें चुनें।";
        return;
      }
      const previous = quotes.find(row => row.draft_a === a.id && row.draft_b === b.id);
      const button = form.querySelector("button[type=submit]");
      button.disabled = true;
      void run(() => rpc("write_gaon_collective_quote",{
        p_draft_a:a.id,p_draft_b:b.id,p_previous_quote:previous?.id ?? null,
        p_supplier:data.get("supplier"),p_written_reference:data.get("reference"),
        p_total_a:a.total,p_total_b:b.total,p_pickup_a:a.pickup,p_pickup_b:b.pickup,
        p_valid_until:timeInIndia(data.get("validUntil"))
      }),"लिखित भाव दर्ज हुआ। दोनों किसान अपने भाव की अलग पुष्टि करेंगे।");
    });
  }

  function renderFarmer(quotes) {
    if (!quotes.length) content.textContent = "आपके लिए अभी कोई लिखित भाव नहीं है।";
    let nextExpiry = Infinity;
    for (const quote of quotes) {
      const row = document.createElement("section");
      row.className = "gs-card";
      const title = document.createElement("h4");
      title.textContent = items[quote.item_code] ?? "सामान";
      const details = document.createElement("p");
      details.textContent = `मात्रा ${quote.quantity} · पूरा भाव ${money.format(quote.total_minor / 100)} · पिकअप ${quote.pickup_site} · ${schedule.format(new Date(quote.pickup_at))} IST · मान्य ${schedule.format(new Date(quote.valid_until))} IST तक`;
      const state = document.createElement("p");
      const until = Date.parse(quote.valid_until);
      const effective = until <= Date.now() ? "EXPIRED" : quote.status;
      state.textContent = labels[effective] ?? labels.UNAVAILABLE;
      row.append(title,details,state);
      if (effective === "OFFERED") {
        const confirm = document.createElement("button");
        confirm.type = "button";
        confirm.className = "gs-action primary";
        confirm.textContent = "अपने भाव और पिकअप की पुष्टि करें";
        confirm.addEventListener("click",() => {
          if (busy) return;
          confirm.disabled = true;
          void run(() => rpc("accept_my_gaon_collective_quote",{
            p_quote_id:quote.quote_id,p_draft_id:quote.draft_id,p_total_minor:quote.total_minor,
            p_pickup_at:quote.pickup_at,p_valid_until:quote.valid_until
          }),"आपकी मंज़ूरी दर्ज हुई।");
        });
        row.append(confirm);
      }
      if (effective === "OFFERED" || effective === "ACCEPTED") nextExpiry = Math.min(nextExpiry,until);
      content.append(row);
    }
    if (Number.isFinite(nextExpiry)) {
      expiry = setTimeout(() => {
        if (host.isConnected) void run();
      },Math.min(2_147_483_647,Math.max(0,nextExpiry - Date.now())));
    }
  }

  refresh.addEventListener("click",() => void run());
  void run();
}
