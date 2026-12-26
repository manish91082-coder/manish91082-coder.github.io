import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";
import { createLocalHindiRecognition, localHindiRecognitionAPI } from "./local-hindi-speech.js";

const flag = "gs_pickup_ratings";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const aspects = { PRODUCT: "सामान", PICKUP_SERVICE: "केंद्र की सेवा" };

export function pickupRatingsFixtureEnabled(role, tab) {
  return role === "customer" && tab === "orders" && fixtureEnabled(flag);
}

export function mountPickupRatingsFixture(panel) {
  if (!fixtureEnabled(flag)) return;
  return mountPickupRatings(panel,{rpc:(name,args)=>callFixtureRpc(flag,"__franchise_pickup_fixture__",name,args)});
}

export function mountPickupRatings(panel,{rpc,orderId=null,isCurrent=()=>true}) {
  if(typeof rpc!=="function"||(orderId!==null&&!uuid.test(orderId)))return;
  let disposed=false;
  const live=()=>!disposed&&panel.isConnected&&isCurrent();
  panel.innerHTML = `
    <h3 id="pickup-ratings-heading">पिकअप पर निजी राय</h3>
    <p>सामान और केंद्र की सेवा की राय अलग दर्ज करें। यह परीक्षण रिकॉर्ड सार्वजनिक नहीं होगा।</p>
    ${orderId===null?`<form data-rating-lookup>
      <label>परीक्षण ऑर्डर कोड <input class="gs-field" name="order" required autocomplete="off" maxlength="36"></label>
      <button class="gs-action" type="submit">राय देने के विकल्प देखें</button>
    </form>`:""}
    <label hidden data-rating-selection>सामान <select class="gs-field"></select></label>
    <div data-rating-forms></div>
    <p role="status"></p>`;
  panel.setAttribute("aria-labelledby", "pickup-ratings-heading");
  const lookup = panel.querySelector("[data-rating-lookup]");
  const selection = panel.querySelector("[data-rating-selection]");
  const select = selection.querySelector("select");
  const forms = panel.querySelector("[data-rating-forms]");
  const status = panel.querySelector("[role=status]");
  let current;
  let generation = 0;
  let voiceCapture;

  function clear() {
    cancelVoiceInput();
    current = null;
    selection.hidden = true;
    select.replaceChildren();
    forms.replaceChildren();
  }

  function renderForms() {
    cancelVoiceInput();
    const target = current?.targets.find(item => item.order_line_id === select.value);
    forms.replaceChildren();
    if (!target) return;

    for (const [aspect, label] of Object.entries(aspects)) {
      const key = aspect === "PRODUCT" ? "order_line_id" : "pickup_location_id";
      const saved = current.ratings.find(item => item.aspect === aspect && item[key] === target[key]);
      const form = document.createElement("form");
      form.innerHTML = `<fieldset>
        <legend></legend>
        <label>अंक <select class="gs-field" name="score" required>
          <option value="">1 से 5 चुनें</option>
          ${[1, 2, 3, 4, 5].map(value => `<option value="${value}">${value}</option>`).join("")}
        </select></label>
        <label>लिखित राय (वैकल्पिक) <textarea class="gs-field" name="review" maxlength="1000"></textarea></label>
        <button type="button" class="gs-action" data-rating-voice>हिंदी में बोलकर लिखें</button>
        <label><input type="checkbox" name="confirmed"> मैंने यही लिखित राय मंज़ूर की है।</label>
        <button type="submit" class="gs-action primary">निजी राय दर्ज करें</button>
      </fieldset>`;
      const legend = form.querySelector("legend");
      const name = aspect === "PRODUCT" ? target.product_name : target.pickup_name;
      if (saved) {
        const row = document.createElement("p");
        row.textContent = `${label} · ${name} · ${saved.score}/5${saved.confirmed_text ? ` · ${saved.confirmed_text}` : ""}`;
        forms.append(row);
        continue;
      }
      legend.textContent = `${label} · ${name}`;
      form.elements.review.addEventListener("input", () => { form.elements.confirmed.checked = false; });
      const voiceButton = form.querySelector("[data-rating-voice]");
      voiceButton.addEventListener("click", () => { void dictateReview(form, voiceButton); });
      form.addEventListener("submit", event => {
        event.preventDefault();
        void save(form, target, aspect);
      });
      forms.append(form);
    }
  }

  function cancelVoiceInput() {
    if (!voiceCapture) return;
    const { button, listeners, recognizer } = voiceCapture;
    voiceCapture = null;
    listeners.abort();
    button.textContent = "हिंदी में बोलकर लिखें";
    recognizer?.abort();
  }

  async function dictateReview(form, button) {
    if (voiceCapture?.button === button) {
      cancelVoiceInput();
      status.textContent = "बोलना रद्द हुआ। आप लिखकर राय दे सकते हैं।";
      return;
    }
    cancelVoiceInput();
    const fallback = "इस डिवाइस पर ऑफ़लाइन हिंदी पहचान उपलब्ध नहीं है। आप लिखकर राय दे सकते हैं।";
    const Speech = localHindiRecognitionAPI();
    if (!Speech) {
      status.textContent = fallback;
      form.elements.review.focus();
      return;
    }
    const capture = { button, listeners: new AbortController(), recognizer: null };
    voiceCapture = capture;
    const isCurrent = () => voiceCapture === capture && form.isConnected && live();
    for (const event of ["gramsetu:staging-session-changed", "hashchange", "pagehide"]) {
      window.addEventListener(event, cancelVoiceInput, { signal: capture.listeners.signal });
    }
    button.textContent = "बोलना रद्द करें";
    status.textContent = "ऑफ़लाइन हिंदी पहचान की उपलब्धता देख रहे हैं।";
    const finish = message => {
      if (!isCurrent()) return;
      cancelVoiceInput();
      status.textContent = message;
      form.elements.review.focus();
    };
    try {
      const recognizer = await createLocalHindiRecognition(Speech);
      if (!isCurrent()) return;
      if (!recognizer) {
        finish(fallback);
        return;
      }
      capture.recognizer = recognizer;
      recognizer.onresult = event => {
        if (!isCurrent()) return;
        const result = event.results[event.resultIndex];
        if (!result?.isFinal) return;
        const text = result[0]?.transcript?.trim();
        if (!text) return;
        const review = form.elements.review;
        const draft = [review.value.trimEnd(), text].filter(Boolean).join(" ");
        if (draft.length > review.maxLength) {
          finish("बोली हुई राय जोड़ने के लिए पहले लिखित मसौदा छोटा करें।");
          return;
        }
        review.value = draft;
        form.elements.confirmed.checked = false;
        finish("बोली हुई राय मसौदे में जुड़ी। दर्ज करने से पहले लिखित पाठ की पुष्टि करें।");
      };
      recognizer.onerror = () => finish("बोली हुई राय नहीं ली जा सकी। आप लिखकर राय दे सकते हैं।");
      recognizer.onend = () => finish("बोली हुई राय नहीं मिली। आप लिखकर राय दे सकते हैं।");
      recognizer.start();
      status.textContent = "अब बोलें। राय इसी डिवाइस पर लिखी जाएगी।";
    } catch {
      finish(fallback);
    }
  }

  async function load(order, selectionId, successMessage) {
    if(!live())return;
    const request = ++generation;
    clear();
    status.textContent = "आपके पिकअप की पुष्टि देख रहे हैं।";
    try {
      const result = await rpc("read_my_verified_pickup_rating_panel", {p_order_id:order});
      if (!live() || request !== generation) return;
      if (!result) {
        status.textContent = "इस खाते में राय देने के लिए पूरा पिकअप नहीं मिला।";
        return;
      }
      if (result.order_id !== order || !Array.isArray(result.targets) || !result.targets.length ||
          !result.targets.every(item => uuid.test(item.order_line_id) && uuid.test(item.pickup_location_id) &&
            typeof item.product_name === "string" && typeof item.pickup_name === "string") ||
          !Array.isArray(result.ratings)) throw new Error("Invalid pickup rating panel");

      current = result;
      for (const target of result.targets) {
        select.add(new Option(target.product_name, target.order_line_id));
      }
      if (result.targets.some(target => target.order_line_id === selectionId)) select.value = selectionId;
      selection.hidden = result.targets.length === 1;
      select.disabled = false;
      renderForms();
      status.textContent = successMessage;
    } catch {
      if (live() && request === generation) {
        status.textContent = "पिकअप की राय उपलब्ध नहीं है। अपना खाता जाँचें।";
      }
    }
  }

  async function save(form, target, aspect) {
    if(!live()||!current||form.querySelector("fieldset").disabled)return;
    if (voiceCapture) {
      status.textContent = "पहले बोलना पूरा करें या रद्द करें और लिखित मसौदा देखें।";
      voiceCapture.button.focus();
      return;
    }
    const text = form.elements.review.value.trim();
    if (text && !form.elements.confirmed.checked) {
      status.textContent = "लिखित राय भेजने से पहले उसी लिखे हुए पाठ की पुष्टि करें।";
      form.elements.confirmed.focus();
      return;
    }
    const request = generation;
    const order = current.order_id;
    const fields = forms.querySelectorAll("fieldset");
    fields.forEach(fieldset => { fieldset.disabled = true; });
    select.disabled = true;
    try {
      const saved = await rpc("record_my_verified_pickup_rating", {
        p_order_line_id: target.order_line_id,
        p_aspect: aspect,
        p_score: Number(form.elements.score.value),
        p_text: text || null,
        p_text_confirmed: form.elements.confirmed.checked
      });
      if (!live() || request !== generation) return;
      if (!uuid.test(saved)) throw new Error("Invalid pickup rating receipt");
      await load(order, target.order_line_id, "आपकी निजी राय दर्ज है।");
    } catch {
      if (!live() || request !== generation) return;
      fields.forEach(fieldset => { fieldset.disabled = false; });
      select.disabled = false;
      status.textContent = "राय दर्ज होने की पुष्टि नहीं मिली। पिकअप की जानकारी दोबारा देखें।";
    }
  }

  lookup?.elements.order.addEventListener("input", () => {
    ++generation;
    clear();
    status.textContent = "";
  });
  lookup?.addEventListener("submit", event => {
    event.preventDefault();
    const order = lookup.elements.order.value.trim().toLowerCase();
    if (uuid.test(order)) void load(order, "", "");
    else status.textContent = "पूरा परीक्षण ऑर्डर कोड दर्ज करें।";
  });
  select.addEventListener("change", () => {
    if (voiceCapture) status.textContent = "";
    renderForms();
  });
  if(orderId!==null)void load(orderId,"","");
  return {dispose(){
    disposed=true;
    ++generation;
    clear();
    panel.replaceChildren();
  }};
}
