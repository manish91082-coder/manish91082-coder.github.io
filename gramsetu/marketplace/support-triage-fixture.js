import { areHostedGaonServicesEnabled, callHostedGaonRpc, getStagingSession } from "./backend.js";
import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const fixtureFlag = "gs_support_triage";
const priorities = { NORMAL: "सामान्य", HIGH: "उच्च", URGENT: "तत्काल" };
const statuses = {
  OPEN: "खुला", ASSIGNED: "सौंपा गया", IN_PROGRESS: "काम जारी",
  WAITING_CUSTOMER: "ग्राहक के उत्तर की प्रतीक्षा", RESOLVED: "समाधान दर्ज"
};
const supportAccessDenied = error => [401,403].includes(error.status) || ["28000","42501"].includes(error.code);
const resolutionUnconfirmed = "समाधान की पुष्टि बाकी है। मौजूदा स्थिति देखने के लिए कतार फिर लोड करें।";
const transitions = {
  ASSIGNED: [["START", "काम शुरू करें"]],
  IN_PROGRESS: [["WAIT_CUSTOMER", "ग्राहक के उत्तर की प्रतीक्षा दर्ज करें"], ["RESOLVE", "समाधान दर्ज करें"]],
  WAITING_CUSTOMER: [["RESUME", "काम फिर शुरू करें"]],
  RESOLVED: [["CLOSE", "टिकट बंद करें"]]
};

export function supportTriageFixtureEnabled() {
  return areHostedGaonServicesEnabled() || fixtureEnabled(fixtureFlag);
}

async function rpc(name, args = {}) {
  if (!areHostedGaonServicesEnabled()) return callFixtureRpc(fixtureFlag,"__support_triage_fixture__",name,args);
  if (name !== "session") return callHostedGaonRpc(name,args);

  const session = await getStagingSession();
  if (!session) return null;
  const role = await callHostedGaonRpc("read_my_gaon_hosted_service_role");
  return {user_id:session.user.id,role};
}

const notificationReasons = {
  RETRY_LIMIT_REACHED: "दोबारा प्रयास की सीमा पूरी हुई",
  PERMANENT_FAILURE: "स्थायी त्रुटि दर्ज हुई",
  OUTCOME_UNKNOWN: "नतीजे की पुष्टि बाकी है"
};
const notificationChannels = { EMAIL: "ईमेल", SMS: "एसएमएस" };
const reviewTime = new Intl.DateTimeFormat("hi-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata"
});

function mountNotificationReview(host) {
  const panel = host.querySelector("[data-gs-notification-review]");
  const refresh = panel.querySelector("button");
  const status = panel.querySelector('[role="status"]');
  const list = panel.querySelector("ul");

  async function load() {
    if (refresh.disabled) return;
    refresh.disabled = true;
    list.replaceChildren();
    status.textContent = "समीक्षा सूची लोड हो रही है…";
    try {
      const rows = await rpc("support_notification_simulation_review_queue", { p_limit: 20 });
      if (!Array.isArray(rows) || rows.some(row => !row ||
        typeof row.support_ticket_id !== "string" ||
        !Object.hasOwn(notificationReasons, row.reason) || !Object.hasOwn(notificationChannels, row.channel) ||
        typeof row.created_at !== "string" || !Number.isFinite(Date.parse(row.created_at)))) {
        throw new Error("Invalid simulated notification review");
      }
      if (!host.isConnected) return;
      for (const row of rows) {
        const item = document.createElement("li");
        const reason = document.createElement("strong");
        reason.textContent = notificationReasons[row.reason];
        const details = document.createElement("p");
        details.textContent = `टिकट ${row.support_ticket_id} · ${notificationChannels[row.channel]} · ${reviewTime.format(new Date(row.created_at))}`;
        item.append(reason, details);
        list.append(item);
      }
      status.textContent = rows.length ? "" : "समीक्षा के लिए कोई परीक्षण सूचना नहीं है।";
    } catch (error) {
      if (host.isConnected) status.textContent = error.status === 403
        ? "इस खाते को सूचना समीक्षा सूची की अनुमति नहीं है।"
        : "सूचना समीक्षा सूची उपलब्ध नहीं है। फिर से लोड करें।";
    } finally {
      refresh.disabled = false;
    }
  }

  panel.addEventListener("toggle", () => { if (panel.open) load(); });
  refresh.addEventListener("click", load);
}

