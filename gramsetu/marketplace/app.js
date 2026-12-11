let categories = [];
let districts = [];
let products = [];
const state = { category: "all", district: "all", query: "", limit: 24 };
const $ = id => document.getElementById(id);
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[c]));

const categoryIcons = {
  "local-food":"🍬","grains":"🌾","pulses":"🫘","flours":"🥣","spices":"🌶️",
  "pantry":"🍯","produce":"🍊","dairy":"🥛","gobar":"🌱","gomutra":"🌿",
  "panchagavya":"🪴","biogas":"♻️","homecare":"🧼","crafts":"🏺","textiles":"🧵","women":"👩🏽‍🌾"
};
function categoryIcon(group) { return categoryIcons[group] || "🏡"; }
function productIcon(product) {
  const group = product.category_group || "";
  const kind = product.kind || "";
  if (group === "local-food" || group === "pantry") return "🍯";
  if (group === "grains" || group === "pulses" || group === "flours") return "🌾";
  if (group === "spices") return "🌶️";
  if (group === "produce") return "🍊";
  if (group === "dairy") return "🥛";
  if (group === "crafts" || group === "textiles") return "🧵";
  if (group === "gobar" || group === "gomutra" || group === "panchagavya" || group === "biogas") return "🌿";
  if (group === "homecare") return "🧼";
  if (kind === "craft") return "🏺";
  return "🌱";
}

function initCategories() {
  $("categoryGrid").innerHTML = categories.map(c =>
    '<button class="category-card" type="button" data-category="' + esc(c.id) + '">' +
      '<span class="category-icon">' + categoryIcon(c.group) + '</span>' +
      '<span><b>' + esc(c.title) + '</b><small>' + esc(c.subtitle || "") + '</small></span>' +
    '</button>'
  ).join("");
}
function initDistricts() {
  const options = districts.map(d => '<option value="' + esc(d) + '">' + esc(d) + '</option>').join("");
  $("districtFilter").insertAdjacentHTML("beforeend", options);
  $("districtJump").insertAdjacentHTML("beforeend", options);
  $("districtCount").textContent = String(districts.length);
}

function filteredProducts() {
  const q = state.query.toLocaleLowerCase("hi");
  return products.filter(p => {
    const categoryOk = state.category === "all" || p.category_group === state.category;
    const districtOk = state.district === "all" || p.district === state.district;
    const searchable = [
      p.name,p.district,p.id,p.kind,p.category,p.category_group,p.record_type,
      p.description,p.source_name,p.evidence_note
    ].join(" ").toLocaleLowerCase("hi");
    return categoryOk && districtOk && (!q || searchable.includes(q));
  });
}

function renderProducts() {
  const rows = filteredProducts();
  const visible = rows.slice(0, state.limit);
  $("resultSummary").textContent =
    rows.length.toLocaleString("en-IN") + " catalogue references · " +
    products.length.toLocaleString("en-IN") + " total seed records · बिक्री के लिए सत्यापन बाकी";
  $("activeFilters").textContent =
    (state.category === "all" ? "सभी श्रेणियाँ" : (categories.find(c => c.group === state.category)?.title || state.category)) +
    " · " + (state.district === "all" ? "सभी जिले" : state.district) +
    (state.query ? " · “" + state.query + "”" : "");
  $("clearFilters").hidden = state.category === "all" && state.district === "all" && !state.query;
  $("loadMore").hidden = visible.length >= rows.length;
  $("loadMore").textContent = "अगले " + Math.min(24, rows.length - visible.length) + " उत्पाद संदर्भ देखें";

  if (!rows.length) {
    $("productGrid").innerHTML =
      '<div class="empty-state">इस फ़िल्टर में कोई catalogue reference नहीं मिला। इसका अर्थ यह नहीं कि इस जिले या श्रेणी में उत्पादक उपलब्ध नहीं हैं।</div>';
    return;
  }

  $("productGrid").innerHTML = visible.map(p =>
    '<article class="product-card">' +
      '<div class="product-art"><span aria-hidden="true">' + productIcon(p) + '</span><small>कैटलॉग संदर्भ</small></div>' +
      '<div class="product-body">' +
        '<div class="product-meta"><span>' + esc(p.id) + '</span><span>' + esc(p.district) + '</span></div>' +
        '<h4>' + esc(p.name) + '</h4>' +
        '<span class="product-status"><i></i>' + (p.seller_verified ? 'लिस्टिंग की समीक्षा आवश्यक' : 'विक्रेता सत्यापन लंबित') + '</span>' +
        '<p>' + esc(p.record_type || p.category || "Product reference") + '. लाइव विक्रेता, कीमत और स्टॉक की पुष्टि नहीं है।</p>' +
        '<div class="product-footer"><span>कीमत / उपलब्धता लंबित</span><button type="button" class="detail-button" data-product="' + esc(p.id) + '">विवरण देखें</button></div>' +
      '</div>' +
    '</article>'
  ).join("");
}

