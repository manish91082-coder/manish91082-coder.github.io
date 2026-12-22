import { mountAssistedSandboxOrderFixture } from "./assisted-sandbox-order-fixture.js";
import { areHostedGaonReturnsEnabled, isHostedGaonEnabled } from "./backend.js";
import { callGaonSuppliesRpc, gaonSuppliesEnabled } from "./gaon-supplies-transport.js";
import { formatPickupWindow, mountPickupCentreReview, mountPickupWindowReview } from "./pickup-window-review.js";
import { mountGaonPickupWaitlist } from "./gaon-pickup-waitlist.js";

const flag = "gs_gaon_lifecycle";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const digest = /^[0-9a-f]{64}$/;
const money = new Intl.NumberFormat("hi-IN", { style: "currency", currency: "INR" });
const deniedMessage = "इस खाते को इस परीक्षण ऑर्डर की अनुमति नहीं है।";
const orderAccessDenied = error => [401,403].includes(error.status) || ["28000","42501"].includes(error.code);
const workspaces = {
  customer: { tab: "orders", role: "buyer", heading: "गाँव साथी · मेरा परीक्षण ऑर्डर" },
  seller: { tab: "orders", role: "seller", heading: "गाँव साथी · विक्रेता के काम" },
  partner: { tab: "deliveries", role: "counter", heading: "गाँव साथी · केंद्र के काम" }
};
const stateLabels = {
  ORDER_CREATED: "ऑर्डर दर्ज", PAYMENT_PENDING: "परीक्षण भुगतान बाकी", PACKED: "लेने के लिए तैयार",
  DELIVERED: "सामान सौंपा गया", RETURN_REQUESTED: "वापसी का अनुरोध", CANCELLED: "बुकिंग रद्द",
  NOT_STARTED: "शुरू नहीं हुआ", PENDING: "परीक्षण में लंबित", CAPTURE_REVIEW: "जाँच बाकी",
  CAPTURED: "परीक्षण राशि दर्ज", PARTIALLY_REFUNDED: "परीक्षण में कुछ राशि लौटी",
  REFUNDED: "परीक्षण राशि लौटी", REQUESTED: "अनुरोध दर्ज", APPROVED: "वापसी स्वीकृत",
  RECEIVED: "वापसी केंद्र पर दर्ज"
};
const actions = {
  start_payment: ["परीक्षण भुगतान शुरू करें", "start_my_gaon_saathi_sandbox_payment"],
  request_return: ["वापसी का अनुरोध भेजें", "request_my_gaon_saathi_sandbox_return"],
  pack: ["सामान तैयार दर्ज करें", "pack_gaon_saathi_sandbox_order"],
  approve_return: ["वापसी स्वीकृत करें", "approve_gaon_saathi_sandbox_return"],
  handover: ["सामान सौंपना दर्ज करें", "handover_gaon_saathi_sandbox_order"],
  receive_return: ["वापसी की प्राप्ति दर्ज करें", "receive_gaon_saathi_sandbox_return"]
};
const roleActions = {
  buyer: ["start_payment", "request_return"], seller: ["pack", "approve_return"], counter: ["handover", "receive_return"]
};

export function gaonLifecycleFixtureEnabled(role, tab) {
  return gaonSuppliesEnabled(flag) && workspaces[role]?.tab === tab;
}

function rpc(endpoint, args = {}) {
  return callGaonSuppliesRpc(flag, "__gaon_lifecycle_fixture__", endpoint, args);
}

