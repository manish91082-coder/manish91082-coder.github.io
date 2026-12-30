import { areHostedP0ReturnsEnabled, isHostedP0Enabled } from "./backend.js";
import { callP0PickupRpc, p0PickupEnabled } from "./p0-pickup-transport.js";

const flag = "gs_franchise_pickup";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const digest = /^[0-9a-f]{64}$/i;
const returnStates = { REQUESTED:"अनुरोध दर्ज", APPROVED:"वापसी स्वीकृत", RECEIVED:"केंद्र पर वापसी दर्ज" };
const pickupAccessDenied = error => [401,403].includes(error.status) || ["28000","42501"].includes(error.code);

export function franchiseReturnWorkFixtureEnabled(role, tab) {
  return p0PickupEnabled(flag) &&
    ((role === "seller" && tab === "orders") || (role === "franchise" && tab === "operations"));
}

export function mountFranchiseReturnWorkFixture(panel, role) {
  const workspace = role === "seller" ? "SELLER" : "COUNTER";
  const seller = workspace === "SELLER";
  const p0Seller = seller && p0PickupEnabled("gs_p0_city");
  const hosted = isHostedP0Enabled();
  const returnsEnabled = !hosted || areHostedP0ReturnsEnabled();
  const rpc = (name, args = {}) => callP0PickupRpc(flag, name, args);
  panel.innerHTML = `
    <h3>${hosted ? "शहर के पिकअप ऑर्डर" : seller ? "शहर के केंद्र से वापसी की समीक्षा" : "शहर के केंद्र पर वापसी दर्ज करें"}</h3>
    ${hosted ? '<a class="gs-action" href="#/apply/producer">परीक्षण खाते में साइन इन करें</a>' : ""}
    <p role="status"></p>
    ${returnsEnabled ? '<button class="gs-action" type="button" data-refresh>वापसी सूची फिर देखें</button>' : ""}
    <div data-return-list></div>
    <section data-franchise-pickup-work>
      <h4>${seller ? "शहर पिकअप का काम" : "शहर पिकअप पर सामान सौंपें"}</h4>
      ${p0Seller ? '<div data-p0-seller-queue aria-live="polite"></div>' : ''}
      <form data-work-lookup>
        <label>पिकअप ऑर्डर कोड <input name="order" maxlength="36" required></label>
        <button type="submit" class="gs-action">पिकअप ऑर्डर देखें</button>
      </form>
      <p aria-live="polite" data-work-notice></p>
      <div data-work-summary></div>
    </section>`;
  const status = panel.querySelector("[role=status]");
  const list = panel.querySelector("[data-return-list]");
  let pending = false;
  // Keep confirmed receipt IDs only for this mounted counter workspace.
  const acknowledgedReceipts = new Set();

  function validRow(row) {
    return uuid.test(row?.return_id) && uuid.test(row.order_id) && Object.hasOwn(returnStates,row.status) &&
      [row.product_name,row.pickup_site].every(value => typeof value === "string" && value.trim()) &&
      Number.isFinite(row.requested_quantity) && row.requested_quantity > 0 &&
      [row.approved_quantity,row.received_quantity].every(value => value === null ||
        (Number.isFinite(value) && value > 0 && value <= row.requested_quantity)) &&
      (seller ? typeof row.reason === "string" : !Object.hasOwn(row,"reason")) &&
      (row.status !== "APPROVED" || row.approved_quantity !== null);
  }

  const returnListUnavailable = "वापसी सूची नहीं खुली। सूची फिर देखें।";
  async function refresh() {
    try {
      const rows = await rpc("list_franchise_sandbox_return_work", {p_workspace: workspace,p_limit: 10});
      if (!panel.isConnected) return null;
      if (!Array.isArray(rows) || rows.length > 10 || rows.some(row => !validRow(row))) {
        throw new Error("Invalid return work");
      }
      list.replaceChildren(...rows.map(makeCard));
      return rows.length ? "वापसी सूची खुली।" : "इस खाते में कोई वापसी नहीं है।";
    } catch {
      if (panel.isConnected) list.replaceChildren();
      return null;
    }
  }

  async function run(task) {
    if (pending || !panel.isConnected) return;
    pending = true;
    const controls = [...panel.querySelectorAll("button,input")];
    controls.forEach(control => { control.disabled = true; });
    try {
      const message = await task();
      if (panel.isConnected && message) status.textContent = message;
    } catch {
      if (panel.isConnected) status.textContent = "कार्रवाई पूरी नहीं हुई। सूची देखें या फिर कोशिश करें।";
    } finally {
      pending = false;
      controls.forEach(control => { control.disabled = false; });
    }
  }

  function makeCard(row) {
    const card = document.createElement("section");
    const title = document.createElement("h4");
    title.textContent = row.product_name;
    card.append(title);
    const receiptKey = !seller && row.status === "APPROVED"
      ? JSON.stringify([String(row.order_id).toLowerCase(),String(row.return_id).toLowerCase()]) : null;
    const receiptAcknowledged = receiptKey !== null && acknowledgedReceipts.has(receiptKey);
    const details = document.createElement("dl");
    const pairs = [["वापसी कोड",row.return_id],["केंद्र",row.pickup_site],["स्थिति",
      receiptAcknowledged ? "प्राप्ति दर्ज है। सूची में ताज़ा स्थिति बाकी है; फिर से न भेजें।" : returnStates[row.status]],
      ["माँगी गई मात्रा",row.requested_quantity],["स्वीकृत मात्रा",row.approved_quantity],
      ["मिली मात्रा",row.received_quantity]];
    if (seller) pairs.push(["कारण",row.reason]);
    for (const [name,value] of pairs) {
      if (value === null) continue;
      const label = document.createElement("dt");
      const item = document.createElement("dd");
      label.textContent = name;
      item.textContent = value;
      details.append(label,item);
    }
    card.append(details);
    const args = { p_order_id: row.order_id,p_return_id: row.return_id };

    if (seller && row.status === "REQUESTED") {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gs-action primary";
      button.textContent = "परीक्षण वापसी स्वीकार करें";
      button.addEventListener("click", () => run(async () => {
        const result = await rpc("approve_franchise_sandbox_return", args);
        if (!panel.isConnected) return "";
        if (result !== row.return_id) throw new Error("Invalid return approval");
        const refreshed = await refresh();
        return refreshed === null ? "वापसी स्वीकृत हुई। " + returnListUnavailable : "वापसी स्वीकृत हुई।";
      }));
      card.append(button);
    }

    if (receiptKey !== null && !receiptAcknowledged) {
      const form = document.createElement("form");
      form.noValidate = true;
      form.innerHTML = `
        <label>मिली मात्रा <input name="quantity" type="number" inputmode="decimal" min="0.001" step="0.001" required></label>
        <label>परीक्षण प्रमाण का हैश <input name="evidence" type="text" required maxlength="64" autocomplete="off"></label>
        <p id="gs-return-receipt-error-${row.return_id}" role="alert" hidden></p>
        <button class="gs-action primary" type="submit">परीक्षण वापसी दर्ज करें</button>`;
      const quantityField = form.elements.quantity;
      const evidenceField = form.elements.evidence;
      const receiptError = form.querySelector("[role=alert]");
      quantityField.max = String(row.approved_quantity);

      function clearReceiptError() {
        const field = form.querySelector('[aria-invalid="true"]');
        field?.removeAttribute("aria-invalid");
        field?.removeAttribute("aria-describedby");
        receiptError.hidden = true;
        receiptError.textContent = "";
      }

      function showReceiptError(field, message) {
        field.setAttribute("aria-invalid","true");
        field.setAttribute("aria-describedby",receiptError.id);
        receiptError.textContent = message;
        receiptError.hidden = false;
        field.focus({preventScroll:true});
        field.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"});
      }

      form.addEventListener("input", event => {
        if (event.target.getAttribute("aria-invalid")==="true") clearReceiptError();
      });
      form.addEventListener("submit", event => {
        event.preventDefault();
        if (acknowledgedReceipts.has(receiptKey)) return;
        clearReceiptError();
        const quantity = quantityField.valueAsNumber;
        const evidence = evidenceField.value.trim().toLowerCase();
        if (!Number.isFinite(quantity) || quantity<=0) return showReceiptError(quantityField,"वास्तव में मिली मात्रा लिखें।");
        if (quantityField.validity.rangeOverflow) return showReceiptError(quantityField,"मिली मात्रा स्वीकृत मात्रा से अधिक नहीं हो सकती।");
        if (quantityField.validity.stepMismatch || quantityField.validity.rangeUnderflow) {
          return showReceiptError(quantityField,"दशमलव के बाद अधिकतम 3 अंक लिखें।");
        }
        if (!digest.test(evidence)) return showReceiptError(evidenceField,"64 अक्षरों का परीक्षण प्रमाण लिखें। केवल 0–9 और a–f इस्तेमाल करें।");
        run(async () => {
          const result = await rpc("receive_franchise_sandbox_return", {
            ...args,p_quantity: quantity,p_evidence_sha256: evidence
          });
          if (!panel.isConnected) return "";
          if (result !== row.return_id) throw new Error("Invalid return receipt");
          acknowledgedReceipts.add(receiptKey);
          const refreshed = await refresh();
          return refreshed === null ? "मिली मात्रा अलग रखी गई। " + returnListUnavailable : "मिली मात्रा अलग रखी गई।";
        });
      });
      card.append(form);
    }
    return card;
  }
  const lookup = panel.querySelector("[data-work-lookup]");
  const notice = panel.querySelector("[data-work-notice]");
  const summary = panel.querySelector("[data-work-summary]");
  const pickupStatus = {ORDER_CREATED:"ऑर्डर दर्ज",PAYMENT_PENDING:"परीक्षण भुगतान या पिकअप की जाँच बाकी",
    PACKED:"सामान तैयार",DELIVERED:"सामान सौंपा गया",RETURN_REQUESTED:"वापसी का अनुरोध दर्ज",
    CANCELLED:"ऑर्डर रद्द",SELLER_REJECTED:"विक्रेता ने अस्वीकार किया"};
  let lookupVersion = 0;

  async function refreshSellerQueue() {
    const queue = panel.querySelector("[data-p0-seller-queue]");
    if (!queue) return;
    try {
      const rows = await rpc("list_franchise_p0_seller_queue");
      if (!panel.isConnected) return;
      if (!Array.isArray(rows) || rows.length > 10 || rows.some(row =>
        !uuid.test(row.order_id) || !Object.hasOwn(pickupStatus,row.status) ||
        typeof row.product_name !== "string" || typeof row.accepted !== "boolean" ||
        ![row.quantity,row.held_quantity,row.available_quantity].every(Number.isFinite))) {
        throw new Error("Invalid seller queue");
      }
      const groups = new Map([
        ["NEEDS_DECISION","मंज़ूरी के लिए"],
        ["PAYMENT_PENDING","भुगतान और पैकिंग की जाँच"],
        ["ORDER_CREATED","खरीदार के भुगतान का इंतज़ार"],
        ["PACKED","पिकअप के लिए तैयार"],
        ["OTHER","बाकी परीक्षण ऑर्डर"]
      ].map(([key,title]) => [key,{title,list:document.createElement("ul")}]));
      for (const row of rows) {
        const group = row.status === "ORDER_CREATED" && !row.accepted ? "NEEDS_DECISION" : row.status;
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "gs-action";
        button.textContent = `${row.product_name} · ${row.accepted && row.status === "ORDER_CREATED" ? "विक्रेता ने स्वीकार किया" : pickupStatus[row.status]} · आरक्षित ${row.held_quantity} · उपलब्ध ${row.available_quantity}`;
        button.addEventListener("click", () => {
          lookup.elements.order.value = row.order_id;
          lookup.requestSubmit();
        });
        item.append(button);
        (groups.get(group) ?? groups.get("OTHER")).list.append(item);
      }
      const sections = [];
      for (const {title,list} of groups.values()) {
        if (!list.childElementCount) continue;
        const section = document.createElement("section");
        const heading = document.createElement("h5");
        heading.textContent = title;
        section.append(heading,list);
        sections.push(section);
      }
      queue.replaceChildren(...(sections.length ? sections : ["इस विक्रेता के लिए कोई सक्रिय परीक्षण ऑर्डर नहीं है।"]));
    } catch {
      if (panel.isConnected) queue.replaceChildren("विक्रेता की परीक्षण सूची नहीं खुली।");
    }
  }


  async function readPickup(code,version,{preserveHandover=false}={}) {
    const row = p0Seller ? await rpc("read_franchise_p0_seller_work",{p_order_id:code}) :
      await rpc("read_franchise_sandbox_pickup_work",{p_order_id:code,p_workspace:workspace});
    if (!panel.isConnected || version !== lookupVersion) return;
    if (row?.order_id !== code || !Object.hasOwn(pickupStatus,row.status) || !Number.isFinite(row.quantity) ||
        row.quantity <= 0 || ![row.product_name,row.pickup_site].every(value => typeof value === "string" && value.trim()) ||
        typeof row.can_pack !== "boolean" || typeof row.can_handover !== "boolean") throw new Error("Invalid pickup work");
    if (preserveHandover && row.status === "PACKED" && row.can_handover) return row;
    notice.textContent = "";
    const text = document.createElement("p");
    const stage = row.can_pack ? "परीक्षण भुगतान दर्ज है। पैकिंग बाकी है।" :
      p0Seller && row.status === "ORDER_CREATED" && row.accepted ? "विक्रेता ने स्वीकार किया। परीक्षण भुगतान बाकी है।" :
      pickupStatus[row.status];
    text.textContent = `${row.product_name} · मात्रा ${row.quantity} · ${row.pickup_site} · ${stage}`;
    summary.replaceChildren(text);
    if (p0Seller && row.can_decide === true) {
      for (const [decision,label] of [["ACCEPT","परीक्षण ऑर्डर स्वीकार करें"],["DECLINE","परीक्षण ऑर्डर अस्वीकार करें"]]) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "gs-action";
        button.textContent = label;
        button.addEventListener("click", () => actPickup(code,version,"decide_franchise_p0_order",
          {p_order_id:code,p_decision:decision},code));
        summary.append(button);
      }
    }
    if (seller && row.can_pack) {
      const pack = document.createElement("button");
      pack.type = "button";
      pack.className = "gs-action primary";
      pack.textContent = "पैकिंग दर्ज करें";
      pack.addEventListener("click", () => actPickup(code,version,"pack_franchise_sandbox_pickup",{p_order_id:code},code));
      summary.append(pack);
    }
    if (!seller && row.can_handover) {
      const handover = document.createElement("form");
      handover.innerHTML = `
        <label>सामान सौंपने का परीक्षण प्रमाण <input name="proof" type="password" maxlength="64" required autocomplete="off"></label>
        <button type="submit" class="gs-action primary">सामान सौंपना दर्ज करें</button>`;
      const attempt = crypto.randomUUID();
      handover.addEventListener("submit",event => {
        event.preventDefault();
        const proof = handover.elements.proof.value.trim().toLowerCase();
        if (!digest.test(proof)) {
          notice.textContent = "64 अक्षरों वाला परीक्षण प्रमाण जाँचें।";
          return;
        }
        handover.elements.proof.value = "";
        actPickup(code,version,"handover_franchise_sandbox_pickup",{
          p_order_id:code,p_handover_id:attempt,p_proof_sha256:proof
        },attempt);
      });
      summary.append(handover);
    }
    if (p0Seller) {
      text.tabIndex = -1;
      text.focus();
    }
    return row;
  }

  async function recheckHandover(code,version) {
    notice.textContent = "सामान सौंपने की स्थिति जाँच रहे हैं…";
    try {
      const row = await readPickup(code,version,{preserveHandover:true});
      if (!row || !panel.isConnected || version !== lookupVersion) return;
      notice.textContent = row.status === "PACKED" && row.can_handover
        ? "सामान सौंपे जाने की पुष्टि बाकी है। फिर कोशिश करने के लिए प्रमाण दोबारा भरें।"
        : "ऑर्डर की मौजूदा पिकअप स्थिति देखें।";
    } catch (error) {
      if (!panel.isConnected || version !== lookupVersion) return;
      summary.replaceChildren();
      notice.textContent = pickupAccessDenied(error) ? "इस ऑर्डर की अनुमति चाहिए।" :
        "सामान सौंपे जाने की पुष्टि बाकी है। ऑर्डर फिर से खोलकर स्थिति देखें।";
    }
  }

  async function actPickup(code,version,name,args,expected) {
    const fields = [...summary.querySelectorAll("input,button")];
    fields.forEach(field => { field.disabled = true; });
    try {
      if (await rpc(name,args) !== expected) throw new Error("Invalid pickup confirmation");
      if (panel.isConnected && version === lookupVersion) await readPickup(code,version);
      await refreshSellerQueue();
    } catch (error) {
      if (!panel.isConnected || version !== lookupVersion) return;
      if (pickupAccessDenied(error)) {
        summary.replaceChildren();
        notice.textContent = "इस ऑर्डर की अनुमति या परीक्षण प्रमाण जाँचें।";
      } else if (name === "handover_franchise_sandbox_pickup" &&
          (error instanceof TypeError || [0,409].includes(error.status) || error.status>=500 || error.code==="55000")) {
        await recheckHandover(code,version);
      } else {
        notice.textContent = "पिकअप की कार्रवाई पूरी नहीं हुई। फिर देखें।";
      }
    } finally {
      fields.forEach(field => { field.disabled = false; });
    }
  }

  lookup.elements.order.addEventListener("input", () => {
    lookupVersion++;
    summary.replaceChildren();
    notice.textContent = "";
  });
  lookup.addEventListener("submit",async event => {
    event.preventDefault();
    const version = ++lookupVersion;
    const code = lookup.elements.order.value.trim().toLowerCase();
    summary.replaceChildren();
    if (!uuid.test(code)) {
      notice.textContent = "सही ऑर्डर कोड डालें।";
      return;
    }
    notice.textContent = "पिकअप ऑर्डर देखा जा रहा है।";
    try {
      await readPickup(code,version);
    } catch (error) {
      if (!panel.isConnected || version !== lookupVersion) return;
      notice.textContent = pickupAccessDenied(error) ? "इस पिकअप ऑर्डर की अनुमति चाहिए।" : "पिकअप ऑर्डर नहीं खुला।";
    }
  });

  if (returnsEnabled) {
    const loadReturnList = () => run(async () => (await refresh()) ?? returnListUnavailable);
    panel.querySelector("[data-refresh]").addEventListener("click", loadReturnList);
    loadReturnList();
  }
  void refreshSellerQueue();
}
