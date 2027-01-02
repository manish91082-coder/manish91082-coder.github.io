import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const flag = "gs_city_stock_interest";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const notice = "GRAMSETU-CITY-STOCK-INTEREST-1.0";
const rpc = (name,args) => callFixtureRpc(flag,"__franchise_pickup_fixture__",name,args);
const readOne = "review_my_city_stock_interest";
export const cityStockInterestEnabled = () => fixtureEnabled(flag);

export function cityStockInterestMarkup() {
  return cityStockInterestEnabled() ? `<section class="gs-card" data-city-stock-interest aria-labelledby="city-stock-interest-title" hidden>
    <h2 id="city-stock-interest-title">स्टॉक आने की परीक्षण सूचना</h2>
    <p>यहाँ केवल आपके खाते का चुनाव सहेजा जाता है। कोई संदेश, आरक्षण, ऑर्डर या भुगतान शुरू नहीं होगा।</p>
    <p role="status"></p>
    <div data-stock-interest-choices></div>
  </section>` : "";
}

function validChoice(choice,pin,actor) {
  return choice?.pincode === pin && choice.actor_id === actor && uuid.test(choice.handoff_id) &&
    choice.notice_version === notice && (choice.revision === null || uuid.test(choice.revision)) &&
    typeof choice.following === "boolean" && typeof choice.can_follow === "boolean";
}

export function mountCityStockInterest(section) {
  if (!section || !cityStockInterestEnabled()) return null;
  const status = section.querySelector("[role=status]");
  const choices = section.querySelector("[data-stock-interest-choices]");
  let generation = 0;

  const current = version => section.isConnected && version === generation;
  function clear() {
    generation++;
    choices.replaceChildren();
    status.textContent = "";
    section.hidden = true;
  }

  async function review(pin,expectedActor) {
    const version = ++generation;
    choices.replaceChildren();
    section.hidden = false;
    status.textContent = "परीक्षण चुनाव जाँच रहे हैं।";
    try {
      const result = await rpc("read_my_city_stock_interest_for_pin",{p_pincode:pin});
      if (!current(version)) return false;
      if (result?.pincode !== pin || !uuid.test(result.actor_id) || (expectedActor && result.actor_id !== expectedActor) ||
          !Array.isArray(result.choices) || new Set(result.choices.map(item => item?.handoff_id)).size !== result.choices.length ||
          result.choices.some(item => !validChoice(item,pin,result.actor_id) ||
            typeof item.product_name !== "string" || !item.product_name.trim() || (!item.following && !item.can_follow))) {
        throw new Error("Invalid City stock interest");
      }
      for (const item of result.choices) choices.append(renderChoice(item,version));
      status.textContent = result.choices.length ? "" : "इस पिन कोड के लिए अभी कोई परीक्षण चुनाव उपलब्ध नहीं है।";
      return result;
    } catch (error) {
      if (current(version)) {
        status.textContent = [401,403].includes(error.status) || error.code === "42501"
          ? "परीक्षण चुनाव के लिए अपने खरीदार खाते से साइन इन करें।"
          : "चुनाव नहीं खुले। पिकअप क्षेत्र फिर जाँचें।";
      }
      return false;
    }
  }

  function renderChoice(item,version) {
    const form = document.createElement("form");
    form.innerHTML = `<h3></h3><p data-interest-state></p><fieldset>
      <label><input name="confirmed" type="checkbox" required> <span></span></label>
      <button class="gs-action" type="submit"></button>
    </fieldset>`;
    form.querySelector("h3").textContent = item.product_name;
    form.querySelector("[data-interest-state]").textContent = item.following
      ? "आपके खाते में चुनाव दर्ज है।" : "आपने यह चुनाव दर्ज नहीं किया है।";
    const pin = item.pincode;
    const following = !item.following;
    form.querySelector("span").textContent = following
      ? `मैं पिन कोड ${pin} में इसी उत्पाद की उपलब्धता जानने का परीक्षण चुनाव करना चाहता/चाहती हूँ।`
      : `मैं पिन कोड ${pin} में इसी उत्पाद का अपना परीक्षण चुनाव वापस लेना चाहता/चाहती हूँ।`;
    form.querySelector("button").textContent = following ? "चुनाव सहेजें" : "चुनाव वापस लें";
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (current(version) && form.elements.confirmed.checked) void save(item,following);
    });
    return form;
  }

  async function save(item,following) {
    const version = ++generation;
    choices.querySelectorAll("fieldset").forEach(fields => { fields.disabled = true; });
    status.textContent = "चुनाव की पुष्टि कर रहे हैं।";
    const scope = {p_pincode:item.pincode,p_handoff_id:item.handoff_id};
    try {
      const saved = await rpc(readOne,{...scope,p_follow:following,p_notice_version:notice,
        p_expected_actor:item.actor_id,p_expected_revision:item.revision});
      if (!current(version)) return;
      const receipt = await rpc(readOne,scope);
      if (!current(version)) return;
      if (!validChoice(receipt,item.pincode,item.actor_id) || receipt.handoff_id !== item.handoff_id ||
          receipt.following !== following || !receipt.revision || receipt.revision !== saved?.revision) {
        throw new Error("Unconfirmed City stock interest");
      }
      const refreshed = review(item.pincode,item.actor_id);
      const refreshedVersion = generation;
      const result = await refreshed;
      if (!result || !current(refreshedVersion)) return;
      const latest = result.choices.find(choice => choice.handoff_id === item.handoff_id);
      if ((!latest && !following) || (latest?.revision === receipt.revision && latest.following === following)) {
        status.textContent = following ? "इस उत्पाद का चुनाव सहेजा गया।" : "इस उत्पाद का चुनाव वापस लिया गया।";
      }
    } catch (error) {
      if (!current(version)) return;
      choices.replaceChildren();
      status.textContent = [401,403].includes(error.status) || error.code === "42501"
        ? "इस खाते में चुनाव की अनुमति नहीं मिली। पिकअप क्षेत्र फिर जाँचें।"
        : "चुनाव की पुष्टि बाकी है। पिकअप क्षेत्र फिर जाँचें और मौजूदा चुनाव देखें।";
    }
  }

  return { clear,review };
}
