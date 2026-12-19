import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const flag = "gs_return_custody";
const pageSize = 20;
const rosterPageSize = 50;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const closureTime = new Intl.DateTimeFormat("hi-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata"
});
const quantities = [
  ["expected_quantity", "अपेक्षित"], ["received_quantity", "मिली"],
  ["missing_quantity", "कम"], ["damaged_quantity", "क्षतिग्रस्त"]
];

export function returnCustodyFixtureEnabled() {
  return fixtureEnabled(flag);
}

function rpc(name, args) {
  return callFixtureRpc(flag, "__return_custody_fixture__", name, args);
}

async function loadAssignees(host) {
  const assignees = [];
  while (host.isConnected) {
    const page = await rpc("list_return_custody_support_assignees", {
      p_limit: rosterPageSize, p_after_user_id: assignees.at(-1) ?? null
    });
    if (!Array.isArray(page) || page.length > rosterPageSize ||
        page.some((row, index) => !uuid.test(row?.user_id) ||
          row.user_id <= (index ? page[index - 1].user_id : assignees.at(-1) ?? ""))) {
      throw new Error("Invalid Support roster");
    }
    assignees.push(...page.map(row => row.user_id));
    if (page.length < rosterPageSize) break;
  }
  return assignees;
}

function mountClosedCaseLookup(host) {
  const form = host.querySelector("[data-gs-custody-closed-search]");
  const field = form.querySelector("input");
  const submit = form.querySelector("button");
  const message = form.querySelector("[aria-live]");
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const ticketId = field.value.trim().toLowerCase();
    if (!uuid.test(ticketId)) {
      message.textContent = "सहायता टिकट का पूरा आईडी दर्ज करें।";
      field.focus();
      return;
    }
    submit.disabled = true;
    field.readOnly = true;
    message.textContent = "बंद मामले की जाँच हो रही है…";
    try {
      const rows = await rpc("read_closed_return_custody_reconciliation", { p_ticket_id: ticketId });
      if (!host.isConnected) return;
      if (Array.isArray(rows) && rows.length === 0) {
        message.textContent = "इस आईडी से बंद वापसी का मामला नहीं मिला।";
        return;
      }
      const row = rows?.[0];
      if (!Array.isArray(rows) || rows.length !== 1 || row?.ticket_id !== ticketId ||
          !uuid.test(row.return_id) || typeof row.reconciled !== "boolean" ||
          typeof row.closed_at !== "string" || !Number.isFinite(Date.parse(row.closed_at)) ||
          [...quantities.map(([key]) => key), "receipt_quantity", "quantity_adjustment"].some(key => !Number.isFinite(row[key]))) {
        throw new Error("Invalid return custody reconciliation");
      }
      const amounts = quantities.map(([key, label]) => `${label} ${row[key]}`).join(" · ");
      const result = row.reconciled ? "हिसाब मिला।" : "हिसाब में अंतर है।";
      message.textContent = `वापसी ${row.return_id} · टिकट बंद हुआ ${closureTime.format(new Date(row.closed_at))}। मूल रसीद ${row.receipt_quantity} · ${amounts} · स्टॉक समायोजन ${row.quantity_adjustment}। ${result}`;
    } catch (error) {
      if (host.isConnected) message.textContent = error.status === 401 || error.status === 403
        ? "इस खाते को बंद मामलों का हिसाब देखने की अनुमति नहीं है।"
        : "हिसाब नहीं खुला। फिर से प्रयास करें।";
    } finally {
      field.readOnly = false;
      submit.disabled = false;
    }
  });
  field.addEventListener("input", () => { message.textContent = ""; });
}

