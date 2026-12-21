import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const flag = "gs_offer_funding";
const money = new Intl.NumberFormat("hi-IN",{style:"currency",currency:"INR"});
const date = new Intl.DateTimeFormat("hi-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"});
const format = minor => money.format(minor/100);
const statuses = new Map([["GRAMSETU_ONLY","GramSetu के हिस्से से"],
  ["SELLER_APPROVED","विक्रेता की मंज़ूरी दर्ज है"],["SELLER_CONSENT_REQUIRED","विक्रेता की मंज़ूरी चाहिए"],
  ["SELLER_REVOKED","विक्रेता की मंज़ूरी वापस ली गई है"]]);

export const offerFundingEnabled = path => fixtureEnabled(flag) &&
  ["/workspace/seller/billing","/workspace/ops/finance"].includes(path);

export function renderOfferFunding(seller) {
  return `<section class="gs-card" data-offer-funding aria-labelledby="funding-title">
   <h2 id="funding-title">परीक्षण ऑफ़र की छूट का हिसाब</h2>
   <form><label for="funding-offer-id">ऑफ़र का परीक्षण कोड</label>
    <input id="funding-offer-id" class="gs-field" name="offer" required maxlength="36" pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}">
    <button type="submit" class="gs-action">छूट का हिसाब देखें</button>
   </form>
   <p role="status"></p><p data-funding-detail></p>
   ${seller ? `<div class="gs-action-row" data-funding-decision hidden>
    <button type="button" class="gs-action primary" data-approve>इस ऑफ़र में अपना हिस्सा मंज़ूर करें</button>
    <button type="button" class="gs-action" data-revoke>इस ऑफ़र की मंज़ूरी वापस लें</button>
   </div>` : ""}
  </section>`;
}

export function mountOfferFunding(panel) {
  if (!panel) return;
  const form = panel.querySelector("form");
  const status = panel.querySelector("[role=status]");
  const detail = panel.querySelector("[data-funding-detail]");
  const decision = panel.querySelector("[data-funding-decision]");
  const approve = panel.querySelector("[data-approve]");
  const revoke = panel.querySelector("[data-revoke]");
  const rpc = (name,args) => callFixtureRpc(flag,"__franchise_pickup_fixture__",name,args);
  let generation = 0;
  let current;

  function clear() {
    generation++;
    current = null;
    detail.textContent = "";
    if (decision) decision.hidden = true;
    status.textContent = "";
  }

  function show(result,id) {
    const terms = result?.terms;
    const statusText = statuses.get(result?.funding_status);
    if (terms?.id!==id || typeof terms.title!=="string" || typeof result.product_name!=="string" ||
        !Number.isInteger(terms.minimum_quantity) || terms.minimum_quantity<1 || !Number.isFinite(Date.parse(terms.starts_at)) ||
        !Number.isFinite(Date.parse(terms.ends_at)) || !statusText || terms.currency!=="INR" ||
        ![terms.discount_minor,terms.gramsetu_contribution_minor,terms.seller_contribution_minor]
          .every(amount=>Number.isSafeInteger(amount) && amount>=0) ||
        terms.discount_minor!==terms.gramsetu_contribution_minor+terms.seller_contribution_minor) {
      throw new Error("Invalid funding record");
    }
    current = terms;
    const windowText = date.formatRange(new Date(terms.starts_at),new Date(terms.ends_at));
    detail.textContent = `${terms.title} · ${result.product_name} · कम-से-कम ${terms.minimum_quantity} बिक्री इकाई · ${windowText} · कुल छूट ${format(terms.discount_minor)} · GramSetu का हिस्सा ${format(terms.gramsetu_contribution_minor)} · विक्रेता का हिस्सा ${format(terms.seller_contribution_minor)}`;
    status.textContent = statusText;
    if (decision) {
      decision.hidden = terms.seller_contribution_minor===0 || result.review_status==="WITHDRAWN" ||
        result.funding_status==="SELLER_REVOKED" || Date.parse(terms.ends_at)<=Date.now();
      approve.hidden = result.funding_status==="SELLER_APPROVED";
      revoke.hidden = !approve.hidden;
    }
  }

  form.addEventListener("input",clear);
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    clear();
    const request = generation;
    const id = form.elements.offer.value.toLowerCase();
    try {
      const result = await rpc("read_franchise_p0_offer_funding",{p_offer_id:id});
      if (panel.isConnected && request===generation) show(result,id);
    } catch {
      if (panel.isConnected && request===generation) status.textContent = "ऑफ़र का हिसाब नहीं खुला। कोड और खाते की अनुमति जाँचें।";
    }
  });

  async function record(approved) {
    if (!current) return;
    const terms = current;
    const request = generation;
    approve.disabled = revoke.disabled = true;
    try {
      const result = await rpc("set_my_franchise_p0_seller_funding",{p_offer_id:terms.id,p_reviewed_terms:terms,p_approved:approved});
      if (panel.isConnected && request===generation) show(result,terms.id);
    } catch {
      if (!panel.isConnected || request!==generation) return;
      clear();
      status.textContent = "मंज़ूरी दर्ज नहीं हुई। ऑफ़र की शर्तें फिर देखें।";
    } finally {
      if (panel.isConnected) approve.disabled = revoke.disabled = false;
    }
  }
  approve?.addEventListener("click",()=>record(true));
  revoke?.addEventListener("click",()=>record(false));
}
