import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const flag = "gs_wholesale_rfq";
const researchFlag = "gs_institutional_research";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const currency = new Intl.NumberFormat("hi-IN", {style:"currency",currency:"INR"});
const rpc = (name, args) => callFixtureRpc(flag,"__wholesale_rfq_fixture__",name,args);

export function wholesaleRfqFixtureEnabled(role, tab) {
  return tab === "orders" && (
    (["customer","seller","ops"].includes(role) && fixtureEnabled(flag)) ||
    (role === "ops" && fixtureEnabled(researchFlag))
  );
}

function quoteDateKey(value) {
  if (typeof value !== "string") return null;
  const match = /^(\d{4,7})-(\d{2})-(\d{2})$/.exec(value);
  if (!match || match[0] !== value) return null;
  const [year, month, day] = match.slice(1).map(Number);
  if (year < 1 || month < 1 || month > 12) return null;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (day < 1 || day > days[month - 1]) return null;
  return year * 10000 + month * 100 + day;
}

class InvalidQuoteDate extends Error {}

function quoteDetails(quote) {
  if (!quote || !Number.isSafeInteger(quote.total_minor) || quote.total_minor < 1 ||
      quote.currency !== "INR" || typeof quote.seller !== "string") {
    throw new Error("Invalid quote");
  }
  const delivery = quoteDateKey(quote.delivery_on);
  const validity = quoteDateKey(quote.valid_until);
  if (delivery === null || validity === null || validity > delivery) {
    throw new InvalidQuoteDate("Invalid quote date");
  }
  const details = document.createElement("li");
  details.textContent = `बिल देने वाला ${quote.seller} · कुल रकम ${currency.format(quote.total_minor/100)} · पहुँचने की तारीख ${quote.delivery_on} · भाव मान्य ${quote.valid_until} तक`;
  return details;
}