export function mountReturnCustodyFixture(host) {
  host.classList.add("gs-card", "gs-assisted-request");
  host.innerHTML = `
    <h3>वापसी की मात्रा में अंतर</h3>
    <p class="gs-form-note">स्थानीय परीक्षण। मामला सहायता टीम को सौंपें।</p>
    <button class="gs-action" type="button" data-gs-custody-refresh>कतार फिर लोड करें</button>
    <p role="status" tabindex="-1"></p>
    <div class="gs-grid two" data-gs-custody-queue></div>
    <button class="gs-action" type="button" data-gs-custody-next hidden>और मामले दिखाएँ</button>
    <details class="gs-card">
      <summary>बंद मामलों का हिसाब देखें</summary>
      <form data-gs-custody-closed-search>
        <div class="gs-form-field">
          <label for="gs-custody-ticket-id">सहायता टिकट आईडी</label>
          <input class="gs-field" id="gs-custody-ticket-id" type="text" required autocomplete="off">
        </div>
        <button class="gs-action" type="submit">हिसाब देखें</button>
        <p aria-live="polite"></p>
      </form>
    </details>
  `;
  mountClosedCaseLookup(host);
  const queue = host.querySelector("[data-gs-custody-queue]");
  const status = host.querySelector('[role="status"]');
  const refresh = host.querySelector("[data-gs-custody-refresh]");
  const next = host.querySelector("[data-gs-custody-next]");
  const attempts = new Map();
  let assignees = [];
  let cursor = null;

  function showError(error, retryMessage) {
    if (error.status === 401 || error.status === 403) {
      queue.replaceChildren();
      assignees = [];
      cursor = null;
      next.hidden = true;
      status.textContent = "इस खाते को वापसी के मामले सौंपने की अनुमति नहीं है।";
    } else {
      status.textContent = retryMessage;
    }
  }

  function setBusy(busy) {
    refresh.disabled = busy;
    next.disabled = busy;
    for (const field of queue.querySelectorAll("fieldset")) field.disabled = busy;
  }

  function render(row) {
    const item = document.createElement("article");
    item.className = "gs-card";
    item.dataset.returnId = row.return_id;
    item.innerHTML = `
      <h4></h4>
      <p></p>
      <form>
        <fieldset>
          <label>सहायता कर्मी चुनें
            <select class="gs-field" required><option value="">कर्मी चुनें</option></select>
          </label>
          <button class="gs-action" type="submit">मामला सौंपें</button>
        </fieldset>
      </form>
    `;
    item.querySelector("h4").textContent = `वापसी ${row.return_id}`;
    item.querySelector("p").textContent = quantities.map(([key, label]) => `${label} ${row[key]}`).join(" · ");
    const form = item.querySelector("form");
    const select = item.querySelector("select");
    for (const id of assignees) select.add(new Option(id, id));
    form.hidden = !assignees.length;
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (refresh.disabled || !assignees.includes(select.value)) return;
      const key = `${row.return_id}:${select.value}`;
      if (!attempts.has(key)) attempts.set(key, crypto.randomUUID());
      setBusy(true);
      status.textContent = "मामला सौंपा जा रहा है…";
      try {
        const ticket = await rpc("handoff_return_custody_exception", {
          p_return_id: row.return_id, p_assignee_id: select.value, p_event_id: attempts.get(key)
        });
        if (typeof ticket !== "string" || !uuid.test(ticket)) throw new Error("Invalid Support ticket");
        if (!host.isConnected) return;
        item.remove();
        attempts.delete(key);
        status.textContent = `सहायता टिकट ${ticket} सौंप दिया गया।`;
        status.focus();
      } catch (error) {
        if (host.isConnected) showError(error, "मामला सौंपने की पुष्टि नहीं मिली। फिर से प्रयास करें।");
      } finally {
        setBusy(false);
      }
    });
    queue.append(item);
  }

  async function load(append = false) {
    if (refresh.disabled) return;
    setBusy(true);
    status.textContent = "वापसी के मामले लोड हो रहे हैं…";
    if (!append) {
      queue.replaceChildren();
      cursor = null;
      next.hidden = true;
    }
    try {
      const [rows, roster] = await Promise.all([
        rpc("list_return_custody_exceptions", {
          p_limit: pageSize, p_after_recorded_at: cursor?.recorded_at ?? null,
          p_after_return_id: cursor?.return_id ?? null
        }),
        append ? assignees : loadAssignees(host)
      ]);
      if (!Array.isArray(rows) || rows.length > pageSize || rows.some(row =>
        !uuid.test(row?.return_id) || typeof row.recorded_at !== "string" ||
        !Number.isFinite(Date.parse(row.recorded_at)) ||
        quantities.some(([key]) => !Number.isFinite(row[key]) || row[key] < 0))) {
        throw new Error("Invalid return custody queue");
      }
      if (!host.isConnected) return;
      assignees = roster;
      for (const row of rows) render(row);
      cursor = rows.at(-1);
      next.hidden = rows.length < pageSize;
      status.textContent = !queue.children.length ? "सौंपने के लिए कोई मामला नहीं है।" :
        assignees.length ? "" : "सौंपने के लिए कोई सक्रिय सहायता कर्मी नहीं है।";
    } catch (error) {
      if (host.isConnected) showError(error, "कतार उपलब्ध नहीं है। फिर से लोड करें।");
    } finally {
      setBusy(false);
    }
  }

  refresh.addEventListener("click", () => load());
  next.addEventListener("click", () => load(true));
  load();
}