const custodyQuantities = [
  ["expected_quantity", "अपेक्षित"], ["received_quantity", "मिली"],
  ["missing_quantity", "कम"], ["damaged_quantity", "क्षतिग्रस्त"]
];

function mountRentalCustodyReview(host) {
  const panel = host.querySelector("[data-rental-custody-review]");
  const lookup = panel.querySelector("[data-rental-review-lookup]");
  const decision = panel.querySelector("[data-rental-review-submit]");
  const status = panel.querySelector("[data-rental-review-status]");
  const notes = panel.querySelector("[data-rental-review-notes]");
  let reviewed = null;
  let request = 0;
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

  function clear() {
    reviewed = null;
    notes.textContent = "";
    status.textContent = "";
    decision.hidden = true;
    decision.reset();
  }

  async function load(id, version) {
    const row = await rpc("read_gaon_saathi_rental_custody_dispute",{p_booking_id:id});
    if (!host.isConnected || version !== request) return;
    if (row === null) {
      status.textContent = "इस बुकिंग पर समीक्षा के लिए कोई खुला सुपुर्दगी या वापसी मामला नहीं मिला।";
      return;
    }
    const overdueHandover = row.review_reason === "OVERDUE_HANDOVER";
    const validBuyerRecord = overdueHandover
      ? row.phase === "HANDOVER" && row.buyer_note === null && row.buyer_confirmed === null
      : row.review_reason === "DISPUTED" && typeof row.buyer_note === "string" && typeof row.buyer_confirmed === "boolean";
    if (row.booking_id !== id || typeof row.reviewed !== "boolean" || !["HANDOVER","RETURN"].includes(row.phase) ||
        !validBuyerRecord || typeof row.operator_confirmed !== "boolean" ||
        ![row.asset,row.parts,row.operator_note].every(value => typeof value === "string")) {
      throw new Error("Invalid rental review");
    }
    const confirmation = confirmed => confirmed ? "पुष्टि की" : "असहमति दर्ज की";
    const buyerRecord = overdueHandover ? "ग्राहक की सुपुर्दगी जाँच दर्ज नहीं है।"
      : `ग्राहक ने ${confirmation(row.buyer_confirmed)}: ${row.buyer_note}।`;
    notes.textContent = `उपकरण ${row.asset} · हिस्से ${row.parts}। ${buyerRecord} केंद्र ने ${confirmation(row.operator_confirmed)}: ${row.operator_note}।`;
    decision.querySelector("[data-rental-review-confirmation]").textContent = row.phase === "HANDOVER"
      ? "उपकरण सुरक्षित रूप से केंद्र पर है। मैं इस किराये की बुकिंग रद्द करने की पुष्टि करता/करती हूँ।"
      : "मैंने पुष्टि की कि उपकरण केंद्र पर वापस है और इस्तेमाल के लिए सुरक्षित है।";
    decision.querySelector("button[type=submit]").textContent = row.phase === "HANDOVER"
      ? "सुपुर्दगी की समीक्षा और बुकिंग रद्द करें" : "वापसी की समीक्षा दर्ज करें";
    reviewed = row;
    decision.hidden = row.reviewed;
    if (row.reviewed) status.textContent = row.phase === "HANDOVER" ?
      "सुपुर्दगी की स्वतंत्र समीक्षा दर्ज हुई। बुकिंग रद्द है।" : "वापसी की स्वतंत्र समीक्षा दर्ज है।";
    else if (overdueHandover) status.textContent = "किराये का समय बीत गया है। उपकरण केंद्र पर सुरक्षित मिलने पर ही बुकिंग रद्द करें।";
    else if (row.phase === "HANDOVER") status.textContent = "इस सुपुर्दगी विवाद की पुष्टि से किराये की बुकिंग रद्द होगी।";
  }

  lookup.elements.booking.addEventListener("input",() => { request++; clear(); });
  lookup.addEventListener("submit",async event => {
    event.preventDefault();
    const version = ++request;
    const id = lookup.elements.booking.value.trim().toLowerCase();
    clear();
    if (!uuid.test(id)) {
      status.textContent = "किराये की बुकिंग का सही कोड डालें।";
      return;
    }
    try { await load(id,version); }
    catch {
      if (!host.isConnected || version !== request) return;
      status.textContent = "इस खाते से समीक्षा नहीं खुली।";
    }
  });
  decision.addEventListener("submit",async event => {
    event.preventDefault();
    if (!reviewed || reviewed.reviewed || !decision.elements.confirmed.checked) return;
    const version = ++request;
    const id = reviewed.booking_id;
    const evidence = decision.elements.evidence.value.trim();
    clear();
    try {
      const saved = await rpc("clear_gaon_saathi_rental_custody",{
        p_booking_id:id,p_evidence_reference:evidence,p_confirmed:true
      });
      if (saved !== id) throw new Error("Invalid custody review reference");
      await load(id,version);
    } catch {
      if (!host.isConnected || version !== request) return;
      status.textContent = "समीक्षा दर्ज नहीं हुई। रिकॉर्ड और अनुमति फिर जाँचें।";
    }
  });
  panel.hidden = false;
}