function setCategory(id) {
  if (id === "women") {
    $("producers").scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  state.category = state.category === id ? "all" : id;
  state.limit = 24;
  document.querySelectorAll(".category-card").forEach(el =>
    el.classList.toggle("selected", el.dataset.category === state.category)
  );
  renderProducts();
  $("shop").scrollIntoView({ behavior: "smooth", block: "start" });
}

function openProduct(id) {
  const p = products.find(x => x.id === id);
  if (!p) return;
  $("dialogTitle").textContent = p.name;
  const sourceLink = p.source_url
    ? '<a href="' + esc(p.source_url) + '" target="_blank" rel="noopener noreferrer">स्रोत खोलें ↗</a>'
    : "इस रिकॉर्ड में स्रोत लिंक उपलब्ध नहीं";
  const mediaNote = p.image_evidence?.visual_scope
    ? '<p class="dialog-description"><b>छवि स्थिति:</b> ' + esc(p.image_evidence.visual_scope) + '</p>'
    : "";
  const evidence = p.evidence_note
    ? '<p class="dialog-description"><b>स्रोत टिप्पणी:</b> ' + esc(p.evidence_note) + '</p>'
    : "";
  $("dialogContent").innerHTML =
    '<div class="dialog-details">' +
      '<div class="detail-cell"><small>कैटलॉग ID</small><b>' + esc(p.id) + '</b></div>' +
      '<div class="detail-cell"><small>जिला / स्रोत क्षेत्र</small><b>' + esc(p.district) + '</b></div>' +
      '<div class="detail-cell"><small>रिकॉर्ड प्रकार</small><b>' + esc(p.record_type || "Not specified") + '</b></div>' +
      '<div class="detail-cell"><small>विक्रेता सत्यापन</small><b>' + (p.seller_verified ? "अलग listing review आवश्यक" : "सत्यापित नहीं") + '</b></div>' +
      '<div class="detail-cell"><small>कीमत स्थिति</small><b>' + esc(p.price_status || "उपलब्ध नहीं") + '</b></div>' +
      '<div class="detail-cell"><small>लिस्टिंग स्थिति</small><b>' + esc(p.listing_status || "सत्यापन लंबित") + '</b></div>' +
    '</div>' +
    '<p class="dialog-description">' + esc(p.description || "इस catalogue reference का विवरण उपलब्ध नहीं है।") + '</p>' +
    '<p class="dialog-description"><b>उत्पत्ति / प्रमाण श्रेणी:</b> ' + esc(p.proof || "प्रमाण उपलब्ध नहीं") + '</p>' +
    (p.source_name ? '<p class="dialog-description"><b>स्रोत:</b> ' + esc(p.source_name) + ' · ' + sourceLink + '</p>' : '<p class="dialog-description">' + sourceLink + '</p>') +
    evidence + mediaNote +
    (p.market_status ? '<p class="dialog-description"><b>बाज़ार स्थिति:</b> ' + esc(p.market_status) + '</p>' : "");
  $("productDialog").showModal();
}

function onDistrictJump() {
  const d = $("districtJump").value;
  if (!d) {
    $("districtResult").textContent = "जिला चुनने पर उपलब्ध कैटलॉग संदर्भ दिखेंगे।";
    return;
  }
  state.district = d;
  state.limit = 24;
  $("districtFilter").value = d;
  renderProducts();
  const matches = products.filter(p => p.district === d);
  $("districtResult").textContent = matches.length
    ? matches.length + " exact district-labelled catalogue references · seller verification pending"
    : "इस seed में " + d + " के नाम से कोई exact district-labelled reference नहीं है। इससे वास्तविक उत्पादकों की अनुपलब्धता सिद्ध नहीं होती।";
  $("shop").scrollIntoView({ behavior: "smooth", block: "start" });
}
function clearFilters() {
  state.category = "all";
  state.district = "all";
  state.query = "";
  state.limit = 24;
  $("searchInput").value = "";
  $("districtFilter").value = "all";
  $("districtJump").value = "";
  document.querySelectorAll(".category-card").forEach(el => el.classList.remove("selected"));
  $("districtResult").textContent = "जिला चुनने पर उपलब्ध कैटलॉग संदर्भ दिखेंगे।";
  renderProducts();
}

async function loadCatalogue() {
  $("resultSummary").textContent = "v0.5 catalogue लोड हो रहा है…";
  try {
    const response = await fetch("./catalogue-v0.5.json", { cache: "no-cache" });
    if (!response.ok) throw new Error("Catalogue request failed: " + response.status);
    const catalogue = await response.json();
    if (!Array.isArray(catalogue.records) || catalogue.records.length !== catalogue.record_count ||
        catalogue.records.length !== 1197 || !Array.isArray(catalogue.categories) ||
        catalogue.categories.length !== 16 || !Array.isArray(catalogue.district_directory) ||
        catalogue.district_directory.length !== 55) {
      throw new Error("Catalogue integrity check failed");
    }
    products = catalogue.records;
    categories = catalogue.categories;
    districts = catalogue.district_directory.map(x => x.district).sort((a,b) => a.localeCompare(b));
    initCategories();
    initDistricts();
    renderProducts();
    $("districtResult").textContent =
      "District directory v" + catalogue.version + " · " + districts.length + " source-listed districts. Seller presence and fulfilment are not implied.";
  } catch (error) {
    $("resultSummary").textContent = "Catalogue लोड नहीं हुआ। कृपया बाद में पुनः प्रयास करें।";
    $("productGrid").innerHTML =
      '<div class="empty-state">Catalogue data अभी उपलब्ध नहीं है। इस कारण कोई product या price अनुमान से नहीं दिखाया जा रहा।</div>';
    console.error(error);
  }
}

async function init() {
  $("categoryGrid").addEventListener("click", e => {
    const b = e.target.closest("[data-category]");
    if (b) setCategory(b.dataset.category);
  });
  $("productGrid").addEventListener("click", e => {
    const b = e.target.closest("[data-product]");
    if (b) openProduct(b.dataset.product);
  });
  $("searchInput").addEventListener("input", e => {
    state.query = e.target.value.trim();
    state.limit = 24;
    renderProducts();
  });
  $("districtFilter").addEventListener("change", e => {
    state.district = e.target.value;
    state.limit = 24;
    $("districtJump").value = state.district === "all" ? "" : state.district;
    renderProducts();
  });
  $("districtJump").addEventListener("change", onDistrictJump);
  $("clearFilters").addEventListener("click", clearFilters);
  $("loadMore").addEventListener("click", () => {
    state.limit += 24;
    renderProducts();
  });
  $("closeDialog").addEventListener("click", () => $("productDialog").close());
  $("productDialog").addEventListener("click", e => {
    if (e.target === $("productDialog")) $("productDialog").close();
  });
  $("menuToggle").addEventListener("click", () => {
    const nav = $("mobileNav");
    const open = nav.hidden;
    nav.hidden = !open;
    $("menuToggle").setAttribute("aria-expanded", String(open));
  });
  $("mobileNav").addEventListener("click", e => {
    if (e.target.closest("a")) {
      $("mobileNav").hidden = true;
      $("menuToggle").setAttribute("aria-expanded", "false");
    }
  });
  await loadCatalogue();
}
init();
