const money = new Intl.NumberFormat("hi-IN", {style:"currency",currency:"INR"});
const date = new Intl.DateTimeFormat("hi-IN", {dateStyle:"medium",timeZone:"UTC"});
const slotTime = new Intl.DateTimeFormat("hi-IN", {
  dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"
});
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
    </form>
    <button type="button" class="gs-action" data-gs-repair-slots hidden>मरम्मत का समय देखें</button>
    <section data-gs-repair-booking hidden>
      <h5 tabindex="-1">मरम्मत का समय</h5>
      <p data-gs-repair-receipt></p>
      <form hidden>
        <label>केंद्र और समय चुनें <select name="slot" required></select></label>
        <label><input name="bookingConfirmed" type="checkbox" required> मैंने केंद्र, समय और मंज़ूर पूरी रकम देख ली है।</label>
        <button class="gs-action primary" type="submit">मरम्मत का समय पक्का करें</button>
      </form>
    </section>`;
  const heading = panel.querySelector("h4");
  const detail = panel.querySelector("[data-gs-repair-detail]");
  const rows = panel.querySelector("dl");
  const offerForm = panel.querySelector("[data-gs-repair-offer]");
  const acceptForm = panel.querySelector("[data-gs-repair-accept]");
  const slotsButton = panel.querySelector("[data-gs-repair-slots]");
  const bookingPanel = panel.querySelector("[data-gs-repair-booking]");
  const bookingHeading = bookingPanel.querySelector("h5");
  const receipt = bookingPanel.querySelector("[data-gs-repair-receipt]");
  const bookingForm = bookingPanel.querySelector("form");
  let request = null;
  let current = null;
  let attempt = null;

  function clearBooking() {
    bookingPanel.hidden = true;
    bookingForm.hidden = true;
    bookingForm.reset();
    bookingForm.elements.slot.replaceChildren();
    receipt.textContent = "";
  }

  function reset() {
    request = null;
    current = null;
    attempt = null;
    panel.hidden = true;
    slotsButton.hidden = true;
    clearBooking();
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
    clearBooking();
    slotsButton.hidden = true;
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
    slotsButton.hidden = isOperator || !current.accepted;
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

  function slotLabel(slot) {
    if (!uuidPattern.test(slot?.id) || typeof slot.site !== "string" ||
        !Number.isFinite(Date.parse(slot.opens_at)) || !Number.isFinite(Date.parse(slot.closes_at))) {
      throw new Error("Invalid repair slot");
    }
    return `${slot.site} · ${slotTime.format(new Date(slot.opens_at))} – ${slotTime.format(new Date(slot.closes_at))}`;
  }

  async function showBooking(scope, quote, expectedBooking = null) {
    const response = await rpc("read_my_gaon_saathi_repair_booking", {
      p_request_id:scope.id,p_quote_id:quote.id
    });
    if (!panel.isConnected || scope !== request || quote !== current) return false;
    if (!Array.isArray(response?.slots)) throw new Error("Invalid repair booking response");
    clearBooking();
    if (response.booking) {
      const booking = response.booking;
      if (booking.quote_id !== quote.id) {
        await read(scope);
        return false;
      }
      if (booking.total_minor !== quote.total_minor ||
          (expectedBooking && (booking.id !== expectedBooking.id || booking.slot_id !== expectedBooking.slot))) {
        throw new Error("Invalid booking receipt");
      }
      receipt.textContent = `${slotLabel(booking)} · ${money.format(booking.total_minor / 100)} · बुकिंग कोड ${booking.id}। भुगतान बाकी है।`;
      detail.textContent = "मरम्मत का समय पक्का है। भुगतान बाकी है।";
    } else if (expectedBooking) {
      throw new Error("Booking receipt unavailable");
    } else if (response.slots.length) {
      bookingForm.elements.slot.append(new Option("समय चुनें",""));
      for (const slot of response.slots) bookingForm.elements.slot.append(new Option(slotLabel(slot),slot.id));
      receipt.textContent = `मंज़ूर कुल ${money.format(quote.total_minor / 100)}।`;
      bookingForm.hidden = false;
    } else {
      receipt.textContent = "अभी कोई समय उपलब्ध नहीं है। भाव की मंज़ूरी सुरक्षित है।";
    }
    bookingPanel.hidden = false;
    bookingHeading.focus();
    return true;
  }

  slotsButton.addEventListener("click", () => {
    const scope = request;
    const quote = current;
    if (isOperator || !scope || !quote?.accepted) return;
    run(async () => {
      if (await showBooking(scope,quote)) return "मरम्मत का समय दिखाया गया।";
      return request === scope ? "भाव बदल गया है। मौजूदा शर्तें फिर देखें।" : "";
    });
  });

  bookingForm.elements.slot.addEventListener("change", () => {
    bookingForm.elements.bookingConfirmed.checked = false;
  });

  bookingForm.addEventListener("submit", event => {
    event.preventDefault();
    const scope = request;
    const quote = current;
    const slot = bookingForm.elements.slot.value;
    if (isOperator || !scope || !quote?.accepted || !uuidPattern.test(slot) ||
        !bookingForm.elements.bookingConfirmed.checked) return;
    run(async () => {
      let id;
      try {
        id = await rpc("book_my_gaon_saathi_repair", {
          p_request_id:scope.id,p_quote_id:quote.id,p_slot_id:slot,
          p_reviewed_total_minor:quote.total_minor,p_confirmed:true
        });
        if (!uuidPattern.test(id)) throw new Error("Invalid repair booking identifier");
      } catch (error) {
        if (error.code !== "55000") throw error;
        if (!await read(scope)) return "";
        if (current?.accepted) await showBooking(scope,current);
        return "बुकिंग की स्थिति बदली है। आगे बढ़ने से पहले फिर जाँचें।";
      }
      if (!await showBooking(scope,quote,{id,slot})) return "";
      return "मरम्मत का समय पक्का हुआ। कोई भुगतान शुरू नहीं हुआ।";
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
