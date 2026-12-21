import { clearP0Bag, readP0Bag } from "./p0-city-catalogue.js";
import { mountP0OfferPreview } from "./p0-offer-preview.js";
import { isHostedP0Enabled } from "./backend.js";
import { callP0PickupRpc, p0PickupEnabled } from "./p0-pickup-transport.js";
import { fixtureEnabled } from "./fixture-api.js";

const flag = "gs_franchise_pickup";
export const p0BuyerTerms = Object.freeze({
  version:"P0-BUYER-1",
  text:"यह GramSetu का परीक्षण है। केवल नमूना सामान और परीक्षण पिकअप इस्तेमाल करें। कोई वास्तविक रकम, माल या कानूनी अधिकार नहीं मिलेगा। ऑर्डर से पहले पैक, कुल कीमत और पिकअप समय देखें।"
});
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const money = new Intl.NumberFormat("hi-IN", { style: "currency", currency: "INR" });
const time = new Intl.DateTimeFormat("hi-IN", {
  timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short"
});

export function franchisePickupFixtureEnabled(role, tab) {
  return role === "customer" && tab === "cart" && p0PickupEnabled(flag);
}

function validQuote(quote, quantity) {
  return ["listing_id", "pickup_approval_id", "pickup_slot_id"].every(key => uuid.test(quote?.[key])) &&
    ["product_name", "seller_name", "origin_activity", "origin_district", "origin_village",
      "pickup_site_name", "pickup_operator_name"].every(key => typeof quote[key] === "string" && quote[key].trim()) &&
    quote.quantity === quantity && quote.currency === "INR" &&
    typeof quote.opens_at === "string" && typeof quote.closes_at === "string" &&
    Date.parse(quote.opens_at + "Z") < Date.parse(quote.closes_at + "Z") &&
    ["unit_price", "subtotal", "tax_total", "pickup_fee", "grand_total"].every(key => {
      const amount = quote[key];
      return Number.isFinite(amount) && amount >= 0 && Number.isSafeInteger(Math.round(amount * 100));
    }) &&
    Math.round(quote.unit_price * 100) * quantity === Math.round(quote.subtotal * 100) &&
    ["subtotal", "tax_total", "pickup_fee"].reduce((sum, key) => sum + Math.round(quote[key] * 100), 0) ===
      Math.round(quote.grand_total * 100);
}

function windowText(quote) {
  return time.formatRange(new Date(quote.opens_at + "Z"), new Date(quote.closes_at + "Z"));
}

