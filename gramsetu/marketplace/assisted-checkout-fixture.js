import { mountAssistedSandboxOrderFixture } from "./assisted-sandbox-order-fixture.js";

const pageSize = 20;
const money = new Intl.NumberFormat("hi-IN", { style: "currency", currency: "INR" });

function validTerms(terms, quantity) {
  return terms && terms.currency === "INR" && terms.quantity === quantity &&
    Number.isFinite(terms.unit_price) && terms.unit_price > 0 &&
    Number.isSafeInteger(Math.round(terms.item_subtotal * 100)) &&
    Math.round(terms.item_subtotal * 100) === Math.round(terms.unit_price * 100) * quantity &&
    ["product_name", "sku_code", "seller_name", "pickup_location_name"].every(key =>
      typeof terms[key] === "string" && terms[key].trim());
}

export function mountAssistedCheckoutFixture(panel, { rpc, run, uuidPattern }) {
  panel.innerHTML = `
    <h4 id="gs-checkout-heading">केंद्र से सामान लेने की शर्तें</h4>
    <div class="gs-action-row">
      <button class="gs-action" type="button" data-gs-checkout-load>स्वीकृत सामान देखें</button>
      <button class="gs-action" type="button" data-gs-checkout-resume>पुष्ट शर्तें खोलें</button>
    </div>
    <form data-gs-checkout-offer-form hidden>
      <div class="gs-form-field"><label for="gs-checkout-offer">स्वीकृत प्रस्ताव चुनें</label>
        <select id="gs-checkout-offer" name="offer" required></select></div>
      <div class="gs-action-row">
        <button class="gs-action" type="submit">खरीद की शर्तें देखें</button>
        <button class="gs-action" type="button" data-gs-checkout-more hidden>और प्रस्ताव देखें</button>
      </div>
    </form>
    <section data-gs-checkout-terms hidden>
      <h5 tabindex="-1">प्रस्ताव की समीक्षा</h5>
      <dl></dl>
      <p class="gs-form-note">यह स्थानीय परीक्षण है। पुष्टि में केवल सामान की शर्तें दर्ज होंगी।</p>
      <form data-gs-checkout-confirm>
        <label><input name="confirm" type="checkbox" required> मैंने सामान, मात्रा और ऊपर दी गई कीमत देखी है।</label>
        <div class="gs-action-row"><button class="gs-action primary" type="submit">इन शर्तों की पुष्टि करें</button></div>
      </form>
      <div data-gs-order-handoff hidden>
        <p data-gs-confirmed-checkout-code></p>
        <button class="gs-action" type="button" data-gs-order-draft>निजी ऑर्डर मसौदा बनाएँ</button>
        <p data-gs-order-draft-result tabindex="-1" hidden></p>
        <section data-gs-sandbox-order hidden></section>
      </div>
    </section>`;
  const load = panel.querySelector("[data-gs-checkout-load]");
  const resume = panel.querySelector("[data-gs-checkout-resume]");
  const offerForm = panel.querySelector("[data-gs-checkout-offer-form]");
  const select = offerForm.querySelector("select");
  const more = panel.querySelector("[data-gs-checkout-more]");
  const review = panel.querySelector("[data-gs-checkout-terms]");
  const confirmForm = panel.querySelector("[data-gs-checkout-confirm]");
  const details = review.querySelector("dl");
  const handoff = review.querySelector("[data-gs-order-handoff]");
  const createDraft = handoff.querySelector("button");
  const checkoutCode = handoff.querySelector("[data-gs-confirmed-checkout-code]");
  const draftResult = handoff.querySelector("[data-gs-order-draft-result]");
  const sandbox = mountAssistedSandboxOrderFixture(panel.querySelector("[data-gs-sandbox-order]"), { rpc, run, money, uuidPattern });
  let request = null;
  let attempts = new Map();
  let reviewed = null;
  let cursor = null;

  function clearReview() {
    reviewed = null;
    review.hidden = true;
    details.replaceChildren();
    confirmForm.reset();
    handoff.hidden = true;
    createDraft.hidden = false;
    draftResult.hidden = true;
    draftResult.textContent = "";
    sandbox.reset();
  }

  function reset() {
    request = null;
    attempts = new Map();
    cursor = null;
    clearReview();
    offerForm.hidden = true;
    select.replaceChildren(new Option("चुनें", ""));
    more.hidden = true;
    load.hidden = false;
    resume.hidden = false;
    panel.hidden = true;
  }

  function showDraft(id) {
    createDraft.hidden = true;
    draftResult.textContent = `निजी ऑर्डर मसौदा कोड: ${id}`;
    draftResult.hidden = false;
    sandbox.show(id, reviewed.terms);
  }

  function showConfirmed() {
    checkoutCode.textContent = `पुष्ट चेकआउट कोड: ${reviewed.id}। केंद्र बदलने के लिए यह कोड पुराने ऑर्डर में डालें।`;
    confirmForm.reset();
    confirmForm.hidden = true;
    offerForm.hidden = true;
    load.hidden = true;
    resume.hidden = true;
    handoff.hidden = false;
    review.querySelector("h5").focus();
  }

  function renderReview(id, terms, confirmed) {
    for (const [label, value] of [
      ["सामान", terms.product_name], ["उत्पाद कोड", terms.sku_code],
      ["विक्रेता", terms.seller_name], ["लेने का केंद्र", terms.pickup_location_name],
      ["मात्रा", String(terms.quantity)], ["प्रति इकाई", money.format(terms.unit_price)],
      ["सामान का उप-योग", money.format(terms.item_subtotal)]
    ]) {
      const key = document.createElement("dt");
      const entry = document.createElement("dd");
      key.textContent = label;
      entry.textContent = value;
      details.append(key, entry);
    }
    reviewed = { id, terms };
    confirmForm.hidden = confirmed;
    review.hidden = false;
    if (confirmed) showConfirmed();
    else review.querySelector("h5").focus();
  }

  async function offers(append) {
    clearReview();
    const current = request;
    if (!current) return "";
    if (!append) {
      select.replaceChildren(new Option("चुनें", ""));
      offerForm.hidden = true;
      more.hidden = true;
      cursor = null;
      attempts.clear();
    }
    const rows = await rpc("list_my_gaon_saathi_checkout_offers", {
      p_request_id: current.draft_id, p_after_offer_id: cursor, p_limit: pageSize
    });
    if (!panel.isConnected || current !== request) return "";
    if (!Array.isArray(rows) || rows.length > pageSize || rows.some(row =>
      !uuidPattern.test(row?.offer_id) || row.terms?.offer_id !== row.offer_id ||
      !validTerms(row.terms, current.quantity))) {
      throw new Error("Invalid checkout offers");
    }
    for (const { offer_id, terms } of rows) {
      select.add(new Option(`${terms.product_name} · ${terms.seller_name} · ${money.format(terms.unit_price)} प्रति इकाई`, offer_id));
    }
    cursor = rows.at(-1)?.offer_id ?? cursor;
    offerForm.hidden = select.options.length === 1;
    more.hidden = rows.length < pageSize;
    if (offerForm.hidden) return "इस मसौदे के लिए कोई उपलब्ध प्रस्ताव नहीं मिला।";
    return "प्रस्ताव चुनें और पूरी शर्तें पढ़ें।";
  }

  load.addEventListener("click", () => run(() => offers(false)));
  resume.addEventListener("click", () => run(async () => {
    const current = request;
    if (!current) return "";
    let rows;
    try {
      rows = await rpc("read_my_gaon_saathi_order_handoff", { p_request_id: current.draft_id });
    } catch (error) {
      if (!panel.isConnected || current !== request) return "";
      if (![401,403].includes(error.status) && !["28000","42501"].includes(error.code)) throw error;
      reset();
      return "इस खाते को इस ऑर्डर मसौदे की अनुमति नहीं है।";
    }
    if (!panel.isConnected || current !== request) return "";
    if (Array.isArray(rows) && rows.length === 0) return "इस अनुरोध की शर्तें अभी पुष्ट नहीं हुई हैं।";
    const row = Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
    if (!uuidPattern.test(row?.checkout_id) || !row.confirmed_at || !validTerms(row.terms, current.quantity) ||
        (row.order_draft_id !== null && !uuidPattern.test(row.order_draft_id)) ||
        (row.replacement_for_order_id && !uuidPattern.test(row.replacement_for_order_id))) {
      throw new Error("Invalid checkout handoff");
    }
    clearReview();
    renderReview(row.checkout_id,row.terms,true);
    if (row.replacement_for_order_id) {
      createDraft.hidden = true;
      draftResult.hidden = false;
      draftResult.textContent = `केंद्र बदलने के लिए यह चेकआउट पुराने ऑर्डर ${row.replacement_for_order_id} में खोलें।`;
      return "केंद्र बदलने की पुष्ट शर्तें खुलीं।";
    }
    if (row.order_draft_id) showDraft(row.order_draft_id);
    return row.order_draft_id ? "पहले दर्ज निजी ऑर्डर मसौदा खुला।" : "पुष्ट शर्तें खुलीं।";
  }));
  createDraft.addEventListener("click", () => run(async () => {
    const snapshot = reviewed;
    if (!snapshot || handoff.hidden) return "";
    try {
      const id = await rpc("create_my_gaon_saathi_order_draft", {
        p_checkout_id: snapshot.id, p_customer_requested: true
      });
      if (!panel.isConnected || snapshot !== reviewed) return "";
      if (typeof id !== "string" || !uuidPattern.test(id)) throw new Error("Invalid order draft identifier");
      showDraft(id);
      draftResult.focus();
      return "निजी मसौदा दर्ज हुआ। ऑर्डर भेजा नहीं गया।";
    } catch (error) {
      if (error.code === "55000") return "मौजूदा कीमत या उपलब्धता की पुष्टि नहीं हुई। मसौदा दर्ज नहीं हुआ।";
      throw error;
    }
  }));
  more.addEventListener("click", () => run(() => offers(true)));
  select.addEventListener("change", clearReview);
  offerForm.addEventListener("submit", event => {
    event.preventDefault();
    const offerId = select.value;
    run(async () => {
      clearReview();
      const current = request;
      if (!current || !uuidPattern.test(offerId)) return "पहले कोई प्रस्ताव चुनें।";
      if (!attempts.has(offerId)) attempts.set(offerId, crypto.randomUUID());
      const id = attempts.get(offerId);
      const checkout = await rpc("prepare_my_gaon_saathi_checkout", {
        p_checkout_id: id, p_request_id: current.draft_id, p_offer_id: offerId
      });
      if (!panel.isConnected || current !== request) return "";
      if (checkout !== id) throw new Error("Unexpected checkout identifier");
      const rows = await rpc("read_my_gaon_saathi_checkout", { p_checkout_id: id });
      if (!panel.isConnected || current !== request) return "";
      const row = Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
      if (row?.checkout_id !== id || row.terms?.offer_id !== offerId || !validTerms(row.terms, current.quantity)) {
        throw new Error("Invalid checkout terms");
      }
      renderReview(id,row.terms,Boolean(row.confirmed_at));
      return row.confirmed_at ? "इन शर्तों की पुष्टि पहले दर्ज हो चुकी है।" : "शर्तें पढ़कर पुष्टि का विकल्प खुद चुनें।";
    });
  });

  confirmForm.addEventListener("submit", event => {
    event.preventDefault();
    const accepted = new FormData(confirmForm).get("confirm") === "on";
    run(async () => {
      const snapshot = reviewed;
      if (!snapshot || !accepted) return "पुष्टि करने के लिए शर्तें पढ़कर विकल्प चुनें।";
      try {
        const id = await rpc("confirm_my_gaon_saathi_checkout", {
          p_checkout_id: snapshot.id, p_reviewed_terms: snapshot.terms, p_customer_confirmed: true
        });
        if (id !== snapshot.id) throw new Error("Unexpected confirmation identifier");
      } catch (error) {
        confirmForm.reset();
        if (!panel.isConnected || snapshot !== reviewed) return "";
        if (error.code === "55000" || error.status === 409) {
          await offers(false);
          return "पेशकश या कीमत बदल गई है। नया प्रस्ताव खोलकर फिर से पुष्टि करें।";
        }
        throw error;
      }
      if (!panel.isConnected || snapshot !== reviewed) return "";
      showConfirmed();
      return "शर्तों की पुष्टि दर्ज हुई। कोई ऑर्डर या भुगतान शुरू नहीं हुआ।";
    });
  });

  return {
    reset,
    show(draft) {
      reset();
      if (draft.request_kind !== "supplies" || !Number.isInteger(draft.quantity) || draft.quantity < 1) return;
      request = draft;
      panel.hidden = false;
    }
  };
}
