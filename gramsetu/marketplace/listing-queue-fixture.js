import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const fixtureFlag = "gs_listing_queue";
const pageSize = 20;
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
    </form>` : ""}`;

  const form = host.querySelector("form");
  const site = form.querySelector("select");
  const status = host.querySelector("[role=status]");
  const results = host.querySelector("ul");
  const next = host.querySelector("[data-gs-listing-queue-next]");
  const review = host.querySelector("[data-gs-listing-review]");
  let requestNumber = 0;
  let reviewRequest = 0;
  let selected = null;
  let cursor = null;

  function clearReview() {
    reviewRequest += 1;
    selected = null;
    if (!review) return;
    review.hidden = true;
    review.reset();
    review.querySelector("button").disabled = false;
    review.querySelectorAll("h4, p").forEach(node => { node.textContent = ""; });
  }

  function clearRows() {
    requestNumber += 1;
    clearReview();
    results.replaceChildren();
    next.hidden = true;
    cursor = null;
  }

  function showError(error) {
    if (error.status === 401 || error.status === 403) {
      clearRows();
      form.hidden = true;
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
    if (review && row.draft_status === "SUBMITTED") {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gs-action";
      button.textContent = "संस्करण खोलें";
      button.addEventListener("click", () => openReview(row, item));
      item.append(" ", button);
    }
    return item;
  }

  async function openReview(row, item) {
    clearReview();
    const current = reviewRequest;
    status.textContent = "चुना संस्करण लोड हो रहा है…";
    try {
      const records = await rpc("read_listing_review_revision", {
        p_location: site.value, p_draft: row.draft_id, p_revision: row.revision
      });
      if (!host.isConnected || current !== reviewRequest) return;
      const detail = Array.isArray(records) && records.length === 1 && records[0];
      if (detail?.draft_id !== row.draft_id || detail.revision !== row.revision ||
          typeof detail.specifications !== "string" || typeof detail.evidence_reference !== "string") {
        status.textContent = "चुना संस्करण समीक्षा के लिए उपलब्ध नहीं है। कतार फिर खोलें।";
        return;
      }
      const heading = review.querySelector("h4");
      heading.textContent = `${row.draft_id} · संस्करण ${row.revision}`;
      review.querySelector("[data-gs-listing-specifications]").textContent = detail.specifications;
      review.querySelector("[data-gs-listing-reference]").textContent = detail.evidence_reference;
      selected = { row, item };
      review.hidden = false;
      heading.focus();
      status.textContent = "चुना संस्करण समीक्षा के लिए खुला है।";
    } catch (error) {
      if (host.isConnected && current === reviewRequest) showError(error);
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
    const current = reviewRequest;
    const { row, item } = selected;
    status.textContent = "परीक्षण समीक्षा सहेजी जा रही है…";
    try {
      const result = await rpc("review_listing_draft_revision", {
        p_draft: row.draft_id, p_revision: row.revision, p_decision: decision, p_note: note || null
      });
      if (!host.isConnected || current !== reviewRequest) return;
      if (result?.draft_id !== row.draft_id || result.revision !== row.revision || result.decision !== decision) {
        throw new Error("Invalid listing review result");
      }
      clearReview();
      item.remove();
      status.textContent = "परीक्षण समीक्षा दर्ज हुई।";
      form.querySelector("button").focus();
    } catch (error) {
      if (!host.isConnected || current !== reviewRequest) return;
      clearReview();
      if (error.status === 401 || error.status === 403) showError(error);
      else status.textContent = "समीक्षा सहेजने की पुष्टि नहीं हुई। कतार फिर खोलें।";
    }
  });

  async function load(nextPage = false) {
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
      status.textContent = results.childElementCount ? "कतार तैयार है।" : "इस केंद्र में कोई प्रविष्टि नहीं है।";
    } catch (error) {
      if (host.isConnected && current === requestNumber) showError(error);
    }
  }

  site.addEventListener("change", () => {
    clearRows();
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
    status.textContent = sites.length ? "केंद्र चुनें।" : "इस खाते को कोई केंद्र नहीं सौंपा गया है।";
  }).catch(error => { if (host.isConnected) showError(error); });
}
