import {cityMvpTransportEnabled as fixtureEnabled,callCityMvpRpc as callFixtureRpc} from "./city-mvp-transport.js";

const fixtureFlag = "gs_listing_queue";
const pageSize = 20;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const draftStates = {
  DRAFT: "ड्राफ़्ट",
  SUBMITTED: "समीक्षा बाकी",
  NEEDS_INFORMATION: "और जानकारी चाहिए",
  REVIEWED: "समीक्षा दर्ज"
};

export function listingQueueFixtureEnabled() {
  return fixtureEnabled(fixtureFlag);
}

export function mountListingQueueFixture(host) {
  const capability = host.dataset.gsListingQueueFixture;
  const rpc = (name, args) => callFixtureRpc(fixtureFlag, "__listing_queue_fixture__", name, args);
  const scopedRpc = (name, args) => rpc(name, { p_capability: capability, ...args });
  host.classList.add("gs-card", "gs-assisted-request");
  host.innerHTML = `
    <h3>${capability === "REVIEWER" ? "लिस्टिंग समीक्षा कतार" : "लिस्टिंग ड्राफ़्ट कतार"}</h3>
    <p class="gs-form-note">स्थानीय परीक्षण</p>
    <p role="status"></p>
    <form hidden>
      <label for="gs-listing-queue-site">सौंपा गया केंद्र</label>
      <select id="gs-listing-queue-site" required></select>
      <button class="gs-action" type="submit">कतार देखें</button>
    </form>
    <ul data-gs-listing-queue-rows></ul>
    <button class="gs-action" type="button" data-gs-listing-queue-next hidden>अगली प्रविष्टियाँ देखें</button>
    ${capability === "REVIEWER" ? `
    <form data-gs-listing-review hidden>
      <h4 data-gs-listing-review-title tabindex="-1"></h4>
      <p data-gs-listing-specifications></p>
      <p data-gs-listing-reference></p>
      <label for="gs-listing-review-decision">समीक्षा निर्णय</label>
      <select id="gs-listing-review-decision" required>
        <option value="">निर्णय चुनें</option>
        <option value="REVIEWED">समीक्षा दर्ज करें</option>
        <option value="NEEDS_INFORMATION">और जानकारी माँगें</option>
      </select>
      <label for="gs-listing-review-note">समीक्षा टिप्पणी</label>
      <textarea id="gs-listing-review-note" maxlength="360"></textarea>
      <button class="gs-action" type="submit">परीक्षण समीक्षा सहेजें</button>
    </form>
    <form data-gs-franchise-listing-handoff>
      <h4>शहर फ़्रेंचाइज़ केंद्र के लिए लिस्टिंग जोड़ें</h4>
      <label>समीक्षित ड्राफ़्ट कोड <input name="draft" required maxlength="36"></label>
      <label>समीक्षित संस्करण <input name="revision" type="number" min="1" max="2147483647" step="1" required></label>
      <label>मौजूदा ऑफ़र कोड <input name="listing" required maxlength="36"></label>
      <label>जाँचे गए SKU का कोड <input name="sku" required maxlength="36"></label>
      <label>पिकअप केंद्र की मंज़ूरी का कोड <input name="pickup" required maxlength="36"></label>
      <label><input name="handoffConfirmed" type="checkbox" required> मैंने समीक्षा, SKU और केंद्र की मंज़ूरी मिलाई है।</label>
      <button class="gs-action" type="submit">परीक्षण लिस्टिंग जोड़ें</button>
      <p aria-live="polite"></p>
    </form>` : `
    <form data-gs-new-listing-draft hidden>
      <h4>नया लिस्टिंग प्रारूप</h4>
      <p>पहले मौजूदा उत्पाद संदर्भ चुनें। यह बिक्री, कीमत, स्टॉक या SKU की मंज़ूरी नहीं है।</p>
      <label for="gs-new-listing-search">उत्पाद का नाम या जिला</label>
      <input id="gs-new-listing-search" maxlength="100">
      <button class="gs-action" data-gs-new-listing-search type="button">उत्पाद संदर्भ खोजें</button>
      <label for="gs-new-listing-family">उत्पाद संदर्भ चुनें</label>
      <select id="gs-new-listing-family" required><option value="">पहले उत्पाद खोजें</option></select>
      <label for="gs-new-listing-specification">उत्पाद और प्रकार का विवरण (जैसे पैक, साइज़)</label>
      <textarea id="gs-new-listing-specification" required maxlength="500"></textarea>
      <label for="gs-new-listing-evidence">सबूत का संदर्भ कोड</label>
      <input id="gs-new-listing-evidence" maxlength="96" pattern="[A-Za-z0-9]([A-Za-z0-9_]|-){0,95}">
      <button class="gs-action" type="submit" value="draft">नया ड्राफ़्ट सहेजें</button>
      <button class="gs-action" type="submit" value="submit">नया ड्राफ़्ट समीक्षा को भेजें</button>
      <p data-gs-new-listing-status aria-live="polite"></p>
    </form>
    <form data-gs-listing-correction hidden>
      <h4 tabindex="-1"></h4>
      <p data-gs-listing-prior-note></p>
      <label for="gs-listing-correction-specifications">उत्पाद का विवरण</label>
      <textarea id="gs-listing-correction-specifications" required maxlength="500"></textarea>
      <label for="gs-listing-correction-reference">सबूत का संदर्भ कोड</label>
      <input id="gs-listing-correction-reference" maxlength="96" pattern="[A-Za-z0-9]([A-Za-z0-9_]|-){0,95}">
      <button class="gs-action" type="submit" value="draft">बदलाव ड्राफ़्ट में सहेजें</button>
      <button class="gs-action" type="submit" value="submit">समीक्षा के लिए भेजें</button>
    </form>`}`;

  const form = host.querySelector("form");
  const site = form.querySelector("select");
  const status = host.querySelector("[role=status]");
  const results = host.querySelector("ul");
  const next = host.querySelector("[data-gs-listing-queue-next]");
  const review = host.querySelector("[data-gs-listing-review]");
  const correction = host.querySelector("[data-gs-listing-correction]");
  const editor = review || correction;
  let requestNumber = 0;
  let selectionRequest = 0;
  let selected = null;
  let cursor = null;

  const create = host.querySelector("[data-gs-new-listing-draft]");
  const search = create?.querySelector("#gs-new-listing-search");
  const searchButton = create?.querySelector("[data-gs-new-listing-search]");
  const familySelect = create?.querySelector("#gs-new-listing-family");
  const createStatus = create?.querySelector("[data-gs-new-listing-status]");
  let createVersion = 0;
  let draftId;
  let draftSnapshot;
  let selectedFamilies = new Set();
  let createBusy = false;

  function resetCreate() {
    createVersion++;
    if (!create) return;
    create.reset();
    familySelect.replaceChildren(new Option("पहले उत्पाद खोजें",""));
    selectedFamilies.clear();
    draftId = undefined;
    draftSnapshot = undefined;
    createBusy = false;
    create.querySelectorAll("input, select, textarea, button").forEach(field => {field.disabled = false;});
    createStatus.textContent = "";
    create.hidden = !uuid.test(site.value) || form.hidden;
  }
  function clearFamilyResults() {
    createVersion++;
    selectedFamilies.clear();
    familySelect.replaceChildren(new Option("पहले उत्पाद खोजें",""));
    createStatus.textContent = "";
  }

  search?.addEventListener("input",() => {
    if (!draftSnapshot && !createBusy) clearFamilyResults();
  });
  searchButton?.addEventListener("click",async () => {
    if (createBusy || draftSnapshot || create.hidden) return;
    const query = search.value.trim();
    if (!query || query.length>100 || !uuid.test(site.value)) {
      createStatus.textContent = "उत्पाद का नाम या जिला लिखें।";
      search.focus();
      return;
    }
    clearFamilyResults();
    const version = createVersion;
    const location = site.value;
    createBusy = true;
    searchButton.disabled = search.disabled = true;
    createStatus.textContent = "मौजूदा उत्पाद संदर्भ खोजे जा रहे हैं…";
    try {
      const rows = await rpc("search_city_p0_listing_families",{p_location:location,p_query:query,p_limit:20});
      if (!host.isConnected || version!==createVersion || site.value!==location) return;
      if (!Array.isArray(rows) || rows.length>20 || rows.some(row=>!uuid.test(row.family_id) ||
          typeof row.family_name!=="string" || typeof row.category_code!=="string" ||
          (row.district_reference!==null && typeof row.district_reference!=="string"))) throw new Error("Invalid family results");
      selectedFamilies = new Set(rows.map(row=>row.family_id));
      for (const row of rows) familySelect.add(new Option(
        [row.family_name,row.district_reference,row.category_code].filter(Boolean).join(" · "),row.family_id));
      createStatus.textContent = rows.length ? "मौजूदा उत्पाद संदर्भ चुनें।" : "कोई मेल नहीं मिला। दूसरा नाम या जिला लिखें।";
    } catch (error) {
      if (host.isConnected && version===createVersion) createStatus.textContent =
        error.status===403 ? "इस परीक्षण खाते को नए प्रारूप की अनुमति नहीं है।" : "संदर्भ नहीं खुले। फिर कोशिश करें।";
    } finally {
      if (host.isConnected && version===createVersion) {
        searchButton.disabled = search.disabled = false;
        createBusy = false;
      }
    }
  });

  create?.addEventListener("submit",async event=>{
    event.preventDefault();
    if (create.hidden || createBusy) return;
    const submit = event.submitter?.value==="submit";
    const specifications = create.querySelector("textarea").value.trim();
    const evidence = create.querySelector("#gs-new-listing-evidence").value.trim();
    if (!uuid.test(site.value) || !selectedFamilies.has(familySelect.value) || !specifications ||
      (submit && !evidence) || !create.reportValidity()) {
      createStatus.textContent = "उत्पाद संदर्भ, विवरण और जमा करने के लिए सबूत का संदर्भ कोड चुनें।";
      return;
    }
    draftId ??= crypto.randomUUID();
    const args = {p_draft:draftId,p_location:site.value,p_family:familySelect.value,
      p_expected_revision:0,p_specifications:specifications,p_evidence_reference:evidence||null,p_submit:submit};
    if (draftSnapshot && JSON.stringify(draftSnapshot)!==JSON.stringify(args)) {
      createStatus.textContent = "पिछली कोशिश की पुष्टि नहीं मिली। पहले उसी विवरण को फिर भेजें या कतार में उसका रिकॉर्ड जाँचें।";
      return;
    }
    draftSnapshot=args;
    const version=createVersion;
    createBusy=true;
    const controls=[...create.querySelectorAll("input,select,textarea,button")];
    controls.forEach(field=>{field.disabled=true;});
    createStatus.textContent="परीक्षण प्रारूप सहेजा जा रहा है…";
    try {
      const result=await rpc("save_listing_draft_revision",args);
      if (!host.isConnected || version!==createVersion || site.value!==args.p_location) return;
      if (result?.draft_id!==draftId || result.revision!==1 || result.submitted!==submit) throw new Error("Unexpected draft revision");
      resetCreate();
      await load(false,submit ? "नया प्रारूप समीक्षा के लिए भेजा गया।" : "नया प्रारूप सहेजा गया।");
    } catch (error) {
      if (host.isConnected && version===createVersion) {
        if (error.status===401 || error.status===403) {
          resetCreate();
          showError(error);
        } else {
          createStatus.textContent="सहेजने की पुष्टि नहीं हुई। उन्हीं विवरणों से फिर कोशिश करें।";
            }
      }
    } finally {
      if (host.isConnected && version===createVersion) {
        createBusy=false;
        controls.forEach(field=>{field.disabled=false;});
      }
    }
  });

  const handoff = host.querySelector("[data-gs-franchise-listing-handoff]");
  handoff?.addEventListener("input",event => {
    if (event.target !== handoff.elements.handoffConfirmed) handoff.elements.handoffConfirmed.checked = false;
    handoff.querySelector("p").textContent = "";
  });
  handoff?.addEventListener("submit",async event => {
    event.preventDefault();
    const inputs = handoff.elements;
    const values = [inputs.draft,inputs.listing,inputs.sku,inputs.pickup].map(field => field.value.trim().toLowerCase());
    const result = handoff.querySelector("p");
    if (values.some(value => !uuid.test(value))) {
      result.textContent = "संदर्भ कोड जाँचें।";
      return;
    }
    const [draft,listing,sku,pickup] = values;
    const args = {p_draft_id:draft,p_revision:inputs.revision.valueAsNumber,
      p_listing_id:listing,p_reviewed_sku_id:sku,p_pickup_approval_id:pickup,p_confirmed:inputs.handoffConfirmed.checked};
    const fields = [...inputs];
    fields.forEach(field => { field.disabled = true; });
    result.textContent = "समीक्षा और मौजूदा ऑफ़र जाँचे जा रहे हैं।";
    try {
      const id = await rpc("approve_franchise_reviewed_listing",args);
      if (!host.isConnected) return;
      if (!uuid.test(id)) throw new Error("Invalid listing handoff");
      result.textContent = `स्वीकृत लिस्टिंग का कोड ${id}।`;
    } catch (error) {
      if (!host.isConnected) return;
      result.textContent = error.status === 403
        ? "लिस्टिंग जोड़ने के लिए स्वतंत्र संचालन मंज़ूरी चाहिए।"
        : "लिस्टिंग नहीं जुड़ी। मौजूदा संस्करण, ऑफ़र और केंद्र जाँचें।";
    } finally {
      fields.forEach(field => { field.disabled = false; });
    }
  });


  function clearSelection() {
    selectionRequest += 1;
    selected = null;
    editor.hidden = true;
    editor.reset();
    editor.querySelectorAll("button").forEach(button => { button.disabled = false; });
    editor.querySelectorAll("h4, p").forEach(node => { node.textContent = ""; });
  }

  function clearRows() {
    requestNumber += 1;
    clearSelection();
    results.replaceChildren();
    next.hidden = true;
    cursor = null;
  }

  function showError(error) {
    if (error.status === 401 || error.status === 403) {
      clearRows();
      form.hidden = true;
      resetCreate();
      status.textContent = "इस खाते को कतार देखने की अनुमति नहीं है।";
    } else {
      next.hidden = cursor === null;
      status.textContent = "कतार अभी उपलब्ध नहीं है। फिर कोशिश करें।";
    }
  }

  function makeRow(row) {
    if (typeof row?.draft_id !== "string" || typeof row.revision_created_at !== "string" ||
        !Number.isFinite(Date.parse(row.revision_created_at)) || !Number.isInteger(row.revision) ||
        row.revision < 1 || !Object.hasOwn(draftStates, row.draft_status)) {
      throw new Error("Invalid listing queue row");
    }
    const item = document.createElement("li");
    item.textContent = `${row.draft_id} · संस्करण ${row.revision} · ${draftStates[row.draft_status]}`;
    if (review ? row.draft_status === "SUBMITTED" : ["DRAFT", "NEEDS_INFORMATION"].includes(row.draft_status)) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gs-action";
      button.textContent = "संस्करण खोलें";
      button.addEventListener("click", () => openRevision(row, item));
      item.append(" ", button);
    }
    return item;
  }

  async function openRevision(row, item) {
    clearSelection();
    const current = selectionRequest;
    status.textContent = "चुना संस्करण लोड हो रहा है…";
    try {
      const records = await rpc(review ? "read_listing_review_revision" : "read_listing_correction_revision", {
        p_location: site.value, p_draft: row.draft_id, p_revision: row.revision
      });
      if (!host.isConnected || current !== selectionRequest) return;
      const detail = Array.isArray(records) && records.length === 1 && records[0];
      if (detail?.draft_id !== row.draft_id || detail.revision !== row.revision ||
          typeof detail.specifications !== "string" || (review
            ? typeof detail.evidence_reference !== "string"
            : typeof detail.catalogue_family_id !== "string" || detail.catalogue_family_id !== row.catalogue_family_id ||
              (detail.evidence_reference !== null && typeof detail.evidence_reference !== "string"))) {
        status.textContent = review ? "चुना संस्करण समीक्षा के लिए उपलब्ध नहीं है। कतार फिर खोलें।"
          : "चुना संस्करण संशोधन के लिए उपलब्ध नहीं है। कतार फिर खोलें।";
        return;
      }
      const heading = editor.querySelector("h4");
      heading.textContent = `${row.draft_id} · संस्करण ${row.revision}`;
      if (review) {
        review.querySelector("[data-gs-listing-specifications]").textContent = detail.specifications;
        review.querySelector("[data-gs-listing-reference]").textContent = detail.evidence_reference;
      } else {
        correction.querySelector("textarea").value = detail.specifications;
        correction.querySelector("input").value = detail.evidence_reference ?? "";
        if (Number.isInteger(detail.requested_revision) && typeof detail.review_note === "string") {
          correction.querySelector("[data-gs-listing-prior-note]").textContent =
            `संस्करण ${detail.requested_revision} की समीक्षा टिप्पणी: ${detail.review_note}`;
        }
      }
      selected = { row, item };
      editor.hidden = false;
      heading.focus();
      status.textContent = "चुना संस्करण खुला है।";
    } catch (error) {
      if (host.isConnected && current === selectionRequest) showError(error);
    }
  }

  review?.addEventListener("submit", async event => {
    event.preventDefault();
    const button = review.querySelector("button");
    if (!selected || button.disabled) return;
    const decision = review.querySelector("select").value;
    const note = review.querySelector("textarea").value.trim();
    if (!["REVIEWED", "NEEDS_INFORMATION"].includes(decision)) return;
    if (decision === "NEEDS_INFORMATION" && !note) {
      status.textContent = "और जानकारी माँगने के लिए टिप्पणी लिखें।";
      review.querySelector("textarea").focus();
      return;
    }
    button.disabled = true;
    const current = selectionRequest;
    const { row, item } = selected;
    status.textContent = "परीक्षण समीक्षा सहेजी जा रही है…";
    try {
      const result = await rpc("review_listing_draft_revision", {
        p_draft: row.draft_id, p_revision: row.revision, p_decision: decision, p_note: note || null
      });
      if (!host.isConnected || current !== selectionRequest) return;
      if (result?.draft_id !== row.draft_id || result.revision !== row.revision || result.decision !== decision) {
        throw new Error("Invalid listing review result");
      }
      clearSelection();
      item.remove();
      status.textContent = "परीक्षण समीक्षा दर्ज हुई।";
      form.querySelector("button").focus();
    } catch (error) {
      if (!host.isConnected || current !== selectionRequest) return;
      clearSelection();
      if (error.status === 401 || error.status === 403) showError(error);
      else status.textContent = "समीक्षा सहेजने की पुष्टि नहीं हुई। कतार फिर खोलें।";
    }
  });

  correction?.addEventListener("submit", async event => {
    event.preventDefault();
    const button = event.submitter;
    if (!selected || !button || button.disabled) return;
    const submit = button.value === "submit";
    const specifications = correction.querySelector("textarea").value.trim();
    const reference = correction.querySelector("input").value.trim();
    if (!specifications || (submit && !reference)) {
      status.textContent = "समीक्षा के लिए विवरण और सबूत का संदर्भ कोड दें।";
      correction.querySelector(specifications ? "input" : "textarea").focus();
      return;
    }
    correction.querySelectorAll("button").forEach(action => { action.disabled = true; });
    const current = selectionRequest;
    const { row } = selected;
    status.textContent = "संशोधन सहेजा जा रहा है…";
    try {
      const result = await rpc("save_listing_draft_revision", {
        p_draft: row.draft_id, p_location: site.value, p_family: row.catalogue_family_id,
        p_expected_revision: row.revision, p_specifications: specifications,
        p_evidence_reference: reference || null, p_submit: submit
      });
      if (!host.isConnected || current !== selectionRequest) return;
      if (result?.draft_id !== row.draft_id || result.revision !== row.revision + 1 || result.submitted !== submit) {
        throw new Error("Invalid listing correction result");
      }
      form.querySelector("button").focus();
      await load(false, submit ? "नया संस्करण समीक्षा के लिए भेजा गया।" : "नया ड्राफ़्ट संस्करण सहेजा गया।");
    } catch (error) {
      if (!host.isConnected || current !== selectionRequest) return;
      clearSelection();
      if (error.status === 401 || error.status === 403) showError(error);
      else status.textContent = "संशोधन सहेजने की पुष्टि नहीं हुई। कतार फिर खोलें।";
    }
  });

  async function load(nextPage = false, successMessage) {
    if (!nextPage) clearRows();
    const current = ++requestNumber;
    next.hidden = true;
    status.textContent = "कतार लोड हो रही है…";
    try {
      const rows = await scopedRpc("list_listing_draft_queue", {
        p_location: site.value, p_limit: pageSize, ...(nextPage ? cursor : {})
      });
      if (!host.isConnected || current !== requestNumber) return;
      if (!Array.isArray(rows) || rows.length > pageSize) throw new Error("Invalid listing queue");
      results.append(...rows.map(makeRow));
      const last = rows.at(-1);
      cursor = rows.length === pageSize
        ? { p_after_created_at: last.revision_created_at, p_after_draft: last.draft_id }
        : null;
      next.hidden = cursor === null;
      status.textContent = successMessage ?? (results.childElementCount ? "कतार तैयार है।" : "इस केंद्र में कोई प्रविष्टि नहीं है।");
    } catch (error) {
      if (host.isConnected && current === requestNumber) showError(error);
    }
  }

  site.addEventListener("change", () => {
    clearRows();
    resetCreate();
    status.textContent = "चुने हुए केंद्र की कतार देखें।";
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    load();
  });
  next.addEventListener("click", () => { if (cursor) load(true); });

  status.textContent = "सौंपे गए केंद्र लोड हो रहे हैं…";
  scopedRpc("list_my_listing_draft_sites").then(sites => {
    if (!host.isConnected) return;
    if (!Array.isArray(sites) || sites.some(item =>
      typeof item?.location_id !== "string" || typeof item.location_name !== "string")) {
      throw new Error("Invalid listing site roster");
    }
    site.replaceChildren(...sites.map(item => new Option(item.location_name, item.location_id)));
    form.hidden = sites.length === 0;
    resetCreate();
    status.textContent = sites.length ? "केंद्र चुनें।" : "इस खाते को कोई केंद्र नहीं सौंपा गया है।";
  }).catch(error => { if (host.isConnected) showError(error); });
}