export function mountWholesaleRfqFixture(panel, role) {
  if (!wholesaleRfqFixtureEnabled(role,"orders")) return;
  if (role === "ops") {
    if (fixtureEnabled(flag)) mountWholesaleCandidateReview(panel);
    if (fixtureEnabled(researchFlag)) {
      const research = document.createElement("section");
      panel.append(research);
      mountInstitutionalResearch(research);
    }
    return;
  }
  const buyer = role === "customer";
  const search = new URL(window.location.href).searchParams;
  const scope = {p_rfq_id:search.get("rfq")};
  if (!buyer) scope.p_seller_id = search.get("seller");

  panel.innerHTML = '<h3>थोक खरीद के लिखित भाव</h3><p role="status"></p><div data-rfq-body></div>';
  const status = panel.querySelector("[role=status]");
  const body = panel.querySelector("[data-rfq-body]");
  let submitting = false;
  let paging = false;

  function buyerLink(label, requestId) {
    const target = new URL(window.location.href);
    if (requestId) target.searchParams.set("rfq",requestId);
    else target.searchParams.delete("rfq");
    const link = document.createElement("a");
    link.href = target.href;
    link.textContent = label;
    return link;
  }

  function sellerLink(label, invitation) {
    const target = new URL(window.location.href);
    if (invitation) {
      target.searchParams.set("rfq",invitation.rfq_id);
      target.searchParams.set("seller",invitation.seller_id);
    } else {
      target.searchParams.delete("rfq");
      target.searchParams.delete("seller");
    }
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

  async function load(retryButton = null) {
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
    const restoreFocus = retryButton !== null && document.activeElement === retryButton;
    body.replaceChildren(request,options);
    if (typeof data.quality_requirements === "string" && data.quality_requirements.trim()) {
      const quality = document.createElement("p");
      quality.textContent = `गुणवत्ता की शर्तें · ${data.quality_requirements}`;
      request.after(quality);
    }
    if (buyer) body.append(buyerLink("मेरे थोक अनुरोध",null));
    else body.append(sellerLink("मेरे थोक निमंत्रण",null));
    status.textContent = options.children.length ? "" : "अभी कोई लिखित भाव दर्ज नहीं है।";
    if (restoreFocus && document.activeElement === document.body) body.querySelector('a')?.focus();
    if (!buyer && data.can_quote === true && !data.quote) showQuoteForm(data.needed_on);
  }

  async function showSellerInbox(cursor = null) {
    const data = await rpc("list_my_wholesale_invitations",cursor ? {
      p_before_approved_at:cursor.approved_at,p_before_rfq_id:cursor.rfq_id
    } : {});
    if (!panel.isConnected) return;
    if (!Array.isArray(data?.invitations) || data.invitations.length > 20) throw new Error("Invalid seller inbox");
    const states = {OPEN:"भाव दें",QUOTED:"दर्ज भाव देखें",CLOSED:"बंद अनुरोध देखें"};
    const list = document.createElement("ul");
    for (const invitation of data.invitations) {
      if (!uuid.test(invitation.rfq_id) || !uuid.test(invitation.seller_id) ||
          !Object.hasOwn(states,invitation.status) || typeof invitation.product_name !== "string" ||
          typeof invitation.seller_name !== "string" || typeof invitation.delivery_area !== "string" ||
          typeof invitation.needed_on !== "string" || !Number.isInteger(invitation.quantity) || invitation.quantity<1) {
        throw new Error("Invalid seller invitation");
      }
      const row = document.createElement("li");
      row.append(`${invitation.product_name} · ${invitation.seller_name} · मात्रा ${invitation.quantity} · ${invitation.delivery_area} · ${invitation.needed_on} `,
        sellerLink(states[invitation.status],invitation));
      list.append(row);
    }
    const next = data.next_cursor;
    if (next !== null && (!uuid.test(next?.rfq_id) || typeof next.approved_at !== "string" ||
        !Number.isFinite(Date.parse(next.approved_at)))) throw new Error("Invalid invitation cursor");
    body.replaceChildren(list);
    status.textContent = list.children.length ? "थोक निमंत्रण दिख रहे हैं।" : "अभी कोई थोक निमंत्रण उपलब्ध नहीं है।";
    function addPageButton(label, target) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gs-action";
      button.dataset.rfqPage = "";
      button.textContent = label;
      button.addEventListener("click", async () => {
        if (paging || !panel.isConnected) return;
        paging = true;
        const controls = [...body.querySelectorAll("[data-rfq-page]")];
        for (const control of controls) control.disabled = true;
        try {
          await showSellerInbox(target);
          if (panel.isConnected) {
            status.tabIndex = -1;
            status.focus();
          }
        } catch {
          showUnavailable();
        } finally {
          paging = false;
          for (const control of controls) control.disabled = false;
        }
      });
      body.append(button);
    }
    if (cursor) addPageButton("पहले निमंत्रण देखें",null);
    if (next) addPageButton("अगले निमंत्रण देखें",next);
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
  if (!buyer && scope.p_rfq_id === null && scope.p_seller_id === null) {
    showSellerInbox().catch(showUnavailable);
    return;
  }
  if (!uuid.test(scope.p_rfq_id) || (!buyer && !uuid.test(scope.p_seller_id))) {
    status.textContent = "इस खाते का परीक्षण अनुरोध खोलें।";
    return;
  }
  function handleReadError(error) {
    if (!buyer || !(error instanceof InvalidQuoteDate)) return showUnavailable();
    if (!panel.isConnected) return;
    status.textContent = "भाव की तारीख की पुष्टि नहीं हो सकी।";
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "भाव फिर से देखें";
    body.replaceChildren(retry);
    retry.addEventListener("click", async () => {
      retry.setAttribute("aria-disabled", "true");
      status.textContent = "भाव पढ़े जा रहे हैं।";
      try {
        await load(retry);
      } catch (nextError) {
        const restoreFocus = document.activeElement === retry;
        handleReadError(nextError);
        if (restoreFocus && panel.isConnected && document.activeElement === document.body) body.querySelector("button")?.focus();
      }
    }, {once:true});
  }
  load().catch(handleReadError);
}

function mountInstitutionalResearch(panel) {
  const reasons = {
    PROCUREMENT_NOTICE:"सार्वजनिक खरीद सूचना",
    SECTOR_PROGRAMME:"संस्था का प्रकाशित कार्यक्रम",
    PUBLISHED_SUPPLY_NEED:"प्रकाशित आपूर्ति आवश्यकता"
  };
  const validSource = /^https:\/\/institutions[.]example(\/[a-z0-9-]+)+$/;
  const researchRpc = (name,args) => callFixtureRpc(researchFlag,"__wholesale_rfq_fixture__",name,args);
  panel.setAttribute("aria-labelledby","institutional-research-heading");
  panel.innerHTML = `
    <h3 id="institutional-research-heading">संस्थागत स्रोत के परीक्षण मसौदे</h3>
    <p>सिर्फ़ institutions.example के उदाहरण इस्तेमाल करें। यह स्रोत की समीक्षा का मसौदा है।</p>
    <form hidden>
      <fieldset>
        <label>परीक्षण स्रोत URL <input class="gs-field" name="source" type="url"
          maxlength="240" autocomplete="off" placeholder="https://institutions.example/notices/example" required></label>
        <label>स्रोत कब देखा <input class="gs-field" name="observed" type="date" required></label>
        <label>मसौदे की वजह <select class="gs-field" name="reason" required>
          <option value="">चुनें</option>
          ${Object.entries(reasons).map(([code,label]) => `<option value="${code}">${label}</option>`).join("")}
        </select></label>
        <button class="gs-action primary" type="submit">स्रोत का मसौदा सहेजें</button>
      </fieldset>
    </form>
    <p role="status"></p><ul data-institutional-drafts></ul>`;
  const form = panel.querySelector("form");
  const fields = form.querySelector("fieldset");
  const status = panel.querySelector("[role=status]");
  const list = panel.querySelector("[data-institutional-drafts]");
  let pending;

  async function refresh() {
    const drafts = await researchRpc("list_my_institutional_research_drafts",{});
    if (!panel.isConnected) return;
    if (!Array.isArray(drafts) || drafts.length>10 || !drafts.every(draft => uuid.test(draft.id) &&
        typeof draft.source_url==="string" && draft.source_url.length<=240 && validSource.test(draft.source_url) &&
        typeof draft.observed_on==="string" && /^\d{4}-\d{2}-\d{2}$/.test(draft.observed_on) &&
        Object.hasOwn(reasons,draft.reason) && draft.status==="DRAFT")) throw new Error("Invalid institutional drafts");
    list.replaceChildren(...drafts.map(draft => {
      const row = document.createElement("li");
      row.textContent = `समीक्षा का मसौदा · ${draft.source_url} · देखा ${draft.observed_on} · ${reasons[draft.reason]}`;
      return row;
    }));
    form.hidden = false;
    status.textContent = drafts.length ? "आपके हाल के स्रोत मसौदे।" : "अभी कोई स्रोत मसौदा दर्ज नहीं है।";
  }

  function showError(error) {
    if (!panel.isConnected) return;
    if (error?.status===401 || error?.status===403) {
      form.reset();
      form.hidden = true;
      list.replaceChildren();
      pending = null;
      status.textContent = "इस खाते से स्रोत मसौदे नहीं खोल सकते।";
      return;
    }
    status.textContent = "स्रोत मसौदे की पुष्टि नहीं मिली। स्रोत और तारीख जाँचकर फिर कोशिश करें।";
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (fields.disabled || form.hidden) return;
    const values = {p_source_url:form.elements.source.value,p_observed_on:form.elements.observed.value,
      p_reason:form.elements.reason.value};
    if (!validSource.test(values.p_source_url)) {
      status.textContent = "institutions.example से शुरू होने वाला परीक्षण स्रोत URL दर्ज करें।";
      form.elements.source.focus();
      return;
    }
    const fingerprint = JSON.stringify(values);
    if (pending?.fingerprint!==fingerprint) pending = {fingerprint,id:crypto.randomUUID()};
    fields.disabled = true;
    try {
      const id = await researchRpc("save_my_institutional_research_draft",{p_id:pending.id,...values});
      if (!panel.isConnected) return;
      if (id!==pending.id) throw new Error("Invalid institutional draft receipt");
      await refresh();
      if (!panel.isConnected) return;
      form.reset();
      pending = null;
      status.textContent = "स्रोत का परीक्षण मसौदा सहेजा गया।";
    } catch (error) {
      showError(error);
    } finally {
      fields.disabled = false;
    }
  });
  refresh().catch(showError);
}

