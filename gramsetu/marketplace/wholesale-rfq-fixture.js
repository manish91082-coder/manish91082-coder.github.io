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

  function buyerLink(label, requestId) {
    const target = new URL(window.location.href);
    if (requestId) target.searchParams.set("rfq",requestId);
    else target.searchParams.delete("rfq");
    const link = document.createElement("a");
    link.href = target.href;
    link.textContent = label;
    return link;
  }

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
    if (typeof data.product_name === "string" && typeof data.sku_code === "string") {
      request.textContent = `${data.product_name} (${data.sku_code}) · ${request.textContent}`;
    }
    const options = document.createElement("ul");
    if (buyer) {
      if (!Array.isArray(data.quotes) || data.quotes.length > 3) throw new Error("Invalid buyer quotes");
      options.append(...data.quotes.map(quoteDetails));
    } else if (data.quote) {
      options.append(quoteDetails(data.quote));
    }
    body.replaceChildren(request,options);
    if (typeof data.quality_requirements === "string" && data.quality_requirements.trim()) {
      const quality = document.createElement("p");
      quality.textContent = `गुणवत्ता की शर्तें · ${data.quality_requirements}`;
      request.after(quality);
    }
    if (buyer) body.append(buyerLink("मेरे थोक अनुरोध",null));
    status.textContent = options.children.length ? "" : "अभी कोई लिखित भाव दर्ज नहीं है।";
    if (!buyer && data.can_quote === true && !data.quote) showQuoteForm(data.needed_on);
  }

  async function showBuyerIntake() {
    const data = await rpc("read_my_wholesale_intake",{});
    if (!panel.isConnected) return;
    if (!Array.isArray(data?.districts) || !Array.isArray(data.requests) || data.requests.length > 20) {
      throw new Error("Invalid RFQ intake");
    }
    const form = document.createElement("form");
    form.innerHTML = `
      <label>सटीक SKU कोड <input name="sku" maxlength="120" required></label>
      <label>मात्रा <input name="quantity" type="number" min="1" max="1000000" step="1" required></label>
      <label>मध्य प्रदेश का जिला <select name="district" required><option value="">जिला चुनें</option></select></label>
      <label>ज़रूरत की तारीख <input name="needed" type="date" required></label>
      <label>गुणवत्ता की शर्तें <textarea name="quality" maxlength="240" required></textarea></label>
      <p>केवल सामान की शर्तें लिखें। नाम, फोन नंबर या पूरा पता यहाँ न दें।</p>
      <button type="submit" class="gs-action primary">थोक अनुरोध दर्ज करें</button>`;
    const button = form.querySelector("button");
    button.disabled = data.districts.length === 0;
    for (const district of data.districts) {
      if (!/^[1-9][0-9]*$/.test(district.code) || typeof district.name !== "string" || !district.name.trim()) {
        throw new Error("Invalid request district");
      }
      form.elements.district.add(new Option(district.name,district.code));
    }
    const requests = document.createElement("ul");
    for (const request of data.requests) {
      if (!uuid.test(request.id) || typeof request.sku_code !== "string" || !Number.isInteger(request.quantity) ||
          typeof request.delivery_area !== "string" || typeof request.needed_on !== "string") {
        throw new Error("Invalid saved RFQ");
      }
      const item = document.createElement("li");
      item.append(buyerLink(`${request.sku_code} · मात्रा ${request.quantity} · ${request.delivery_area} · ${request.needed_on}`,request.id));
      requests.append(item);
    }
    body.replaceChildren(form,requests);

    const attempts = new Map();
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (submitting || button.disabled || !panel.isConnected) return;
      const terms = {
        p_sku_code:form.elements.sku.value.trim(),
        p_quantity:form.elements.quantity.valueAsNumber,
        p_lgd_district_code:form.elements.district.value,
        p_needed_on:form.elements.needed.value,
        p_quality_requirements:form.elements.quality.value.trim()
      };
      const key = JSON.stringify(terms);
      if (!attempts.has(key)) attempts.set(key,crypto.randomUUID());
      submitting = true;
      button.disabled = true;
      try {
        const id = await rpc("create_my_wholesale_rfq",{...terms,p_request_id:attempts.get(key)});
        if (!panel.isConnected) return;
        if (!uuid.test(id)) throw new Error("Invalid RFQ reference");
        const receipt = buyerLink("दर्ज थोक अनुरोध देखें",id);
        body.replaceChildren(receipt);
        status.textContent = "अनुरोध दर्ज है। विक्रेता चयन बाकी है।";
        receipt.focus();
      } catch (error) {
        if (error?.status === 401 || error?.status === 403) showUnavailable();
        else if (panel.isConnected) status.textContent = "अनुरोध दर्ज होने की पुष्टि नहीं मिली। फिर कोशिश करें या मेरे थोक अनुरोधों में जाँचें।";
      } finally {
        button.disabled = false;
        submitting = false;
      }
    });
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

  if (buyer && scope.p_rfq_id === null) {
    showBuyerIntake().catch(showUnavailable);
    return;
  }
  if (!uuid.test(scope.p_rfq_id) || (!buyer && !uuid.test(scope.p_seller_id))) {
    status.textContent = "इस खाते का परीक्षण अनुरोध खोलें।";
    return;
  }
  load().catch(showUnavailable);
}
