import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";
import { readWithLocalHindiVoice } from "./local-hindi-speech.js";
import { formatPickupWindow } from "./pickup-window-review.js";

const flag = "gs_split_pickup";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const validUuid = value => typeof value === "string" && uuid.test(value);
const money = new Intl.NumberFormat("hi-IN",{style:"currency",currency:"INR"});

export const splitPickupEnabled = path => fixtureEnabled(flag) && path==="/workspace/customer/cart";

export function renderSplitPickup() {
  return `<section class="gs-card" data-split-pickup aria-labelledby="split-pickup-heading">
    <h2 id="split-pickup-heading">सामान के हिस्सों की अलग समीक्षा</h2>
    <form><label for="split-pickup-code">पिकअप योजना का परीक्षण कोड</label>
      <input class="gs-field" name="plan" id="split-pickup-code" maxlength="36" required
        pattern="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}">
      <button class="gs-action" type="submit">हिस्से देखें</button>
    </form>
    <p role="status"></p><div class="gs-grid two" data-split-parts></div>
  </section>`;
}

function validPart(part) {
  if (!validUuid(part?.part_id) || !Number.isSafeInteger(part.quantity) || part.quantity<=0) return false;
  if (part.status==="PENDING") {
    const estimate = part.estimate;
    return estimate==null || (estimate.currency==="INR" && typeof estimate.site==="string" &&
      Number.isFinite(estimate.total) && estimate.total>0 && Date.parse(estimate.opens_at)<Date.parse(estimate.closes_at));
  }
  const quote = part.quote;
  return ["READY","SUBMITTED"].includes(part.status) && (part.status!=="SUBMITTED" || validUuid(part.order_id)) &&
    quote?.currency==="INR" && quote.quantity===part.quantity && typeof quote.pickup_site_name==="string" &&
    Number.isFinite(quote.pickup_fee) && quote.pickup_fee>=0 &&
    Number.isFinite(quote.grand_total) && quote.grand_total>0 &&
    quote.pickup_fee<=quote.grand_total &&
    Date.parse(quote.opens_at+"Z")<Date.parse(quote.closes_at+"Z") && typeof part.pack?.sku_code==="string";
}

