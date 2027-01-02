const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const money = new Intl.NumberFormat("hi-IN", {style:"currency",currency:"INR"});
const time = new Intl.DateTimeFormat("hi-IN", {
  timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"
});
const pickupAccessDenied = error => [401,403].includes(error.status) || ["28000","42501"].includes(error.code);
const stalePickupReview = error => error.status === 409 || error.code === "55000";

function focusPickupResult(trigger, result) {
  if (document.activeElement === trigger || document.activeElement === document.body) {
    result.focus();
  }
}

export function formatPickupWindow(opens,closes) {
  const start = new Date(opens);
  const end = new Date(closes);
  if (!(start < end)) throw new Error("Invalid pickup window");
  return time.formatRange(start,end);
}

export function mountPickupWindowReview(card,{orderId,total,rpc,listRpc,replaceRpc,run,refresh}) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "gs-action";
  button.textContent = "सामान लेने का समय बदलें";
  const review = document.createElement("div");
  const params = {p_order_id: orderId};

  button.addEventListener("click", () => run(async () => {
    review.replaceChildren();
    const options = await rpc(listRpc,params);
    if (!card.isConnected) return "";
    if (!Array.isArray(options) || options.length > 20) throw new Error("Invalid pickup options");
    if (!options.length) return "अभी दूसरा समय उपलब्ध नहीं है। मौजूदा बुकिंग बनी हुई है।";

    const form = document.createElement("form");
    const label = document.createElement("label");
    label.textContent = "नया समय चुनें ";
    const select = document.createElement("select");
    select.required = true;
    select.add(new Option("समय चुनें",""));
    const current = options[0];
    if (typeof current?.current_slot_id !== "string" || !uuid.test(current.current_slot_id)) {
      throw new Error("Invalid current pickup slot");
    }
    const currentSlot = current.current_slot_id.toLowerCase();
    const currentOpens = Date.parse(current.current_opens_at);
    const currentCloses = Date.parse(current.current_closes_at);
    const previous = document.createElement("p");
    previous.textContent = "मौजूदा समय " + formatPickupWindow(currentOpens, currentCloses);
    const terms = document.createElement("p");
    terms.setAttribute("aria-live", "polite");
    const requests = new Map();
    const slots = new Set([currentSlot]);
    options.forEach((option,index) => {
      const slot = typeof option?.slot_id === "string" ? option.slot_id.toLowerCase() : "";
      if (!uuid.test(slot) || slots.has(slot) ||
          typeof option.current_slot_id !== "string" || option.current_slot_id.toLowerCase() !== currentSlot ||
          Date.parse(option.current_opens_at) !== currentOpens || Date.parse(option.current_closes_at) !== currentCloses ||
          option.currency !== "INR" || !Number.isFinite(option.pickup_fee) ||
          option.pickup_fee < 0 || option.total !== total) {
        throw new Error("Invalid pickup terms");
      }
      slots.add(slot);
      select.add(new Option(formatPickupWindow(option.opens_at,option.closes_at),String(index)));
    });
    select.addEventListener("change", () => {
      const option = options[select.value];
      terms.textContent = option ? `इसी केंद्र पर लेने का शुल्क ${money.format(option.pickup_fee)}। कुल रकम ${money.format(option.total)}।` : "";
    });
    const confirm = document.createElement("button");
    confirm.type = "submit";
    confirm.className = "gs-action primary";
    confirm.textContent = "नए समय की पुष्टि करें";
    label.append(select);
    form.append(previous,label,terms,confirm);
    form.addEventListener("submit", event => {
      event.preventDefault();
      const option = options[select.value];
      if (!option) return;
      if (!requests.has(option.slot_id)) requests.set(option.slot_id,crypto.randomUUID());
      run(async () => {
        let slot;
        try {
          slot = await rpc(replaceRpc,{
            ...params,p_request_id: requests.get(option.slot_id),p_reviewed_option: option
          });
        } catch (error) {
          if (!form.isConnected) return "";
          if (pickupAccessDenied(error)) {
            review.replaceChildren();
            return "इस बुकिंग का समय बदलने की अनुमति नहीं है।";
          }
          if (!stalePickupReview(error)) throw error;
          review.replaceChildren();
          await refresh();
          return "समय के विकल्प बदल गए हैं। मौजूदा बुकिंग और नए विकल्प देखें।";
        }
        if (!card.isConnected) return "";
        if (slot !== option.slot_id) throw new Error("Invalid pickup confirmation");
        await refresh();
        return "बुकिंग की मौजूदा स्थिति दिखाई गई।";
      }, "बदलाव की पुष्टि नहीं मिली। मौजूदा समय देखने के लिए ऑर्डर फिर खोलें।");
    });
    review.append(form);
    focusPickupResult(button,select);
    return "नया समय चुनें। पुष्टि से पहले मौजूदा बुकिंग बनी रहेगी।";
  }, "समय के विकल्प नहीं खुल सके। कोई बदलाव नहीं भेजा गया।"));
  card.append(button,review);
}

