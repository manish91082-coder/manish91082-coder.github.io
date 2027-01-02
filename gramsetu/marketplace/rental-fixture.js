const money = new Intl.NumberFormat("hi-IN",{style:"currency",currency:"INR"});
const time = new Intl.DateTimeFormat("hi-IN",{dateStyle:"medium",timeStyle:"medium",timeZone:"Asia/Kolkata"});
const phases = {HANDOVER:"सुपुर्दगी",RETURN:"वापसी"};

export function mountRentalFixture(panel,{isOperator,rpc,run,uuidPattern}) {
  panel.innerHTML = `
    <h4 tabindex="-1">उपकरण का परीक्षण किराया</h4>
    <p data-rental-terms></p>
    <p data-rental-status></p>
    <form data-rental-offer hidden>
      <label>उपकरण चुनें <select name="unit" required></select></label>
      <label>लेने का समय · भारत <input name="startAt" type="datetime-local" step="1" required></label>
      <label>लौटाने का समय · भारत <input name="dueAt" type="datetime-local" step="1" required></label>
      <label>किराया (₹) <input name="rent" type="number" min="0.01" max="21474836.47" step="0.01" required></label>
      <label>अलग जमा (₹) <input name="deposit" type="number" min="0" max="21474836.47" step="0.01" value="0" required></label>
      <button class="gs-action primary" type="submit">किराये का भाव दर्ज करें</button>
    </form>
    <form data-rental-book hidden>
      <label><input name="agreed" type="checkbox" required> मैंने उपकरण, हिस्से, समय, किराया और जमा देख लिया है।</label>
      <button class="gs-action primary" type="submit">परीक्षण किराया बुक करें</button>
    </form>
    <form data-rental-failure hidden>
      <label>खराबी का विवरण <textarea name="reason" maxlength="240" required></textarea></label>
      <label>बराबर उपकरण <select name="replacement"></select></label>
      <button class="gs-action" type="submit">उपकरण की खराबी दर्ज करें</button>
    </form>
    <p data-rental-recovery-status></p>
    <form data-rental-recovery-choice hidden>
      <label>आपका फैसला <select name="choice" required>
        <option value="">चुनें</option>
        <option value="REPLACED">इसी रकम पर विकल्प स्वीकार करें</option>
        <option value="CANCELLED">बुकिंग रद्द करें</option>
      </select></label>
      <p id="gs-rental-recovery-review" hidden></p>
      <label data-recovery-confirmation hidden><input type="checkbox" name="confirmation" aria-describedby="gs-rental-recovery-review" required> मैंने मूल शर्तें और यह विकल्प देख लिया है।</label>
      <button class="gs-action primary" type="submit">किराये का फैसला दर्ज करें</button>
    </form>
    <ul data-rental-checks></ul>
    <form data-rental-inspection hidden novalidate>
      <h5 data-rental-phase></h5>
      <label>उपकरण और हिस्सों की स्थिति
        <select name="condition" required>
          <option value="">स्थिति चुनें</option><option value="OK">पहचान, हिस्से और हालत ठीक हैं</option>
          <option value="ISSUE">अंतर या नुकसान दर्ज करें</option>
        </select>
      </label>
      <label>जाँच का विवरण <textarea name="note" maxlength="240" required></textarea></label>
      <p id="gs-rental-inspection-error" role="alert" hidden></p>
      <button class="gs-action primary" type="submit">मेरी जाँच दर्ज करें</button>
    </form>`;
  const title = panel.querySelector("h4");
  const termsLine = panel.querySelector("[data-rental-terms]");
  const status = panel.querySelector("[data-rental-status]");
  const checksList = panel.querySelector("[data-rental-checks]");
  const offer = panel.querySelector("[data-rental-offer]");
  const book = panel.querySelector("[data-rental-book]");
  const failure = panel.querySelector("[data-rental-failure]");
  const recovery = panel.querySelector("[data-rental-recovery-choice]");
  const recoveryStatus = panel.querySelector("[data-rental-recovery-status]");
  const recoveryReview = panel.querySelector("#gs-rental-recovery-review");
  const recoveryConfirmation = panel.querySelector("[data-recovery-confirmation]");
  const inspection = panel.querySelector("[data-rental-inspection]");
  const inspectionError = panel.querySelector("#gs-rental-inspection-error");
  const phaseLabel = panel.querySelector("[data-rental-phase]");
  let request = null;
  let snapshot = null;
  let phase = null;
  let attempt = null;

  function clearInspectionError() {
    const field = inspection.querySelector('[aria-invalid="true"]');
    field?.removeAttribute("aria-invalid");
    field?.removeAttribute("aria-describedby");
    inspectionError.hidden = true;
    inspectionError.textContent = "";
  }

  function showInspectionError(field, message) {
    field.setAttribute("aria-invalid","true");
    field.setAttribute("aria-describedby",inspectionError.id);
    inspectionError.textContent = message;
    inspectionError.hidden = false;
    field.focus({preventScroll:true});
    field.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"});
  }

  function clear() {
    snapshot = null;
    phase = null;
    panel.hidden = true;
    termsLine.textContent = "";
    status.textContent = "";
    clearInspectionError();
    checksList.replaceChildren();
    recoveryStatus.textContent = "";
    recoveryReview.textContent = "";
    recoveryReview.hidden = recoveryConfirmation.hidden = true;
    failure.elements.replacement.replaceChildren();
    for (const form of [offer,book,inspection,failure,recovery]) {
      form.hidden = true;
      form.reset();
    }
    offer.elements.unit.replaceChildren();
  }

  function reset() {
    request = null;
    attempt = null;
    clear();
  }

  function render(result) {
    const terms = result?.terms;
    const booking = result?.booking_id;
    const checks = result?.checks;
    if (!Array.isArray(result?.units) || !Array.isArray(checks) || typeof result.handover_in_window !== "boolean" || typeof result.handover_overdue !== "boolean" ||
        (booking !== null && (!uuidPattern.test(booking) || !terms)) ||
        (terms !== null && (!uuidPattern.test(terms?.id) || typeof terms.can_book !== "boolean" ||
          ![terms.asset,terms.site,terms.parts].every(value => typeof value === "string" && value.trim()) ||
          !(Date.parse(terms.starts_at)<Date.parse(terms.due_at)) ||
          !Number.isSafeInteger(terms.rental_minor) || terms.rental_minor<=0 ||
          !Number.isSafeInteger(terms.deposit_minor) || terms.deposit_minor<0)) ||
        result.units.some(unit => !uuidPattern.test(unit?.id) || typeof unit.asset_label !== "string") ||
        checks.some(check => !Object.hasOwn(phases,check?.phase) || typeof check.buyer !== "boolean" ||
          typeof check.confirmed !== "boolean" || typeof check.note !== "string")) {
      throw new Error("Invalid rental details");
    }
    if (!Array.isArray(result.recovery_units) || typeof result.can_report_failure !== "boolean" ||
        typeof result.custody_reviewed !== "boolean" ||
        ![null,"HANDOVER","RETURN"].includes(result.custody_phase) ||
        (result.effective_start !== null && !Number.isFinite(Date.parse(result.effective_start))) ||
        result.recovery_units.some(unit => !uuidPattern.test(unit?.id) || typeof unit.asset_label !== "string")) {
      throw new Error("Invalid rental recovery details");
    }
    const exception = result.exception;
    if (exception !== null &&
        (typeof exception?.reason !== "string" || typeof exception.can_replace !== "boolean" ||
          ![null,"REPLACED","CANCELLED"].includes(exception.choice) ||
         (exception.replacement_unit_id !== null &&
          (!uuidPattern.test(exception.replacement_unit_id) || typeof exception.replacement_asset !== "string")))) {
      throw new Error("Invalid rental recovery state");
    }
    snapshot = result;
    termsLine.textContent = terms ? `${terms.site} · उपकरण ${terms.asset} · हिस्से ${terms.parts}${terms.rated_load_kg ? ` · भार सीमा ${terms.rated_load_kg} किलो` : ""} · ${time.formatRange(
      new Date(terms.starts_at),new Date(terms.due_at))} · किराया ${money.format(terms.rental_minor/100)} · जमा ${money.format(terms.deposit_minor/100)} · कुल ${money.format((terms.rental_minor+terms.deposit_minor)/100)}`
      : "अभी लिखा हुआ किराया उपलब्ध नहीं है।";
    offer.hidden = !isOperator || booking !== null || result.units.length === 0;
    if (!offer.hidden) offer.elements.unit.append(new Option("उपकरण चुनें",""),
      ...result.units.map(unit => new Option(unit.asset_label,unit.id)));
    book.hidden = isOperator || !terms?.can_book || booking !== null;

    if (!booking) return;
    if (result.can_report_failure) {
      failure.elements.replacement.append(new Option("कोई विकल्प उपलब्ध नहीं",""),
        ...result.recovery_units.map(unit => new Option(unit.asset_label,unit.id)));
      failure.hidden = false;
    }
    if (exception) {
      const alternative = exception.replacement_asset ? ` विकल्प ${exception.replacement_asset}। किराया, जमा और लौटाने का समय वही हैं।` : "";
      const shorter = result.effective_start && Date.parse(result.effective_start)>Date.parse(terms.starts_at)
        ? ` विकल्प ${time.format(new Date(result.effective_start))} से लागू है।`
        : exception.replacement_asset && !exception.choice
          ? " विकल्प मूल सुपुर्दगी के समय से, या वह समय बीत चुका हो तो आपकी पुष्टि से, मूल वापसी समय तक लागू होगा।" : "";
      const decision = exception.choice === "REPLACED" ? "विकल्प की मंज़ूरी दर्ज है।" :
        exception.choice === "CANCELLED" ? "बुकिंग रद्द हुई।" : "ग्राहक का फैसला बाकी है।";
      recoveryStatus.textContent = `खराबी · ${exception.reason}।${alternative}${shorter} ${decision}`;
      if (!isOperator && exception.choice === null) {
        recovery.elements.choice.querySelector('[value="REPLACED"]').disabled =
          !exception.can_replace;
        if (exception.replacement_unit_id && !exception.can_replace) {
          recoveryStatus.textContent += " प्रस्तावित उपकरण अभी उपलब्ध नहीं है। बुकिंग रद्द कर सकते हैं।";
        }
        recovery.hidden = false;
      }
    }
    const agreed = step => checks.filter(check => check.phase === step && check.confirmed).length === 2;
    const dispute = checks.some(check => !check.confirmed);
    phase = agreed("HANDOVER") ? "RETURN" : "HANDOVER";
    const complete = agreed("RETURN");
    const currentChecks = checks.filter(check => check.phase === phase);
    const writtenByMe = currentChecks.some(check => check.buyer === !isOperator);
    inspection.hidden = complete || result.custody_phase === "HANDOVER" || (exception && exception.choice !== "REPLACED") || writtenByMe || (phase === "HANDOVER" && !result.handover_in_window)
      || (!isOperator && !currentChecks.some(check => !check.buyer));
    phaseLabel.textContent = `${phases[phase]} पर उपकरण और हिस्सों की जाँच`;
    const progress = result.custody_phase === "HANDOVER" ? "सुपुर्दगी की स्वतंत्र समीक्षा हुई। बुकिंग रद्द है।" :
      exception?.choice === "CANCELLED" ? "बुकिंग रद्द हुई।" :
      result.custody_reviewed ? "वापसी की स्वतंत्र समीक्षा दर्ज है।" : complete ? "दोनों पक्षों ने वापसी की पुष्टि की।" :
      phase === "HANDOVER" && exception && !exception.choice ? "खराबी पर ग्राहक का फैसला बाकी है।" :
      phase === "HANDOVER" && currentChecks.length === 1
        ? result.handover_overdue ? "सुपुर्दगी का समय बीत गया है। केंद्र की जाँच दर्ज है। स्वतंत्र समीक्षा बाकी है।"
          : "केंद्र की जाँच दर्ज है। ग्राहक की जाँच बाकी है।" :
      phase === "HANDOVER" && result.handover_overdue ? "सुपुर्दगी का समय बीत गया है। कोई जाँच दर्ज नहीं है।" :
      dispute ? "जाँच में अंतर दर्ज है। समीक्षा बाकी है।" :
      agreed("HANDOVER") ? "दोनों पक्षों ने सुपुर्दगी की पुष्टि की।" : "सुपुर्दगी की पुष्टि बाकी है।";
    status.textContent = `बुकिंग कोड ${booking}। ${progress} इस परीक्षण में किराया या जमा नहीं लिया गया।`;
    for (const check of checks) {
      const item = document.createElement("li");
      const actor = check.buyer ? "ग्राहक" : "केंद्र";
      item.textContent = `${phases[check.phase]} · ${actor} · ${check.confirmed ? "ठीक" : "अंतर"} · ${check.note}`;
      checksList.append(item);
    }
  }

  async function show(scope) {
    const result = await rpc("read_my_gaon_saathi_rental",{p_request_id:scope.id});
    if (!panel.isConnected || request !== scope) return false;
    clear();
    render(result);
    panel.hidden = false;
    title.focus();
    return true;
  }

  async function recover(scope,error) {
    if (scope !== request) return "";
    if ([401,403].includes(error.status)) {
      reset();
      return "इस खाते में किराये के मसौदे की अनुमति नहीं है।";
    }
    if (error.code !== "55000") throw error;
    clear();
    try {
      if (!await show(scope)) return "";
      return "किराये की उपलब्धता या स्थिति बदली है। फिर देखें।";
    } catch (refreshError) {
      if (scope === request) reset();
      throw refreshError;
    }
  }

  offer.addEventListener("submit",event => {
    event.preventDefault();
    const scope = request;
    if (!scope || !isOperator) return;
    const fields = offer.elements;
    const payload = {p_request_id:scope.id,p_unit_id:fields.unit.value,
      p_starts_at:fields.startAt.value+"+05:30",p_due_at:fields.dueAt.value+"+05:30",
      p_rental_minor:Math.round(fields.rent.valueAsNumber*100),p_deposit_minor:Math.round(fields.deposit.valueAsNumber*100)};
    const key = JSON.stringify(payload);
    if (attempt?.key !== key) attempt = {key,id:crypto.randomUUID()};
    run(async () => {
      try {
        if (await rpc("offer_gaon_saathi_rental",{...payload,p_term_id:attempt.id}) !== attempt.id) {
          throw new Error("Invalid rental offer reference");
        }
      } catch (error) {
        return recover(scope,error);
      }
      if (!await show(scope)) return "";
      attempt = null;
      return "किराये का भाव दर्ज हुआ।";
    });
  });

  book.addEventListener("submit",event => {
    event.preventDefault();
    const scope = request;
    const terms = snapshot?.terms;
    if (!scope || isOperator || !terms?.can_book || !book.elements.agreed.checked) return;
    run(async () => {
      try {
        const id = await rpc("book_my_gaon_saathi_rental",{p_request_id:scope.id,p_term_id:terms.id,
          p_rental_minor:terms.rental_minor,p_deposit_minor:terms.deposit_minor,p_confirmed:true});
        if (!uuidPattern.test(id)) throw new Error("Invalid rental booking");
        if (!await show(scope)) return "";
        if (snapshot.booking_id !== id) throw new Error("Rental booking reference changed");
        return "परीक्षण किराया बुक हुआ।";
      } catch (error) {
        return recover(scope,error);
      }
    });
  });

  failure.addEventListener("submit",event => {
    event.preventDefault();
    const scope = request;
    const booking = snapshot?.booking_id;
    const reason = failure.elements.reason.value.trim();
    if (!scope || !booking || !isOperator || !snapshot?.can_report_failure || !reason) return;
    const candidate = failure.elements.replacement.value || null;
    run(async () => {
      try {
        if (await rpc("report_gaon_saathi_rental_failure",{
          p_request_id:scope.id,p_booking_id:booking,p_replacement_unit_id:candidate,p_reason:reason
        }) !== booking) throw new Error("Invalid rental failure reference");
      } catch (error) {
        return recover(scope,error);
      }
      return await show(scope) ? "उपकरण की खराबी दर्ज हुई।" : "";
    });
  });

  recovery.elements.choice.addEventListener("change",() => {
    recovery.elements.confirmation.checked = false;
    const choice = recovery.elements.choice.value;
    const terms = snapshot?.terms;
    let explanation = "";
    if (choice === "REPLACED" && snapshot?.exception?.can_replace && terms) {
      const total = money.format((terms.rental_minor+terms.deposit_minor)/100);
      explanation = `विकल्प: ${snapshot.exception.replacement_asset}। मूल किराया और जमा का कुल ${total} ही रहेगा। अतिरिक्त शुल्क नहीं लगेगा।`;
    } else if (choice === "CANCELLED") {
      explanation = "मूल बुकिंग रद्द होगी और नया उपकरण बुक नहीं होगा। इस परीक्षण में कोई राशि नहीं ली गई, इसलिए कोई राशि वापस नहीं होगी।";
    }
    recoveryReview.textContent = explanation;
    recoveryReview.hidden = recoveryConfirmation.hidden = !explanation;
  });
  recovery.addEventListener("submit",event => {
    event.preventDefault();
    const scope = request;
    const booking = snapshot?.booking_id;
    const terms = snapshot?.terms;
    const choice = recovery.elements.choice.value;
    if (!scope || !booking || isOperator || !terms || snapshot.exception?.choice !== null ||
        !recovery.elements.confirmation.checked || !["REPLACED","CANCELLED"].includes(choice) ||
        (choice === "REPLACED" && !snapshot.exception.can_replace)) return;
    const payload = {p_request_id:scope.id,p_booking_id:booking,p_choice:choice,p_confirmed:true,
      p_replacement_unit_id:choice === "REPLACED" ? snapshot.exception.replacement_unit_id : null,
      p_rental_minor:terms.rental_minor,p_deposit_minor:terms.deposit_minor};
    run(async () => {
      recovery.hidden = true;
      try {
        if (await rpc("choose_my_gaon_saathi_rental_recovery",payload) !== booking) {
          throw new Error("Invalid rental recovery reference");
        }
      } catch (error) {
        return recover(scope,error);
      }
      try {
        if (!await show(scope)) return "";
      } catch (error) {
        if (scope !== request || !panel.isConnected) return "";
        if ([401,403].includes(error.status) || error.code === "42501") {
          reset();
          return "इस खाते में किराये के मसौदे की अनुमति नहीं है।";
        }
      }
      if (snapshot?.booking_id !== booking || snapshot.exception?.choice !== choice ||
          (choice === "REPLACED" && snapshot.exception.replacement_unit_id !== payload.p_replacement_unit_id)) {
        recovery.hidden = true;
        return "फैसले की पुष्टि बाकी है। स्थिति देखने के लिए अपना मसौदा फिर खोलें।";
      }
      return "किराये का फैसला दर्ज हुआ।";
    });
  });

  inspection.addEventListener("input",event => {
    if (event.target.getAttribute("aria-invalid")==="true") clearInspectionError();
  });
  inspection.addEventListener("submit",event => {
    event.preventDefault();
    const scope = request;
    const booking = snapshot?.booking_id;
    const condition = inspection.elements.condition.value;
    const note = inspection.elements.note.value.trim();
    if (inspection.hidden || !scope || !booking || !phase) return;
    clearInspectionError();
    if (!["OK","ISSUE"].includes(condition)) {
      showInspectionError(inspection.elements.condition,"उपकरण और हिस्सों की स्थिति चुनें।");
      return;
    }
    if (!note || note.length>inspection.elements.note.maxLength) {
      showInspectionError(inspection.elements.note,"जाँच का विवरण लिखें। अधिकतम 240 अक्षर रखें।");
      return;
    }
    const payload = {p_request_id:scope.id,p_booking_id:booking,p_phase:phase,
      p_confirmed:condition === "OK",p_condition_note:note};
    run(async () => {
      try {
        if (await rpc("record_gaon_saathi_rental_inspection",payload) !== booking) throw new Error("Invalid inspection reference");
      } catch (error) {
        return recover(scope,error);
      }
      return await show(scope) ? "उपकरण की जाँच दर्ज हुई।" : "";
    });
  });

  return {
    reset,
    async show(id) {
      reset();
      if (!uuidPattern.test(id)) throw new Error("Invalid rental draft");
      const scope = {id};
      request = scope;
      try {
        return await show(scope) ? "परीक्षण किराया खुला।" : "";
      } catch (error) {
        if (scope === request) reset();
        throw error;
      }
    }
  };
}