export function mountSplitPickup(panel) {
  if (!panel) return;
  const form = panel.querySelector("form");
  const status = panel.querySelector("[role=status]");
  const list = panel.querySelector("[data-split-parts]");
  const rpc = (name,args) => callFixtureRpc(flag,"__franchise_pickup_fixture__",name,args);
  let generation = 0;
  const acknowledgedOrders = new Map();
  const submitting = new Set();
  const partKey = (planId,part) => planId+':'+part.part_id.toLowerCase();

  async function read(planId) {
    const request = ++generation;
    list.replaceChildren();
    status.textContent = "परीक्षण हिस्सों की मौजूदा शर्तें देख रहे हैं।";
    const current = () => panel.isConnected && request===generation;
    try {
      const parts = await rpc("read_my_franchise_p0_split_pickup",{p_plan_id:planId});
      if (!current()) return;
      if (!Array.isArray(parts) || parts.length>4 || !parts.every(validPart) ||
          new Set(parts.map(part=>partKey(planId,part))).size!==parts.length) throw new Error("Invalid split pickup plan");
      const listedKeys = new Set(parts.map(part => partKey(planId, part)));
      const missingReceipt = [...acknowledgedOrders.keys()].some(key =>
        key.startsWith(planId + ":") && !listedKeys.has(key));
      const missingMessage = "पहले स्वीकार किया गया हिस्सा इस सूची में नहीं दिखा। उसे दोबारा दर्ज न करें। सूची फिर देखने के लिए ‘हिस्से देखें’ दबाएँ।";
      if (parts.length === 0) {
        status.textContent = missingReceipt ? missingMessage
          : "इस जाँच में कोई पिकअप हिस्सा नहीं दिखा। कोड जाँचकर फिर ‘हिस्से देखें’ दबाएँ।";
        return;
      }
      const waiting = parts.some(part=>acknowledgedOrders.has(partKey(planId,part)) && part.status!=="SUBMITTED");
      for (const part of parts) {
        const order = acknowledgedOrders.get(partKey(planId,part));
        if (order && part.status==="SUBMITTED" && part.order_id.toLowerCase()!==order) throw new Error("Invalid split pickup receipt");
      }
      for (const [index,part] of parts.entries()) {
        const article = document.createElement("article");
        article.className = "gs-card";
        const title = document.createElement("h3");
        title.textContent = `हिस्सा ${index+1} · ${part.product_name||"पैक की जाँच बाकी"}`;
        const details = document.createElement("p");
        if (part.status==="PENDING") {
          const estimate = part.estimate;
          details.textContent = estimate ? `लंबित · ${part.quantity} पैक · केंद्र से लें: ${estimate.site} · प्रस्तावित समय ${formatPickupWindow(estimate.opens_at,estimate.closes_at)} · अनुमानित देय ${money.format(estimate.total)}। पुष्टि बाकी है।` :
            "लंबित · समय और रकम की जाँच बाकी है।";
        } else {
          const quote = part.quote;
          const time = formatPickupWindow(quote.opens_at+"Z",quote.closes_at+"Z");
          details.textContent = `${part.status==="READY" ? "समीक्षा के लिए तैयार" : "परीक्षण ऑर्डर दर्ज"} · ${part.quantity} पैक · ${part.pack.sku_code} · केंद्र से लें: ${quote.pickup_site_name} · ${time} · केंद्र शुल्क ${money.format(quote.pickup_fee)} · देय ${money.format(quote.grand_total)}।`;
        }
        const listen = document.createElement("button");
        listen.type = "button";
        listen.className = "gs-action";
        listen.textContent = `हिस्सा ${index+1} की शर्तें सुनें`;
        const audioStatus = document.createElement("p");
        audioStatus.setAttribute("role", "status");
        listen.addEventListener("click", () => {
          if (!current()) return;
          audioStatus.textContent = readWithLocalHindiVoice(`${title.textContent}। ${details.textContent}`)
            ? ""
            : "इस डिवाइस पर हिंदी आवाज़ उपलब्ध नहीं है। इस हिस्से की शर्तें ऊपर लिखी हैं।";
        });
        article.append(title,details,listen,audioStatus);
        if (part.status==="SUBMITTED") {
          const receipt = document.createElement("a");
          receipt.href = "#/workspace/customer/orders";
          receipt.textContent = "मेरे ऑर्डर देखें";
          article.append(receipt);
        }
        const key = partKey(planId,part);
        if (acknowledgedOrders.has(key) && part.status!=="SUBMITTED") {
          article.append(Object.assign(document.createElement("p"),{ textContent:"इस हिस्से को दोबारा दर्ज न करें। ऑर्डर की सूची का मिलान बाकी है।" }));
        } else if (part.status==="READY") {
          const confirm = document.createElement("form");
          confirm.innerHTML = `<label><input name="accepted" type="checkbox" required> मैंने इस हिस्से का समय, जगह और पूरी रकम समझ ली है।</label>
            <button class="gs-action primary" type="submit">केवल यह परीक्षण हिस्सा दर्ज करें</button>`;
          confirm.addEventListener("submit",async event=>{
            event.preventDefault();
            if (!confirm.elements.accepted.checked || !current() || submitting.has(key) || acknowledgedOrders.has(key)) return;
            submitting.add(key);
            const button = confirm.querySelector("button");
            button.disabled = true;
            try {
              const orderId = await rpc("submit_my_franchise_p0_split_part",{p_plan_id:planId,p_part_id:part.part_id,
                p_reviewed:part,p_confirmed:true});
              if (!validUuid(orderId)) throw new Error("Invalid split pickup receipt");
              acknowledgedOrders.set(key,orderId.toLowerCase());
              if (current()) await read(planId);
            } catch {
              if (!current()) return;
              await read(planId);
              if (panel.isConnected && generation===request+1) {
                status.textContent = "इस हिस्से की पुष्टि पूरी नहीं हुई। अभी दिख रही शर्तें फिर देखें।";
              }
            } finally {
              submitting.delete(key);
            }
          });
          article.append(confirm);
        }
        list.append(article);
      }
      status.textContent = missingReceipt ? missingMessage : waiting
        ? "इस हिस्से को सर्वर ने स्वीकार किया। ऑर्डर की सूची का मिलान बाकी है।"
        : "हर हिस्सा अलग है। दर्ज हिस्से की अगली कार्रवाई ‘मेरे ऑर्डर’ में देखें।";
    } catch {
      if (current()) status.textContent = "परीक्षण योजना नहीं खुली। कोड और खाते की अनुमति जाँचें।";
    }
  }

  form.addEventListener("input",()=>{
    generation++;
    list.replaceChildren();
    status.textContent = "";
  });
  form.addEventListener("submit",event=>{
    event.preventDefault();
    const id = form.elements.plan.value.trim().toLowerCase();
    if (uuid.test(id)) void read(id);
  });
}
