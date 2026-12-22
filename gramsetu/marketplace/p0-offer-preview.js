const money = new Intl.NumberFormat("hi-IN", {style:"currency",currency:"INR"});
const deadline = new Intl.DateTimeFormat("hi-IN", {
  timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"
});
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function validOffer(offer, base, quantity) {
  return uuid.test(offer?.id) && typeof offer.title === "string" && offer.title.trim() &&
    Number.isSafeInteger(offer.minimum_quantity) && offer.minimum_quantity > 0 &&
    offer.minimum_quantity <= quantity && Number.isSafeInteger(offer.discount_minor) &&
    offer.discount_minor > 0 && offer.payable_minor === base-offer.discount_minor &&
    Number.isSafeInteger(offer.funding_revision) && offer.funding_revision>0 &&
    [offer.gramsetu_contribution_minor,offer.seller_contribution_minor].every(amount=>Number.isSafeInteger(amount) && amount>=0) &&
    offer.discount_minor===offer.gramsetu_contribution_minor+offer.seller_contribution_minor &&
    offer.payable_minor > 0 && offer.combinable === false && Number.isFinite(Date.parse(offer.valid_until));
}

const formatMinor = minor => money.format(minor/100);

export function mountP0OfferPreview(panel, rpc, run, setSelection) {
  const status = panel.querySelector("[aria-live]");
  const choices = panel.querySelector("[data-offer-choices]");
  const selected = panel.querySelector("[data-selected-offer]");
  const remove = panel.querySelector("[data-remove-offer]");
  let current;
  let selectedButton;

  function clear() {
    current = null;
    selectedButton = null;
    choices.replaceChildren();
    status.textContent = "";
    selected.textContent = "";
    remove.hidden = true;
    panel.hidden = true;
  }

  async function load(input) {
    const quote = input.quote;
    return rpc("review_my_franchise_p0_offers",{
      p_handoff_id:input.handoff,p_slot_id:quote.pickup_slot_id,p_quantity:quote.quantity,
      p_reviewed_quote:quote,
      ...(input.requested && {p_selected_offer:input.requested})
    });
  }

  function showChoices(result, input) {
    const base = Math.round(input.quote.grand_total * 100);
    if (result?.currency !== "INR" || result.base_total_minor !== base ||
        !Array.isArray(result.offers) || result.offers.length > 8 ||
        result.offers.some(offer => !validOffer(offer,base,input.quote.quantity))) {
      throw new Error("Invalid offer preview");
    }
    const lowest = Math.min(...result.offers.map(offer => offer.payable_minor));
    const cards = result.offers.map(offer => {
      const card = document.createElement("article");
      card.className = "gs-card";
      const title = document.createElement("h5");
      title.textContent = offer.title;
      const terms = document.createElement("p");
      terms.textContent = `छूट ${formatMinor(offer.discount_minor)} · GramSetu का हिस्सा ${formatMinor(offer.gramsetu_contribution_minor)} · विक्रेता का हिस्सा ${formatMinor(offer.seller_contribution_minor)} · कम-से-कम ${offer.minimum_quantity} बिक्री इकाई · अकेले लागू · ${deadline.format(new Date(offer.valid_until))} तक`;
      const total = document.createElement("p");
      total.textContent = `ऑफ़र के बाद कुल देय ${formatMinor(offer.payable_minor)}` +
        (offer.payable_minor === lowest ? " · सबसे कम परीक्षण रकम" : "");
      const choose = document.createElement("button");
      choose.type = "button";
      choose.className = "gs-action";
      choose.textContent = "यह ऑफ़र चुनें";
      choose.addEventListener("click", () => run(async focusAfter => {
        try {
          const reviewed = await load({...input,requested:offer});
          if (!panel.isConnected || current !== input) return "";
          if (!validOffer(reviewed?.selected,base,input.quote.quantity) ||
              Object.keys(offer).some(key => reviewed.selected[key] !== offer[key])) {
            throw new Error("Invalid selected offer");
          }
          setSelection(true);
          selectedButton = choose;
          selected.textContent = `चुना गया परीक्षण ऑफ़र: ${offer.title} · कुल देय ${formatMinor(offer.payable_minor)}`;
          remove.hidden = false;
          status.textContent = "ऑफ़र की रकम की समीक्षा करें। इस चुनाव से ऑर्डर दर्ज नहीं होगा।";
          focusAfter(remove);
        } catch {
          if (panel.isConnected && current === input) {
            status.textContent = "ऑफ़र या रकम बदल गई। पूरी रकम फिर देखें और अपना ऑफ़र चुनें।";
            focusAfter(choose);
          }
        }
        return "";
      }));
      card.append(title,terms,total,choose);
      return card;
    });
    choices.replaceChildren(...cards);
    status.textContent = cards.length
      ? "परीक्षण के लिए अपना ऑफ़र चुनें।"
      : "इस समय कोई पात्र परीक्षण ऑफ़र नहीं है।";
  }

  remove.addEventListener("click", () => {
    const restoreFocus = document.activeElement === remove;
    setSelection(false);
    selected.textContent = "";
    remove.hidden = true;
    status.textContent = "मूल रकम की समीक्षा फिर से खुल गई।";
    if (restoreFocus) selectedButton?.focus();
    selectedButton = null;
  });

  return {
    clear,
    async show(input) {
      clear();
      current = input;
      panel.hidden = false;
      status.textContent = "पात्र परीक्षण ऑफ़र देख रहे हैं।";
      try {
        const result = await load(input);
        if (!panel.isConnected || current !== input) return;
        if (result?.selected !== null) throw new Error("Unexpected default offer");
        showChoices(result,input);
      } catch {
        if (panel.isConnected && current === input) status.textContent = "ऑफ़र की जाँच फिर से करने के लिए पूरी रकम देखें।";
      }
    }
  };
}
