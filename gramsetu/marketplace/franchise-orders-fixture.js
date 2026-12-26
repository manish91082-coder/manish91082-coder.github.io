import { cityPaymentStatementEnabled, mountCityPaymentStatement } from "./city-payment-statement.js";
import { areHostedP0ReturnsEnabled, isHostedP0Enabled } from "./backend.js";
import { callP0PickupRpc, p0PickupEnabled, readP0Buyer } from "./p0-pickup-transport.js";
import { isSavedP0Buyer, p0BuyerTerms } from "./franchise-pickup-fixture.js";
import { readWithLocalHindiVoice } from "./local-hindi-speech.js";
import { mountP0TestDocuments } from "./p0-test-documents.js";
import { formatPickupWindow, mountPickupCentreReview, mountPickupWindowReview } from "./pickup-window-review.js";

const flag = "gs_franchise_pickup";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const states = {
  ORDER_CREATED: "ऑर्डर दर्ज", PAYMENT_PENDING: "परीक्षण भुगतान लंबित",
  PACKED: "सामान तैयार", DELIVERED: "सामान सौंपा गया", RETURN_REQUESTED: "वापसी का अनुरोध दर्ज",
  CANCELLED: "ऑर्डर रद्द", SELLER_REJECTED: "विक्रेता ने अस्वीकार किया"
};
const money = new Intl.NumberFormat("hi-IN", { style: "currency", currency: "INR" });
const canStartPayment = row => row.status === "ORDER_CREATED" && row.payment_status === "NOT_STARTED" && row.can_start_payment;
const orderAccessDenied = error => [401,403].includes(error.status) || ["28000","42501"].includes(error.code);


export function franchiseOrdersFixtureEnabled(role, tab) {
  return role === "customer" && tab === "orders" && p0PickupEnabled(flag);
}

