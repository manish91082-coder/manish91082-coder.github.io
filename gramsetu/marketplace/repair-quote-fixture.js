import { createLocalHindiRecognition, localHindiRecognitionAPI, readWithLocalHindiVoice } from "./local-hindi-speech.js";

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
    <button class="gs-action" type="button" data-gs-repair-listen hidden>मरम्मत का भाव सुनें</button>
    <p data-gs-repair-audio aria-live="polite"></p>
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
      <label><input name="confirmed" type="checkbox" required> मैंने इस भाव की पूरी रकम, निरीक्षण शुल्क और सेवा की तारीख समझ ली है।</label>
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
    </section>
    <button type="button" class="gs-action" data-gs-repair-completion hidden>मरम्मत की स्थिति देखें</button>
    <section data-gs-repair-result hidden>
      <h5 tabindex="-1">मरम्मत की स्थिति</h5>
      <p data-gs-repair-outcome-note></p>
      <p data-gs-repair-work-summary></p>
      <p data-gs-repair-issue-summary></p>
      <div data-gs-repair-support hidden>
        <p data-gs-repair-ticket aria-live="polite"></p>
        <p>यह लाइव सहायता चैट नहीं है। यहाँ शिकायत का टिकट और उसकी स्थिति देख सकते हैं।</p>
        <p data-gs-repair-ticket-timing></p>
        <button type="button" class="gs-action" data-gs-repair-open-ticket>सहायता टिकट खोलें</button>
        <button type="button" class="gs-action" data-gs-repair-check-ticket hidden>टिकट की स्थिति फिर देखें</button>
      </div>
      <form data-gs-repair-report hidden>
        <label>किए गए काम का विवरण <textarea name="workSummary" maxlength="240" required></textarea></label>
        <button class="gs-action primary" type="submit">काम पूरा होने की सूचना दर्ज करें</button>
      </form>
      <form data-gs-repair-response hidden>
        <label>काम पर आपका जवाब
          <select name="outcome" required>
            <option value="">चुनें</option><option value="ACCEPTED">काम स्वीकार करें</option>
            <option value="ISSUE_REPORTED">समस्या दर्ज करें</option>
          </select>
        </label>
        <div data-gs-issue-field hidden>
          <label>समस्या का विवरण <textarea name="issueSummary" maxlength="240"></textarea></label>
          <button class="gs-action" type="button" data-gs-issue-voice>हिंदी में बोलकर लिखें</button>
          <p data-gs-issue-voice-status aria-live="polite"></p>
        </div>
        <button class="gs-action primary" type="submit">अपना जवाब दर्ज करें</button>
      </form>
    </section>`;
  const heading = panel.querySelector("h4");
  const detail = panel.querySelector("[data-gs-repair-detail]");
  const rows = panel.querySelector("dl");
  const listen = panel.querySelector("[data-gs-repair-listen]");
  const audioStatus = panel.querySelector("[data-gs-repair-audio]");
  const offerForm = panel.querySelector("[data-gs-repair-offer]");
  const acceptForm = panel.querySelector("[data-gs-repair-accept]");
  const slotsButton = panel.querySelector("[data-gs-repair-slots]");
  const bookingPanel = panel.querySelector("[data-gs-repair-booking]");
  const bookingHeading = bookingPanel.querySelector("h5");
  const receipt = bookingPanel.querySelector("[data-gs-repair-receipt]");
  const bookingForm = bookingPanel.querySelector("form");
  const completionButton = panel.querySelector("[data-gs-repair-completion]");
  const resultPanel = panel.querySelector("[data-gs-repair-result]");
  const resultHeading = resultPanel.querySelector("h5");
  const resultNote = resultPanel.querySelector("[data-gs-repair-outcome-note]");
  const workSummary = resultPanel.querySelector("[data-gs-repair-work-summary]");
  const issueSummary = resultPanel.querySelector("[data-gs-repair-issue-summary]");
  const supportPanel = resultPanel.querySelector("[data-gs-repair-support]");
  const supportStatus = resultPanel.querySelector("[data-gs-repair-ticket]");
  const supportTiming = resultPanel.querySelector("[data-gs-repair-ticket-timing]");
  const openTicket = resultPanel.querySelector("[data-gs-repair-open-ticket]");
  const checkTicket = resultPanel.querySelector("[data-gs-repair-check-ticket]");
  const ticketStatuses = {OPEN:"खुला",ASSIGNED:"सौंपा गया",IN_PROGRESS:"काम जारी",
    WAITING_CUSTOMER:"आपके जवाब की प्रतीक्षा",RESOLVED:"समाधान दर्ज",CLOSED:"बंद"};
  const reportForm = resultPanel.querySelector("[data-gs-repair-report]");
  const responseForm = resultPanel.querySelector("[data-gs-repair-response]");
  const issueField = responseForm.querySelector("[data-gs-issue-field]");
  const issueInput = responseForm.elements.issueSummary;
  const issueVoice = issueField.querySelector("[data-gs-issue-voice]");
  const issueVoiceStatus = issueField.querySelector("[data-gs-issue-voice-status]");
  const voiceLabel = issueVoice.textContent;
  let service = null;
  let request = null;
  let current = null;
  let attempt = null;
  let issueVoiceCapture;

  function clearBooking() {
    bookingPanel.hidden = true;
    bookingForm.hidden = true;
    bookingForm.reset();
    bookingForm.elements.slot.replaceChildren();
    receipt.textContent = "";
  }

  function clearService() {
    stopIssueVoice();
    issueVoiceStatus.textContent = "";
    service = null;
    resultPanel.hidden = true;
    resultNote.textContent = "";
    workSummary.textContent = "";
    issueSummary.textContent = "";
    supportStatus.textContent = "";
    supportTiming.textContent = "";
    supportPanel.hidden = true;
    openTicket.hidden = true;
    checkTicket.hidden = true;
    reportForm.hidden = true;
    reportForm.reset();
    responseForm.hidden = true;
    responseForm.reset();
    issueField.hidden = true;
    responseForm.elements.issueSummary.required = false;
  }

  let speechStarted = false;
  function clearQuoteSpeech() {
    if (speechStarted) window.speechSynthesis?.cancel();
    speechStarted = false;
    listen.hidden = true;
    audioStatus.textContent = "";
  }

  function reset() {
    request = null;
    current = null;
    attempt = null;
    panel.hidden = true;
    slotsButton.hidden = true;
    completionButton.hidden = true;
    clearService();
    clearBooking();
    detail.textContent = "";
    rows.replaceChildren();
    clearQuoteSpeech();
    offerForm.hidden = true;
    offerForm.reset();
    acceptForm.hidden = true;
    acceptForm.reset();
  }

  const validPriorTotal = amount => amount === null || (Number.isSafeInteger(amount) && amount >= 0);

  function render(response) {
    clearQuoteSpeech();
    if (typeof response?.can_offer !== "boolean") throw new Error("Invalid repair response");
    current = response.quote;
    completionButton.hidden = true;
    clearService();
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
    detail.textContent = current.accepted ? "इस भाव की मंज़ूरी दर्ज है।" :
      "यह भाव समीक्षा के लिए है। बुकिंग और भुगतान शुरू नहीं हुए हैं।";
    listen.hidden = isOperator;
    acceptForm.hidden = isOperator || current.accepted || !current.can_accept;
    slotsButton.hidden = isOperator || !current.accepted;
    completionButton.hidden = !current.accepted;
  }

  async function read(scope) {
    const response = await rpc("read_my_gaon_saathi_repair_quote", {p_request_id:scope.id});
    if (!panel.isConnected || scope !== request) return false;
    render(response);
    return true;
  }

  listen.addEventListener("click", () => {
    if (!current || listen.hidden) return;
    const text = Array.from(rows.querySelectorAll("dt"), term =>
      `${term.textContent} ${term.nextElementSibling.textContent}।`).join(" ");
    if (readWithLocalHindiVoice(`${detail.textContent} ${text}`)) {
      speechStarted = true;
      audioStatus.textContent = "";
    } else {
      audioStatus.textContent = "इस डिवाइस पर हिंदी आवाज़ उपलब्ध नहीं है। भाव की जानकारी ऊपर लिखी है।";
    }
  });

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
    const startingFocus = document.activeElement;
    run(async () => {
      let id;
      try {
        id = await rpc("accept_my_gaon_saathi_repair_quote",{
          p_request_id:scope.id,p_quote_id:quote.id,p_reviewed_total_minor:quote.total_minor,p_confirmed:true
        });
      } catch (error) {
        if (error.code !== "55000") throw error;
        if (!await read(scope)) return "";
        if (document.activeElement === document.body || document.activeElement === startingFocus) heading.focus();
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
      if (service === null) clearService();
      receipt.textContent = `${slotLabel(booking)} · ${money.format(booking.total_minor / 100)} · बुकिंग कोड ${booking.id}।`;
      detail.textContent = "मरम्मत का समय पक्का है।";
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

  const currentRepair = (scope,completion) => panel.isConnected && request === scope && service === completion;
  const supportAccessDenied = error => [401,403].includes(error.status) || ["28000","42501"].includes(error.code);
  const supportDeniedMessage = "इस खाते में सहायता टिकट की अनुमति नहीं है।";
  const supportPendingMessage = "टिकट की पुष्टि बाकी है। ‘टिकट की स्थिति फिर देखें’ से जाँचें।";

  async function showRepairTicket(scope, completion, {confirming = false, expectedId = null} = {}) {
    if (!currentRepair(scope,completion)) return false;
    try {
      const ticket = await rpc("read_my_gaon_saathi_repair_support",{
        p_request_id:scope.id,p_booking_id:completion.booking_id
      });
      if (!currentRepair(scope,completion)) return false;
      if ((ticket !== null && (!uuidPattern.test(ticket?.ticket_id) || !Object.hasOwn(ticketStatuses,ticket.status))) ||
          (confirming && (!ticket || (expectedId && ticket.ticket_id !== expectedId)))) {
        throw new Error("Invalid repair support ticket");
      }
      supportStatus.textContent = ticket ? `सहायता टिकट ${ticket.ticket_id} · ${ticketStatuses[ticket.status]}।`
        : "सहायता चाहिए तो इस शिकायत का टिकट खोलें।";
      supportTiming.textContent = ticket && !["RESOLVED","CLOSED"].includes(ticket.status)
        ? "अगले अपडेट का समय अभी उपलब्ध नहीं है।" : "";
      openTicket.hidden = Boolean(ticket);
      checkTicket.hidden = !ticket;
      supportPanel.hidden = false;
      return true;
    } catch (error) {
      if (!currentRepair(scope,completion)) return false;
      if (supportAccessDenied(error)) {
        reset();
        return false;
      }
      supportStatus.textContent = supportPendingMessage;
      supportTiming.textContent = "";
      openTicket.hidden = true;
      checkTicket.hidden = false;
      supportPanel.hidden = false;
      return !confirming;
    }
  }

  openTicket.addEventListener("click", () => {
    const scope = request;
    const completion = service;
    if (isOperator || !scope || completion?.outcome !== "ISSUE_REPORTED" || openTicket.hidden) return;
    run(async () => {
      openTicket.hidden = true;
      let expectedId = null;
      try {
        const id = await rpc("open_my_gaon_saathi_repair_support",{
          p_request_id:scope.id,p_booking_id:completion.booking_id
        });
        if (uuidPattern.test(id)) expectedId = id;
      } catch (error) {
        if (!currentRepair(scope,completion)) return "";
        if (supportAccessDenied(error)) {
          reset();
          return supportDeniedMessage;
        }
      }
      if (!currentRepair(scope,completion)) return "";
      if (await showRepairTicket(scope,completion,{confirming:true,expectedId})) return "सहायता टिकट दर्ज है।";
      if (!request && panel.isConnected) return supportDeniedMessage;
      return "";
    });
  });

  checkTicket.addEventListener("click", () => {
    const scope = request;
    const completion = service;
    if (isOperator || !scope || completion?.outcome !== "ISSUE_REPORTED" || checkTicket.hidden) return;
    run(async () => {
      await showRepairTicket(scope,completion);
      return !request && panel.isConnected ? supportDeniedMessage : "";
    });
  });

  async function showCompletion(scope, quote) {
    clearService();
    const response = await rpc("read_my_gaon_saathi_repair_completion",{p_request_id:scope.id});
    if (!panel.isConnected || scope !== request || current !== quote) return false;
    if (response === null) {
      resultNote.textContent = "इस भाव पर अभी मरम्मत का समय पक्का नहीं है।";
    } else {
      if (response.quote_id !== quote.id) {
        await read(scope);
        return false;
      }
      if (!uuidPattern.test(response.booking_id) || response.total_minor !== quote.total_minor ||
          ![null,"ACCEPTED","ISSUE_REPORTED"].includes(response.outcome) ||
          typeof response.can_report !== "boolean" || typeof response.can_respond !== "boolean") {
        throw new Error("Invalid repair service status");
      }
      service = response;
      offerForm.hidden = true;
      reportForm.hidden = !isOperator || !service.can_report;
      responseForm.hidden = isOperator || !service.can_respond;
      workSummary.textContent = service.work_summary ?? "";
      issueSummary.textContent = service.issue_summary ?? "";
      const status = service.outcome === "ACCEPTED" ? "ग्राहक ने काम स्वीकार किया।" :
        service.outcome === "ISSUE_REPORTED" ? "समस्या दर्ज है।" :
        service.work_summary ? "काम की सूचना दर्ज है। ग्राहक का जवाब बाकी है।" : "काम पूरा होने की सूचना बाकी है।";
      resultNote.textContent = `${status} मंज़ूर कुल ${money.format(service.total_minor / 100)}। इस परीक्षण में भुगतान की सुविधा नहीं है।`;
      if (!isOperator && service.outcome === "ISSUE_REPORTED") {
        if (!await showRepairTicket(scope,service)) return false;
      }
    }
    resultPanel.hidden = false;
    resultHeading.focus();
    return true;
  }

  completionButton.addEventListener("click", () => {
    const scope = request;
    const quote = current;
    if (!scope || !quote?.accepted) return;
    run(async () => {
      if (await showCompletion(scope,quote)) return "मरम्मत की स्थिति दिखाई गई।";
      return request === scope ? "भाव बदल गया है। मौजूदा शर्तें फिर देखें।" : "";
    });
  });

  reportForm.addEventListener("submit", event => {
    event.preventDefault();
    if (!isOperator || !service?.can_report) return;
    const summary = reportForm.elements.workSummary.value.trim();
    if (!summary) return;
    const scope = request;
    const quote = current;
    const booking = service.booking_id;
    run(async () => {
      try {
        const issued = await rpc("report_gaon_saathi_repair_completed", {
          p_request_id:scope.id,p_booking_id:booking,p_work_summary:summary
        });
        if (issued !== booking) throw new Error("Invalid service reference");
      } catch (error) {
        if (request !== scope) return "";
        if ([401,403].includes(error.status)) reset();
        if (error.code !== "55000") throw error;
        return await showCompletion(scope,quote) ? "काम की स्थिति बदली है। फिर देखें।" : "";
      }
      return await showCompletion(scope,quote) ? "काम की सूचना दर्ज हुई।" : "";
    });
  });

  responseForm.elements.outcome.addEventListener("change", () => {
    const issue = responseForm.elements.outcome.value === "ISSUE_REPORTED";
    issueField.hidden = !issue;
    issueInput.required = issue;
    if (!issue) {
      stopIssueVoice();
      issueInput.value = "";
      issueVoiceStatus.textContent = "";
    }
  });

  function stopIssueVoice() {
    const capture = issueVoiceCapture;
    issueVoiceCapture = null;
    capture?.listeners.abort();
    capture?.recognizer?.abort();
    issueVoice.textContent = voiceLabel;
  }

  issueVoice.addEventListener("click", async () => {
    if (isOperator || !service?.can_respond || issueField.hidden) return;
    if (issueVoiceCapture) {
      stopIssueVoice();
      issueVoiceStatus.textContent = "बोलना रद्द हुआ। आप लिखकर विवरण दे सकते हैं।";
      issueInput.focus();
      return;
    }
    const Speech = localHindiRecognitionAPI();
    const unavailable = "इस डिवाइस पर स्थानीय हिंदी पहचान उपलब्ध नहीं है। आप लिखकर विवरण दे सकते हैं।";
    if (!Speech) {
      issueVoiceStatus.textContent = unavailable;
      issueInput.focus();
      return;
    }
    const capture = {scope:service,listeners:new AbortController(),recognizer:null};
    issueVoiceCapture = capture;
    const active = () => issueVoiceCapture === capture && panel.isConnected && service === capture.scope && !issueField.hidden;
    const finish = message => {
      if (!active()) return;
      stopIssueVoice();
      issueVoiceStatus.textContent = message;
      issueInput.focus();
    };
    for (const event of ["gramsetu:staging-session-changed", "hashchange", "pagehide"]) {
      window.addEventListener(event, () => {
        stopIssueVoice();
        issueInput.value = "";
        issueVoiceStatus.textContent = "";
      }, {signal:capture.listeners.signal});
    }
    issueVoice.textContent = "बोलना रद्द करें";
    issueVoiceStatus.textContent = "स्थानीय हिंदी पहचान की जाँच कर रहे हैं।";
    try {
      const recognizer = await createLocalHindiRecognition(Speech);
      if (!active()) return;
      if (!recognizer) return finish(unavailable);
      capture.recognizer = recognizer;
      recognizer.onresult = event => {
        if (!active()) return;
        const result = event.results[event.resultIndex];
        const transcript = result?.isFinal ? result[0]?.transcript?.trim() : "";
        if (!transcript) return;
        const description = [issueInput.value.trimEnd(),transcript].filter(Boolean).join(" ");
        if (description.length > issueInput.maxLength) return finish("आवाज़ से जोड़ने के लिए विवरण छोटा करें।");
        issueInput.value = description;
        finish("बोला हुआ पाठ मसौदे में है। भेजने से पहले पढ़ें और ज़रूरत हो तो बदलें।");
      };
      recognizer.onerror = () => finish("आवाज़ नहीं पहचानी गई। आप लिखकर विवरण दे सकते हैं।");
      recognizer.onend = () => finish("कोई पाठ नहीं मिला। आप लिखकर विवरण दे सकते हैं।");
      recognizer.start();
      if (active()) issueVoiceStatus.textContent = "अब बोलें।";
    } catch { finish(unavailable); }
  });

  responseForm.addEventListener("submit", event => {
    event.preventDefault();
    if (isOperator || !service?.can_respond) return;
    const outcome = responseForm.elements.outcome.value;
    const issue = issueInput.value.trim();
    if (outcome !== "ACCEPTED" && (outcome !== "ISSUE_REPORTED" || !issue)) return;
    stopIssueVoice();
    const scope = request;
    const quote = current;
    const booking = service.booking_id;
    run(async () => {
      try {
        const issued = await rpc("record_my_gaon_saathi_repair_outcome",{
          p_request_id:scope.id,p_booking_id:booking,p_reviewed_total_minor:quote.total_minor,
          p_outcome:outcome,p_issue_summary:issue || null
        });
        if (issued !== booking) throw new Error("Invalid service outcome reference");
      } catch (error) {
        if (request !== scope) return "";
        if ([401,403].includes(error.status)) reset();
        if (error.code !== "55000") throw error;
        return await showCompletion(scope,quote) ? "जवाब की स्थिति बदली है। फिर देखें।" : "";
      }
      return await showCompletion(scope,quote) ? "आपका जवाब दर्ज हुआ।" : "";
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