export function mountGaonLifecycleFixture(host, role) {
  const workspace = workspaces[role];
  const hosted = isHostedGaonEnabled();
  const returnsEnabled = !hosted || areHostedGaonReturnsEnabled();
  const enabledAction = row => row?.actions.find(name =>
    (returnsEnabled || !name.endsWith("_return")) &&
    (name !== "start_payment" || (row.order_status === "ORDER_CREATED" && row.payment_status === "NOT_STARTED")));
  host.classList.add("gs-card", "gs-assisted-request");
  host.dataset.fixtureRole = role;
  host.innerHTML = `
    <h3>${workspace.heading}</h3>
    <p class="gs-form-note">${hosted ? "इस Preview में केवल परीक्षण ऑर्डर और प्रमाण इस्तेमाल करें।" : "स्थानीय परीक्षण। केवल परीक्षण ऑर्डर कोड और प्रमाण इस्तेमाल करें।"}</p>
    ${hosted ? '<a class="gs-action" href="#/apply/producer">परीक्षण खाते में साइन इन करें</a>' : ""}
    <p role="status">परीक्षण खाता जाँचा जा रहा है…</p>
    <form data-gs-lifecycle-lookup hidden>
      <div class="gs-form-field">
        <label for="gs-lifecycle-order">परीक्षण ऑर्डर कोड</label>
        <input id="gs-lifecycle-order" required maxlength="36" autocomplete="off">
      </div>
      <button class="gs-action" type="submit">स्थिति देखें</button>
    </form>
    <section data-gs-lifecycle-details hidden>
      <h4 tabindex="-1">ऑर्डर की स्थिति</h4>
      <dl></dl>
      <form data-gs-lifecycle-action hidden></form>
      <div data-gs-lifecycle-pickup-change></div>
    </section>`;
  const status = host.querySelector('[role="status"]');
  const lookup = host.querySelector("[data-gs-lifecycle-lookup]");
  const idField = lookup.querySelector("input");
  const panel = host.querySelector("[data-gs-lifecycle-details]");
  const details = panel.querySelector("dl");
  const action = panel.querySelector("form");
  const change = panel.querySelector("[data-gs-lifecycle-pickup-change]");
  const attempts = new Map();
  const currentLookup = id => host.isConnected && idField.value.trim().toLowerCase() === id;
  let record = null;
  let pending = false;

  function clear() {
    record = null;
    panel.hidden = true;
    details.replaceChildren();
    action.replaceChildren();
    action.hidden = true;
    change.replaceChildren();
  }

  function addField(label, name, options) {
    const fieldLabel = document.createElement("label");
    fieldLabel.className = "gs-form-field";
    fieldLabel.textContent = label;
    const field = document.createElement("input");
    Object.assign(field, { name, required: true, autocomplete: "off", ...options });
    fieldLabel.append(field);
    action.append(fieldLabel);
  }

  function offerHostedPickupDocument(row) {
    const packed = row.order_status === "PACKED";
    const method = packed ? "read_my_gaon_hosted_pickup_proof" : "read_my_gaon_hosted_receipt";
    const button = document.createElement("button");
    button.className = "gs-action";
    button.type = "button";
    button.textContent = packed ? "परीक्षण पिकअप प्रमाण देखें" : "परीक्षण रसीद देखें";
    const output = document.createElement(packed ? "code" : "p");
    output.setAttribute(packed ? "data-hosted-gaon-proof" : "data-hosted-gaon-receipt","");
    output.style.overflowWrap = "anywhere";
    button.addEventListener("click", () => run(async () => {
      const value = await rpc(method,{p_order_id:row.order_id});
      if (!output.isConnected || record !== row) return "";
      if (packed) {
        if (!digest.test(value)) throw new Error("Invalid pickup proof");
        output.textContent = value;
        return "यह परीक्षण प्रमाण अपने तय पिकअप केंद्र को दें।";
      }
      if (value?.order_id !== row.order_id || value.currency !== "INR" || value.grand_total !== row.grand_total ||
          !Number.isFinite(Date.parse(value.handed_over_at))) throw new Error("Invalid pickup receipt");
      const timestamp = new Intl.DateTimeFormat("hi-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"});
      output.textContent = [value.order_id,row.product_name,row.pickup_location,money.format(value.grand_total),
        timestamp.format(new Date(value.handed_over_at))].join(" · ");
      return "सामान सौंपने की परीक्षण रसीद खुली।";
    }));
    change.append(button,output);
  }

  function render(row) {
    const display = [
      ["सामान", row.product_name],
      ["पुरानी बुकिंग का कोड",workspace.role === "buyer" && uuid.test(row.previous_order_id) ? row.previous_order_id : null], ["मात्रा", row.quantity], ["केंद्र", row.pickup_location],
      ["समय",row.pickup_opens_at && row.pickup_closes_at
        ? formatPickupWindow(row.pickup_opens_at,row.pickup_closes_at) : null],
      ["ऑर्डर", stateLabels[row.order_status] ?? "स्थिति देखें"],
      ["कुल रकम", row.grand_total === null ? null : money.format(row.grand_total)],
      ["भुगतान", stateLabels[row.payment_status]], ["वापसी", stateLabels[row.return_status]],
      ["वापसी का कारण", row.return_reason], ["वापसी की माँगी मात्रा", row.requested_quantity],
      ["स्वीकृत मात्रा", row.approved_quantity], ["केंद्र पर मिली मात्रा", row.received_quantity]
    ];
    for (const [label, value] of display) {
      if (value === null || value === undefined) continue;
      const key = document.createElement("dt");
      const entry = document.createElement("dd");
      key.textContent = label;
      entry.textContent = String(value);
      details.append(key, entry);
    }

    if (workspace.role === "buyer" && row.order_status === "CANCELLED" &&
        uuid.test(row.replacement_order_id) && row.replacement_order_id !== row.order_id) {
      const latest = document.createElement("button");
      latest.className = "gs-action";
      latest.type = "button";
      latest.textContent = "नई बुकिंग देखें";
      latest.addEventListener("click", () => {
        idField.value = row.replacement_order_id;
        run(() => read(row.replacement_order_id));
      });
      change.append(latest);
    }
    if (hosted && workspace.role === "buyer" && ["PACKED","DELIVERED","RETURN_REQUESTED"].includes(row.order_status)) {
      offerHostedPickupDocument(row);
    }
    const name = enabledAction(row);
    if (workspace.role === "buyer" && name === "start_payment" && row.pickup_opens_at && row.pickup_closes_at) {
      mountPickupWindowReview(change,{
        orderId:row.order_id,total:row.grand_total,rpc,run,
        listRpc:"list_my_gaon_saathi_pickup_slot_changes",replaceRpc:"replace_my_gaon_saathi_pickup_slot",
        refresh:() => read(row.order_id)
      });
      mountGaonPickupWaitlist(change,{orderId:row.order_id,rpc,run});
      const checkoutForm = document.createElement("form");
      const destinationOrder = document.createElement("section");
      checkoutForm.hidden = true;
      checkoutForm.innerHTML = `
        <label>नए केंद्र का पुष्ट चेकआउट कोड
          <input name="checkout" required maxlength="36" autocomplete="off">
        </label>
        <button class="gs-action" type="submit">नए केंद्र की अंतिम समीक्षा खोलें</button>`;
      const sandbox = mountAssistedSandboxOrderFixture(destinationOrder,{
        rpc,run,money,uuidPattern:uuid,
        onReplacement: async id => {
          idField.value = id;
          try { return Boolean(await read(id,row.order_id)); }
          finally {
            if (currentLookup(id) && record?.order_id !== id) idField.value = row.order_id;
          }
        },
        onReplacementRejected: ({orderId,denied}) => {
          if (!denied) return read(orderId);
          clear();
          attempts.clear();
        }
      });
      checkoutForm.elements.checkout.addEventListener("input",() => sandbox.reset());
      sandbox.reset();
      let comparable = null;
      mountPickupCentreReview(change,{
        orderId:row.order_id,rpc,run,listRpc:"list_my_gaon_saathi_alternate_pickup_quotes",
        onComparison(terms) {
          comparable = terms;
          sandbox.reset();
          checkoutForm.hidden = !terms || !uuid.test(terms.current.slot_id);
        }
      });
      checkoutForm.addEventListener("submit", event => {
        event.preventDefault();
        const checkout = checkoutForm.elements.checkout.value.trim().toLowerCase();
        run(async () => {
          const terms = comparable;
          if (!terms || !uuid.test(checkout)) return "नए केंद्र का सही पुष्ट चेकआउट कोड दर्ज करें।";
          sandbox.reset();
          const results = await rpc("read_my_gaon_saathi_checkout", {p_checkout_id:checkout});
          if (!checkoutForm.isConnected || terms !== comparable) return "";
          const selected = Array.isArray(results) && results.length === 1 ? results[0] : null;
          if (selected?.checkout_id !== checkout || !selected.confirmed_at ||
              !uuid.test(selected.terms?.offer_id) || !uuid.test(selected.terms?.pickup_location_id) ||
              !terms.options.some(option => option.site === selected.terms?.pickup_location_name)) {
            return "कोड किसी उपलब्ध दूसरे केंद्र की पुष्ट समीक्षा से नहीं मिला।";
          }
          const id = await rpc("create_my_gaon_saathi_replacement_draft", {
            p_order_id:row.order_id,p_checkout_id:checkout,p_customer_requested:true
          });
          if (!checkoutForm.isConnected || terms !== comparable) return "";
          if (!uuid.test(id)) throw new Error("Invalid replacement draft");
          sandbox.show(id,selected.terms,{orderId:row.order_id,current:terms.current});
          destinationOrder.querySelector("[data-gs-sandbox-load]").focus();
          return "नए केंद्र में समय चुनें और दोनों बुकिंग की शर्तें देखें।";
        }, "नए केंद्र की समीक्षा नहीं खुली। कोड और सहमति जाँचें।");
      });
      change.append(checkoutForm,destinationOrder);
    }
    if (name === "request_return") {
      addField("वापसी की मात्रा", "quantity", { type: "number", min: "1", max: String(row.quantity), step: "1" });
      addField("वापसी का कारण", "reason", { maxLength: 240 });
    } else if (name === "handover") {
      addField("परीक्षण पिकअप प्रमाण", "proof", { minLength: 64, maxLength: 64, pattern: "[0-9a-f]{64}" });
    } else if (name === "receive_return") {
      addField("मिली मात्रा", "quantity", { type: "number", min: "1", max: String(row.approved_quantity), step: "1" });
      addField("परीक्षण वापसी प्रमाण", "proof", { minLength: 64, maxLength: 64, pattern: "[0-9a-f]{64}" });
    }
    if (name) {
      const button = document.createElement("button");
      button.type = "submit";
      button.className = "gs-action primary";
      button.textContent = hosted && name === "start_payment" ? "नकली परीक्षण भुगतान दर्ज करें" : actions[name][0];
      action.append(button);
      action.hidden = false;
    }
    panel.hidden = false;
    panel.querySelector("h4").focus();
  }

  async function read(id, previousOrderId) {
    clear();
    const row = await rpc("read_gaon_saathi_sandbox_lifecycle", { p_order_id: id, p_workspace_role: workspace.role });
    if (!currentLookup(id)) return "";
    if (row?.order_id !== id || (previousOrderId && row.previous_order_id !== previousOrderId) ||
        !Array.isArray(row.actions) || row.actions.length > 1 ||
        row.actions.some(name => !roleActions[workspace.role].includes(name))) {
      throw new Error("Invalid lifecycle response");
    }
    record = row;
    render(row);
    return "ऑर्डर की स्थिति दिखाई गई।";
  }

  async function checkPayment(id) {
    try {
      if (!await read(id)) return "";
    } catch (error) {
      if (!currentLookup(id)) return "";
      return orderAccessDenied(error) ? deniedMessage :
        "परीक्षण भुगतान की पुष्टि बाकी है। ‘स्थिति देखें’ से जाँच दोहराएँ।";
    }
    if (enabledAction(record) === "start_payment") return "अभी परीक्षण भुगतान शुरू नहीं हुआ। चाहें तो फिर कोशिश करें।";
    if (record.payment_status === "CAPTURED") return "परीक्षण भुगतान दर्ज है। कोई रकम नहीं कटी।";
    if (["PENDING","CAPTURE_REVIEW"].includes(record.payment_status)) {
      return "परीक्षण भुगतान की प्रक्रिया शुरू हो चुकी है। इसकी पुष्टि बाकी है।";
    }
    return "ऑर्डर की मौजूदा स्थिति देखें।";
  }

  async function run(task, failureMessage = "कार्रवाई पूरी नहीं हुई। कोड और अनुमति की जाँच करें या फिर से प्रयास करें।") {
    if (pending) return;
    pending = true;
    const fields = host.querySelectorAll("button:enabled,input:enabled,select:enabled");
    fields.forEach(field => { field.disabled = true; });
    status.textContent = "जाँच जारी है…";
    try {
      const message = await task();
      if (host.isConnected) status.textContent = message;
    } catch {
      if (host.isConnected) status.textContent = failureMessage;
    } finally {
      pending = false;
      fields.forEach(field => { field.disabled = false; });
    }
  }

  idField.addEventListener("input", () => {
    clear();
    attempts.clear();
    status.textContent = "";
  });
  lookup.addEventListener("submit", event => {
    event.preventDefault();
    const id = idField.value.trim().toLowerCase();
    if (!uuid.test(id)) {
      status.textContent = "पूरा परीक्षण ऑर्डर कोड दर्ज करें।";
      return;
    }
    run(() => read(id));
  });
  action.addEventListener("submit", event => {
    event.preventDefault();
    const snapshot = record;
    const name = enabledAction(snapshot);
    if (!name) return;
    const args = { p_order_id: snapshot.order_id };
    const fields = new FormData(action);
    if (name === "approve_return" || name === "receive_return") args.p_return_id = snapshot.return_id;
    if (name === "request_return" || name === "receive_return") args.p_quantity = Number(fields.get("quantity"));
    if (name === "request_return") args.p_reason = String(fields.get("reason") ?? "").trim();
    if (name === "handover" || name === "receive_return") {
      const proof = String(fields.get("proof") ?? "");
      if (!digest.test(proof)) return;
      args[name === "handover" ? "p_proof_sha256" : "p_evidence_sha256"] = proof;
    }
    if (name === "request_return" || name === "handover") {
      const key = JSON.stringify([name,args]);
      if (!attempts.has(key)) attempts.set(key,crypto.randomUUID());
      args[name === "request_return" ? "p_return_id" : "p_handover_id"] = attempts.get(key);
    }
    run(async () => {
      const method = hosted && name === "start_payment" ? "record_my_gaon_hosted_test_tender" : actions[name][1];
      try {
        await rpc(method,args);
      } catch (error) {
        if (!host.isConnected || record !== snapshot) return "";
        if (orderAccessDenied(error)) {
          clear();
          attempts.clear();
          return deniedMessage;
        }
        if (name === "start_payment" && (error instanceof TypeError || [0,409].includes(error.status) ||
            error.status>=500 || error.code==="55000")) return checkPayment(snapshot.order_id);
        if (error.status !== 409 && error.code !== "55000") throw error;
        attempts.clear();
        await read(snapshot.order_id);
        return "ऑर्डर की स्थिति बदल गई है। मौजूदा विकल्प देखें।";
      }
      if (!host.isConnected || record !== snapshot) return "";
      attempts.clear();
      if (name === "start_payment") return checkPayment(snapshot.order_id);
      await read(snapshot.order_id);
      return "परीक्षण कार्रवाई दर्ज हुई।";
    });
  });

  rpc("session").then(session => {
    if (!host.isConnected) return;
    const roles = session?.roles ?? [session?.role];
    if (!uuid.test(session?.user_id) || !Array.isArray(roles) || !roles.includes(workspace.role)) {
      status.textContent = "इस स्क्रीन के लिए सही परीक्षण भूमिका का खाता चाहिए।";
      return;
    }
    status.textContent = "";
    lookup.hidden = false;
  }).catch(() => {
    if (host.isConnected) status.textContent = "परीक्षण API उपलब्ध नहीं है।";
  });
}
