import { fixtureEnabled } from "./fixture-api.js";
import { formatPickupWindow } from "./pickup-window-review.js";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const states = new Map([["NONE","अभी कोई समय प्रतीक्षा सूची में नहीं है।"],
  ["WAITING","पसंदीदा समय अभी नहीं खुला है।"],
  ["AVAILABLE","पसंदीदा समय अब उपलब्ध है। समय बदलने के विकल्प में जाकर पुष्टि करें।"],
  ["UNAVAILABLE","यह समय अब इस बुकिंग के लिए पात्र नहीं है।"]]);
const unconfirmed = "बदलाव की पुष्टि बाकी है। ‘प्रतीक्षा सूची की स्थिति देखें’ से फिर जाँचें।";

export function mountGaonPickupWaitlist(target,{orderId,rpc,run}) {
  if (!fixtureEnabled("gs_gaon_waitlist")) return;
  const section = document.createElement("section");
  section.className = "gs-card";
  section.setAttribute("aria-labelledby","gaon-waitlist-heading");
  section.innerHTML = `<h4 id="gaon-waitlist-heading">पसंदीदा समय की परीक्षण प्रतीक्षा सूची</h4>
    <button type="button" class="gs-action" data-read-waitlist>प्रतीक्षा सूची की स्थिति देखें</button>
    <p role="status"></p>
    <form hidden><label>किस समय का इंतज़ार करें <select name="slot" required></select></label>
      <button class="gs-action" type="submit">प्रतीक्षा सूची में रखें</button></form>
    <button type="button" class="gs-action" data-leave-waitlist hidden>प्रतीक्षा सूची से हटाएँ</button>`;
  const form = section.querySelector("form");
  const select = form.elements.slot;
  const status = section.querySelector("[role=status]");
  const leave = section.querySelector("[data-leave-waitlist]");
  let state;
  let recheck;
  let waiting = false;

  function time(slot) {
    if (!uuid.test(slot?.slot_id) || !Number.isFinite(Date.parse(slot.opens_at)) ||
        Date.parse(slot.opens_at)>=Date.parse(slot.closes_at) || !Number.isFinite(Date.parse(slot.closes_at))) {
      throw new Error("Invalid waitlist pickup time");
    }
    return formatPickupWindow(slot.opens_at,slot.closes_at);
  }

  function scheduleRecheck() {
    recheck = setTimeout(()=>{
      if (!section.isConnected) return;
      // The order panel can be busy. If it accepts read(), that read owns the next timer.
      scheduleRecheck();
      run(read);
    },30000);
  }

  async function read(expected) {
    clearTimeout(recheck);
    const selected = select.value;
    state = null;
    form.hidden = leave.hidden = true;
    status.textContent = "प्रतीक्षा सूची जाँच रहे हैं।";
    try {
      const data = await rpc("read_my_gaon_test_pickup_waitlist",{p_order_id:orderId});
      if (!section.isConnected) return "";
      if (!states.has(data?.status) || !Number.isInteger(data.revision) || data.revision<0 ||
          (data.slot_id!==null && !uuid.test(data.slot_id)) || !Array.isArray(data.options) || data.options.length>20) {
        throw new Error("Invalid waitlist state");
      }
      if (expected && (!Number.isInteger(expected.revision) || data.revision<expected.revision ||
          data.slot_id!==expected.slot)) {
        waiting = false;
        status.textContent = unconfirmed;
        return "";
      }
      select.replaceChildren(new Option("पसंदीदा समय चुनें",""),
        ...data.options.map(slot=>new Option(time(slot),slot.slot_id)));
      const confirmation = expected ? (expected.slot===null
        ? "पसंदीदा समय प्रतीक्षा सूची से हट गया। " : "पसंदीदा समय प्रतीक्षा सूची में दर्ज है। ") : "";
      status.textContent = `${confirmation}${states.get(data.status)}${data.preferred ? ` ${time(data.preferred)}।` : ""} `+
        "इससे मौजूदा बुकिंग या भुगतान नहीं बदलता।";
      leave.hidden = data.slot_id===null;
      form.hidden = !data.options.length;
      if (data.options.some(slot=>slot.slot_id===selected)) select.value = selected;
      else if (data.options.some(slot=>slot.slot_id===data.slot_id)) select.value = data.slot_id;
      state = data;
      waiting = data.status==="WAITING";
      if (waiting) scheduleRecheck();
    } catch (error) {
      if (!section.isConnected) return "";
      const temporary = error instanceof TypeError || [0,429].includes(error.status) || error.status>=500;
      if (expected && temporary) {
        waiting = false;
        status.textContent = unconfirmed;
      } else if (waiting && temporary) {
        status.textContent = "अभी प्रतीक्षा सूची की जाँच नहीं हो सकी। थोड़ी देर में फिर जाँचेंगे।";
        scheduleRecheck();
      } else {
        waiting = false;
        select.replaceChildren();
        status.textContent = "प्रतीक्षा सूची की जानकारी नहीं मिली।";
      }
    }
    return "";
  }

  async function update(slot) {
    if (!state) return "";
    let result;
    try {
      result = await rpc("set_my_gaon_test_pickup_waitlist",{p_order_id:orderId,p_slot_id:slot,p_expected_revision:state.revision});
    } catch {
      await read();
      return "समय या प्रतीक्षा सूची बदल गई। नई स्थिति देखकर फिर कोशिश करें।";
    }
    await read({slot, revision:result?.revision});
    return "";
  }

  section.querySelector("[data-read-waitlist]").addEventListener("click",()=>run(read));
  form.addEventListener("submit",event=>{
    event.preventDefault();
    const slot = select.value;
    if (uuid.test(slot)) run(()=>update(slot));
  });
  leave.addEventListener("click",()=>run(()=>update(null)));
  target.append(section);
}
