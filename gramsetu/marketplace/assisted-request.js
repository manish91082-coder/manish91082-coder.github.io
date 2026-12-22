export const requestOptions = {
  supplies: {
    label: "ज़रूरी सामान",
    items: [
      ["school-notebooks", "स्कूल की कॉपियाँ"],
      ["cleaning-brush", "सफ़ाई का ब्रश"],
      ["cloth-bag", "कपड़े का थैला"]
    ]
  },
  rent: {label:"उपकरण का किराया",items:[["handcart-rental","हाथ ठेला"]]},
  quote: {
    label: "मरम्मत का भाव",
    items: [
      ["cycle-repair", "साइकिल की मरम्मत"],
      ["sewing-machine-repair", "सिलाई मशीन की मरम्मत"]
    ]
  }
};

export function mountAssistedRequest(host, district, { districts, initialKind } = {}) {
  host.classList.add("gs-card", "gs-assisted-request");
  host.dataset.district = district;
  host.innerHTML = `
    <h3>गाँव साथी अनुरोध का मसौदा</h3>
    <p class="gs-form-note">नीचे दिए उदाहरण समीक्षा के लिए हैं। इससे सामान, भाव या सेवा की उपलब्धता तय नहीं होती।</p>
    <form data-gs-assisted-request-form novalidate>
      <div class="gs-form-grid">
        ${districts ? `<div class="gs-form-field">
          <label for="gs-assisted-district">अपना जिला चुनें</label>
          <select id="gs-assisted-district" name="districtChoice" required></select>
        </div>
        <div class="gs-form-field">
          <label for="gs-assisted-needed-date">किस तारीख को चाहिए</label>
          <input id="gs-assisted-needed-date" name="neededDate" type="date" required>
        </div>` : ""}
        <div class="gs-form-field">
          <label for="gs-assisted-kind">अनुरोध का प्रकार</label>
          <select id="gs-assisted-kind" name="kind" required></select>
        </div>
        <div class="gs-form-field">
          <label for="gs-assisted-item">सामान या सेवा</label>
          <select id="gs-assisted-item" name="item" required disabled></select>
        </div>
        <div class="gs-form-field" data-gs-assisted-quantity hidden>
          <label for="gs-assisted-quantity">कितनी इकाइयाँ चाहिए</label>
          <input id="gs-assisted-quantity" name="quantity" type="number" inputmode="numeric" min="1" step="1" disabled>
        </div>
      </div>
      <p id="gs-assisted-error" role="alert" data-gs-assisted-error hidden></p>
      <div class="gs-action-row">
        <button class="gs-action primary" type="submit">मसौदा देखें</button>
      </div>
    </form>
    <section aria-labelledby="gs-assisted-review-title" data-gs-assisted-review hidden>
      <h4 id="gs-assisted-review-title" tabindex="-1">मसौदे की समीक्षा</h4>
      <dl>
        <dt>चुना जिला</dt><dd data-gs-assisted-district></dd>
        ${districts ? '<dt>माँगी तारीख</dt><dd data-gs-assisted-date></dd>' : ""}
        <dt>अनुरोध</dt><dd data-gs-assisted-summary></dd>
        <dt>केंद्र की पात्रता</dt><dd>चुने जिले में स्वीकृत केंद्र की जाँच बाकी है।</dd>
      </dl>
      <p class="gs-form-note">अनुरोध भेजा नहीं गया है। पेज छोड़ने पर मसौदा मिट जाएगा।</p>
      <div class="gs-action-row">
        <button class="gs-action primary" type="button" data-action="assisted-request-edit">बदलें</button>
        <button class="gs-action" type="button" data-action="assisted-request-discard">मसौदा हटाएँ</button>
      </div>
    </section>
    <p role="status" data-gs-assisted-status></p>`;

  const form = host.querySelector("form");
  const kind = form.elements.namedItem("kind");
  const item = form.elements.namedItem("item");
  const quantity = form.elements.namedItem("quantity");
  const districtChoice = form.elements.namedItem("districtChoice");
  const neededDate = form.elements.namedItem("neededDate");
  const quantityField = host.querySelector("[data-gs-assisted-quantity]");
  const error = host.querySelector("[data-gs-assisted-error]");
  const review = host.querySelector("[data-gs-assisted-review]");
  const status = host.querySelector("[data-gs-assisted-status]");
  const currentOptions = () => Object.hasOwn(requestOptions, kind.value) ? requestOptions[kind.value] : null;

  function focusDraftStep(element) {
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
  }

  kind.add(new Option("चुनें", ""));
  for (const [code, option] of Object.entries(requestOptions)) {
    kind.add(new Option(option.label, code));
  }
  if (districtChoice) {
    districtChoice.add(new Option("जिला चुनें", ""));
    for (const name of districts) districtChoice.add(new Option(name, name));
    if (Object.hasOwn(requestOptions, initialKind)) kind.value = initialKind;
  }

  function clearDraftError() {
    const field = form.querySelector('[aria-invalid="true"]');
    field?.removeAttribute("aria-invalid");
    field?.removeAttribute("aria-describedby");
    error.hidden = true;
    error.textContent = "";
  }

  function showDraftError(field, message) {
    field.setAttribute("aria-invalid", "true");
    field.setAttribute("aria-describedby", error.id);
    error.textContent = message;
    error.hidden = false;
    focusDraftStep(field);
  }

  function updateItems() {
    const options = currentOptions();
    item.replaceChildren(new Option("चुनें", ""));
    for (const [code, label] of options?.items || []) item.add(new Option(label, code));
    item.disabled = !options;
    quantityField.hidden = kind.value !== "supplies";
    quantity.disabled = quantityField.hidden;
    quantity.required = !quantity.disabled;
    quantity.value = "";
    clearDraftError();
    status.textContent = "";
  }

  updateItems();
  kind.addEventListener("change", updateItems);
  form.addEventListener("input", event => {
    if (event.target.getAttribute("aria-invalid") === "true") clearDraftError();
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    const options = currentOptions();
    const selected = options?.items.find(([code]) => code === item.value);
    const count = quantity.valueAsNumber;
    const hasQuantity = kind.value === "supplies";
    clearDraftError();
    if (districtChoice && !districts.includes(districtChoice.value)) {
      showDraftError(districtChoice, "अनुरोध के लिए अपना जिला चुनें।");
      return;
    }
    if (neededDate && !neededDate.validity.valid) {
      showDraftError(neededDate, "बताएँ कि किस तारीख को चाहिए।");
      return;
    }
    if (!options) {
      showDraftError(kind, "अनुरोध का प्रकार चुनें।");
      return;
    }
    if (!selected) {
      showDraftError(item, "सूची से सामान या सेवा चुनें।");
      return;
    }
    if (hasQuantity && (!Number.isSafeInteger(count) || count < 1)) {
      showDraftError(quantity, "कम से कम 1 इकाई की पूरी संख्या भरें।");
      return;
    }

    host.querySelector("[data-gs-assisted-district]").textContent = districtChoice?.value || district;
    if (neededDate) {
      host.querySelector("[data-gs-assisted-date]").textContent = neededDate.valueAsDate.toLocaleDateString("hi-IN", {
        day: "numeric", month: "long", year: "numeric", timeZone: "UTC"
      });
    }
    host.querySelector("[data-gs-assisted-summary]").textContent =
      hasQuantity ? `${selected[1]} · ${count.toLocaleString("hi-IN")} इकाई` :
        `${selected[1]} का ${kind.value === "rent" ? "किराया" : "भाव"}`;
    form.hidden = true;
    review.hidden = false;
    focusDraftStep(review.querySelector("h4"));
  });

  host.querySelector('[data-action="assisted-request-edit"]').addEventListener("click", () => {
    review.hidden = true;
    form.hidden = false;
    focusDraftStep(kind);
  });
  host.querySelector('[data-action="assisted-request-discard"]').addEventListener("click", () => {
    review.hidden = true;
    form.reset();
    updateItems();
    host.querySelector("[data-gs-assisted-summary]").textContent = "";
    host.querySelector("[data-gs-assisted-district]").textContent = "";
    if (neededDate) host.querySelector("[data-gs-assisted-date]").textContent = "";
    form.hidden = false;
    status.textContent = "मसौदा हटा दिया गया।";
    focusDraftStep(kind);
  });
}