export function mountSupportTriageFixture(host) {
  const hosted = areHostedGaonServicesEnabled();
  host.classList.add("gs-card", "gs-assisted-request");
  host.innerHTML = `
    <h3>सहायता टिकटों की कतार</h3>
    <p class="gs-form-note">${hosted ? "काल्पनिक सेवा टिकट।" : "स्थानीय परीक्षण के टिकट।"} ग्राहक को कोई संदेश नहीं भेजा जाएगा।</p>
    ${hosted ? '<a class="gs-action" href="#/apply/producer">परीक्षण खाते में साइन इन करें</a>' : ""}
    <p role="status" tabindex="-1" data-gs-support-status>परीक्षण खाता जाँचा जा रहा है…</p>
    <div data-gs-support-controls hidden>
      <button class="gs-action" type="button" data-action="support-triage-refresh">कतार फिर लोड करें</button>
      <div class="gs-grid" data-gs-support-queue></div>
      <section data-rental-custody-review hidden>
        <h4>किराये की सुपुर्दगी या वापसी की समीक्षा</h4>
        <form data-rental-review-lookup>
          <label>किराये की बुकिंग का कोड <input name="booking" maxlength="36" required></label>
          <button type="submit" class="gs-action">सुपुर्दगी या वापसी की जाँच देखें</button>
        </form>
        <p data-rental-review-notes></p>
        <p aria-live="polite" data-rental-review-status></p>
        <form data-rental-review-submit hidden>
          <label>उपकरण की स्वतंत्र जाँच का कोड <input name="evidence" maxlength="96" required></label>
          <label><input type="checkbox" name="confirmed" required> <span data-rental-review-confirmation></span></label>
          <button type="submit" class="gs-action">वापसी की समीक्षा दर्ज करें</button>
        </form>
      </section>
      <details class="gs-card" data-gs-notification-review ${hosted ? "hidden" : ""}>
        <summary>परीक्षण सूचनाओं की समीक्षा</summary>
        <p class="gs-form-note">सिर्फ़ समीक्षा के लिए दर्ज परीक्षण नतीजे।</p>
        <button class="gs-action" type="button" data-action="support-notification-review-refresh">समीक्षा सूची फिर लोड करें</button>
        <p role="status"></p>
        <ul aria-label="समीक्षा के लिए परीक्षण सूचनाएँ"></ul>
      </details>
    </div>`;

  const status = host.querySelector("[data-gs-support-status]");
  const controls = host.querySelector("[data-gs-support-controls]");
  const refresh = controls.querySelector("button");
  const queue = controls.querySelector("[data-gs-support-queue]");
  let account;
  let pending = false;
  let retry = null;
  let queueVersion = 0;
  let closeRepairIssue = null;

  function clearDeniedQueue(message) {
    queueVersion += 1;
    retry = null;
    closeRepairIssue?.();
    queue.replaceChildren();
    status.textContent = message;
    status.focus();
  }

  function addReturnCustodyDetails(article, actions, ticket) {
    const button = document.createElement("button");
    button.className = "gs-action";
    button.type = "button";
    button.textContent = "वापसी की मात्रा देखें";
    const detail = document.createElement("p");
    detail.dataset.gsCustodyDetail = "";
    detail.setAttribute("aria-live", "polite");
    detail.hidden = true;
    article.insertBefore(detail, actions);
    actions.append(button);
    button.addEventListener("click", async () => {
      if (pending || button.disabled) return;
      const version = queueVersion;
      const current = () => article.isConnected && version === queueVersion;
      button.disabled = true;
      detail.hidden = false;
      detail.textContent = "वापसी का विवरण लोड हो रहा है…";
      try {
        const rows = await rpc("read_assigned_return_custody_context", { p_ticket_id: ticket.ticket_id });
        if (!current()) return;
        if (Array.isArray(rows) && rows.length === 0) {
          detail.textContent = "इस टिकट में वापसी की मात्रा उपलब्ध नहीं है।";
          return;
        }
        const row = rows?.[0];
        if (!Array.isArray(rows) || rows.length !== 1 || row?.ticket_id !== ticket.ticket_id ||
            custodyQuantities.some(([key]) => !Number.isFinite(row[key]) || row[key] < 0)) {
          throw new Error("Invalid return custody context");
        }
        detail.textContent = custodyQuantities.map(([key, label]) => `${label} ${row[key]}`).join(" · ");
      } catch (error) {
        if (!current()) return;
        if (supportAccessDenied(error)) clearDeniedQueue("वापसी का विवरण देखने की अनुमति नहीं मिली। कतार फिर लोड करें।");
        else detail.textContent = "वापसी का विवरण लोड नहीं हुआ। फिर से प्रयास करें।";
      } finally {
        button.disabled = false;
      }
    });
  }

  function addRepairIssueDetails(article, actions, ticket) {
    const button = document.createElement("button");
    button.className = "gs-action";
    button.type = "button";
    const browseLabel = "मरम्मत की शिकायत देखें";
    button.textContent = browseLabel;
    button.setAttribute("aria-expanded","false");
    const detail = document.createElement("p");
    detail.id = `gs-repair-complaint-${ticket.ticket_id}`;
    detail.dataset.gsRepairSupportDetail = "";
    detail.setAttribute("aria-live","polite");
    detail.hidden = true;
    button.setAttribute("aria-controls",detail.id);
    article.insertBefore(detail,actions);
    actions.append(button);
    let detailVersion = 0;

    function close() {
      closeRepairIssue = null;
      detailVersion++;
      detail.hidden = true;
      detail.textContent = "";
      button.textContent = browseLabel;
      button.setAttribute("aria-expanded","false");
    }
    button.addEventListener("keydown",event => {
      if (event.key === "Escape" && closeRepairIssue === close) {
        event.preventDefault();
        close();
      }
    });
    button.addEventListener("click",async () => {
      if (pending) return;
      if (closeRepairIssue === close) {
        close();
        return;
      }
      closeRepairIssue?.();
      closeRepairIssue = close;
      const version = queueVersion;
      const request = ++detailVersion;
      const current = () => article.isConnected && version === queueVersion &&
        closeRepairIssue === close && request === detailVersion;
      button.textContent = "मरम्मत की शिकायत छिपाएँ";
      button.setAttribute("aria-expanded","true");
      detail.hidden = false;
      detail.textContent = "शिकायत लोड हो रही है…";
      try {
        const issue = await rpc("read_assigned_gaon_saathi_repair_issue",{p_ticket_id:ticket.ticket_id});
        if (!current()) return;
        if (issue !== null && (issue?.ticket_id !== ticket.ticket_id ||
            typeof issue.issue_summary !== "string" || !issue.issue_summary.trim())) {
          throw new Error("Invalid repair issue");
        }
        detail.textContent = issue === null ? "इस टिकट की मरम्मत शिकायत उपलब्ध नहीं है।" : issue.issue_summary;
      } catch (error) {
        if (!current()) return;
        if (supportAccessDenied(error)) clearDeniedQueue("शिकायत की अनुमति नहीं मिली। कतार फिर लोड करें।");
        else detail.textContent = "शिकायत लोड नहीं हुई। फिर कोशिश करें।";
      }
    });
  }

  function describe(ticket) {
    const article = document.createElement("article");
    article.className = "gs-card";
    article.dataset.ticketId = ticket.ticket_id;
    const heading = document.createElement("h4");
    heading.textContent = `टिकट ${ticket.ticket_id}`;
    const summary = document.createElement("p");
    const assignment = ticket.assigned_to === account.user_id ? "आपके पास" :
      ticket.assigned_to ? "सौंपा गया" : "अभी किसी को नहीं सौंपा गया";
    summary.textContent = `${statuses[ticket.ticket_status]} · ${priorities[ticket.priority]} प्राथमिकता · ${assignment}`;
    const actions = document.createElement("div");
    actions.className = "gs-action-row";
    article.append(heading, summary, actions);

    function actionButton(action, label, priority = () => null) {
      const button = document.createElement("button");
      button.className = "gs-action";
      button.type = "button";
      button.dataset.action = "support-triage-" + action.toLowerCase();
      button.textContent = label;
      button.addEventListener("click", () => changeTicket(ticket, action, priority()));
      actions.append(button);
    }

    const canManage = account.role === "OPERATIONS_ADMIN" || account.role === "SUPER_ADMIN" ||
      ticket.assigned_to === account.user_id;
    if (account.role === "SUPPORT" && !ticket.assigned_to && ticket.ticket_status === "OPEN") {
      actionButton("ASSIGN", "टिकट अपने नाम लें");
    }
    if (canManage && ticket.ticket_status !== "RESOLVED") {
      const field = document.createElement("div");
      field.className = "gs-form-field";
      const label = document.createElement("label");
      label.textContent = "प्राथमिकता";
      const select = document.createElement("select");
      select.className = "gs-field";
      select.id = `gs-support-priority-${ticket.ticket_id}`;
      label.htmlFor = select.id;
      for (const [value, label] of Object.entries(priorities)) {
        select.add(new Option(label, value, false, value === ticket.priority));
      }
      field.append(label, select);
      actions.append(field);
      actionButton("SET_PRIORITY", "प्राथमिकता सहेजें", () => select.value);
    }
    if (account.role === "SUPPORT" && ticket.assigned_to === account.user_id) {
      if (!hosted) addReturnCustodyDetails(article, actions, ticket);
      addRepairIssueDetails(article, actions, ticket);
    }
    if (canManage) {
      for (const [action, label] of transitions[ticket.ticket_status] || []) {
        if (action === "RESOLVE") {
          const form = document.createElement("form");
          form.innerHTML = `<label><input type="checkbox" name="reviewed" required> मैंने मूल शिकायत का समाधान जाँच लिया है।</label>
            <button class="gs-action" type="submit">समाधान दर्ज करें</button>`;
          form.addEventListener("submit",event => {
            event.preventDefault();
            if (form.elements.reviewed.checked) changeTicket(ticket,action,null);
          });
          actions.append(form);
        } else {
          actionButton(action,label);
        }
      }
    }
    return article;
  }

  async function loadQueue() {
    const tickets = await rpc("support_triage_queue", { p_limit: 20 });
    if (!Array.isArray(tickets) || tickets.some(ticket =>
      !ticket || typeof ticket.ticket_id !== "string" || !Number.isInteger(ticket.revision) ||
      !Object.hasOwn(statuses, ticket.ticket_status) || !Object.hasOwn(priorities, ticket.priority))) {
      throw new Error("Invalid synthetic queue");
    }
    if (!host.isConnected) return;
    if (retry && !tickets.some(ticket => ticket.ticket_id === retry.ticket && ticket.revision === retry.revision)) retry = null;
    queue.replaceChildren(...tickets.map(describe));
    if (!tickets.length) {
      const empty = document.createElement("p");
      empty.textContent = "इस खाते के लिए कोई सक्रिय टिकट नहीं है।";
      queue.append(empty);
    }
    return tickets;
  }

  async function run(task, focusResult = false) {
    if (pending) return;
    pending = true;
    queueVersion += 1;
    closeRepairIssue?.();
    for (const detail of queue.querySelectorAll("[data-gs-custody-detail], [data-gs-repair-support-detail]")) {
      detail.textContent = "";
      detail.hidden = true;
    }
    const enabled = controls.querySelectorAll("button:enabled, select:enabled");
    enabled.forEach(field => { field.disabled = true; });
    status.textContent = "कतार की जाँच जारी है…";
    try {
      const message = await task();
      if (host.isConnected) status.textContent = message;
    } catch (error) {
      if (!host.isConnected) return;
      if (error.status === 401 || error.status === 403) queue.replaceChildren();
      status.textContent = "कतार या कार्रवाई उपलब्ध नहीं है। फिर से लोड करें।";
    } finally {
      pending = false;
      enabled.forEach(field => { field.disabled = false; });
      if (focusResult && host.isConnected) status.focus();
    }
  }

  function changeTicket(ticket, action, priority) {
    run(async () => {
      const key = JSON.stringify([ticket.ticket_id, ticket.revision, action, priority]);
      if (retry?.key !== key) {
        retry = { key, id: crypto.randomUUID(), ticket: ticket.ticket_id, revision: ticket.revision };
      }
      const resolving = action === "RESOLVE";
      const eventId = retry.id;
      let receipt;
      try {
        receipt = await rpc("record_support_triage_action", {
          p_event_id: eventId, p_ticket_id: ticket.ticket_id, p_expected_revision: ticket.revision,
          p_action: action, p_assignee_id: action === "ASSIGN" ? account.user_id : null, p_priority: priority
        });
      } catch (error) {
        if (error.status !== 409 && error.code !== "55000") {
          if (!resolving || supportAccessDenied(error)) throw error;
          queue.replaceChildren();
          return resolutionUnconfirmed;
        }
        retry = null;
        queue.replaceChildren();
        await loadQueue();
        return "टिकट बदल चुका है। नई स्थिति देखकर कार्रवाई चुनें।";
      }

      if (!host.isConnected) return "";
      if (resolving && (receipt?.event_id !== eventId || receipt.support_ticket_id !== ticket.ticket_id ||
          receipt.expected_revision !== ticket.revision || receipt.actor_user_id !== account.user_id ||
          receipt.action !== "RESOLVE" || receipt.previous_status !== ticket.ticket_status || receipt.next_status !== "RESOLVED")) {
        queue.replaceChildren();
        return resolutionUnconfirmed;
      }
      retry = null;
      try {
        const tickets = await loadQueue();
        if (resolving) {
          const updated = tickets?.find(row => row.ticket_id === ticket.ticket_id);
          if (updated?.ticket_status === "RESOLVED" && updated.revision === ticket.revision+1) {
            return "टिकट का समाधान दर्ज हुआ।";
          }
          queue.replaceChildren();
          return resolutionUnconfirmed;
        }
      } catch (error) {
        queue.replaceChildren();
        if (resolving) {
          if (supportAccessDenied(error)) throw error;
          return resolutionUnconfirmed;
        }
        return "कार्रवाई दर्ज हो गई। नई स्थिति के लिए कतार फिर लोड करें।";
      }
      return "टिकट की स्थिति सहेजी गई।";
    }, true);
  }

  refresh.addEventListener("click", () => run(async () => {
    await loadQueue();
    return "";
  }));

  rpc("session").then(session => {
    if (!host.isConnected) return;
    if (!session?.user_id || !["SUPPORT", "OPERATIONS_ADMIN", "SUPER_ADMIN"].includes(session.role)) {
      status.textContent = "यह कतार केवल अधिकृत सहायता खाते के लिए है।";
      return;
    }
    account = session;
    if (!hosted) mountNotificationReview(host);
    if (account.role === "OPERATIONS_ADMIN") mountRentalCustodyReview(host);
    controls.hidden = false;
    refresh.click();
  }).catch(() => {
    if (host.isConnected) status.textContent = "परीक्षण API उपलब्ध नहीं है।";
  });
}
