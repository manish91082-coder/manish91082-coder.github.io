import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";
import { formatPickupWindow } from "./pickup-window-review.js";

const flag = "gs_gaon_walkin";
const date = new Intl.DateTimeFormat("hi-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"});
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export const gaonWalkinEnabled = path => fixtureEnabled(flag) && ["/workspace/partner/tasks","/workspace/partner/coverage"].includes(path);

export function renderGaonWalkin(path) {
  if (path === "/workspace/partner/coverage") return `<section class="gs-card" data-gaon-walkin data-coverage-read aria-labelledby="gaon-coverage-heading">
    <h2 id="gaon-coverage-heading">मेरे पिकअप केंद्रों की परीक्षण क्षमता</h2>
    <p>यह जानकारी आपके खाते को सौंपे गए केंद्रों और समय के लिए है। इससे किसी पिन कोड पर डिलीवरी की पुष्टि नहीं होती।</p>
    <button type="button" class="gs-action" data-walkin-read>केंद्र और क्षमता देखें</button>
    <p role="status"></p><ul data-walkin-slots></ul></section>`;
  return `<section class="gs-card" data-gaon-walkin aria-labelledby="gaon-walkin-heading">
    <h2 id="gaon-walkin-heading">सीधे केंद्र आने वालों के परीक्षण स्लॉट</h2>
    <button type="button" class="gs-action" data-walkin-read>मेरे केंद्र के स्लॉट देखें</button>
    <p role="status"></p><ul data-walkin-slots></ul>
    <form hidden>
      <label>केंद्र और समय <select name="slot" required></select></label>
      <label><input type="checkbox" name="confirmed" required> ग्राहक ने केंद्र का यह समय मंज़ूर किया है।</label>
      <button type="submit" class="gs-action primary">परीक्षण केंद्र-भेंट दर्ज करें</button>
    </form>
  </section>`;
}

function validSlot(slot) {
  return uuid.test(slot?.slot_id) && typeof slot.site==="string" && slot.site.trim() &&
    [slot.opens_at,slot.closes_at,slot.release_at].every(value=>Number.isFinite(Date.parse(value))) &&
    Date.parse(slot.opens_at)<Date.parse(slot.closes_at) &&
    [slot.remaining,slot.walkin_remaining,slot.public_remaining].every(value=>Number.isSafeInteger(value) && value>=0) &&
    slot.remaining===slot.walkin_remaining+slot.public_remaining;
}

export function mountGaonWalkin(panel) {
  if (!panel) return;
  const rpc = (name,args) => callFixtureRpc(flag,"__franchise_pickup_fixture__",name,args);
  const readButton = panel.querySelector("[data-walkin-read]");
  const status = panel.querySelector("[role=status]");
  const list = panel.querySelector("[data-walkin-slots]");
  if (panel.hasAttribute("data-coverage-read")) {
    readButton.addEventListener("click", async () => {
      readButton.disabled = true;
      list.replaceChildren();
      status.textContent = "परीक्षण क्षमता देख रहे हैं…";
      try {
        const rows = await rpc("list_my_gaon_test_walkin_slots", {});
        if (!panel.isConnected) return;
        if (!Array.isArray(rows) || rows.length > 20 || !rows.every(validSlot) ||
            new Set(rows.map(row => row.slot_id.toLowerCase())).size !== rows.length) throw new Error("Invalid slot list");
        for (const row of rows) {
          const item = document.createElement("li");
          item.textContent = row.site + " · " + formatPickupWindow(row.opens_at,row.closes_at) +
            " · केंद्र पर आने के लिए खाली स्थान: " + row.walkin_remaining + " · सामान्य खाली स्थान: " + row.public_remaining;
          list.append(item);
        }
        status.textContent = rows.length ? "सौंपे गए केंद्रों की परीक्षण क्षमता दिखाई गई है।" : "इस खाते के लिए कोई परीक्षण स्लॉट नहीं मिला।";
      } catch {
        list.replaceChildren();
        status.textContent = "क्षमता उपलब्ध नहीं है। अपना परीक्षण खाता जाँचकर फिर देखें।";
      } finally { readButton.disabled = false; }
    });
    return;
  }
  const form = panel.querySelector("form");
  const select = form.elements.slot;
  let pending = false;
  let attempt;

  async function read() {
    list.replaceChildren();
    form.hidden = true;
    const rows = await rpc("list_my_gaon_test_walkin_slots",{});
    if (!panel.isConnected) return;
    if (!Array.isArray(rows) || rows.length>20 || !rows.every(validSlot)) throw new Error("Invalid centre slots");
    const available = rows.filter(row=>row.walkin_remaining>0);
    select.replaceChildren(new Option("समय चुनें",""),
      ...available.map(row=>new Option(`${row.site} · ${formatPickupWindow(row.opens_at,row.closes_at)}`,row.slot_id)));
    if (attempt && available.some(row=>row.slot_id===attempt.slot)) select.value = attempt.slot;
    list.replaceChildren(...rows.map(row=>{
      const item = document.createElement("li");
      item.textContent = `${row.site} · ${formatPickupWindow(row.opens_at,row.closes_at)} · कुल खाली ${row.remaining} · केंद्र आने वालों के लिए ${row.walkin_remaining} · सभी के लिए ${row.public_remaining} · खुलने का तय समय ${date.format(new Date(row.release_at))}`;
      return item;
    }));
    form.hidden = !available.length;
  }

  async function run(work) {
    if (pending) return;
    pending = true;
    const fields = [...panel.querySelectorAll("button,input,select")];
    fields.forEach(field=>{ field.disabled = true; });
    try {
      const message = await work();
      if (panel.isConnected) status.textContent = message;
    } catch {
      if (panel.isConnected) status.textContent = "कार्रवाई पूरी नहीं हुई। समय या खाते की अनुमति फिर जाँचें।";
    } finally {
      pending = false;
      if (panel.isConnected) fields.forEach(field=>{ field.disabled = false; });
    }
  }

  readButton.addEventListener("click",()=>run(async()=>{
    await read();
    return "केंद्र की दर्ज क्षमता की जाँच हुई।";
  }));
  form.addEventListener("submit",event=>{
    event.preventDefault();
    const slot = select.value;
    if (!uuid.test(slot) || !form.elements.confirmed.checked) return;
    run(async()=>{
      if (attempt?.slot!==slot) attempt={slot,id:crypto.randomUUID()};
      const id = await rpc("confirm_my_gaon_test_walkin_visit",{
        p_slot_id:slot,p_request_id:attempt.id,p_customer_confirmed:true
      });
      if (id!==attempt.id) throw new Error("Invalid centre visit reference");
      attempt = null;
      form.reset();
      try {
        await read();
      } catch {
        return "परीक्षण केंद्र-भेंट दर्ज हुई। बचे स्लॉट फिर जाँचें।";
      }
      return "परीक्षण केंद्र-भेंट दर्ज हुई।";
    });
  });
}
