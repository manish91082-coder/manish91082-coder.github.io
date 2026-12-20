import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const flag = "gs_franchise_pickup";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const states = {
  ORDER_CREATED: "ऑर्डर दर्ज", PAYMENT_PENDING: "परीक्षण भुगतान लंबित",
  PACKED: "सामान तैयार", DELIVERED: "सामान सौंपा गया", RETURN_REQUESTED: "वापसी का अनुरोध दर्ज"
};
const money = new Intl.NumberFormat("hi-IN", { style: "currency", currency: "INR" });
const time = new Intl.DateTimeFormat("hi-IN", {
  timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short"
});

export function franchiseOrdersFixtureEnabled(role, tab) {
  return role === "customer" && tab === "orders" && fixtureEnabled(flag);
}

export function mountFranchiseOrdersFixture(panel) {
  if (!fixtureEnabled(flag)) return;
  const rpc = (name, args = {}) => callFixtureRpc(flag, "__franchise_pickup_fixture__", name, args);
  panel.innerHTML = `
    <h3>शहर से लेने वाले परीक्षण ऑर्डर</h3>
    <p role="status"></p>
    <div data-order-list></div>`;
  const status = panel.querySelector("[role=status]");
  const list = panel.querySelector("[data-order-list]");
  let pending = false;

  async function showOrders() {
    const rows = await rpc("list_my_franchise_sandbox_pickup_orders", {p_limit: 10});
    if (!panel.isConnected) return;
    if (!Array.isArray(rows) || rows.length > 10) throw new Error("Invalid order list");
    const entries = document.createDocumentFragment();
    for (const row of rows) {
      const opens = Date.parse(row.opens_at + "Z");
      const closes = Date.parse(row.closes_at + "Z");
      if (!uuid.test(row.order_id) || typeof row.status !== "string" || typeof row.can_start_payment !== "boolean" ||
          !Number.isFinite(row.grand_total) || row.grand_total < 0 || row.currency !== "INR" ||
          !Number.isFinite(row.quantity) || row.quantity <= 0 || !(opens < closes) ||
          ![row.product_name,row.pickup_site].every(value => typeof value === "string" && value.trim())) {
        throw new Error("Invalid order details");
      }
      const card = document.createElement("section");
      const title = document.createElement("h4");
      title.textContent = row.product_name;
      card.append(title);
      const details = document.createElement("dl");
      for (const [name,value] of [
        ["ऑर्डर कोड",row.order_id], ["स्थिति",Object.hasOwn(states, row.status) ? states[row.status] : "स्थिति बदली है"], ["मात्रा",row.quantity],
        ["सामान लेने का केंद्र",row.pickup_site], ["समय",time.formatRange(new Date(opens),new Date(closes))],
        ["कुल रकम",money.format(row.grand_total)]
      ]) {
        const label = document.createElement("dt");
        const item = document.createElement("dd");
        label.textContent = name;
        item.textContent = value;
        details.append(label,item);
      }
      card.append(details);
      if (["DELIVERED", "RETURN_REQUESTED"].includes(row.status)) addReturnReview(card, row);
      if (row.status === "ORDER_CREATED" && row.can_start_payment) {
        addPickupChange(card, row);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "gs-action";
        button.textContent = "परीक्षण भुगतान शुरू करें";
        button.addEventListener("click", () => run(async () => {
          const payment = await rpc("start_my_franchise_sandbox_payment", {p_order_id: row.order_id});
          if (!panel.isConnected) return "";
          if (!uuid.test(payment)) throw new Error("Invalid payment reference");
          await showOrders();
          return "परीक्षण भुगतान शुरू हुआ। कोई रकम नहीं कटी।";
        }));
        card.append(button);
      }
      entries.append(card);
    }
    list.replaceChildren(entries);
    if (!rows.length) status.textContent = "इस खाते में कोई परीक्षण ऑर्डर नहीं है।";
  }

  function addPickupChange(card, row) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "gs-action";
    button.textContent = "सामान लेने का समय बदलें";
    const review = document.createElement("div");
    const params = {p_order_id: row.order_id};
    const formatWindow = (opens, closes) => {
      const start = new Date(opens);
      const end = new Date(closes);
      if (!(start < end)) throw new Error("Invalid pickup window");
      return time.formatRange(start,end);
    };

    button.addEventListener("click", () => run(async () => {
      const options = await rpc("list_my_franchise_pickup_slot_changes", params);
      if (!panel.isConnected) return "";
      if (!Array.isArray(options) || options.length > 20) throw new Error("Invalid pickup options");
      review.replaceChildren();
      if (!options.length) return "अभी दूसरा समय उपलब्ध नहीं है। मौजूदा बुकिंग बनी हुई है।";

      const form = document.createElement("form");
      const label = document.createElement("label");
      label.textContent = "नया समय चुनें ";
      const select = document.createElement("select");
      select.required = true;
      select.add(new Option("समय चुनें",""));
      const previous = document.createElement("p");
      previous.textContent = "मौजूदा समय " + formatWindow(options[0].current_opens_at, options[0].current_closes_at);
      const terms = document.createElement("p");
      terms.setAttribute("aria-live", "polite");
      const requests = new Map();
      options.forEach((option,index) => {
        if (!uuid.test(option.slot_id) || !uuid.test(option.current_slot_id) ||
            option.currency !== "INR" || !Number.isFinite(option.pickup_fee) ||
            option.pickup_fee < 0 || option.total !== row.grand_total) {
          throw new Error("Invalid pickup terms");
        }
        select.add(new Option(formatWindow(option.opens_at,option.closes_at),String(index)));
      });
      select.addEventListener("change", () => {
        const option = options[select.value];
        terms.textContent = option ? `इसी केंद्र पर लेने का शुल्क ${money.format(option.pickup_fee)}। कुल रकम ${money.format(option.total)}।` : "";
      });
      const confirm = document.createElement("button");
      confirm.type = "submit";
      confirm.className = "gs-action primary";
      confirm.textContent = "नए समय की पुष्टि करें";
      label.append(select);
      form.append(previous,label,terms,confirm);
      form.addEventListener("submit", event => {
        event.preventDefault();
        const option = options[select.value];
        if (!option) return;
        if (!requests.has(option.slot_id)) requests.set(option.slot_id,crypto.randomUUID());
        run(async () => {
          const slot = await rpc("replace_my_franchise_pickup_slot", {
            ...params,p_request_id: requests.get(option.slot_id),p_reviewed_option: option
          });
          if (!panel.isConnected) return "";
          if (slot !== option.slot_id) throw new Error("Invalid pickup confirmation");
          await showOrders();
          status.tabIndex = -1;
          status.focus();
          return "सामान लेने का नया समय दर्ज है।";
        }, "बदलाव की पुष्टि नहीं मिली। मौजूदा समय देखने के लिए ऑर्डर फिर खोलें।");
      });
      review.append(form);
      select.focus();
      return "";
    }));
    card.append(button,review);
  }

  function addReturnReview(card, row) {
    const open = document.createElement("button");
    open.type = "button";
    open.className = "gs-action";
    open.textContent = "वापसी देखें";
    const section = document.createElement("div");
    let attempt = null;
    const params = { p_order_id: row.order_id };

    function showReturn(result) {
      section.replaceChildren();
      if (result) {
        const names = { REQUESTED: "अनुरोध दर्ज", APPROVED: "वापसी स्वीकृत", RECEIVED: "केंद्र पर वापसी दर्ज" };
        if (!uuid.test(result.return_id) || !Object.hasOwn(names, result.status) ||
            !Number.isFinite(result.requested_quantity) || result.requested_quantity <= 0) {
          throw new Error("Invalid return");
        }
        const heading = document.createElement("h5");
        heading.tabIndex = -1;
        heading.textContent = names[result.status];
        const details = document.createElement("p");
        details.textContent = `माँगी गई मात्रा ${result.requested_quantity}` +
          (Number.isFinite(result.received_quantity) ? ` · केंद्र पर मिली मात्रा ${result.received_quantity}` : "");
        section.append(heading, details);
        heading.focus();
        return;
      }
      if (row.status !== "DELIVERED") return;
      const form = document.createElement("form");
      form.innerHTML = `
        <label>वापसी की मात्रा <input name="quantity" type="number" min="1" step="1" value="1" required></label>
        <label>वापसी का कारण <textarea name="reason" maxlength="240" required></textarea></label>
        <button class="gs-action primary" type="submit">परीक्षण वापसी माँगें</button>`;
      form.elements.quantity.max = String(row.quantity);
      form.addEventListener("submit", event => {
        event.preventDefault();
        const quantity = form.elements.quantity.valueAsNumber;
        const reason = form.elements.reason.value.trim();
        if (!Number.isInteger(quantity) || quantity <= 0 || quantity > row.quantity || !reason || reason.length > 240) return;
        if (!attempt || attempt.quantity !== quantity || attempt.reason !== reason) {
          attempt = { id: crypto.randomUUID(), quantity, reason };
        }
        run(async () => {
          const returned = await rpc("request_my_franchise_sandbox_return", {
            ...params, p_return_id: attempt.id, p_quantity: quantity, p_reason: reason
          });
          if (!panel.isConnected) return "";
          if (returned !== attempt.id) throw new Error("Invalid return reference");
          const result = await rpc("read_my_franchise_sandbox_return", params);
          if (!panel.isConnected) return "";
          if (result?.return_id !== attempt.id) throw new Error("Invalid saved return");
          showReturn(result);
          attempt = null;
          return "वापसी का अनुरोध दर्ज हुआ।";
        });
      });
      section.append(form);
      form.elements.quantity.focus();
    }

    open.addEventListener("click", () => run(async () => {
      const result = await rpc("read_my_franchise_sandbox_return", params);
      if (!panel.isConnected) return "";
      showReturn(result);
      return "";
    }));
    card.append(open, section);
  }

  async function run(task, failureMessage = "परीक्षण ऑर्डर नहीं खुला। फिर कोशिश करें।") {
    if (pending || !panel.isConnected) return;
    pending = true;
    const controls = [...list.querySelectorAll("button,input,textarea,select")];
    controls.forEach(button => { button.disabled = true; });
    try {
      const message = await task();
      if (panel.isConnected && message) status.textContent = message;
    } catch {
      if (panel.isConnected) status.textContent = failureMessage;
    } finally {
      pending = false;
      controls.forEach(button => { button.disabled = false; });
    }
  }
  run(async () => {
    const session = await rpc("session");
    if (!panel.isConnected) return "";
    if (!uuid.test(session?.user_id)) return "परीक्षण ग्राहक खाते से साइन इन करें।";
    await showOrders();
    return "";
  });
}
