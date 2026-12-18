import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const fixtureFlag = "gs_support_triage";
const priorities = { NORMAL: "सामान्य", HIGH: "उच्च", URGENT: "तत्काल" };
const statuses = {
  OPEN: "खुला", ASSIGNED: "सौंपा गया", IN_PROGRESS: "काम जारी",
  WAITING_CUSTOMER: "ग्राहक के उत्तर की प्रतीक्षा", RESOLVED: "समाधान दर्ज"
};
const transitions = {
  ASSIGNED: [["START", "काम शुरू करें"]],
  IN_PROGRESS: [["WAIT_CUSTOMER", "ग्राहक के उत्तर की प्रतीक्षा दर्ज करें"], ["RESOLVE", "समाधान दर्ज करें"]],
  WAITING_CUSTOMER: [["RESUME", "काम फिर शुरू करें"]],
  RESOLVED: [["CLOSE", "टिकट बंद करें"]]
};

export function supportTriageFixtureEnabled() {
  return fixtureEnabled(fixtureFlag);
}

function rpc(name, args = {}) {
  return callFixtureRpc(fixtureFlag, "__support_triage_fixture__", name, args);
}

export function mountSupportTriageFixture(host) {
  host.classList.add("gs-card", "gs-assisted-request");
  host.innerHTML = `
    <h3>सहायता टिकटों की कतार</h3>
    <p class="gs-form-note">स्थानीय परीक्षण के टिकट। ग्राहक को कोई संदेश नहीं भेजा जाएगा।</p>
    <p role="status" tabindex="-1" data-gs-support-status>परीक्षण खाता जाँचा जा रहा है…</p>
    <div data-gs-support-controls hidden>
      <button class="gs-action" type="button" data-action="support-triage-refresh">कतार फिर लोड करें</button>
      <div class="gs-grid" data-gs-support-queue></div>
    </div>`;

  const status = host.querySelector("[data-gs-support-status]");
  const controls = host.querySelector("[data-gs-support-controls]");
  const refresh = controls.querySelector("button");
  const queue = controls.querySelector("[data-gs-support-queue]");
  let account;
  let pending = false;
  let retry = null;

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
    if (canManage) {
      for (const [action, label] of transitions[ticket.ticket_status] || []) actionButton(action, label);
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
  }

  async function run(task, focusResult = false) {
    if (pending) return;
    pending = true;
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
      try {
        await rpc("record_support_triage_action", {
          p_event_id: retry.id, p_ticket_id: ticket.ticket_id, p_expected_revision: ticket.revision,
          p_action: action, p_assignee_id: action === "ASSIGN" ? account.user_id : null, p_priority: priority
        });
      } catch (error) {
        if (error.status !== 409) throw error;
        retry = null;
        await loadQueue();
        return "टिकट बदल चुका है। नई स्थिति देखकर कार्रवाई चुनें।";
      }

      retry = null;
      try {
        await loadQueue();
      } catch {
        queue.replaceChildren();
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
    controls.hidden = false;
    refresh.click();
  }).catch(() => {
    if (host.isConnected) status.textContent = "स्थानीय परीक्षण API उपलब्ध नहीं है।";
  });
}
