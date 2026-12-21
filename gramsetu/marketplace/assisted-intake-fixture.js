import { mountRentalFixture } from "./rental-fixture.js";
import { mountRepairQuoteFixture } from "./repair-quote-fixture.js";
import { mountAssistedCheckoutFixture } from "./assisted-checkout-fixture.js";
import { requestOptions } from "./assisted-request.js";
import { areHostedGaonServicesEnabled, isHostedGaonEnabled } from "./backend.js";
import { callGaonSuppliesRpc, gaonSuppliesEnabled } from "./gaon-supplies-transport.js";

const noticeVersion = "GRAMSETU-GAON-SAATHI-DRAFT-PRIVACY-1.0";
const uuidPattern = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const fixtureFlag = "gs_assisted_intake";

export function assistedIntakeFixtureEnabled() {
  return gaonSuppliesEnabled(fixtureFlag);
}

function rpc(name, args) {
  return callGaonSuppliesRpc(fixtureFlag, "__assisted_intake_fixture__", name, args);
}

export function mountAssistedIntakeFixture(host, role, districtCode, districtName) {
  const isOperator = role === "partner";
  const hosted = isHostedGaonEnabled();
  const suppliesOnly = hosted && !areHostedGaonServicesEnabled();
  host.classList.add("gs-card", "gs-assisted-request");
  host.dataset.fixtureContext = `${role}:${districtCode}`;
  host.innerHTML = `
    <h3>${isOperator ? "गाँव साथी · मसौदा तैयार करें" : "गाँव साथी · अपना मसौदा देखें"}</h3>
    <p class="gs-form-note">${hosted ? "इस Preview में केवल काल्पनिक अनुरोध करें।" : "स्थानीय परीक्षण। केवल नमूना खाते और परीक्षण कोड इस्तेमाल करें।"}</p>
    ${hosted ? '<a class="gs-action" href="#/apply/producer">परीक्षण खाते में साइन इन करें</a>' : ""}
    <p role="status" data-gs-intake-status>नमूना खाता जाँचा जा रहा है…</p>
    <div data-gs-intake-controls hidden></div>`;
  const status = host.querySelector("[data-gs-intake-status]");
  const controls = host.querySelector("[data-gs-intake-controls]");
  let pending = false;

  async function run(action) {
    if (pending) return;
    pending = true;
    const enabledFields = controls.querySelectorAll("button:enabled, input:enabled, select:enabled, textarea:enabled");
    enabledFields.forEach(field => { field.disabled = true; });
    status.textContent = "जाँच जारी है…";
    try {
      const message = await action();
      if (host.isConnected) status.textContent = message;
    } catch {
      if (host.isConnected) status.textContent = "इस खाते से कार्रवाई पूरी नहीं हो सकी। मसौदा, अनुमति और खाते की जाँच करें।";
    } finally {
      pending = false;
      enabledFields.forEach(field => { field.disabled = false; });
    }
  }

  function bindForm(selector, action) {
    controls.querySelector(selector).addEventListener("submit", event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      run(() => action(fields));
    });
  }

  function bindItemOptions() {
    const kind = controls.querySelector("#gs-intake-kind");
    const item = controls.querySelector("#gs-intake-item");
    const refresh = () => {
      item.replaceChildren(new Option("चुनें", ""));
      const options = Object.hasOwn(requestOptions, kind.value) ? requestOptions[kind.value].items : [];
      for (const [value, label] of options) item.add(new Option(label, value));
    };
    for (const [value, config] of Object.entries(requestOptions)) {
      if (!suppliesOnly || value === "supplies") kind.add(new Option(config.label,value));
    }
    kind.addEventListener("change", refresh);
    refresh();
  }

  function categoryFields() {
    return `<div class="gs-form-field"><label for="gs-intake-kind">अनुरोध श्रेणी</label>
      <select id="gs-intake-kind" name="kind" required></select></div>
      <div class="gs-form-field"><label for="gs-intake-item">सामान या मरम्मत</label>
      <select id="gs-intake-item" name="item" required></select></div>`;
  }

  function operatorScreen() {
    controls.innerHTML = `
      <form data-gs-eligibility-form>
        <div class="gs-form-grid">${categoryFields()}</div>
        <div class="gs-action-row"><button class="gs-action" type="submit">केंद्र की पात्रता जाँचें</button></div>
        <div data-gs-approval-result></div>
      </form>
      <form data-gs-prepare-form>
        <div class="gs-form-grid">
          <div class="gs-form-field"><label for="gs-intake-draft-id">ग्राहक का मसौदा कोड</label>
            <input id="gs-intake-draft-id" name="draft" required maxlength="36" pattern="${uuidPattern.source.slice(1, -1)}" autocomplete="off"></div>
          <div class="gs-form-field"><label for="gs-intake-quantity">मात्रा · मरम्मत या किराये के लिए खाली छोड़ें</label>
            <input id="gs-intake-quantity" name="quantity" type="number" min="1" max="2147483647" step="1" inputmode="numeric"></div>
        </div>
        <div class="gs-action-row"><button class="gs-action primary" type="submit">ग्राहक की समीक्षा के लिए रखें</button></div>
      </form>
      <button class="gs-action" type="button" data-gs-open-repair ${suppliesOnly ? "hidden" : ""}>मरम्मत का भाव खोलें</button>
      <section data-gs-repair hidden></section>
      <button class="gs-action" type="button" data-gs-open-rental ${suppliesOnly ? "hidden" : ""}>उपकरण का किराया खोलें</button>
      <section data-gs-rental hidden></section>`;
    bindItemOptions();
    const approvalResult = controls.querySelector("[data-gs-approval-result]");
    controls.querySelector("[data-gs-eligibility-form]").addEventListener("change", () => {
      approvalResult.textContent = "";
      status.textContent = "";
    });
    bindForm("[data-gs-eligibility-form]", async fields => {
      approvalResult.textContent = "";
      const sites = await rpc("my_gaon_saathi_request_eligibility", {
        p_lgd_district_code: districtCode, p_request_kind: fields.get("kind"), p_item_code: fields.get("item")
      });
      if (!Array.isArray(sites)) throw new Error("Invalid eligibility response");
      const codes = sites.map(site => site.approval_id).filter(id => uuidPattern.test(id));
      approvalResult.textContent = codes.length ? `केंद्र अनुमति कोड: ${codes.join(", ")}` : "";
      return codes.length ? "नमूना पात्रता मिली।" : "इस विकल्प के लिए कोई स्वीकृत केंद्र नहीं मिला।";
    });
    const repair = mountRepairQuoteFixture(controls.querySelector("[data-gs-repair]"),{isOperator,rpc,run,uuidPattern});
    const rental = mountRentalFixture(controls.querySelector("[data-gs-rental]"),{isOperator,rpc,run,uuidPattern});
    repair.reset();
    const repairLookup = controls.querySelector("#gs-intake-draft-id");
    repairLookup.addEventListener("input",() => { repair.reset(); rental.reset(); });
    controls.querySelector("[data-gs-open-rental]").addEventListener("click",() => {
      repair.reset();
      run(() => rental.show(repairLookup.value.trim()));
    });
    controls.querySelector("[data-gs-open-repair]").addEventListener("click",() => {
      rental.reset();
      run(() => repair.show(repairLookup.value.trim()));
    });
    bindForm("[data-gs-prepare-form]", async fields => {
      const quantity = fields.get("quantity");
      await rpc("prepare_gaon_saathi_draft", {
        p_draft_id: fields.get("draft"), p_quantity: quantity ? Number(quantity) : null
      });
      return "मसौदा ग्राहक की समीक्षा के लिए तैयार है।";
    });
  }

  function customerScreen() {
    controls.innerHTML = `
      <form data-gs-start-form>
        <div class="gs-form-grid">
          ${categoryFields()}
          <div class="gs-form-field full"><label for="gs-intake-approval">केंद्र अनुमति कोड</label>
            <input id="gs-intake-approval" name="approval" required maxlength="36" pattern="${uuidPattern.source.slice(1, -1)}" autocomplete="off"></div>
        </div>
        <div class="gs-action-row"><button class="gs-action primary" type="submit">अपना परीक्षण मसौदा शुरू करें</button></div>
        <p data-gs-customer-code></p>
      </form>
      <form data-gs-read-form>
        <div class="gs-form-grid"><div class="gs-form-field full"><label for="gs-intake-lookup">अपना मसौदा कोड</label>
          <input id="gs-intake-lookup" name="draft" required maxlength="36" pattern="${uuidPattern.source.slice(1, -1)}" autocomplete="off"></div></div>
        <div class="gs-action-row"><button class="gs-action" type="submit">अपना मसौदा खोलें</button></div>
      </form>
      <section aria-labelledby="gs-intake-review-heading" data-gs-intake-review hidden>
        <h4 id="gs-intake-review-heading" tabindex="-1">ग्राहक की समीक्षा</h4>
        <p data-gs-intake-summary></p>
        <form data-gs-consent-form>
          <label><input name="confirmed" type="checkbox" required> मैंने यह नमूना मसौदा देखा और इसे परीक्षण में रखने की सहमति देता/देती हूँ।</label>
          <div class="gs-action-row"><button class="gs-action primary" type="submit">मेरी सहमति दर्ज करें</button></div>
        </form>
      </section>
      <section aria-labelledby="gs-checkout-heading" data-gs-assisted-checkout hidden></section>
      <section data-gs-repair hidden></section>
      <section data-gs-rental hidden></section>`;
    bindItemOptions();
    const lookup = controls.querySelector("#gs-intake-lookup");
    const review = controls.querySelector("[data-gs-intake-review]");
    const consentForm = controls.querySelector("[data-gs-consent-form]");
    const summary = controls.querySelector("[data-gs-intake-summary]");
    const checkout = mountAssistedCheckoutFixture(controls.querySelector("[data-gs-assisted-checkout]"), { rpc, run, uuidPattern });
    const repair = mountRepairQuoteFixture(controls.querySelector("[data-gs-repair]"),{isOperator,rpc,run,uuidPattern});
    const rental = mountRentalFixture(controls.querySelector("[data-gs-rental]"),{isOperator,rpc,run,uuidPattern});
    const showConsented = async draft => {
      if (draft.request_kind === "quote") await repair.show(draft.draft_id);
      else if (draft.request_kind === "rent") await rental.show(draft.draft_id);
      else checkout.show(draft);
    };
    let reviewedDraft = null;
    let startAttempt = null;
    function resetReview() {
      reviewedDraft = null;
      checkout.reset();
      repair.reset();
      rental.reset();
      review.hidden = true;
      summary.textContent = "";
      consentForm.reset();
    }
    lookup.addEventListener("input", () => {
      resetReview();
      status.textContent = "";
    });

    bindForm("[data-gs-start-form]", async fields => {
      resetReview();
      const selection = [fields.get("approval"), districtCode, fields.get("kind"), fields.get("item")];
      const key = JSON.stringify(selection);
      if (!startAttempt || startAttempt.key !== key) startAttempt = { key, id: crypto.randomUUID() };
      const id = await rpc("start_my_gaon_saathi_draft", {
        p_draft_id: startAttempt.id, p_approval_id: selection[0], p_lgd_district_code: selection[1],
        p_request_kind: selection[2], p_item_code: selection[3]
      });
      if (id !== startAttempt.id) throw new Error("Unexpected draft identifier");
      lookup.value = id;
      controls.querySelector("[data-gs-customer-code]").textContent = `मसौदा कोड: ${id}`;
      return "मसौदा शुरू हुआ। तैयारी के लिए कोड केंद्र पर दिखाएँ।";
    });

    bindForm("[data-gs-read-form]", async fields => {
      resetReview();
      const id = fields.get("draft");
      const rows = await rpc("read_my_gaon_saathi_draft", { p_draft_id: id });
      const draft = Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
      if (lookup.value !== id) return "अपना मसौदा कोड फिर से खोलें।";
      if (!draft || draft.draft_id !== id) return "इस खाते में यह मसौदा नहीं मिला।";
      if (draft.lgd_district_code !== districtCode) return "इस मसौदे का जिला बदलकर फिर खोलें।";
      if (draft.draft_status === "CONSENT_RECORDED") {
        await showConsented(draft);
        return "इस मसौदे की सहमति दर्ज है।";
      }
      if (draft.draft_status !== "READY_FOR_REVIEW") return "केंद्र पर मसौदे की तैयारी बाकी है।";
      const options = Object.hasOwn(requestOptions, draft.request_kind) ? requestOptions[draft.request_kind] : null;
      const item = options?.items.find(([code]) => code === draft.item_code);
      const validQuantity = draft.request_kind === "supplies"
        ? Number.isInteger(draft.quantity) && draft.quantity > 0 : draft.quantity === null;
      if (!item || !validQuantity || !draft.site_policy_version) throw new Error("Invalid draft snapshot");
      reviewedDraft = draft;
      consentForm.hidden = false;
      summary.textContent =
        `${districtName} · ${item[1]}${draft.quantity === null ? (draft.request_kind === "rent" ? " का किराया" : " का भाव") : ` · ${draft.quantity} इकाई`}`;
      review.hidden = false;
      review.querySelector("h4").focus();
      return "मसौदा पढ़ें और सहमति का विकल्प खुद चुनें।";
    });

    bindForm("[data-gs-consent-form]", async fields => {
      const draft = reviewedDraft;
      if (!draft || draft.draft_id !== lookup.value || fields.get("confirmed") !== "on") {
        throw new Error("Review required");
      }
      try {
        await rpc("consent_to_my_gaon_saathi_draft", {
          p_draft_id: draft.draft_id, p_reviewed_quantity: draft.quantity,
          p_reviewed_site_policy_version: draft.site_policy_version,
          p_notice_version: noticeVersion, p_customer_confirmed: true
        });
      } catch (error) {
        if (!host.isConnected || reviewedDraft !== draft) return "";
        if (error.status === 401 || error.status === 403 || error.code === "42501") {
          resetReview();
          return "इस खाते में यह मसौदा उपलब्ध नहीं है।";
        }
        if (error.code === "55000" || error.code === "22023" || error.status === 409) {
          resetReview();
          return "मसौदे की जानकारी या केंद्र की अनुमति बदल गई। समीक्षा के लिए मसौदा फिर खोलें।";
        }
        throw error;
      }
      if (!host.isConnected || reviewedDraft !== draft) return "";
      resetReview();
      if (host.isConnected && lookup.value === draft.draft_id) await showConsented(draft);
      return "सहमति दर्ज हुई। कोई अनुरोध नहीं भेजा गया।";
    });
  }

  rpc("session", {}).then(session => {
    if (!host.isConnected) return;
    const roles = session?.roles ?? [session?.role];
    if (!session?.user_id || !Array.isArray(roles) || !roles.includes(isOperator ? "operator" : "customer")) {
      status.textContent = "इस परीक्षण स्क्रीन के लिए सही भूमिका का खाता चाहिए।";
      return;
    }
    if (!districtCode) {
      status.textContent = "जिले की सूची लोड होने के बाद परीक्षण खोलें।";
      return;
    }
    if (isOperator) operatorScreen();
    else customerScreen();
    controls.hidden = false;
    status.textContent = "";
  }).catch(() => {
    if (host.isConnected) status.textContent = "परीक्षण API उपलब्ध नहीं है।";
  });
}