function mountWholesaleCandidateReview(panel) {
  panel.innerHTML = `
    <h3>थोक अनुरोध की उम्मीदवार समीक्षा</h3>
    <form data-rfq-lookup>
      <label>थोक अनुरोध कोड <input name="rfq" maxlength="36" autocomplete="off" required></label>
      <button class="gs-action" type="submit">उम्मीदवार देखें</button>
    </form>
    <p role="status"></p><div data-rfq-review></div>`;
  const lookup = panel.querySelector("[data-rfq-lookup]");
  const status = panel.querySelector("[role=status]");
  const body = panel.querySelector("[data-rfq-review]");
  let busy = false;

  async function run(action,onError) {
    if (busy || !panel.isConnected) return;
    busy = true;
    const controls = [...panel.querySelectorAll("input:enabled,button:enabled,select:enabled")];
    for (const control of controls) control.disabled = true;
    try {
      await action();
    } catch (error) {
      if (!panel.isConnected) return;
      if (error?.status === 401 || error?.status === 403) {
        body.replaceChildren();
        status.textContent = "इस खाते से अनुरोध उपलब्ध नहीं है।";
      } else {
        status.textContent = onError;
      }
    } finally {
      for (const control of controls) control.disabled = false;
      busy = false;
    }
  }

  async function showReview(id) {
    const scope = {p_rfq_id:id};
    const [result,approval] = await Promise.all([
      rpc("read_wholesale_rfq_candidate_review",scope),rpc("read_wholesale_rfq_invitation_approval",scope)
    ]);
    if (!panel.isConnected) return;
    if (result?.id !== id || !Array.isArray(result.candidates) || result.candidates.length > 3 ||
        !Array.isArray(result.reviews) || result.reviews.length > 20 ||
        approval?.id !== id || !Array.isArray(approval.options) || approval.options.length > 3) {
      throw new Error("Invalid candidate review");
    }
    const details = document.createElement("p");
    details.textContent = `अनुरोध ${id} · ${result.sku_code} · मात्रा ${result.quantity} · ${result.delivery_area} · ${result.needed_on}`;
    const quality = document.createElement("p");
    quality.textContent = `गुणवत्ता की शर्तें · ${result.quality_requirements || "दर्ज नहीं"}`;
    const history = document.createElement("ul");
    for (const review of result.reviews) {
      const item = document.createElement("li");
      item.textContent = `${review.seller_name} · गुणवत्ता ${review.quality_ref} · क्षमता ${review.capacity_ref} · स्वतंत्रता ${review.independence_ref}`;
      history.append(item);
    }
    body.replaceChildren(details,quality,history);
    status.textContent = "";
    if (approval.approved) {
      status.textContent = "परीक्षण workspace में निमंत्रण मंज़ूर हैं।";
      return;
    }
    if (approval.options.length) appendApproval(scope,approval.options);
    if (!result.candidates.length) {
      status.textContent = "समीक्षा के लिए कोई शुरुआती उम्मीदवार उपलब्ध नहीं है।";
      return;
    }

    const form = document.createElement("form");
    form.innerHTML = `
      <p>यह शुरुआती सूची है। गुणवत्ता, डिलीवरी क्षमता और स्वतंत्र स्वामित्व के प्रमाण अलग दर्ज करें।</p>
      <label>विक्रेता <select name="seller" required><option value="">विक्रेता चुनें</option></select></label>
      <label>गुणवत्ता की पुष्टि का संदर्भ <input name="quality" maxlength="80" required></label>
      <label>डिलीवरी क्षमता की पुष्टि का संदर्भ <input name="capacity" maxlength="80" required></label>
      <label>स्वतंत्र स्वामित्व जाँच का संदर्भ <input name="independence" maxlength="80" required></label>
      <button class="gs-action primary" type="submit">समीक्षा प्रमाण दर्ज करें</button>`;
    for (const candidate of result.candidates) {
      if (!uuid.test(candidate.seller_id) || typeof candidate.seller_name !== "string") throw new Error("Invalid seller");
      form.elements.seller.add(new Option(candidate.seller_name,candidate.seller_id));
    }
    const attempts = new Map();
    form.addEventListener("submit", event => {
      event.preventDefault();
      const record = {
        ...scope,p_seller_id:form.elements.seller.value,p_quality_ref:form.elements.quality.value.trim(),
        p_capacity_ref:form.elements.capacity.value.trim(),p_independence_ref:form.elements.independence.value.trim()
      };
      const key = JSON.stringify(record);
      if (!attempts.has(key)) attempts.set(key,crypto.randomUUID());
      run(async () => {
        const request = attempts.get(key);
        const saved = await rpc("record_wholesale_rfq_candidate_review",{...record,p_request_id:request});
        if (saved !== request) throw new Error("Invalid review receipt");
        await showReview(id);
        if (panel.isConnected) {
          status.textContent = "समीक्षा का रिकॉर्ड मिला। इस कार्रवाई से कोई निमंत्रण नहीं भेजा गया।";
          status.tabIndex = -1;
          status.focus();
        }
      },"समीक्षा दर्ज होने की पुष्टि नहीं मिली। संदर्भ और उम्मीदवार की स्थिति जाँचें।");
    });
    body.append(form);
  }

  function appendApproval(scope,options) {
    const form = document.createElement("form");
    const candidates = document.createElement("fieldset");
    const heading = document.createElement("legend");
    heading.textContent = "परीक्षण निमंत्रण मंज़ूरी";
    candidates.append(heading);
    for (const option of options) {
      if (!uuid.test(option.review_id) || typeof option.seller_name !== "string") throw new Error("Invalid review");
      const label = document.createElement("label");
      const choice = document.createElement("input");
      choice.type = "checkbox";
      choice.name = "review";
      choice.value = option.review_id;
      label.append(choice,` ${option.seller_name} · गुणवत्ता ${option.quality_ref} · क्षमता ${option.capacity_ref} · स्वतंत्रता ${option.independence_ref}`);
      candidates.append(label);
    }
    form.append(candidates);
    const confirmation = document.createElement("label");
    const confirmed = document.createElement("input");
    confirmed.type = "checkbox";
    confirmed.required = true;
    candidates.addEventListener("change", () => { confirmed.checked = false; });
    confirmation.append(confirmed," मैंने चुने हुए विक्रेताओं के तीनों प्रमाण जाँचे हैं।");
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "gs-action primary";
    submit.textContent = "परीक्षण निमंत्रण मंज़ूर करें";
    form.append(confirmation,submit);
    const attempts = new Map();
    form.addEventListener("submit", event => {
      event.preventDefault();
      const ids = new FormData(form).getAll("review");
      if (!ids.length) {
        status.textContent = "मंज़ूरी के लिए विक्रेता चुनें।";
        return;
      }
      if (!confirmed.checked) return;
      const key = JSON.stringify(ids);
      if (!attempts.has(key)) attempts.set(key,crypto.randomUUID());
      run(async () => {
        const request = attempts.get(key);
        const saved = await rpc("approve_wholesale_rfq_invitations",{
          ...scope,p_request_id:request,p_review_ids:ids,p_evidence_confirmed:true
        });
        if (saved !== request) throw new Error("Invalid invitation approval");
        await showReview(scope.p_rfq_id);
        if (panel.isConnected) {
          status.tabIndex = -1;
          status.focus();
        }
      },"निमंत्रण मंज़ूरी की पुष्टि नहीं मिली। उम्मीदवार और प्रमाण फिर जाँचें।");
    });
    body.append(form);
  }

  lookup.elements.rfq.addEventListener("input", () => {
    body.replaceChildren();
    status.textContent = "";
  });
  lookup.addEventListener("submit", event => {
    event.preventDefault();
    const id = lookup.elements.rfq.value.trim().toLowerCase();
    if (!uuid.test(id)) {
      body.replaceChildren();
      status.textContent = "पूरा थोक अनुरोध कोड दर्ज करें।";
      return;
    }
    run(async () => {
      body.replaceChildren();
      await showReview(id);
    },"उम्मीदवारों की समीक्षा अभी लोड नहीं हुई।");
  });
}
