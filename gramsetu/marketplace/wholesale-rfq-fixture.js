import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const flag = "gs_wholesale_rfq";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const currency = new Intl.NumberFormat("hi-IN", {style:"currency",currency:"INR"});
const rpc = (name, args) => callFixtureRpc(flag,"__wholesale_rfq_fixture__",name,args);

export function wholesaleRfqFixtureEnabled(role, tab) {
  return tab === "orders" && (role === "customer" || role === "seller") && fixtureEnabled(flag);
}

function quoteDetails(quote) {
  if (!quote || !Number.isSafeInteger(quote.total_minor) || quote.total_minor < 1 ||
      quote.currency !== "INR" || typeof quote.seller !== "string") {
    throw new Error("Invalid quote");
  }
  const details = document.createElement("li");
  details.textContent = `बिल देने वाला ${quote.seller} · कुल रकम ${currency.format(quote.total_minor/100)} · पहुँचने की तारीख ${quote.delivery_on} · भाव मान्य ${quote.valid_until} तक`;
  return details;
}

export function mountWholesaleRfqFixture(panel, role) {
  if (!wholesaleRfqFixtureEnabled(role,"orders")) return;
  const buyer = role === "customer";
  const search = new URL(window.location.href).searchParams;
  const scope = {p_rfq_id:search.get("rfq")};
  if (!buyer) scope.p_seller_id = search.get("seller");

  panel.innerHTML = '<h3>थोक खरीद के लिखित भाव</h3><p role="status"></p><div data-rfq-body></div>';
  const status = panel.querySelector("[role=status]");
  const body = panel.querySelector("[data-rfq-body]");
  let submitting = false;

  function showUnavailable() {
    if (!panel.isConnected) return;
    body.replaceChildren();
    status.textContent = "इस खाते से अनुरोध उपलब्ध नहीं है।";
  }

  async function load() {
    const data = await rpc(buyer ? "read_my_wholesale_rfq" : "read_my_wholesale_invitation",scope);
    if (!panel.isConnected) return;
    if (data?.id !== scope.p_rfq_id || !Number.isInteger(data.quantity) || data.quantity < 1 ||
        typeof data.delivery_area !== "string" || typeof data.needed_on !== "string") {
      throw new Error("Invalid request");
    }
    const request = document.createElement("p");
    request.textContent = `मात्रा ${data.quantity} · इलाका ${data.delivery_area} · ज़रूरत की तारीख ${data.needed_on}`;
    const options = document.createElement("ul");
    if (buyer) {
      if (!Array.isArray(data.quotes) || data.quotes.length > 3) throw new Error("Invalid buyer quotes");
      options.append(...data.quotes.map(quoteDetails));
    } else if (data.quote) {
      options.append(quoteDetails(data.quote));
    }
    body.replaceChildren(request,options);
    status.textContent = options.children.length ? "" : "अभी कोई लिखित भाव दर्ज नहीं है।";
    if (!buyer && data.can_quote === true && !data.quote) showQuoteForm(data.needed_on);
  }

  function showQuoteForm(neededOn) {
    const form = document.createElement("form");
    form.innerHTML = `
      <label>कर और ढुलाई समेत कुल रकम ₹ <input name="amount" type="number" min="0.01" max="999999999.99" step="0.01" required></label>
      <label>पहुँचने की तारीख <input name="delivery" type="date" required></label>
      <label>भाव कब तक मान्य है <input name="validity" type="date" required></label>
      <button type="submit" class="gs-action primary">लिखित भाव दर्ज करें</button>`;
    form.elements.delivery.max = neededOn;
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (submitting || !panel.isConnected) return;
      const amount = form.elements.amount.value;
      if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(amount)) return;
      const [whole,fraction = ""] = amount.split(".");
      const totalMinor = Number(whole)*100+Number(fraction.padEnd(2,"0"));
      const button = form.querySelector("button");
      submitting = true;
      button.disabled = true;
      try {
        const result = await rpc("submit_my_wholesale_quote",{
          ...scope,p_total_minor:totalMinor,p_delivery_on:form.elements.delivery.value,
          p_valid_until:form.elements.validity.value
        });
        if (!uuid.test(result)) throw new Error("Invalid quote reference");
        await load();
        if (panel.isConnected) {
          status.textContent = "आपका लिखित भाव दर्ज हो गया।";
          status.tabIndex = -1;
          status.focus();
        }
      } catch (error) {
        if (error?.status === 401 || error?.status === 403) showUnavailable();
        else if (panel.isConnected) status.textContent = "भाव दर्ज होने की पुष्टि नहीं मिली। रकम और तारीख जाँचें।";
      } finally {
        button.disabled = false;
        submitting = false;
      }
    });
    body.append(form);
  }

  if (!uuid.test(scope.p_rfq_id) || (!buyer && !uuid.test(scope.p_seller_id))) {
    status.textContent = "इस खाते का परीक्षण अनुरोध खोलें।";
    return;
  }
  load().catch(showUnavailable);
}