export function mountFranchisePickupFixture(panel) {
  if (!p0PickupEnabled(flag)) return;
  const p0 = p0PickupEnabled("gs_p0_city");
  const rpc = (name, args = {}) => callP0PickupRpc(flag, name, args);
  panel.innerHTML = `
    <h3>शहर के फ्रेंचाइज़ केंद्र से सामान लें</h3>
    <p>${isHostedP0Enabled() ? "अलग परीक्षण वातावरण। इससे कोई वास्तविक भुगतान नहीं होगा।" : "स्थानीय परीक्षण। इससे कोई भुगतान नहीं होगा।"}</p>
    ${isHostedP0Enabled() ? '<a class="gs-action" href="#/apply/producer">परीक्षण खाते में साइन इन करें</a>' : ""}
    <p role="status"></p>
    <form data-p0-buyer hidden>
      <h4>परीक्षण खरीदार पंजीकरण</h4>
      <p></p>
      <label><input type="checkbox" name="accepted" required> मैंने ये परीक्षण शर्तें पढ़ीं और स्वीकार कीं।</label>
      <button class="gs-action" type="submit">परीक्षण खरीदार पंजीकरण करें</button>
    </form>
    <form data-quantity hidden>
      <label>स्वीकृत लिस्टिंग का कोड (वैकल्पिक) <input name="handoff" maxlength="36"></label>
      <label>कितने चाहिए <input name="quantity" type="number" min="1" step="1" value="1" required></label>
      <button class="gs-action" type="submit">केंद्र और समय देखें</button>
    </form>
    <form data-options hidden>
      <label>सामान, केंद्र और समय <select name="option" required></select></label>
      <button class="gs-action" type="submit">पूरी रकम देखें</button>
    </form>
    <section data-review hidden>
      <h4 tabindex="-1">परीक्षण ऑर्डर की समीक्षा</h4>
      <dl></dl>
      <section data-p0-offer-preview hidden aria-label="पात्र परीक्षण ऑफ़र">
        <h4>पात्र परीक्षण ऑफ़र</h4>
        <p aria-live="polite"></p>
        <div data-offer-choices></div>
        <p data-selected-offer></p>
        <button class="gs-action" type="button" data-remove-offer hidden>मूल रकम पर लौटें</button>
      </section>
      <form>
        <label><input name="accepted" type="checkbox" required> मैंने केंद्र, समय और पूरी रकम देख ली है।</label>
        <button class="gs-action primary" type="submit">परीक्षण ऑर्डर दर्ज करें</button>
      </form>
    </section>`;
  const status = panel.querySelector("[role=status]");
  const enrollment = panel.querySelector("[data-p0-buyer]");
  enrollment.querySelector("p").textContent = p0BuyerTerms.text;
  const quantity = panel.querySelector("[data-quantity]");
  quantity.elements.handoff.required = p0;
  if (p0) {
    quantity.querySelector("label").firstChild.textContent = "स्वीकृत परीक्षण लिस्टिंग का कोड ";
    const bag = readP0Bag();
    if (bag) {
      quantity.elements.handoff.value = bag.handoff;
      quantity.elements.quantity.value = bag.quantity;
    }
  }
  const options = panel.querySelector("[data-options]");
  const select = options.elements.option;
  const review = panel.querySelector("[data-review]");
  const details = review.querySelector("dl");
  const confirm = review.querySelector("form");
  let listed = [];
  let handoff = "";
  let reviewed = null;
  let pending = false;
  const offerPreview = p0 && !isHostedP0Enabled() && fixtureEnabled("gs_offer_preview") &&
    mountP0OfferPreview(review.querySelector("[data-p0-offer-preview]"),rpc,run,active => {
      if (!reviewed) return;
      reviewed.offerPreviewActive = active;
      confirm.reset();
      confirm.hidden = active;
    });

  function clearReview() {
    reviewed = null;
    details.replaceChildren();
    confirm.reset();
    confirm.hidden = false;
    if (offerPreview) offerPreview.clear();
    review.hidden = true;
  }

  function clearOptions() {
    listed = [];
    handoff = "";
    select.replaceChildren();
    options.hidden = true;
    clearReview();
  }

  async function run(task) {
    if (pending || !panel.isConnected) return;
    pending = true;
    const fields = [...panel.querySelectorAll("button,input,select")];
    fields.forEach(field => { field.disabled = true; });
    try {
      const message = await task();
      if (panel.isConnected) status.textContent = message;
    } catch {
      if (panel.isConnected) status.textContent = "जवाब नहीं मिला। फिर कोशिश करें।";
    } finally {
      pending = false;
      fields.forEach(field => { field.disabled = false; });
    }
  }

  quantity.elements.quantity.addEventListener("input", clearOptions);
  quantity.elements.handoff.addEventListener("input", clearOptions);
  quantity.addEventListener("submit", event => {
    event.preventDefault();
    const count = quantity.elements.quantity.valueAsNumber;
    const code = quantity.elements.handoff.value.trim().toLowerCase();
    if (!Number.isInteger(count) || count < 1) return;
    run(async () => {
      clearOptions();
      if ((p0 || code) && !uuid.test(code)) return "स्वीकृत लिस्टिंग का सही कोड डालें।";
      const choices = code ? await rpc("list_my_reviewed_franchise_pickups",{p_handoff_id:code,p_quantity:count}) :
        await rpc("list_my_franchise_sandbox_pickup_options",{p_quantity:count});
      if (!panel.isConnected) return "";
      if (!Array.isArray(choices) || choices.length > 20 || choices.some(quote => !validQuote(quote,count))) {
        throw new Error("Invalid pickup options");
      }
      if (!choices.length) return "अभी कोई केंद्र और समय उपलब्ध नहीं है।";
      listed = choices;
      handoff = code;
      select.add(new Option("विकल्प चुनें", ""));
      choices.forEach((quote, index) => select.add(new Option(
        `${quote.product_name} · ${quote.pickup_site_name} · ${windowText(quote)}`, String(index))));
      options.hidden = false;
      return "केंद्र और समय चुनें।";
    });
  });

  select.addEventListener("change", clearReview);
  options.addEventListener("submit", event => {
    event.preventDefault();
    const choice = select.value === "" ? null : listed[Number(select.value)];
    if (!choice) return;
    run(async () => {
      clearReview();
      const quote = await (handoff ? rpc("read_my_reviewed_franchise_pickup",{
        p_handoff_id:handoff,p_slot_id:choice.pickup_slot_id,p_quantity:choice.quantity
      }) : rpc("read_my_franchise_sandbox_pickup_quote",{
        p_listing_id:choice.listing_id,p_pickup_approval_id:choice.pickup_approval_id,
        p_slot_id:choice.pickup_slot_id,p_quantity:choice.quantity
      }));
      if (!panel.isConnected) return "";
      if (!validQuote(quote, choice.quantity) ||
          ["listing_id","pickup_approval_id","pickup_slot_id"].some(key => quote[key] !== choice[key])) {
        throw new Error("Invalid pickup quote");
      }
      const pack = p0 ? await rpc("read_franchise_p0_pack",{p_handoff_id:handoff}) : null;
      if (!panel.isConnected) return "";
      if (p0 && (pack?.sku_code !== quote.sku_code || pack.name !== quote.product_name ||
        (pack.net_quantity !== null && (!Number.isFinite(pack.net_quantity) || pack.net_quantity <= 0)))) {
        throw new Error("Invalid product pack");
      }
      const packLabel = pack?.net_quantity && pack.quantity_unit ? pack.net_quantity+" "+pack.quantity_unit : "एक बिक्री इकाई";
      const unitRate = pack?.net_quantity && pack.quantity_unit ? money.format(quote.unit_price/pack.net_quantity)+" / "+pack.quantity_unit : "";
      const origin = {GROWN:"उगाया",HARVESTED:"काटा",MADE:"बनाया",PROCESSED:"प्रसंस्करण",PACKED:"पैक किया",ASSEMBLED:"जोड़ा"};
      for (const [label, value] of [
        ["सामान", quote.product_name], ["मात्रा", quote.quantity], ["विक्रेता", quote.seller_name],
        ...(p0 ? [["SKU",pack.sku_code],["पैक",packLabel],["प्रति पैक",money.format(quote.unit_price)],
          ...(unitRate ? [["प्रति-मात्रा भाव",unitRate]] : [])] : []),
        ["मध्य प्रदेश में सत्यापित स्थान", `${origin[quote.origin_activity] ?? "सत्यापित"} · ${quote.origin_village}, ${quote.origin_district}`],
        ["सामान लेने का केंद्र", quote.pickup_site_name], ["केंद्र संचालक", quote.pickup_operator_name],
        ["समय", windowText(quote)], ["सामान की रकम", money.format(quote.subtotal)], ["कर", money.format(quote.tax_total)],
        ["केंद्र शुल्क", money.format(quote.pickup_fee)], [offerPreview ? "मूल कुल रकम" : "कुल रकम", money.format(quote.grand_total)]
      ]) {
        const term = document.createElement("dt"), definition = document.createElement("dd");
        term.textContent = label;
        definition.textContent = value;
        details.append(term, definition);
      }
      reviewed = { quote, request: crypto.randomUUID(), handoff, pack };
      review.hidden = false;
      review.querySelector("h4").focus();
      if (offerPreview) await offerPreview.show(reviewed);
      return "केंद्र, समय और कुल रकम की पुष्टि करें।";
    });
  });

  confirm.addEventListener("submit", event => {
    event.preventDefault();
    const current = reviewed;
    if (!current || current.offerPreviewActive || !confirm.elements.accepted.checked) return;
    run(async () => {
      try {
        const method = p0 ? "submit_my_franchise_p0_pickup" :
          current.handoff ? "submit_my_reviewed_franchise_pickup" : "submit_my_franchise_sandbox_pickup";
        const order = await rpc(method, {
          ...(current.handoff && {p_handoff_id:current.handoff}),
          ...(p0 && {p_reviewed_pack:current.pack}),
          p_request_id: current.request, p_pickup_approval_id: current.quote.pickup_approval_id,
          p_reviewed_quote: current.quote, p_confirmed: true
        });
        if (!panel.isConnected) return "";
        if (!uuid.test(order)) throw new Error("Invalid order reference");
        if (p0) clearP0Bag(current.handoff);
        clearOptions();
        quantity.hidden = true;
        return p0 ? "परीक्षण ऑर्डर दर्ज हुआ। विक्रेता की पुष्टि बाकी है। कोड "+order :
          "परीक्षण ऑर्डर दर्ज हुआ। कोड "+order;
      } catch (error) {
        if (!panel.isConnected) return "";
        if (error.code === "55000" || error.status === 409) {
          clearOptions();
          return "समय, शुल्क या उपलब्धता बदल गई है। फिर से विकल्प देखकर पुष्टि करें।";
        }
        throw error;
      }
    });
  });

  enrollment.addEventListener("submit", event => {
    event.preventDefault();
    if (!p0 || !enrollment.elements.accepted.checked) return;
    run(async () => {
      const buyer = await rpc("register_my_franchise_p0_buyer",{p_version:p0BuyerTerms.version,p_confirmed:true});
      if (!panel.isConnected) return "";
      if (!uuid.test(buyer?.profile_id) || buyer.version !== p0BuyerTerms.version) throw new Error("Invalid buyer registration");
      enrollment.hidden = true;
      quantity.hidden = false;
      quantity.elements.handoff.focus();
      return "परीक्षण खरीदार पंजीकरण दर्ज हुआ।";
    });
  });

  run(async () => {
    const session = await rpc("session");
    if (!panel.isConnected) return "";
    if (!uuid.test(session?.user_id)) return "परीक्षण ग्राहक खाते से साइन इन करें।";
    if (p0) {
      const buyer = await rpc("read_my_franchise_p0_buyer");
      if (!panel.isConnected) return "";
      if (!buyer) {
        enrollment.hidden = false;
        return "परीक्षण शर्तें देखकर अपना खरीदार पंजीकरण करें।";
      }
      if (buyer.owner_id !== session.user_id || buyer.version !== p0BuyerTerms.version) throw new Error("Invalid buyer scope");
    }
    quantity.hidden = false;
    return "";
  });
}
