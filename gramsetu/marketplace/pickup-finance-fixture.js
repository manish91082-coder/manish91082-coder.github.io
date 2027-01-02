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
  return role === "ops" && (tab === "finance" || tab === "audit") && fixtureEnabled(flag);
}

function formatAmount(minor, currency = "INR") {
  if (minor === null) return "दर्ज नहीं";
  if (currency === "INR") return money.format(minor / 100);
  const formatter = new Intl.NumberFormat("hi-IN", { style:"currency", currency });
  return formatter.format(minor / (10 ** formatter.resolvedOptions().maximumFractionDigits));
}

const reviewCaptions = {ACKNOWLEDGE_MISMATCH:"अंतर देखा गया", VERIFY_MATCH:"सुधरा मिलान जाँचा गया"};

function validAuditTimestamp(value) {
  if (typeof value !== "string") return false;
  // PostgreSQL timestamptz JSON has a complete date, time and zone, with up to six fractional digits.
  const parts = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/.exec(value);
  if (!parts || parts[0] !== value || parts[1].startsWith("0000")) return false;
  const day = new Date(parts[1] + "T00:00:00Z");
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0,10) === parts[1];
}

function mountReviewHistory(panel) {
  panel.innerHTML = `<h3>पिकअप मिलान की समीक्षा का इतिहास</h3>
    <p>फ़ाइनेंस भूमिका वाले परीक्षण खाते से दर्ज घटनाएँ देखें। सबसे नई घटना पहले दिखाई जाती है।</p>
    <form><label>परीक्षण ऑर्डर कोड <input name="order" required maxlength="36"></label>
    <button class="gs-action" type="submit">दर्ज घटनाएँ देखें</button></form>
    <p role="status"></p><ol></ol>`;
  const form = panel.querySelector("form"), input = form.elements.order;
  const status = panel.querySelector("[role=status]"), list = panel.querySelector("ol");
  let sequence = 0;
  function clear() { sequence++; list.replaceChildren(); status.textContent = ""; }
  input.addEventListener("input",clear);
  form.addEventListener("submit",async event => {
    event.preventDefault();
    clear();
    const id = input.value.trim(), request = sequence;
    if (!uuid.test(id)) { status.textContent = "सही परीक्षण ऑर्डर कोड भरें।"; input.focus(); return; }
    status.textContent = "दर्ज घटनाएँ देख रहे हैं…";
    try {
      const rows = await callFixtureRpc(flag,"__pickup_finance_fixture__","list_sandbox_pickup_finance_review_events",{p_order_id:id,p_limit:10});
      if (!panel.isConnected || request !== sequence) return;
      if (!Array.isArray(rows) || rows.length > 10 || !rows.every(row => row && typeof row.event_id === "string" && row.event_id.length === 36 && uuid.test(row.event_id) &&
          typeof row.action === "string" && Object.hasOwn(reviewCaptions,row.action) && validAuditTimestamp(row.recorded_at)) ||
          new Set(rows.map(row=>row.event_id.toLowerCase())).size !== rows.length) throw new Error("Invalid review history");
      list.replaceChildren(...rows.map(row=>{
        const item = document.createElement("li");
        item.textContent = reviewCaptions[row.action] + " · " + time.format(new Date(row.recorded_at));
        return item;
      }));
      status.textContent = rows.length ? "समीक्षा का इतिहास खुला।" : "इस परीक्षण ऑर्डर के लिए कोई समीक्षा घटना नहीं मिली।";
    } catch (error) {
      if (panel.isConnected && request === sequence) status.textContent = [401,403].includes(error.status)
        ? "इस इतिहास के लिए फ़ाइनेंस खाते से साइन इन करें।" : "समीक्षा का इतिहास उपलब्ध नहीं है।";
    }
  });
}

