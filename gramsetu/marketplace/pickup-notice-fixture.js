import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const flag = "gs_pickup_notice";
const sampleFor = ready => ready ? "GramSetu: पिकअप तैयार है। विवरण ऐप में देखें।"
  : "GramSetu: नया अपडेट है। विवरण ऐप में देखें।";
export const pickupNoticeEnabled = () => fixtureEnabled(flag);

export function renderPickupNotice() {
  return `<div class="page-shell">
    <section class="gs-card" data-pickup-notice aria-labelledby="pickup-notice-heading">
      <h1 id="pickup-notice-heading">पिकअप सूचना की निजता</h1>
      <p>बाहर दिखने वाली सूचना में पता, रकम, सामान या शिकायत का विवरण नहीं दिखेगा। उस जानकारी के लिए ऐप में अपनी पहचान से प्रवेश करें।</p>
      <div class="gs-form-field">
        <label for="pickup-notice-channel">सूचना कहाँ दिखेगी</label>
        <select id="pickup-notice-channel" class="gs-field">
          <option value="SMS">SMS</option>
          <option value="WHATSAPP">WhatsApp</option>
          <option value="LOCK_SCREEN">लॉक स्क्रीन</option>
        </select>
      </div>
      <form>
        <fieldset disabled>
          <label><input type="checkbox" name="detail" aria-describedby="pickup-notice-sample"> इस जगह पिकअप तैयार होने की स्थिति दिखाएँ</label>
          <button class="gs-action primary" type="submit">इस जगह का चुनाव सहेजें</button>
        </fieldset>
      </form>
      <h2>बाहर दिखने वाला नमूना</h2>
      <p id="pickup-notice-sample" data-notice-sample></p>
      <p role="status"></p>
      <p>यह परीक्षण है। कोई संदेश नहीं भेजा जाएगा।</p>
    </section>
  </div>`;
}

export function mountPickupNotice(panel) {
  if (!panel || !pickupNoticeEnabled()) return;
  const channel = panel.querySelector("select");
  const form = panel.querySelector("form");
  const fieldset = form.querySelector("fieldset");
  const detail = form.elements.detail;
  const sample = panel.querySelector("[data-notice-sample]");
  const status = panel.querySelector("[role=status]");
  let current;
  let generation = 0;

  async function refresh(choice) {
    const request = ++generation;
    const args = {p_channel:channel.value,...choice};
    current = null;
    detail.checked = false;
    sample.textContent = "";
    fieldset.disabled = true;
    status.textContent = "परीक्षण सूचना देख रहे हैं।";
    try {
      const result = await callFixtureRpc(flag,"__franchise_pickup_fixture__","preview_my_pickup_notice",args);
      if (!panel.isConnected || request !== generation) return;
      if (result?.channel !== args.p_channel || typeof result.actor_id !== "string" || !result.actor_id ||
          typeof result.share_pickup_ready !== "boolean" || result.sample_text !== sampleFor(result.share_pickup_ready) ||
          (choice && (result.actor_id !== choice.p_expected_actor ||
            result.share_pickup_ready !== choice.p_share_pickup_ready))) {
        throw new Error("Invalid pickup notice preview");
      }
      current = result;
      detail.checked = result.share_pickup_ready;
      sample.textContent = result.sample_text;
      fieldset.disabled = false;
      status.textContent = choice ? "इस जगह का चुनाव सहेजा गया।" : "";
    } catch {
      if (panel.isConnected && request === generation) {
        status.textContent = "परीक्षण सूचना उपलब्ध नहीं है। अपना खाता जाँचें और पेज फिर खोलें।";
      }
    }
  }

  channel.addEventListener("change", () => void refresh());
  detail.addEventListener("change", () => {
    if (!current) return;
    sample.textContent = sampleFor(detail.checked);
    status.textContent = detail.checked === current.share_pickup_ready ? "" : "यह चुनाव अभी सहेजा नहीं गया है।";
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (!current) return;
    void refresh({p_share_pickup_ready:detail.checked,p_expected_revision:current.revision,p_expected_actor:current.actor_id});
  });
  void refresh();
}
