const money = new Intl.NumberFormat("hi-IN", {style:"currency",currency:"INR"});
const date = new Intl.DateTimeFormat("hi-IN", {dateStyle:"medium",timeZone:"UTC"});
const validDay = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value));
const minor = field => Math.round(field.valueAsNumber * 100);

export function mountRepairQuoteFixture(panel,{isOperator,rpc,run,uuidPattern}) {
  panel.innerHTML = `
    <h4 tabindex="-1">मरम्मत का लिखित भाव</h4>
    <p data-gs-repair-detail></p>
    <dl></dl>
    <form data-gs-repair-offer hidden>
      <label>कुल रकम (₹) <input name="total" type="number" min="0" max="21474836.47" step="0.01" required></label>
      <label>कुल में शामिल निरीक्षण शुल्क (₹) <input name="inspection" type="number" min="0" max="21474836.47" step="0.01" value="0" required></label>
      <label>सेवा की तारीख <input name="service" type="date" required></label>
      <label>भाव मान्य है इस तारीख तक <input name="valid" type="date" required></label>
      <label>मरम्मत का काम <textarea name="work" maxlength="240" required></textarea></label>
      <label>बदले भाव की वजह <textarea name="reason" maxlength="240"></textarea></label>
      <button class="gs-action primary" type="submit">लिखित भाव दर्ज करें</button>
    </form>
    <form data-gs-repair-accept hidden>
      <label><input name="confirmed" type="checkbox" required> मैंने इस भाव की पूरी रकम, निरीक्षण शुल्क और सेवा की तारीख देख ली है।</label>
      <button class="gs-action primary" type="submit">इस भाव को मंज़ूरी दें</button>
    </form>`;
  const heading = panel.querySelector("h4");
  const detail = panel.querySelector("[data-gs-repair-detail]");
  const rows = panel.querySelector("dl");
  const offerForm = panel.querySelector("[data-gs-repair-offer]");
  const acceptForm = panel.querySelector("[data-gs-repair-accept]");
  let request = null;
  let current = null;
  let attempt = null;

  function reset() {
    request = null;
    current = null;
    attempt = null;
    panel.hidden = true;
    detail.textContent = "";
    rows.replaceChildren();
    offerForm.hidden = true;
    offerForm.reset();
    acceptForm.hidden = true;
    acceptForm.reset();
  }

  const validPriorTotal = amount => amount === null || (Number.isSafeInteger(amount) && amount >= 0);

  function render(response) {
    if (typeof response?.can_offer !== "boolean") throw new Error("Invalid repair response");
    current = response.quote;
    rows.replaceChildren();
    offerForm.hidden = !isOperator || !response.can_offer;
    offerForm.elements.reason.required = current !== null;
    acceptForm.hidden = true;
    acceptForm.reset();
    detail.textContent = "अभी लिखा हुआ भाव उपलब्ध नहीं है।";
    if (current === null) return;
    if (!uuidPattern.test(current?.id) || !Number.isInteger(current.revision) || current.revision <= 0 ||
        !Number.isSafeInteger(current.total_minor) || current.total_minor < 0 ||
        !Number.isSafeInteger(current.inspection_minor) || current.inspection_minor < 0 ||
        current.inspection_minor > current.total_minor ||
        !validPriorTotal(current.previous_quoted_total_minor) || !validPriorTotal(current.previous_accepted_total_minor) ||
        !validDay(current.service_on) || !validDay(current.valid_through) ||
        typeof current.work_details !== "string" || typeof current.revision_reason !== "string" ||
        typeof current.accepted !== "boolean" || typeof current.can_accept !== "boolean") {
      throw new Error("Invalid repair quote");
    }
    const previous = current.previous_accepted_total_minor;
    for (const [label,value] of [
      ["काम",current.work_details],
      ...(current.previous_quoted_total_minor === null ? [] :
        [["पिछला लिखित भाव",money.format(current.previous_quoted_total_minor / 100)]]),
      ...(previous === null ? [] : [["पहले मंज़ूर कुल",money.format(previous / 100)]]),
      ["इस भाव की कुल रकम",money.format(current.total_minor / 100)],
      ["कुल में निरीक्षण शुल्क",money.format(current.inspection_minor / 100)],
      ["सेवा की तारीख",date.format(new Date(current.service_on))],
      ["भाव मान्य है",date.format(new Date(current.valid_through))],
      ...(current.revision_reason ? [["बदलाव की वजह",current.revision_reason]] : [])
    ]) {
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = label;
      dd.textContent = value;
      rows.append(dt,dd);
    }
    detail.textContent = current.accepted ? "इस भाव की मंज़ूरी दर्ज है। बुकिंग और भुगतान बाकी हैं।" :
      "यह भाव समीक्षा के लिए है। बुकिंग और भुगतान शुरू नहीं हुए हैं।";
    acceptForm.hidden = isOperator || current.accepted || !current.can_accept;
  }

  async function read(scope) {
    const response = await rpc("read_my_gaon_saathi_repair_quote", {p_request_id:scope.id});
    if (!panel.isConnected || scope !== request) return false;
    render(response);
    return true;
  }

  offerForm.addEventListener("submit", event => {
    event.preventDefault();
    const scope = request;
    if (!scope || !isOperator) return;
    const fields = offerForm.elements;
    const payload = {p_request_id:scope.id,p_total_minor:minor(fields.total),p_inspection_minor:minor(fields.inspection),
      p_service_on:fields.service.value,p_valid_through:fields.valid.value,
      p_work_details:fields.work.value.trim(),p_revision_reason:fields.reason.value.trim()};
    run(async () => {
      if (!Number.isSafeInteger(payload.p_total_minor) || !Number.isSafeInteger(payload.p_inspection_minor) ||
          payload.p_inspection_minor>payload.p_total_minor || !payload.p_work_details) {
        return "काम, कुल रकम और निरीक्षण शुल्क जाँचें।";
      }
      const key = JSON.stringify(payload);
      if (attempt?.key !== key) attempt = {key,id:crypto.randomUUID()};
      const id = await rpc("offer_gaon_saathi_repair_quote", {...payload,p_quote_id:attempt.id});
      if (id !== attempt.id) throw new Error("Invalid repair quote identifier");
      if (!await read(scope)) return "";
      attempt = null;
      offerForm.reset();
      heading.focus();
      return "लिखित भाव दर्ज हुआ।";
    });
  });

  acceptForm.addEventListener("submit", event => {
    event.preventDefault();
    const scope = request;
    const quote = current;
    if (isOperator || !scope || !quote?.can_accept || !acceptForm.elements.confirmed.checked) return;
    run(async () => {
      let id;
      try {
        id = await rpc("accept_my_gaon_saathi_repair_quote",{
          p_request_id:scope.id,p_quote_id:quote.id,p_reviewed_total_minor:quote.total_minor,p_confirmed:true
        });
      } catch (error) {
        if (error.code !== "55000") throw error;
        if (!await read(scope)) return "";
        return "यह भाव बदल गया या अब उपलब्ध नहीं है। मौजूदा शर्तें फिर देखें।";
      }
      if (id !== quote.id) throw new Error("Invalid accepted quote identifier");
      if (!await read(scope)) return "";
      heading.focus();
      return current?.id === quote.id && current.accepted ? "भाव की मंज़ूरी दर्ज हुई। कोई भुगतान शुरू नहीं हुआ।" :
        "पिछले भाव की मंज़ूरी दर्ज है। मौजूदा भाव अलग है।";
    });
  });

  return {
    reset,
    async show(id) {
      reset();
      if (!uuidPattern.test(id)) throw new Error("Invalid repair request identifier");
      const scope = {id};
      request = scope;
      try {
        if (!await read(scope)) return "";
        panel.hidden = false;
        heading.focus();
        return "मरम्मत की समीक्षा खुली।";
      } catch (error) {
        if (scope === request) reset();
        throw error;
      }
    }
  };
}
