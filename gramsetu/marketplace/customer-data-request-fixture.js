import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const flag = "gs_customer_data_requests";
const version = "GRAMSETU-DATA-REQUEST-1.0";
const kinds = {COPY:"डेटा की कॉपी",CORRECTION:"डेटा में सुधार",DELETION:"डेटा हटाने का अनुरोध"};
const meanings = {
  COPY:"आप अपने खाते के डेटा की कॉपी माँग रहे हैं। कॉपी इस कदम पर जारी नहीं होगी।",
  CORRECTION:"आप अपने खाते की जानकारी में सुधार माँग रहे हैं। अभी कोई जानकारी नहीं बदलेगी।",
  DELETION:"आप अपने खाते का डेटा हटाने का अनुरोध कर रहे हैं। इससे अभी कोई डेटा नहीं हटेगा।"
};
export const customerDataRequestEnabled = () => fixtureEnabled(flag);

export function renderCustomerDataRequests(guidanceOnly) {
  const guidance = `<section class="gs-card">
    <h2>साझा केंद्र पर सुरक्षित मदद</h2>
    <p>कर्मचारी रास्ता समझा सकते हैं। अपने खाते में आप खुद प्रवेश करें, पुष्टि करें और काम के बाद साइन आउट करें। पासवर्ड, OTP या निजी रिकॉर्ड कर्मचारी को न दें।</p>
    <p>अपना फ़ोन उपलब्ध नहीं है या खाते तक पहुँच नहीं है? सहायता केंद्र से सुरक्षित खाता पुनर्प्राप्ति का तरीका पूछें। यहाँ निजी जानकारी न लिखें।</p>
    <a href="#/help">सहायता केंद्र खोलें</a>
  </section>`;
  return `<div class="page-shell">
    <h1>${guidanceOnly?"केंद्र पर डेटा अनुरोध की मदद":"मेरे डेटा के अनुरोध"}</h1>
    ${guidanceOnly?guidance:`<section class="gs-card" data-customer-data-requests aria-label="मेरे परीक्षण डेटा अनुरोध">
      <p>यह परीक्षण केवल अनुरोध दर्ज करता है। कॉपी जारी करना, डेटा सुधारना या हटाना अलग जाँच के बाद होगा।</p>
      <form>
        <fieldset disabled>
          <div class="gs-form-field">
            <label for="customer-data-request-kind">अनुरोध का प्रकार</label>
            <select id="customer-data-request-kind" class="gs-field" name="kind">
              ${Object.entries(kinds).map(([code,label]) => `<option value="${code}">${label}</option>`).join("")}
            </select>
          </div>
          <p id="customer-data-request-review">${meanings.COPY}</p>
          <label><input type="checkbox" name="confirmed" aria-describedby="customer-data-request-review" required> मैं अपने खाते से यह अनुरोध भेज रहा/रही हूँ।</label>
          <button type="submit" class="gs-action primary">परीक्षण अनुरोध भेजें</button>
        </fieldset>
      </form>
      <p role="status"></p>
      <h2>मेरे अनुरोधों की स्थिति</h2>
      <ul data-request-receipts></ul>
    </section>${guidance}`}
  </div>`;
}

export function mountCustomerDataRequests(panel) {
  if (!panel || !customerDataRequestEnabled()) return;
  const form = panel.querySelector("form");
  const fields = form.querySelector("fieldset");
  const status = panel.querySelector("[role=status]");
  const receipts = panel.querySelector("[data-request-receipts]");
  const selection = form.elements.kind;
  const confirmation = form.elements.confirmed;
  const review = panel.querySelector("#customer-data-request-review");
  let customer;
  let confirmedKind = null;

  function clearConfirmation() {
    confirmedKind = null;
    confirmation.checked = false;
  }

  async function request(kind) {
    const expected = customer;
    customer = null;
    fields.disabled = true;
    clearConfirmation();
    receipts.replaceChildren();
    status.textContent = "आपके अनुरोध देख रहे हैं।";
    try {
      const rpc = kind ? "submit_my_customer_data_request" : "list_my_customer_data_requests";
      const result = await callFixtureRpc(flag,"__franchise_pickup_fixture__",rpc,kind ? {
        p_kind:kind,p_notice_version:version,p_confirmed:true,p_expected_actor:expected
      } : {});
      if (!panel.isConnected) return;
      if (typeof result?.actor_id !== "string" || !result.actor_id.trim() ||
          (expected && expected !== result.actor_id) ||
          !Array.isArray(result.receipts) || result.receipts.some(item => !Object.hasOwn(kinds,item.kind) ||
            item.status !== "SUBMITTED" || typeof item.id !== "string" || !item.id.trim())) {
        throw new Error("Invalid customer data request receipts");
      }
      receipts.replaceChildren(...result.receipts.map(item => {
        const row = document.createElement("li");
        row.textContent = `${kinds[item.kind]} · अनुरोध मिला · ${item.id}`;
        return row;
      }));
      if (kind && !result.receipts.some(item => item.kind === kind)) {
        status.textContent = "इस अनुरोध की प्राप्ति अभी सत्यापित नहीं हुई। पेज फिर खोलकर स्थिति देखें।";
        return;
      }
      customer = result.actor_id;
      fields.disabled = false;
      status.textContent = kind ? "आपका अनुरोध दर्ज है।" : result.receipts.length ? "" : "आपका कोई अनुरोध दर्ज नहीं है।";
    } catch {
      if (panel.isConnected) status.textContent = "अनुरोध नहीं खुले। अपना ग्राहक खाता जाँचें और पेज फिर खोलें।";
    }
  }

  selection.addEventListener("change",() => {
    clearConfirmation();
    review.textContent = Object.hasOwn(meanings,selection.value) ? meanings[selection.value] : "";
  });
  confirmation.addEventListener("change",() => {
    confirmedKind = confirmation.checked ? selection.value : null;
  });
  form.addEventListener("submit",event => {
    event.preventDefault();
    const kind = selection.value;
    if (customer && confirmation.checked && confirmedKind === kind && Object.hasOwn(kinds,kind)) {
      void request(kind);
    }
  });
  void request();
}
