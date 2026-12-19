import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const flag = "gs_franchise_pickup";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const states = {
  ORDER_CREATED: "ऑर्डर दर्ज", PAYMENT_PENDING: "परीक्षण भुगतान लंबित",
  PACKED: "सामान तैयार", DELIVERED: "सामान सौंपा गया"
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
      if (row.status === "ORDER_CREATED" && row.can_start_payment) {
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

  async function run(task) {
    if (pending || !panel.isConnected) return;
    pending = true;
    const controls = [...list.querySelectorAll("button")];
    controls.forEach(button => { button.disabled = true; });
    try {
      const message = await task();
      if (panel.isConnected && message) status.textContent = message;
    } catch {
      if (panel.isConnected) status.textContent = "परीक्षण ऑर्डर नहीं खुला। फिर कोशिश करें।";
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
