import { formatPickupWindow } from "./pickup-window-review.js";
import { readWithLocalHindiVoice } from "./local-hindi-speech.js";

const localTime = new Intl.DateTimeFormat("hi-IN", {
  timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short"
});

function validWindow(slot) {
  return typeof slot?.opens_at === "string" && typeof slot.closes_at === "string" &&
    Date.parse(slot.opens_at + "Z") < Date.parse(slot.closes_at + "Z");
}

function formatWindow(slot) {
  return localTime.formatRange(new Date(slot.opens_at + "Z"), new Date(slot.closes_at + "Z"));
}

export function mountAssistedSandboxOrderFixture(panel, { rpc, run, money, uuidPattern, onReplacement, onReplacementRejected }) {
  panel.innerHTML = `
    <button class="gs-action" type="button" data-gs-sandbox-load>परीक्षण ऑर्डर के विकल्प देखें</button>
    <form data-gs-sandbox-slot hidden>
      <div class="gs-form-field"><label for="gs-sandbox-slot">लेने का समय चुनें</label>
        <select id="gs-sandbox-slot" required></select></div>
      <button class="gs-action" type="submit">अंतिम रकम देखें</button>
    </form>
    <section data-gs-sandbox-quote hidden>
      <h5 tabindex="-1">परीक्षण ऑर्डर की अंतिम समीक्षा</h5>
      <dl></dl>
      <button class="gs-action" type="button" data-gs-sandbox-listen>लेने का समय और कुल रकम सुनें</button>
      <p data-gs-sandbox-audio aria-live="polite"></p>
      <form>
        <label><input name="confirm" type="checkbox" required> मैंने समय और पूरी रकम की जाँच की है।</label>
        <div class="gs-action-row"><button class="gs-action primary" type="submit">परीक्षण ऑर्डर दर्ज करें</button></div>
      </form>
    </section>
    <p data-gs-sandbox-order-result tabindex="-1" hidden></p>`;
  const load = panel.querySelector("[data-gs-sandbox-load]");
  const slots = panel.querySelector("[data-gs-sandbox-slot]");
  const select = slots.querySelector("select");
  const review = panel.querySelector("[data-gs-sandbox-quote]");
  const details = review.querySelector("dl");
  const listen = review.querySelector("[data-gs-sandbox-listen]");
  const audioStatus = review.querySelector("[data-gs-sandbox-audio]");
  const submit = review.querySelector("form");
  const confirmButton = submit.querySelector("button");
  const result = panel.querySelector("[data-gs-sandbox-order-result]");
  let draft = null;
  let reviewed = null;
  let quoteSpoken = false;
  function clearQuote() {
    if (quoteSpoken) window.speechSynthesis?.cancel();
    quoteSpoken = false;
    reviewed = null;
    review.hidden = true;
    details.replaceChildren();
    audioStatus.textContent = "";
    submit.reset();
  }

  function reset() {
    draft = null;
    panel.hidden = true;
    load.hidden = false;
    slots.hidden = true;
    select.replaceChildren(new Option("चुनें", ""));
    result.hidden = true;
    result.textContent = "";
    clearQuote();
  }

  function showOrder(id) {
    clearQuote();
    slots.hidden = true;
    load.hidden = true;
    result.textContent = `परीक्षण ऑर्डर कोड: ${id}`;
    result.hidden = false;
    result.focus();
  }

  async function loadSlots() {
    clearQuote();
    slots.hidden = true;
    select.replaceChildren(new Option("चुनें", ""));
    const current = draft;
    if (!current) return "";
    const response = await rpc("read_my_gaon_saathi_sandbox_order_options", { p_order_draft_id: current.id });
    if (!panel.isConnected || current !== draft) return "";
    if (!Array.isArray(response?.slots) || response.slots.length > 20 || response.slots.some(slot =>
      !uuidPattern.test(slot?.pickup_slot_id) || !validWindow(slot))) {
      throw new Error("Invalid sandbox pickup options");
    }
    if (response.order_id !== null) {
      if (!uuidPattern.test(response.order_id) || response.slots.length) throw new Error("Invalid sandbox order");
      if (current.replacement) await onReplacement(response.order_id);
      else showOrder(response.order_id);
      return "पहले दर्ज परीक्षण ऑर्डर खुला।";
    }
    for (const slot of response.slots) select.add(new Option(formatWindow(slot),slot.pickup_slot_id));
    slots.hidden = !response.slots.length;
    if (slots.hidden) return "यहाँ लेने का कोई समय उपलब्ध नहीं है।";
    return "लेने का समय चुनें और अंतिम रकम देखें।";
  }

  load.addEventListener("click", () => run(loadSlots));
  select.addEventListener("change", clearQuote);
  listen.addEventListener("click", () => {
    if (!reviewed || review.hidden) return;
    const text = Array.from(details.querySelectorAll("dt"), term =>
      `${term.textContent} ${term.nextElementSibling.textContent}।`).join(" ");
    if (readWithLocalHindiVoice(text)) {
      quoteSpoken = true;
      audioStatus.textContent = "";
    } else {
      audioStatus.textContent = "इस डिवाइस पर हिंदी आवाज़ उपलब्ध नहीं है। समय और रकम ऊपर लिखी हैं।";
    }
  });
  slots.addEventListener("submit", event => {
    event.preventDefault();
    const slot = select.value;
    run(async () => {
      clearQuote();
      const current = draft;
      if (!current || !uuidPattern.test(slot)) return "लेने का समय चुनें।";
      const quote = await rpc("read_my_gaon_saathi_sandbox_order_quote", {
        p_order_draft_id: current.id, p_slot_id: slot
      });
      if (!panel.isConnected || current !== draft) return "";
      const subtotal = quote?.checkout_terms?.item_subtotal;
      const amounts = [subtotal, quote?.tax_total, quote?.pickup_fee, quote?.grand_total];
      if (quote?.pickup_slot_id !== slot || !validWindow(quote) ||
          quote.checkout_terms?.listing_id !== current.terms.listing_id ||
          quote.checkout_terms?.quantity !== current.terms.quantity || quote.checkout_terms?.currency !== "INR" ||
          (current.replacement && (quote.checkout_terms.offer_id !== current.terms.offer_id ||
            quote.checkout_terms.pickup_location_id !== current.terms.pickup_location_id)) ||
          subtotal !== current.terms.item_subtotal ||
          amounts.some(amount => !Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(Math.round(amount * 100))) ||
          amounts.slice(0, 3).reduce((sum, amount) => sum + Math.round(amount * 100), 0) !==
            Math.round(quote.grand_total * 100)) {
        throw new Error("Invalid sandbox quote");
      }
      const previous = current.replacement?.current;
      const pickupDetails = previous ? [
        ["पुराना केंद्र",previous.site],
        ["पुराना समय",formatPickupWindow(previous.opens_at,previous.closes_at)],
        ["पुराना केंद्र शुल्क",money.format(previous.pickup_fee)],["पुरानी कुल रकम",money.format(previous.total)],
        ["नया केंद्र",quote.checkout_terms.pickup_location_name]
      ] : [];
      for (const [label, value] of [
        ...pickupDetails,["लेने का समय", formatWindow(quote)], ["सामान का उप-योग", money.format(subtotal)],
        ["कर", money.format(quote.tax_total)], ["केंद्र शुल्क", money.format(quote.pickup_fee)],
        ["कुल रकम", money.format(quote.grand_total)]
      ]) {
        const key = document.createElement("dt");
        const entry = document.createElement("dd");
        key.textContent = label;
        entry.textContent = value;
        details.append(key, entry);
      }
      reviewed = {quote,requestId: current.replacement ? crypto.randomUUID() : null};
      review.hidden = false;
      review.querySelector("h5").focus();
      return "समय और कुल रकम की पुष्टि करें। परीक्षण में भुगतान नहीं होगा।";
    });
  });

  submit.addEventListener("submit", event => {
    event.preventDefault();
    const accepted = new FormData(submit).get("confirm") === "on";
    run(async () => {
      const current = draft;
      const quote = reviewed?.quote;
      if (!current || !quote || !accepted) return "पहले समय और कुल रकम की पुष्टि करें।";
      let order;
      try {
        const terms = {p_order_draft_id:current.id,p_slot_id:quote.pickup_slot_id,p_reviewed_quote:quote};
        const replacement = current.replacement;
        order = replacement
          ? await rpc("replace_my_gaon_saathi_pickup_centre", {
              ...terms,p_order_id:replacement.orderId,p_request_id:reviewed.requestId,
              p_reviewed_current:replacement.current,p_confirmed:true
            })
          : await rpc("submit_my_gaon_saathi_sandbox_order", {...terms,p_customer_confirmed:true});
      } catch (error) {
        submit.reset();
        if (!panel.isConnected || current !== draft) return "";
        const stale = error.code === "55000" || error.status === 409;
        const denied = [401,403].includes(error.status) || ["28000","42501"].includes(error.code);
        if (current.replacement && (stale || denied)) {
          reset();
          try {
            await onReplacementRejected({orderId:current.replacement.orderId,denied});
          } catch {
            return "पुरानी बुकिंग या नया विकल्प बदल गया। ‘स्थिति देखें’ से बुकिंग फिर खोलें।";
          }
          return denied ? "इस बुकिंग का केंद्र बदलने की अनुमति नहीं है।" :
            "पुरानी बुकिंग या नया विकल्प बदल गया। केंद्र की तुलना फिर से खोलें।";
        }
        if (stale) {
          await loadSlots();
          return "समय, शुल्क या उपलब्धता बदल गई है। नया विकल्प चुनकर फिर से पुष्टि करें।";
        }
        throw error;
      }
      if (!panel.isConnected || current !== draft) return "";
      if (typeof order !== "string" || !uuidPattern.test(order)) throw new Error("Invalid sandbox order");
      if (current.replacement) {
        if (order === current.replacement.orderId) throw new Error("Invalid replacement order");
        reset();
        try {
          if (await onReplacement(order)) return "परीक्षण बुकिंग नए केंद्र पर दर्ज हुई। कोई भुगतान नहीं हुआ।";
        } catch {
          // Wait for a linked receipt before confirming the new booking in the UI.
        }
        return "नई बुकिंग की स्थिति अभी नहीं मिली। ‘स्थिति देखें’ से ऑर्डर फिर खोलें।";
      }
      showOrder(order);
      return "परीक्षण ऑर्डर दर्ज हुआ। कोई भुगतान नहीं हुआ।";
    });
  });

  return {
    reset,
    show(id, terms, replacement = null) {
      reset();
      draft = { id, terms, replacement };
      confirmButton.textContent = replacement ? "नए केंद्र पर बुकिंग की पुष्टि करें" : "परीक्षण ऑर्डर दर्ज करें";
      panel.hidden = false;
    }
  };
}