export function mountPickupFinanceFixture(panel) {
  if (panel.dataset.gsPickupFinance === "audit") {
    if (fixtureEnabled(flag)) mountReviewHistory(panel);
    return;
  }
  panel.innerHTML = `
    <h3>परीक्षण भुगतान का मिलान</h3>
    <label>ऑर्डर की दिशा
      <select><option value="">दोनों दिशाएँ</option><option value="CITY_FRANCHISE">शहर फ़्रेंचाइज़ी</option>
        <option value="GAON_SAATHI">गाँव साथी</option></select>
    </label>
    <button class="gs-action" type="button">हिसाब फिर देखें</button>
    <p role="status"></p>
    <div data-pickup-finance-entries></div>
    <form data-repair-finance-lookup>
      <h4>परीक्षण मरम्मत का हिसाब</h4>
      <label>मरम्मत बुकिंग कोड <input name="booking" type="text" required maxlength="36"></label>
      <button class="gs-action" type="submit">मरम्मत का हिसाब देखें</button>
      <p aria-live="polite"></p>
    </form>
    <form data-rental-finance-lookup>
      <h4>परीक्षण किराये का हिसाब</h4>
      <label>किराया बुकिंग कोड <input name="booking" type="text" required maxlength="36"></label>
      <button class="gs-action" type="submit">किराये का हिसाब देखें</button>
      <p aria-live="polite"></p>
    </form>`;
  const status = panel.querySelector("[role=status]");
  const select = panel.querySelector("select");
  const refresh = panel.querySelector("button");
  const list = panel.querySelector("[data-pickup-finance-entries]");
  let request = 0;
  const attempts = new Map();
  const rpc = (name,args) => callFixtureRpc(flag,"__pickup_finance_fixture__",name,args);

  async function load() {
    const current = ++request;
    const scope = select.value || null;
    list.replaceChildren();
    status.textContent = "हिसाब देखा जा रहा है।";
    try {
      const rows = await rpc("list_sandbox_pickup_finance_review", {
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
      (row.statement_net_minor === null) === (row.statement_currency === null) &&
      (row.reconciliation_status !== "MATCHED" ||
        (row.captured_minor !== null && row.statement_currency === row.currency &&
          row.statement_cutoff !== null && row.statement_net_minor === row.ledger_net_minor));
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
    addReview(card,row);
    return card;
  }

  function addReview(card,row) {
    const reveal = document.createElement("button");
    reveal.type = "button";
    reveal.className = "gs-action";
    reveal.textContent = "मिलान समीक्षा देखें";
    const review = document.createElement("div");
    const notice = document.createElement("p");
    notice.setAttribute("role","status");
    card.append(reveal,review,notice);
    const captions = reviewCaptions;

    async function display() {
      const history = await rpc("list_sandbox_pickup_finance_review_events",{p_order_id:row.order_id,p_limit:10});
      if (!card.isConnected) return;
      if (!Array.isArray(history) || history.length > 10 || history.some(event =>
        !uuid.test(event.event_id) || !Object.hasOwn(captions,event.action) ||
        typeof event.statement_cutoff !== "string" || !Number.isFinite(Date.parse(event.statement_cutoff)) ||
        (event.acknowledgement_id !== null && !uuid.test(event.acknowledgement_id))
      )) throw new Error("Invalid review history");
      const historyList = document.createElement("ul");
      for (const event of history) {
        const item = document.createElement("li");
        item.textContent = `${captions[event.action]} · ${time.format(new Date(event.statement_cutoff))}`;
        historyList.append(item);
      }
      review.replaceChildren(historyList);
      if (!history.length) {
        const empty = document.createElement("p");
        empty.textContent = "अभी कोई समीक्षा दर्ज नहीं है।";
        review.append(empty);
      }
      if (["AMOUNT_MISMATCH","CURRENCY_MISMATCH"].includes(row.reconciliation_status) && row.statement_cutoff &&
          !history.some(event => event.action === "ACKNOWLEDGE_MISMATCH" && event.statement_cutoff === row.statement_cutoff)) {
        addAction("ACKNOWLEDGE_MISMATCH","अंतर देख लिया",null);
      }
      const verified = new Set(history.map(event => event.acknowledgement_id));
      if (row.reconciliation_status === "MATCHED" && row.statement_cutoff) {
        const candidate = history.find(event => event.action === "ACKNOWLEDGE_MISMATCH" && !verified.has(event.event_id) &&
          Date.parse(event.statement_cutoff) < Date.parse(row.statement_cutoff));
        if (candidate) addAction("VERIFY_MATCH","सुधरा मिलान जाँच लिया",candidate.event_id);
      }
    }

    function addAction(action,label,acknowledgement) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gs-action primary";
      button.textContent = label;
      button.addEventListener("click", async () => {
        button.disabled = true;
        const identity = JSON.stringify([row.order_id,action,row.statement_cutoff,acknowledgement]);
        if (!attempts.has(identity)) attempts.set(identity,crypto.randomUUID());
        const event = attempts.get(identity);
        try {
          const saved = await rpc("record_sandbox_pickup_finance_review",{
            p_order_id:row.order_id,p_event_id:event,p_action:action,
            p_statement_cutoff:row.statement_cutoff,p_acknowledgement_id:acknowledgement
          });
          if (!card.isConnected) return;
          if (saved !== event) throw new Error("Unexpected review reference");
          await display();
          if (!card.isConnected) return;
          attempts.delete(identity);
          notice.textContent = captions[action] + "।";
          reveal.focus();
        } catch (error) {
          if (!card.isConnected) return;
          if (error.code === "55000" || error.code === "22023") {
            await load();
            if (panel.isConnected) status.textContent = "स्टेटमेंट या समीक्षा बदल गई। नया हिसाब देखें।";
          } else if (error.status === 401 || error.status === 403) {
            await load();
          } else {
            notice.textContent = "जवाब नहीं मिला। फिर कोशिश करें।";
          }
        } finally {
          button.disabled = false;
        }
      });
      review.append(button);
    }

    reveal.addEventListener("click",async () => {
      reveal.disabled = true;
      try {
        await display();
      } catch (error) {
        if (!card.isConnected) return;
        if (error.status === 401 || error.status === 403) await load();
        else notice.textContent = "समीक्षा नहीं खुली। फिर कोशिश करें।";
      } finally {
        reveal.disabled = false;
      }
    });
  }

  function bindServiceFinanceLookup(selector, endpoint, labels, report) {
    const form = panel.querySelector(selector);
    const field = form.elements.booking;
    const result = form.querySelector("p");
    let requestVersion = 0;

    field.addEventListener("input", () => {
      requestVersion++;
      result.textContent = "";
    });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const current = ++requestVersion;
      const code = field.value.trim().toLowerCase();
      if (!uuid.test(code)) {
        result.textContent = labels.invalid;
        return;
      }
      result.textContent = labels.pending;
      try {
        const row = await rpc(endpoint,{p_booking_id:code});
        if (!panel.isConnected || current !== requestVersion) return;
        if (row === null) {
          result.textContent = "इस कोड का रिकॉर्ड नहीं मिला।";
          return;
        }
        if (row.booking_id !== code || row.currency !== "INR" ||
            row.reconciliation_status !== "PAYMENT_INTEGRATION_REQUIRED" || row.ledger_net_minor !== null) {
          throw new Error("Invalid service reconciliation data");
        }
        result.textContent = report(row) + "। भुगतान का रिकॉर्ड उपलब्ध नहीं है। मिलान बाकी है।";
      } catch (error) {
        if (!panel.isConnected || current !== requestVersion) return;
        result.textContent = error.status === 401 || error.status === 403
          ? "इस हिसाब को देखने के लिए फ़ाइनेंस की अनुमति चाहिए।" : labels.failed;
      }
    });
  }

  const repairState = {
    BOOKED:"समय पक्का है",AWAITING_CUSTOMER:"ग्राहक का जवाब बाकी है",
    CUSTOMER_ACCEPTED:"ग्राहक ने काम स्वीकार किया",ISSUE_REVIEW_REQUIRED:"समस्या की जाँच बाकी है"
  };
  bindServiceFinanceLookup("[data-repair-finance-lookup]","review_sandbox_repair_finance",{
    invalid:"मरम्मत का सही बुकिंग कोड डालें।",pending:"मरम्मत का रिकॉर्ड देखा जा रहा है।",
    failed:"मरम्मत का हिसाब नहीं खुला।"
  },row => {
    if (!Number.isSafeInteger(row.quoted_minor) || row.quoted_minor < 0 ||
        !Object.hasOwn(repairState,row.service_status)) throw new Error("Invalid repair reconciliation data");
    return `${repairState[row.service_status]}। मंज़ूर भाव ${formatAmount(row.quoted_minor)}`;
  });

  const rentalState = {
    BOOKED:"किराये का समय पक्का है",HANDOVER_CONFIRMATION_REQUIRED:"सौंपने की पुष्टि बाकी है",
    IN_CUSTODY:"सामान किराये पर दिया गया है",RETURN_CONFIRMATION_REQUIRED:"वापसी की पुष्टि बाकी है",
    RETURNED:"वापसी की दोनों पुष्टियाँ दर्ज हैं",CUSTODY_REVIEW_REQUIRED:"सामान की स्थिति की जाँच बाकी है",
    CUSTODY_REVIEWED:"सामान की स्थिति की जाँच दर्ज है",RECOVERY_DECISION_REQUIRED:"बदलाव पर ग्राहक का फैसला बाकी है",
    CANCELLED:"बुकिंग रद्द हुई"
  };
  bindServiceFinanceLookup("[data-rental-finance-lookup]","review_sandbox_gaon_rental_finance",{
    invalid:"किराये का सही बुकिंग कोड डालें।",pending:"किराये का रिकॉर्ड देखा जा रहा है।",
    failed:"किराये का हिसाब नहीं खुला।"
  },row => {
    if (!Number.isSafeInteger(row.quoted_rental_minor) || row.quoted_rental_minor <= 0 ||
        !Number.isSafeInteger(row.quoted_deposit_minor) || row.quoted_deposit_minor < 0 ||
        !Object.hasOwn(rentalState,row.custody_status)) throw new Error("Invalid rental reconciliation data");
    return `${rentalState[row.custody_status]}। मंज़ूर किराया ${formatAmount(row.quoted_rental_minor)} और तय जमा ${formatAmount(row.quoted_deposit_minor)}`;
  });

  select.addEventListener("change", load);
  refresh.addEventListener("click", load);
  load();
}