export function mountPickupCentreReview(card,{orderId,rpc,run,listRpc,replaceRpc,refresh,onComparison}) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "gs-action";
  button.textContent = "दूसरे केंद्र के विकल्प देखें";
  const section = document.createElement("section");
  const details = (term, headingText) => {
    const opens = Date.parse(term?.opens_at);
    const closes = Date.parse(term?.closes_at);
    if (typeof term?.site !== "string" || !term.site.trim() ||
        typeof term.operator !== "string" || !term.operator.trim() || !(opens < closes) ||
        term.currency !== "INR" || !Number.isFinite(term.pickup_fee) || term.pickup_fee < 0 ||
        !Number.isFinite(term.total) || term.total < term.pickup_fee) {
      throw new Error("Invalid pickup quote");
    }
    const heading = document.createElement("h5");
    heading.textContent = headingText;
    const summary = document.createElement("p");
    summary.textContent = `${term.site} · संचालक ${term.operator} · ${formatPickupWindow(opens, closes)} · केंद्र शुल्क ${money.format(term.pickup_fee)} · कुल ${money.format(term.total)}`;
    return [heading, summary];
  };

  button.addEventListener("click", () => run(async () => {
    section.replaceChildren();
    onComparison?.(null);
    const terms = await rpc(listRpc, {p_order_id: orderId});
    if (!card.isConnected) return "";
    if (terms === null) return "इस ऑर्डर के लिए दूसरे केंद्र के विकल्प अब उपलब्ध नहीं हैं।";
    if (!Array.isArray(terms.options) || terms.options.length > 20) throw new Error("Invalid pickup options");
    const [heading, current] = details(terms.current, "मौजूदा बुकिंग");
    const options = terms.options.map(term => {
      const option = document.createElement("section");
      option.append(...details(term, "दूसरे केंद्र की अनुमानित रकम"));
      if (!replaceRpc) return option;
      const quote = term.quote;
      if (!uuid.test(terms.current.slot_id) || !uuid.test(quote?.pickup_slot_id) ||
          !uuid.test(quote?.pickup_approval_id)) throw new Error("Invalid pickup references");
      const confirm = document.createElement("button");
      confirm.type = "button";
      confirm.className = "gs-action";
      confirm.textContent = "इस केंद्र और रकम की पुष्टि करें";
      confirm.setAttribute("aria-label", `${term.site} और दिखाई गई रकम की पुष्टि करें`);
      let requestId;
      confirm.addEventListener("click", () => run(async () => {
        requestId ??= crypto.randomUUID();
        let replacement;
        try {
          replacement = await rpc(replaceRpc, {
            p_order_id: orderId, p_request_id: requestId,
            p_reviewed_current: terms.current, p_reviewed_option: term, p_confirmed: true
          });
        } catch (error) {
          if (!option.isConnected) return "";
          if (pickupAccessDenied(error)) {
            section.replaceChildren();
            return "इस बुकिंग का केंद्र बदलने की अनुमति नहीं है।";
          }
          if (!stalePickupReview(error)) throw error;
          section.replaceChildren();
          try {
            await refresh();
          } catch {
            return "केंद्र के विकल्प या शुल्क बदल गए हैं। मौजूदा बुकिंग देखने के लिए ऑर्डर फिर खोलें।";
          }
          return "केंद्र के विकल्प या शुल्क बदल गए हैं। मौजूदा बुकिंग और नए विकल्प देखें।";
        }
        if (!card.isConnected) return "";
        if (!uuid.test(replacement) || replacement === orderId) throw new Error("Invalid replacement");
        section.replaceChildren();
        try {
          if (await refresh(replacement)) return "बुकिंग नए केंद्र पर दर्ज हुई। नीचे उसकी मौजूदा स्थिति देखें।";
        } catch {
          // The confirmation came back, but the linked order still needs to be read.
        }
        return "नई बुकिंग की स्थिति अभी नहीं मिली। ऑर्डर फिर खोलें।";
      }, "केंद्र बदलने की पुष्टि नहीं मिली। इसी विकल्प से दोबारा कोशिश करें या ऑर्डर फिर खोलें।"));
      option.append(confirm);
      return option;
    });
    heading.tabIndex = -1;
    section.append(heading, current, ...options);
    focusPickupResult(button,heading);
    if (!options.length) return "अभी कोई दूसरा केंद्र उपलब्ध नहीं है। आपकी बुकिंग जस की तस है।";
    onComparison?.(terms);
    return replaceRpc ? "नया केंद्र चुनने से पहले समय, शुल्क और कुल रकम देख लें।" :
      "तुलना पूरी है। पुष्टि से पहले आपकी बुकिंग जस की तस है।";
  }, "केंद्र के विकल्प नहीं खुल सके। फिर कोशिश करें।"));
  card.append(button, section);
}