export function mountFranchiseOrdersFixture(panel) {
  if (!p0PickupEnabled(flag)) return;
  const p0 = p0PickupEnabled("gs_p0_city");
  const returnsEnabled = !isHostedP0Enabled() || areHostedP0ReturnsEnabled();
  const rpc = (name, args = {}) => callP0PickupRpc(flag, name, args);
  panel.innerHTML = `
    <h3>शहर से लेने वाले परीक्षण ऑर्डर</h3>
    ${isHostedP0Enabled() ? '<a class="gs-action" href="#/apply/producer">परीक्षण खाते में साइन इन करें</a>' : ""}
    <p role="status"></p>
    <div data-order-list></div>
    <section data-p0-order-documents hidden></section>`;
  const status = panel.querySelector("[role=status]");
  const list = panel.querySelector("[data-order-list]");
  let pending = false;
  let cancellationSpeechStarted = false;

  function stopCancellationSpeech() {
    if (cancellationSpeechStarted) window.speechSynthesis?.cancel();
    cancellationSpeechStarted = false;
  }

  async function showOrders({cardToReplace,orderId,previousOrderId}={}) {
    const method = p0 ? "list_my_franchise_p0_orders" : "list_my_franchise_sandbox_pickup_orders";
    const rows = await rpc(method, {p_limit: 10});
    if (!panel.isConnected || (cardToReplace && !cardToReplace.isConnected)) return;
    if (!Array.isArray(rows) || rows.length > 10) throw new Error("Invalid order list");
    const entries = document.createDocumentFragment();
    for (const row of rows) {
      if (cardToReplace && (row?.order_id !== orderId || (previousOrderId && row.previous_order_id !== previousOrderId))) continue;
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
        ["ऑर्डर कोड",row.order_id],
        ...(uuid.test(row.previous_order_id) ? [["पिछला ऑर्डर कोड",row.previous_order_id]] : []), ["स्थिति",Object.hasOwn(states, row.status) ? states[row.status] : "स्थिति बदली है"], ["मात्रा",row.quantity],
        ["सामान लेने का केंद्र",row.pickup_site], ["समय",formatPickupWindow(opens,closes)],
        ["कुल रकम",money.format(row.grand_total)]
      ]) {
        const label = document.createElement("dt");
        const item = document.createElement("dd");
        label.textContent = name;
        item.textContent = value;
        details.append(label,item);
      }
      card.append(details);
      if (p0 && row.approval === "PENDING") {
        const approval = document.createElement("p");
        approval.textContent = "विक्रेता की पुष्टि बाकी है।";
        card.append(approval);
      }
      if (isHostedP0Enabled() && row.status === "PACKED") addHostedPickupProof(card,row);
      if (p0 && row.can_cancel === true && row.status === "ORDER_CREATED" && row.payment_status === "NOT_STARTED") {
        addP0Cancellation(card,row);
      }
      if (["DELIVERED", "RETURN_REQUESTED"].includes(row.status)) {
        if (p0) {
          addP0Receipt(card,row);
          if(cityPaymentStatementEnabled())mountCityPaymentStatement(card,row,{rpc,run});
        }
        if (returnsEnabled) addReturnReview(card,row);
      }
      if (canStartPayment(row)) {
        if (!p0) mountPickupWindowReview(card,{
          orderId:row.order_id,total:row.grand_total,rpc,run,
          listRpc:"list_my_franchise_pickup_slot_changes",replaceRpc:"replace_my_franchise_pickup_slot",
          refresh:async () => {
            await showOrders({cardToReplace:card,orderId:row.order_id});
            status.tabIndex = -1;
            status.focus();
          }
        });
        if (!p0) mountPickupCentreReview(card,{
          orderId:row.order_id,rpc,run,listRpc:"list_my_franchise_alternate_pickup_quotes",
          replaceRpc:"replace_my_franchise_pickup_centre",
          refresh:async replacement => {
            const rows = await showOrders({cardToReplace:card,orderId:replacement ?? row.order_id,
              previousOrderId:replacement ? row.order_id : undefined});
            status.tabIndex = -1;
            status.focus();
            return rows?.some(order => order?.order_id === replacement && order?.previous_order_id === row.order_id);
          }
        });
        addPayment(card,row);
      }
      entries.append(card);
    }
    stopCancellationSpeech();
    if (cardToReplace) cardToReplace.replaceWith(entries);
    else list.replaceChildren(entries);
    if (!rows.length) status.textContent = "इस खाते में कोई परीक्षण ऑर्डर नहीं है।";
    return rows;
  }

  function addPayment(card,row) {
    const start = document.createElement("button");
    start.type = "button";
    start.className = "gs-action";
    start.textContent = isHostedP0Enabled() ? "नकली परीक्षण भुगतान दर्ज करें" : "परीक्षण भुगतान शुरू करें";
    const recheck = document.createElement("button");
    recheck.type = "button";
    recheck.className = "gs-action";
    recheck.textContent = "भुगतान की स्थिति फिर देखें";
    recheck.hidden = true;

    function clearBuyerOrders() {
      stopCancellationSpeech();
      list.replaceChildren();
      panel.querySelector("[data-p0-order-documents]").replaceChildren();
      return "इस खाते से परीक्षण ऑर्डर देखने की अनुमति चाहिए।";
    }

    async function checkPayment() {
      start.hidden = true;
      recheck.hidden = false;
      try {
        const orders = await showOrders({cardToReplace:card,orderId:row.order_id});
        if (!panel.isConnected) return "";
        const current = orders?.find(order => order.order_id === row.order_id);
        status.tabIndex = -1;
        status.focus();
        if (!current) return "इस खाते में यह परीक्षण ऑर्डर नहीं मिला।";
        if (canStartPayment(current)) return "अभी परीक्षण भुगतान शुरू नहीं हुआ। चाहें तो फिर कोशिश करें।";
        if (current.payment_status === "CAPTURED") return "परीक्षण भुगतान दर्ज है। कोई रकम नहीं कटी।";
        if (["PENDING","CAPTURE_REVIEW"].includes(current.payment_status)) {
          return "परीक्षण भुगतान की प्रक्रिया शुरू हो चुकी है। इसकी पुष्टि बाकी है।";
        }
        return "ऑर्डर की मौजूदा स्थिति देखें।";
      } catch (error) {
        if (!card.isConnected) return "";
        return orderAccessDenied(error) ? clearBuyerOrders() : "परीक्षण भुगतान की पुष्टि बाकी है। स्थिति फिर देखें।";
      }
    }

    recheck.addEventListener("click", () => run(checkPayment));
    start.addEventListener("click", () => run(async () => {
      const method = isHostedP0Enabled() ? "record_my_p0_hosted_test_tender" : "start_my_franchise_sandbox_payment";
      try {
        await rpc(method,{p_order_id:row.order_id});
      } catch (error) {
        if (!card.isConnected) return "";
        if (orderAccessDenied(error)) return clearBuyerOrders();
        if (!(error instanceof TypeError || [0,409].includes(error.status) || error.status>=500 || error.code==="55000")) {
          throw error;
        }
      }
      if (!card.isConnected) return "";
      return checkPayment();
    }));
    card.append(start,recheck);
  }

  function addHostedPickupProof(card,row) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "gs-action";
    button.textContent = "परीक्षण पिकअप प्रमाण देखें";
    const proof = document.createElement("code");
    proof.dataset.hostedPickupProof = "";
    proof.style.overflowWrap = "anywhere";
    button.addEventListener("click", () => run(async () => {
      const value = await rpc("read_my_p0_hosted_pickup_proof",{p_order_id:row.order_id});
      if (!panel.isConnected) return "";
      if (!/^[0-9a-f]{64}$/.test(value)) throw new Error("Invalid pickup proof");
      proof.textContent = value;
      return "यह परीक्षण प्रमाण केवल अपने तय पिकअप काउंटर को दें।";
    }));
    card.append(button,proof);
  }

  function addP0Cancellation(card,row) {
    const form = document.createElement("form");
    form.innerHTML = '<fieldset><legend>रद्द करने पर क्या बदलेगा</legend><p data-cancel-terms></p>' +
      '<button class="gs-action" type="button" data-cancel-listen>रद्द करने की शर्तें सुनें</button>' +
      '<p data-cancel-audio aria-live="polite"></p>' +
      '<label><input type="checkbox" name="accepted" required> मैं यह बिना भुगतान वाला परीक्षण ऑर्डर रद्द करना चाहता/चाहती हूँ।</label>' +
      '<button class="gs-action" type="submit">परीक्षण ऑर्डर रद्द करें</button></fieldset>';
    const terms = form.querySelector("[data-cancel-terms]");
    const audioStatus = form.querySelector("[data-cancel-audio]");
    terms.textContent = `सभी ${row.quantity} पैक रद्द होंगे। तय पिकअप समय रद्द होगा। वापस मिलने वाली रकम ${money.format(0)} है। भुगतान शुरू नहीं हुआ है।`;
    form.querySelector("[data-cancel-listen]").addEventListener("click", () => {
      if (readWithLocalHindiVoice(terms.textContent)) {
        cancellationSpeechStarted = true;
        audioStatus.textContent = "";
      } else {
        audioStatus.textContent = "इस डिवाइस पर हिंदी आवाज़ उपलब्ध नहीं है। रद्द करने की शर्तें ऊपर लिखी हैं।";
      }
    });
    form.addEventListener("submit",event => {
      event.preventDefault();
      if (form.hidden || !form.elements.accepted.checked) return;
      stopCancellationSpeech();
      run(async () => {
        let saved;
        try {
          saved = await rpc("decide_franchise_p0_order",{p_order_id:row.order_id,p_decision:"CANCEL"});
        } catch (error) {
          if (error.code!=="55000" && error.status!==409) throw error;
          if (!panel.isConnected) return "";
          form.hidden = true;
          await showOrders();
          return "ऑर्डर की स्थिति बदल गई है। मौजूदा विकल्प देखें।";
        }
        if (saved !== row.order_id) throw new Error("Invalid cancellation reference");
        await showOrders();
        return "परीक्षण ऑर्डर रद्द हुआ।";
      });
    });
    card.append(form);
  }

  function addP0Receipt(card,row) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "gs-action";
    button.textContent = "परीक्षण रसीद देखें";
    const receipt = document.createElement("section");
    receipt.hidden = true;
    receipt.setAttribute("aria-label","शहर पिकअप की परीक्षण रसीद");
    button.addEventListener("click", () => run(async () => {
      const proof = await rpc("read_my_franchise_p0_receipt",{p_order_id:row.order_id});
      if (!panel.isConnected) return "";
      if (proof?.order_id !== row.order_id || proof.currency !== "INR" || proof.grand_total !== row.grand_total ||
          !Number.isFinite(Date.parse(proof.handed_over_at)) || proof.quantity !== row.quantity ||
          typeof proof.pack?.sku_code !== "string") throw new Error("Invalid handover receipt");
      const heading = document.createElement("h5");
      heading.tabIndex = -1;
      heading.textContent = "परीक्षण रसीद / वैध प्राधिकरण नहीं";
      const details = document.createElement("p");
      const issued = new Intl.DateTimeFormat("hi-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"});
      details.textContent = [proof.order_id,proof.product_name,proof.pack.sku_code,
        "मात्रा "+proof.quantity,proof.pickup_site,money.format(proof.grand_total),
        issued.format(new Date(proof.handed_over_at))].join(" · ");
      receipt.replaceChildren(heading,details);
      receipt.hidden = false;
      heading.focus();
      return "सामान सौंपने की परीक्षण रसीद खुली।";
    }));
    card.append(button,receipt);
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
      if (result !== null) {
        const names = { REQUESTED: "अनुरोध दर्ज", APPROVED: "वापसी स्वीकृत", RECEIVED: "केंद्र पर वापसी दर्ज" };
        if (!uuid.test(result?.return_id) || !Object.hasOwn(names, result.status) ||
            !Number.isFinite(result.requested_quantity) || result.requested_quantity <= 0) {
          throw new Error("Invalid return");
        }
        const heading = document.createElement("h5");
        heading.tabIndex = -1;
        heading.textContent = names[result.status];
        const details = document.createElement("p");
        details.textContent = `माँगी गई मात्रा ${result.requested_quantity}` +
          (Number.isFinite(result.received_quantity) ? ` · केंद्र पर मिली मात्रा ${result.received_quantity}` : "");
        section.replaceChildren(heading, details);
        heading.focus();
        return;
      }
      if (row.status !== "DELIVERED") {
        section.replaceChildren();
        return;
      }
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
      section.replaceChildren(form);
      form.elements.quantity.focus();
    }

    open.addEventListener("click", () => run(async () => {
      let result;
      try {
        result = await rpc("read_my_franchise_sandbox_return", params);
      } catch (error) {
        if (!card.isConnected) return "";
        if (![401,403].includes(error.status) && !["28000","42501"].includes(error.code)) throw error;
        section.replaceChildren();
        attempt = null;
        return "इस वापसी की जानकारी देखने की अनुमति चाहिए।";
      }
      if (!card.isConnected) return "";
      if (result === null && section.querySelector("form")) {
        return "अभी कोई वापसी दर्ज नहीं है। आपकी भरी जानकारी नीचे है।";
      }
      showReturn(result);
      if (result === null) return "इस ऑर्डर के लिए दर्ज वापसी नहीं मिली।";
      attempt = null;
      return "वापसी की दर्ज स्थिति खुली।";
    }, "वापसी की स्थिति नहीं खुली। फिर कोशिश करें।"));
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
    if (p0) {
      const buyer = await readP0Buyer(flag,session.user_id);
      if (!panel.isConnected) return "";
      if (!buyer) return "थैले में जाकर पहले परीक्षण खरीदार पंजीकरण करें।";
      if (!isSavedP0Buyer(buyer,session.user_id)) throw new Error("Invalid buyer documents");
      const host = panel.querySelector("[data-p0-order-documents]");
      host.hidden = false;
      const scope = {synthetic:true,ownerId:buyer.owner_id,role:"BUYER",issuedAt:buyer.accepted_at,version:buyer.version};
      mountP0TestDocuments(host,{
        viewer:{id:buyer.owner_id,role:"BUYER"},
        records:[
          {...scope,id:buyer.card_id,kind:"REGISTRATION_CARD",status:"ISSUED"},
          {...scope,id:buyer.card_id+"-terms",kind:"TERMS_COPY",status:"ACCEPTED",
            acceptedAt:buyer.accepted_at,text:p0BuyerTerms.text}
        ]
      });
    }
    await showOrders();
    return "";
  });
}
