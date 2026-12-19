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
  const rpc = (name, args) => callFixtureRpc(fixtureFlag, "__listing_queue_fixture__", name,
    { p_capability: capability, ...args });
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
    <button class="gs-action" type="button" data-gs-listing-queue-next hidden>अगली प्रविष्टियाँ देखें</button>`;

  const form = host.querySelector("form");
  const site = form.querySelector("select");
  const status = host.querySelector("[role=status]");
  const results = host.querySelector("ul");
  const next = host.querySelector("[data-gs-listing-queue-next]");
  let requestNumber = 0;
  let cursor = null;

  function clearRows() {
    requestNumber += 1;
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
    return item;
  }

  async function load(nextPage = false) {
    if (!nextPage) clearRows();
    const current = ++requestNumber;
    next.hidden = true;
    status.textContent = "कतार लोड हो रही है…";
    try {
      const rows = await rpc("list_listing_draft_queue", {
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
  rpc("list_my_listing_draft_sites").then(sites => {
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
