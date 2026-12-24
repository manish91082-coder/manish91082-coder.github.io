import {cityPosReviewEnabled,mountCityPosReview} from "./city-pos-review.js";
import { cityInboundFixtureEnabled, mountCityInboundFixture } from "./city-inbound-fixture.js";
import { cityVariantEvidenceFixtureEnabled, mountCityVariantEvidenceFixture } from "./city-variant-evidence-fixture.js";
import { cityVariantFixtureEnabled, mountCityVariantFixture } from "./city-variant-fixture.js";
import { cityPosFixtureEnabled, mountCityPosFixture } from "./city-pos-fixture.js";
import { renderP0IntakeQueue } from "./p0-intake-queue.js";
import { renderP0RoleIntake } from "./p0-role-intake.js";
import { codShiftFixtureEnabled, mountCodShiftFixture } from "./cod-shift-fixture.js";
import { pickupOperationsFixtureEnabled, mountPickupOperationsFixture } from "./pickup-operations-fixture.js";
import { pickupFinanceFixtureEnabled, mountPickupFinanceFixture } from "./pickup-finance-fixture.js";
import { franchiseReturnWorkFixtureEnabled, mountFranchiseReturnWorkFixture } from "./franchise-return-work-fixture.js";
import { franchiseOrdersFixtureEnabled, mountFranchiseOrdersFixture } from "./franchise-orders-fixture.js";
import { pickupRatingsFixtureEnabled, mountPickupRatingsFixture } from "./pickup-ratings-fixture.js";
import { franchisePickupFixtureEnabled, mountFranchisePickupFixture } from "./franchise-pickup-fixture.js";
import { gaonLifecycleFixtureEnabled, mountGaonLifecycleFixture } from "./gaon-lifecycle-fixture.js";
import { catalogueReady } from "./app.js";
import { gaonCollectiveQuotesEnabled, mountGaonCollectiveQuotes } from "./gaon-collective-quotes.js";
import { mountAssistedRequest } from "./assisted-request.js";
import { assistedIntakeFixtureEnabled, mountAssistedIntakeFixture } from "./assisted-intake-fixture.js";
import { returnCustodyFixtureEnabled, mountReturnCustodyFixture } from "./return-custody-fixture.js";
import { supportTriageFixtureEnabled, mountSupportTriageFixture } from "./support-triage-fixture.js";
import { transferReconciliationFixtureEnabled, mountTransferReconciliationFixture } from "./transfer-reconciliation-fixture.js";
import { listingQueueFixtureEnabled, mountListingQueueFixture } from "./listing-queue-fixture.js";
import { wholesaleRfqFixtureEnabled, mountWholesaleRfqFixture } from "./wholesale-rfq-fixture.js";
import { renderRegistrationWizard, initRegistrationInteractions, setMpAdministrativeMaster, initializeRegistrationDefaults,
  isRegistrationDraftMode, stagingDraftUserId, renderProductSpecificationsAssist } from "./registrations.js";
import { isBackendStagingEnabled, isHostedMarketplaceEnabled, listMyRegistrationIntakes, listPublicDiscoveryCatalogue, listRegistrationReviewQueueStaging, reviewRegistrationStaging } from "./backend.js";
import { readWithLocalHindiVoice } from "./local-hindi-speech.js";

(function () {
  "use strict";

  function legacyStagingEnabled() {
    return !window.__gsRichCityShell && isBackendStagingEnabled() && !isHostedMarketplaceEnabled();
  }

  var root = document.getElementById("app-root");
  var richCity = window.__gsRichCityShell || null;
  var state = { catalogue: null, mpMaster: null, mediaManifest: null, productImageManifest: null, productImageBySku: Object.create(null), images: [], legacyImages: [], v26Images: [], v26AggregationExceptions: [], catalogueImageIndex: null, catalogueImageBySku: Object.create(null), dataWarnings: [], legacyVisibleCount: 48, scheduled: false, toastTimer: null, crossRoleJourneyLoaded: false, crossRoleJourney: null, customerCart: null, activeProductDraftId: null, producerSourceQuery: "", producerSourceLimit: 48, producerSourceMatchCount: 0, stagingApplications: [], stagingApplicationsUserId: "", stagingApplicationsLoading: false, stagingApplicationsLoaded: false, stagingApplicationsError: "", stagingApplicationsRequestToken: 0, stagingReviewQueue: [], stagingReviewUserId: "", stagingReviewLoading: false, stagingReviewLoaded: false, stagingReviewError: "", stagingReviewDiagnostic: null, stagingReviewRequestToken: 0, stagingReviewBusyId: "" };
  document.addEventListener("gramsetu:catalogue-ready", function (event) {
    var catalogue = event.detail && event.detail.catalogue;
    if (catalogue && Array.isArray(catalogue.records)) {
      state.catalogue = catalogue;
      scheduleRender();
    }
  });
  var regionByDistrict = {
    "Agar Malwa":"मालवा","Dewas":"मालवा","Dhar":"मालवा","Indore":"मालवा","Jhabua":"मालवा","Mandsaur":"मालवा","Neemuch":"मालवा","Ratlam":"मालवा","Shajapur":"मालवा","Ujjain":"मालवा",
    "Barwani":"निमाड़","Burhanpur":"निमाड़","Khargone":"निमाड़","Khandwa":"निमाड़",
    "Chhatarpur":"बुंदेलखंड","Damoh":"बुंदेलखंड","Datia":"बुंदेलखंड","Niwari":"बुंदेलखंड","Panna":"बुंदेलखंड","Sagar":"बुंदेलखंड","Tikamgarh":"बुंदेलखंड",
    "Rewa":"बघेलखंड","Satna":"बघेलखंड","Sidhi":"बघेलखंड","Singrauli":"बघेलखंड","Maihar":"बघेलखंड","Mauganj":"बघेलखंड","Anuppur":"बघेलखंड","Shahdol":"बघेलखंड","Umaria":"बघेलखंड",
    "Jabalpur":"महाकौशल","Mandla":"महाकौशल","Dindori":"महाकौशल","Balaghat":"महाकौशल","Seoni":"महाकौशल","Chhindwara":"महाकौशल","Narsingpur":"महाकौशल","Katni":"महाकौशल",
    "Bhind":"चंबल","Morena":"चंबल","Gwalior":"चंबल","Shivpuri":"चंबल","Guna":"चंबल","Ashoknagar":"चंबल","Sheopur":"चंबल",
    "Bhopal":"मध्य क्षेत्र","Raisen":"मध्य क्षेत्र","Rajgarh":"मध्य क्षेत्र","Sehore":"मध्य क्षेत्र","Vidisha":"मध्य क्षेत्र",
    "Betul":"सतपुड़ा","Pandhurna":"सतपुड़ा","Harda":"नर्मदा","Narmadapuram":"नर्मदा"
  };

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch];
    });
  }
  function number(value) { return Number(value || 0).toLocaleString("en-IN"); }
  function hashPath() { return decodeURIComponent((location.hash || "#/").replace(/^#\/?/, "").split("?")[0]); }
  function selectedDistrict() {
    var candidate = "Ujjain";
    try { candidate = localStorage.getItem("gs-district") || "Ujjain"; } catch (e) {}
    return state.mpMaster && !mpDistrictRecord(candidate) ? "Ujjain" : candidate;
  }
  function districts() {
    if (state.mpMaster && Array.isArray(state.mpMaster.districts)) return state.mpMaster.districts.map(function (x) { return x.ui_name; }).filter(Boolean).sort();
    if (!state.catalogue || !Array.isArray(state.catalogue.district_directory)) return ["Ujjain"];
    return state.catalogue.district_directory.map(function (x) { return typeof x === "string" ? x : x.district; }).filter(Boolean).sort();
  }
  function districtOptions(value) {
    var selected = value || selectedDistrict();
    return districts().map(function (d) {
      return '<option value="' + esc(d) + '"' + (d === selected ? " selected" : "") + '>' + esc(d) + '</option>';
    }).join("");
  }

  function mpDistrictRecord(name) {
    if (!state.mpMaster) return null;
    return state.mpMaster.districts.find(function (x) { return x.ui_name === name || x.name === name; }) || null;
  }
  function mpChildRecords(level, name) {
    var district = mpDistrictRecord(name || selectedDistrict());
    if (!district || !state.mpMaster) return [];
    return (state.mpMaster[level] || []).filter(function (x) { return x.district_code === district.code; })
      .sort(function (a,b) { return a.name.localeCompare(b.name, "en"); });
  }
  function mpSelectOptions(items, selected, placeholder) {
    return '<option value="">' + esc(placeholder || "चुनें") + '</option>' + items.map(function (x) {
      return '<option value="' + esc(x.name) + '"' + (x.name === selected ? " selected" : "") + ' data-lgd-code="' + esc(x.code) + '">' + esc(x.name) + '</option>';
    }).join("");
  }
  function mpDistrictSelect(label, name, value, required, role) {
    var selected = value && mpDistrictRecord(value) ? value : (mpDistrictRecord(selectedDistrict()) ? selectedDistrict() : "Ujjain");
    var options = districts().map(function (x) { return '<option value="' + esc(x) + '"' + (x === selected ? " selected" : "") + '>' + esc(x) + '</option>'; }).join("");
    return '<div class="gs-mp-field"><label>' + esc(label) + (required ? ' <span aria-hidden="true">*</span>' : '') + '</label><select class="gs-field" name="' + esc(name) + '" data-gs-mp-district="true" data-role-district="' + esc(role || "") + '" aria-label="' + esc(label) + '"' + (required ? " required" : "") + '><option value="">जिला चुनें</option>' + options + '</select></div>';
  }
  function mpChildSelect(label, name, level, parent, districtName, selected, required) {
    var items = mpChildRecords(level, districtName || selectedDistrict());
    var value = items.some(function (x) { return x.name === selected; }) ? selected : "";
    var placeholder = level === "blocks" ? "विकासखंड / ब्लॉक चुनें" : "तहसील / उप-जिला चुनें";
    return '<div class="gs-mp-field"><label>' + esc(label) + (required ? ' <span aria-hidden="true">*</span>' : '') + '</label><select class="gs-field" name="' + esc(name) + '" data-gs-mp-child="' + esc(level) + '" data-gs-mp-parent="' + esc(parent) + '" aria-label="' + esc(label) + '"' + (required ? " required" : "") + '>' + mpSelectOptions(items, value, placeholder) + '</select></div>';
  }
  function refreshMpDependentSelectors(root, parentName) {
    if (!root || !state.mpMaster) return;
    var parent = root.querySelector('[name="' + parentName + '"]');
    if (!parent) return;
    var districtName = parent.value || "Ujjain";
    root.querySelectorAll('[data-gs-mp-parent="' + parentName + '"]').forEach(function (select) {
      var oldValue = select.value, level = select.getAttribute("data-gs-mp-child");
      var label = level === "blocks" ? "विकासखंड / ब्लॉक चुनें" : "तहसील / उप-जिला चुनें";
      var items = mpChildRecords(level, districtName);
      select.innerHTML = mpSelectOptions(items, "", label);
      if (items.some(function (x) { return x.name === oldValue; })) select.value = oldValue;
    });
  }
  function initializeMpSelectors(root) {
    if (!root || !state.mpMaster) return;
    root.querySelectorAll("[data-gs-mp-district]").forEach(function (select) {
      if (!select.value || !mpDistrictRecord(select.value)) select.value = "Ujjain";
      var host = select.closest("[data-gs-mp-scope]") || select.closest("form") || root;
      refreshMpDependentSelectors(host, select.name);
    });
    initializeRegistrationDefaults(root);
  }
  function mpScopeSelector(district, title, includeBlock, includeSubdistrict, role, selectedBlock, selectedSubdistrict) {
    if (!state.mpMaster) return '<div class="gs-mp-scope" data-testid="mp-geography-scope"><b>' + esc(title) + '</b><p>प्रशासनिक master data लोड हो रहा है।</p></div>';
    var html = '<section class="gs-mp-scope" data-gs-mp-scope><div class="gs-mp-scope-head"><div><p class="gs-kicker">MP ADMINISTRATIVE DIRECTORY</p><h3>' + esc(title) + '</h3></div><span class="gs-pill info">REFERENCE ONLY</span></div><div class="gs-mp-scope-fields">';
    html += mpDistrictSelect("जिला", "district", district, true, role);
    if (includeBlock) html += mpChildSelect("विकासखंड / ब्लॉक", "block", "blocks", "district", district, selectedBlock || "", false);
    if (includeSubdistrict) html += mpChildSelect("तहसील / उप-जिला", "subdistrict", "subdistricts", "district", district, selectedSubdistrict || "", false);
    html += '</div><p class="gs-mp-note">यह LGD प्रशासनिक directory है। चयन से franchise allocation, serviceability, producer verification या product origin प्रमाणित नहीं होता।</p></section>';
    return html;
  }
  function mpMasterDetail(districtName) {
    if (!state.mpMaster) return '<p class="gs-muted">MP master data उपलब्ध नहीं।</p>';
    var district = mpDistrictRecord(districtName || "Ujjain") || mpDistrictRecord("Ujjain");
    if (!district) return '<p class="gs-muted">District reference नहीं मिला।</p>';
    var blocks = mpChildRecords("blocks", district.ui_name), subs = mpChildRecords("subdistricts", district.ui_name);
    return '<div class="gs-mp-master-detail"><div class="gs-mp-detail-head"><div><b>' + esc(district.ui_name) + '</b><small>LGD district code: ' + esc(district.code) + '</small></div><div><span>' + blocks.length + ' विकासखंड</span><span>' + subs.length + ' तहसील</span></div></div><div class="gs-mp-detail-columns"><section><h4>विकासखंड / Blocks</h4><ul tabindex="0" aria-label="विकासखंड / Blocks in ' + esc(district.ui_name) + '">' + blocks.map(function (x) { return '<li><span>' + esc(x.name) + '</span><small>LGD ' + esc(x.code) + '</small></li>'; }).join("") + '</ul></section><section><h4>तहसील / Sub-districts</h4><ul tabindex="0" aria-label="तहसील / Sub-districts in ' + esc(district.ui_name) + '">' + subs.map(function (x) { return '<li><span>' + esc(x.name) + '</span><small>LGD ' + esc(x.code) + '</small></li>'; }).join("") + '</ul></section></div></div>';
  }
  function mpMasterPanel(districtName) {
    if (!state.mpMaster) return '<section class="gs-card" data-testid="mp-admin-master"><h3>MP Administrative Master</h3><p>Master data अभी उपलब्ध नहीं है।</p></section>';
    var master = state.mpMaster, selected = mpDistrictRecord(districtName || selectedDistrict()) || mpDistrictRecord("Ujjain");
    var rows = master.districts.slice().sort(function (a,b) { return a.ui_name.localeCompare(b.ui_name, "en"); }).map(function (x) {
      return '<tr data-gs-mp-master-row data-search="' + esc(x.ui_name.toLowerCase()) + '"><td><b>' + esc(x.ui_name) + '</b><small class="gs-mp-code">LGD ' + esc(x.code) + '</small></td><td>' + x.block_count + '</td><td>' + x.subdistrict_count + '</td><td><button class="gs-action ghost" type="button" data-gs-mp-master-pick="' + esc(x.ui_name) + '">देखें</button></td></tr>';
    }).join("");
    var districtOptionsHtml = master.districts.slice().sort(function (a,b) { return a.ui_name.localeCompare(b.ui_name, "en"); }).map(function (x) {
      return '<option value="' + esc(x.ui_name) + '"' + (x.ui_name === selected.ui_name ? " selected" : "") + '>' + esc(x.ui_name) + '</option>';
    }).join("");
    return '<section class="gs-card gs-mp-master" data-testid="mp-admin-master"><div class="gs-mp-scope-head"><div><p class="gs-kicker">OWNER / ADMIN CONTROL ROOM</p><h3>मध्य प्रदेश प्रशासनिक Master Directory</h3><p>पूरे राज्य की LGD code-linked district, development-block और tehsil reference directory.</p></div><span class="gs-pill info">LGD · ' + esc(master.snapshot.source_date) + '</span></div><div class="gs-mp-master-metrics"><div><b>' + master.summary.districts + '</b><span>जिले</span></div><div><b>' + master.summary.blocks + '</b><span>विकासखंड / ब्लॉक</span></div><div><b>' + master.summary.subdistricts + '</b><span>तहसील / उप-जिला</span></div></div><div class="gs-toolbar gs-mp-master-toolbar"><input type="search" class="gs-field" data-gs-mp-master-search placeholder="जिला खोजें…" aria-label="MP district directory search"><select class="gs-field" data-gs-mp-master-district aria-label="विस्तृत district चुनें">' + districtOptionsHtml + '</select></div><div class="gs-mp-master-layout"><div class="gs-table-wrap"><table class="gs-table gs-mp-directory-table"><thead><tr><th>जिला</th><th>ब्लॉक</th><th>तहसील</th><th>विवरण</th></tr></thead><tbody>' + rows + '</tbody></table></div><div data-gs-mp-master-detail>' + mpMasterDetail(selected.ui_name) + '</div></div><p class="gs-mp-note">Source: ' + esc(master.snapshot.source) + ' · snapshot ' + esc(master.snapshot.source_date) + ' · <a href="' + esc(master.snapshot.authority_url) + '" target="_blank" rel="noopener">Official LGD</a> · <a href="' + esc(master.snapshot.mirror_url) + '" target="_blank" rel="noopener">Open data mirror</a>. Development block और sub-district अलग प्रशासनिक स्तर हैं।</p></section>';
  }

  function chip(label, kind) {
    return '<span class="gs-pill ' + (kind || "") + '">' + esc(label) + '</span>';
  }
  function action(label, key, style, extra) {
    return '<button type="button" class="gs-action ' + (style || "") + '" data-gs-action="' + esc(key) + '" ' + (extra || "") + '>' + label + '</button>';
  }
  function link(label, href, style) {
    return '<a class="gs-action ' + (style || "") + '" href="' + esc(href) + '">' + label + '</a>';
  }
  function metric(label, value, note, icon) {
    return '<div class="gs-card"><div class="gs-metric"><div><small>' + esc(label) + '</small><strong>' + esc(value) + '</strong></div><em>' + (icon || "◈") + '</em></div><p>' + esc(note) + '</p></div>';
  }
  function card(title, description, body, klass) {
    return '<section class="gs-card ' + (klass || "") + '"><h3>' + title + '</h3><p>' + description + '</p>' + (body || "") + '</section>';
  }
  function pageHead(kicker, title, desc, right) {
    return '<div class="gs-page-head"><div><p class="gs-kicker">' + esc(kicker) + '</p><h2>' + esc(title) + '</h2><p>' + esc(desc) + '</p></div>' + (right || "") + '</div>';
  }
  function banner(text) {
    return '<div class="gs-experience-banner"><div><strong>पूरा उत्पाद अनुभव · डेमो मोड</strong><p>' + esc(text) + '</p></div><span class="gs-demo-chip">उदाहरण डेटा · कोई लाइव लेन-देन नहीं</span></div>';
  }
  function empty(title, desc, icon) {
    return '<div class="gs-empty"><div style="font-size:27px;margin-bottom:5px">' + (icon || "◌") + '</div><strong>' + esc(title) + '</strong><p>' + esc(desc) + '</p></div>';
  }
  function table(headers, rows) {
    return '<div class="gs-table-wrap"><table class="gs-table"><thead><tr>' + headers.map(function (h) { return "<th>" + h + "</th>"; }).join("") + '</tr></thead><tbody>' + rows.map(function (row) { return "<tr>" + row.map(function (cell) { return "<td>" + cell + "</td>"; }).join("") + "</tr>"; }).join("") + '</tbody></table></div>';
  }
  function checks(items) {
    return '<div class="gs-checklist">' + items.map(function (item, i) {
      return '<div class="gs-check"><span class="gs-check-icon">' + (item.done ? "✓" : String(i + 1).padStart(2, "0")) + '</span><div><b>' + esc(item.title) + '</b><small>' + esc(item.note) + '</small></div>' + chip(item.done ? "पूरा" : "आगे करना है", item.done ? "good" : "warn") + '</div>';
    }).join("") + '</div>';
  }
  function formField(label, name, type, placeholder, options, value, full) {
    var html = '<div class="gs-form-field' + (full ? " full" : "") + '"><label for="gs-' + esc(name) + '">' + esc(label) + '</label>';
    if (type === "select") {
      var opts = (options || []).map(function (v, i) {
        var val = typeof v === "object" ? v.value : v;
        var text = typeof v === "object" ? v.label : v;
        return '<option value="' + esc(val) + '"' + ((value != null ? val === value : i === 0) ? " selected" : "") + '>' + esc(text) + '</option>';
      }).join("");
      html += '<select id="gs-' + esc(name) + '" name="' + esc(name) + '">' + opts + '</select>';
    } else if (type === "textarea") {
      html += '<textarea id="gs-' + esc(name) + '" name="' + esc(name) + '" placeholder="' + esc(placeholder || "") + '">' + esc(value || "") + '</textarea>';
    } else {
      html += '<input id="gs-' + esc(name) + '" name="' + esc(name) + '" type="' + esc(type || "text") + '" placeholder="' + esc(placeholder || "") + '"' + (value ? ' value="' + esc(value) + '"' : "") + '>';
    }
    return html + '</div>';
  }
  function demoForm(title, note, fields, buttonLabel) {
    return '<form class="gs-card" data-gs-form="true"><div class="gs-section-title"><h3>' + esc(title) + '</h3>' + chip("स्थानीय डेमो", "info") + '</div><div class="gs-form-note">' + esc(note) + '</div><div class="gs-form-grid" style="margin-top:12px">' + fields + '</div><div class="gs-action-row"><button class="gs-action primary">' + esc(buttonLabel || "डेमो में आगे बढ़ें") + ' →</button><button class="gs-action" type="reset">फ़ॉर्म साफ़ करें</button></div><div class="gs-form-result" aria-live="polite"></div></form>';
  }
  function referenceRecords(limit, selector) {
    if (!state.catalogue || !Array.isArray(state.catalogue.records)) return [];
    var list = state.catalogue.records.filter(function (r) {
      if (selector && selector.length) return selector.indexOf(r.category_group) >= 0;
      return true;
    });
    return list.slice(0, limit || 6);
  }
  function productRows(records) {
    return records.map(function (r) {
      return [
        '<b>' + esc(r.name) + '</b><small style="display:block;color:#75847d">' + esc(r.id) + '</small>',
        esc(r.district || "MP reference"),
        chip("REFERENCE_ONLY", "info"),
        link("विवरण देखें ↗", "#/product/" + encodeURIComponent(r.id), "ghost")
      ];
    });
  }
  function referenceCards(records) {
    return '<div class="gs-grid three">' + records.map(function (r) {
      var url = "#/product/" + encodeURIComponent(r.id);
      return '<article class="gs-card"><p class="gs-kicker">' + esc(r.category_group || "कैटलॉग संदर्भ") + '</p><h3>' + esc(r.name) + '</h3><p>' + esc(r.district || "मध्य प्रदेश") + ' · ' + esc(r.id) + '</p><div class="gs-action-row">' + link("रिकॉर्ड देखें", url, "ghost") + chip("विक्रेता सत्यापन बाकी", "warn") + '</div></article>';
    }).join("") + '</div>';
  }
  function tableWithFilters(rows) {
    return '<div class="gs-toolbar" style="margin:12px 0"><input type="search" aria-label="तालिका में नाम, SKU या जिला खोजें" placeholder="नाम, SKU या जिला खोजें…" data-gs-table-search><select data-gs-table-filter class="gs-field" aria-label="समीक्षा स्थिति फ़िल्टर" style="max-width:220px"><option value="all">सभी संदर्भ</option><option value="pending">समीक्षा बाकी</option></select></div>' + rows;
  }
  function formColumns(kind) {
    var divs = ["गाँव में उगा या बना","मध्य प्रदेश का स्थानीय खास खाना","कला, हस्तशिल्प और हैंडलूम"];
    var types = ["व्यक्तिगत उत्पादक","किसान / पशुपालक","महिला SHG","FPO / सहकारी संस्था","कारीगर / कलाकार","बुनकर","खाद्य निर्माता","छोटा निर्माता / प्रोसेसर","अन्य संगठन"];
    var acts = ["उगाना","बनाना","प्रोसेस करना","पैक करना","कारीगरी / बुनाई","बेचना / वितरण"];
    var common = formField("जिला","district","select","",districts(),selectedDistrict());
    if (kind === "producer") return formField("जुड़ने का प्रकार","producer_type","select","",types) + formField("मुख्य गतिविधि","producer_activity","select","",acts) + formField("उत्पाद विभाग","division","select","",divs) + common + formField("गाँव / कस्बा","locality","text","उदाहरण: अपना गाँव या कस्बा") + formField("आप क्या बनाते या उगाते हैं?","product_description","textarea","उत्पाद, प्रक्रिया और पैक विवरण",null,null,true);
    if (kind === "product") return formField("उत्पाद का नाम","product_name","text","उदाहरण: स्थानीय मसाला / हस्तनिर्मित वस्तु") + formField("उत्पाद विभाग","product_division","select","",divs) + formField("आपकी भूमिका","product_activity","select","",acts) + common + formField("पैक / आकार / सामग्री","pack","text","विक्रेता की पुष्टि के बाद") + formField("उत्पाद विवरण","product_details","textarea","मुख्य सामग्री, आकार, उपयोग और उत्पादन प्रक्रिया",null,null,true);
    if (kind === "partner") return formField("सेवा का प्रकार","partner_service","select","",["कलेक्शन पॉइंट","स्थानीय स्टोर","पैकिंग / fulfilment","स्थानीय डिलीवरी","ग्राहक सहायता"]) + common + formField("ब्लॉक / तहसील","block","text","उदाहरण: संबंधित तहसील") + formField("उपलब्ध क्षमता","partner_capacity","select","",["स्थानीय स्थान","कर्मचारी","वाहन / डिलीवरी","पैकिंग / स्टोरेज","अभी केवल रुचि"]);
    if (kind === "franchise") return formField("संचालन स्तर","franchise_level","select","",["राज्य","क्षेत्र / डिवीजन","जिला","तहसील / ब्लॉक","गाँव / वार्ड / स्टोर","कलेक्शन / डिलीवरी सहयोगी"]) + common + formField("सेवा का प्रकार","franchise_service","select","",["संचालन समन्वय","उत्पाद संग्रह","स्थानीय fulfilment","डिलीवरी नेटवर्क","प्रशिक्षण / सहायता"]) + formField("क्षमता / अनुभव","franchise_capacity","textarea","उपलब्ध टीम, स्थान और कार्यक्षमता",null,null,true);
    if (kind === "support") return formField("मदद का विषय","support_topic","select","",["उत्पाद जानकारी","उत्पादक आवेदन","ऑर्डर / डिलीवरी जानकारी","फ्रेंचाइज़ / पार्टनर","तकनीकी समस्या","अन्य"]) + formField("संदेश","support_message","textarea","अपनी समस्या सामान्य शब्दों में लिखें",null,null,true);
    return formField("नाम","name","text","उदाहरण");
  }


  function getOpsDemo() {
    if (!state.opsDemo) {
      state.opsDemo = {
        applicants: [
          {id:"DEMO-APP-001",type:"PRODUCER",title:"डेमो उत्पादक समूह 01",district:"Ujjain",status:"SUBMITTED",checklist:["आवेदक की भूमिका","संगठन का अधिकार","उत्पादन स्थल","वास्तविक गतिविधि और प्रमाण"]},
          {id:"DEMO-APP-002",type:"SELLER",title:"डेमो विक्रेता इकाई 02",district:"Indore",status:"UNDER_REVIEW",checklist:["व्यवसाय का परिचय","Seller authority","Pickup location","Product and compliance"]},
          {id:"DEMO-APP-003",type:"DELIVERY",title:"डेमो delivery associate 03",district:"Dewas",status:"SUBMITTED",checklist:["Vehicle readiness","Licence/insurance applicability","Service capacity","Operating hours"]}
        ],
        orders: [
          {id:"DEMO-ORDER-001",status:"READY_FOR_PICK_PACK",district:"Ujjain",mode:"Collection pickup",next:"PACKING_PREVIEW"},
          {id:"DEMO-ORDER-002",status:"PACKING_PREVIEW",district:"Indore",mode:"Local delivery",next:"HANDOVER_PREVIEW"},
          {id:"DEMO-ORDER-003",status:"EXCEPTION_PREVIEW",district:"Dewas",mode:"Scheduled dispatch",next:"EXCEPTION_PREVIEW"}
        ],
        tasks: [
          {id:"DEMO-TASK-001",order:"DEMO-ORDER-001",district:"Ujjain",status:"QUEUED_PREVIEW"},
          {id:"DEMO-TASK-002",order:"DEMO-ORDER-002",district:"Indore",status:"ASSIGNED_PREVIEW"}
        ],
        partners: [
          {id:"DEMO-PARTNER-001",type:"LOCAL_COLLECTION",district:"Ujjain",status:"CAPABILITY_REVIEW"},
          {id:"DEMO-PARTNER-002",type:"DELIVERY",district:"Dewas",status:"EVIDENCE_PENDING"}
        ],
        suggestions: [
          {id:"DEMO-AI-001",title:"स्रोत evidence अधूरा है",detail:"एक catalogue reference में direct source URL दर्ज नहीं है। Reviewer से source/evidence माँगने का सुझाव।",status:"PENDING_HUMAN"},
          {id:"DEMO-AI-002",title:"Image match reconciliation",detail:"किसी candidate image का product-form match पूरा reconcile नहीं हुआ। मानव QA queue में रखें।",status:"PENDING_HUMAN"}
        ],
        catalogueReview:{},
        financeReview:{},
        events:[],
        catalogueOffset:0
      };
    }
    return state.opsDemo;
  }
  function opsLog(module,id,label) {
    var demo=getOpsDemo();
    demo.events.unshift({id:"DEMO-EVT-"+String(demo.events.length+1).padStart(3,"0"),module:module,record:id,label:label,time:new Date().toISOString()});
  }
  function opsStatus(value) {
    var tones={SUBMITTED:"warn",UNDER_REVIEW:"info",NEEDS_INFORMATION:"warn",REVIEWED_IN_DEMO:"good",ON_HOLD_PREVIEW:"warn",READY_FOR_PICK_PACK:"info",PACKING_PREVIEW:"info",HANDOVER_PREVIEW:"good",DISPATCH_PREVIEW:"good",EXCEPTION_PREVIEW:"danger",QUEUED_PREVIEW:"info",ASSIGNED_PREVIEW:"info",CAPABILITY_REVIEW:"warn",EVIDENCE_PENDING:"warn",CHECKED_IN_DEMO:"good",PENDING_HUMAN:"warn",KEPT_FOR_HUMAN_REVIEW:"info",DISMISSED_IN_DEMO:"info",HOLD_PREVIEW:"warn",EVIDENCE_REQUESTED_PREVIEW:"warn"};
    return chip(value || "NOT_RECORDED",tones[value] || "info");
  }
  function opsAction(label,key,id,style) {
    return action(label,key,style || "ghost",'data-ops-id="'+esc(id || "")+'"');
  }
  function opsRecordCard(title,subtitle,id,status,body,buttons,search) {
    return '<article class="gs-card gs-ops-record" data-ops-record="'+esc(id)+'" data-search="'+esc((title+" "+subtitle+" "+id+" "+status).toLowerCase())+'"><div class="gs-ops-record-head"><div><p class="gs-kicker">'+esc(id)+'</p><h3>'+esc(title)+'</h3><p>'+esc(subtitle)+'</p></div>'+opsStatus(status)+'</div>'+(body||"")+'<div class="gs-action-row">'+(buttons||"")+'</div></article>';
  }
  function opsModuleHead(kicker,title,desc,right) {
    return pageHead("OPS / "+kicker,title,desc,(right||chip("DEMO ONLY","warn")));
  }
  function renderOpsDemo(sub,district,region,recs) {
    var demo=getOpsDemo();
    var catalogue=state.catalogue&&Array.isArray(state.catalogue.records)?state.catalogue.records:[];
    var html='<div class="gs-ops-page" data-ops-page="'+esc(sub)+'">';
    html+='<div class="gs-ops-simulation-banner"><b>DEMO PANELS ONLY</b><span>नीचे के DEMO records और preview actions केवल इस browser session में हैं। Staging reviewer panel, जब enabled हो, अलग authenticated Neon RPC और server-side role gate इस्तेमाल करता है।</span></div>';
    if(sub==="overview") {
      html+=opsModuleHead("CONTROL ROOM","संचालन नियंत्रण कक्ष","Review queues, catalogue integrity, fulfilment exceptions और human-review tasks का एक ही दृश्य।");
      html+='<div class="gs-grid"><div data-testid="ops-open-reviews">'+metric("खुले आवेदन",String(demo.applicants.filter(x=>["SUBMITTED","UNDER_REVIEW","NEEDS_INFORMATION"].includes(x.status)).length),"केवल synthetic review queue","▤")+'</div>'+metric("Catalogue references",number(catalogue.length),"Seed references, orderable products नहीं","◫")+metric("Demo order scenarios",String(demo.orders.length),"कोई वास्तविक ग्राहक order नहीं","▣")+metric("Session audit events",String(demo.events.length),"केवल इस tab/session में","◷")+metric("MP districts",String(state.mpMaster ? state.mpMaster.summary.districts : 0),"LGD reference master","⌖")+metric("Blocks / tehsils",String(state.mpMaster ? state.mpMaster.summary.blocks + " / " + state.mpMaster.summary.subdistricts : "0 / 0"),"Distinct administrative levels","▦")+'</div>';
      html+='<div class="gs-ops-quick-grid">'+[
        ["आवेदन समीक्षा","Identity, organisation, site और evidence checklist","verification"],
        ["Catalogue moderation","Source reference, locality और evidence gaps","catalogue"],
        ["Order / fulfilment","Packing, handover और exception scenarios","orders"],
        ["Partner network","Capability और territory request review","partners"],
        ["AI suggestions","Evidence-linked सुझाव, human disposition","ai"],
        ["MP territory master","55 districts, 313 blocks, 445 sub-districts","system"],
        ["Audit trail","इस session के preview actions","audit"]
      ].map(x=>'<a class="gs-card gs-ops-quick-link" href="#/workspace/ops/'+x[2]+'"><p class="gs-kicker">OPS MODULE</p><h3>'+x[0]+'</h3><p>'+x[1]+'</p><span>खोलें →</span></a>').join("")+'</div>';
      html+='<div class="gs-card"><h3>Release guardrails</h3>'+checks([{title:"Public marketplace pages",note:"Catalogue/source information only",done:true},{title:"Seller and origin verification",note:"Server-side evidence and reviewer decision required",done:false},{title:"Media rights and exact-SKU match",note:"All existing images remain preview-only until cleared",done:false},{title:"Price, stock and serviceability",note:"No checkout before authorised data is connected",done:false},{title:"Authenticated intake and RBAC/RLS",note:"Backend release gate, not a browser-only control",done:false}])+'</div>';
    } else if(sub==="verification") {
      if (legacyStagingEnabled()) {
        loadStagingReviewQueue(false);
        html += renderStagingReviewPanel();
      }
      html+=opsModuleHead("VERIFICATION INBOX","आवेदन और प्रमाण समीक्षा","नीचे के synthetic examples केवल demo हैं। वास्तविक staging queue ऊपर अलग authenticated reviewer RPC से आती है।");
      html+='<div class="gs-grid three">'+metric("Submitted / in review",String(demo.applicants.filter(x=>x.status!=="REVIEWED_IN_DEMO").length),"Demo queue only","▤")+metric("Human review required",String(demo.applicants.length),"कोई AI-only approval नहीं","◉")+metric("Activated sellers","0","Live activation is disabled","✓")+'</div>';
      html+='<div class="gs-toolbar"><input type="search" class="gs-field" aria-label="आवेदन रिकॉर्ड को Demo ID, भूमिका या जिले से खोजें" placeholder="DEMO ID, role या district खोजें" data-gs-ops-search><span class="gs-pill warn">सभी synthetic records</span></div><div class="gs-grid two">';
      html+=demo.applicants.map(function(x){return opsRecordCard(x.title,x.type+" · "+x.district,x.id,x.status,"<p class=\"gs-ops-note\">Review checklist: "+x.checklist.map(esc).join(" · ")+"</p>",opsAction("जानकारी माँगें","ops-verification-needs-info",x.id)+" "+opsAction("Checklist reviewed","ops-verification-reviewed",x.id)+" "+opsAction("Hold","ops-verification-hold",x.id),"");}).join("");
      html+='</div><p class="gs-muted">“Checklist reviewed” का अर्थ seller approval, identity verification या listing activation नहीं है।</p>';
    } else if(sub==="catalogue") {
      var offset=demo.catalogueOffset||0, batch=catalogue.slice(offset,offset+24);
      html+=opsModuleHead("CATALOGUE CONTROL","Catalogue और SKU moderation","1,197 source records को search और review करें। Reference record को live SKU या approved listing न मानें।");
      html+='<div class="gs-grid three">'+metric("Source records",number(catalogue.length),"Raw/reference catalogue","▤")+metric("Rows in view",String(batch.length),"24 records per page","▦")+metric("Held in this demo",String(Object.keys(demo.catalogueReview).length),"Session-only moderation marks","◷")+'</div>';
      html+='<div class="gs-toolbar"><input type="search" class="gs-field" aria-label="Catalogue record को नाम, ID या locality से खोजें" placeholder="इस page के नाम, ID या locality खोजें" data-gs-ops-search><select class="gs-field" data-gs-catalogue-division aria-label="Division filter"><option value="all">सभी divisions</option><option value="village-origin">गाँव के उत्पाद</option><option value="local-food">स्थानीय स्वाद</option><option value="arts-crafts">कला और शिल्प</option></select><span class="gs-pill info">REFERENCE ONLY</span></div><div class="gs-ops-list">';
      html+=batch.map(function(p){var review=demo.catalogueReview[p.id]||"REFERENCE_ONLY";return '<article class="gs-card gs-ops-record" data-ops-record="'+esc(p.id)+'" data-search="'+esc((p.name+" "+p.id+" "+(p.district||"")).toLowerCase())+'" data-division="'+esc(p.category_group==="local-food"||p.is_local_speciality?"local-food":p.category_group==="crafts"||p.category_group==="textiles"?"arts-crafts":"village-origin")+'"><div class="gs-ops-record-head"><div><p class="gs-kicker">'+esc(p.id)+'</p><h3>'+esc(p.name)+'</h3><p>'+esc(p.district||"Locality / cluster reference not resolved")+'</p></div>'+opsStatus(review)+'</div><p class="gs-ops-note">'+esc(p.source_name||"Source name not recorded")+" · "+esc(p.evidence_note||p.proof||"Separate evidence note not recorded")+'</p><div class="gs-action-row">'+opsAction("Source evidence माँगें","ops-catalogue-evidence",p.id)+" "+opsAction("Review hold","ops-catalogue-hold",p.id)+" "+link("Public detail preview","#/product/"+encodeURIComponent(p.id),"ghost")+'</div></article>';}).join("");
      html+='</div><div class="gs-action-row">'+opsAction("पिछले 24","ops-catalogue-prev","")+' <span class="gs-pill info">Page '+(Math.floor(offset/24)+1)+' / '+Math.max(1,Math.ceil(catalogue.length/24))+'</span> '+opsAction("अगले 24","ops-catalogue-next","")+'</div>';
      html+='<p class="gs-muted">ये actions session-only review flags हैं। कोई record source JSON/DB में mutate नहीं होता और कोई seed item approve-to-sell नहीं होता।</p>';
    } else if(sub==="orders") {
      html+=opsModuleHead("ORDER CONTROL","Order lifecycle walkthrough","केवल synthetic scenario IDs। कोई payment, customer PII, inventory reservation या courier event नहीं बनता।");
      html+='<div class="gs-grid three">'+metric("Demo orders",String(demo.orders.length),"No live order connection","▣")+metric("Exception scenarios",String(demo.orders.filter(x=>x.status==="EXCEPTION_PREVIEW").length),"Human exception path shown","!")+metric("Money events","0","No payment / refund API","₹")+'</div><div class="gs-grid two">';
      html+=demo.orders.map(function(o){return opsRecordCard(o.id,o.district+" · "+o.mode,o.id,o.status,"<p class=\"gs-ops-note\">Seller acceptance, actual stock and payment state are not connected. This is a workflow visual only.</p>",opsAction("अगला demo चरण","ops-order-next",o.id)+" "+opsAction("Exception दिखाएँ","ops-order-exception",o.id));}).join("");
      html+='</div>';
    } else if(sub==="logistics") {
      html+=opsModuleHead("FULFILMENT DESK","Logistics और delivery operations","Task assignment, handover और exception की preview states। Pincode/delivery serviceability प्रमाणित नहीं है।");
      html+='<div class="gs-grid three">'+metric("Demo tasks",String(demo.tasks.length),"No partner assignments","▣")+metric("Live routes","0","No route engine connected","⌖")+metric("Proof of delivery","0","No customer delivery events","✓")+'</div><div class="gs-grid two">';
      html+=demo.tasks.map(function(t){return opsRecordCard(t.id,t.district+" · "+t.order,t.id,t.status,"<p class=\"gs-ops-note\">Synthetic task. Route, capacity and customer delivery are not real.</p>",opsAction("Assign preview","ops-task-assign",t.id)+" "+opsAction("Handover preview","ops-task-handover",t.id)+" "+opsAction("Exception","ops-task-exception",t.id));}).join("");
      html+='</div>';
    } else if(sub==="finance") {
      html+=opsModuleHead("FINANCE READINESS","Finance, settlement और reconciliation","No financial values are fabricated. Real fees, commission, tax, payouts and settlements require owner-approved terms and backend ledger.");
      html+='<div class="gs-grid three">'+metric("Settlement batches","0","No actual payout batch","⇄")+metric("Reconciliation checks",String(Object.keys(demo.financeReview).length),"Session-only checks","✓")+metric("Live amount rows","0","No approved commercial data","₹")+'</div><div class="gs-card"><h3>Finance control checklist</h3>'+checks([{title:"Seller-authorised price and tax mapping",note:"Price history and invoice snapshot",done:false},{title:"Payment gateway event signature",note:"Verified webhook and idempotency",done:false},{title:"Refund / return authorisation",note:"Human approval and audit trail",done:false},{title:"Settlement ledger",note:"Gross, fee, deductions and net are calculated only from verified transactions",done:false}])+'<div class="gs-action-row">'+opsAction("Demo checklist reviewed","ops-finance-reviewed","DEMO-FINANCE-001")+'</div><div class="gs-form-note">'+esc(demo.financeReview["DEMO-FINANCE-001"]||"इस session में अभी review नहीं किया गया।")+'</div></div>';
    } else if(sub==="partners") {
      html+=opsModuleHead("PARTNER NETWORK","Local partners और territory requests","Capability review और proposed service scope। No assigned territory, fee, exclusivity or income promise.");
      html+='<div class="gs-grid three">'+metric("Demo partner requests",String(demo.partners.length),"Synthetic applications","⌖")+metric("Approved territories","0","No territory assignment","▤")+metric("Approved commercial terms","0","Deferred until owner approval","₹")+'</div><div class="gs-grid two">';
      html+=demo.partners.map(function(p){return opsRecordCard(p.id,p.type+" · "+p.district,p.id,p.status,"<p class=\"gs-ops-note\">Requested service scope only. Vehicle, facility, capacity and contract require evidence and human review.</p>",opsAction("Evidence माँगें","ops-partner-needs-info",p.id)+" "+opsAction("Capability reviewed","ops-partner-reviewed",p.id));}).join("");
      html+='</div>';
    } else if(sub==="ai") {
      html+=opsModuleHead("AI ASSISTANCE","AI suggestions और human oversight","AI केवल सुझाव दे सकता है। किसी seller, origin, compliance, money या franchise decision को यह स्वचालित रूप से approve नहीं करेगा।");
      html+='<div class="gs-grid three">'+metric("Pending suggestions",String(demo.suggestions.filter(x=>x.status==="PENDING_HUMAN").length),"Human disposition required","✧")+metric("Auto approvals","0","Policy forbids high-risk autonomous approval","✓")+metric("Live AI calls","0","Preview only · no model provider connected","◌")+'</div><div class="gs-grid two">';
      html+=demo.suggestions.map(function(s){return opsRecordCard(s.title,s.detail,s.id,s.status,"<p class=\"gs-ops-note\">Suggestion only · Evidence reference is incomplete until a reviewer inspects the underlying source.</p>",opsAction("Keep for review","ops-ai-keep",s.id)+" "+opsAction("Dismiss suggestion","ops-ai-dismiss",s.id));}).join("");
      html+='</div>';
    } else if(sub==="audit") {
      html+=opsModuleHead("AUDIT TRAIL","Session audit and activity history","यह केवल इस browser session में किए गए demo actions का log है। Server-side append-only audit अभी connected नहीं है।",opsAction("Clear demo log","ops-audit-clear",""));
      html+='<div class="gs-grid three">'+metric("Session events",String(demo.events.length),"Local memory only","▤")+metric("Database audit events","0","No API/DB write","◷")+metric("Actor identity","Demo operator","No authenticated user","◎")+'</div>';
      html+=demo.events.length?'<div class="gs-table-wrap"><table class="gs-table"><thead><tr><th>Event</th><th>Module</th><th>Record</th><th>Action</th><th>Time (local session)</th></tr></thead><tbody>'+demo.events.map(x=>'<tr><td>'+esc(x.id)+'</td><td>'+esc(x.module)+'</td><td>'+esc(x.record)+'</td><td>'+esc(x.label)+'</td><td>'+esc(new Date(x.time).toLocaleTimeString("hi-IN"))+'</td></tr>').join("")+'</tbody></table></div>':empty("इस session में अभी कोई demo activity नहीं","Verification, catalogue, order, partner और AI tabs में preview action करने पर event यहाँ दिखेगा।","▤");
    } else if(sub==="system") {
      html+=opsModuleHead("MP ADMIN MASTER","मध्य प्रदेश Master Directory","LGD code-linked reference: 55 जिले, 313 विकासखंड और 445 तहसील। यह directory live serviceability या territory allocation नहीं है।",chip("LGD REFERENCE","info"));
      html+=mpMasterPanel(district);
      html+=opsModuleHead("DESIGN & SYSTEM","Design tokens, region और demo controls","Brand tokens read-only हैं। Region selection visual preference है, origin या serviceability proof नहीं।");
      html+='<div class="gs-grid two"><div class="gs-card"><h3>Brand palette</h3><div class="gs-swatch-grid">'+[["Constitution Blue","#173F6B"],["Forest Green","#176B45"],["Leaf Green","#55A66B"],["Saffron","#E99A32"],["Ivory","#FFFDF7"],["Soft Neutral","#F3F6F4"],["Charcoal","#1C2B31"],["Food Accent","#B85B35"],["Craft Accent","#7656A5"]].map(x=>'<div class="gs-swatch"><i style="background:'+x[1]+'"></i><span>'+x[0]+'<small>'+x[1]+'</small></span></div>').join("")+'</div></div><div class="gs-card"><h3>Regional preference</h3><div class="gs-form-field"><label>जिला</label><select class="gs-field" data-action="district" aria-label="जिला चुनें">'+districtOptions(district)+'</select></div><p class="gs-muted">चुना जिला '+esc(district)+' · '+esc(region)+'; केवल theme preference।</p><div class="gs-action-row">'+opsAction("Reset demo session","ops-demo-reset","")+' '+link("Project policies","#/policies","ghost")+'</div></div></div>';
    } else {
      html+=empty("Module route not found","इस Operations tab का frontend अभी उपलब्ध नहीं है।","▤");
    }
    html+='</div>';
    return html;
  }


  function createRoleDemoDefaults() {
    return {
      customer:{saved:[],area:{district:selectedDistrict(),status:"PREFERENCE_ONLY"},support:[],checks:{},events:[]},
      producer:{profile:{name:"",kind:"",district:selectedDistrict(),summary:"",status:"NOT_STARTED",public_consent:"NOT_CAPTURED",identity_status:"NOT_VERIFIED",publication_status:"NOT_PUBLISHED"},products:[{id:"DEMO-PROD-DRAFT-001",name:"उत्पाद draft उदाहरण",status:"DRAFT_PREVIEW"}],orders:[{id:"DEMO-PROD-ORDER-001",status:"ORDER_EVENT_NOT_CONNECTED"}],checks:{},events:[]},
      seller:{profile:{name:"",kind:"",district:selectedDistrict(),summary:"",status:"NOT_STARTED",public_consent:"NOT_CAPTURED",identity_status:"NOT_VERIFIED",publication_status:"NOT_PUBLISHED"},products:[{id:"DEMO-SELLER-LISTING-001",name:"Sample listing draft",status:"DRAFT_PREVIEW"}],inventory:[{id:"DEMO-STOCK-001",sku:"DEMO-SKU-001",available:24,reserved:3}],orders:[{id:"DEMO-SELLER-ORDER-001",status:"SELLER_REVIEW_PREVIEW"}],serviceArea:{district:selectedDistrict(),status:"PREFERENCE_ONLY"},checks:{},events:[]},
      partner:{tasks:[{id:"DEMO-PARTNER-TASK-001",district:selectedDistrict(),status:"QUEUED_PREVIEW"},{id:"DEMO-PARTNER-TASK-002",district:"Indore",status:"ASSIGNED_PREVIEW"}],deliveries:[{id:"DEMO-DELIVERY-001",status:"READY_FOR_HANDOVER_PREVIEW",proof:false}],coverage:{district:selectedDistrict(),service:"COLLECTION_PREVIEW",status:"PREFERENCE_ONLY"},checks:{},events:[]},
      franchise:{territory:{district:selectedDistrict(),capacity:"",status:"REQUEST_NOT_SUBMITTED"},checks:{},events:[]}
    };
  }

  function getRoleDemo() {
    if (!state.roleDemo) state.roleDemo = createRoleDemoDefaults();
    return state.roleDemo;
  }
  function roleDemoLog(role,id,label) {
    var demo=getRoleDemo()[role];
    if(demo) demo.events.unshift({id:"DEMO-ROLE-EVT-"+String(demo.events.length+1).padStart(3,"0"),record:id,label:label,time:new Date().toISOString()});
  }
  function roleDemoButton(label,key,role,id,style,extra) {
    return action(label,key,style||"ghost",'data-role="'+esc(role)+'" data-role-id="'+esc(id||"")+'" '+(extra||""));
  }
  function roleDemoStatus(value) {
    var tone=/DONE|RECONCILED|CHECKED/.test(value)?"good":/EXCEPTION|HOLD/.test(value)?"danger":/PENDING|QUEUED|DRAFT|REVIEW|PREVIEW/.test(value)?"warn":"info";
    return chip(value,tone);
  }
  function roleDemoRecord(title,subtitle,id,status,description,buttons) {
    return '<article class="gs-card gs-role-record" data-role-record="'+esc(id)+'"><div class="gs-ops-record-head"><div><p class="gs-kicker">'+esc(id)+'</p><h3>'+esc(title)+'</h3><p>'+esc(subtitle)+'</p></div>'+roleDemoStatus(status)+'</div><p class="gs-ops-note">'+esc(description||"")+'</p><div class="gs-action-row">'+(buttons||"")+'</div></article>';
  }
  function renderLocalProfileStatus(role, profile) {
    profile = profile || {};
    var label = role === "producer" ? "Producer" : "Seller";
    var displayName = String(profile.name || "").trim();
    var kind = String(profile.kind || "").trim();
    var summary = String(profile.summary || "").trim();
    var district = String(profile.district || selectedDistrict());
    var draftStatus = profile.status === "DRAFT_SAVED_IN_SESSION" ? "LOCAL_DRAFT_SAVED" : "LOCAL_DRAFT_NOT_SAVED";
    return '<section class="gs-local-profile-state" data-testid="' + esc(role) + '-profile-preview" data-publication-status="NOT_PUBLISHED">' +
      '<div class="gs-section-title"><div><p class="gs-kicker">LOCAL PROFILE PREVIEW · ' + esc(label.toUpperCase()) + '</p><h3>' + esc(displayName || "आपका नाम यहाँ दिखेगा") + '</h3></div>' + chip("NOT PUBLISHED", "warn") + '</div>' +
      '<p>' + esc(summary || "सार्वजनिक परिचय अभी नहीं जोड़ा गया। यह केवल इस browser tab का local preview है।") + '</p>' +
      '<div class="gs-local-profile-meta"><span><b>प्रकार</b><small>' + esc(kind || "अभी नहीं चुना") + '</small></span><span><b>क्षेत्र संदर्भ</b><small>' + esc(district) + '</small></span></div>' +
      '<div class="gs-local-profile-gates">' +
        '<span><b>Draft</b><small>' + esc(draftStatus) + '</small></span>' +
        '<span><b>Public consent</b><small>' + esc(profile.public_consent || "NOT_CAPTURED") + '</small></span>' +
        '<span><b>Identity / authority</b><small>' + esc(profile.identity_status || "NOT_VERIFIED") + '</small></span>' +
        '<span><b>Publication</b><small>' + esc(profile.publication_status || "NOT_PUBLISHED") + '</small></span>' +
      '</div>' +
      '<p class="gs-form-note">यह preview किसी public directory में नहीं जाता। Public consent, प्रमाण की जाँच, reviewer decision और publication अलग प्रक्रियाएँ हैं; अभी वे सक्रिय नहीं हैं।</p>' +
    '</section>';
  }

  function renderLocalProfileEditor(role, profile) {
    profile = profile || {};
    var producer = role === "producer";
    var prefix = producer ? "producer" : "seller";
    var label = producer ? "उत्पादक" : "विक्रेता";
    var options = producer
      ? ["किसान / FPO", "महिला SHG", "कारीगर / बुनकर", "खाद्य निर्माता", "अन्य"]
      : ["दुकान / Retail seller", "निर्माता / Brand owner", "Producer-linked seller", "वितरक / Reseller", "अन्य"];
    return '<section class="gs-card gs-local-profile-editor" data-testid="' + prefix + '-local-profile-editor">' +
      '<div class="gs-section-title"><div><p class="gs-kicker">PROFILE WORKSPACE · ' + esc(label.toUpperCase()) + '</p><h3>अपना गैर-निजी परिचय तैयार करें</h3></div>' + chip("DRAFT ONLY", "warn") + '</div>' +
      '<p>केवल ऐसा नाम और परिचय लिखें जिसे आप सार्वजनिक रूप से दिखाने पर विचार करेंगे। निजी फोन, घर का पता, Aadhaar, बैंक या संवेदनशील दस्तावेज़ न डालें।</p>' +
      '<div class="gs-form-grid">' +
        formField("सार्वजनिक नाम / व्यवसाय नाम", prefix + "-public-name", "text", "नाम या संगठन का public नाम", "", profile.name || "") +
        formField("कार्य / व्यवसाय प्रकार", prefix + "-kind", "select", "", options, profile.kind || "") +
        formField("संक्षिप्त सार्वजनिक परिचय", prefix + "-summary", "text", "गैर-निजी काम का संक्षिप्त विवरण", "", profile.summary || "", true) +
      '</div>' +
      '<div class="gs-action-row"><button type="button" class="gs-action primary" data-gs-action="' + (producer ? "ws-profile-save" : "ws-seller-profile-save") + '" data-role="' + prefix + '">Local profile preview सहेजें</button></div>' +
      '<p class="gs-form-note">Save करने से केवल इस खुले frontend tab में local draft बनेगा। कोई public consent दर्ज, server submission, verification या publication नहीं होगा।</p>' +
      renderLocalProfileStatus(role, profile) +
    '</section>';
  }

  function roleDemoChecklist(role,items) {
    var demo=getRoleDemo()[role];
    return '<div class="gs-checklist">'+items.map(function(item){
      var done=!!demo.checks[item.id];
      return '<div class="gs-check"><span class="gs-check-icon">'+(done?"✓":"○")+'</span><div><b>'+esc(item.title)+'</b><small>'+esc(item.note)+'</small></div>'+roleDemoButton(done?"फिर खोलें":"समीक्षा करें","ws-toggle-check",role,item.id,done?"ghost":"primary")+'</div>';
    }).join("")+'</div>';
  }
    var CROSS_ROLE_JOURNEY_KEY = "gramsetu.cross-role-demo-journey.v1";

  function crossRoleJourneyStorageKey() {
    var owner = isRegistrationDraftMode() && stagingDraftUserId();
    return owner ? CROSS_ROLE_JOURNEY_KEY + ":staging:" + encodeURIComponent(owner) : CROSS_ROLE_JOURNEY_KEY;
  }

  function getCrossRoleJourney() {
    var storageKey = crossRoleJourneyStorageKey();
    if (state.crossRoleJourneyKey !== storageKey) {
      state.crossRoleJourneyKey = storageKey;
      state.activeProductDraftId = null;
      state.crossRoleJourneyLoaded = false;
    }
    if (!state.crossRoleJourneyLoaded) {
      state.crossRoleJourneyLoaded = true;
      state.crossRoleJourney = null;
      try {
        var raw = window.sessionStorage.getItem(storageKey);
        var saved = raw ? JSON.parse(raw) : null;
        if (saved && ["gramsetu-cross-role-demo/1.0", "gramsetu-cross-role-demo/1.1", "gramsetu-cross-role-demo/1.2", "gramsetu-cross-role-demo/1.3", "gramsetu-cross-role-demo/1.4"].indexOf(saved.schema_version) >= 0 &&
            saved.id === "DEMO-JOURNEY-001" && saved.product &&
            typeof saved.product.id === "string" && Array.isArray(saved.events)) {
          state.crossRoleJourney = saved;
        }
      } catch (error) {
        state.crossRoleJourney = null;
      }
    }
    return state.crossRoleJourney;
  }

  function persistCrossRoleJourney() {
    var storageKey = state.crossRoleJourneyKey;
    if (!storageKey || storageKey !== crossRoleJourneyStorageKey()) return;
    try {
      if (state.crossRoleJourney) {
        window.sessionStorage.setItem(storageKey, JSON.stringify(state.crossRoleJourney));
      } else {
        window.sessionStorage.removeItem(storageKey);
      }
    } catch (error) {
      // The flow remains usable for this page session if browser storage is blocked.
    }
  }

  function addCrossRoleJourneyEvent(journey, actor, action, status, note) {
    if (!journey) return;
    var sequence = journey.events.length + 1;
    journey.events.push({
      id: "DEMO-JOURNEY-EVT-" + String(sequence).padStart(3, "0"),
      actor: actor,
      action: action,
      status: status,
      note: note,
      at: new Date().toISOString()
    });
    journey.schema_version = "gramsetu-cross-role-demo/1.4";
    journey.updated_at = new Date().toISOString();
    persistCrossRoleJourney();
  }


  function ensurePartnerExecution(journey) {
    if (!journey) return null;
    if (!journey.partner_execution || typeof journey.partner_execution !== "object") journey.partner_execution = {};
    var execution = journey.partner_execution;
    if (!execution.task_id) execution.task_id = "DEMO-PARTNER-TASK-001";
    if (!execution.status) execution.status = "NOT_STARTED";
    if (!execution.coverage || typeof execution.coverage !== "object") {
      execution.coverage = {
        district: journey.locality && journey.locality.district || selectedDistrict(),
        block: "", subdistrict: "", service: "DELIVERY_PREVIEW",
        capacity: "NOT_RECORDED", status: "NOT_PROPOSED"
      };
    }
    if (!execution.collection_status) execution.collection_status = "PENDING";
    if (!execution.handover_status) execution.handover_status = "PENDING";
    if (!execution.proof_status) execution.proof_status = "PENDING";
    if (!execution.exception_status) execution.exception_status = "NONE";
    return execution;
  }

  function ensureFranchiseReview(journey) {
    if (!journey) return null;
    if (!journey.franchise_review || typeof journey.franchise_review !== "object") journey.franchise_review = {};
    var review = journey.franchise_review;
    if (!review.request_id) review.request_id = "DEMO-TERRITORY-REQUEST-001";
    if (!review.status) review.status = "NOT_REQUESTED";
    if (!review.scope || typeof review.scope !== "object") {
      review.scope = { level: "NOT_SELECTED", district: journey.locality && journey.locality.district || selectedDistrict(), block: "", subdistrict: "" };
    }
    if (!review.service_model) review.service_model = "NOT_SELECTED";
    if (!review.capacity) review.capacity = "NOT_SELECTED";
    if (!review.scope_review_status) review.scope_review_status = "NOT_REVIEWED";
    if (!review.agreement_status) review.agreement_status = "NOT_ISSUED";
    if (review.territory_allocated !== false) review.territory_allocated = false;
    if (!review.review_gates || typeof review.review_gates !== "object") {
      review.review_gates = { boundary: "PENDING_HUMAN_REVIEW", capacity: "PENDING_HUMAN_REVIEW", service_model: "PENDING_HUMAN_REVIEW", legal: "NOT_ISSUED", commercial: "PENDING_APPROVED_TERMS" };
    }
    return review;
  }


  function ensureOpsJourneyReview(journey) {
    if (!journey) return null;
    if (!journey.ops_review || typeof journey.ops_review !== "object") journey.ops_review = {};
    var review = journey.ops_review;
    if (!review.review_id) review.review_id = "DEMO-OPS-REVIEW-001";
    if (!review.status) review.status = "PENDING_OPERATIONS_REVIEW";
    if (!review.disposition) review.disposition = "NOT_RECORDED";
    if (typeof review.note !== "string") review.note = "";
    if (!Array.isArray(review.requested_evidence)) review.requested_evidence = [];
    if (!review.seller_review_status) review.seller_review_status = "PENDING_SELLER_REVIEW";
    if (!Object.prototype.hasOwnProperty.call(review, "reviewed_at")) review.reviewed_at = null;
    if (!Object.prototype.hasOwnProperty.call(review, "held_at")) review.held_at = null;
    return review;
  }

  function getJourneyProductDraft(journey) {
    if (!journey || !Array.isArray(journey.product_drafts)) return null;
    var sourceId = String(journey.product && journey.product.id || "");
    return journey.product_drafts.find(function (draft) {
      return draft && draft.source_reference && String(draft.source_reference.product_id) === sourceId;
    }) || null;
  }

  function recordSharedOpsDisposition(action) {
    var journey = getCrossRoleJourney();
    if (!journey) return "पहले Customer catalogue से shared demo journey शुरू करें।";
    if (journey.stage !== "SELLER_LISTING_DRAFT_PREVIEW") return "यह Operations review केवल Seller listing draft stage पर उपलब्ध है। Current stage: " + journey.stage + ".";
    var draft = getJourneyProductDraft(journey);
    if (!draft || draft.producer_draft_status !== "DRAFT_READY_FOR_SELLER_REVIEW_PREVIEW") {
      return "Operations review बंद है। पहले इसी source reference का complete Producer draft आवश्यक है।";
    }
    var sellerReviewStatus = draft.seller_review && draft.seller_review.status || "PENDING_SELLER_REVIEW";
    if (sellerReviewStatus !== "REVIEWED_IN_DEMO_NOT_APPROVED") {
      return "Operations review बंद है। पहले Seller workspace में इसी shared draft का review दर्ज करें।";
    }
    var review = ensureOpsJourneyReview(journey);
    review.seller_review_status = sellerReviewStatus;
    var noteNode = document.getElementById("gs-ops-shared-note");
    var note = noteNode ? String(noteNode.value || "").trim().slice(0, 360) : "";
    if ((action === "ops-shared-evidence" || action === "ops-shared-hold") && !note) {
      return action === "ops-shared-evidence"
        ? "Evidence request दर्ज करने से पहले missing evidence / clarification का कारण लिखें।"
        : "Human-review hold दर्ज करने से पहले कारण लिखें।";
    }
    var status = "";
    var disposition = "";
    var eventAction = "";
    var message = "";
    if (action === "ops-shared-evidence") {
      status = "EVIDENCE_REQUESTED_PREVIEW";
      disposition = "REQUEST_ADDITIONAL_EVIDENCE_PREVIEW";
      eventAction = "OPS_SHARED_EVIDENCE_REQUESTED_PREVIEW";
      review.requested_evidence = ["PRODUCER_AUTHORITY", "ORIGIN_ACTIVITY", "PRODUCT_IDENTITY", "CATEGORY_COMPLIANCE", "MEDIA_SOURCE_RIGHTS"];
      message = "अतिरिक्त evidence request का preview उसी shared journey में दर्ज हुआ; कोई वास्तविक notification या applicant communication नहीं भेजी गई।";
    } else if (action === "ops-shared-hold") {
      status = "ON_HOLD_PREVIEW";
      disposition = "HOLD_FOR_HUMAN_REVIEW_PREVIEW";
      eventAction = "OPS_SHARED_REVIEW_HELD_FOR_HUMAN";
      review.held_at = new Date().toISOString();
      message = "Shared draft को human-review hold पर रखा गया; seller approval, listing publication या identity verification नहीं हुई।";
    } else if (action === "ops-shared-review") {
      status = "REVIEWED_IN_DEMO_NOT_APPROVED";
      disposition = "CHECKLIST_REVIEWED_NOT_APPROVED";
      eventAction = "OPS_SHARED_CHECKLIST_REVIEWED_NOT_APPROVED";
      review.reviewed_at = new Date().toISOString();
      message = "Operations checklist review demo में दर्ज हुआ; source references अभी unverified हैं और कोई seller/product approval या listing publication नहीं हुई।";
    } else {
      return "अज्ञात shared Operations action.";
    }
    review.status = status;
    review.disposition = disposition;
    review.note = note || "UI checklist inspected in demo only; all source references remain unverified and human approval is pending.";
    review.updated_at = new Date().toISOString();
    addCrossRoleJourneyEvent(
      journey,
      "OPERATIONS_WORKSPACE",
      eventAction,
      status,
      review.review_id + " · " + (draft.id || "DRAFT_ID_NOT_RECORDED") + " · " + review.note + " · No verification, activation or publication."
    );
    return message;
  }

  function saveSharedFranchiseRequestFromForm() {
    var journey = getCrossRoleJourney();
    if (!journey) return { ok: false, message: "पहले Customer catalogue से shared demo journey शुरू करें।" };
    var districtNode = document.querySelector('[data-role-district="franchise"]');
    var scopeNode = districtNode && districtNode.closest("[data-gs-mp-scope]");
    var blockNode = scopeNode && scopeNode.querySelector('[data-gs-mp-child="blocks"]');
    var subdistrictNode = scopeNode && scopeNode.querySelector('[data-gs-mp-child="subdistricts"]');
    var levelNode = document.getElementById("gs-franchise-level");
    var serviceNode = document.getElementById("gs-franchise-service");
    var capacityNode = document.getElementById("gs-franchise-capacity");
    if (!levelNode || !levelNode.value || !serviceNode || !serviceNode.value || !capacityNode || !capacityNode.value) {
      return { ok: false, message: "Territory level, service model और proposed capacity चुनना आवश्यक है।" };
    }
    var requested = {
      level: levelNode.value,
      district: districtNode ? districtNode.value : (journey.locality && journey.locality.district || selectedDistrict()),
      block: blockNode ? blockNode.value : "",
      subdistrict: subdistrictNode ? subdistrictNode.value : ""
    };
    var review = ensureFranchiseReview(journey);
    review.revision = Math.max(0, Number(review.revision) || 0) + 1;
    review.status = "REQUEST_PREVIEW_NOT_SUBMITTED";
    review.scope = requested;
    review.service_model = serviceNode.value;
    review.capacity = capacityNode.value;
    review.scope_review_status = "PENDING_SCOPE_REVIEW";
    review.agreement_status = "NOT_ISSUED";
    review.territory_allocated = false;
    review.review_gates = {
      boundary: "PENDING_HUMAN_REVIEW", capacity: "PENDING_HUMAN_REVIEW",
      service_model: "PENDING_HUMAN_REVIEW", legal: "NOT_ISSUED",
      commercial: "PENDING_APPROVED_TERMS"
    };
    journey.territory_review_recorded = false;
    var localDemo = getRoleDemo().franchise;
    localDemo.territory = {
      district: requested.district, block: requested.block, subdistrict: requested.subdistrict,
      capacity: review.capacity, status: "TERRITORY_REQUEST_PREVIEW"
    };
    roleDemoLog("franchise", review.request_id, "SHARED_TERRITORY_REQUEST_PREVIEW_SAVED");
    addCrossRoleJourneyEvent(journey, "FRANCHISE_WORKSPACE", "SHARED_TERRITORY_REQUEST_PREVIEW_SAVED", review.status,
      "Proposed " + requested.level + " scope for " + requested.district + "; service and capacity are unverified; no territory assigned, agreement or commercial terms issued.");
    return { ok: true, message: "Shared territory request preview DEMO-TERRITORY-REQUEST-001 सहेजा गया। कोई territory allocate या agreement execute नहीं हुआ।" };
  }

  function recordSharedFranchiseReview() {
    var journey = getCrossRoleJourney();
    if (!journey) return "पहले shared demo journey शुरू करें।";
    var review = ensureFranchiseReview(journey);
    if (review.status !== "REQUEST_PREVIEW_NOT_SUBMITTED") return "पहले Franchise workspace में proposed territory request का preview save करें।";
    if (review.scope_review_status === "REVIEWED_IN_DEMO_NOT_APPROVED") return "Territory scope review पहले ही दर्ज है; final approval और allocation अभी pending हैं।";
    review.scope_review_status = "REVIEWED_IN_DEMO_NOT_APPROVED";
    review.review_gates.boundary = "REVIEWED_IN_DEMO_NOT_APPROVED";
    journey.territory_review_recorded = true;
    addCrossRoleJourneyEvent(journey, "FRANCHISE_WORKSPACE", "PROPOSED_TERRITORY_SCOPE_REVIEWED", review.scope_review_status,
      "Scope reviewed in demo only; " + review.scope.district + " / " + (review.scope.block || "block pending") + ". No boundary approval, exclusivity, agreement or allocation.");
    return "Territory scope review preview दर्ज हुआ; legal, capacity और owner approval pending हैं, कोई वास्तविक territory allocate नहीं हुई।";
  }

  function updateSharedPartnerExecution(action) {
    var journey = getCrossRoleJourney();
    if (!journey) return "पहले Customer catalogue से shared demo journey शुरू करें।";
    if (journey.stage !== "PARTNER_TASK_ACCEPTED_PREVIEW") return "Partner checklist तभी उपलब्ध है जब shared demo task स्वीकार हो चुका हो।";
    var execution = ensurePartnerExecution(journey);
    var message = "";
    var label = "";
    if (action === "xj-partner-pickup") {
      if (execution.collection_status === "COLLECTION_CHECKLIST_REVIEWED_PREVIEW") return "Collection checklist पहले ही review की गई है।";
      execution.collection_status = "COLLECTION_CHECKLIST_REVIEWED_PREVIEW";
      label = "PARTNER_COLLECTION_CHECKLIST_REVIEWED";
      message = "Collection/pickup checklist preview दर्ज हुई; कोई वास्तविक parcel collect नहीं हुआ।";
    } else if (action === "xj-partner-handover") {
      if (execution.collection_status !== "COLLECTION_CHECKLIST_REVIEWED_PREVIEW") return "Handover checklist से पहले collection/pickup checklist पूरा करें।";
      if (execution.handover_status === "HANDOVER_CHECKLIST_REVIEWED_PREVIEW") return "Handover checklist पहले ही review की गई है।";
      execution.handover_status = "HANDOVER_CHECKLIST_REVIEWED_PREVIEW";
      label = "PARTNER_HANDOVER_CHECKLIST_REVIEWED";
      message = "Handover checklist preview दर्ज हुई; कोई recipient या parcel handover नहीं हुआ।";
    } else if (action === "xj-partner-proof") {
      if (execution.handover_status !== "HANDOVER_CHECKLIST_REVIEWED_PREVIEW") return "Delivery evidence checklist से पहले handover checklist पूरा करें।";
      if (execution.proof_status === "DELIVERY_CHECKLIST_REVIEWED_PREVIEW") return "Delivery checklist पहले ही review की गई है।";
      execution.proof_status = "DELIVERY_CHECKLIST_REVIEWED_PREVIEW";
      label = "PARTNER_DELIVERY_CHECKLIST_REVIEWED";
      message = "Delivery evidence checklist preview दर्ज हुई; कोई photo, signature या real proof-of-delivery संग्रहित नहीं हुआ।";
    } else if (action === "xj-partner-exception") {
      if (execution.exception_status === "OPEN_PREVIEW") return "इस demo task की exception पहले से खुली है।";
      execution.exception_status = "OPEN_PREVIEW";
      label = "PARTNER_EXCEPTION_OPENED_PREVIEW";
      message = "Partner exception preview खुला; delivery completion blocked रहेगी जब तक इसे demo में resolve न किया जाए।";
    } else if (action === "xj-partner-exception-resolve") {
      if (execution.exception_status !== "OPEN_PREVIEW") return "कोई खुली demo exception नहीं है।";
      execution.exception_status = "RESOLVED_IN_DEMO";
      label = "PARTNER_EXCEPTION_RESOLVED_IN_DEMO";
      message = "Exception demo में resolve हुई; real customer, parcel या service case नहीं बदला।";
    } else {
      return "अज्ञात Partner workflow action.";
    }
    addCrossRoleJourneyEvent(journey, "PARTNER_WORKSPACE", label, execution.status,
      message + " Task: " + execution.task_id + " · Request: " + (journey.request_id || "NOT_CREATED") + ".");
    return message;
  }

  function startCrossRoleJourney(productId) {
    var product = (state.catalogue && state.catalogue.records || []).find(function (item) {
      return item.id === productId && item.kind !== "service" && item.category_group !== "services";
    });
    if (!product) return null;
    getCrossRoleJourney();
    state.crossRoleJourney = {
      schema_version: "gramsetu-cross-role-demo/1.4",
      id: "DEMO-JOURNEY-001",
      stage: "REFERENCE_SELECTED",
      started_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      product: {
        id: product.id,
        name: product.name,
        category: product.category || "श्रेणी दर्ज नहीं",
        division: product.category_group || "स्रोत वर्ग दर्ज नहीं",
        source_type: product.record_type || "दर्ज नहीं",
        image_state: product.image_evidence && product.image_evidence.match_status || "NOT_RECORDED"
      },
      locality: {
        district: selectedDistrict(),
        state: "MP",
        meaning: "SESSION_PREFERENCE_ONLY_NOT_ADDRESS_OR_SERVICEABILITY"
      },
      commercial: {
        seller: "NOT_VERIFIED",
        price: "QUOTE_PENDING",
        inventory: "NOT_VERIFIED",
        serviceability: "NOT_VERIFIED",
        payment: "DISABLED",
        order_submission: "NOT_SUBMITTED",
        amount: null
      },
      request_id: null,
      territory_review_recorded: false,
      partner_execution: {
        task_id: "DEMO-PARTNER-TASK-001", status: "NOT_STARTED",
        coverage: { district: selectedDistrict(), block: "", subdistrict: "", service: "DELIVERY_PREVIEW", capacity: "NOT_RECORDED", status: "NOT_PROPOSED" },
        collection_status: "PENDING", handover_status: "PENDING", proof_status: "PENDING", exception_status: "NONE"
      },
      franchise_review: {
        request_id: "DEMO-TERRITORY-REQUEST-001", status: "NOT_REQUESTED",
        scope: { level: "NOT_SELECTED", district: selectedDistrict(), block: "", subdistrict: "" },
        service_model: "NOT_SELECTED", capacity: "NOT_SELECTED", scope_review_status: "NOT_REVIEWED",
        agreement_status: "NOT_ISSUED", territory_allocated: false,
        review_gates: { boundary: "PENDING_HUMAN_REVIEW", capacity: "PENDING_HUMAN_REVIEW", service_model: "PENDING_HUMAN_REVIEW", legal: "NOT_ISSUED", commercial: "PENDING_APPROVED_TERMS" }
      },
      ops_review: {
        review_id: "DEMO-OPS-REVIEW-001", status: "PENDING_OPERATIONS_REVIEW",
        disposition: "NOT_RECORDED", note: "", requested_evidence: [],
        seller_review_status: "PENDING_SELLER_REVIEW", reviewed_at: null, held_at: null
      },
      product_drafts: [],
      events: []
    };
    addCrossRoleJourneyEvent(
      state.crossRoleJourney,
      "CUSTOMER_WORKSPACE",
      "CATALOGUE_REFERENCE_ADDED_TO_DEMO_BASKET",
      "REFERENCE_SELECTED",
      "कैटलॉग संदर्भ चुना गया; कोई verified offer, price, stock या real order नहीं।"
    );
    return state.crossRoleJourney;
  }


  function cartRowsForJourney(cart) {
    return (cart.items || []).map(function (line) {
      var record = cartProductRecord(line.product_id);
      return record ? {
        product_id: String(record.id),
        name: String(record.name || "नाम उपलब्ध नहीं"),
        category: String(record.category || record.category_group || "दर्ज नहीं"),
        quantity: line.quantity
      } : null;
    }).filter(Boolean);
  }

  function syncCustomerCartToSharedJourney(cart) {
    var journey = getCrossRoleJourney();
    if (!journey || !journey.cart_preview) return;
    var rows = cartRowsForJourney(cart);
    var locality = cart.locality || {};
    var next = {
      items: rows,
      reference_count: rows.length,
      quantity_total: rows.reduce(function (sum, item) { return sum + item.quantity; }, 0),
      locality: {
        district: locality.district || selectedDistrict(),
        block: locality.block || "",
        subdistrict: locality.subdistrict || ""
      }
    };
    var previous = JSON.stringify({ items: journey.cart_preview.items || [], locality: journey.cart_preview.locality || {} });
    if (previous === JSON.stringify({ items: next.items, locality: next.locality })) return;
    Object.assign(journey.cart_preview, next);
    journey.locality = Object.assign({}, journey.locality || {}, next.locality);
    addCrossRoleJourneyEvent(journey, "CUSTOMER_WORKSPACE", "CART_PREVIEW_SNAPSHOT_UPDATED", "DEMO_ORDER_PREVIEW_NOT_SUBMITTED", "Cart references, quantities or area preference changed in this session; no live order or stock state changed.");
  }

  function attachCustomerCartToSharedJourney() {
    var cart = getCustomerCart();
    var rows = cartRowsForJourney(cart);
    if (!rows.length) return { ok: false, message: "पहले cart में कम-से-कम एक catalogue product reference जोड़ें।" };
    var currentJourney = getCrossRoleJourney();
    var primary = rows[0];
    if (currentJourney && currentJourney.product && !rows.some(function (item) { return item.product_id === currentJourney.product.id; })) {
      return { ok: false, message: "इस browser session में दूसरे product की DEMO journey पहले से सक्रिय है। Cart handoff से पहले उस journey को स्पष्ट रूप से reset करें; मौजूदा journey स्वतः overwrite नहीं की गई।" };
    }
    var journey = currentJourney || startCrossRoleJourney(primary.product_id);
    if (!journey) return { ok: false, message: "मुख्य product reference उपलब्ध नहीं है; Cart Preview सुरक्षित है।" };
    var locality = cart.locality || {};
    var nextLocality = {
      district: locality.district || selectedDistrict(),
      block: locality.block || "",
      subdistrict: locality.subdistrict || ""
    };
    var previousSnapshot = journey.cart_preview
      ? JSON.stringify({ items: journey.cart_preview.items || [], locality: journey.cart_preview.locality || {} })
      : "";
    var nextSnapshot = JSON.stringify({ items: rows, locality: nextLocality });
    journey.schema_version = Array.isArray(journey.product_drafts) ? "gramsetu-cross-role-demo/1.2" : "gramsetu-cross-role-demo/1.1";
    journey.locality = {
      district: nextLocality.district,
      block: nextLocality.block,
      subdistrict: nextLocality.subdistrict,
      state: "MP",
      meaning: "SESSION_PREFERENCE_ONLY_NOT_ADDRESS_OR_SERVICEABILITY"
    };
    journey.cart_preview = {
      id: "DEMO-ORDER-PREVIEW-001",
      status: "NOT_SUBMITTED",
      source: "CUSTOMER_CART_SESSION_PREVIEW",
      items: rows,
      reference_count: rows.length,
      quantity_total: rows.reduce(function (sum, item) { return sum + item.quantity; }, 0),
      locality: nextLocality,
      price_total: null,
      stock_reserved: false,
      real_order_created: false,
      payment_started: false
    };
    journey.customer_lifecycle = journey.customer_lifecycle || { cancellation_preview: null, return_preview: null, support_preview: null };
    journey.commercial.order_submission = "NOT_SUBMITTED";
    journey.commercial.payment = "DISABLED";
    if (previousSnapshot !== nextSnapshot) {
      addCrossRoleJourneyEvent(journey, "CUSTOMER_WORKSPACE", "CART_PREVIEW_ATTACHED_TO_SHARED_JOURNEY", "DEMO_ORDER_PREVIEW_NOT_SUBMITTED",
        rows.length + " catalogue references / " + journey.cart_preview.quantity_total + " requested units attached. Area is preference only; no price, stock, reservation, seller notice, real order or payment.");
    }
    return { ok: true, journey: journey, message: previousSnapshot === nextSnapshot
      ? "DEMO-ORDER-PREVIEW-001 पहले से साझा journey से जुड़ा है। Session references और quantities सुरक्षित हैं; कोई वास्तविक order submit नहीं हुआ।"
      : "DEMO-ORDER-PREVIEW-001 साझा journey से जुड़ा। सभी quantities और references session-only हैं; कोई वास्तविक order submit नहीं हुआ।" };
  }
  function recordCustomerLifecyclePreview(action, topic) {
    var journey = getCrossRoleJourney();
    if (!journey || !journey.cart_preview) return "पहले Cart Preview को साझा DEMO journey से जोड़ें।";
    var currentStageIndex = CROSS_ROLE_JOURNEY_STEPS.findIndex(function (step) { return step[0] === journey.stage; });
    var requestIndex = CROSS_ROLE_JOURNEY_STEPS.findIndex(function (step) { return step[0] === "CUSTOMER_REQUEST_PREVIEW_NOT_SUBMITTED"; });
    var deliveryIndex = CROSS_ROLE_JOURNEY_STEPS.findIndex(function (step) { return step[0] === "DELIVERY_COMPLETED_PREVIEW"; });
    var fulfilIndex = CROSS_ROLE_JOURNEY_STEPS.findIndex(function (step) { return step[0] === "SELLER_FULFILMENT_PREVIEW"; });
    var lifecycle = journey.customer_lifecycle || (journey.customer_lifecycle = { cancellation_preview: null, return_preview: null, support_preview: null });
    if (action === "xj-customer-cancel-preview") {
      if (!journey.request_id || currentStageIndex < requestIndex) return "पहले Customer request preview बनाएँ। बिना request reference के cancellation preview उपलब्ध नहीं है.";
      if (currentStageIndex >= fulfilIndex) return "Fulfilment preview शुरू हो चुका है। Cancellation preview अब उपलब्ध नहीं; support preview देखें। कोई वास्तविक cancellation हुआ ही नहीं।";
      if (lifecycle.cancellation_preview) return "Cancellation preview पहले ही session timeline में दर्ज है।";
      lifecycle.cancellation_preview = { status: "CANCELLATION_REQUEST_PREVIEW_NOT_SUBMITTED", created_at: new Date().toISOString() };
      addCrossRoleJourneyEvent(journey, "CUSTOMER_WORKSPACE", "CANCELLATION_REQUEST_PREVIEW_CREATED", lifecycle.cancellation_preview.status, "Session-only preview; no seller notification, stock release, refund or real cancellation.");
      return "Cancellation preview timeline में दर्ज हुआ; कोई वास्तविक order या cancellation नहीं हुआ।";
    }
    if (action === "xj-customer-return-preview") {
      if (currentStageIndex < deliveryIndex) return "Return preview delivery milestone के बाद ही उपलब्ध है। पहले demo delivery और tracking timeline पूरा करें।";
      if (lifecycle.return_preview) return "Return preview पहले ही session timeline में दर्ज है।";
      lifecycle.return_preview = { status: "RETURN_REQUEST_PREVIEW_NOT_SUBMITTED", created_at: new Date().toISOString() };
      addCrossRoleJourneyEvent(journey, "CUSTOMER_WORKSPACE", "RETURN_REQUEST_PREVIEW_CREATED", lifecycle.return_preview.status, "Session-only preview; no reverse pickup, refund, replacement or real return.");
      return "Return preview timeline में दर्ज हुआ; कोई वास्तविक return, pickup या refund नहीं हुआ।";
    }
    if (action === "xj-customer-support-preview") {
      if (lifecycle.support_preview) return "इस demo journey के लिए support preview पहले से दर्ज है।";
      lifecycle.support_preview = {
        status: "CUSTOMER_SUPPORT_PREVIEW_NOT_SUBMITTED",
        topic: String(topic || "General product query").slice(0, 80),
        created_at: new Date().toISOString()
      };
      addCrossRoleJourneyEvent(journey, "CUSTOMER_WORKSPACE", "CUSTOMER_SUPPORT_PREVIEW_CREATED", lifecycle.support_preview.status, "Topic: " + lifecycle.support_preview.topic + ". Preview only; no ticket, message, email, phone number or personal data was sent.");
      return "Support preview साझा timeline में दर्ज हुआ; कोई वास्तविक ticket या message नहीं भेजा गया।";
    }
    return "अज्ञात Customer lifecycle preview action.";
  }

  function renderCustomerLifecyclePanel() {
    var journey = getCrossRoleJourney();
    if (!journey || !journey.cart_preview) return empty("कोई साझा Customer demo order preview नहीं", "Cart Preview को साझा DEMO journey से जोड़ने के बाद यही timeline यहाँ दिखाई देगी।", "▣");
    var cart = journey.cart_preview;
    var stageIndex = CROSS_ROLE_JOURNEY_STEPS.findIndex(function (step) { return step[0] === journey.stage; });
    var fulfilIndex = CROSS_ROLE_JOURNEY_STEPS.findIndex(function (step) { return step[0] === "SELLER_FULFILMENT_PREVIEW"; });
    var deliveryIndex = CROSS_ROLE_JOURNEY_STEPS.findIndex(function (step) { return step[0] === "DELIVERY_COMPLETED_PREVIEW"; });
    var requestIndex = CROSS_ROLE_JOURNEY_STEPS.findIndex(function (step) { return step[0] === "CUSTOMER_REQUEST_PREVIEW_NOT_SUBMITTED"; });
    var lifecycle = journey.customer_lifecycle || {};
    var items = (cart.items || []).map(function (item) {
      return '<li><span>' + esc(item.name) + '<small>' + esc(item.product_id) + '</small></span><b>× ' + esc(item.quantity) + '</b></li>';
    }).join("");
    var events = (journey.events || []).slice(-12).map(function (event) {
      return '<li><span>' + esc(event.actor || "DEMO") + '</span><div><b>' + esc(event.action || "") + '</b><small>' + esc(event.status || "") + ' · ' + esc(event.note || "") + '</small></div></li>';
    }).join("");
    var cancelButton = lifecycle.cancellation_preview
      ? '<button type="button" class="secondary-button" data-gs-action="xj-customer-cancel-preview" disabled>Cancellation preview पहले दर्ज हो चुका है</button>'
      : (journey.request_id && stageIndex >= requestIndex && stageIndex < fulfilIndex
        ? crossRoleJourneyButton("Cancellation preview दर्ज करें", "xj-customer-cancel-preview", "secondary")
        : '<button type="button" class="secondary-button" data-gs-action="xj-customer-cancel-preview" disabled title="पहले Customer request preview बनाएं; fulfilment के बाद cancellation preview बंद हो जाता है।">Cancellation preview · request के बाद</button>');
    var returnButton = stageIndex >= deliveryIndex
      ? crossRoleJourneyButton("Return request preview", "xj-customer-return-preview", "secondary")
      : '<button type="button" class="secondary-button" disabled title="Return preview delivery milestone के बाद ही उपलब्ध है।">Return preview · delivery के बाद</button>';
    return '<section class="gs-card gs-customer-lifecycle" data-testid="customer-order-timeline" data-demo-order-preview="NOT_SUBMITTED">' +
      '<div class="gs-cross-role-heading"><div><small>CUSTOMER · SHARED DEMO TIMELINE</small><h3>DEMO ORDER PREVIEW · NOT SUBMITTED</h3></div>' + chip("PREVIEW ONLY", "warn") + '</div>' +
      '<div class="gs-customer-lifecycle-summary"><span><small>Preview ID</small><b>' + esc(cart.id) + '</b></span><span><small>References / units</small><b>' + esc(cart.reference_count) + ' / ' + esc(cart.quantity_total) + '</b></span><span><small>Area preference</small><b>' + esc([cart.locality && cart.locality.district, cart.locality && cart.locality.block, cart.locality && cart.locality.subdistrict].filter(Boolean).join(" · ") || "दर्ज नहीं") + '</b></span><span><small>Price</small><b>Not determined</b></span></div>' +
      '<div class="gs-customer-lifecycle-columns"><section><h4>चुने गए references</h4><ul class="gs-customer-lifecycle-items">' + items + '</ul></section><section><h4>Lifecycle readiness</h4><div class="gs-customer-lifecycle-gates"><span>Seller · NOT VERIFIED</span><span>Price · QUOTE PENDING</span><span>Stock · NOT RESERVED</span><span>Delivery · DEMO ONLY</span><span>Payment · DISABLED</span></div></section></div>' +
      '<div class="gs-customer-lifecycle-actions">' + cancelButton + returnButton + '<button type="button" class="secondary-button" data-gs-action="xj-customer-support-preview">Support preview दर्ज करें</button></div>' +
      (lifecycle.cancellation_preview ? '<p class="gs-image-warning" data-testid="cancel-preview-state">' + esc(lifecycle.cancellation_preview.status) + '</p>' : '') +
      (lifecycle.return_preview ? '<p class="gs-image-warning" data-testid="return-preview-state">' + esc(lifecycle.return_preview.status) + '</p>' : '') +
      (lifecycle.support_preview ? '<p class="gs-image-warning" data-testid="support-preview-state">' + esc(lifecycle.support_preview.status) + ' · ' + esc(lifecycle.support_preview.topic) + '</p>' : '') +
      '<details class="gs-customer-lifecycle-events" open><summary>Shared journey event timeline · ' + (journey.events || []).length + '</summary><ol>' + events + '</ol></details>' +
      '<p class="gs-form-note">यह synthetic browser-session preview है। कोई actual order, seller communication, cancellation, return, support ticket, refund, parcel, payment या personal customer data नहीं बनाया/भेजा गया।</p></section>';
  }


  function cleanSharedDraftText(value, limit) {
    return String(value == null ? "" : value).replace(/\s+/g, " ").trim().slice(0, limit || 240);
  }

  function sharedDraftSourceOptions(recs) {
    var all = state.catalogue && Array.isArray(state.catalogue.records) ? state.catalogue.records : (recs || []);
    all = all.filter(function (record) {
      return record && record.id && record.kind !== "service" && record.category_group !== "services";
    });
    var query = String(state.producerSourceQuery || "").trim().toLocaleLowerCase("en-IN");
    var matches = query ? all.filter(function (record) {
      var haystack = [record.id, record.name, record.category, record.category_group, record.description]
        .map(function (value) { return String(value || "").toLocaleLowerCase("en-IN"); }).join(" ");
      return haystack.indexOf(query) >= 0;
    }) : all;
    state.producerSourceMatchCount = matches.length;
    var limit = Math.max(48, Math.min(240, Number(state.producerSourceLimit) || 48));
    var list = matches.slice(0, limit);
    function addPinned(productId) {
      if (!productId || list.some(function (record) { return String(record.id) === String(productId); })) return;
      var record = all.find(function (candidate) { return String(candidate.id) === String(productId); });
      if (!record) return;
      if (query) {
        var haystack = [record.id, record.name, record.category, record.category_group, record.description]
          .map(function (value) { return String(value || "").toLocaleLowerCase("en-IN"); }).join(" ");
        if (haystack.indexOf(query) < 0) return;
      }
      list.push(record);
    }
    var journey = getCrossRoleJourney();
    if (journey && journey.product) addPinned(journey.product.id);
    if (journey && journey.cart_preview) (journey.cart_preview.items || []).forEach(function (item) { addPinned(item.product_id); });
    if (journey && Array.isArray(journey.product_drafts)) journey.product_drafts.forEach(function (draft) {
      addPinned(draft && draft.source_reference && draft.source_reference.product_id);
    });
    if (state.activeProductDraftId) {
      var activeDraft = getSharedProductDraft(state.activeProductDraftId, journey);
      if (activeDraft && activeDraft.source_reference) addPinned(activeDraft.source_reference.product_id);
    }
    state.producerSourceVisibleCount = list.length;
    return list;
  }

    function sharedProductDraftId(productId) {
    return "DEMO-PRODUCT-DRAFT-" + String(productId || "").replace(/[^A-Za-z0-9_-]/g, "-");
  }

  function ensureSharedProductDraftJourney(productId) {
    var record = cartProductRecord(productId);
    if (!record) return { ok: false, message: "यह catalogue source reference उपलब्ध नहीं है या product record नहीं है।" };
    var journey = getCrossRoleJourney();
    if (!journey) journey = startCrossRoleJourney(String(record.id));
    if (!journey) return { ok: false, message: "Shared demo journey शुरू नहीं हो सकी; कोई product draft नहीं बनाया गया।" };
    if (!Array.isArray(journey.product_drafts)) journey.product_drafts = [];
    journey.schema_version = "gramsetu-cross-role-demo/1.2";
    return { ok: true, journey: journey, source: record };
  }

  function getSharedProductDraft(draftId, journey) {
    journey = journey || getCrossRoleJourney();
    if (!journey || !Array.isArray(journey.product_drafts)) return null;
    return journey.product_drafts.find(function (draft) { return draft && draft.id === draftId; }) || null;
  }

  function createOrOpenSharedProductDraft(productId) {
    var result = ensureSharedProductDraftJourney(productId);
    if (!result.ok) return result;
    var journey = result.journey;
    var record = result.source;
    var draftId = sharedProductDraftId(record.id);
    var draft = getSharedProductDraft(draftId, journey);
    var created = !draft;
    if (!draft) {
      draft = {
        id: draftId,
        entity_type: "DEMO_PRODUCT_DRAFT",
        source_reference: {
          product_id: String(record.id),
          name: String(record.name || ""),
          category: String(record.category || ""),
          division: String(record.category_group || ""),
          record_type: String(record.record_type || ""),
          source_url: String(record.source_url || ""),
          catalogue_image_state: String(record.image_evidence && record.image_evidence.match_status || "NOT_RECORDED"),
          meaning: "CATALOGUE_REFERENCE_ONLY_NOT_SELLER_OWNERSHIP_OR_ORIGIN_PROOF"
        },
        product_family: {
          name: String(record.name || ""),
          product_form: "",
          variant_or_grade: "",
          pack_or_unit: "",
          material_or_ingredients: "",
          specifications: "",
          activity_stage_claim: "NOT_STATED"
        },
        producer_evidence_references: {
          authority: "",
          origin_activity: "",
          product_identity: "",
          compliance: "",
          media_rights: ""
        },
        evidence_status: {
          authority: "NOT_PROVIDED",
          origin_activity: "NOT_PROVIDED",
          product_identity: "NOT_PROVIDED",
          compliance: "NOT_PROVIDED",
          media_rights: "NOT_PROVIDED"
        },
        producer_draft_status: "DRAFT_INCOMPLETE_PREVIEW",
        producer_revision: 0,
        seller_review: {
          status: "PENDING_SELLER_REVIEW",
          note: "",
          updated_at: null
        },
        listing_readiness: {
          status: "NOT_READY_FOR_LISTING",
          exact_sku: "NOT_ISSUED",
          authorised_price: "QUOTE_PENDING",
          inventory: "NOT_RECORDED",
          serviceability: "NOT_VERIFIED",
          publication: "NOT_PUBLISHED"
        },
        created_at: new Date().toISOString(),
        local_events: [],
        updated_at: new Date().toISOString()
      };
      journey.product_drafts.unshift(draft);
      addCrossRoleJourneyEvent(
        journey,
        "PRODUCER_WORKSPACE",
        "SHARED_PRODUCT_DRAFT_CREATED",
        "DRAFT_INCOMPLETE_PREVIEW",
        "Synthetic draft " + draftId + " created from catalogue reference " + record.id + "; producer ownership, origin, exact SKU, evidence, seller authority, price and stock remain unverified."
      );
    }
    state.activeProductDraftId = draftId;
    persistCrossRoleJourney();
    return {
      ok: true,
      journey: journey,
      draft: draft,
      created: created,
      message: created
        ? "Shared draft " + draftId + " बनाया गया। Catalogue reference ownership, origin, exact SKU या seller approval का प्रमाण नहीं है."
        : "Shared draft " + draftId + " पहले से मौजूद है; वही stable draft खोला गया। कोई duplicate नहीं बनाया गया."
    };
  }

  function updateSharedProductDraftFromForm(draftId, editorRoot) {
    var journey = getCrossRoleJourney();
    var draft = getSharedProductDraft(draftId, journey);
    if (!draft) return { ok: false, message: "Shared product draft नहीं मिला; कोई data save नहीं हुआ।" };
    state.activeProductDraftId = draft.id;
    var isActiveJourneyDraft = !!(journey.product && draft.source_reference && String(journey.product.id) === String(draft.source_reference.product_id));
    editorRoot = editorRoot || Array.prototype.slice.call(document.querySelectorAll('[data-testid="producer-shared-draft-editor"]')).find(function (node) {
      return node.getAttribute("data-draft-id") === String(draft.id);
    });
    if (!editorRoot || editorRoot.getAttribute("data-draft-id") !== String(draft.id)) return { ok: false, draft: draft, message: "चुने गए shared draft की exact Producer editor identity match नहीं हुई; गलत draft में कोई field save नहीं की गई।" };
    function read(id, limit) {
      var node = editorRoot.querySelector("#" + id);
      return cleanSharedDraftText(node && node.value, limit);
    }
    var priorReview = draft.seller_review && draft.seller_review.status || "PENDING_SELLER_REVIEW";
    var requiresProducerRevision = priorReview === "NEEDS_INFORMATION_PREVIEW" ||
      priorReview === "REVIEWED_IN_DEMO_NOT_APPROVED" ||
      priorReview === "LISTING_REVIEW_STARTED_PREVIEW_NOT_APPROVED";
    var previousSnapshot = JSON.stringify({
      product_family: draft.product_family || {},
      producer_evidence_references: draft.producer_evidence_references || {}
    });
    var nextFamily = {
      name: read("gs-producer-draft-family", 180) || draft.source_reference.name,
      product_form: read("gs-producer-draft-form", 120),
      variant_or_grade: read("gs-producer-draft-variant", 120),
      pack_or_unit: read("gs-producer-draft-pack", 100),
      material_or_ingredients: read("gs-producer-draft-materials", 240),
      specifications: read("gs-producer-draft-specifications", 500),
      activity_stage_claim: read("gs-producer-draft-activity-stage", 40) || "NOT_STATED"
    };
    var nextEvidence = {
      authority: read("gs-producer-evidence-authority", 180),
      origin_activity: read("gs-producer-evidence-origin", 180),
      product_identity: read("gs-producer-evidence-identity", 180),
      compliance: read("gs-producer-evidence-compliance", 180),
      media_rights: read("gs-producer-evidence-media", 180)
    };
    var nextSnapshot = JSON.stringify({
      product_family: nextFamily,
      producer_evidence_references: nextEvidence
    });
    var producerContentChanged = previousSnapshot !== nextSnapshot;
    if (requiresProducerRevision && !producerContentChanged) {
      return {
        ok: false,
        draft: draft,
        message: priorReview === "NEEDS_INFORMATION_PREVIEW"
          ? "Seller ने अतिरिक्त evidence मांगा है। पुनः Seller review से पहले कम-से-कम एक product field या evidence reference वास्तविक रूप से बदलें। बिना बदलाव का Save revision नहीं माना जाएगा।"
          : "Seller का पिछला review तभी reset होगा जब Producer shared draft में वास्तविक बदलाव करे।"
      };
    }
    draft.product_family = nextFamily;
    draft.producer_evidence_references = nextEvidence;
    draft.producer_revision = Math.max(0, Number(draft.producer_revision) || 0) + (producerContentChanged ? 1 : 0);
    Object.keys(draft.evidence_status).forEach(function (key) {
      draft.evidence_status[key] = draft.producer_evidence_references[key]
        ? "REFERENCE_PROVIDED_NOT_VERIFIED"
        : "NOT_PROVIDED";
    });
    var familyData = draft.product_family;
    var requiredFieldChecks = {
      product_family_name: !!familyData.name,
      product_form: !!familyData.product_form,
      variant_or_grade: !!familyData.variant_or_grade,
      pack_or_unit: !!familyData.pack_or_unit,
      specifications: !!familyData.specifications
    };
    var requiredEvidenceChecks = {};
    Object.keys(draft.producer_evidence_references).forEach(function (key) {
      requiredEvidenceChecks[key] = !!draft.producer_evidence_references[key];
    });
    var missingRequiredFields = Object.keys(requiredFieldChecks).filter(function (key) { return !requiredFieldChecks[key]; });
    var missingEvidenceReferences = Object.keys(requiredEvidenceChecks).filter(function (key) { return !requiredEvidenceChecks[key]; });
    var requiredFieldsPresent = missingRequiredFields.length === 0;
    var requiredEvidenceReferencesPresent = missingEvidenceReferences.length === 0;
    var minimumFieldsPresent = requiredFieldsPresent && requiredEvidenceReferencesPresent;
    draft.readiness_validation = {
      checked_at: new Date().toISOString(),
      required_fields: requiredFieldChecks,
      evidence_references: requiredEvidenceChecks,
      missing_required_fields: missingRequiredFields,
      missing_evidence_references: missingEvidenceReferences,
      ready_for_seller_review: minimumFieldsPresent,
      meaning: "REFERENCE_PRESENCE_ONLY_NOT_EVIDENCE_VERIFICATION_OR_LISTING_APPROVAL"
    };
    draft.producer_draft_status = minimumFieldsPresent ? "DRAFT_READY_FOR_SELLER_REVIEW_PREVIEW" : "DRAFT_INCOMPLETE_PREVIEW";
    draft.listing_readiness.status = minimumFieldsPresent ? "SELLER_REVIEW_CAN_START_PREVIEW" : "NOT_READY_FOR_LISTING";
    if (requiresProducerRevision) {
      draft.seller_review = draft.seller_review || { status: "PENDING_SELLER_REVIEW", note: "", updated_at: null };
      draft.seller_review.status = "PENDING_SELLER_REVIEW";
      draft.seller_review.note = "";
      draft.seller_review.updated_at = null;
      draft.seller_review.resubmitted_revision = draft.producer_revision;
      draft.seller_review.revision_required = false;
      var sellerStageIndex = CROSS_ROLE_JOURNEY_STEPS.findIndex(function (step) { return step[0] === "SELLER_LISTING_DRAFT_PREVIEW"; });
      var currentStageIndex = CROSS_ROLE_JOURNEY_STEPS.findIndex(function (step) { return step[0] === journey.stage; });
      if (isActiveJourneyDraft && sellerStageIndex >= 0 && currentStageIndex >= sellerStageIndex) {
        var invalidatedStage = journey.stage;
        journey.stage = "PRODUCER_DRAFT_PREVIEW";
        var invalidatedOpsReview = ensureOpsJourneyReview(journey);
        if (invalidatedOpsReview.status !== "PENDING_OPERATIONS_REVIEW" || invalidatedOpsReview.disposition !== "NOT_RECORDED") {
          var priorOpsDisposition = invalidatedOpsReview.disposition;
          invalidatedOpsReview.status = "PENDING_OPERATIONS_REVIEW";
          invalidatedOpsReview.disposition = "INVALIDATED_AFTER_PRODUCER_EDIT";
          invalidatedOpsReview.note = "A newer Producer revision invalidated the prior Operations checklist disposition. Fresh Seller and Operations review is required.";
          invalidatedOpsReview.reviewed_at = null;
          invalidatedOpsReview.held_at = null;
          invalidatedOpsReview.updated_at = new Date().toISOString();
          addCrossRoleJourneyEvent(
            journey,
            "OPERATIONS_WORKSPACE",
            "OPS_REVIEW_INVALIDATED_AFTER_PRODUCER_EDIT",
            invalidatedOpsReview.status,
            invalidatedOpsReview.review_id + " · prior disposition " + priorOpsDisposition + " is stale after Producer revision " + draft.producer_revision + "; a fresh Operations checklist is required."
          );
        }
        addCrossRoleJourneyEvent(
          journey,
          "PRODUCER_WORKSPACE",
          "SELLER_REVIEW_INVALIDATED_AFTER_PRODUCER_EDIT",
          "PENDING_SELLER_REVIEW",
          "Producer edited shared draft " + draft.id + " after Seller disposition. The previous Seller decision is stale; journey rewound from " + invalidatedStage + " to PRODUCER_DRAFT_PREVIEW."
        );
      } else if (isActiveJourneyDraft && priorReview === "NEEDS_INFORMATION_PREVIEW") {
        addCrossRoleJourneyEvent(
          journey,
          "PRODUCER_WORKSPACE",
          "PRODUCER_REVISION_SUBMITTED_AFTER_EVIDENCE_REQUEST",
          draft.producer_draft_status,
          "Producer changed shared draft " + draft.id + " after Seller requested more evidence. Revision " + draft.producer_revision + " now awaits a fresh Seller review."
        );
      }
    }
    if (isActiveJourneyDraft && minimumFieldsPresent && journey.stage === "REFERENCE_SELECTED") {
      journey.stage = "PRODUCER_DRAFT_PREVIEW";
    } else if (isActiveJourneyDraft && !minimumFieldsPresent && journey.stage === "SELLER_LISTING_DRAFT_PREVIEW") {
      var incompleteStageBeforeSave = journey.stage;
      journey.stage = "PRODUCER_DRAFT_PREVIEW";
      addCrossRoleJourneyEvent(journey, "PRODUCER_WORKSPACE", "ACTIVE_PRODUCT_DRAFT_BECAME_INCOMPLETE", "DRAFT_INCOMPLETE_PREVIEW",
        "Active journey draft " + draft.id + " became incomplete and requires Producer completion before Seller review; stage rewound from " + incompleteStageBeforeSave + ".");
    }
    draft.updated_at = new Date().toISOString();
    var draftSaveNote = "Draft " + draft.id + " revision " + draft.producer_revision + " saved in this browser session. Evidence locators remain unverified; no exact SKU, price, stock or public listing was created.";
    draft.local_events = Array.isArray(draft.local_events) ? draft.local_events : [];
    draft.local_events.push({ at: draft.updated_at, actor: "PRODUCER_WORKSPACE", action: "SHARED_PRODUCT_DRAFT_SAVED", status: draft.producer_draft_status, revision: draft.producer_revision, note: draftSaveNote });
    if (draft.local_events.length > 30) draft.local_events = draft.local_events.slice(-30);
    persistCrossRoleJourney();
    if (isActiveJourneyDraft) {
      addCrossRoleJourneyEvent(journey, "PRODUCER_WORKSPACE", "SHARED_PRODUCT_DRAFT_SAVED", draft.producer_draft_status, draftSaveNote);
    }
    return {
      ok: true,
      draft: draft,
      message: draft.producer_draft_status + " · revision " + draft.producer_revision + " · " + draft.id + " · evidence references are not verified."
    };
  }
  function updateSharedProductDraftSellerReview(draftId, decision) {
    var journey = getCrossRoleJourney();
    var draft = getSharedProductDraft(draftId, journey);
    if (!draft) return { ok: false, message: "Seller review के लिए shared draft नहीं मिला।" };
    var review = draft.seller_review || (draft.seller_review = { status: "PENDING_SELLER_REVIEW", note: "", updated_at: null });
    var priorStatus = review.status || "PENDING_SELLER_REVIEW";
    if (decision !== "review" && decision !== "request-evidence") {
      return { ok: false, message: "अज्ञात Seller review action; draft नहीं बदला गया।" };
    }
    if (!journey.product || String(journey.product.id) !== String(draft.source_reference.product_id)) {
      return { ok: false, message: "यह draft active shared journey के catalogue source से match नहीं करता। Seller disposition दर्ज नहीं की गई।" };
    }
    if (journey.stage !== "SELLER_LISTING_DRAFT_PREVIEW") {
      return { ok: false, message: "पहले इसी Producer draft का Seller listing-review preview शुरू करें। दूसरे workflow stage पर Seller disposition उपलब्ध नहीं है।" };
    }
    if (draft.producer_draft_status !== "DRAFT_READY_FOR_SELLER_REVIEW_PREVIEW") {
      return { ok: false, message: "Producer revision अभी Seller review के लिए तैयार नहीं है। Required fields और पाँच evidence-reference locators पूरे होने चाहिए।" };
    }
    if (priorStatus === "NEEDS_INFORMATION_PREVIEW") {
      return { ok: false, message: "Seller ने अतिरिक्त evidence मांगा है। Producer की वास्तविक revision और resubmission के बाद ही Seller दोबारा review कर सकता है।" };
    }
    if (priorStatus === "REVIEWED_IN_DEMO_NOT_APPROVED") {
      return { ok: false, message: "यह Producer revision पहले ही Seller द्वारा review की जा चुकी है। नई समीक्षा से पहले Producer को draft में वास्तविक बदलाव करना होगा।" };
    }
    var noteNode = document.getElementById("gs-seller-draft-review-note");
    var note = cleanSharedDraftText(noteNode && noteNode.value, 300);
    if (decision === "request-evidence") {
      review.status = "NEEDS_INFORMATION_PREVIEW";
      review.note = note || "अतिरिक्त source/evidence references की मानवीय जाँच आवश्यक है।";
      review.requested_revision = Number(draft.producer_revision) || 0;
      review.revision_required = true;
      draft.producer_draft_status = "PRODUCER_REVISION_REQUIRED_PREVIEW";
      draft.listing_readiness.status = "NEEDS_MORE_EVIDENCE_PREVIEW";
    } else {
      if (priorStatus !== "PENDING_SELLER_REVIEW" && priorStatus !== "LISTING_REVIEW_STARTED_PREVIEW_NOT_APPROVED") {
        return { ok: false, message: "Current Seller disposition से नया review action उपलब्ध नहीं है। पहले Producer revision आवश्यक है।" };
      }
      review.status = "REVIEWED_IN_DEMO_NOT_APPROVED";
      review.note = note || "Preview review दर्ज; यह listing approval या publication नहीं है।";
      review.reviewed_revision = Number(draft.producer_revision) || 0;
      review.revision_required = false;
      draft.listing_readiness.status = "REVIEWED_IN_DEMO_NOT_APPROVED";
    }
    review.updated_at = new Date().toISOString();
    draft.listing_readiness.publication = "NOT_PUBLISHED";
    draft.listing_readiness.authorised_price = "QUOTE_PENDING";
    draft.listing_readiness.inventory = "NOT_RECORDED";
    if (decision === "request-evidence") {
      var sellerStageIndex = CROSS_ROLE_JOURNEY_STEPS.findIndex(function (step) { return step[0] === "SELLER_LISTING_DRAFT_PREVIEW"; });
      var currentStageIndex = CROSS_ROLE_JOURNEY_STEPS.findIndex(function (step) { return step[0] === journey.stage; });
      if (currentStageIndex >= sellerStageIndex) {
        var priorStage = journey.stage;
        journey.stage = "PRODUCER_DRAFT_PREVIEW";
        addCrossRoleJourneyEvent(
          journey,
          "SELLER_WORKSPACE",
          "PRODUCER_REVISION_REQUESTED_PREVIEW",
          "NEEDS_INFORMATION_PREVIEW",
          "Seller requested more source/evidence references for shared draft " + draft.id + " at Producer revision " + (draft.producer_revision || 0) + ". Journey rewound from " + priorStage + "; Producer must submit a changed revision before Seller can review again."
        );
      }
    } else if (journey.stage === "REFERENCE_SELECTED" || journey.stage === "PRODUCER_DRAFT_PREVIEW") {
      journey.stage = "SELLER_LISTING_DRAFT_PREVIEW";
    }
    draft.updated_at = new Date().toISOString();
    addCrossRoleJourneyEvent(
      journey,
      "SELLER_WORKSPACE",
      decision === "request-evidence" ? "SELLER_REQUESTED_MORE_EVIDENCE_PREVIEW" : "SELLER_REVIEWED_DRAFT_IN_DEMO",
      review.status,
      "Draft " + draft.id + " reviewed in a session-only preview; no seller approval, listing publication, SKU issuance, price, stock, reservation or serviceability decision."
    );
    return {
      ok: true,
      draft: draft,
      message: review.status + " · " + draft.id + " · no listing was approved or published."
    };
  }
  function sharedDraftInput(label, id, value, placeholder, maxLength) {
    return '<label class="gs-shared-draft-field" for="' + esc(id) + '"><span>' + esc(label) + '</span><input class="gs-field" type="text" id="' + esc(id) + '" maxlength="' + String(maxLength || 180) + '" value="' + esc(value || "") + '" placeholder="' + esc(placeholder || "") + '"></label>';
  }

  function sharedDraftTextarea(label, id, value, placeholder, maxLength) {
    return '<label class="gs-shared-draft-field gs-shared-draft-field-wide" for="' + esc(id) + '"><span>' + esc(label) + '</span><textarea class="gs-field" id="' + esc(id) + '" rows="3" maxlength="' + String(maxLength || 500) + '" placeholder="' + esc(placeholder || "") + '">' + esc(value || "") + '</textarea></label>';
  }

  function renderProducerSharedProductDraftPanel(recs) {
    var journey = getCrossRoleJourney();
    var drafts = journey && Array.isArray(journey.product_drafts) ? journey.product_drafts : [];
    var sources = sharedDraftSourceOptions(recs);
    var selectedDraft = drafts.find(function (draft) { return draft.id === state.activeProductDraftId; }) || drafts[0] || null;
    var selectedSourceId = selectedDraft ? selectedDraft.source_reference.product_id : (journey && journey.product ? journey.product.id : (sources[0] && sources[0].id || ""));
    if (!sources.some(function (record) { return String(record.id) === String(selectedSourceId); })) {
      selectedSourceId = sources.length ? sources[0].id : "";
    }
    var sourceOptions = sources.map(function (record) {
      return '<option value="' + esc(record.id) + '"' + (String(record.id) === String(selectedSourceId) ? " selected" : "") + '>' + esc(record.id + " · " + record.name) + '</option>';
    }).join("");
    var draftCards = drafts.map(function (draft) {
      return '<article class="gs-shared-draft-row" data-testid="shared-product-draft" data-draft-id="' + esc(draft.id) + '"><div><b>' + esc(draft.product_family && draft.product_family.name || draft.source_reference.name) + '</b><small>' + esc(draft.id) + ' · Source ' + esc(draft.source_reference.product_id) + '</small></div><div>' + chip(draft.producer_draft_status || "DRAFT_PREVIEW", "warn") + '</div>' + action("Open in Producer", "ws-shared-draft-open", "ghost", 'data-draft-id="' + esc(draft.id) + '"') + '</article>';
    }).join("");
    var editor = "";
    if (selectedDraft) {
      var p = selectedDraft.product_family || {};
      var e = selectedDraft.producer_evidence_references || {};
      editor =
        '<section class="gs-shared-draft-editor" data-testid="producer-shared-draft-editor" data-draft-id="' + esc(selectedDraft.id) + '" data-draft-revision="' + esc(selectedDraft.producer_revision || 0) + '">' +
          '<div class="gs-shared-draft-heading"><div><p class="gs-kicker">PRODUCER · SESSION DRAFT</p><h4>' + esc(selectedDraft.id) + '</h4><small>Source reference: ' + esc(selectedDraft.source_reference.product_id) + ' · ' + esc(selectedDraft.source_reference.name) + '</small></div>' + chip(selectedDraft.producer_draft_status || "DRAFT_INCOMPLETE_PREVIEW", "warn") + '</div>' +
          '<p class="gs-form-note">Catalogue reference केवल discovery/source context है। यह producer ownership, maker identity, product origin या exact sellable SKU प्रमाणित नहीं करता।</p>' +
          '<div class="gs-form-grid">' +
            sharedDraftInput("Product family / working name", "gs-producer-draft-family", p.name, "Source name से prefilled; editable", 180) +
            sharedDraftInput("Product form / physical form", "gs-producer-draft-form", p.product_form, "जैसे whole, flour, pouch, woven stole", 120) +
            sharedDraftInput("Proposed variant / grade", "gs-producer-draft-variant", p.variant_or_grade, "जैसे grade, size, weave, flavour", 120) +
            sharedDraftInput("Pack / unit description", "gs-producer-draft-pack", p.pack_or_unit, "जैसे 500 g pouch / one piece", 100) +
            '<label class="gs-shared-draft-field" for="gs-producer-draft-activity-stage"><span>Producer activity-stage claim</span><select class="gs-field" id="gs-producer-draft-activity-stage">' +
              ["NOT_STATED", "GROWN", "MADE", "PROCESSED", "PACKED"].map(function (stage) { return '<option value="' + stage + '"' + (String(p.activity_stage_claim || "NOT_STATED") === stage ? " selected" : "") + '>' + stage + '</option>'; }).join("") +
            '</select></label>' +
            sharedDraftTextarea("Materials / ingredients / construction", "gs-producer-draft-materials", p.material_or_ingredients, "Category-appropriate non-sensitive description", 240) +
            sharedDraftTextarea("Specifications / attributes", "gs-producer-draft-specifications", p.specifications, "Dimensions, grade, material, shelf-life or other relevant specs", 500) +
            renderProductSpecificationsAssist() +
          '</div>' +
          '<h4>Evidence reference checklist</h4><p class="gs-form-note">यहाँ केवल reference ID या non-sensitive source URL/locator दें। File upload, private identity documents और verification इस phase में enabled नहीं हैं। Any entered reference remains UNVERIFIED.</p>' +
          '<div class="gs-form-grid">' +
            sharedDraftInput("Producer / organisation authority reference", "gs-producer-evidence-authority", e.authority, "Reference ID or public URL only", 180) +
            sharedDraftInput("Origin / activity evidence reference", "gs-producer-evidence-origin", e.origin_activity, "Reference ID or public URL only", 180) +
            sharedDraftInput("Product identity / specification reference", "gs-producer-evidence-identity", e.product_identity, "Reference ID or public URL only", 180) +
            sharedDraftInput("Category compliance / label reference", "gs-producer-evidence-compliance", e.compliance, "Reference ID or public URL only", 180) +
            sharedDraftInput("Media source / rights permission reference", "gs-producer-evidence-media", e.media_rights, "Reference ID or public URL only", 180) +
          '</div>' +
          '<div class="gs-shared-draft-gates"><span>Exact sellable SKU · NOT_ISSUED</span><span>Producer authority · ' + esc(selectedDraft.evidence_status.authority || "NOT_PROVIDED") + '</span><span>Origin / activity · ' + esc(selectedDraft.evidence_status.origin_activity || "NOT_PROVIDED") + '</span><span>Product identity · ' + esc(selectedDraft.evidence_status.product_identity || "NOT_PROVIDED") + '</span><span>Compliance · ' + esc(selectedDraft.evidence_status.compliance || "NOT_PROVIDED") + '</span><span>Media rights · ' + esc(selectedDraft.evidence_status.media_rights || "NOT_PROVIDED") + '</span><span>Required fields · ' + (selectedDraft.readiness_validation && selectedDraft.readiness_validation.ready_for_seller_review ? "PRESENT" : "MISSING / NOT CHECKED") + '</span><span>Missing required inputs · ' + esc((selectedDraft.readiness_validation && selectedDraft.readiness_validation.missing_required_fields || []).join(", ") || "none recorded") + '</span><span>Missing evidence references · ' + esc((selectedDraft.readiness_validation && selectedDraft.readiness_validation.missing_evidence_references || []).join(", ") || "none recorded") + '</span><span>Seller listing · NOT_PUBLISHED</span><span>Producer revision · ' + esc(selectedDraft.producer_revision || 0) + '</span></div>' +
          (selectedDraft.seller_review && selectedDraft.seller_review.status === "NEEDS_INFORMATION_PREVIEW"
            ? '<div class="gs-image-warning" data-testid="producer-revision-required">Seller revision requested: ' + esc(selectedDraft.seller_review.note || "अतिरिक्त evidence आवश्यक") + '. Draft में वास्तविक बदलाव करें और फिर Save करें।</div>'
            : '') +
          '<div class="gs-action-row">' + action("Save Producer draft preview", "ws-shared-draft-save", "primary", 'data-draft-id="' + esc(selectedDraft.id) + '"') + '</div>' +
        '</section>';
    }
    var noResults = sources.length ? "" : '<p class="gs-form-note" data-testid="producer-source-empty">इस search में कोई product catalogue reference नहीं मिला। Query बदलें या Reset करें। Service records search results में शामिल नहीं हैं।</p>';
    var more = sources.length < Number(state.producerSourceMatchCount || 0)
      ? action("अगले परिणाम", "ws-shared-draft-more", "ghost")
      : "";
    var totalRecords = state.catalogue && Array.isArray(state.catalogue.records) ? state.catalogue.records.length : sources.length;
    return '<section class="gs-card gs-shared-draft-workspace" data-testid="producer-shared-draft-panel">' +
      '<div class="gs-section-title"><div><p class="gs-kicker">CONNECTED PRODUCER → SELLER WORKFLOW</p><h3>Product family & exact-form draft</h3></div>' + chip("SESSION ONLY", "warn") + '</div>' +
      '<p>पूरा catalogue searchable है। Product family, physical form, variant, unit और specifications का editable draft बनेगा; exact SKU और ownership अभी issue/verify नहीं होते।</p>' +
      '<div class="gs-shared-draft-source">' +
        '<label for="gs-producer-source-search">पूरे product catalogue में खोजें · ' + esc(totalRecords) + ' total source records</label>' +
        '<div class="gs-shared-draft-search-row"><input class="gs-field" id="gs-producer-source-search" type="search" maxlength="120" value="' + esc(state.producerSourceQuery || "") + '" placeholder="Product ID, product name या category खोजें"><div class="gs-action-row">' +
          action("खोजें", "ws-shared-draft-search", "ghost") +
          action("Reset", "ws-shared-draft-search-reset", "ghost") +
        '</div></div>' +
        '<p class="gs-form-note" data-testid="producer-source-count">Showing ' + sources.length + ' of ' + Number(state.producerSourceMatchCount || 0) + ' matching product references. Search covers the complete catalogue; service records are excluded.</p>' +
        '<label for="gs-producer-source-reference">Catalogue source reference</label><select class="gs-field" id="gs-producer-source-reference">' + (sourceOptions || '<option value="">कोई matching source reference नहीं</option>') + '</select>' +
        '<div class="gs-action-row">' + action("Create / open shared draft", "ws-shared-draft-create", "primary", sources.length ? "" : 'disabled aria-disabled="true"') + more + '</div>' +
        noResults +
      '</div>' +
      (draftCards ? '<h4>Shared drafts</h4><div class="gs-shared-draft-list">' + draftCards + '</div>' : empty("अभी कोई shared Producer draft नहीं", "Source reference चुनकर draft बनाएं; वही ID Seller review में दिखेगी।", "▤")) +
      editor +
    '</section>';
  }

  
  function renderSellerSharedProductDraftPanel() {
    var journey = getCrossRoleJourney();
    var drafts = journey && Array.isArray(journey.product_drafts) ? journey.product_drafts : [];
    if (!drafts.length) {
      return '<section class="gs-card gs-shared-draft-workspace" data-testid="seller-shared-draft-panel"><div class="gs-section-title"><div><p class="gs-kicker">SELLER · SHARED SOURCE REVIEW</p><h3>Producer draft review</h3></div>' + chip("NO SHARED DRAFT", "info") + '</div><p>Producer workspace से किसी catalogue reference का session-only product draft बनने पर वही stable ID यहाँ दिखाई देगी।</p>' + link("Producer drafts खोलें", "#/workspace/producer/products", "primary") + '</section>';
    }
    var active = drafts.find(function (draft) { return draft.id === state.activeProductDraftId; }) || drafts[0];
    state.activeProductDraftId = active.id;
    var rows = drafts.map(function (draft) {
      return '<article class="gs-shared-draft-row" data-testid="seller-shared-draft-row" data-draft-id="' + esc(draft.id) + '"><div><b>' + esc(draft.product_family && draft.product_family.name || draft.source_reference.name) + '</b><small>' + esc(draft.id) + ' · Source ' + esc(draft.source_reference.product_id) + '</small></div>' + chip(draft.seller_review && draft.seller_review.status || "PENDING_SELLER_REVIEW", "warn") + action("Review this draft", "ws-shared-draft-review-open", "ghost", 'data-draft-id="' + esc(draft.id) + '"') + '</article>';
    }).join("");
    var review = active.seller_review || {};
    var family = active.product_family || {};
    var evidence = active.evidence_status || {};
    var evidenceRefs = active.producer_evidence_references || {};
    var evidenceRows = [
      ["authority", "Producer / organisation authority"],
      ["origin_activity", "Origin / activity"],
      ["product_identity", "Product identity / specification"],
      ["compliance", "Category compliance / label"],
      ["media_rights", "Media source / rights"]
    ].map(function (entry) {
      var key = entry[0];
      return '<li><span>' + esc(entry[1]) + '</span><b>' + esc(evidenceRefs[key] || "NOT_PROVIDED") + '</b><small>' + esc(evidence[key] || "NOT_PROVIDED") + '</small></li>';
    }).join("");
    var activeMatchesJourney = !!(journey && journey.product && active.source_reference && String(journey.product.id) === String(active.source_reference.product_id));
    var canAct = activeMatchesJourney && journey.stage === "SELLER_LISTING_DRAFT_PREVIEW" &&
      active.producer_draft_status === "DRAFT_READY_FOR_SELLER_REVIEW_PREVIEW" &&
      review.status !== "NEEDS_INFORMATION_PREVIEW" &&
      review.status !== "REVIEWED_IN_DEMO_NOT_APPROVED";
    var disabledReason = !activeMatchesJourney
      ? "यह draft active journey के source product से match नहीं करता।"
      : journey.stage !== "SELLER_LISTING_DRAFT_PREVIEW"
        ? "पहले shared journey में Seller listing-review preview शुरू करें।"
        : review.status === "NEEDS_INFORMATION_PREVIEW" || active.producer_draft_status === "PRODUCER_REVISION_REQUIRED_PREVIEW"
          ? "Producer की वास्तविक revision और resubmission लंबित है।"
          : review.status === "REVIEWED_IN_DEMO_NOT_APPROVED"
            ? "नई Seller review से पहले Producer revision आवश्यक है।"
            : "Producer के सभी required fields और पाँच evidence-reference locators पूरे होने चाहिए।";
    return '<section class="gs-card gs-shared-draft-workspace" data-testid="seller-shared-draft-panel">' +
      '<div class="gs-section-title"><div><p class="gs-kicker">SELLER · SHARED PRODUCER HANDOFF</p><h3>Listing-readiness review</h3></div>' + chip("NOT PUBLISHED", "warn") + '</div>' +
      '<p>यह Producer के उसी shared draft ID का review है। Seller review action approval, authorisation, price, stock या public listing नहीं बनाता।</p>' +
      '<div class="gs-shared-draft-list">' + rows + '</div>' +
      '<section class="gs-shared-draft-editor" data-testid="seller-shared-draft-review" data-draft-id="' + esc(active.id) + '">' +
        '<div class="gs-shared-draft-heading"><div><p class="gs-kicker">SHARED DRAFT · ' + esc(active.id) + '</p><h4>' + esc(family.name || active.source_reference.name) + '</h4><small>Catalogue source: ' + esc(active.source_reference.product_id) + ' · ' + esc(active.source_reference.category) + '</small></div>' + chip(review.status || "PENDING_SELLER_REVIEW", "warn") + '</div>' +
        '<h4>Producer-submitted product claims · review copy</h4>' +
        '<div class="gs-shared-draft-summary" data-testid="seller-shared-draft-claims">' +
          '<span>Product family <b>' + esc(family.name || "NOT_ENTERED") + '</b></span>' +
          '<span>Physical form <b>' + esc(family.product_form || "NOT_ENTERED") + '</b></span>' +
          '<span>Variant / grade <b>' + esc(family.variant_or_grade || "NOT_ENTERED") + '</b></span>' +
          '<span>Pack / unit <b>' + esc(family.pack_or_unit || "NOT_ENTERED") + '</b></span>' +
          '<span>Activity-stage claim <b>' + esc(family.activity_stage_claim || "NOT_STATED") + '</b></span>' +
          '<span>Materials / ingredients <b>' + esc(family.material_or_ingredients || "NOT_ENTERED") + '</b></span>' +
          '<span class="gs-shared-draft-field-wide">Specifications / attributes <b>' + esc(family.specifications || "NOT_ENTERED") + '</b></span>' +
        '</div>' +
        '<h4>Submitted evidence locators · NOT VERIFIED</h4>' +
        '<ul class="gs-shared-draft-evidence-refs" data-testid="seller-shared-draft-evidence-references">' + evidenceRows + '</ul>' +
        '<div class="gs-shared-draft-gates"><span>Producer revision · ' + esc(active.producer_revision || 0) + '</span><span>Exact sellable SKU · NOT_ISSUED</span><span>Producer authority · ' + esc(evidence.authority || "NOT_PROVIDED") + '</span><span>Origin / activity · ' + esc(evidence.origin_activity || "NOT_PROVIDED") + '</span><span>Product identity · ' + esc(evidence.product_identity || "NOT_PROVIDED") + '</span><span>Compliance · ' + esc(evidence.compliance || "NOT_PROVIDED") + '</span><span>Media rights · ' + esc(evidence.media_rights || "NOT_PROVIDED") + '</span><span>Authorised price · QUOTE_PENDING</span><span>Inventory / batches · NOT_RECORDED</span><span>Serviceability · NOT_VERIFIED</span><span>Publication · NOT_PUBLISHED</span></div>' +
        '<label class="gs-shared-draft-field gs-shared-draft-field-wide" for="gs-seller-draft-review-note"><span>Seller review note (non-sensitive)</span><textarea class="gs-field" id="gs-seller-draft-review-note" rows="2" maxlength="300" placeholder="कौन-सा source/evidence या clarification आवश्यक है?">' + esc(review.note || "") + '</textarea></label>' +
        '<p class="gs-form-note">Current disposition: ' + esc(review.status || "PENDING_SELLER_REVIEW") + ' · यह मानवीय review simulation है, approval नहीं।</p>' +
        (!canAct ? '<div class="gs-image-warning" data-testid="seller-review-blocked-reason">' + esc(disabledReason) + '</div>' : '') +
        '<div class="gs-action-row">' +
          action("Request more evidence preview", "ws-shared-draft-request-evidence", "ghost", 'data-draft-id="' + esc(active.id) + '"' + (canAct ? "" : ' disabled aria-disabled="true"')) +
          action("Mark reviewed in demo · not approved", "ws-shared-draft-review", "primary", 'data-draft-id="' + esc(active.id) + '"' + (canAct ? "" : ' disabled aria-disabled="true"')) +
        '</div>' +
      '</section>' +
    '</section>';
  }

  
  function renderSharedDraftInventoryReadinessPanel() {
    var journey = getCrossRoleJourney();
    var drafts = journey && Array.isArray(journey.product_drafts) ? journey.product_drafts : [];
    if (!drafts.length) return "";
    return '<section class="gs-card gs-shared-draft-workspace" data-testid="seller-shared-inventory-readiness"><div class="gs-section-title"><div><p class="gs-kicker">SHARED DRAFT · INVENTORY READINESS</p><h3>Stock / batch readiness</h3></div>' + chip("NO INVENTORY WRITE", "warn") + '</div>' +
      drafts.map(function (draft) {
        return '<div class="gs-shared-draft-row"><div><b>' + esc(draft.product_family && draft.product_family.name || draft.source_reference.name) + '</b><small>' + esc(draft.id) + '</small></div><div class="gs-shared-draft-gates"><span>Seller-authorised stock · NOT_RECORDED</span><span>Batch / expiry · NOT_RECORDED</span><span>Reserved quantity · NONE</span><span>Price / quote · QUOTE_PENDING</span><span>Listing · NOT_PUBLISHED</span></div></div>';
      }).join("") +
      '<p class="gs-form-note">Current legacy inventory sample is independent and synthetic; it is not linked to these shared drafts. No stock quantities are asserted for this product.</p></section>';
  }

  var CROSS_ROLE_JOURNEY_STEPS = [
    ["REFERENCE_SELECTED", "ग्राहक संदर्भ"],
    ["PRODUCER_DRAFT_PREVIEW", "उत्पादक draft"],
    ["SELLER_LISTING_DRAFT_PREVIEW", "Seller listing"],
    ["OPS_EVIDENCE_REVIEW_PREVIEW", "Operations review"],
    ["CUSTOMER_REQUEST_PREVIEW_NOT_SUBMITTED", "ग्राहक request"],
    ["SELLER_FULFILMENT_PREVIEW", "Seller fulfilment"],
    ["PARTNER_TASK_ACCEPTED_PREVIEW", "Partner task"],
    ["DELIVERY_COMPLETED_PREVIEW", "Delivery preview"],
    ["TRACKING_REVIEWED_PREVIEW", "ग्राहक tracking"]
  ];

  function advanceCrossRoleJourney(action) {
    var journey = getCrossRoleJourney();
    if (!journey) return "पहले कोई catalogue reference चुनकर demo journey शुरू करें।";
    var transitions = {
      "xj-producer-draft": {
        from: "REFERENCE_SELECTED", to: "PRODUCER_DRAFT_PREVIEW", actor: "PRODUCER_WORKSPACE",
        label: "PRODUCT_DRAFT_PREVIEW_CREATED", note: "स्रोत reference से product draft preview बना; producer identity और origin अभी verified नहीं।"
      },
      "xj-seller-listing": {
        from: "PRODUCER_DRAFT_PREVIEW", to: "SELLER_LISTING_DRAFT_PREVIEW", actor: "SELLER_WORKSPACE",
        label: "SELLER_LISTING_DRAFT_PREPARED", note: "Seller listing draft तैयार; seller authorisation, price, stock और publish approval लंबित।"
      },
      "xj-ops-review": {
        from: "SELLER_LISTING_DRAFT_PREVIEW", to: "OPS_EVIDENCE_REVIEW_PREVIEW", actor: "OPERATIONS_WORKSPACE",
        label: "EVIDENCE_CHECKLIST_REVIEWED_IN_DEMO", note: "Checklist review preview हुआ; कोई product approval या public listing publish नहीं हुई।"
      },
      "xj-customer-request": {
        from: "OPS_EVIDENCE_REVIEW_PREVIEW", to: "CUSTOMER_REQUEST_PREVIEW_NOT_SUBMITTED", actor: "CUSTOMER_WORKSPACE",
        label: "DEMO_REQUEST_REVIEWED_NOT_SUBMITTED", note: "Demo request preview बनी; server पर order submit नहीं हुआ और कोई payment नहीं लिया गया।"
      },
      "xj-seller-fulfil": {
        from: "CUSTOMER_REQUEST_PREVIEW_NOT_SUBMITTED", to: "SELLER_FULFILMENT_PREVIEW", actor: "SELLER_WORKSPACE",
        label: "PICK_PACK_HANDOVER_PREVIEW", note: "Pick/pack/handover का frontend simulation; actual stock reserve या parcel handover नहीं।"
      },
      "xj-partner-accept": {
        from: "SELLER_FULFILMENT_PREVIEW", to: "PARTNER_TASK_ACCEPTED_PREVIEW", actor: "PARTNER_WORKSPACE",
        label: "LOCAL_TASK_ACCEPTED_IN_DEMO", note: "Synthetic local task स्वीकार हुआ; active territory, partner identity या delivery SLA प्रमाणित नहीं।"
      },
      "xj-partner-deliver": {
        from: "PARTNER_TASK_ACCEPTED_PREVIEW", to: "DELIVERY_COMPLETED_PREVIEW", actor: "PARTNER_WORKSPACE",
        label: "DELIVERY_COMPLETION_PREVIEW", note: "Delivery milestone preview; कोई real parcel, recipient या proof-of-delivery नहीं।"
      },
      "xj-customer-track": {
        from: "DELIVERY_COMPLETED_PREVIEW", to: "TRACKING_REVIEWED_PREVIEW", actor: "CUSTOMER_WORKSPACE",
        label: "CUSTOMER_TRACKING_REVIEWED", note: "Customer ने demo timeline देखी; यह delivery confirmation या real order closure नहीं।"
      }
    };
    var transition = transitions[action];
    if (!transition) return "अज्ञात demo action.";
    if (journey.stage !== transition.from) {
      return "अभी अगला उपयुक्त चरण: " + crossRoleJourneyNextRole(journey.stage) + " workspace.";
    }
    if (action === "xj-partner-deliver") {
      var partnerGate = ensurePartnerExecution(journey);
      if (partnerGate.collection_status !== "COLLECTION_CHECKLIST_REVIEWED_PREVIEW" || partnerGate.handover_status !== "HANDOVER_CHECKLIST_REVIEWED_PREVIEW" || partnerGate.proof_status !== "DELIVERY_CHECKLIST_REVIEWED_PREVIEW") {
        return "Delivery completion बंद है। पहले Partner task में collection, handover और delivery-evidence checklist पूरे करें।";
      }
      if (partnerGate.exception_status === "OPEN_PREVIEW") return "Delivery completion बंद है। पहले खुली Partner exception को review करके demo में resolve करें।";
    }

    var linkedDraft = null;
    if (action === "xj-seller-listing") {
      var drafts = Array.isArray(journey.product_drafts) ? journey.product_drafts : [];
      var sourceProductId = journey.product && String(journey.product.id || "");
      linkedDraft = drafts.find(function (draft) {
        return draft && draft.source_reference && String(draft.source_reference.product_id) === sourceProductId;
      }) || null;
      if (!linkedDraft) {
        return "Seller listing preview शुरू नहीं हुई। पहले Producer workspace में इसी catalogue reference का shared product draft बनाएं।";
      }
      var legacySellerReviewStatus = linkedDraft.seller_review && linkedDraft.seller_review.status || "PENDING_SELLER_REVIEW";
      if (linkedDraft.producer_draft_status !== "DRAFT_READY_FOR_SELLER_REVIEW_PREVIEW" || legacySellerReviewStatus !== "PENDING_SELLER_REVIEW") {
        return "Producer draft incomplete है या Seller disposition पहले से दर्ज है। इसी source के पाँच evidence-reference locators सहित नया Producer revision पूरा होने तक Seller transition बंद है।";
      }
    }
    if (action === "xj-ops-review") {
      var opsDraft = getJourneyProductDraft(journey);
      if (!opsDraft || opsDraft.producer_draft_status !== "DRAFT_READY_FOR_SELLER_REVIEW_PREVIEW" || !opsDraft.seller_review || opsDraft.seller_review.status !== "REVIEWED_IN_DEMO_NOT_APPROVED") {
        return "Operations review बंद है। पहले इसी source reference का ready Producer draft और explicit Seller review preview पूरा करें।";
      }
      var recordedOpsReview = ensureOpsJourneyReview(journey);
      if (recordedOpsReview.status !== "REVIEWED_IN_DEMO_NOT_APPROVED" || recordedOpsReview.disposition !== "CHECKLIST_REVIEWED_NOT_APPROVED") {
        return "Operations transition बंद है। पहले Operations workspace में उसी shared draft का checklist review दर्ज करें। Evidence request या hold अपने आप review-complete नहीं होते।";
      }
    }

    journey.stage = transition.to;
    if (action === "xj-partner-accept") {
      var acceptedPartnerTask = ensurePartnerExecution(journey);
      acceptedPartnerTask.status = "TASK_ACCEPTED_PREVIEW";
      acceptedPartnerTask.collection_status = "PENDING";
      acceptedPartnerTask.handover_status = "PENDING";
      acceptedPartnerTask.proof_status = "PENDING";
      acceptedPartnerTask.exception_status = "NONE";
    }
    if (action === "xj-partner-deliver") ensurePartnerExecution(journey).status = "DELIVERY_COMPLETED_PREVIEW";
    if (action === "xj-customer-request") {
      journey.request_id = "DEMO-REQUEST-001";
      journey.commercial.order_submission = "NOT_SUBMITTED";
    }
    if (action === "xj-producer-draft" && journey.product && journey.product.id) {
      var producerDraftResult = createOrOpenSharedProductDraft(journey.product.id);
      if (producerDraftResult.ok) transition.note += " Shared draft: " + producerDraftResult.draft.id + " · exact SKU NOT_ISSUED.";
    }
    if (action === "xj-seller-listing" && linkedDraft) {
      linkedDraft.seller_review = linkedDraft.seller_review || { status: "PENDING_SELLER_REVIEW", note: "", updated_at: null };
      if (linkedDraft.seller_review.status === "PENDING_SELLER_REVIEW") linkedDraft.seller_review.status = "LISTING_REVIEW_STARTED_PREVIEW_NOT_APPROVED";
      linkedDraft.updated_at = new Date().toISOString();
      transition.note += " Shared draft: " + linkedDraft.id + " · producer readiness checked · no approval or publication.";
    }
    addCrossRoleJourneyEvent(journey, transition.actor, transition.label, transition.to, transition.note);
    return transition.note;
  }

  function crossRoleJourneyNextRole(stage) {
    var next = {
      REFERENCE_SELECTED: "Producer",
      PRODUCER_DRAFT_PREVIEW: "Seller",
      SELLER_LISTING_DRAFT_PREVIEW: "Operations",
      OPS_EVIDENCE_REVIEW_PREVIEW: "Customer",
      CUSTOMER_REQUEST_PREVIEW_NOT_SUBMITTED: "Seller",
      SELLER_FULFILMENT_PREVIEW: "Partner",
      PARTNER_TASK_ACCEPTED_PREVIEW: "Partner",
      DELIVERY_COMPLETED_PREVIEW: "Customer",
      TRACKING_REVIEWED_PREVIEW: "Customer"
    };
    return next[stage] || "Customer";
  }

  function crossRoleJourneyButton(label, action, variant) {
    return '<button type="button" class="' + (variant || "primary") + '-button" data-gs-action="' + action + '">' + label + '</button>';
  }

  function renderCrossRoleJourneyPanel(role, sub, recs) {
    var journey = getCrossRoleJourney();
    if (!journey) {
      if (role === "customer") {
        var options = (recs || []).map(function (item) {
          return '<option value="' + esc(item.id) + '">' + esc(item.id + " · " + item.name) + '</option>';
        }).join("");
        return '<section class="gs-card gs-cross-role-journey gs-cross-role-empty" data-demo-journey-start-panel>' +
          '<div class="gs-cross-role-heading"><div><small>CONNECTED FRONTEND WALKTHROUGH</small><h3>साझा DEMO journey</h3></div>' + chip("DEMO ONLY", "warn") + '</div>' +
          '<p>एक catalogue reference चुनकर Producer → Seller → Operations → Customer request → Partner delivery → Customer tracking का पूरा frontend flow देखें। यह वास्तविक खरीद या order नहीं है।</p>' +
          '<div class="gs-cross-role-controls"><select class="gs-field" id="gs-cross-role-product" aria-label="Demo journey के लिए catalogue reference चुनें">' + (options || '<option value="">कोई catalogue reference उपलब्ध नहीं</option>') + '</select>' +
          crossRoleJourneyButton("इस reference से demo शुरू करें", "xj-start") + '</div>' +
          '<small class="gs-cross-role-boundary">सभी actor IDs synthetic हैं। कोई seller, live price, stock, payment, serviceability या server order नहीं बनता।</small></section>';
      }
      return '<section class="gs-card gs-cross-role-journey gs-cross-role-empty" data-demo-journey-start-panel><div class="gs-cross-role-heading"><div><small>CONNECTED FRONTEND WALKTHROUGH</small><h3>साझा DEMO journey</h3></div>' + chip("DEMO ONLY", "warn") + '</div><p>पहले ग्राहक catalogue से कोई reference चुनें। फिर वही scenario हर workspace में दिखाई देगा।</p><div class="gs-action-row">' + link("ग्राहक catalogue खोलें", "#/browse/village-origin", "primary") + '</div></section>';
    }

    var currentIndex = CROSS_ROLE_JOURNEY_STEPS.findIndex(function (step) { return step[0] === journey.stage; });
    var next = {
      REFERENCE_SELECTED: ["producer", "products", "Producer workspace खोलें"],
      PRODUCER_DRAFT_PREVIEW: ["seller", "products", "Seller workspace खोलें"],
      SELLER_LISTING_DRAFT_PREVIEW: ["ops", "catalogue", "Operations review खोलें"],
      OPS_EVIDENCE_REVIEW_PREVIEW: ["customer", "orders", "Customer request खोलें"],
      CUSTOMER_REQUEST_PREVIEW_NOT_SUBMITTED: ["seller", "orders", "Seller fulfilment खोलें"],
      SELLER_FULFILMENT_PREVIEW: ["partner", "tasks", "Partner task खोलें"],
      PARTNER_TASK_ACCEPTED_PREVIEW: ["partner", "tasks", "Partner delivery खोलें"],
      DELIVERY_COMPLETED_PREVIEW: ["customer", "orders", "Customer tracking खोलें"],
      TRACKING_REVIEWED_PREVIEW: ["customer", "orders", "Timeline पूरी हुई"]
    }[journey.stage];
    var action = "";
    if (role === "producer" && journey.stage === "REFERENCE_SELECTED") action = crossRoleJourneyButton("Producer draft preview बनाएँ", "xj-producer-draft");
    if (role === "seller" && journey.stage === "PRODUCER_DRAFT_PREVIEW") {
      var journeySourceIdForSeller = String(journey.product && journey.product.id || "");
      var producerDraftForSeller = (journey.product_drafts || []).find(function (draft) { return draft && draft.source_reference && String(draft.source_reference.product_id) === journeySourceIdForSeller; });
      var sellerTransitionReady = !!producerDraftForSeller && producerDraftForSeller.producer_draft_status === "DRAFT_READY_FOR_SELLER_REVIEW_PREVIEW" && (!producerDraftForSeller.seller_review || producerDraftForSeller.seller_review.status === "PENDING_SELLER_REVIEW");
      action = sellerTransitionReady
        ? crossRoleJourneyButton("Seller listing draft तैयार करें", "xj-seller-listing")
        : '<button type="button" class="secondary-button" data-gs-action="xj-seller-listing" disabled title="इसी catalogue reference का पूरा Producer draft और पाँच evidence locators आवश्यक हैं।">Seller review · Producer draft पूरा होने के बाद</button>';
    }
    if (role === "ops" && journey.stage === "SELLER_LISTING_DRAFT_PREVIEW") {
      var opsDraftForPanel = getJourneyProductDraft(journey);
      var opsReviewForPanel = ensureOpsJourneyReview(journey);
      var sellerReadyForOps = opsDraftForPanel && opsDraftForPanel.producer_draft_status === "DRAFT_READY_FOR_SELLER_REVIEW_PREVIEW" && opsDraftForPanel.seller_review && opsDraftForPanel.seller_review.status === "REVIEWED_IN_DEMO_NOT_APPROVED";
      action = sellerReadyForOps && opsReviewForPanel.status === "REVIEWED_IN_DEMO_NOT_APPROVED" && opsReviewForPanel.disposition === "CHECKLIST_REVIEWED_NOT_APPROVED"
        ? crossRoleJourneyButton("Customer request preview पर आगे बढ़ें", "xj-ops-review")
        : '<button type="button" class="secondary-button" data-gs-action="xj-ops-review" disabled title="Producer draft, Seller review और shared Operations checklist disposition आवश्यक हैं।">Customer request · Ops checklist review के बाद</button>';
    }
    if (role === "customer" && journey.stage === "OPS_EVIDENCE_REVIEW_PREVIEW") action = crossRoleJourneyButton("Demo request preview बनाएँ", "xj-customer-request");
    if (role === "seller" && journey.stage === "CUSTOMER_REQUEST_PREVIEW_NOT_SUBMITTED") action = crossRoleJourneyButton("Pick / pack / handover preview", "xj-seller-fulfil");
    if (role === "partner" && journey.stage === "SELLER_FULFILMENT_PREVIEW") action = crossRoleJourneyButton("Demo task स्वीकार करें", "xj-partner-accept");
    if (role === "partner" && journey.stage === "PARTNER_TASK_ACCEPTED_PREVIEW") action = "";
    if (role === "customer" && journey.stage === "DELIVERY_COMPLETED_PREVIEW") action = crossRoleJourneyButton("Tracking timeline देखी", "xj-customer-track");
    if (role === "franchise" && !journey.territory_review_recorded) {
      var franchiseState = ensureFranchiseReview(journey);
      action = franchiseState.status === "REQUEST_PREVIEW_NOT_SUBMITTED"
        ? crossRoleJourneyButton("Proposed territory scope review दर्ज करें", "xj-franchise-territory", "secondary")
        : '<button type="button" class="secondary-button" data-gs-action="xj-franchise-territory" disabled title="पहले Franchise workspace में shared territory request save करें।">Territory review · request save होने के बाद</button>';
    }

    var progress = CROSS_ROLE_JOURNEY_STEPS.map(function (step, index) {
      var stateClass = index < currentIndex ? "complete" : index === currentIndex ? "current" : "pending";
      return '<div class="gs-cross-role-step ' + stateClass + '"><span>' + (index < currentIndex ? "✓" : String(index + 1)) + '</span><small>' + esc(step[1]) + '</small></div>';
    }).join("");
    var events = journey.events.slice(-8).map(function (event) {
      var time = "";
      try { time = new Date(event.at).toLocaleTimeString("hi-IN", { hour: "2-digit", minute: "2-digit" }); } catch (error) {}
      return '<li><span class="gs-cross-role-event-actor">' + esc(event.actor || "DEMO") + '</span><b>' + esc(event.action || "") + '</b><small>' + esc(event.note || "") + '</small><time>' + esc(time) + '</time></li>';
    }).join("");
    var franchiseStateSummary = ensureFranchiseReview(journey);
    var territory = journey.territory_review_recorded ? '<span class="gs-cross-role-territory">Territory scope review preview दर्ज · no allocation · ' + esc(franchiseStateSummary.scope_review_status) + '</span>' : "";
    var partnerState = ensurePartnerExecution(journey);
    var partnerTaskSummary = '<p class="gs-cross-role-request">Partner task: <b>' + esc(partnerState.task_id) + '</b> · ' + esc(partnerState.status) + ' · coverage: ' + esc(partnerState.coverage.status) + '</p>';
    var cartPreview = journey.cart_preview ? '<div class="gs-shared-cart-preview" data-testid="shared-cart-preview"><div class="gs-shared-cart-heading"><b>' + esc(journey.cart_preview.id) + '</b><span>NOT SUBMITTED</span><small>' + esc(journey.cart_preview.reference_count) + ' references · ' + esc(journey.cart_preview.quantity_total) + ' units</small></div><ul>' + (journey.cart_preview.items || []).map(function (item) { return '<li><span>' + esc(item.name) + ' <small>' + esc(item.product_id) + '</small></span><b>× ' + esc(item.quantity) + '</b></li>'; }).join("") + '</ul></div>' : "";
    var sharedDraftPreview = (journey.product_drafts || []).length ? '<div class="gs-shared-cart-preview gs-shared-product-draft-summary" data-testid="shared-product-draft-summary"><div class="gs-shared-cart-heading"><b>SHARED PRODUCT DRAFTS</b><span>SESSION ONLY</span><small>' + journey.product_drafts.length + ' draft(s) · same IDs across workspaces</small></div><ul>' + journey.product_drafts.slice(0, 4).map(function (draft) { return '<li><span>' + esc(draft.product_family && draft.product_family.name || draft.source_reference.name) + '<small>' + esc(draft.id) + ' · ' + esc(draft.source_reference.product_id) + '</small></span><b>' + esc(draft.producer_draft_status || "DRAFT_PREVIEW") + '</b></li>'; }).join("") + '</ul></div>' : "";
    var request = journey.request_id ? '<p class="gs-cross-role-request">Request reference: <b>' + esc(journey.request_id) + '</b> · NOT SUBMITTED</p>' : "";
    var linkMarkup = next ? '<a class="secondary-button" href="#/workspace/' + next[0] + '/' + next[1] + '">' + esc(next[2]) + ' →</a>' : "";
    var reset = crossRoleJourneyButton("Demo reset", "xj-reset", "secondary");
    return '<section class="gs-card gs-cross-role-journey" data-gs-journey-id="' + esc(journey.id) + '" data-stage="' + esc(journey.stage) + '">' +
      '<div class="gs-cross-role-heading"><div><small>CONNECTED DEMO SCENARIO · ' + esc(journey.id) + '</small><h3>एक shared cart scenario · सभी workspaces</h3></div>' + chip("DEMO ONLY", "warn") + '</div>' +
      '<div class="gs-cross-role-item"><div><b>' + esc(journey.product.name) + '</b><small>' + esc(journey.product.id) + ' · ' + esc(journey.product.category) + '</small></div><span>Price: Quote pending<br>Stock: Not verified</span></div>' + cartPreview + sharedDraftPreview +
      '<div class="gs-cross-role-meta"><span>Area preference: ' + esc(journey.locality.district) + ' · preference only</span><span>Seller: Not verified</span><span>Payment: Disabled</span></div>' +
      (role === "partner" ? partnerTaskSummary : "") +
      '<div class="gs-cross-role-progress">' + progress + '</div>' + request +
      (action ? '<div class="gs-cross-role-actions">' + action + '</div>' : '<p class="gs-cross-role-next">अगला चरण: ' + esc(crossRoleJourneyNextRole(journey.stage)) + ' workspace · ' + esc(CROSS_ROLE_JOURNEY_STEPS[currentIndex] ? CROSS_ROLE_JOURNEY_STEPS[currentIndex][1] : journey.stage) + '</p>') +
      '<div class="gs-cross-role-footer">' + linkMarkup + (role === "franchise" && journey.territory_review_recorded ? territory : "") + reset + '</div>' +
      '<details class="gs-cross-role-history"><summary>Demo activity timeline (' + journey.events.length + ')</summary><ol>' + events + '</ol></details>' +
      '<small class="gs-cross-role-boundary">यह browser-session demo है। यह वास्तविक listing, seller verification, price, inventory reservation, order submission, payment, territory assignment, parcel या delivery proof नहीं बनाता।</small>' +
      '</section>';
  }



  function renderSharedPartnerExecutionPanel(sub) {
    var journey = getCrossRoleJourney();
    if (!journey) return "";
    var execution = ensurePartnerExecution(journey);
    var coverage = execution.coverage || {};
    var html = '<section class="gs-card gs-shared-actor-panel" data-testid="shared-partner-execution" data-task-id="' + esc(execution.task_id) + '">';
    html += '<div class="gs-section-title"><div><p class="gs-kicker">SHARED JOURNEY · PARTNER / DELIVERY</p><h3>एक ही request से जुड़ा Partner task</h3></div>' + chip("SESSION ONLY", "warn") + '</div>';
    html += '<div class="gs-grid three"><div><small>Request</small><b>' + esc(journey.request_id || "NOT_CREATED") + '</b></div><div><small>Partner task</small><b>' + esc(execution.task_id) + '</b></div><div><small>Task state</small><b>' + esc(execution.status) + '</b></div></div>';
    if (sub === "coverage") {
      html += '<div class="gs-shared-actor-detail"><b>Proposed coverage only</b><span>' + esc(coverage.district || "NOT_SELECTED") + ' · ' + esc(coverage.block || "Block pending") + ' · ' + esc(coverage.subdistrict || "Tehsil pending") + '</span><span>Service: ' + esc(coverage.service || "NOT_SELECTED") + ' · Capacity: ' + esc(coverage.capacity || "NOT_RECORDED") + '</span><small>' + esc(coverage.status || "NOT_PROPOSED") + ' · यह verified serviceability, active territory या SLA नहीं है।</small></div>';
    } else if (sub === "tasks") {
      html += '<div class="gs-grid three"><div><small>Collection</small><b>' + esc(execution.collection_status) + '</b></div><div><small>Handover checklist</small><b>' + esc(execution.handover_status) + '</b></div><div><small>Delivery evidence</small><b>' + esc(execution.proof_status) + '</b></div></div>';
      html += '<div class="gs-shared-actor-detail"><b>Exception state</b><span>' + esc(execution.exception_status) + '</span></div>';
      if (journey.stage === "PARTNER_TASK_ACCEPTED_PREVIEW") {
        html += '<div class="gs-action-row">';
        html += execution.collection_status === "COLLECTION_CHECKLIST_REVIEWED_PREVIEW" ? chip("Collection checked", "good") : crossRoleJourneyButton("Collection / pickup checklist", "xj-partner-pickup", "secondary");
        html += execution.handover_status === "HANDOVER_CHECKLIST_REVIEWED_PREVIEW" ? chip("Handover checked", "good") : crossRoleJourneyButton("Handover checklist", "xj-partner-handover", "secondary");
        html += execution.proof_status === "DELIVERY_CHECKLIST_REVIEWED_PREVIEW" ? chip("Delivery checklist checked", "good") : crossRoleJourneyButton("Delivery evidence checklist", "xj-partner-proof", "secondary");
        html += execution.exception_status === "OPEN_PREVIEW"
          ? crossRoleJourneyButton("Resolve demo exception", "xj-partner-exception-resolve", "secondary")
          : crossRoleJourneyButton("Record exception", "xj-partner-exception", "secondary");
        html += '</div>';
        var deliveryReady = execution.collection_status === "COLLECTION_CHECKLIST_REVIEWED_PREVIEW" && execution.handover_status === "HANDOVER_CHECKLIST_REVIEWED_PREVIEW" && execution.proof_status === "DELIVERY_CHECKLIST_REVIEWED_PREVIEW" && execution.exception_status !== "OPEN_PREVIEW";
        html += deliveryReady
          ? '<div class="gs-action-row">' + crossRoleJourneyButton("Delivery completion preview", "xj-partner-deliver") + '</div>'
          : '<p class="gs-form-note">Delivery preview अभी बंद है। सभी तीन checklists पूरी करें और कोई खुली exception resolve करें।</p>';
      } else {
        html += '<p class="gs-form-note">Shared Partner task केवल Seller fulfilment के बाद स्वीकार होगा। वर्तमान shared journey stage: ' + esc(journey.stage) + '.</p>';
      }
    } else {
      html += '<div class="gs-shared-actor-detail"><b>Delivery handover state</b><span>' + esc(execution.collection_status) + ' → ' + esc(execution.handover_status) + ' → ' + esc(execution.proof_status) + '</span><small>यह checklist evidence है, वास्तविक parcel, recipient या proof-of-delivery नहीं।</small></div>';
    }
    html += '<p class="gs-image-warning">सभी task IDs synthetic हैं। Coverage प्रस्ताव है, serviceability नहीं। कोई parcel, customer notification, payment या courier dispatch नहीं हुआ।</p></section>';
    return html;
  }

  function renderSharedFranchiseRequestPanel(sub) {
    var journey = getCrossRoleJourney();
    if (!journey) return "";
    var review = ensureFranchiseReview(journey);
    var scope = review.scope || {};
    return '<section class="gs-card gs-shared-actor-panel" data-testid="shared-franchise-request">' +
      '<div class="gs-section-title"><div><p class="gs-kicker">SHARED JOURNEY · FRANCHISE</p><h3>Territory request और agreement readiness</h3></div>' + chip("NO ALLOCATION", "warn") + '</div>' +
      '<div class="gs-grid three"><div><small>Request ID</small><b>' + esc(review.request_id) + '</b></div><div><small>Request state</small><b>' + esc(review.status) + '</b></div><div><small>Scope review</small><b>' + esc(review.scope_review_status) + '</b></div></div>' +
      '<div class="gs-shared-actor-detail"><b>Proposed scope</b><span>' + esc(scope.level || "NOT_SELECTED") + ' · ' + esc(scope.district || "District pending") + ' · ' + esc(scope.block || "Block pending") + ' · ' + esc(scope.subdistrict || "Tehsil pending") + '</span><span>Service: ' + esc(review.service_model) + ' · Capacity: ' + esc(review.capacity) + '</span><small>Boundary: ' + esc(review.review_gates.boundary) + ' · Capacity: ' + esc(review.review_gates.capacity) + ' · Service: ' + esc(review.review_gates.service_model) + '</small><small>Agreement: ' + esc(review.agreement_status) + ' · Commercial terms: ' + esc(review.review_gates.commercial) + '</small></div>' +
      '<p class="gs-image-warning">Territory request एक non-submitted preview है। इससे territory ID, exclusivity, franchise agreement, fee, royalty, ROI या operating authorisation नहीं बनता।</p></section>';
  }


  function renderSharedOpsJourneyPanel(sub) {
    var journey = getCrossRoleJourney();
    if (!journey) return "";
    var review = ensureOpsJourneyReview(journey);
    var draft = getJourneyProductDraft(journey);
    var sellerStatus = draft && draft.seller_review && draft.seller_review.status || "PENDING_SELLER_REVIEW";
    review.seller_review_status = sellerStatus;
    var partner = ensurePartnerExecution(journey);
    var franchise = ensureFranchiseReview(journey);
    var producerEvidence = draft && draft.evidence_status || {};
    var evidenceRows = [
      ["Producer authority", producerEvidence.authority || "NOT_PROVIDED"],
      ["Origin / activity", producerEvidence.origin_activity || "NOT_PROVIDED"],
      ["Product identity", producerEvidence.product_identity || "NOT_PROVIDED"],
      ["Category compliance", producerEvidence.compliance || "NOT_PROVIDED"],
      ["Media source / rights", producerEvidence.media_rights || "NOT_PROVIDED"]
    ].map(function (row) {
      return '<div><small>' + esc(row[0]) + '</small><b>' + esc(row[1]) + '</b></div>';
    }).join("");
    var ready = !!draft &&
      draft.producer_draft_status === "DRAFT_READY_FOR_SELLER_REVIEW_PREVIEW" &&
      sellerStatus === "REVIEWED_IN_DEMO_NOT_APPROVED";
    var canReview = ready && journey.stage === "SELLER_LISTING_DRAFT_PREVIEW";
    var actionMarkup = "";
    if (canReview && review.status !== "REVIEWED_IN_DEMO_NOT_APPROVED") {
      actionMarkup =
        '<div class="gs-form-field gs-ops-shared-note"><label for="gs-ops-shared-note">Review note / evidence gap (non-sensitive reference only)</label><textarea class="gs-field" id="gs-ops-shared-note" rows="2" maxlength="360" placeholder="कौन सा source reference / evidence अभी missing या unclear है? Private documents / personal data न डालें।">' + esc(review.note || "") + '</textarea></div>' +
        '<div class="gs-action-row">' +
          crossRoleJourneyButton("Evidence माँगने का preview", "ops-shared-evidence", "secondary") +
          crossRoleJourneyButton("Human-review hold", "ops-shared-hold", "secondary") +
          crossRoleJourneyButton("Checklist reviewed · not approved", "ops-shared-review") +
        '</div>';
    } else if (review.status === "REVIEWED_IN_DEMO_NOT_APPROVED") {
      actionMarkup = '<p class="gs-form-note">Ops checklist review दर्ज है। अगला shared journey step नीचे वाले workflow control से आगे बढ़ेगा। Approval / activation disabled है।</p>';
    } else {
      actionMarkup = '<p class="gs-form-note">Operations disposition बंद है। पहले इसी shared reference का complete Producer draft और Seller review दर्ज होना चाहिए। वर्तमान gate: ' + esc(draft ? draft.producer_draft_status : "PRODUCER_DRAFT_NOT_CREATED") + ' · ' + esc(sellerStatus) + '.</p>';
    }
    var events = (journey.events || []).slice(-8).reverse().map(function (event) {
      var time = "";
      try { time = new Date(event.at).toLocaleString("hi-IN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "short" }); } catch (error) {}
      return '<li><span>' + esc(event.actor || "DEMO") + '</span><b>' + esc(event.action || "") + '</b><small>' + esc(event.status || "") + ' · ' + esc(event.note || "") + '</small><time>' + esc(time) + '</time></li>';
    }).join("");
    var draftId = draft ? draft.id : "NOT_CREATED";
    var partnerCoverage = partner.coverage || {};
    var franchiseScope = franchise.scope || {};
    var html = '<section class="gs-card gs-shared-actor-panel gs-shared-ops-panel" data-testid="shared-ops-journey" data-review-id="' + esc(review.review_id) + '" data-journey-id="' + esc(journey.id) + '">';
    html += '<div class="gs-section-title"><div><p class="gs-kicker">CANONICAL SHARED RECORD · OPERATIONS / ADMIN</p><h3>एक ही journey पर सभी workspaces की review स्थिति</h3><small>यह queue अलग opsDemo sample नहीं है। Data उसी session journey और event timeline से पढ़ा जाता है।</small></div>' + chip("SESSION ONLY", "warn") + '</div>';
    html += '<div class="gs-grid three"><div><small>Journey</small><b>' + esc(journey.id) + '</b></div><div><small>Source reference</small><b>' + esc(journey.product && journey.product.id || "NOT_SELECTED") + '</b></div><div><small>Journey stage</small><b>' + esc(journey.stage) + '</b></div></div>';
    html += '<div class="gs-grid three"><div><small>Product draft</small><b>' + esc(draftId) + '</b></div><div><small>Producer readiness</small><b>' + esc(draft && draft.producer_draft_status || "NOT_CREATED") + '</b></div><div><small>Seller disposition</small><b>' + esc(sellerStatus) + '</b></div></div>';
    html += '<div class="gs-grid three"><div><small>Operations review</small><b>' + esc(review.review_id) + '</b></div><div><small>Ops status</small><b>' + esc(review.status) + '</b></div><div><small>Disposition</small><b>' + esc(review.disposition) + '</b></div></div>';
    html += '<div class="gs-shared-ops-columns"><div class="gs-shared-actor-detail"><b>Producer evidence references · all unverified</b><div class="gs-shared-ops-evidence-grid">' + evidenceRows + '</div></div>';
    html += '<div class="gs-shared-actor-detail"><b>Partner / delivery</b><span>' + esc(partner.task_id) + ' · ' + esc(partner.status) + '</span><small>Coverage: ' + esc(partnerCoverage.status) + ' · ' + esc(partnerCoverage.district || "District not selected") + ' · ' + esc(partnerCoverage.service || "Service not selected") + ' · ' + esc(partnerCoverage.capacity || "Capacity not recorded") + '</small><small>Collection: ' + esc(partner.collection_status) + ' · Handover: ' + esc(partner.handover_status) + ' · Evidence: ' + esc(partner.proof_status) + ' · Exception: ' + esc(partner.exception_status) + '</small></div>';
    html += '<div class="gs-shared-actor-detail"><b>Franchise / territory request</b><span>' + esc(franchise.request_id) + ' · ' + esc(franchise.status) + '</span><small>Proposed scope: ' + esc(franchiseScope.level || "NOT_SELECTED") + ' · ' + esc(franchiseScope.district || "District not selected") + ' · ' + esc(franchiseScope.block || "Block not selected") + '</small><small>Scope review: ' + esc(franchise.scope_review_status) + ' · Agreement: ' + esc(franchise.agreement_status) + ' · Territory allocated: ' + (franchise.territory_allocated ? "YES" : "NO") + '</small></div></div>';
    html += actionMarkup;
    html += '<p class="gs-image-warning">Operator preview only. No identity/source verification, seller approval, listing publication, territory allocation, franchise agreement, customer notification, payment or order is executed. Legacy Ops sample queues remain separately labelled synthetic scenarios.</p>';
    html += '<details class="gs-cross-role-history gs-shared-ops-history"><summary>Canonical shared audit events (' + (journey.events || []).length + ')</summary><ol>' + (events || '<li><small>अभी कोई shared event उपलब्ध नहीं।</small></li>') + '</ol></details>';
    html += '</section>';
    return html;
  }

  var CART_PREVIEW_KEY = "gramsetu.cart-preview.v1";
  function cartProductRecord(productId) {
    return (state.catalogue && Array.isArray(state.catalogue.records) ? state.catalogue.records : []).find(function (record) {
      return String(record.id) === String(productId) && record.category_group !== "services" && record.kind !== "service";
    }) || null;
  }
  function getCustomerCart() {
    if (state.customerCart) return state.customerCart;
    var saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(CART_PREVIEW_KEY) || "null"); } catch (error) {}
    var valid = Object.create(null);
    (state.catalogue && Array.isArray(state.catalogue.records) ? state.catalogue.records : []).forEach(function (record) {
      if (record && record.id && record.category_group !== "services" && record.kind !== "service") valid[String(record.id)] = true;
    });
    var quantities = Object.create(null);
    (saved && saved.version === 1 && Array.isArray(saved.items) ? saved.items : []).forEach(function (item) {
      var id = String(item && item.product_id || "");
      if (!valid[id]) return;
      var quantity = Math.max(1, Math.min(99, Math.floor(Number(item.quantity) || 1)));
      quantities[id] = Math.min(99, (quantities[id] || 0) + quantity);
    });
    var locality = saved && saved.locality && typeof saved.locality === "object" ? saved.locality : {};
    var knownDistricts = districts();
    var district = knownDistricts.indexOf(String(locality.district || "")) >= 0 ? String(locality.district) : selectedDistrict();
    state.customerCart = {
      version: 1,
      items: Object.keys(quantities).map(function (id) { return { product_id: id, quantity: quantities[id] }; }),
      locality: {
        district: district,
        block: typeof locality.block === "string" ? locality.block : "",
        subdistrict: typeof locality.subdistrict === "string" ? locality.subdistrict : ""
      },
      locality_saved: !!(saved && saved.locality_saved === true),
      review_ready: !!(saved && saved.review_ready === true)
    };
    return state.customerCart;
  }
  function saveCustomerCart() {
    var cart = getCustomerCart();
    try { sessionStorage.setItem(CART_PREVIEW_KEY, JSON.stringify(cart)); } catch (error) {}
    syncCustomerCartToSharedJourney(cart);
    document.dispatchEvent(new CustomEvent("gramsetu:cart-updated"));
    return cart;
  }
  function addCustomerCartReference(productId) {
    var record = cartProductRecord(productId);
    if (!record) return { ok: false, message: "यह product reference उपलब्ध नहीं है या product record नहीं है।" };
    var cart = getCustomerCart();
    var line = cart.items.find(function (item) { return item.product_id === String(record.id); });
    if (line) {
      if (line.quantity >= 99) return { ok: false, message: "एक संदर्भ की अधिकतम preview quantity 99 है।" };
      line.quantity += 1;
    } else {
      cart.items.push({ product_id: String(record.id), quantity: 1 });
    }
    cart.review_ready = false;
    saveCustomerCart();
    return { ok: true, message: (record.name_hi || record.name) + " कार्ट preview में जुड़ा। कोई stock reserve या order create नहीं हुआ।" };
  }
  function setCustomerCartQuantity(productId, quantity) {
    var cart = getCustomerCart();
    var line = cart.items.find(function (item) { return item.product_id === String(productId); });
    if (!line) return false;
    line.quantity = Math.max(1, Math.min(99, Math.floor(Number(quantity) || 1)));
    cart.review_ready = false;
    saveCustomerCart();
    return true;
  }
  function removeCustomerCartReference(productId) {
    var cart = getCustomerCart();
    var before = cart.items.length;
    cart.items = cart.items.filter(function (item) { return item.product_id !== String(productId); });
    if (cart.items.length === before) return false;
    cart.review_ready = false;
    saveCustomerCart();
    return true;
  }
  function customerCartQuantity() {
    return getCustomerCart().items.reduce(function (sum, item) { return sum + item.quantity; }, 0);
  }
  function renderCustomerCart() {
    var cart = getCustomerCart();
    var records = cart.items.map(function (item) {
      var record = cartProductRecord(item.product_id);
      return record ? { item: item, record: record } : null;
    }).filter(Boolean);
    var lineMarkup = records.map(function (entry) {
      var record = entry.record, item = entry.item;
      var district = record.district || "स्थान की पुष्टि बाकी";
      var categoryName = record.category || record.category_group || "कैटलॉग संदर्भ";
      return '<article class="gs-cart-line" data-cart-line data-product-id="' + esc(record.id) + '">' +
        '<a class="gs-cart-art-link" href="#/product/' + encodeURIComponent(record.id) + '" aria-label="' + esc(record.name) + ' का product reference खोलें">' +
          '<div class="product-art gs-cart-product-art" data-product-id="' + esc(record.id) + '"></div></a>' +
        '<div class="gs-cart-line-body"><div class="gs-cart-line-heading"><div><span class="gs-kicker">CATALOGUE REFERENCE · ' + esc(record.id) + '</span><h3>' + esc(record.name_hi || record.name || "नाम उपलब्ध नहीं") + '</h3></div><a class="gs-cart-detail-link" href="#/product/' + encodeURIComponent(record.id) + '">विवरण ↗</a></div>' +
        '<p class="gs-cart-description">' + esc(String(record.description_hi || record.description || "उत्पाद का अतिरिक्त विवरण उपलब्ध नहीं।")) + '</p>' +
        '<div class="gs-cart-status-grid"><span>विक्रेता · पुष्टि बाकी</span><span>कीमत · Quote pending</span><span>स्टॉक · जाँचा नहीं</span><span>स्थान · ' + esc(district) + '</span><span>डिलीवरी · Serviceability pending</span><span>श्रेणी · ' + esc(categoryName) + '</span></div>' +
        '<div class="gs-cart-controls"><div class="gs-cart-quantity" aria-label="कार्ट preview मात्रा"><button type="button" class="gs-action ghost" data-gs-action="cart-quantity" data-cart-id="' + esc(record.id) + '" data-cart-delta="-1" aria-label="' + esc(record.name) + ' की मात्रा एक कम करें">−</button><output aria-live="polite" data-cart-quantity>' + item.quantity + '</output><button type="button" class="gs-action ghost" data-gs-action="cart-quantity" data-cart-id="' + esc(record.id) + '" data-cart-delta="1" aria-label="' + esc(record.name) + ' की मात्रा एक बढ़ाएँ">+</button></div><button type="button" class="gs-action ghost" data-gs-action="cart-remove" data-cart-id="' + esc(record.id) + '">हटाएँ</button></div></div></article>';
    }).join("");
    var emptyMarkup = '<div class="gs-cart-empty"><div class="gs-cart-empty-icon" aria-hidden="true">🛒</div><h3>आपका cart preview खाली है</h3><p>किसी product reference का विवरण खोलें और “कार्ट preview में जोड़ें” चुनें। अभी कोई product खरीद योग्य listing नहीं है।</p><div class="gs-action-row"><a class="gs-action primary" href="#/browse/village-origin">गाँव के उत्पाद</a><a class="gs-action" href="#/browse/local-food">स्थानीय स्वाद</a><a class="gs-action" href="#/browse/arts-crafts">कला और शिल्प</a></div></div>';
    var locality = cart.locality || { district: selectedDistrict(), block: "", subdistrict: "" };
    var localityPanel = '<section class="gs-card gs-cart-locality"><div class="gs-section-title"><div><p class="gs-kicker">DELIVERY AREA PREVIEW</p><h3>आप किस क्षेत्र के लिए देख रहे हैं?</h3></div><span class="gs-pill info">REFERENCE ONLY</span></div><p>केवल प्रशासनिक क्षेत्र चुनें। घर का पता, फोन या PIN code यहाँ दर्ज न करें। यह चयन delivery serviceability प्रमाणित नहीं करता।</p>' +
      mpScopeSelector(locality.district, "ग्राहक का जिला / ब्लॉक / तहसील preference", true, true, "customer", locality.block, locality.subdistrict) +
      '<div class="gs-action-row"><button type="button" class="gs-action primary" data-gs-action="cart-save-locality">क्षेत्र preference सहेजें</button><span class="gs-cart-saved-state">' + (cart.locality_saved ? "PREFERENCE_SAVED_IN_SESSION" : "अभी केवल default reference चयन") + '</span></div></section>';
    var reviewPanel = cart.review_ready ? '<section class="gs-card gs-cart-order-review" data-testid="demo-order-review"><div class="gs-cart-review-head"><span class="gs-pill warn">DEMO · NOT SUBMITTED</span><b>DEMO-ORDER-PREVIEW-001</b></div><h3>DEMO ORDER PREVIEW · NOT SUBMITTED</h3><p>यह केवल इस browser session में तैयार किया गया review snapshot है। कोई वास्तविक order number, reservation, seller notification, payment या courier task नहीं बना।</p><div class="gs-cart-review-summary"><span>Product references <b>' + records.length + '</b></span><span>Quantity <b>' + customerCartQuantity() + '</b></span><span>Selected area <b>' + esc([locality.district, locality.block, locality.subdistrict].filter(Boolean).join(" · ") || "दर्ज नहीं") + '</b></span><span>Price total <b>निर्धारित नहीं</b></span></div><div class="gs-image-warning">Seller, authorised offer, exact sellable SKU, stock, applicable compliance और delivery coverage verify होने तक वास्तविक checkout उपलब्ध नहीं है। Serviceability: NOT VERIFIED.</div><div class="gs-action-row"><button type="button" class="gs-action" data-gs-action="cart-review-reset">Review preview बंद करें</button><button type="button" class="gs-action primary" data-gs-action="cart-handoff-shared-journey">साझा demo journey से जोड़ें</button><button type="button" class="gs-action" disabled aria-disabled="true" title="Live seller, price, stock, serviceability, secure backend और payment review आवश्यक हैं">असली order दर्ज करना उपलब्ध नहीं</button></div><p class="gs-form-note">Shared handoff केवल references, quantities और area preference साझा करेगा। यह order submission नहीं है।</p></section>' : '';
    var count = customerCartQuantity();
    return '<section class="gs-cart-preview" data-testid="customer-cart" aria-label="कार्ट और checkout review preview">' +
      '<div class="gs-cart-summary-strip"><div><p class="gs-kicker">CUSTOMER · CART PREVIEW</p><h3>आपके चुने हुए product references</h3><p>' + count + ' इकाई · ' + records.length + ' अलग संदर्भ · केवल इस browser session में</p></div><div class="gs-cart-truth-total"><small>कुल कीमत</small><b>अभी निर्धारित नहीं</b><span>सभी offers और prices अप्रमाणित हैं</span></div></div>' +
      '<div class="gs-cart-main-grid"><div class="gs-cart-lines">' + (lineMarkup || emptyMarkup) + '</div><aside class="gs-cart-aside"><section class="gs-card"><p class="gs-kicker">CHECKOUT READINESS</p><h3>अभी खरीदारी क्यों बंद है?</h3><ul class="gs-cart-gates"><li><span>Seller identity</span><b>NOT VERIFIED</b></li><li><span>Authorised price</span><b>QUOTE PENDING</b></li><li><span>Live inventory</span><b>NOT CONNECTED</b></li><li><span>Serviceability</span><b>NOT VERIFIED</b></li></ul><p>कार्ट का अर्थ केवल product references और requested quantities का preview है। यहाँ कोई stock reserve या financial calculation नहीं होती।</p></section>' + localityPanel +
      (records.length ? '<section class="gs-card gs-cart-review-action"><h3>अगला सुरक्षित कदम</h3><p>चुने गए references, quantities और क्षेत्र preference की review sheet बनाएं। यह order submit नहीं करेगी।</p><button type="button" class="gs-action primary" data-gs-action="cart-review-open">Checkout review preview तैयार करें</button></section>' : '') + '</aside></div>' + reviewPanel + '</section>';
  }

function renderRoleDemo(role,sub,district,region,recs) {
    var demo=getRoleDemo()[role],html='<div class="gs-role-demo" data-role-demo="'+esc(role)+'" data-role-sub="'+esc(sub)+'">';
    var titles={
      customer:{overview:"आपका ग्राहक कार्यक्षेत्र",orders:"ऑर्डर और उनकी स्थिति",cart:"कार्ट और checkout review",wishlist:"आपकी पसंद की सूची",addresses:"डिलीवरी क्षेत्र",support:"सहायता केंद्र"},
      producer:{overview:"उत्पादक कार्यक्षेत्र",profile:"उत्पादक परिचय",products:"उत्पाद draft और तैयारी",orders:"ऑर्डर readiness",settlements:"हिसाब और भुगतान readiness",verification:"पहचान और उत्पत्ति जाँच"},
      seller:{overview:"विक्रेता संचालन",products:"Seller listing workspace","add-product":"नया उत्पाद draft",inventory:"स्टॉक और batch readiness",orders:"Seller order desk","service-area":"सेवा क्षेत्र",billing:"बिलिंग और हिसाब readiness"},
      partner:{overview:"स्थानीय सेवा केंद्र",tasks:"कार्य आवंटन और प्रगति",coverage:"क्षेत्र और क्षमता",deliveries:"कलेक्शन और डिलीवरी",settlement:"सेवा भुगतान readiness",training:"काम सीखने का केंद्र"},
      franchise:{overview:"क्षेत्रीय संचालन कार्यक्षेत्र",territories:"क्षेत्रीय प्रस्ताव",operations:"संचालन readiness",billing:"वाणिज्यिक शर्तें",training:"प्रशिक्षण केंद्र"}
    };
    html+=pageHead(role.toUpperCase()+" / "+sub,titles[role][sub]||"कार्य पृष्ठ","चुना क्षेत्र: "+district+" · "+region+". Session-only simulation; कोई live account, order, stock, payment, assignment या approval नहीं।",chip("DEMO ONLY","warn"));
    html+='<div class="gs-role-simulation-note"><b>SIMULATION ONLY</b><span>सभी IDs synthetic हैं। Actions केवल इस browser session में रहेंगे; कोई backend call या real transaction नहीं होगा।</span></div>';
    if (role === "partner" && ["tasks", "coverage", "deliveries"].indexOf(sub) >= 0) html += renderSharedPartnerExecutionPanel(sub);
    if (role === "franchise") html += renderSharedFranchiseRequestPanel(sub);
    if(role==="customer") {
      if(sub==="overview") {
        html+='<div class="gs-grid">'+metric("Live orders","0","कोई वास्तविक order record नहीं","▣")+metric("Saved references",String(demo.saved.length),"Session-only पसंद सूची","♡")+metric("Area preference",esc(demo.area.district),"Delivery availability नहीं","⌖")+metric("Support previews",String(demo.support.length),"कोई live ticket नहीं","?")+'</div>';
        html+='<div class="gs-grid two">'+card("तीन product divisions","Catalogue references खोजें",'<div class="gs-action-row">'+link("गाँव के उत्पाद","#/browse/village-origin","primary")+link("स्थानीय स्वाद","#/browse/local-food")+link("कला और शिल्प","#/browse/arts-crafts")+'</div>')+'</div>';
        html+=mpScopeSelector(demo.area.district,"ग्राहक का जिला / ब्लॉक / तहसील preference",true,true,"customer");
        html+='<div class="gs-action-row">'+roleDemoButton("क्षेत्र preference रखें","ws-area-save","customer","","primary")+'</div>';
        html+='<div class="gs-card"><h3>खोज शुरू करें</h3><p>Product detail पर स्रोत, locality और verification state देखें।</p><div class="gs-action-row">'+link("पूरा catalogue","#/browse/village-origin","primary")+link("सभी पंजीकरण","#/join")+'</div></div>';
      } else if(sub==="orders") {
        html+='<div class="gs-grid two">'+card("Order lifecycle","Checkout अभी बंद है",'<div class="gs-timeline"><div class="active"><b>चयन</b><small>Product reference</small></div><div><b>Offer</b><small>Price + seller</small></div><div><b>Checkout</b><small>Serviceability</small></div><div><b>Fulfil</b><small>Pack / dispatch</small></div><div><b>Close</b><small>Delivery / support</small></div></div>')+card("वास्तविक ऑर्डर","0",'<p class="gs-muted">कोई payment/order engine जुड़ा नहीं।</p><div class="gs-action-row">'+link("Product खोजें","#/browse/village-origin","primary")+'</div>')+'</div>';
        var customerJourney = getCrossRoleJourney();
        if (customerJourney && customerJourney.cart_preview) html += renderCustomerLifecyclePanel();
        else html+=empty("अभी कोई वास्तविक order नहीं","Seller listing, authorised price, stock और serviceability जुड़ने के बाद ही यहाँ वास्तविक order आएगा। Cart का non-submitted demo preview अलग से जोड़ा जा सकता है।","▣");
      } else if(sub==="wishlist") {
        html+='<div class="gs-toolbar"><select class="gs-field" id="gs-customer-save-select" aria-label="पसंद सूची में product reference चुनें">'+(recs.length?recs.map(r=>'<option value="'+esc(r.id)+'">'+esc(r.id+" · "+r.name)+'</option>').join(""):'<option value="">कोई संदर्भ उपलब्ध नहीं</option>')+'</select>'+roleDemoButton("पसंद में जोड़ें","ws-save-item","customer","","primary")+'</div>';
        html+=demo.saved.length?'<div class="gs-grid two">'+demo.saved.map(function(id){var p=(state.catalogue?.records||[]).find(x=>x.id===id);return roleDemoRecord(p?p.name:id,"Product reference only · no offer",id,"SAVED_IN_SESSION","यह browser-session wishlist है, cart या purchase नहीं।",roleDemoButton("हटाएँ","ws-remove-item","customer",id,"ghost"));}).join("")+'</div>':empty("आपकी session wishlist खाली है","ऊपर से कोई catalogue reference चुनकर पसंद सूची में जोड़ें।","♡");
      } else if(sub==="cart") {
        html += renderCustomerCart();
      } else if(sub==="addresses") {
        html+=mpScopeSelector(demo.area.district,"Area preference preview",true,true,"customer");
        html+='<div class="gs-card"><h3>क्षेत्रीय preference</h3><p class="gs-muted">असली घर का पता, फोन या निजी जानकारी दर्ज न करें।</p><div class="gs-form-field"><label for="gs-customer-area-city">शहर / कस्बा (नमूना)</label><input class="gs-field" id="gs-customer-area-city" aria-label="शहर या कस्बे का नमूना नाम" placeholder="जैसे उज्जैन"></div><div class="gs-action-row">'+roleDemoButton("Preference जाँचें","ws-area-save","customer","","primary")+'</div><p class="gs-form-note">'+esc(demo.area.status)+" · "+esc(demo.area.district)+'</p></div><div class="gs-image-warning">यह service-area preference है। इससे delivery coverage या delivery promise नहीं बनता।</div>';
      } else {
        html+='<div class="gs-card"><h3>सहायता अनुरोध preview</h3><p>फोन, पता, भुगतान या संवेदनशील दस्तावेज़ न डालें।</p><div class="gs-form-field"><label>विषय</label><select class="gs-field" id="gs-customer-support-topic" aria-label="सहायता अनुरोध का विषय चुनें"><option>Product जानकारी</option><option>Producer application</option><option>Website सहायता</option><option>Privacy / policy</option></select></div><div class="gs-form-field"><label for="gs-customer-support-reference">Product reference (optional)</label><input class="gs-field" id="gs-customer-support-reference" aria-label="वैकल्पिक product reference ID" placeholder="MP-0001"></div><div class="gs-action-row">'+roleDemoButton("Support preview बनाएँ","ws-support-preview","customer","","primary")+'</div></div>';
        html+=demo.support.length?'<div class="gs-grid two">'+demo.support.map(x=>roleDemoRecord("Support preview",x.topic,x.id,"LOCAL_PREVIEW_ONLY",x.reference||"कोई product reference नहीं","")).join("")+'</div>':empty("कोई support preview नहीं","Button दबाने पर session-only preview बनेगा, server ticket नहीं।","?");
      }
    } else if(role==="producer") {
      if(sub==="overview") {
        html+='<div class="gs-grid">'+metric("Product drafts",String(demo.products.length),"Catalogue references से अलग","▤")+metric("Checklist",String(Object.keys(demo.checks).filter(k=>demo.checks[k]).length)+"/5","कोई human approval नहीं","⌖")+metric("Live orders","0","कोई live listing नहीं","▣")+metric("Settlements","0","कोई payment event नहीं","₹")+'</div>';
        html+='<div class="gs-grid two">'+card("अगले कदम","Identity, operating site और activity evidence",roleDemoChecklist(role,[{id:"producer-authority",title:"व्यक्ति / संगठन अधिकार",note:"Applicant role and representation"},{id:"producer-site",title:"उत्पादन स्थल",note:"गाँव/कस्बा, ब्लॉक और जिला"},{id:"producer-activity",title:"वास्तविक गतिविधि",note:"GROWN / MADE / PROCESSED / PACKED"},{id:"producer-evidence",title:"Evidence readiness",note:"Checklist only, actual upload नहीं"},{id:"producer-consent",title:"Consent और public profile",note:"स्पष्ट सहमति आवश्यक"}]))+card("उत्पाद draft","SKU और seller listing बनने से पहले",'<div class="gs-action-row">'+roleDemoButton("Draft जोड़ें","ws-product-create","producer","","primary")+'</div>')+'</div>';
        html+=mpScopeSelector(demo.profile.district,"उत्पादक operating location · जिला / ब्लॉक / तहसील",true,true,"producer");
        html+='<div class="gs-action-row">'+roleDemoButton("क्षेत्र preference save करें","ws-area-save","producer","","primary")+'</div>';
      } else if(sub==="profile") {
        html += renderLocalProfileEditor("producer", demo.profile);
        html += mpScopeSelector(demo.profile.district,"उत्पादन स्थल का जिला / ब्लॉक / तहसील reference",true,true,"producer");
        html += '<div class="gs-action-row">' + roleDemoButton("क्षेत्र preference सहेजें","ws-area-save","producer","","ghost") + '</div>';
      } else if(sub==="products") {
        html+='<div class="gs-grid three">'+metric("Draft products",String(demo.products.length),"Session-only drafts","▤")+metric("Reviewed products","0","कोई approval नहीं","✓")+metric("Orderable SKUs","0","कोई active listing नहीं","▣")+'</div><div class="gs-action-row">'+roleDemoButton("नया product draft","ws-product-create","producer","","primary")+'</div><div class="gs-grid two">'+demo.products.map(p=>roleDemoRecord(p.name,"Producer-owned draft preview",p.id,p.status,"Product evidence, exact SKU, compliance, media rights और seller listing अलग review gates हैं।",roleDemoButton("Review checklist","ws-toggle-check","producer",p.id))).join("")+'</div>'+referenceCards(recs.slice(0,3))+renderProducerSharedProductDraftPanel(recs);
      } else if(sub==="orders") {
        html+=empty("Producer order feed connected नहीं","Producer role अपने आप seller/order payee नहीं बनाता। Approved seller listing और order attribution के बाद ही वास्तविक orders आएँगे।","▣");
        html+=demo.orders.map(o=>roleDemoRecord(o.id,"Order attribution preview",o.id,o.status,"कोई ग्राहक, राशि, stock या payment record नहीं।","")).join("");
      } else if(sub==="settlements") {
        html+='<div class="gs-grid three">'+metric("Settlement rows","0","कोई payment data नहीं","₹")+metric("Gross / net amount","Not shown","Approved terms नहीं","⇄")+metric("Reconciliation","Not run","कोई gateway event नहीं","◷")+'</div>'+roleDemoChecklist(role,[{id:"producer-settlement-listing",title:"Approved seller listing",note:"Producer attribution and seller authority"},{id:"producer-settlement-order",title:"Order and invoice snapshot",note:"वास्तविक order event"},{id:"producer-settlement-payment",title:"Payment reconciliation",note:"Verified gateway webhook"},{id:"producer-settlement-tax",title:"Tax / deduction mapping",note:"Contract and applicable rules"},{id:"producer-settlement-audit",title:"Human settlement approval",note:"Append-only audit"}]);
      } else {
        html+='<div class="gs-grid two">'+card("Verification dimensions","हर दावा अलग",roleDemoChecklist(role,[{id:"producer-check-identity",title:"Applicant identity",note:"Private reviewer workflow"},{id:"producer-check-organisation",title:"Organisation authority",note:"Legal / representative evidence"},{id:"producer-check-site",title:"Site and locality",note:"Physical operating location"},{id:"producer-check-origin",title:"Origin and activity",note:"Activity-stage proof"},{id:"producer-check-product",title:"Product compliance",note:"Category-specific safety"}]))+card("Human review boundary","AI suggestion approval का विकल्प नहीं",'<div class="gs-image-warning">Seller identity, origin, GI, safety और compliance approvals जिम्मेदार human reviewer करेंगे।</div>')+'</div>';
      }
    } else if(role==="seller") {
      if(sub==="overview") {
        html+='<div class="gs-grid">'+metric("Listing drafts",String(demo.products.length),"Session-only drafts","▤")+metric("Inventory rows",String(demo.inventory.length),"Synthetic stock example","▦")+metric("Demo order rows",String(demo.orders.length),"Live orders: 0","▣")+metric("Money entries","0","कोई sale / payout नहीं","₹")+'</div>';
        html+='<div class="gs-grid two">'+card("Listing release gates","हर gate अलग",roleDemoChecklist(role,[{id:"seller-authority",title:"Seller authority",note:"Organisation and applicant approval"},{id:"seller-product",title:"Exact product / SKU",note:"Pack, material and variant"},{id:"seller-price",title:"Authorised price",note:"Seller-controlled price only"},{id:"seller-stock",title:"Inventory / batch",note:"Stock ledger and expiry where required"},{id:"seller-compliance",title:"Compliance and media rights",note:"Category and image permissions"}]))+card("Quick actions","Create/review only",'<div class="gs-action-row">'+roleDemoButton("Product draft","ws-product-create","seller","","primary")+link("Inventory","#/workspace/seller/inventory")+'</div>')+'</div>';
        html+=mpScopeSelector(demo.serviceArea.district,"Seller / product owner का operating area · जिला / ब्लॉक / तहसील",true,true,"seller");
        html+='<div class="gs-action-row">'+roleDemoButton("Operating area preference save करें","ws-area-save","seller","","primary")+'</div>';
        html += renderLocalProfileEditor("seller", demo.profile);
      } else if(sub==="products") {
        html+='<div class="gs-grid three">'+metric("Listing drafts",String(demo.products.length),"कोई public seller listing नहीं","▤")+metric("Approved listings","0","Human review required","✓")+metric("Active price rows","0","No authorised price","₹")+'</div><div class="gs-action-row">'+roleDemoButton("नया draft","ws-product-create","seller","","primary")+'</div><div class="gs-grid two">'+demo.products.map(p=>roleDemoRecord(p.name,"Seller listing draft",p.id,p.status,"Catalogue reference, seller draft और active offer अलग entities हैं।",roleDemoButton("Review gates","ws-toggle-check","seller",p.id))).join("")+'</div>'+renderSellerSharedProductDraftPanel();
      } else if(sub==="add-product") {
        html+='<div class="gs-card"><h3>Seller product draft</h3><p class="gs-muted">SKU/offer server पर नहीं बनेगा। असली price, stock और product photos दर्ज न करें।</p><div class="gs-form-grid">'+formField("Draft का नाम","seller-product-name","text","उदाहरण: Demo millet pack")+formField("Division","seller-product-division","select","",["Village Origin","Local Special Foods","Arts / Crafts / Handloom"])+formField("Product form","seller-product-form","text","जैसे 500 g pouch / one piece")+formField("Locality reference","seller-product-locality","select","",districts(),district)+'</div><div class="gs-action-row">'+roleDemoButton("Draft preview बनाएँ","ws-product-create","seller","","primary",'data-name-input="gs-seller-product-name"')+'</div><p class="gs-form-note">यह standalone sample है। Shared Producer drafts Seller / products में review के लिए आते हैं।</p></div>'+renderSellerSharedProductDraftPanel();
      } else if(sub==="inventory") {
        html+=renderSharedDraftInventoryReadinessPanel();
         html+='<div class="gs-image-warning">नीचे दिया गया legacy quantity sample independent synthetic demo है; वह shared Producer draft से linked नहीं है और real stock नहीं है।</div><div class="gs-grid two">'+demo.inventory.map(p=>roleDemoRecord(p.sku,p.id,p.id,"INVENTORY_DEMO","Independent example only · Available: "+p.available+" · Reserved: "+p.reserved,roleDemoButton("Available +1","ws-stock-up","seller",p.id)+" "+roleDemoButton("Available −1","ws-stock-down","seller",p.id))).join("")+'</div>';
      } else if(sub==="orders") {
        html+='<div class="gs-grid three">'+metric("Demo order scenarios",String(demo.orders.length),"No live customer orders","▣")+metric("Payment events","0","No payment data","₹")+metric("Returns","0","No returns API","↩")+'</div><div class="gs-grid two">'+demo.orders.map(o=>roleDemoRecord(o.id,"Synthetic seller order scenario",o.id,o.status,"No customer PII, amount, payment or inventory reservation.",roleDemoButton("अगला preview चरण","ws-order-next","seller",o.id)+" "+roleDemoButton("Exception","ws-order-exception","seller",o.id))).join("")+'</div>';
      } else if(sub==="service-area") {
        html+=mpScopeSelector(demo.serviceArea.district,"Seller का प्रस्तावित service territory",true,true,"seller");
        html+='<div class="gs-action-row">'+roleDemoButton("Preference save करें","ws-area-save","seller","","primary")+'</div><p class="gs-form-note">'+esc(demo.serviceArea.status)+" · "+esc(demo.serviceArea.district)+'</p>'+roleDemoChecklist(role,[{id:"seller-service-pincode",title:"Pincode / locality map",note:"Verified service polygon"},{id:"seller-service-capacity",title:"Inventory and handling capacity",note:"Product-specific"},{id:"seller-service-partner",title:"Active last-mile partner",note:"Approved partner and schedule"}]);
      } else {
        html+='<div class="gs-grid three">'+metric("Invoices","0","No sale invoice","▤")+metric("Payments","0","No gateway records","₹")+metric("Payout rows","0","No settlement","⇄")+'</div>'+roleDemoChecklist(role,[{id:"seller-billing-price",title:"Authorised price and tax",note:"Seller-controlled and reviewed"},{id:"seller-billing-invoice",title:"Invoice snapshot",note:"Order-level immutable copy"},{id:"seller-billing-gateway",title:"Payment reconciliation",note:"Verified event and idempotency"},{id:"seller-billing-refund",title:"Refund / return control",note:"Human approval"},{id:"seller-billing-ledger",title:"Settlement ledger",note:"No fabricated fee or commission"}]);
      }
    } else if(role==="partner") {
      if(sub==="overview") {
        html+='<div class="gs-grid">'+metric("Demo tasks",String(demo.tasks.length),"No live assignments","✓")+metric("Coverage preference",esc(demo.coverage.district),"Not serviceability proof","⌖")+metric("Delivery scenarios",String(demo.deliveries.length),"No real parcels","🚚")+metric("Settlement rows","0","No service payment","₹")+'</div>';
        html+='<div class="gs-grid two">'+card("Operations readiness","Coverage, facility and support",roleDemoChecklist(role,[{id:"partner-capacity",title:"Service capacity",note:"Team, timings and workload"},{id:"partner-facility",title:"Facility / vehicle readiness",note:"Evidence and safety review"},{id:"partner-handover",title:"Handover procedure",note:"Proof and exception handling"},{id:"partner-support",title:"Customer escalation",note:"Ticket and escalation path"}]))+card("Next task","Synthetic task queue",'<div class="gs-action-row">'+link("Task queue","#/workspace/partner/tasks","primary")+link("Coverage","#/workspace/partner/coverage")+'</div>')+'</div>';
        html+=mpScopeSelector(demo.coverage.district,"Partner का district, block और tehsil reference",true,true,"partner");
      } else if(sub==="tasks") {
        html+='<div class="gs-grid three">'+metric("Queued",String(demo.tasks.filter(x=>x.status==="QUEUED_PREVIEW").length),"Demo queue","▣")+metric("Assigned",String(demo.tasks.filter(x=>x.status==="ASSIGNED_PREVIEW").length),"No actual assignment","◎")+metric("Exceptions",String(demo.tasks.filter(x=>x.status==="EXCEPTION_PREVIEW").length),"Preview only","!")+'</div><div class="gs-grid two">'+demo.tasks.map(t=>roleDemoRecord(t.id,t.district+" · "+t.id,t.id,t.status,"Synthetic task only. Confirm capacity before real assignment.",roleDemoButton("अगला task चरण","ws-task-next","partner",t.id)+" "+roleDemoButton("Exception","ws-task-exception","partner",t.id))).join("")+'</div>';
      } else if(sub==="coverage") {
        html+=mpScopeSelector(demo.coverage.district,"Partner का प्रस्तावित सेवा क्षेत्र",true,true,"partner");
        html+='<div class="gs-card"><div class="gs-form-field"><label>Service capability</label><select class="gs-field" id="gs-partner-service" aria-label="पार्टनर सेवा क्षमता चुनें"><option value="COLLECTION_PREVIEW">Collection</option><option value="STORE_PREVIEW">Local store</option><option value="FULFILMENT_PREVIEW">Packing / fulfilment</option><option value="DELIVERY_PREVIEW">Delivery</option></select></div><div class="gs-form-field"><label>Proposed team / operating capacity</label><select class="gs-field" id="gs-partner-capacity" aria-label="Proposed partner capacity चुनें"><option value="INTEREST_ONLY_PREVIEW">अभी केवल रुचि</option><option value="LOCAL_TEAM_PREVIEW">Local team proposed</option><option value="FACILITY_PREVIEW">Facility / collection point proposed</option><option value="VEHICLE_PREVIEW">Vehicle / delivery capability proposed</option></select></div><div class="gs-action-row">'+roleDemoButton("Coverage request preview","ws-area-save","partner","","primary")+'</div><p class="gs-form-note">'+esc(demo.coverage.status)+" · "+esc(demo.coverage.district)+'</p></div>'+roleDemoChecklist(role,[{id:"partner-territory",title:"Territory overlap review",note:"No exclusivity or assignment until approval"},{id:"partner-capability-proof",title:"Capability evidence",note:"Vehicle/facility/staff evidence"},{id:"partner-sla",title:"SLA and escalation",note:"Service hours and exception path"}]);
      } else if(sub==="deliveries") {
        html+='<div class="gs-grid two">'+demo.deliveries.map(d=>roleDemoRecord(d.id,"Synthetic parcel handover",d.id,d.status,d.proof?"Handover checklist reviewed in this session.":"No real route, customer or parcel exists.",roleDemoButton(d.proof?"Proof checked":"Handover checklist","ws-delivery-proof","partner",d.id))).join("")+'</div><div class="gs-image-warning">यह action वास्तविक parcel dispatch या proof of delivery नहीं बनाता।</div>';
      } else if(sub==="settlement") {
        html+='<div class="gs-grid three">'+metric("Service invoices","0","No contracted work","▤")+metric("Settlement amount","Not shown","No approved service rate","₹")+metric("Payout events","0","No payment provider","⇄")+'</div>'+roleDemoChecklist(role,[{id:"partner-settlement-task",title:"Completed task evidence",note:"Verified task lifecycle"},{id:"partner-settlement-sla",title:"Service SLA review",note:"Exceptions and dispute"},{id:"partner-settlement-invoice",title:"Service invoice",note:"Owner-approved rate card"},{id:"partner-settlement-recon",title:"Reconciliation and approval",note:"Human reviewer and audit"}]);
      } else {
        var training=["GramSetu service role","Collection and safe handling","Packing and handover","Customer grievance and escalation","Privacy and data protection","Reconciliation and audit"];
        html+=roleDemoChecklist(role,training.map(function(t,i){return {id:"partner-training-"+i,title:t,note:"Session-only training completion preview"};}))+'<p class="gs-muted">Training completion कोई certificate या operational authorisation नहीं है।</p>';
      }
    } else if(role==="franchise") {
      if(sub==="overview") {
        html+='<div class="gs-grid">'+metric("Requested territory","0","No territory submitted","⌖")+metric("Active stores","0","No agreement","⌂")+metric("Service modules","0","No operation activated","▤")+metric("Commercial terms","Pending","No fee / ROI promise","₹")+metric("MP districts",String(state.mpMaster ? state.mpMaster.summary.districts : 0),"LGD reference master","⌖")+metric("Development blocks",String(state.mpMaster ? state.mpMaster.summary.blocks : 0),"District mapped reference data","▦")+'</div>';
        html+=mpScopeSelector(demo.territory.district,"Franchise owner का प्रस्तावित operating area",true,true,"franchise");
        html+='<div class="gs-grid two">'+card("Territory approval gates","Request से assignment नहीं बनता",roleDemoChecklist(role,[{id:"franchise-boundary",title:"Territory boundary",note:"Real territory master and overlap check"},{id:"franchise-capacity",title:"Local service capacity",note:"Store, collection, fulfilment and support"},{id:"franchise-unit-economics",title:"Unit economics",note:"Verified cost and demand"},{id:"franchise-legal",title:"Legal agreement",note:"Owner review and signatures"}]))+card("Explore model","Operating levels",'<div class="gs-action-row">'+link("Territory request","#/workspace/franchise/territories","primary")+link("Operations","#/workspace/franchise/operations")+'</div>')+'</div>';
      } else if(sub==="territories") {
        html+=mpScopeSelector(demo.territory.district,"Franchise territory request preview",true,true,"franchise");
        html+='<div class="gs-card"><div class="gs-form-field"><label>Requested territory level</label><select class="gs-field" id="gs-franchise-level" aria-label="Requested territory level चुनें"><option value="">चुनें</option><option value="STATE">राज्य</option><option value="DIVISION">डिवीजन / क्षेत्र</option><option value="DISTRICT">जिला</option><option value="BLOCK">तहसील / ब्लॉक</option><option value="VILLAGE">गाँव / वार्ड / स्टोर</option><option value="COLLECTION_DELIVERY">कलेक्शन / डिलीवरी सहयोग</option></select></div><div class="gs-form-field"><label>Proposed service model</label><select class="gs-field" id="gs-franchise-service" aria-label="Proposed franchise service model चुनें"><option value="">चुनें</option><option value="OPERATIONS_COORDINATION">Operations coordination</option><option value="COLLECTION">Product collection</option><option value="LOCAL_FULFILMENT">Local fulfilment</option><option value="DELIVERY_NETWORK">Delivery network</option><option value="TRAINING_SUPPORT">Training / support</option><option value="MULTI_SERVICE">Multi-service proposal</option></select></div><div class="gs-form-field"><label>Proposed capacity (sample only)</label><select class="gs-field" id="gs-franchise-capacity" aria-label="प्रस्तावित फ्रेंचाइज़ क्षमता चुनें"><option value="">चुनें</option><option value="LOW_PREVIEW">Small pilot</option><option value="MEDIUM_PREVIEW">District pilot</option><option value="HIGH_PREVIEW">Multi-location review</option></select></div><div class="gs-action-row">'+roleDemoButton("Request preview save करें","ws-territory-save","franchise","","primary")+'</div><p class="gs-form-note">'+esc(demo.territory.status)+" · "+esc(demo.territory.district)+'</p></div>'+mpMasterDetail(demo.territory.district)+territoryCards();
      } else if(sub==="operations") {
        html+=roleDemoChecklist(role,[{id:"franchise-ops-serviceability",title:"Service-area validation",note:"Pincode and operational capacity"},{id:"franchise-ops-producer",title:"Producer / seller network",note:"Approved members only"},{id:"franchise-ops-collection",title:"Collection and storage",note:"Handling, inventory and safety"},{id:"franchise-ops-partner",title:"Local partner capacity",note:"Non-overlapping coverage"},{id:"franchise-ops-grievance",title:"Customer grievance",note:"Escalation and response"},{id:"franchise-ops-recon",title:"Daily reconciliation",note:"Ledger and audit"}]);
      } else if(sub==="billing") {
        html+='<div class="gs-image-warning">Franchise fee, royalty, deposit, commission, ROI, exclusivity और earning claim अभी स्वीकृत नहीं हैं। कोई राशि या return promise प्रदर्शित नहीं होगी।</div>'+roleDemoChecklist(role,[{id:"franchise-billing-scope",title:"Territory and service scope",note:"Approved scope"},{id:"franchise-billing-cost",title:"Cost structure",note:"Evidence-based unit economics"},{id:"franchise-billing-contract",title:"Legal / commercial agreement",note:"Owner approval and signature"},{id:"franchise-billing-audit",title:"Settlement and audit design",note:"Reconciliation"}]);
      } else {
        var modules=["GramSetu operating model","Territory responsibilities","Producer / seller onboarding","Product trust and compliance","Customer support and grievance","Finance and audit"];
        html+=roleDemoChecklist(role,modules.map(function(t,i){return {id:"franchise-training-"+i,title:t,note:"Training module preview"};}))+'<p class="gs-muted">Training state कोई operating certificate या franchise authorisation नहीं है।</p>';
      }
    }
    html+='<div class="gs-role-demo-footer"><span>Session activity: '+String(demo.events.length)+'</span><span>Independent synthetic role fixture · shared journey/cart अलग</span>'+roleDemoButton("इस भूमिका का demo reset करें","ws-role-demo-reset",role,"","ghost",'data-testid="role-demo-reset"')+'</div></div>';
    return html;
  }

  function stagingApplicationKindsForRole(role) {
    if (role === "producer") return ["PRODUCER"];
    if (role === "seller") return ["SELLER"];
    if (role === "partner") return ["PARTNER","DELIVERY"];
    if (role === "franchise") return ["FRANCHISE"];
    return [];
  }
  function stagingApplicationStatus(status) {
    var map = {
      SUBMITTED:{label:"आवेदन जमा हुआ",note:"प्रारंभिक समीक्षा की प्रतीक्षा में",tone:"info"},
      UNDER_REVIEW:{label:"समीक्षा जारी",note:"आवेदन reviewer के पास है",tone:"warn"},
      NEEDS_INFORMATION:{label:"अतिरिक्त जानकारी चाहिए",note:"आवेदन में जानकारी जोड़ने की आवश्यकता है",tone:"warn"},
      APPROVED_IN_PRINCIPLE:{label:"सैद्धांतिक स्वीकृति",note:"अंतिम सत्यापन / अनुबंध / role activation बाकी",tone:"success"},
      REJECTED:{label:"स्वीकृत नहीं",note:"निर्णय दर्ज किया गया है",tone:"danger"},
      WITHDRAWN:{label:"वापस लिया गया",note:"आवेदन बंद है",tone:"muted"}
    };
    return map[String(status || "").toUpperCase()] || {label:"स्थिति उपलब्ध नहीं",note:"Status code: "+String(status || "UNKNOWN"),tone:"muted"};
  }
  function stagingApplicationsForRole(role) {
    var kinds = stagingApplicationKindsForRole(role);
    return (state.stagingApplications || []).filter(function(row){return kinds.indexOf(String(row.application_type || "").toUpperCase()) >= 0;});
  }
  function stagingApplicationDate(value) {
    var date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "तारीख उपलब्ध नहीं";
    return date.toLocaleString("hi-IN",{dateStyle:"medium",timeStyle:"short"});
  }
  function loadStagingApplications(force) {
    if (!legacyStagingEnabled()) return Promise.resolve([]);
    var requestedUserId = String(window.__gsStagingUserId || "");
    if (!requestedUserId) {
      state.stagingApplications = [];
      state.stagingApplicationsUserId = "";
      state.stagingApplicationsLoading = false;
      state.stagingApplicationsLoaded = true;
      state.stagingApplicationsError = "";
      return Promise.resolve([]);
    }
    if (state.stagingApplicationsLoading) return Promise.resolve(state.stagingApplications);
    if (!force && state.stagingApplicationsLoaded && state.stagingApplicationsUserId === requestedUserId) {
      return Promise.resolve(state.stagingApplications);
    }
    state.stagingApplicationsLoading = true;
    state.stagingApplicationsError = "";
    var requestToken = (Number(state.stagingApplicationsRequestToken) || 0) + 1;
    state.stagingApplicationsRequestToken = requestToken;

    function failLookup(message) {
      if (requestToken !== state.stagingApplicationsRequestToken) return [];
      var sameApplicant = String(window.__gsStagingUserId || "") === requestedUserId;
      state.stagingApplications = [];
      state.stagingApplicationsUserId = sameApplicant ? requestedUserId : "";
      state.stagingApplicationsLoaded = sameApplicant;
      state.stagingApplicationsError = sameApplicant ? message : "";
      return [];
    }

    return listMyRegistrationIntakes().then(function(result){
      // A live staging lookup can return an empty result before a refresh
      // succeeds. Retry once while the same applicant still owns this request.
      if (requestToken === state.stagingApplicationsRequestToken &&
          String(window.__gsStagingUserId || "") === requestedUserId &&
          result && String(result.userId || "") === requestedUserId &&
          Array.isArray(result.rows) && !result.rows.length) {
        return listMyRegistrationIntakes();
      }
      return result;
    }).then(function(result){
      if (requestToken !== state.stagingApplicationsRequestToken) return [];
      var activeUserId = String(window.__gsStagingUserId || "");
      var resultUserId = result && result.userId ? String(result.userId) : "";
      if (activeUserId !== requestedUserId || resultUserId !== requestedUserId) {
        return failLookup("इस सत्र में आवेदन की स्थिति की पुष्टि नहीं हुई।");
      }
      state.stagingApplicationsUserId = resultUserId;
      state.stagingApplications = result && Array.isArray(result.rows) ? result.rows : [];
      state.stagingApplicationsLoaded = true;
      return state.stagingApplications;
    }).catch(function(error){
      return failLookup(String(error && error.message || error || "Application status could not be loaded"));
    }).finally(function(){
      if (requestToken !== state.stagingApplicationsRequestToken) return;
      state.stagingApplicationsLoading = false;
      scheduleRender();
    });
  }
  function renderStagingApplicationsPanel(role) {
    if (!legacyStagingEnabled() || !stagingApplicationKindsForRole(role).length) return "";
    var rows = stagingApplicationsForRole(role);
    var target = role === "producer" ? "#/apply/producer" : role === "seller" ? "#/apply/seller" : role === "partner" ? "#/apply/partner" : "#/apply/franchise";
    var html = '<section class="gs-card gs-staging-applications" data-testid="staging-applications-panel" aria-live="polite">' +
      '<div class="gs-staging-applications-head"><div><p class="gs-kicker">NEON STAGING · MY APPLICATIONS</p><h3>मेरे पंजीकरण आवेदन</h3><p class="gs-muted">यह सूची केवल इस signed-in account के read-only application status दिखाती है। कोई approval या profile activation यहाँ नहीं होता।</p></div><button type="button" class="gs-action" data-gs-staging-applications-refresh>Refresh</button></div>';
    if (state.stagingApplicationsLoading) {
      html += '<div class="gs-staging-applications-empty" role="status">आपके आवेदन की स्थिति लोड हो रही है…</div>';
    } else if (state.stagingApplicationsError) {
      html += '<div class="gs-image-warning" role="status">आवेदन स्थिति अभी लोड नहीं हुई। Neon connection / permission की जाँच करें। <small>'+esc(state.stagingApplicationsError)+'</small></div>';
    } else if (!state.stagingApplicationsUserId) {
      html += '<div class="gs-staging-applications-empty" role="status">पहले ऊपर अपने verified Neon staging account से login करें।</div>';
    } else if (!rows.length) {
      html += '<div class="gs-staging-applications-empty" role="status">इस account के लिए अभी कोई '+(role==="producer"?"उत्पादक":role==="seller"?"विक्रेता":role==="partner"?"पार्टनर":"फ्रेंचाइज़")+' application नहीं मिला।</div>';
    } else {
      html += '<div class="gs-staging-application-list">'+rows.map(function(row){
        var info=stagingApplicationStatus(row.application_status);
        return '<article class="gs-staging-application-row"><div class="gs-staging-application-main"><div><b>'+esc(row.application_type)+'</b><small>'+esc(row.form_schema_version || "Schema version unavailable")+' · '+esc(stagingApplicationDate(row.submitted_at))+'</small></div><span class="gs-pill '+esc(info.tone)+'">'+esc(info.label)+'</span></div><p>'+esc(info.note)+'</p><small class="gs-staging-application-reference">Reference: '+esc(row.id)+'</small></article>';
      }).join("")+'</div>';
    }
    html += '<div class="gs-staging-applications-foot"><span class="gs-muted">आवेदन जमा होना, seller verification या public listing की स्वीकृति नहीं है।</span><a class="gs-action" href="'+target+'">नया / जारी आवेदन देखें →</a></div></section>';
    return html;
  }

  function loadStagingReviewQueue(force) {
    if (!legacyStagingEnabled()) return Promise.resolve([]);
    if (state.stagingReviewLoading) return Promise.resolve(state.stagingReviewQueue || []);
    if (!force && state.stagingReviewLoaded) return Promise.resolve(state.stagingReviewQueue || []);
    state.stagingReviewLoading = true;
    state.stagingReviewError = "";
    state.stagingReviewDiagnostic = null;
    var token = (Number(state.stagingReviewRequestToken) || 0) + 1;
    state.stagingReviewRequestToken = token;
    return listRegistrationReviewQueueStaging(100).then(function(result) {
      if (token !== state.stagingReviewRequestToken) return [];
      var activeUserId = String(window.__gsStagingUserId || "");
      var resultUserId = result && result.userId ? String(result.userId) : "";
      if (!resultUserId || (activeUserId && activeUserId !== resultUserId)) {
        throw new Error("REVIEWER_SESSION_CHANGED");
      }
      state.stagingReviewUserId = resultUserId;
      state.stagingReviewQueue = result && Array.isArray(result.rows) ? result.rows : [];
      state.stagingReviewLoaded = true;
      return state.stagingReviewQueue;
    }).catch(function(error) {
      if (token !== state.stagingReviewRequestToken) return [];
      state.stagingReviewQueue = [];
      state.stagingReviewUserId = "";
      state.stagingReviewLoaded = true;
      var code = [
        "AUTH_REQUIRED","REVIEW_QUEUE_AUTH_REQUIRED","REVIEWER_REQUIRED","REVIEWER_SESSION_CHANGED"
      ].find(function(known) { return error?.code === known || error?.message === known; });
      state.stagingReviewError = code || "REVIEW_QUEUE_UNAVAILABLE";
      state.stagingReviewDiagnostic = code === "REVIEW_QUEUE_AUTH_REQUIRED" ? error.queueDiagnostic : null;
      return [];
    }).finally(function() {
      if (token !== state.stagingReviewRequestToken) return;
      state.stagingReviewLoading = false;
      scheduleRender();
    });
  }

  function stagingReviewDate(value) {
    var date = new Date(value);
    return Number.isFinite(date.getTime())
      ? date.toLocaleString("hi-IN",{dateStyle:"medium",timeStyle:"short"})
      : "तारीख उपलब्ध नहीं";
  }

  function renderStagingReviewPanel() {
    if (!legacyStagingEnabled()) return "";
    var rows = Array.isArray(state.stagingReviewQueue) ? state.stagingReviewQueue : [];
    var html = '<section class="gs-card gs-staging-applications" data-testid="staging-review-queue" aria-live="polite">' +
      '<div class="gs-staging-applications-head"><div><p class="gs-kicker">NEON STAGING · ROLE-GATED REVIEW</p><h3>वास्तविक staging आवेदन कतार</h3><p class="gs-muted">यह panel केवल authenticated VERIFIER / OPERATIONS_ADMIN / SUPER_ADMIN role को RPC से उपलब्ध होगा। कोई public listing या seller activation नहीं होता।</p></div>' +
      '<button type="button" class="gs-action" data-gs-staging-review-refresh' + (state.stagingReviewLoading ? ' aria-disabled="true"' : '') + '>Queue refresh</button></div>';
    if (state.stagingReviewLoading) {
      html += '<div class="gs-staging-applications-empty" role="status">Neon की reviewer queue लोड हो रही है…</div>';
    } else if (state.stagingReviewError) {
      var message = state.stagingReviewError;
      var denied = /REVIEWER_REQUIRED|permission denied|42501/i.test(message);
      var authRequired = /AUTH_REQUIRED|session|not authenticated/i.test(message);
      var queueAuthRequired = message === "REVIEW_QUEUE_AUTH_REQUIRED";
      var diagnostic = queueAuthRequired && state.stagingReviewDiagnostic;
      var sessionChanged = message === "REVIEWER_SESSION_CHANGED";
      var decisionConflict = message === "REVIEW_IDEMPOTENCY_KEY_CONFLICT";
      html += '<div class="gs-image-warning" role="status">' +
        (denied ? '<b>इस account को reviewer role नहीं दिया गया है।</b><p>Queue access default-deny है। केवल project owner द्वारा अधिकृत reviewer account ही इसे खोल सकता है।</p>' :
         sessionChanged ? '<b>समीक्षक सत्र बदल गया।</b><p>सही खाता जाँचकर Queue refresh करें।</p>' :
         decisionConflict ? '<b>पिछला निर्णय अलग जानकारी के साथ दर्ज है।</b><p>नया निर्णय लेने से पहले Queue refresh करें।</p>' :
         queueAuthRequired ? '<b>Staging सत्र मिला, लेकिन कतार ने अनुरोध स्वीकार नहीं किया।</b><p>Queue refresh करें। आवेदन की जानकारी तब तक नहीं दिखाई जाएगी।</p>' :
         authRequired ? '<b>पहले staging account से sign in करें।</b><p>Credentials और OTP केवल browser में दर्ज करें।</p>' :
         '<b>Reviewer queue अभी लोड नहीं हुई।</b><p>Neon connection, migration और access configuration जाँचें।</p>') +
        '<small>'+esc(message)+'</small>' +
        (diagnostic ? '<p class="gs-muted" data-testid="staging-review-diagnostic">HTTP '+esc(diagnostic.status)+
          ' · कतार के अनुरोध '+esc(diagnostic.reads)+' · '+esc(diagnostic.checkedAt)+'</p>' : '') + '</div>';
    } else if (!state.stagingReviewUserId) {
      html += '<div class="gs-staging-applications-empty" role="status">पहले staging account से sign in करें; फिर server reviewer role जाँचेगा।</div>';
    } else if (!rows.length) {
      html += '<div class="gs-staging-applications-empty" role="status">इस reviewer scope में अभी कोई pending application नहीं है।</div>';
    } else {
      html += '<div class="gs-grid two">'+rows.map(function(row) {
        var status = String(row.application_status || "SUBMITTED");
        var id = String(row.intake_id || "");
        var buttons = "";
        if (["SUBMITTED","NEEDS_INFORMATION"].includes(status)) {
          buttons += opsAction("Review शुरू करें","ops-review-started",id);
        }
        if (["SUBMITTED","UNDER_REVIEW","NEEDS_INFORMATION","APPROVED_IN_PRINCIPLE"].includes(status)) {
          buttons += ' <select class="gs-field" aria-label="आवश्यक प्रमाण श्रेणी" data-gs-review-evidence="'+esc(id)+'">' +
            '<option value="ORIGIN_ACTIVITY">Origin / activity</option>' +
            '<option value="IDENTITY_AUTHORITY">Identity / authority</option>' +
            '<option value="PRODUCT_SPECIFICATION">Product specification</option>' +
            '<option value="COMPLIANCE">Compliance</option>' +
            '<option value="MEDIA_RIGHTS">Media rights</option>' +
            '<option value="CAPACITY">Capacity</option>' +
            '<option value="OTHER">Other</option></select> ' +
            opsAction("जानकारी माँगें","ops-review-needs-information",id);
          buttons += ' ' + opsAction("प्रारंभिक समीक्षा पूरी","ops-review-approved-in-principle",id);
        }
        return '<article class="gs-card gs-ops-record" data-ops-record="'+esc(id)+'" data-search="'+esc((row.application_type+" "+id+" "+status).toLowerCase())+'">' +
          '<div class="gs-ops-record-head"><div><p class="gs-kicker">APPLICATION · '+esc(id)+'</p><h3>'+esc(row.application_type || "APPLICATION")+'</h3>' +
          '<p>'+esc(row.form_schema_version || "Schema unavailable")+' · '+esc(stagingReviewDate(row.submitted_at))+'</p></div>'+opsStatus(status)+'</div>' +
          '<p class="gs-ops-note">यह review action application status और immutable review/audit event बदलेगा। यह organisation, producer/seller profile, listing, price, stock या order create नहीं करेगा।</p>' +
          '<div class="gs-action-row">'+buttons+'</div></article>';
      }).join("")+'</div>';
    }
    html += '<p class="gs-muted">Reviewer decisions auditable और idempotent हैं। “प्रारंभिक समीक्षा पूरी” वास्तविक KYC, seller verification या marketplace publication नहीं है।</p></section>';
    return html;
  }

  function reviewerActionKey(intakeId,eventType,decisionCode) {
    var storageKey = "gramsetu.reviewer-action.v1:"+intakeId+":"+eventType+":"+decisionCode;
    var key = "";
    try { key = sessionStorage.getItem(storageKey) || ""; } catch (error) {}
    if (!key) {
      key = (window.crypto && typeof window.crypto.randomUUID === "function")
        ? window.crypto.randomUUID()
        : "qa-"+Date.now()+"-"+Math.random().toString(16).slice(2);
      try { sessionStorage.setItem(storageKey,key); } catch (error) {}
    }
    return { storageKey: storageKey, key: key };
  }

  function runStagingReviewAction(btn,key) {
    var intakeId = String(btn.getAttribute("data-ops-id") || "");
    var mapping = {
      "ops-review-started": { eventType:"STARTED_REVIEW", decisionCode:"REVIEW_STARTED" },
      "ops-review-needs-information": { eventType:"NEEDS_INFORMATION", decisionCode:"ORIGIN_EVIDENCE_REQUIRED" },
      "ops-review-approved-in-principle": { eventType:"APPROVED_IN_PRINCIPLE", decisionCode:"PRELIMINARY_REVIEW_PASSED" }
    };
    var action = mapping[key];
    if (!action || !intakeId || !legacyStagingEnabled()) {
      showToast("यह reviewer action केवल authenticated Neon staging पर उपलब्ध है।");
      return;
    }
    var payload = {};
    if (action.eventType === "NEEDS_INFORMATION") {
      var selector = document.querySelector('[data-gs-review-evidence="'+CSS.escape(intakeId)+'"]');
      var category = selector ? selector.value : "OTHER";
      payload = {
        requested_evidence_categories:[category],
        review_checklist_version:"gramsetu-review-checklist/1.0"
      };
    }
    var idempotency = reviewerActionKey(intakeId,action.eventType,action.decisionCode);
    var reviewerUserId = state.stagingReviewUserId;
    state.stagingReviewBusyId = intakeId+":"+action.eventType;
    btn.disabled = true;
    reviewRegistrationStaging(intakeId,action.eventType,action.decisionCode,idempotency.key,payload).then(function(result) {
      try { sessionStorage.removeItem(idempotency.storageKey); } catch (error) {}
      if (reviewerUserId !== state.stagingReviewUserId) return;
      state.stagingReviewBusyId = "";
      state.stagingReviewLoaded = false;
      showToast("Review event सुरक्षित हुआ · "+String(result && result.application_status || "RECORDED"));
      return loadStagingReviewQueue(true);
    }).catch(function(error) {
      if (reviewerUserId !== state.stagingReviewUserId) return;
      state.stagingReviewBusyId = "";
      var message = String(error && error.message || error);
      var code = String(error && error.code || "");
      var accessRequired = /REVIEWER_REQUIRED|AUTH_REQUIRED|permission denied|42501|28000/i;
      var decisionConflict = code === "REVIEW_IDEMPOTENCY_KEY_CONFLICT" || message === "REVIEW_IDEMPOTENCY_KEY_CONFLICT";
      if (decisionConflict) {
        try { sessionStorage.removeItem(idempotency.storageKey); } catch (error) {}
      }
      if (decisionConflict || accessRequired.test(code) || accessRequired.test(message)) {
        state.stagingReviewRequestToken += 1;
        state.stagingReviewQueue = [];
        state.stagingReviewUserId = "";
        state.stagingReviewLoading = false;
        state.stagingReviewLoaded = true;
        state.stagingReviewError = decisionConflict ? "REVIEW_IDEMPOTENCY_KEY_CONFLICT" :
          /AUTH_REQUIRED|28000/i.test(code+" "+message) ? "AUTH_REQUIRED" : "REVIEWER_REQUIRED";
      }
      showToast("Reviewer action लागू नहीं हुआ: "+message);
      scheduleRender();
    });
  }

  function rolePage(role, sub) {
    var district = selectedDistrict();
    var region = regionByDistrict[district] || "मध्य प्रदेश";
    var recs = referenceRecords(6);
    var out = '<div class="gs-ops-shell">';
    var titleMap = {
      customer:{overview:"आपका ग्राहक कार्यक्षेत्र",orders:"ऑर्डर और उनकी स्थिति",cart:"कार्ट और checkout review",wishlist:"आपकी पसंद की सूची",addresses:"डिलीवरी क्षेत्र",support:"सहायता केंद्र"},
      producer:{overview:"उत्पादक कार्यक्षेत्र",profile:"उत्पादक परिचय",application:"जुड़ने का आवेदन",products:"आपके उत्पाद",orders:"उत्पाद ऑर्डर",settlements:"हिसाब और भुगतान",verification:"उत्पत्ति और पहचान जाँच"},
      seller:{overview:"विक्रेता संचालन",products:"उत्पाद सूची", "add-product":"नया उत्पाद तैयार करें",inventory:"स्टॉक और बैच व्यवस्था",orders:"ऑर्डर प्रबंधन","service-area":"सेवा क्षेत्र",billing:"बिलिंग और हिसाब"},
      partner:{overview:"स्थानीय सेवा केंद्र",application:"पार्टनर पंजीकरण","delivery-application":"डिलीवरी पार्टनर पंजीकरण",tasks:"काम और जिम्मेदारियाँ",coverage:"आपका सेवा क्षेत्र",deliveries:"संग्रह और डिलीवरी",settlement:"सेवा भुगतान",training:"काम सीखने का केंद्र"},
      franchise:{overview:"क्षेत्रीय संचालन कार्यक्षेत्र",territories:"क्षेत्रीय मॉडल",application:"फ्रेंचाइज़ आवेदन",operations:"संचालन व्यवस्था",billing:"वाणिज्यिक शर्तें",training:"प्रशिक्षण केंद्र"},
      ops:{overview:"केंद्रीय संचालन नियंत्रण कक्ष",verification:"सत्यापन कार्यप्रवाह",catalogue:"कैटलॉग और SKU नियंत्रण","legacy-images":"पुरानी HTML / GitHub hosted image library","media-review":"उत्पाद छवि QA और अधिकार समीक्षा",orders:"ऑर्डर नियंत्रण",logistics:"लॉजिस्टिक्स और सेवा क्षमता",finance:"वित्त और भुगतान नियंत्रण",partners:"पार्टनर नेटवर्क",ai:"AI संचालन सहायक",audit:"ऑडिट और गतिविधि रिकॉर्ड",system:"डिजाइन और क्षेत्र सेटिंग"}
    };
    var title = titleMap[role] && titleMap[role][sub] ? titleMap[role][sub] : "कार्य पृष्ठ";
    out += pageHead(role.toUpperCase() + " / " + sub, title, "चुना क्षेत्र: " + district + " · " + region + ". यह स्क्रीन वास्तविक उत्पाद-प्रवाह का डेमो है; कोई लाइव account या लेन-देन नहीं।", chip("UI Simulation", "info"));
    out += banner("तालिकाएँ, फ़ॉर्म, फ़िल्टर और पृष्ठ-नेविगेशन वास्तविक उत्पाद की तरह चलेंगे। नमूना डेटा को वास्तविक ग्राहक, विक्रेता, स्टॉक या ऑर्डर न समझें।");
    out += renderCrossRoleJourneyPanel(role, sub, recs);
    if (role === "partner" && sub === "tasks") out += '<section data-gs-assisted-request></section>';
    if (assistedIntakeFixtureEnabled() && ((role === "partner" && sub === "tasks") || (role === "customer" && sub === "support"))) {
      out += '<section data-gs-assisted-intake-fixture></section>';
    }
    if (gaonCollectiveQuotesEnabled(role, sub)) out += '<section class="gs-card" data-gaon-collective-quotes></section>';
    if (gaonLifecycleFixtureEnabled(role, sub)) out += '<section data-gs-gaon-lifecycle-fixture></section>';
    if (cityInboundFixtureEnabled(role, sub)) out += '<section class="gs-card" data-gs-city-inbound-fixture></section>';
    if (cityPosReviewEnabled(role,sub)) out += '<section class="gs-card" data-gs-city-pos-review></section>';
    if (cityPosFixtureEnabled(role, sub)) out += '<section class="gs-card" data-gs-city-pos-fixture></section>';
    if (cityVariantFixtureEnabled(role, sub)) out += '<section class="gs-card" data-gs-city-variant-fixture></section>';
    if (cityVariantEvidenceFixtureEnabled(role, sub)) out += '<section class="gs-card" data-gs-city-variant-evidence-fixture></section>';
    if (pickupOperationsFixtureEnabled(role, sub)) out += '<section class="gs-card" data-gs-pickup-operations></section>';
    if (codShiftFixtureEnabled(role, sub)) out += '<section class="gs-card" data-gs-cod-shift="' + role + '"></section>';
    if (pickupFinanceFixtureEnabled(role, sub)) out += '<section class="gs-card" data-gs-pickup-finance></section>';
    if (franchiseReturnWorkFixtureEnabled(role, sub)) out += '<section class="gs-card" data-gs-franchise-return-work></section>';
    if (franchiseOrdersFixtureEnabled(role, sub)) out += '<section class="gs-card" data-gs-franchise-orders-fixture></section>';
    if (pickupRatingsFixtureEnabled(role, sub)) out += '<section class="gs-card" data-gs-pickup-ratings></section>';
    if (wholesaleRfqFixtureEnabled(role, sub)) out += '<section class="gs-card" data-gs-wholesale-rfq-fixture></section>';
    if (franchisePickupFixtureEnabled(role, sub)) out += '<section class="gs-card" data-gs-franchise-pickup-fixture></section>';
    if (transferReconciliationFixtureEnabled() &&
        ((role === "partner" && sub === "deliveries") || (role === "franchise" && sub === "operations"))) {
      out += '<section data-gs-transfer-reconciliation-fixture></section>';
    }
    if (role === "ops" && sub === "orders" && supportTriageFixtureEnabled()) {
      out += '<section data-gs-support-triage-fixture></section>';
    }
    if (role === "ops" && sub === "orders" && returnCustodyFixtureEnabled()) {
      out += '<section data-gs-return-custody-fixture></section>';
    }
    if (listingQueueFixtureEnabled()) {
      if (role === "seller" && sub === "products") out += '<section data-gs-listing-queue-fixture="AUTHOR"></section>';
      if (role === "ops" && sub === "verification") out += '<section data-gs-listing-queue-fixture="REVIEWER"></section>';
    }
    if (role !== "customer" && role !== "ops" && (sub === "overview" || sub === "application" || sub === "profile" || sub === "delivery-application")) out += renderStagingApplicationsPanel(role);
    if (role === "ops") out += renderSharedOpsJourneyPanel(sub);
    if (role === "customer" && sub === "support" && getCrossRoleJourney() && getCrossRoleJourney().cart_preview) out += renderCustomerLifecyclePanel();

    var roleDemoPages = {customer:["overview","orders","cart","wishlist","addresses","support"],producer:["overview","profile","products","orders","settlements","verification"],seller:["overview","products","add-product","inventory","orders","service-area","billing"],partner:["overview","tasks","coverage","deliveries","settlement","training"],franchise:["overview","territories","operations","billing","training"]};
    if (roleDemoPages[role] && roleDemoPages[role].indexOf(sub) >= 0) {
      out += renderRoleDemo(role,sub,district,region,recs);
    } else if (role === "ops" && ["overview","verification","catalogue","orders","logistics","finance","partners","ai","audit","system"].indexOf(sub) >= 0) {
      out += renderOpsDemo(sub,district,region,recs);
    } else if (role === "customer") {
      if (sub === "overview") {
        out += '<div class="gs-grid">' + metric("लाइव ऑर्डर","0","अभी कोई वास्तविक ऑर्डर नहीं","▣") + metric("पसंद के संदर्भ","0","आपकी सूची अभी खाली है","♡") + metric("चुना हुआ जिला",district,"केवल UI preference","⌖") + metric("सहायता अनुरोध","0","अभी कोई अनुरोध भेजा नहीं गया","?") + '</div>';
        out += '<div class="gs-grid two">' + card("खोज से शुरुआत करें","मध्य प्रदेश के उत्पादों और स्थानीय पहचान को देखें",'<div class="gs-action-row">' + link("गाँव के उत्पाद देखें","#/browse/village-origin","primary") + link("स्थानीय स्वाद","#/browse/local-food") + link("कला और शिल्प","#/browse/arts-crafts") + '</div>') + card("आपका क्षेत्र","अपने जिले का स्थानीय दृश्य चुनें",'<div class="gs-form-field"><label>जिला</label><select class="gs-field" data-action="district" aria-label="जिला चुनें">' + districtOptions(district) + '</select></div><p class="gs-muted" style="margin-top:8px">रंग और स्थानीय पेज बदलेंगे; delivery उपलब्धता इससे प्रमाणित नहीं होती।</p>') + '</div>';
        out += '<section class="gs-card"><div class="gs-section-title"><h3>खोजने योग्य उत्पाद संदर्भ</h3>' + link("पूरा कैटलॉग खोलें","#/browse/village-origin") + '</div>' + referenceCards(recs.slice(0,3)) + '</section>';
      } else if (sub === "orders") {
        out += '<div class="gs-grid two">' + card("ऑर्डर स्थिति","अभी वास्तविक ऑर्डर इंजन जुड़ा नहीं है",metric("लाइव ऑर्डर","0","कोई transaction record नहीं","▣")) + card("ऑर्डर कैसे चलेगा","ऑर्डर चालू होने पर ग्राहक को यही चरण दिखेंगे",'<div class="gs-timeline"><div class="active"><b>चयन</b><small>उत्पाद चुनें</small></div><div><b>पुष्टि</b><small>कीमत / उपलब्धता</small></div><div><b>भुगतान</b><small>सुरक्षित payment</small></div><div><b>डिस्पैच</b><small>विक्रेता / पार्टनर</small></div><div><b>डिलीवरी</b><small>प्राप्ति / सहायता</small></div></div>') + '</div>';
        out += empty("अभी कोई वास्तविक ऑर्डर नहीं","यहाँ ऑर्डर नंबर, विक्रेता पुष्टि, भुगतान रसीद, पैकिंग, dispatch और delivery updates आएँगे।","📦");
        out += '<div class="gs-action-row">' + link("उत्पाद खोजें","#/browse/village-origin","primary") + link("सहायता केंद्र","#/workspace/customer/support") + '</div>';
      } else if (sub === "wishlist") {
        out += '<div class="gs-local-callout"><b>पसंद सूची का डेमो</b><p>आप संदर्भों को देख सकते हैं। अभी कोई वास्तविक seller listing या खरीदने योग्य offer सक्रिय नहीं है।</p></div>' + referenceCards(recs);
      } else if (sub === "addresses") {
        out += demoForm("डिलीवरी क्षेत्र का डेमो","गली, मकान, फोन या निजी पता दर्ज न करें। अभी केवल क्षेत्र-स्तर का UI preview है।",formField("जिला","area_district","select","",districts(),district) + formField("शहर / कस्बा","area_city","text","उदाहरण: उज्जैन") + formField("पिन कोड","area_pin","text","केवल 6 अंकों का उदाहरण, असली पता नहीं"),"क्षेत्र जाँचें");
        out += '<div class="gs-form-note" style="margin-top:10px">Serviceability अभी live नहीं है। पिन कोड चुनने से delivery वादा नहीं बनता।</div>';
      } else {
        out += demoForm("सहायता अनुरोध का डेमो","यह फ़ॉर्म केवल स्थानीय preview दिखाएगा; कोई ticket server पर नहीं बनेगा।",formColumns("support") + formField("संदर्भ SKU (वैकल्पिक)","support_sku","text","उदाहरण: MP-0001"),"संदेश का preview");
        out += '<div class="gs-grid two">' + card("सहायता के विषय","उत्पाद / उत्पादक / डिलीवरी / तकनीकी मदद",'<div class="gs-sample-list"><div class="gs-sample-item"><b>उत्पाद जानकारी</b>' + chip("मदद", "info") + '</div><div class="gs-sample-item"><b>उत्पादक आवेदन</b>' + chip("मदद", "info") + '</div><div class="gs-sample-item"><b>गोपनीयता और सुरक्षा</b>' + chip("नीति", "warn") + '</div></div>') + card("नीति केंद्र","किसी भुगतान या संवेदनशील दस्तावेज़ का आदान-प्रदान इस डेमो में न करें",'<div class="gs-action-row">' + link("नीतियाँ पढ़ें","#/policies","ghost") + link("सत्यापन प्रक्रिया","#/verification") + '</div>') + '</div>';
      }
    } else if (role === "producer") {
      if (sub === "overview") {
        var latestProducerApplication=stagingApplicationsForRole("producer")[0] || null;
        var producerApplicationInfo=latestProducerApplication ? stagingApplicationStatus(latestProducerApplication.application_status) : null;
        out += '<div class="gs-grid">' + metric("पंजीकरण स्थिति",latestProducerApplication ? producerApplicationInfo.label : "शुरू नहीं",latestProducerApplication ? "Reference "+String(latestProducerApplication.id) : "अभी आवेदन जमा नहीं हुआ","◉") + metric("स्वीकृत उत्पाद","0","कोई live listing नहीं","▤") + metric("उत्पत्ति जाँच","लंबित","प्रमाण workflow जुड़ना बाकी","⌖") + metric("सेटलमेंट","0","कोई भुगतान/हिसाब record नहीं","₹") + '</div>';
        out += '<div class="gs-grid two">' + card("जुड़ने की प्रक्रिया","साफ़ जानकारी से शुरुआत करें",checks([{title:"व्यक्ति / संगठन प्रकार",note:"किसान, SHG, FPO, कारीगर या निर्माता",done:false},{title:"उत्पादन स्थान",note:"गाँव, ब्लॉक और जिला",done:false},{title:"काम का चरण",note:"उगाना, बनाना, प्रोसेस या पैक",done:false},{title:"प्रमाण और सहमति",note:"सुरक्षित backend workflow बाद में",done:false}])) + card("अभी क्या कर सकते हैं?","डेमो फ़ॉर्म और उत्पाद संदर्भ देखें",'<div class="gs-action-row">' + link("प्रोफ़ाइल तैयार करें","#/workspace/producer/profile","primary") + link("आवेदन देखें","#/workspace/producer/application") + link("उत्पाद जोड़ने का तरीका","#/workspace/producer/products") + '</div>') + '</div>';
      } else if (sub === "profile" || sub === "application") {
        out += renderRegistrationWizard("producer", districts(), "workspace");
      } else if (sub === "products") {
        out += '<div class="gs-section-title"><h3>उत्पाद के लिए शुरुआत</h3>' + chip("कोई approved listing नहीं","warn") + '</div>' + demoForm("उत्पाद संदर्भ तैयार करें","यह local sample है। प्रकाशित listing, कीमत या stock नहीं बनेगा।",formColumns("product"),"उत्पाद विवरण जाँचें");
        out += '<div class="gs-section-title" style="margin-top:16px"><h3>कैटलॉग संदर्भ से तुलना</h3></div>' + referenceCards(recs.slice(0,3));
      } else if (sub === "orders") {
        out += empty("उत्पादक से जुड़े ऑर्डर नहीं","Seller verification, product approval और order API चालू होने के बाद ही वास्तविक ऑर्डर दिखाई देंगे।","📦") + '<div class="gs-action-row">' + link("उत्पत्ति जाँच देखें","#/workspace/producer/verification") + '</div>';
      } else if (sub === "settlements") {
        out += '<div class="gs-grid">' + metric("Settlement entries","0","वास्तविक भुगतान नहीं","₹") + metric("Pending payout","—","वित्तीय backend नहीं","◷") + metric("Reconciliation","नहीं चला","कोई payment नहीं","⇄") + '</div>';
        out += checks([{title:"विक्रेता / उत्पाद स्वीकृति",note:"पहले verification और listing approval",done:false},{title:"ऑर्डर और invoice",note:"केवल वास्तविक order event पर",done:false},{title:"Payment reconciliation",note:"Gateway और webhook जुड़ने के बाद",done:false},{title:"Settlement approval",note:"मानव और audit नियंत्रण आवश्यक",done:false}]);
      } else {
        out += pageHead("VERIFICATION GATES","आपकी पहचान और उत्पाद की जाँच","हर दावा और हर उत्पाद अलग प्रमाण से जाँचा जाएगा।");
        out += checks([{title:"व्यक्ति / संगठन अधिकार",note:"कौन आवेदन कर रहा है और किसकी ओर से",done:false},{title:"उत्पादन स्थान",note:"गाँव, कस्बा, ब्लॉक और जिला",done:false},{title:"काम का वास्तविक चरण",note:"GROWN / MADE / PROCESSED / PACKED",done:false},{title:"उत्पाद-विशेष सुरक्षा",note:"लागू मानक और labels",done:false},{title:"सहमति और छवि अधिकार",note:"प्रमाण, लाइसेंस और मानवीय समीक्षा",done:false}]);
      }
    } else if (role === "seller") {
      if (sub === "overview") {
        out += '<div class="gs-grid">' + metric("Live listings","0","कोई approved seller listing नहीं","▤") + metric("Live stock","—","Inventory engine नहीं","▦") + metric("नए ऑर्डर","0","Order API नहीं","▣") + metric("Settlement","—","कोई राशि देय नहीं","₹") + '</div>';
        out += '<div class="gs-grid two">' + card("उत्पाद प्रकाशन के चरण","सही listing तभी जब प्रमाण पूरे हों",checks([{title:"Seller और authority verified",note:"व्यक्ति / संगठन / इकाई",done:false},{title:"Product form और SKU",note:"सटीक वस्तु, पैक और variant",done:false},{title:"Authorized price and stock",note:"Seller-controlled source of truth",done:false},{title:"Serviceability और compliance",note:"क्षेत्र, safety और policy gates",done:false}])) + card("तेज़ शुरुआत","नया listing draft तैयार करें",'<div class="gs-action-row">' + link("उत्पाद जोड़ें","#/workspace/seller/add-product","primary") + link("इन्वेंटरी","#/workspace/seller/inventory") + link("सेवा क्षेत्र","#/workspace/seller/service-area") + '</div>') + '</div>';
      } else if (sub === "application") {
        out += renderRegistrationWizard("seller", districts(), "workspace");
      } else if (sub === "add-product") {
        out += demoForm("नया उत्पाद विवरण","इससे केवल local UI preview बनेगा। कोई SKU, listing, price या stock database में नहीं जाएगा।",formColumns("product") + formField("निर्माता / ब्रांड दावा","brand_claim","text","यदि लागू हो तो प्रमाण सहित; demo में खाली छोड़ें") + formField("अनुपालन स्थिति","compliance","select","",["लागू नियम की जाँच बाकी","दस्तावेज़ उपलब्ध हैं (जाँच बाकी)","लागू नहीं — कारण लिखना होगा"]),"डेमो listing जाँचें");
      } else if (sub === "products") {
        out += empty("अभी कोई verified listing नहीं","आपके खाते या संगठन से जुड़ी कोई live product listing उपलब्ध नहीं है। Seed catalogue को आपकी listing नहीं माना गया है।","▤") + demoForm("Listing की तैयारी","पहले producer/seller verification और product evidence की जाँच होगी।",formColumns("product"),"उत्पाद draft देखें");
      } else if (sub === "inventory") {
        out += '<div class="gs-grid three">' + metric("SKU linked","0","कोई live inventory link नहीं","▦") + metric("Batch entries","0","कोई batch record नहीं","▤") + metric("Reserved units","0","कोई order reservation नहीं","◷") + '</div>';
        out += table(["क्षेत्र","अभी की स्थिति","नियम"],[["SKU mapping",chip("लंबित","warn"),"सटीक variant और unit"],["Batch / expiry",chip("लंबित","warn"),"जहाँ श्रेणी में लागू हो"],["Available quantity",chip("डेटा नहीं","info"),"Seller-authorized inventory"],["Reserved / damaged",chip("डेटा नहीं","info"),"Audit और reconciliation"]]);
      } else if (sub === "orders") {
        out += empty("कोई live seller order नहीं","Order acceptance, packing, dispatch और return workflow backend जुड़ने पर सक्रिय होगा।","📦");
      } else if (sub === "service-area") {
        out += '<div class="gs-grid two">' + card("चुना हुआ कार्य-क्षेत्र","यह preference है, सेवा उपलब्धता का दावा नहीं",'<div class="gs-form-field"><label>जिला</label><select class="gs-field" data-action="district" aria-label="जिला चुनें">' + districtOptions(district) + '</select></div><p class="gs-muted" style="margin-top:8px">क्षेत्र: ' + esc(region) + '</p>') + card("Serviceability gate","Checkout से पहले इन शर्तों की पुष्टि होगी",checks([{title:"Pincode / locality mapping",note:"सत्यापित service polygon",done:false},{title:"Inventory और handling",note:"वस्तु और क्षमता के अनुसार",done:false},{title:"Delivery provider / partner",note:"सक्रिय और स्वीकृत",done:false}])) + '</div>';
      } else {
        out += '<div class="gs-grid">' + metric("Invoices","0","कोई बिक्री invoice नहीं","▤") + metric("Payment entries","0","Payment gateway disabled","₹") + metric("Refunds","0","कोई transaction नहीं","↩") + metric("Settlement","—","Commercial terms approved नहीं","⇄") + '</div>' + empty("कोई वित्तीय प्रविष्टि नहीं","सभी शुल्क, कमीशन और settlement नियम owner approval और contract के बाद ही तय होंगे।","₹");
      }
    } else if (role === "partner") {
      if (sub === "overview") {
        out += '<div class="gs-grid">' + metric("Allocated tasks","0","कोई service assignment नहीं","✓") + metric("Active routes","0","कोई route dispatch नहीं","⌖") + metric("Delivery events","0","कोई live parcel event नहीं","🚚") + metric("Settlement","—","कोई सेवा भुगतान नहीं","₹") + '</div>';
        out += '<div class="gs-grid two">' + card("सेवा तैयारी","संचालन शुरू करने से पहले",checks([{title:"क्षेत्र और क्षमता",note:"स्थान, टीम और कार्यक्षमता",done:false},{title:"Handling और handover",note:"पार्सल और proof-of-handover",done:false},{title:"Customer support",note:"शिकायत और escalation path",done:false}])) + card("कार्य विकल्प","अपनी भूमिका का demo देखें",'<div class="gs-action-row">' + link("क्षेत्र तय करें","#/workspace/partner/coverage","primary") + link("Training","#/workspace/partner/training") + link("Delivery view","#/workspace/partner/deliveries") + '</div>') + '</div>';
      } else if (sub === "application") {
        out += renderRegistrationWizard("partner", districts(), "workspace");
      } else if (sub === "delivery-application") {
        out += renderRegistrationWizard("delivery", districts(), "workspace");
      } else if (sub === "coverage") {
        out += '<div class="gs-grid two">' + card("स्थानीय सेवा क्षेत्र","क्षेत्र चयन से dispatch permission नहीं मिलती",'<div class="gs-form-field"><label>जिला</label><select class="gs-field" data-action="district" aria-label="जिला चुनें">' + districtOptions(district) + '</select></div><div class="gs-form-field" style="margin-top:9px"><label>सेवा स्तर</label><select class="gs-field" aria-label="सेवा स्तर चुनें"><option selected>कलेक्शन / स्थानीय सेवा</option><option>स्थानीय स्टोर</option><option>पैकिंग / fulfilment</option><option>डिलीवरी</option></select></div>') + card("सक्रियता से पहले","सभी गेट मानव और सिस्टम द्वारा जाँचे जाएँगे",checks([{title:"Territory approval",note:"Non-overlapping service boundary",done:false},{title:"Facility / vehicle proof",note:"क्षमता, सुरक्षा और रखरखाव",done:false},{title:"SLA / support readiness",note:"समय, escalation और audit",done:false}])) + '</div>';
      } else if (sub === "tasks") {
        out += empty("कोई कार्य आवंटित नहीं","नया task तभी दिखेगा जब कोई वास्तविक collection, packing या fulfilment assignment बने।","✓") + '<div class="gs-step-list"><div class="gs-step"><span>1</span><b>Task प्राप्त करें</b><small>Order event के बाद</small></div><div class="gs-step"><span>2</span><b>क्षमता जाँचें</b><small>वस्तु और क्षेत्र</small></div><div class="gs-step"><span>3</span><b>Handover करें</b><small>सुरक्षित proof</small></div><div class="gs-step"><span>4</span><b>हिसाब मिलाएँ</b><small>Audit record</small></div></div>';
      } else if (sub === "deliveries") {
        out += empty("अभी कोई डिलीवरी नहीं","Live order और serviceability के बिना delivery job या tracking number नहीं बनता।","🚚");
      } else if (sub === "settlement") {
        out += '<div class="gs-grid">' + metric("कार्य भुगतान","—","कोई approved task नहीं","₹") + metric("Settlement batch","0","कोई payout batch नहीं","⇄") + metric("Invoice","0","कोई service invoice नहीं","▤") + '</div>' + empty("हिसाब शुरू नहीं हुआ","सेवा शुल्क और भुगतान दरें वास्तविक contract और reconciliation के बाद ही दिखाई जाएँगी।","₹");
      } else {
        out += '<div class="gs-step-list">' + ["ग्रामसेतु की भूमिका","उत्पाद handling","पैकिंग और सुरक्षित handover","ग्राहक सहायता","हिसाब और audit","डेटा गोपनीयता"].map(function (t,i) { return '<div class="gs-step"><span>' + (i+1) + '</span><b>' + esc(t) + '</b><small>Training module preview</small>' + action("पूरा चिह्नित करें","training-step","ghost",'data-step="' + i + '"') + '</div>'; }).join("") + '</div>';
      }
    } else if (role === "franchise") {
      if (sub === "overview") {
        out += '<div class="gs-grid">' + metric("स्वीकृत क्षेत्र","0","कोई territory agreement नहीं","⌖") + metric("Active stores","0","कोई operational store नहीं","⌂") + metric("Service SLA","—","कोई approved SLA नहीं","◷") + metric("वित्तीय शर्तें","लंबित","Owner approval आवश्यक","₹") + '</div>';
        out += card("क्षेत्रीय संचालन का ढाँचा","हर स्तर एक वास्तविक सेवा और जिम्मेदारी निभाएगा",territoryCards());
        out += '<div class="gs-action-row">' + link("Territory मॉडल","#/workspace/franchise/territories","primary") + link("आवेदन","#/workspace/franchise/application") + link("Training","#/workspace/franchise/training") + '</div>';
      } else if (sub === "territories") {
        out += card("छह प्रस्तावित संचालन स्तर","यह hierarchy सेवा जिम्मेदारियों के लिए है, recruitment commission के लिए नहीं।",territoryCards());
        out += '<div class="gs-form-field" style="margin-top:12px"><label>प्रस्तावित जिला</label><select class="gs-field" data-action="district" aria-label="जिला चुनें">' + districtOptions(district) + '</select></div>';
      } else if (sub === "application") {
        out += renderRegistrationWizard("franchise", districts(), "workspace");
      } else if (sub === "operations") {
        out += '<div class="gs-step-list">' + ["क्षेत्र की serviceability","Producer / seller coordination","Collection और store handling","Partner capacity","Customer escalation","Daily reconciliation","Audit review"].map(function (t,i) { return '<div class="gs-step"><span>' + (i+1) + '</span><b>' + esc(t) + '</b><small>डेमो संचालन checklist</small>' + action("जाँचें","training-step","ghost",'data-step="ops-' + i + '"') + '</div>'; }).join("") + '</div>';
      } else if (sub === "billing") {
        out += '<div class="gs-image-warning">व्यावसायिक शुल्क, royalty, commission, exclusivity और earning/ROI अभी तय या स्वीकृत नहीं हैं। कोई अनुमानित राशि नहीं दिखाई जाएगी।</div>' + checks([{title:"Territory और service responsibility",note:"अंतिम क्षेत्र और काम",done:false},{title:"Unit economics",note:"सत्यापित लागत और क्षमता",done:false},{title:"Legal agreement",note:"समीक्षा और हस्ताक्षर",done:false},{title:"Settlement model",note:"Reconciliation और audit",done:false}]);
      } else {
        out += '<div class="gs-step-list">' + ["GramSetu operating model","Territory responsibilities","Producer / seller onboarding","Product trust and compliance","Customer grievance handling","Finance and audit"].map(function (t,i) { return '<div class="gs-step"><span>' + (i+1) + '</span><b>' + esc(t) + '</b><small>Training content placeholder with defined module</small></div>'; }).join("") + '</div>';
      }
    } else if (role === "ops") {
      if (sub === "overview") {
        var recCount = state.catalogue && state.catalogue.records ? state.catalogue.records.length : 1197;
        out += '<div class="gs-grid">' + metric("Catalogue references",number(recCount),"Seed / discovery data only","▤") + metric("Legacy hosted previews",number(state.legacyImages.length),"पुराने HTML + GitHub","▧") + metric("QA preview images",number(state.images.length),"मौजूदा छवि संग्रह","▤") + metric("Live orderable SKUs","0","Checkout बंद है","▣") + metric("MP districts",String(state.mpMaster ? state.mpMaster.summary.districts : 0),"LGD master loaded","⌖") + metric("Blocks / tehsils",String(state.mpMaster ? state.mpMaster.summary.blocks + " / " + state.mpMaster.summary.subdistricts : "0 / 0"),"Separate LGD levels","▦") + '</div>';
        out += '<div class="gs-grid two">' + card("Release readiness","Frontend experience और transaction readiness अलग-अलग हैं",checks([{title:"Public frontend",note:"Static UI और Chromium route QA पास",done:true},{title:"Legacy image matching",note:"579 exact SKU matches; 5 unmatched review-only",done:true},{title:"Accessibility manual review",note:"Axe findings, screen reader और contrast review",done:false},{title:"Backend identity / permissions",note:"Auth, RBAC/RLS और consented profiles",done:false}])) + card("कार्य क्षेत्र","केंद्रीय संचालन के सभी मॉड्यूल",'<div class="gs-action-row">' + link("कैटलॉग","#/workspace/ops/catalogue") + link("MP Admin Master","#/workspace/ops/system","primary") + link("पुरानी 584 image library","#/workspace/ops/legacy-images") + link("Image QA","#/workspace/ops/media-review") + link("Verification","#/workspace/ops/verification") + '</div>') + '</div>';
      } else if (sub === "verification") {
        out += '<div class="gs-grid">' + metric("Verified sellers","0","किसी seller को live approval नहीं","✓") + metric("Origin approvals","0","किसी origin claim की approval नहीं","⌖") + metric("Live listings","0","Listing approval pipeline pending","▤") + '</div>';
        out += checks([{title:"Applicant identity and authority",note:"Individual, organisation, authorised role",done:false},{title:"Producer site and locality",note:"Village / town / block / district evidence",done:false},{title:"Activity-stage evidence",note:"GROWN / MADE / PROCESSED / PACKED",done:false},{title:"Product compliance",note:"Category-specific checks",done:false},{title:"Human approval and audit",note:"No AI-only approval",done:false}]);
      } else if (sub === "catalogue") {
        var all = state.catalogue && Array.isArray(state.catalogue.records) ? state.catalogue.records : [];
        out += '<div class="gs-grid">' + metric("Total seed references",number(all.length || 1197),"All remain reference-only","▤") + metric("Categories",number(state.catalogue && state.catalogue.categories ? state.catalogue.categories.length : 16),"Source categories","◫") + metric("Districts",number(districts().length),"MP directory","⌖") + metric("Approved listings","0","No live checkout","✓") + '</div>';
        out += '<div class="gs-section-title"><h3>Catalogue records</h3>' + chip("REFERENCE_ONLY","info") + '</div>' + tableWithFilters(table(["उत्पाद / SKU","जिला-संदर्भ","विक्रेता स्थिति","अगला पृष्ठ"],productRows(all.slice(0,10))));
        out += '<div class="gs-action-row">' + link("Consumer catalogue देखें","#/browse/village-origin","primary") + link("Origin verification","#/workspace/ops/verification") + link("Legacy images","#/workspace/ops/legacy-images") + '</div>';
      } else if (sub === "legacy-images") {
        var legacy = Array.isArray(state.legacyImages) ? state.legacyImages : [];
        var legacyMatched = legacy.filter(function (x) { return x.catalogue_match; }).length;
        var legacyBothPass = legacy.filter(function (x) { return x.brand_qa === "PASS" && x.product_form_qa === "PASS"; }).length;
        var legacyUnmatched = legacy.length - legacyMatched;
        state.legacyVisibleCount = 48;
        out += '<div class="gs-image-warning"><b>पुराने HTML से पुनः जोड़ी गई GitHub image library:</b> 584 अलग SKU images पुराने candidate-preview HTML में थीं और सभी के exact files GitHub में मौजूद हैं। 579 images current marketplace catalogue से match होती हैं। 5 पुराने SKU अब current catalogue में नहीं मिले, इसलिए वे केवल इस Operations review में रहेंगे। ये पहले से निकाली गई catalogue छवियाँ हैं; जहाँ exact SKU photo उपलब्ध नहीं है वहाँ संबंधित श्रेणी की छवि उपयोग होती है।</div>';
        out += '<div class="gs-grid">' + metric("Hosted legacy previews",number(legacy.length),"पुराने HTML + GitHub exact file match","▧") + metric("Catalogue SKU matches",number(legacyMatched),"सही SKU से जुड़ी previews","✓") + metric("Brand + form QA PASS",number(legacyBothPass),"Source HTML में दोनों PASS","◉") + metric("Unmatched legacy SKUs",number(legacyUnmatched),"केवल review; गलत product पर नहीं लगेंगे","⚠") + '</div>';
        out += '<div class="gs-toolbar"><input type="search" aria-label="Legacy image को SKU, उत्पाद या जिले से खोजें" placeholder="SKU, उत्पाद या जिले से खोजें…" data-gs-legacy-search><select class="gs-field" aria-label="पुरानी तस्वीरों का division फ़िल्टर" style="max-width:220px" data-gs-legacy-division><option value="all">सभी divisions</option><option value="village-origin">गाँव के उत्पाद</option><option value="local-food">स्थानीय स्वाद</option><option value="arts-crafts">कला और शिल्प</option><option value="unmatched">कैटलॉग match नहीं</option></select><select class="gs-field" aria-label="पुरानी तस्वीरों का QA फ़िल्टर" style="max-width:190px" data-gs-legacy-qa><option value="all">सभी QA states</option><option value="both-pass">Brand + form PASS</option><option value="brand-pass">Brand PASS</option><option value="pending">कोई QA लंबित</option></select></div>';
        out += '<div class="gs-section-title"><h3>584 पुरानी GitHub-hosted तस्वीरें</h3><span class="gs-status-chip" id="gs-legacy-result-count">0 / ' + number(legacy.length) + '</span></div>';
        out += '<div class="gs-action-row gs-legacy-more-row" id="gs-legacy-more-row">' + (legacy.length > state.legacyVisibleCount ? action("और 48 images दिखाएँ","legacy-load-more","primary") : '<span class="gs-muted">सभी उपलब्ध images दिखा दी गई हैं।</span>') + '</div>';
        out += '<div class="gs-image-grid" id="gs-legacy-image-grid">' + legacy.slice(0, state.legacyVisibleCount).map(legacyImageCard).join("") + '</div>';
        out += '<p class="gs-muted">हर card पर पुराना GitHub path, SKU match और source-image QA स्थिति दिखाई जाती है। Storefront पर नाम और श्रेणी के अनुसार उपयुक्त image जोड़ी जाती है।</p>';
      } else if (sub === "media-review") {
        out += '<div class="gs-image-warning"><b>Image collection:</b> नीचे उपलब्ध QA previews और V2.6 discovery candidates की image collection दिखाई गई है। केवल साफ़, उपयुक्त product-form वाली images catalogue में जोड़ी जा रही हैं।</div>';
        out += '<div class="gs-grid three">' + metric("Existing QA previews",number(state.images.length),"मौजूदा image collection","▧") + metric("V2.6 published candidates",number(state.v26Images.length),"Run 48779340844","◫") + metric("Product-image mappings","1,196","हिन्दी नाम और विवरण के साथ","▧") + '</div>';
        out += '<div class="gs-toolbar"><input type="search" aria-label="Image candidate को SKU या उत्पाद से खोजें" placeholder="SKU या उत्पाद खोजें…" data-gs-image-search><select class="gs-field" aria-label="तस्वीर उम्मीदवार SKU समूह फ़िल्टर" style="max-width:230px" data-gs-image-filter><option value="all">सभी image candidates</option><option value="KBR">गोमय उत्पाद</option><option value="MP">MP उत्पाद</option><option value="CRAFT">कला / शिल्प</option><option value="FRD">अन्य ग्रामीण उत्पाद</option></select></div>';
        out += '<div class="gs-section-title"><h3>Existing QA preview gallery · 28 images</h3>' + chip("IMAGE COLLECTION","warn") + '</div>';
        out += '<div class="gs-image-grid" id="gs-image-grid">' + state.images.map(imageCard).join("") + '</div>';
        out += '<div class="gs-section-title" style="margin-top:22px"><h3>V2.6 discovery gallery · 12 aggregate-published candidates</h3>' + chip("OPERATIONS REVIEW","info") + '</div>';
        out += '<div class="gs-grid">' + metric("Manually relevant","4","Consumer pages: preview-only","▧") + metric("Provisional","2","Exact SKU mapping नहीं","◫") + metric("Hold","1","Product-form review pending","⚠") + metric("Rejected","5","Consumer catalogue से बाहर","⊘") + '</div>';
        out += '<div class="gs-image-grid" id="gs-v26-image-grid">' + state.v26Images.map(v26ImageCard).join("") + '</div>';
        out += state.v26AggregationExceptions.map(v26AggregationExceptionCard).join("");
        out += '<p class="gs-muted">13वीं shard report row (CRAFT-0038) का WebP main branch / aggregate gallery में नहीं मिला। इसे broken image की तरह render नहीं किया और 12 published assets में count नहीं किया।</p>';
      } else if (sub === "orders") {
        out += '<div class="gs-grid">' + metric("Live orders","0","कोई वास्तविक order record नहीं","▣") + metric("Payment events","0","Gateway / webhook नहीं","₹") + metric("Dispatch events","0","कोई fulfilment event नहीं","🚚") + metric("Refunds","0","कोई transaction नहीं","↩") + '</div>';
        out += '<div class="gs-timeline"><div class="active"><b>Listing approved</b><small>पूर्व शर्त</small></div><div><b>Order placed</b><small>API event</small></div><div><b>Payment confirmed</b><small>Webhook</small></div><div><b>Fulfilment</b><small>Partner handover</small></div><div><b>Delivered / closed</b><small>Proof and audit</small></div></div>' + empty("कोई live order नहीं","Demo UI में fake customer orders या payment rows नहीं बनाईं गई हैं।","▣");
      } else if (sub === "logistics") {
        out += '<div class="gs-grid two">' + card("Serviceability control","हर order के लिए वर्तमान locality, stock और capacity जाँची जाएगी",'<div class="gs-form-field"><label>क्षेत्र का demo चयन</label><select class="gs-field" data-action="district" aria-label="जिला चुनें">' + districtOptions(district) + '</select></div><p class="gs-muted" style="margin-top:8px">चयनित क्षेत्र: ' + esc(region) + ' · कोई live service promise नहीं</p>') + card("Delivery modes","सिस्टम इन delivery modes को support करने के लिए designed है",'<div class="gs-sample-list">' + ["LOCAL_DELIVERY","HOME_DELIVERY","SELLER_DISPATCH","FRANCHISE_STORE_DISPATCH","COLLECTION_PICKUP","COURIER","SCHEDULED_MADE_TO_ORDER"].map(function (x) { return '<div class="gs-sample-item"><b>' + x + '</b>' + chip("नियम तय होंगे","info") + '</div>'; }).join("") + '</div>') + '</div>';
      } else if (sub === "finance") {
        out += '<div class="gs-image-warning">यह dashboard किसी वास्तविक balance, कमाई, payment या payable amount को नहीं दर्शाता। Commercial terms और settlement rules approval के बाद ही दिखेंगे।</div>';
        out += '<div class="gs-grid">' + metric("Collections","₹ —","कोई payment event नहीं","₹") + metric("Refunds","₹ —","कोई refund event नहीं","↩") + metric("Seller payouts","₹ —","कोई payable नहीं","⇄") + metric("Reconciliation","नहीं चला","Live gateway नहीं","✓") + '</div>';
        out += checks([{title:"Legal entity and gateway approval",note:"Production payment से पहले",done:false},{title:"Signed webhook verification",note:"Idempotent event processing",done:false},{title:"Invoice / tax rules",note:"Applicable rules and seller mapping",done:false},{title:"Refund and settlement",note:"Double-entry ledger and reconciliation",done:false}]);
      } else if (sub === "partners") {
        out += card("क्षेत्रीय सेवा नेटवर्क","छह प्रस्तावित संचालन स्तर; कोई partner अभी approved नहीं",territoryCards());
        out += '<div class="gs-grid">' + metric("Active partners","0","कोई verified partner नहीं","⌖") + metric("Approved territories","0","कोई service contract नहीं","▦") + metric("Live stores","0","कोई operational store नहीं","⌂") + '</div>';
      } else if (sub === "ai") {
        out += '<div class="gs-grid three">' + metric("Connected AI providers","0","कोई production model नहीं","✦") + metric("Automated approvals","0","Human review required","🛡") + metric("Active workflows","0","Runtime not connected","⚙") + '</div>';
        out += '<div class="gs-grid two">' + card("Low-risk AI assistance","अगले चरण में bounded assistance",'<div class="gs-sample-list">' + ["Hindi search and spelling support","Form completeness and plain-language help","Catalogue duplicate and missing-field QA","Support triage and order summaries","Evidence extraction for reviewer consideration"].map(function (x) { return '<div class="gs-sample-item"><b>' + esc(x) + '</b>' + chip("योजना","info") + '</div>'; }).join("") + '</div>') + card("Human approval boundaries","AI identity, origin, compliance, refund, payout या franchise contract approve नहीं करेगा",checks([{title:"Identity / KYC",note:"Human reviewer",done:false},{title:"Origin / GI / product claims",note:"Evidence and human reviewer",done:false},{title:"Food / product compliance",note:"Qualified compliance process",done:false},{title:"Money release / contract",note:"Human authorisation and audit",done:false}])) + '</div>';
        out += '<div class="gs-action-row">' + link("Public AI assistance preview","#/ai","primary") + '</div>';
      } else if (sub === "audit") {
        out += '<div class="gs-grid">' + metric("Audit events","0","इस browser session में कोई operational action नहीं","◷") + metric("Approval actions","0","कोई production reviewer action नहीं","✓") + metric("Financial events","0","कोई money movement नहीं","₹") + '</div>';
        out += empty("अभी कोई operational audit event नहीं","Audit trail server-side, append-only और user/action/time/entity scoped होगा। इस prototype में कोई वास्तविक operation record नहीं है।","▤");
      } else {
        out += '<div class="gs-grid two"><div class="gs-card"><p class="gs-kicker">Brand system</p><h3>GramSetu रंग व्यवस्था</h3><div class="gs-sample-list">' + [["Constitution Blue","#173F6B"],["Forest Green","#176B45"],["Leaf Green","#55A66B"],["Saffron","#E99A32"],["Ivory","#FFFDF7"],["Food Accent","#B85B35"],["Craft Accent","#7656A5"]].map(function (x) { return '<div class="gs-sample-item"><b>' + x[0] + '<small>' + x[1] + '</small></b><span style="width:30px;height:24px;border-radius:7px;background:' + x[1] + '"></span></div>'; }).join("") + '</div></div><div class="gs-card"><p class="gs-kicker">Regional theme</p><h3>जिला के अनुसार स्थानीय दृश्य</h3><div class="gs-form-field"><label>जिला चुनें</label><select class="gs-field" data-action="district" aria-label="जिला चुनें">' + districtOptions(district) + '</select></div><p class="gs-muted" style="margin-top:9px">वर्तमान क्षेत्रीय theme: ' + esc(region) + ' · केवल visual identity, कोई origin/availability दावा नहीं।</p><div class="gs-action-row">' + action("हिंदी पेज देखें","go-home","primary") + link("रंग और QA रिपोर्ट","#/policies") + '</div></div></div>';
        out += mpMasterPanel(district);
      }
    }
    out += '<div class="gs-muted">डेमो डेटा के सभी counters और records परीक्षण के लिए हैं। वास्तविक seller, ग्राहक, order, inventory, serviceability, payment या income रिकॉर्ड केवल authenticated backend के बाद आएँगे।</div>';
    out += '</div>';
    return out;
  }

  function territoryCards() {
    var levels = [
      ["01","राज्य संचालन","राज्य-स्तरीय समन्वय और नीति"],
      ["02","क्षेत्र / डिवीजन","कई जिलों का संचालन समन्वय"],
      ["03","जिला पार्टनर","स्थानीय seller और service network"],
      ["04","तहसील / ब्लॉक","collection और fulfilment"],
      ["05","गाँव / वार्ड / स्टोर","स्थानीय सेवा बिंदु"],
      ["06","डिलीवरी / कलेक्शन सहयोगी","निर्दिष्ट अंतिम-मील कार्य"]
    ];
    return '<div class="gs-grid three">' + levels.map(function (x) { return '<div class="gs-card soft"><p class="gs-kicker">स्तर ' + x[0] + '</p><h3>' + x[1] + '</h3><p>' + x[2] + '</p>' + chip("प्रस्तावित सेवा मॉडल","info") + '</div>'; }).join("") + '</div>';
  }
  function isCategoryReferenceFallback(asset) {
    return !!(asset && typeof asset.image_display_status === "string" && asset.image_display_status.indexOf("CATEGORY_REFERENCE_FALLBACK_") === 0);
  }
  function imageCard(asset) {
    var fallback = isCategoryReferenceFallback(asset);
    var displaySourceSku = asset.display_source_sku || "";
    var sharedFallback = fallback && !!displaySourceSku && displaySourceSku !== asset.sku;
    var thumbnail = sharedFallback
      ? '<span class="gs-shared-image-reference" role="img" aria-label="' + esc(asset.name) + ' · shared category reference; source SKU ' + esc(displaySourceSku) + '"><b>साझा श्रेणी-संदर्भ</b><small>फोटो source SKU पर एक बार दिखाई गई है</small><small>Source SKU: ' + esc(displaySourceSku) + '</small></span>'
      : '<img src="' + esc(asset.file) + '" alt="' + esc(asset.name) + (fallback ? ' · category reference fallback; original image failed decode' : ' · visual QA preview only') + '" loading="lazy" decoding="async">';
    return '<article class="gs-image-card" data-gs-image-card data-sku="' + esc(asset.sku) + '" data-display-source-sku="' + esc(displaySourceSku) + '" data-image-display-status="' + esc(asset.image_display_status || "ORIGINAL_PREVIEW") + '" data-group="' + esc((asset.sku.split("-")[0] || "").toUpperCase()) + '" data-search="' + esc((asset.name + " " + asset.sku + " " + asset.district).toLowerCase()) + '">' +
      '<button type="button" data-gs-action="image-preview" data-sku="' + esc(asset.sku) + '" style="display:block;border:0;background:none;padding:0;width:100%;cursor:zoom-in" aria-label="' + esc(asset.name) + ' image preview">' +
      thumbnail + '</button>' +
      '<div class="gs-image-info"><b>' + esc(asset.name) + '</b><small>' + esc(asset.sku) + ' · ' + esc(asset.district || "MP reference") + '</small><small>' + esc(asset.width) + ' × ' + esc(asset.height) + ' · ' + esc(asset.batch) + '</small>' +
      (sharedFallback ? chip("Shared Category reference fallback · source preview opens on click", "warn") : fallback ? chip("Category reference fallback · exact photo unavailable", "warn") : chip("Image preview", "info")) + '</div></article>';
  }
  function v26ImageCard(asset) {
    var tone = ["info","warn","danger","good"].indexOf(asset.decision_tone) >= 0 ? asset.decision_tone : "warn";
    var imageFallback = asset.image_display_status === "PRIOR_QA_PREVIEW_FALLBACK_V2_6_SOURCE_UNDECODABLE";
    return '<article class="gs-image-card gs-v26-image-card" data-gs-image-card data-gs-v26-candidate data-sku="' + esc(asset.sku) + '" data-image-display-status="' + esc(asset.image_display_status || "ORIGINAL_V26_PREVIEW") + '" data-group="' + esc((asset.sku.split("-")[0] || "").toUpperCase()) + '" data-review-disposition="' + esc(asset.decision) + '" data-search="' + esc((asset.name + " " + asset.sku + " " + asset.source_title + " " + asset.decision_label).toLowerCase()) + '">' +
      '<button type="button" data-gs-action="v26-image-preview" data-sku="' + esc(asset.sku) + '" style="display:block;border:0;background:none;padding:0;width:100%;cursor:zoom-in" aria-label="' + esc(asset.name) + ' V2.6 candidate preview">' +
      '<img src="' + esc(asset.file) + '" alt="' + esc(asset.name) + (imageFallback ? ' · V2.6 source failed decode; earlier QA preview shown' : ' · V2.6 operations review only; ') + '" loading="lazy" decoding="async"></button>' +
      '<div class="gs-image-info"><b>' + esc(asset.name) + '</b><small>' + esc(asset.sku) + ' · ' + esc(asset.width) + ' × ' + esc(asset.height) + ' · V2.6</small><small>' + esc(asset.source_title) + '</small>' +
      (imageFallback ? chip("Prior QA preview fallback · V2.6 image failed", "warn") : chip(asset.decision_label, tone)) +
      (imageFallback ? '<small>Original V2.6 source: ' + esc(asset.original_file || "not recorded") + '</small>' : '') +
      (asset.source_page_url ? '<small><a href="' + esc(asset.source_page_url) + '" target="_blank" rel="noopener noreferrer">मूल source page देखें ↗</a></small>' : '') +
      '</div></article>';
  }
  function v26AggregationExceptionCard(item) {
    return '<article class="gs-card gs-v26-aggregation-exception" data-gs-image-card data-gs-v26-exception data-sku="' + esc(item.sku) + '" data-search="' + esc((item.name + " " + item.sku + " " + item.source_title).toLowerCase()) + '">' +
      '<p class="gs-kicker">PUBLICATION EXCEPTION · RUN 48779340844</p><h3>' + esc(item.name) + '</h3>' +
      '<p><b>' + esc(item.sku) + '</b> · aggregate gallery में image file उपलब्ध नहीं। Shard report row मिला, लेकिन referenced binary main branch में नहीं है।</p>' +
      '<div class="gs-action-row">' + chip("AGGREGATION NOT VERIFIED","warn") +
      (item.source_page_url ? '<a href="' + esc(item.source_page_url) + '" target="_blank" rel="noopener noreferrer">Source page ↗</a>' : '') + '</div></article>';
  }
  function legacyImageCard(asset) {
    var name = asset.catalogue_name || asset.title || asset.sku;
    var division = asset.division || "unmatched";
    var qa = asset.brand_qa + " / " + asset.product_form_qa;
    var rights = asset.rights_note || "UNKNOWN · PREVIEW ONLY";
    var match = asset.catalogue_match ? "SKU match" : "Catalogue match नहीं";
    var group = asset.category_group || "unmatched";
    var displaySourceSku = asset.display_source_sku || "";
    var fallback = isCategoryReferenceFallback(asset);
    var sharedFallback = fallback && !!displaySourceSku && displaySourceSku !== asset.sku;
    var generated = !asset.image_path || asset.image_display_status === "GENERATED_CATEGORY_ILLUSTRATION";
    var displayStatus = fallback ? asset.image_display_status : generated ? "GENERATED_CATEGORY_ILLUSTRATION" : (asset.image_display_status || "ORIGINAL_PREVIEW");
    var displaySrc = asset.image_path || categoryImageSvg({category:group,name:name});
    var displayLabel = sharedFallback
      ? "Shared Category reference fallback · original image shown once for source SKU"
      : fallback ? (asset.image_failure_type === "HTTP_503" ? "Category reference fallback · original HTTP 503" : "Category reference fallback · original undecodable")
      : generated ? "Generated category illustration · exact SKU photo unavailable" : "पुराना GitHub preview";
    var alt = fallback ? "category reference fallback; original image unavailable or undecodable" : generated ? "generated category illustration; exact SKU photograph unavailable" : "legacy GitHub preview only";
    var thumbnail = sharedFallback
      ? '<span class="gs-shared-image-reference" role="img" aria-label="' + esc(name) + ' · shared category reference; source SKU ' + esc(displaySourceSku) + '"><b>साझा श्रेणी-संदर्भ</b><small>फोटो source SKU पर एक बार दिखाई गई है</small><small>Source SKU: ' + esc(displaySourceSku) + '</small></span>'
      : '<img src="' + esc(displaySrc) + '" alt="' + esc(name) + ' · ' + esc(alt) + '" loading="lazy" decoding="async">';
    return '<article class="gs-image-card gs-legacy-image-card" data-gs-legacy-image-card data-sku="' + esc(asset.sku) + '" data-display-source-sku="' + esc(displaySourceSku) + '" data-image-display-status="' + esc(displayStatus) + '" data-original-image-path="' + esc(asset.original_image_path || "") + '" data-division="' + esc(division) + '" data-group="' + esc(group) + '" data-qa="' + esc(qa) + '" data-search="' + esc((name + " " + asset.sku + " " + rights + " " + group).toLowerCase()) + '">' +
      '<button type="button" data-gs-action="legacy-image-preview" data-sku="' + esc(asset.sku) + '" style="display:block;border:0;background:none;padding:0;width:100%;cursor:zoom-in" aria-label="' + esc(name) + ' legacy image preview">' +
      thumbnail + '</button>' +
      '<div class="gs-image-info"><b>' + esc(name) + '</b><small>' + esc(asset.sku) + ' · ' + esc(match) + '</small><small>Brand QA: ' + esc(asset.brand_qa) + ' · Product form: ' + esc(asset.product_form_qa) + '</small>' +
      chip(displayLabel, fallback || generated ? "warn" : "info") + chip(rights, "warn") + '</div></article>';
  }
  function renderLegacyGallery() {
    var grid = document.getElementById("gs-legacy-image-grid");
    if (!grid) return;
    var search = document.querySelector("[data-gs-legacy-search]");
    var division = document.querySelector("[data-gs-legacy-division]");
    var qa = document.querySelector("[data-gs-legacy-qa]");
    var q = search ? search.value.toLowerCase().trim() : "";
    var d = division ? division.value : "all";
    var qf = qa ? qa.value : "all";
    var items = state.legacyImages.filter(function (asset) {
      if (q && ((asset.title + " " + (asset.catalogue_name || "") + " " + asset.sku + " " + asset.category_group).toLowerCase().indexOf(q) < 0)) return false;
      if (d === "unmatched" && asset.catalogue_match) return false;
      if (d !== "all" && d !== "unmatched" && asset.division !== d) return false;
      if (qf === "both-pass" && !(asset.brand_qa === "PASS" && asset.product_form_qa === "PASS")) return false;
      if (qf === "brand-pass" && asset.brand_qa !== "PASS") return false;
      if (qf === "pending" && asset.brand_qa === "PASS" && asset.product_form_qa === "PASS") return false;
      return true;
    });
    var count = Math.min(state.legacyVisibleCount, items.length);
    grid.innerHTML = items.slice(0, count).map(legacyImageCard).join("");
    var counter = document.getElementById("gs-legacy-result-count");
    if (counter) counter.textContent = number(count) + " / " + number(items.length) + " परिणाम";
    var more = document.getElementById("gs-legacy-more-row");
    if (more) more.innerHTML = count < items.length ? action("और 48 images दिखाएँ", "legacy-load-more", "primary") : '<span class="gs-muted">सभी matching images दिखाई गई हैं।</span>';
    syncLegacyPaginationPortal();
  }
  function syncLegacyPaginationPortal() {
    var path = hashPath();
    var active = path.indexOf("workspace/ops/legacy-images") === 0;
    var source = document.getElementById("gs-legacy-more-row");
    var portal = document.getElementById("gs-legacy-pagination-portal");
    if (!active || !source) {
      if (portal) portal.remove();
      return;
    }
    var button = source.querySelector('[data-gs-action="legacy-load-more"]');
    if (!button) {
      if (portal) portal.remove();
      source.hidden = false;
      return;
    }
    source.hidden = true;
    if (!portal) {
      portal = document.createElement("div");
      portal.id = "gs-legacy-pagination-portal";
      portal.className = "gs-legacy-pagination-portal";
      portal.setAttribute("aria-label", "Image gallery pagination");
      document.documentElement.appendChild(portal);
    }
    portal.innerHTML = source.innerHTML;
  }
  function showLegacyImage(asset) {
    var modalRoot = document.getElementById("modal-root") || document.body;
    var name = asset.catalogue_name || asset.title || asset.sku;
    var fallback = isCategoryReferenceFallback(asset);
    var generated = !asset.image_path || asset.image_display_status === "GENERATED_CATEGORY_ILLUSTRATION";
    var displaySrc = asset.image_path || categoryImageSvg({category:asset.category_group || "उत्पाद संदर्भ",name:name});
    var provenance = fallback
      ? '<div><small>Original failed image</small><b>' + esc(asset.original_image_path) + '</b></div><div><small>Displayed image type</small><b>Category reference fallback · not exact SKU photo</b></div><div><small>Displayed source SKU</small><b>' + esc(asset.display_source_sku || "category") + '</b></div>'
      : generated ? '<div><small>Original failed image</small><b>' + esc(asset.original_image_path || "Original source path not recorded") + '</b></div><div><small>Displayed image type</small><b>Generated category illustration · not exact SKU photo</b></div>' : '';
    var note = fallback
      ? (asset.image_failure_type === "HTTP_503"
        ? 'मूल image path ने HTTP 503 लौटाया। अभी दिख रही तस्वीर केवल category reference fallback है, इस SKU की सही product photo नहीं। Original failed path evidence के लिए सुरक्षित रखा है। '
        : 'मूल WebP image browser में decode नहीं हुई। अभी दिख रही तस्वीर केवल category reference fallback है, इस SKU की सही product photo नहीं। Original failed path evidence के लिए सुरक्षित रखा है। ')
      : generated ? 'इस SKU के लिए कोई browser-decodable preview उपलब्ध नहीं है। यह generated category illustration है, product photograph नहीं। '
      : 'यह तस्वीर पुराने GramSetu HTML में मौजूद और GitHub पर hosted होने के आधार पर जोड़ी गई है। ';
    modalRoot.innerHTML = '<div class="gs-modal-backdrop" data-gs-close><section class="gs-modal" role="dialog" aria-modal="true" aria-label="Legacy image review"><div class="gs-modal-head"><div><p class="gs-kicker">LEGACY GITHUB PREVIEW · REVIEW ONLY</p><h3>' + esc(name) + '</h3></div><button class="gs-action" type="button" data-gs-close>बंद करें ×</button></div>' +
      '<img src="' + esc(displaySrc) + '" alt="' + esc(name) + (fallback ? ' · category reference fallback' : generated ? ' · generated category illustration' : ' · legacy hosted preview') + '">' +
      '<div class="gs-grid two" style="margin-top:12px"><div><small>SKU</small><b>' + esc(asset.sku) + '</b></div><div><small>Current catalogue match</small><b>' + (asset.catalogue_match ? "हाँ" : "नहीं") + '</b></div><div><small>Brand QA (source HTML)</small><b>' + esc(asset.brand_qa) + '</b></div><div><small>Product form QA (source HTML)</small><b>' + esc(asset.product_form_qa) + '</b></div>' + provenance + '</div>' +
      '<p class="gs-form-note" style="margin-top:12px">' + note + 'यह पुरानी catalogue छवि है।</p><small class="gs-muted">' + esc(asset.github_repo_path || asset.original_image_path || "Generated category illustration") + '</small></section></div>';
  }
  function pickLegacyImage(division, excludedPaths) {
    var excluded = Array.isArray(excludedPaths) ? excludedPaths : [];
    var matches = state.legacyImages.filter(function (asset) {
      return asset.catalogue_match && asset.division === division && !!asset.image_path &&
        asset.brand_qa === "PASS" && asset.product_form_qa === "PASS" &&
        excluded.indexOf(asset.image_path) < 0 &&
        !isCategoryReferenceFallback(asset) &&
        asset.image_display_status !== "GENERATED_CATEGORY_ILLUSTRATION";
    });
    matches.sort(function (a, b) {
      var score = function (x) { return (x.brand_qa === "PASS" ? 2 : 0) + (x.product_form_qa === "PASS" ? 2 : 0) + (x.legacy_index_html_hosted ? 1 : 0); };
      return score(b) - score(a);
    });
    return matches[0] || null;
  }

  function categoryImageSvg(record) {
    // Generated visual fallback: family-shaped vector illustration, never text or a logo.
    var label = String(record.category || "उत्पाद संदर्भ").slice(0, 30);
    var title = String(record.name_hi || record.name || record.id || label).slice(0, 48);
    var seedText = String(record.id || record.name || label);
    var seed = 0;
    for (var si = 0; si < seedText.length; si++) seed = (seed * 31 + seedText.charCodeAt(si)) >>> 0;
    var hue = [38, 74, 112, 151, 184, 218, 266, 304][seed % 8];
    var angle = seed % 360;
    var radius = 68 + (seed % 34);
    var x = 290 + ((seed >>> 4) % 140);
    var y = 165 + ((seed >>> 9) % 75);
    var accent = "hsl(" + hue + " 42% 42%)";
    var identity = (title + " " + label + " " + String(record.category_group || "")).toLowerCase();
    var art = "";
    if (/kadaknath|poultry|chicken|egg|मुर्ग|कड़कनाथ|अंडा|कुक्कुट|मांस/.test(identity)) {
      art = '<path d="M-38 42 Q-65 10 -35 -22 Q-10 -58 22 -28 Q58 -15 40 24 Q25 58 -10 51Z" fill="' + accent + '"/><path d="M-4 -31 Q20 -61 47 -42 Q37 -16 12 -9Z" fill="#fffdf7"/><circle cx="22" cy="-19" r="4" fill="#173f6b"/><path d="M38 -12 L63 -3 L39 5Z" fill="#d69a45"/><path d="M-20 48 L-26 70 M12 48 L18 70" stroke="' + accent + '" stroke-width="7" stroke-linecap="round"/>';
    } else if (/dairy|milk|curd|yogurt|paneer|ghee|butter|cheese|lassi|दूध|दही|पनीर|घी|मक्खन|मलाई|छाछ|खोया|मावा|आइसक्रीम|कुल्फी/.test(identity)) {
      art = '<path d="M-25 -70 H25 L25 -48 L43 -25 V53 Q43 70 26 70 H-26 Q-43 70 -43 53 V-25 L-25 -48Z" fill="' + accent + '"/><path d="M-22 -48 H22 L34 -26 H-34Z" fill="#fffdf7" opacity=".95"/><rect x="-29" y="-8" width="58" height="34" rx="9" fill="#fffdf7" opacity=".92"/><path d="M-16 9 Q0 -7 16 9" stroke="' + accent + '" stroke-width="5" fill="none" stroke-linecap="round"/>';
    } else if (/textile|fabric|cloth|handloom|saree|stole|दुपट्टा|हथकरघा|वस्त्र|कपड़ा|साड़ी|प्रिंट|बुनाई|शिल्प/.test(identity)) {
      art = '<path d="M-48 -58 L-18 -73 L0 -47 L18 -73 L48 -58 L68 50 Q30 72 -68 50Z" fill="' + accent + '"/><path d="M-38 -40 L38 38 M-45 -10 L15 50 M-15 -55 L55 15 M-55 22 L-5 72 M-22 -48 L-22 56 M0 -45 L0 62 M22 -48 L22 56 M44 -37 L44 52" stroke="#fffdf7" stroke-width="5" opacity=".78"/>';
    } else if (/tool|equipment|machinery|farm|कृषि उपकरण|मशीनरी|औज़ार|उपकरण|यंत्र/.test(identity)) {
      art = '<path d="M-46 -58 Q-65 -20 -35 -5 L-4 26 L-20 42 L-4 58 L12 42 L-3 26 L30 -8 Q50 -26 40 -58 L20 -35 L2 -32 L-18 -42Z" fill="' + accent + '"/><path d="M-6 26 L40 72" stroke="' + accent + '" stroke-width="15" stroke-linecap="round"/><circle cx="25" cy="-20" r="10" fill="#fffdf7"/>';
    } else if (/biogas|gas|energy|बायोगैस|जैव.?गैस|ईंधन/.test(identity)) {
      art = '<rect x="-43" y="-38" width="86" height="100" rx="22" fill="' + accent + '"/><path d="M-43 -12 H43 M-25 62 V74 M25 62 V74" stroke="#fffdf7" stroke-width="6" fill="none"/><path d="M0 -78 Q-35 -34 0 -23 Q34 -39 0 -78Z" fill="#e2a24d"/><path d="M0 -62 Q-14 -42 0 -37 Q14 -44 0 -62Z" fill="#fff4d6"/>';
    } else if (/gobar|gomutra|panchagavya|compost|manure|fertiliz|खाद|गोबर|गोमय|गोमूत्र|पंचगव्य|कम्पोस्ट|उर्वरक/.test(identity)) {
      art = '<path d="M-58 48 Q-30 15 0 42 Q28 12 58 48 V70 H-58Z" fill="' + accent + '"/><path d="M0 42 Q-8 -4 0 -48 M0 -15 Q-50 -44 -54 -5 Q-19 2 0 -15 M0 2 Q44 -33 55 5 Q22 21 0 2" fill="#60935c" stroke="#fffdf7" stroke-width="4"/><path d="M-42 62 H42" stroke="#fffdf7" stroke-width="5" stroke-linecap="round"/>';
    } else if (/fruit|produce|orange|banana|guava|mango|vegetable|फल|सब्ज़ी|संतरा|केला|अमरूद|आम|टमाटर|आलू|मटर/.test(identity)) {
      art = '<circle cx="-27" cy="8" r="35" fill="' + accent + '"/><circle cx="31" cy="18" r="30" fill="#e5a44b"/><path d="M-28 -29 Q-35 -58 -8 -64 Q-8 -37 -28 -29Z M28 -14 Q38 -47 62 -39 Q55 -12 28 -14Z" fill="#60935c"/><path d="M-24 47 Q0 73 27 48" stroke="#fffdf7" stroke-width="5" fill="none" stroke-linecap="round"/>';
    } else if (/grain|flour|pulse|cereal|millet|rice|wheat|dal|अनाज|दाल|दलहन|गेहूँ|चावल|मक्का|बाजरा|कोदो|कुटकी|आटा|चना|मटर/.test(identity)) {
      art = '<path d="M-63 8 Q0 -15 63 8 L43 53 Q0 76 -43 53Z" fill="' + accent + '"/><path d="M-42 4 Q-20 -23 0 2 Q23 -27 43 4" fill="none" stroke="#fffdf7" stroke-width="6"/><g fill="#e8be71"><ellipse cx="-28" cy="-18" rx="8" ry="15"/><ellipse cx="-7" cy="-25" rx="8" ry="15"/><ellipse cx="15" cy="-24" rx="8" ry="15"/><ellipse cx="34" cy="-14" rx="8" ry="15"/></g>';
    } else if (/soap|clean|phenyl|wash|sanit|साबुन|सफाई|स्वच्छक|फिनाइल|हैंडवॉश|डिशवॉश/.test(identity)) {
      art = '<path d="M-24 -56 H24 V-39 L40 -24 V58 Q40 70 27 70 H-27 Q-40 70 -40 58 V-24 L-24 -39Z" fill="' + accent + '"/><path d="M-12 -56 V-70 H30 V-56" stroke="' + accent + '" stroke-width="9" fill="none"/><rect x="-29" y="0" width="58" height="26" rx="8" fill="#fffdf7"/><circle cx="48" cy="-38" r="11" fill="#d8e9df"/><circle cx="60" cy="-61" r="6" fill="#d8e9df"/>';
    } else if (/pottery|terracotta|clay|pot|vase|मिट्टी|मटका|घड़ा|सुराही|टेराकोटा/.test(identity)) {
      art = '<path d="M-24 -60 H24 Q18 -35 42 -14 Q59 8 42 46 Q25 70 0 70 Q-25 70 -42 46 Q-59 8 -42 -14 Q-18 -35 -24 -60Z" fill="' + accent + '"/><ellipse cx="0" cy="-58" rx="25" ry="9" fill="#fffdf7"/><path d="M-35 15 H35 M-29 39 H29" stroke="#fffdf7" stroke-width="5" opacity=".82"/>';
    } else {
      art = '<circle r="' + radius + '" fill="' + accent + '" opacity=".12"/><circle r="' + (radius - 15) + '" fill="none" stroke="' + accent + '" stroke-width="3" stroke-dasharray="17 11"/><path d="M-82 18 Q-25 -75 50 -18 Q92 28 18 70 Q-52 88 -82 18Z" fill="' + accent + '" opacity=".82"/><path d="M-42 5 Q0 -35 42 8 Q12 48 -28 42Z" fill="#fffdf7" opacity=".76"/>';
    }
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="520" viewBox="0 0 720 520"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffdf7"/><stop offset="1" stop-color="#edf3eb"/></linearGradient><pattern id="grain" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1" fill="' + accent + '" opacity=".12"/></pattern></defs><rect width="720" height="520" fill="url(#bg)"/><rect width="720" height="520" fill="url(#grain)"/><path d="M0 350 Q180 310 360 350 T720 350 V520 H0Z" fill="' + accent + '" opacity=".08"/><g transform="translate(' + x + ' ' + y + ') rotate(' + angle + ')">' + art + '</g><path d="M70 110 C125 40 220 52 255 115 C188 190 105 188 70 110Z" fill="' + accent + '" opacity=".12"/></svg>';
    return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
  }
  // GRAMSETU_STOREFRONT_IMAGE_RENDERER_V1_2026-12-16
  function appendCatalogueImage(node, record, className, usedProductImagePaths, reservedExactImagePaths) {
    var productPhotoSurface = className === "gs-product-photo";
    if (productPhotoSurface) {
      if (!node || !record) return;
      var productId = String(record.product_id || record.id || node.getAttribute("data-product-id") || "");
      var priorStatus = node.nextElementSibling;
      if (priorStatus && priorStatus.classList.contains("gs-product-image-status")) priorStatus.remove();
      node.innerHTML = "";
      node.classList.remove("gs-has-legacy-photo","gs-category-reference-only","gs-generated-concept");
      node.classList.add("gs-product-image-frame");
      node.setAttribute("data-image-product-id", productId);
      node.setAttribute("data-image-kind", record.image_kind || "NONE");
      node.setAttribute("data-image-status", record.image_status || "IMAGE_PENDING");
      var media = record.image && record.image.url ? record.image : null;
      // UI gate only; packaging/host must independently exclude private media.
      var restrictedResearchImage=!!(richCity&&richCity.audience!=="protected"&&media&&(
        media.publication_scope!=="PUBLIC_REFERENCE_APPROVED"||media.public_reference_use_allowed!==true));
      if(restrictedResearchImage)media=null;

      var credit = media && media.source_credit;
      var showCredit = record.image_kind === "EXACT_SKU_PHOTO_PREVIEW" && credit &&
        credit.author && credit.license && /^https:\/\//i.test(credit.page_url);
      var statusText = "";
      if (!media) {
        node.classList.remove("gs-has-product-photo");
        node.classList.add("gs-product-image-pending");
        node.setAttribute("data-image-match-type","IMAGE_PENDING");
        statusText = restrictedResearchImage?"संदर्भ चित्र की प्रकाशन अनुमति बाकी · अभी उपलब्ध नहीं":"इस उत्पाद की सही तस्वीर तैयार की जा रही है";
      } else {
        var image = document.createElement("img");
        image.className = "gs-product-photo";
        image.loading = "lazy";
        image.decoding = "async";
        image.alt = (record.name_hi || record.product_name || productId) + " की उत्पाद-छवि";
        image.setAttribute("data-image-current-type", record.image_kind);
        image.setAttribute("data-image-source-sku", media.source_product_id || "");
        image.setAttribute("data-image-record-id", productId);
        image.setAttribute("data-image-match-type", media.match_type || record.image_kind);
        image.src = media.url;
        node.appendChild(image);
        node.classList.add("gs-has-product-photo");
        node.classList.remove("gs-product-image-pending");
        node.setAttribute("data-image-match-type", media.match_type || record.image_kind);
        if(richCity&&record.image_kind==="EXACT_SKU_PHOTO_PREVIEW"){statusText="संदर्भ तस्वीर · विक्रेता/अधिकार पुष्टि बाकी · बिक्री के लिए स्वीकृत नहीं";image.alt=(record.name_hi||record.product_name||productId)+" की संदर्भ तस्वीर";}
        if (record.image_kind === "AI_CONCEPT") {
          image.setAttribute("data-image-provenance","AI_GENERATED_CONCEPT");
          node.classList.add("gs-generated-concept");
          image.alt = (record.name_hi || record.product_name || productId) + " का AI-निर्मित उदाहरण";
          statusText = "उदाहरण चित्र · AI-निर्मित अवधारणा · वास्तविक विक्रेता या lot की तस्वीर नहीं";
          if (media.concept_scope_hi) statusText += " · " + media.concept_scope_hi;
        }
        image.onerror = function () {
          if (!node.isConnected || image.parentElement !== node) return;
          node.innerHTML = "";
          node.classList.remove("gs-has-product-photo","gs-generated-concept");
          node.classList.add("gs-product-image-pending");
          node.setAttribute("data-image-kind","NONE");
          node.setAttribute("data-image-status","SOURCE_UNAVAILABLE");
          node.setAttribute("data-image-match-type","IMAGE_PENDING_SOURCE_UNAVAILABLE");
          var label = node.nextElementSibling;
          if (!label || !label.classList.contains("gs-product-image-status")) {
            label = document.createElement("small");
            label.className = "gs-product-image-status";
            label.setAttribute("data-product-id", productId);
            node.insertAdjacentElement("afterend", label);
          }
          var hadDisclosureFocus = label.contains(document.activeElement);
          label.textContent = "तस्वीर उपलब्ध नहीं · सही स्रोत की प्रतीक्षा";
          label.setAttribute("data-image-status","SOURCE_UNAVAILABLE");
          if (hadDisclosureFocus) {
            label.tabIndex = -1;
            label.focus({preventScroll:true});
          }
        };
      }
      if (statusText || showCredit) {
        var status = document.createElement("small");
        status.className = "gs-product-image-status";
        status.setAttribute("data-product-id", productId);
        if (showCredit) {
          status.setAttribute("data-image-status", "PHOTO_SOURCE_CREDIT");
          status.textContent = "संदर्भ फोटो · " + credit.author + " · ";
          var original = document.createElement("a");
          original.href = credit.page_url;
          original.textContent = "मूल फोटो";
          original.target = "_blank";
          original.rel = "noopener noreferrer";
          status.append(original, " · ");
          if (/^https:\/\//i.test(credit.license_url)) {
            var license = document.createElement("a");
            license.href = credit.license_url;
            license.textContent = credit.license;
            license.target = "_blank";
            license.rel = "noopener noreferrer";
            status.appendChild(license);
          } else {
            status.append(credit.license);
          }
          status.append(" · आकार और फ़ॉर्मेट बदले गए");
          if (credit.scope_hi) status.append(" · " + credit.scope_hi);
          if(richCity)status.append(" · विक्रेता/अधिकार पुष्टि बाकी · बिक्री के लिए स्वीकृत नहीं");
        } else {
          status.setAttribute("data-image-status", record.image_kind === "AI_CONCEPT" && !restrictedResearchImage ? "AI_CONCEPT_DISCLOSURE" : "IMAGE_PENDING");
          status.textContent = statusText;
          if(richCity&&record.image_kind==="EXACT_SKU_PHOTO_PREVIEW"&&!restrictedResearchImage)status.setAttribute("data-image-status","RIGHTS_REVIEW_PENDING");
          if (record.image_kind === "AI_CONCEPT" && !restrictedResearchImage && node.classList.contains("product-detail-art")) {
            var disclosure = document.createElement("span");
            disclosure.textContent = statusText + "। सामग्री, पैक, पोषण और एलर्जी की जानकारी के लिए जाँचा लेबल देखें।";
            var listen = document.createElement("button");
            listen.type = "button";
            listen.className = "gs-image-disclosure-listen";
            listen.textContent = "चित्र की जानकारी सुनें";
            var feedback = document.createElement("span");
            feedback.setAttribute("role", "status");
            listen.addEventListener("click", function () {
              feedback.textContent = readWithLocalHindiVoice(disclosure.textContent)
                ? ""
                : "इस डिवाइस पर हिंदी आवाज़ उपलब्ध नहीं है। चित्र की जानकारी ऊपर लिखी है।";
            });
            status.replaceChildren(disclosure, listen, feedback);
          }
        }
        node.insertAdjacentElement("afterend", status);
      }
      return;
    }
    if (!node || !record || node.querySelector(".gs-product-photo,.gs-category-photo")) return;
    var decorativeImage = className === "gs-category-photo" || className === "gs-division-product-photo";
    var exactSkuPreview = record.image_type === "SKU_QA_PASS_PREVIEW" || record.image_type === "SKU_MANUAL_REVIEW_PREVIEW";
    var generatedIllustration = record.image_type === "GENERATED_CATEGORY_ILLUSTRATION";
    var generatedConcept = record.image_type === "NEON_GENERATED_CONCEPT";
    var categoryReference = !generatedConcept && (record.image_type === "CATEGORY_REFERENCE" || (!exactSkuPreview && !generatedIllustration));
    var img = document.createElement("img");
    img.className = className || "gs-product-photo";
    img.setAttribute("data-image-decorative", decorativeImage ? "true" : "false");
    img.setAttribute("data-image-record-id", record.id || "");
    img.loading = "lazy";
    img.decoding = "async";
    var candidates = Array.isArray(record.sources) ? record.sources : [];
    img.onerror = function () {
      img.onerror = null;
      img.src = categoryImageSvg(record);
      img.setAttribute("data-image-current-type", "GENERATED_CATEGORY_ILLUSTRATION");
    };
    var first = candidates.find(function (source) { return source && source.src; });
    if (!first && generatedIllustration) {
      img.src = categoryImageSvg(record);
      img.setAttribute("data-image-current-type", "GENERATED_CATEGORY_ILLUSTRATION");
    } else if (first) {
      img.src = first.src;
      img.setAttribute("data-image-current-type", first.kind || "CATEGORY_REFERENCE");
    } else return;
    img.alt = decorativeImage ? "" : (record.name_hi || record.name || record.category || "उत्पाद");
    node.insertBefore(img, node.firstChild);
  }
  function decorateCatalogueProductImages() {
    if (!state.productImageBySku) return;
    var productNodes = Array.prototype.slice.call(document.querySelectorAll(".product-art[data-product-id]"));
    productNodes.forEach(function (node) {
      var id = String(node.getAttribute("data-product-id") || "");
      var record = state.productImageBySku[id] || {
        product_id:id,name_hi:id,image_status:"IMAGE_PENDING",image_kind:"NONE",image:null
      };
      appendCatalogueImage(node, record, "gs-product-photo");
    });
    if (richCity || hashPath() === "/" || hashPath() === "") return;

    // Category tiles use distinct reference paths not already used by visible products.
    var usedCategoryImagePaths = Object.create(null);
    Object.keys(state.productImageBySku).forEach(function (id) {
      var productImage = state.productImageBySku[id] && state.productImageBySku[id].image;
      if (productImage && productImage.url) usedCategoryImagePaths[productImage.url] = true;
    });
    document.querySelectorAll(".category-tile[data-category-group]").forEach(function (node) {
      if (node.querySelector(".gs-category-photo")) return;
      var group = node.getAttribute("data-category-group");
      var picks = state.catalogueImageIndex && state.catalogueImageIndex.category_group_fallbacks
        ? state.catalogueImageIndex.category_group_fallbacks[group] : [];
      if (!picks || !picks.length) {
        var categoryHref = node.getAttribute("href") || "";
        var fallbackDivision = categoryHref.indexOf("browse/arts-crafts") >= 0 ? "arts-crafts"
          : categoryHref.indexOf("browse/local-food") >= 0 ? "local-food" : "village-origin";
        picks = state.catalogueImageIndex && state.catalogueImageIndex.division_fallbacks
          ? state.catalogueImageIndex.division_fallbacks[fallbackDivision] : [];
      }
      var uniquePicks = (Array.isArray(picks) ? picks : []).filter(function (item) {
        return item && item.src && !usedCategoryImagePaths[item.src];
      });
      if (!uniquePicks.length) return;
      var chosen = uniquePicks.slice(0, 3);
      chosen.forEach(function (item) { usedCategoryImagePaths[item.src] = true; });
      var record = {
        id:"category-" + group,
        name:group,
        category:group,
        image_type:"CATEGORY_REFERENCE",
        sources:chosen.map(function (item) {
          return {src:item.src,kind:"CATEGORY_REFERENCE",source_sku:item.source_sku};
        })
      };
      var iconHolder = node.querySelector(".cat-icon");
      if (!iconHolder) return;
      iconHolder.textContent = "";
      appendCatalogueImage(iconHolder, record, "gs-category-photo");
    });
  }
  function decorateLegacyProductImages() {
    // Legacy image evidence remains available in Operations only. Consumer cards use
    // the SKU-specific catalogue image index so historical reused paths cannot leak
    // back into the public grid or masquerade as exact product photographs.
    return;
  }

  function decorateHomePhotoStage() {
    var stage = document.querySelector("[data-gs-home-photo-stage]");
    var imageIndex = state.catalogueImageIndex;
    if(richCity&&stage&&stage.getAttribute("data-gs-photo-ready")!=="true"){
      var tiles=[["village-origin","गाँव के उत्पादों की खोज","grains"],["local-food","खास स्वाद","local-food"],["arts-crafts","कला और हैंडलूम","crafts"]];
      stage.classList.add("gs-home-photo-stage");stage.innerHTML="";
      var title=document.createElement("div");title.className="gs-photo-stage-heading";title.textContent="अपने प्रदेश की उपज, स्वाद और शिल्प · श्रेणी के उदाहरण";
      var grid=document.createElement("div");grid.className="gs-photo-stage-grid";
      tiles.forEach(function(item,i){var a=document.createElement("a");a.className="gs-photo-stage-tile tile-"+String(i+1);a.href="#/browse/"+item[0];var img=document.createElement("img");img.alt=item[1]+" का श्रेणी उदाहरण, वास्तविक उत्पाद तस्वीर नहीं";img.src=categoryImageSvg({category_group:item[2],name_hi:item[1]});a.append(img);var label=document.createElement("span");label.textContent=item[1];a.append(label);grid.append(a);});
      var note=document.createElement("p");note.className="gs-photo-stage-foot";note.textContent="श्रेणी चित्र · वास्तविक विक्रेता या बिक्री वाले पैक की तस्वीर नहीं";
      stage.append(title,grid,note);stage.setAttribute("data-gs-photo-ready","true");return;
    }

    if (!stage || !imageIndex || !Array.isArray(imageIndex.records) || stage.getAttribute("data-gs-photo-ready") === "true") return;
    var usedPaths = Object.create(null);
    var divisions = [{key:"village-origin"},{key:"local-food"},{key:"arts-crafts"}];
    var picks = divisions.map(function (division) {
      var records = imageIndex.records.filter(function (record) { return record.division === division.key && Array.isArray(record.sources) && record.sources.length; });
      records.sort(function (a,b) { return (a.image_type === "SKU_QA_PASS_PREVIEW" ? 0 : 1) - (b.image_type === "SKU_QA_PASS_PREVIEW" ? 0 : 1); });
      var found = null;
      records.some(function (record) {
        var source = record.sources.find(function (item) { return item && item.src && !usedPaths[item.src]; });
        if (!source) return false;
        usedPaths[source.src] = true;
        found = {division:division,record:record,source:source};
        return true;
      });
      return found;
    }).filter(Boolean);
    if (!picks.length) return;
    stage.classList.add("gs-home-photo-stage");
    stage.innerHTML = '<div class="gs-photo-stage-heading"><div><span>GRAMSETU · मध्य प्रदेश</span><b>अपने प्रदेश की उपज, स्वाद और शिल्प</b></div><small>तीन उत्पाद श्रेणियाँ</small></div><div class="gs-photo-stage-grid">' +
      picks.map(function (item,i) {
        var label = item.record.name_hi || item.record.name || item.division.key;
        return '<a class="gs-photo-stage-tile tile-' + (i+1) + '" href="#/browse/' + item.division.key + '" aria-label="' + esc(label) + '"><img src="' + esc(item.source.src) + '" alt="' + esc(label) + '" loading="lazy" decoding="async"></a>';
      }).join("") + '</div><div class="gs-photo-stage-foot"><span>गाँव की उपज</span><span>स्थानीय स्वाद</span><span>कला और शिल्प</span></div>';
    stage.setAttribute("data-gs-photo-ready","true");
  }
  function showToast(text) {
    var old = document.querySelector(".gs-toast");
    if (old) old.remove();
    var toast = document.createElement("div");
    toast.className = "gs-toast";
    toast.setAttribute("role", "status");
    toast.textContent = text;
    document.body.appendChild(toast);
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(function () { toast.remove(); }, 3400);
  }
  function showImage(asset) {
    var modalRoot = document.getElementById("modal-root") || document.body;
    var fallback = isCategoryReferenceFallback(asset);
    var provenance = fallback
      ? '<div><small>Original failed source</small><b>' + esc(asset.original_file) + '</b></div><div><small>Displayed source</small><b>Category reference · ' + esc(asset.display_source_sku || "category") + '</b></div>'
      : '';
    var note = fallback
      ? 'मूल WebP browser में decode नहीं हुई। अभी दिखाई गई तस्वीर केवल category reference fallback है, इस SKU की प्रमाणित product photo नहीं। '
      : 'यह उपलब्ध product-image preview है। ';
    modalRoot.innerHTML = '<div class="gs-modal-backdrop" data-gs-close><section class="gs-modal" role="dialog" aria-modal="true" aria-label="Image review details"><div class="gs-modal-head"><div><p class="gs-kicker">VISUAL QA PREVIEW ONLY</p><h3>' + esc(asset.name) + '</h3></div><button class="gs-action" type="button" data-gs-close>बंद करें ×</button></div>' +
      '<img src="' + esc(asset.file) + '" alt="' + esc(asset.name) + (fallback ? ' · category reference fallback' : '') + '">' +
      '<div class="gs-grid two" style="margin-top:12px"><div><small>SKU</small><b>' + esc(asset.sku) + '</b></div><div><small>Batch</small><b>' + esc(asset.batch) + '</b></div><div><small>Resolution</small><b>' + esc(asset.width) + ' × ' + esc(asset.height) + '</b></div>' + provenance + '</div>' +
      '<p class="gs-form-note" style="margin-top:12px">' + note + 'यह पहले से निकाली गई catalogue छवि है।</p><small class="gs-muted">SHA-256: ' + esc(asset.sha256) + '</small></section></div>';
  }
  function showV26Image(asset) {
    var modalRoot = document.getElementById("modal-root") || document.body;
    var source = asset.source_page_url ? '<a href="' + esc(asset.source_page_url) + '" target="_blank" rel="noopener noreferrer">मूल source page खोलें ↗</a>' : "Source page उपलब्ध नहीं";
    var imageFallback = asset.image_display_status === "PRIOR_QA_PREVIEW_FALLBACK_V2_6_SOURCE_UNDECODABLE";
    var fallbackDetails = imageFallback
      ? '<div><small>Original failed V2.6 image</small><b>' + esc(asset.original_file || "not recorded") + '</b></div><div><small>Displayed fallback</small><b>' + esc(asset.file) + '</b></div><div><small>Fallback type</small><b>पहले से निकाली गई संबंधित SKU छवि</b></div>'
      : '';
    var digest = imageFallback
      ? 'Displayed image SHA-256: ' + esc(asset.displayed_sha256 || "not recorded") + ' · Failed V2.6 SHA-256: ' + esc(asset.sha256)
      : 'V2.6 SHA-256: ' + esc(asset.sha256);
    modalRoot.innerHTML = '<div class="gs-modal-backdrop" data-gs-close><section class="gs-modal" role="dialog" aria-modal="true" aria-label="V2.6 image candidate review"><div class="gs-modal-head"><div><p class="gs-kicker">V2.6 · OPERATIONS REVIEW ONLY</p><h3>' + esc(asset.name) + '</h3></div><button class="gs-action" type="button" data-gs-close>बंद करें ×</button></div>' +
      '<img src="' + esc(asset.file) + '" alt="' + esc(asset.name) + (imageFallback ? ' · earlier QA preview fallback' : ' · V2.6 review only') + '">' +
      '<div class="gs-grid two" style="margin-top:12px"><div><small>SKU</small><b>' + esc(asset.sku) + '</b></div><div><small>Disposition</small><b>' + esc(asset.decision) + '</b></div><div><small>Source title</small><b>' + esc(asset.source_title) + '</b></div><div><small>Resolution</small><b>' + esc(asset.width) + ' × ' + esc(asset.height) + '</b></div>' + fallbackDetails + '</div>' +
      '<p class="gs-form-note" style="margin-top:12px">' + esc(asset.decision_note) + ' यह source image candidate केवल Operations review के लिए है।</p>' +
      '<p class="gs-action-row">' + source + '</p><small class="gs-muted">Run 48779340844 · ' + digest + '</small></section></div>';
  }
  function titleMapFallback(role, sub) {
    var names = {customer:"ग्राहक कार्यक्षेत्र",producer:"उत्पादक कार्यक्षेत्र",seller:"विक्रेता संचालन",partner:"स्थानीय सेवा केंद्र",franchise:"क्षेत्रीय संचालन",ops:"केंद्रीय संचालन"};
    return (names[role] || "GramSetu") + " / " + sub;
  }
  function renderWorkspace() {
    if (!state.catalogue) return;
    var path = hashPath();
    var parts = path.split("/");
    if (parts[0] !== "workspace" || !parts[1]) return;
    var role = parts[1], sub = parts[2] || "overview";
    if (role !== "customer" && role !== "ops") loadStagingApplications(false);
    var content = document.querySelector(".workspace-content");
    if (!content) return;
    var existing = document.getElementById("gs-workspace-experience");
    var existingProducerEditor = existing?.querySelector('[data-testid="producer-shared-draft-editor"]');
    var focusedProducerField = existingProducerEditor?.contains(document.activeElement) ? document.activeElement.id : "";
    var existingAssistedRequest = existing && existing.querySelector("[data-gs-assisted-request]");
    var existingCollectiveQuotes = existing && existing.querySelector("[data-gaon-collective-quotes]");
    var existingGaonLifecycleFixture = existing && existing.querySelector("[data-gs-gaon-lifecycle-fixture]");
    var existingPickupOperations = existing && existing.querySelector("[data-gs-pickup-operations]");
    var existingCityPosReview = existing?.querySelector("[data-gs-city-pos-review]");
    var cityPosReviewFocus = existing?.dataset.gsRole===role && existing.dataset.gsTab===sub
       && existingCityPosReview?.contains(document.activeElement)?document.activeElement:null;
    var existingCityPos = existing && existing.querySelector("[data-gs-city-pos-fixture]");
    var existingCityInbound = existing && existing.querySelector("[data-gs-city-inbound-fixture]");
    // Catalogue hydration moves the retained form into a new host. Restore its
    // exact focused control only for the same workspace, never another account/route.
    var cityInboundFocus = existing?.dataset.gsRole === role && existing.dataset.gsTab === sub
      && existingCityInbound?.contains(document.activeElement) ? document.activeElement : null;
    var existingCityVariant = existing && existing.querySelector("[data-gs-city-variant-fixture]");
    var existingCityVariantEvidence = existing && existing.querySelector("[data-gs-city-variant-evidence-fixture]");
    var existingCodShift = existing && existing.querySelector("[data-gs-cod-shift]");
    var existingPickupFinance = existing && existing.querySelector("[data-gs-pickup-finance]");
    // Catalogue hydration re-parents the retained Finance panel. Keep focus only in the same workspace; session changes remove the panel.
    var pickupFinanceFocus = existing?.dataset.gsRole === role && existing.dataset.gsTab === sub
      && existingPickupFinance?.contains(document.activeElement) ? document.activeElement : null;
    var existingFranchiseReturnWork = existing && existing.querySelector("[data-gs-franchise-return-work]");
    var existingFranchiseOrdersFixture = existing && existing.querySelector("[data-gs-franchise-orders-fixture]");
    var existingPickupRatings = existing && existing.querySelector("[data-gs-pickup-ratings]");
    var pickupRatingFocus = existingPickupRatings?.contains(document.activeElement) ? document.activeElement : null;
    var existingWholesaleRfqFixture = existing && existing.querySelector("[data-gs-wholesale-rfq-fixture]");
    var existingFranchisePickupFixture = existing && existing.querySelector("[data-gs-franchise-pickup-fixture]");
    var existingAssistedFixture = existing && existing.querySelector("[data-gs-assisted-intake-fixture]");
    var existingCustodyFixture = existing && existing.querySelector("[data-gs-return-custody-fixture]");
    var existingSupportFixture = existing && existing.querySelector("[data-gs-support-triage-fixture]");
    var existingTransferFixture = existing && existing.querySelector("[data-gs-transfer-reconciliation-fixture]");
    var existingListingFixture = existing && existing.querySelector("[data-gs-listing-queue-fixture]");
    var assistedRequestFocus = existingAssistedRequest && existingAssistedRequest.contains(document.activeElement)
      ? document.activeElement : null;
    var reviewerRefreshFocused = existing && document.activeElement === existing.querySelector("[data-gs-staging-review-refresh]");
    if (existing) existing.remove();
    Array.prototype.slice.call(content.children).forEach(function (node) {
      if (!node.classList.contains("workspace-banner") && !node.classList.contains("region-theme-card")) node.hidden = true;
    });
    var host = document.createElement("div");
    host.id = "gs-workspace-experience";
    host.setAttribute("data-gs-role", role);
    host.setAttribute("data-gs-tab", sub);
    try {
      var warningMarkup = state.dataWarnings && state.dataWarnings.length
        ? '<div class="gs-image-warning" data-testid="workspace-data-warning" role="status">कुछ optional reference / image-review data अभी उपलब्ध नहीं है: ' + esc(state.dataWarnings.join(", ")) + '. मुख्य catalogue और बाकी workspace काम जारी है। Connection लौटने पर पेज refresh करें।</div>'
        : "";
      var needsMpRegistrationMaster =
        (role === "producer" && (sub === "profile" || sub === "application")) ||
        (role === "seller" && sub === "application") ||
        (role === "partner" && (sub === "application" || sub === "delivery-application")) ||
        (role === "franchise" && sub === "application");
      if (needsMpRegistrationMaster && !state.mpMaster) {
        var mpMasterUnavailable = (state.dataWarnings || []).indexOf("MP administrative master") >= 0;
        host.innerHTML = warningMarkup + '<section class="gs-card gs-registration-master-gate" data-testid="' +
          (mpMasterUnavailable ? "registration-master-unavailable" : "registration-master-loading") +
          '" role="' + (mpMasterUnavailable ? "alert" : "status") + '"><p class="gs-kicker">MP ADMINISTRATIVE DIRECTORY · LGD</p><h3>' +
          (mpMasterUnavailable ? "जिला और ब्लॉक सूची उपलब्ध नहीं है" : "जिला और ब्लॉक की आधिकारिक सूची लोड हो रही है") +
          '</h3><p>' +
          (mpMasterUnavailable ? "सही प्रशासनिक विकल्पों के बिना आवेदन आगे नहीं बढ़ेगा। सूची फिर लोड करने के लिए retry करें।" : "Producer / Seller / Partner / Franchise आवेदन तभी खुलेगा जब आधिकारिक जिला, विकासखंड और तहसील master पूरी तरह उपलब्ध हो।") +
          '</p>' + (mpMasterUnavailable ? '<button type="button" class="gs-action primary" data-action="retry-catalogue">Master data फिर लोड करें</button>' : '') +
          '</section>';
      } else {
        host.innerHTML = warningMarkup + rolePage(role, sub);
      }
    } catch (error) {
      window.__gsExperienceRenderErrors = window.__gsExperienceRenderErrors || [];
      window.__gsExperienceRenderErrors.push({ role: role, sub: sub, message: String(error && error.message || error) });
      console.error("GramSetu workspace render failed:", role, sub, error);
      host.innerHTML = pageHead("WORKSPACE / " + role, titleMapFallback(role, sub), "इस demo page को तैयार करते समय एक UI error आया। इस पृष्ठ का error log सुरक्षित किया गया है।") +
        '<div class="gs-image-warning gs-render-error" data-gs-render-error="' + esc(role + "/" + sub) + '"><b>इस पृष्ठ का UI अभी तैयार नहीं हुआ।</b><p>' + esc(String(error && error.message || error)) + '</p><small>इस error को QA में पकड़कर ठीक करना बाकी है। कोई backend request या transaction नहीं हुआ।</small></div>' +
        '<div class="gs-action-row"><a class="gs-action" href="#/workspace/ops/overview">Operations overview पर लौटें</a><a class="gs-action" href="#/help">सहायता</a></div>';
    }
    var assistedRequest = host.querySelector("[data-gs-assisted-request]");
    if (assistedRequest) {
      var district = selectedDistrict();
      if (existingAssistedRequest && existingAssistedRequest.dataset.district === district) {
        assistedRequest.replaceWith(existingAssistedRequest);
      } else {
        mountAssistedRequest(assistedRequest, district);
      }
    }
    var fixture = host.querySelector("[data-gs-assisted-intake-fixture]");
    if (fixture) {
      var districtCode = mpDistrictRecord(selectedDistrict())?.code || "";
      if (existingAssistedFixture?.dataset.fixtureContext === role + ":" + districtCode) {
        fixture.replaceWith(existingAssistedFixture);
      } else {
        mountAssistedIntakeFixture(fixture, role, districtCode, selectedDistrict());
      }
    }
    var collectiveQuotes = host.querySelector("[data-gaon-collective-quotes]");
    if (collectiveQuotes) {
      if (existingCollectiveQuotes?.dataset.collectiveRole === role) {
        collectiveQuotes.replaceWith(existingCollectiveQuotes);
      } else {
        mountGaonCollectiveQuotes(collectiveQuotes, role);
      }
    }
    var gaonLifecycleFixture = host.querySelector("[data-gs-gaon-lifecycle-fixture]");
    var preserveGaonLifecycle = gaonLifecycleFixture && existingGaonLifecycleFixture?.dataset.fixtureRole === role;
    if (preserveGaonLifecycle) gaonLifecycleFixture.replaceWith(existingGaonLifecycleFixture);
    var cityInbound = host.querySelector("[data-gs-city-inbound-fixture]");
    var preserveCityInbound = cityInbound && existingCityInbound?.dataset.fixtureRole===role;
    if(preserveCityInbound)cityInbound.replaceWith(existingCityInbound);
    var cityPosReview=host.querySelector("[data-gs-city-pos-review]");
    var preserveCityPosReview=cityPosReview&&existingCityPosReview?.dataset.fixtureRole===role;
    if(preserveCityPosReview)cityPosReview.replaceWith(existingCityPosReview);
    var cityPos = host.querySelector("[data-gs-city-pos-fixture]");
    if (cityPos && existingCityPos) cityPos.replaceWith(existingCityPos);
    var cityVariant = host.querySelector("[data-gs-city-variant-fixture]");
    if (cityVariant && existingCityVariant) cityVariant.replaceWith(existingCityVariant);
    var cityVariantEvidence = host.querySelector("[data-gs-city-variant-evidence-fixture]");
    if (cityVariantEvidence && existingCityVariantEvidence) cityVariantEvidence.replaceWith(existingCityVariantEvidence);
    var pickupOperations = host.querySelector("[data-gs-pickup-operations]");
    if (pickupOperations && existingPickupOperations) pickupOperations.replaceWith(existingPickupOperations);
    var codShift = host.querySelector("[data-gs-cod-shift]");
    var preserveCodShift = codShift && existingCodShift?.dataset.gsCodShift === role;
    if (preserveCodShift) codShift.replaceWith(existingCodShift);
    var pickupFinance = host.querySelector("[data-gs-pickup-finance]");
    if (pickupFinance && existingPickupFinance) pickupFinance.replaceWith(existingPickupFinance);
    var franchiseReturnWork = host.querySelector("[data-gs-franchise-return-work]");
    var preserveFranchiseReturnWork = franchiseReturnWork && existingFranchiseReturnWork?.dataset.fixtureRole === role;
    if (preserveFranchiseReturnWork) franchiseReturnWork.replaceWith(existingFranchiseReturnWork);
    var franchiseOrdersFixture = host.querySelector("[data-gs-franchise-orders-fixture]");
    if (franchiseOrdersFixture && existingFranchiseOrdersFixture) franchiseOrdersFixture.replaceWith(existingFranchiseOrdersFixture);
    var pickupRatings = host.querySelector("[data-gs-pickup-ratings]");
    if (pickupRatings && existingPickupRatings) pickupRatings.replaceWith(existingPickupRatings);
    var wholesaleRfqFixture = host.querySelector("[data-gs-wholesale-rfq-fixture]");
    var preserveWholesaleRfq = wholesaleRfqFixture && existingWholesaleRfqFixture?.dataset.fixtureRole === role;
    if (preserveWholesaleRfq) wholesaleRfqFixture.replaceWith(existingWholesaleRfqFixture);
    var franchisePickupFixture = host.querySelector("[data-gs-franchise-pickup-fixture]");
    if (franchisePickupFixture && existingFranchisePickupFixture) franchisePickupFixture.replaceWith(existingFranchisePickupFixture);
    var supportFixture = host.querySelector("[data-gs-support-triage-fixture]");
    if (supportFixture && existingSupportFixture) supportFixture.replaceWith(existingSupportFixture);
    var custodyFixture = host.querySelector("[data-gs-return-custody-fixture]");
    if (custodyFixture && existingCustodyFixture) custodyFixture.replaceWith(existingCustodyFixture);
    var transferFixture = host.querySelector("[data-gs-transfer-reconciliation-fixture]");
    var preserveTransfer = transferFixture && existingTransferFixture?.dataset.fixtureContext === role + ":" + sub;
    if (preserveTransfer) transferFixture.replaceWith(existingTransferFixture);
    var listingFixture = host.querySelector("[data-gs-listing-queue-fixture]");
    var preserveListing = listingFixture &&
      existingListingFixture?.dataset.gsListingQueueFixture === listingFixture.dataset.gsListingQueueFixture;
    if (preserveListing) listingFixture.replaceWith(existingListingFixture);
    var producerEditor = host.querySelector('[data-testid="producer-shared-draft-editor"]');
    if (existingProducerEditor && producerEditor?.dataset.draftId === existingProducerEditor.dataset.draftId
      && producerEditor.dataset.draftRevision === existingProducerEditor.dataset.draftRevision) {
      // Catalogue hydration can rerender this workspace while the user is editing.
      // Carry the inputs only while the committed draft and its revision are identical.
      for (var field of producerEditor.querySelectorAll("input[id], textarea[id], select[id]")) {
        var previous = existingProducerEditor.querySelector("#" + field.id);
        if (previous) field.value = previous.value;
      }
    } else {
      focusedProducerField = "";
    }
    content.appendChild(host);
    if(cityPosReviewFocus?.isConnected&&preserveCityPosReview&&!cityPosReviewFocus.closest("[hidden]"))cityPosReviewFocus.focus({preventScroll:true});
    if (cityInboundFocus?.isConnected && preserveCityInbound && !cityInboundFocus.closest("[hidden]")) cityInboundFocus.focus({preventScroll:true});
    if (focusedProducerField) producerEditor.querySelector("#" + focusedProducerField)?.focus({preventScroll:true});
    if (pickupRatingFocus?.isConnected) pickupRatingFocus.focus({preventScroll:true});
    if (pickupFinanceFocus?.isConnected) pickupFinanceFocus.focus({preventScroll:true});
    if (existing?.dataset.gsRole === role && existing.dataset.gsTab === sub) {
      existing.querySelectorAll("[data-p0-intake-queue], [data-p0-role-intake]").forEach(panel => host.append(panel));
    }
    void renderP0IntakeQueue("/" + path, host);
    void renderP0RoleIntake("/" + path, host);
    if (gaonLifecycleFixture && !preserveGaonLifecycle) mountGaonLifecycleFixture(gaonLifecycleFixture, role);
    if (cityInbound && !preserveCityInbound) {
      cityInbound.dataset.fixtureRole=role;
      mountCityInboundFixture(cityInbound,role);
    }
    if(cityPosReview&&!preserveCityPosReview){cityPosReview.dataset.fixtureRole=role;mountCityPosReview(cityPosReview,role);}
    if (cityPos && !existingCityPos) mountCityPosFixture(cityPos);
    if (cityVariant && !existingCityVariant) mountCityVariantFixture(cityVariant);
    if (cityVariantEvidence && !existingCityVariantEvidence) mountCityVariantEvidenceFixture(cityVariantEvidence);
    if (pickupOperations && !existingPickupOperations) mountPickupOperationsFixture(pickupOperations);
    if (pickupFinance && !existingPickupFinance) mountPickupFinanceFixture(pickupFinance);
    if (codShift && !preserveCodShift) mountCodShiftFixture(codShift, role);
    if (franchiseReturnWork && !preserveFranchiseReturnWork) {
      franchiseReturnWork.dataset.fixtureRole = role;
      mountFranchiseReturnWorkFixture(franchiseReturnWork, role);
    }
    if (franchiseOrdersFixture && !existingFranchiseOrdersFixture) mountFranchiseOrdersFixture(franchiseOrdersFixture);
    if (pickupRatings && !existingPickupRatings) mountPickupRatingsFixture(pickupRatings);
    if (wholesaleRfqFixture && !preserveWholesaleRfq) {
      wholesaleRfqFixture.dataset.fixtureRole = role;
      mountWholesaleRfqFixture(wholesaleRfqFixture, role);
    }
    if (franchisePickupFixture && !existingFranchisePickupFixture) mountFranchisePickupFixture(franchisePickupFixture);
    if (transferFixture && !preserveTransfer) {
      transferFixture.dataset.fixtureContext = role + ":" + sub;
      mountTransferReconciliationFixture(transferFixture);
    }
    if (custodyFixture && !existingCustodyFixture) mountReturnCustodyFixture(custodyFixture);
    if (supportFixture && !existingSupportFixture) mountSupportTriageFixture(supportFixture);
    if (listingFixture && !preserveListing) mountListingQueueFixture(listingFixture);
    if (assistedRequestFocus && assistedRequestFocus.isConnected) assistedRequestFocus.focus({ preventScroll: true });
    if (reviewerRefreshFocused) host.querySelector("[data-gs-staging-review-refresh]")?.focus({ preventScroll: true });
    initializeMpSelectors(host);
  }
  function renderPublicRegistration() {
    var host = document.getElementById("gs-registration-public-root");
    if (!host || !state.catalogue) return;
    var kind = host.getAttribute("data-registration-type") || "producer";
    var productId = host.getAttribute("data-product-id") || "";
    var record = productId && Array.isArray(state.catalogue.records)
      ? state.catalogue.records.find(function (item) { return String(item.id) === productId; })
      : null;
    var productContext = record ? {
      id: record.id,
      name: record.name || "उत्पाद नाम दर्ज नहीं",
      division: record.category_group || "विभाग दर्ज नहीं",
      locality: record.district || "स्थान दर्ज नहीं"
    } : null;
    var productKey = kind + "|" + (productContext ? productContext.id : "");
    if (!state.mpMaster) {
      var masterUnavailable = (state.dataWarnings || []).indexOf("MP administrative master") >= 0;
      var pendingKey = productKey + "|MP_MASTER_" + (masterUnavailable ? "UNAVAILABLE" : "LOADING");
      if (host.getAttribute("data-rendered") !== pendingKey) {
        host.innerHTML = '<section class="gs-card gs-registration-master-gate" data-testid="' +
          (masterUnavailable ? "registration-master-unavailable" : "registration-master-loading") +
          '" role="' + (masterUnavailable ? "alert" : "status") + '"><p class="gs-kicker">MP ADMINISTRATIVE DIRECTORY · LGD</p><h3>' +
          (masterUnavailable ? "जिला और ब्लॉक सूची उपलब्ध नहीं है" : "जिला और ब्लॉक की आधिकारिक सूची लोड हो रही है") +
          '</h3><p>' +
          (masterUnavailable ? "सही प्रशासनिक विकल्पों के बिना आवेदन आगे नहीं बढ़ेगा। सूची फिर लोड करने के लिए retry करें।" : "आवेदन खुलने से पहले आधिकारिक जिला, विकासखंड और तहसील master data सत्यापित की जा रही है।") +
          '</p>' + (masterUnavailable ? '<button type="button" class="gs-action primary" data-action="retry-catalogue">Master data फिर लोड करें</button>' : '') +
          '</section>';
        host.setAttribute("data-rendered", pendingKey);
      }
      return;
    }
    var renderedKey = productKey + "|" + (state.mpMaster.schema_version || "MP_MASTER_READY");
    if (host.getAttribute("data-rendered") === renderedKey) return;
    host.innerHTML = renderRegistrationWizard(kind, districts(), "public", productContext);
    host.setAttribute("data-rendered", renderedKey);
    initializeMpSelectors(host);
  }
  function decorateHeader() {
    var header = document.querySelector(".site-header");
    if (!header || header.querySelector(".gs-utility-strip")) return;
    var bar = document.createElement("div");
    bar.className = "gs-utility-strip";
    bar.innerHTML = '<div class="gs-utility-left"><span class="gs-location-chip"><span class="gs-dot"></span>क्षेत्र: ' + esc(selectedDistrict()) + ', मध्य प्रदेश</span><span class="gs-muted">हिंदी प्रथम · स्थानीय पहचान · सत्यापन आधारित</span></div><div class="gs-utility-links">' +
      '<a href="#/districts">जिला निर्देशिका</a><a href="#/producers">उत्पादक बनें</a><a href="#/franchise">पार्टनर / फ्रेंचाइज़</a><a href="#/workspaces">मेरा कार्यक्षेत्र ↗</a></div>';
    header.appendChild(bar);
  }
  function decoratePublicPage() {
    var main = document.getElementById("app-main");
    if (!main) return;
    var path = hashPath();
    if (path.indexOf("workspace/") === 0) return;
    var page = main.querySelector(".page-shell") || main.querySelector(".hero");
    if (!page || page.querySelector(".gs-experience-banner")) return;
    if (path === "" || path === "/") return;
    var note = document.createElement("div");
    note.className = "gs-experience-banner";
    note.innerHTML = '<div><strong>GramSetu · स्थानीय बाज़ार अनुभव</strong><p>उत्पाद संदर्भ, स्रोत और सत्यापन स्थिति साथ में देखें। कीमत, विक्रेता और उपलब्धता की पुष्टि के बिना खरीदारी सक्रिय नहीं है।</p></div><span class="gs-demo-chip">Preview · No live checkout</span>';
    page.insertBefore(note, page.firstChild);
  }
  function scheduleRender() {
    if (state.scheduled) return;
    state.scheduled = true;
    window.requestAnimationFrame(function () {
      state.scheduled = false;
      decorateHeader();
      if(!richCity){renderWorkspace();renderPublicRegistration();}
      syncLegacyPaginationPortal();
      decorateCatalogueProductImages();
      decorateHomePhotoStage();
      decoratePublicPage();
    });
  }

  window.addEventListener("gramsetu:staging-session-changed", function(){
    if (state.crossRoleJourneyKey !== crossRoleJourneyStorageKey()) {
      document.getElementById("gs-workspace-experience")?.remove();
    }
    document.querySelector("[data-gs-assisted-intake-fixture]")?.remove();
    document.querySelector("[data-gaon-collective-quotes]")?.remove();
    document.querySelector("[data-gs-gaon-lifecycle-fixture]")?.remove();
    document.querySelector("[data-gs-pickup-operations]")?.remove();
    document.querySelector("[data-gs-cod-shift]")?.remove();
    document.querySelector("[data-gs-pickup-finance]")?.remove();
    document.querySelector("[data-gs-franchise-return-work]")?.remove();
    document.querySelector("[data-gs-franchise-orders-fixture]")?.remove();
    document.querySelector("[data-gs-pickup-ratings]")?.remove();
    document.querySelector("[data-gs-wholesale-rfq-fixture]")?.remove();
    document.querySelector("[data-gs-franchise-pickup-fixture]")?.remove();
    document.querySelector("[data-gs-return-custody-fixture]")?.remove();
    document.querySelector("[data-gs-support-triage-fixture]")?.remove();
    document.querySelector("[data-gs-transfer-reconciliation-fixture]")?.remove();
    document.querySelector("[data-gs-listing-queue-fixture]")?.remove();
    document.querySelector("[data-gs-city-pos-review]")?.remove();
    document.querySelector("[data-gs-city-variant-fixture]")?.remove();
    document.querySelector("[data-gs-city-variant-evidence-fixture]")?.remove();
    state.stagingApplicationsRequestToken = (Number(state.stagingApplicationsRequestToken) || 0) + 1;
    state.stagingApplications = [];
    state.stagingApplicationsUserId = "";
    state.stagingApplicationsLoading = false;
    state.stagingApplicationsLoaded = false;
    state.stagingApplicationsError = "";
    state.stagingReviewRequestToken = (Number(state.stagingReviewRequestToken) || 0) + 1;
    state.stagingReviewQueue = [];
    state.stagingReviewUserId = "";
    state.stagingReviewLoading = false;
    state.stagingReviewLoaded = false;
    state.stagingReviewError = "";
    state.stagingReviewDiagnostic = null;
    state.stagingReviewBusyId = "";
    if (legacyStagingEnabled() && hashPath().indexOf("workspace/") === 0) {
      if (hashPath().indexOf("workspace/ops/verification") === 0) loadStagingReviewQueue(true);
      else loadStagingApplications(true);
    }
    scheduleRender();
  });
  window.addEventListener("gramsetu:registration-submitted", function(){
    state.stagingApplicationsLoaded = false;
    if (legacyStagingEnabled() && hashPath().indexOf("workspace/") === 0) loadStagingApplications(true);
  });
  document.addEventListener("click", function(event){
    var refresh = event.target.closest("[data-gs-staging-applications-refresh]");
    if (refresh) {
      event.preventDefault();
      refresh.disabled = true;
      state.stagingApplicationsLoaded = false;
      loadStagingApplications(true);
      return;
    }
    var reviewerRefresh = event.target.closest("[data-gs-staging-review-refresh]");
    if (reviewerRefresh) {
      event.preventDefault();
      if (state.stagingReviewLoading || reviewerRefresh.getAttribute("aria-disabled") === "true") return;
      reviewerRefresh.setAttribute("aria-disabled", "true");
      loadStagingReviewQueue(true);
    }
  });

  if(!richCity)initRegistrationInteractions();

  document.addEventListener("error", function (event) {
    var image = event.target;
    if (!image || image.tagName !== "IMG") return;
    if (image.classList.contains("gs-product-photo") || image.classList.contains("gs-category-photo") || image.classList.contains("gs-division-product-photo")) return;
    var holder = image.closest(".gs-image-card,.gs-modal");
    if (!holder) return;
    if (image.getAttribute("data-gs-fallback-state") === "svg") {
      image.setAttribute("data-gs-fallback-state","text");
      var fallback = document.createElement("div");
      fallback.className = "gs-product-image-fallback";
      fallback.setAttribute("role","img");
      fallback.setAttribute("aria-label","Preview image unavailable");
      fallback.textContent = "Preview image unavailable";
      image.replaceWith(fallback);
      return;
    }
    image.setAttribute("data-gs-fallback-state","svg");
    image.src = categoryImageSvg({category:"Preview",name:image.alt||"Preview image"});
  }, true);

  document.addEventListener("click", function (event) {
    var masterPick = event.target.closest("[data-gs-mp-master-pick]");
    if (masterPick) {
      var masterSelect = document.querySelector("[data-gs-mp-master-district]");
      if (masterSelect) {
        masterSelect.value = masterPick.getAttribute("data-gs-mp-master-pick");
        var detail = document.querySelector("[data-gs-mp-master-detail]");
        if (detail) detail.innerHTML = mpMasterDetail(masterSelect.value);
      }
      return;
    }
    var btn = event.target.closest("[data-gs-action]");
    if (!btn) {
      if (event.target.matches("[data-gs-close]") || event.target.closest("[data-gs-close]")) {
        var mr = document.getElementById("modal-root");
        if (mr) mr.innerHTML = "";
      }
      return;
    }
    var key = btn.getAttribute("data-gs-action");
    if(richCity&&(/^(cart-|xj-)/.test(key))){event.preventDefault();showToast("संदर्भ से वास्तविक स्टॉक या ऑर्डर नहीं बनता। वर्तमान उपलब्धता देखें।");return;}
    if (key === "cart-add-reference") {
      var addResult = addCustomerCartReference(btn.getAttribute("data-gs-product-id") || "");
      showToast(addResult.message);
    } else if (key === "cart-quantity") {
      var cartId = btn.getAttribute("data-cart-id") || "";
      var currentCartLine = getCustomerCart().items.find(function (item) { return item.product_id === cartId; });
      var delta = Number(btn.getAttribute("data-cart-delta") || "0");
      if (currentCartLine && setCustomerCartQuantity(cartId, currentCartLine.quantity + delta)) {
        renderWorkspace();
        decorateCatalogueProductImages();
        showToast("कार्ट preview मात्रा बदली गई; live stock नहीं बदला।");
      }
    } else if (key === "cart-remove") {
      if (removeCustomerCartReference(btn.getAttribute("data-cart-id") || "")) {
        renderWorkspace();
        decorateCatalogueProductImages();
        showToast("Product reference cart preview से हटाया गया।");
      }
    } else if (key === "cart-save-locality") {
      var localityScope = btn.closest(".gs-cart-locality");
      var districtControl = localityScope && localityScope.querySelector('[name="district"]');
      var blockControl = localityScope && localityScope.querySelector('[name="block"]');
      var subdistrictControl = localityScope && localityScope.querySelector('[name="subdistrict"]');
      var validDistrict = districtControl && districts().indexOf(districtControl.value) >= 0;
      if (!validDistrict) {
        showToast("पहले उपलब्ध MP district चुनें।");
      } else {
        var cartForLocality = getCustomerCart();
        cartForLocality.locality = { district: districtControl.value, block: blockControl ? blockControl.value : "", subdistrict: subdistrictControl ? subdistrictControl.value : "" };
        cartForLocality.locality_saved = true;
        cartForLocality.review_ready = false;
        saveCustomerCart();
        renderWorkspace();
        decorateCatalogueProductImages();
        showToast("केवल क्षेत्र preference इस session में सहेजी गई; serviceability सत्यापित नहीं।");
      }
    } else if (key === "cart-review-open") {
      var cartForReview = getCustomerCart();
      if (!cartForReview.items.length) {
        showToast("Review से पहले कम-से-कम एक product reference जोड़ें।");
      } else {
        cartForReview.review_ready = true;
        saveCustomerCart();
        renderWorkspace();
        decorateCatalogueProductImages();
        showToast("DEMO ORDER PREVIEW तैयार · NOT SUBMITTED.");
      }
    } else if (key === "cart-review-reset") {
      getCustomerCart().review_ready = false;
      saveCustomerCart();
      renderWorkspace();
        decorateCatalogueProductImages();
      showToast("Checkout review preview बंद हुआ; cart references सुरक्षित हैं।");
    } else if (key === "cart-handoff-shared-journey") {
      var sharedHandoff = attachCustomerCartToSharedJourney();
      if (sharedHandoff.ok) {
        renderWorkspace();
        decorateCatalogueProductImages();
        showToast(sharedHandoff.message);
        location.hash = "#/workspace/customer/orders";
      } else showToast(sharedHandoff.message);
    } else if (key === "image-preview") {
      var sku = btn.getAttribute("data-sku");
      var asset = state.images.find(function (x) { return x.sku === sku; });
      if (asset) showImage(asset);
    } else if (key === "v26-image-preview") {
      var v26Sku = btn.getAttribute("data-sku");
      var v26Asset = state.v26Images.find(function (x) { return x.sku === v26Sku; });
      if (v26Asset) showV26Image(v26Asset);
    } else if (key === "legacy-image-preview") {
      var legacySku = btn.getAttribute("data-sku");
      var legacyAsset = state.legacyImages.find(function (x) { return x.sku === legacySku; });
      if (legacyAsset) showLegacyImage(legacyAsset);
    } else if (key === "legacy-load-more") {
      state.legacyVisibleCount += 48;
      renderLegacyGallery();
    } else if (key === "go-home") {
      location.hash = "#/";
    } else if (key === "training-step") {
      btn.textContent = btn.textContent.indexOf("✓") >= 0 ? "जाँचें" : "✓ देखा";
      showToast("यह केवल इस browser session का training preview है।");
    } else if (key.indexOf("xj-") === 0) {
      var journeyFeedback = "";
      if (key === "xj-start") {
        var productSelect = document.getElementById("gs-cross-role-product");
        var productId = btn.getAttribute("data-gs-product-id") || (productSelect && productSelect.value) || "";
        var createdJourney = startCrossRoleJourney(productId);
        if (!createdJourney) {
          journeyFeedback = "चुना गया record उपलब्ध नहीं है या product reference नहीं है।";
        } else {
          journeyFeedback = "DEMO basket में catalogue reference जुड़ा। अब Producer workspace में draft preview आगे बढ़ाएँ।";
          if (hashPath().indexOf("workspace/") !== 0) {
            showToast(journeyFeedback);
            location.hash = "#/workspace/customer/overview";
            return;
          }
        }
      } else if (key === "xj-customer-cancel-preview" || key === "xj-customer-return-preview" || key === "xj-customer-support-preview") {
        var sharedSupportTopic = document.getElementById("gs-customer-support-topic");
        var customerLifecycleFeedback = recordCustomerLifecyclePreview(key, sharedSupportTopic && sharedSupportTopic.value);
        showToast(customerLifecycleFeedback);
        renderWorkspace();
      } else if (key === "xj-reset") {
        getCrossRoleJourney();
        state.crossRoleJourney = null;
        state.crossRoleJourneyLoaded = true;
        persistCrossRoleJourney();
        journeyFeedback = "केवल session demo journey reset हुई; कोई वास्तविक record प्रभावित नहीं हुआ।";
      } else if (key === "xj-franchise-save") {
        var franchiseSaveResult = saveSharedFranchiseRequestFromForm();
        journeyFeedback = franchiseSaveResult.message;
      } else if (key === "xj-franchise-territory") {
        journeyFeedback = recordSharedFranchiseReview();
      } else if (key === "xj-partner-pickup" || key === "xj-partner-handover" || key === "xj-partner-proof" || key === "xj-partner-exception" || key === "xj-partner-exception-resolve") {
        journeyFeedback = updateSharedPartnerExecution(key);
      } else {
        journeyFeedback = advanceCrossRoleJourney(key);
      }
      renderWorkspace();
      showToast(journeyFeedback);
    } else if (key.indexOf("ws-") === 0) {
      var role=btn.getAttribute("data-role")||"customer", id=btn.getAttribute("data-role-id")||"", demo=getRoleDemo()[role], note="Session preview updated.";
      function findRow(list,record){return (list||[]).find(function(x){return x.id===record;});}
      if(key==="ws-save-item"){var sel=document.getElementById("gs-customer-save-select"),sku=sel&&sel.value;if(sku&&demo.saved.indexOf(sku)<0)demo.saved.push(sku);roleDemoLog(role,sku||"NONE","SAVED_REFERENCE_PREVIEW");note="Reference wishlist में session-only जोड़ा गया।";}
      else if(key==="ws-remove-item"){demo.saved=demo.saved.filter(function(x){return x!==id;});roleDemoLog(role,id,"REMOVED_FROM_SESSION_WISHLIST");note="Reference wishlist से हटाया गया।";}
      else if(key==="ws-area-save"){var ds=document.querySelector('[data-role-district="'+role+'"]'),chosen=ds?ds.value:selectedDistrict(),scope=ds?ds.closest("[data-gs-mp-scope]"):null,block=scope&&scope.querySelector('[data-gs-mp-child="blocks"]'),subdistrict=scope&&scope.querySelector('[data-gs-mp-child="subdistricts"]');if(role==="customer")demo.area={district:chosen,block:block?block.value:"",subdistrict:subdistrict?subdistrict.value:"",status:"PREFERENCE_SAVED_IN_SESSION"};if(role==="producer")demo.profile={...demo.profile,district:chosen,block:block?block.value:"",subdistrict:subdistrict?subdistrict.value:""};if(role==="seller")demo.serviceArea={district:chosen,block:block?block.value:"",subdistrict:subdistrict?subdistrict.value:"",status:"PREFERENCE_SAVED_IN_SESSION"};if(role==="partner"){var srv=document.getElementById("gs-partner-service"),capacityNode=document.getElementById("gs-partner-capacity");demo.coverage={district:chosen,block:block?block.value:"",subdistrict:subdistrict?subdistrict.value:"",service:srv?srv.value:"COLLECTION_PREVIEW",capacity:capacityNode?capacityNode.value:"INTEREST_ONLY_PREVIEW",status:"REQUEST_PREVIEW_ONLY"};var sharedPartnerJourney=getCrossRoleJourney();if(sharedPartnerJourney){var sharedExecution=ensurePartnerExecution(sharedPartnerJourney);sharedExecution.coverage={district:chosen,block:block?block.value:"",subdistrict:subdistrict?subdistrict.value:"",service:srv?srv.value:"COLLECTION_PREVIEW",capacity:capacityNode?capacityNode.value:"INTEREST_ONLY_PREVIEW",status:"PROPOSED_COVERAGE_ONLY"};addCrossRoleJourneyEvent(sharedPartnerJourney,"PARTNER_WORKSPACE","PARTNER_COVERAGE_PROPOSAL_SAVED","PROPOSED_COVERAGE_ONLY","Proposed scope: "+chosen+"; capability and capacity are unverified; no serviceability or territory assignment.");}}roleDemoLog(role,chosen,"AREA_PREFERENCE_PREVIEW");note="क्षेत्र preference सहेजी गई; serviceability प्रमाणित नहीं।";}
      else if(key==="ws-support-preview"){var topic=document.getElementById("gs-customer-support-topic"),ref=document.getElementById("gs-customer-support-reference"),ticket={id:"DEMO-SUPPORT-"+String(demo.support.length+1).padStart(3,"0"),topic:topic?topic.value:"General",reference:ref?ref.value:""};demo.support.unshift(ticket);roleDemoLog(role,ticket.id,"SUPPORT_PREVIEW_CREATED");note="Support preview बना; server ticket नहीं।";}
      else if(key==="ws-shared-draft-search"){var searchNode=document.getElementById("gs-producer-source-search");state.producerSourceQuery=String(searchNode&&searchNode.value||"").trim().slice(0,120);state.producerSourceLimit=48;note="पूरा catalogue search किया गया: "+state.producerSourceQuery+".";}else if(key==="ws-shared-draft-search-reset"){state.producerSourceQuery="";state.producerSourceLimit=48;note="पूरा catalogue source picker reset किया गया।";}else if(key==="ws-shared-draft-more"){state.producerSourceLimit=Math.min(240,(Number(state.producerSourceLimit)||48)+48);note="अगले source references दिखाए जा रहे हैं।";}else if(key==="ws-shared-draft-create"){var sourceNode=document.getElementById("gs-producer-source-reference"),sourceId=sourceNode&&sourceNode.value;var sharedDraftCreated=createOrOpenSharedProductDraft(sourceId);note=sharedDraftCreated.message;}
      else if(key==="ws-shared-draft-open"||key==="ws-shared-draft-review-open"){state.activeProductDraftId=btn.getAttribute("data-draft-id")||id;note="Shared draft "+state.activeProductDraftId+" इसी stable ID से खोला गया।";}
      else if(key==="ws-shared-draft-save"){var producerEditor=btn.closest('[data-testid="producer-shared-draft-editor"]'),producerDraftId=producerEditor&&producerEditor.getAttribute("data-draft-id")||btn.getAttribute("data-draft-id")||id;var savedSharedDraft=updateSharedProductDraftFromForm(producerDraftId,producerEditor);note=savedSharedDraft.message;}
      else if(key==="ws-shared-draft-request-evidence"||key==="ws-shared-draft-review"){var sharedDraftReview=updateSharedProductDraftSellerReview(btn.getAttribute("data-draft-id")||id,key==="ws-shared-draft-request-evidence"?"request-evidence":"review");note=sharedDraftReview.message;}
      else if(key==="ws-product-create"){var nm=btn.getAttribute("data-name-input"),input=nm?document.getElementById(nm):null,rec="DEMO-"+role.toUpperCase()+"-DRAFT-"+String(demo.products.length+1).padStart(3,"0");demo.products.unshift({id:rec,name:(input&&input.value.trim())||(role==="seller"?"Seller product draft example":"Producer product draft example"),status:"DRAFT_PREVIEW"});roleDemoLog(role,rec,"PRODUCT_DRAFT_CREATED_IN_SESSION");note="Product draft केवल इस session में बनाया गया।";}
      else if(key==="ws-toggle-check"){demo.checks[id]=!demo.checks[id];roleDemoLog(role,id,demo.checks[id]?"CHECKED_IN_DEMO":"REOPENED_IN_DEMO");note="Checklist state session में बदली गई; approval नहीं।";}
      else if(key==="ws-stock-up"||key==="ws-stock-down"){var stock=findRow(demo.inventory,id);if(stock){stock.available=Math.max(0,stock.available+(key==="ws-stock-up"?1:-1));roleDemoLog(role,id,key==="ws-stock-up"?"AVAILABLE_PLUS_ONE_PREVIEW":"AVAILABLE_MINUS_ONE_PREVIEW");}note="Synthetic inventory quantity बदली गई; live stock नहीं।";}
      else if(key==="ws-order-next"||key==="ws-order-exception"){var order=findRow(demo.orders,id);if(order){order.status=key==="ws-order-exception"?"EXCEPTION_PREVIEW":order.status==="SELLER_REVIEW_PREVIEW"?"PACKING_PREVIEW":order.status==="PACKING_PREVIEW"?"HANDOVER_PREVIEW":"DISPATCH_PREVIEW";roleDemoLog(role,id,order.status);}note="Synthetic order scenario update हुआ; real customer order नहीं।";}
      else if(key==="ws-task-next"||key==="ws-task-exception"){var task=findRow(demo.tasks,id);if(task){task.status=key==="ws-task-exception"?"EXCEPTION_PREVIEW":task.status==="QUEUED_PREVIEW"?"ASSIGNED_PREVIEW":task.status==="ASSIGNED_PREVIEW"?"IN_PROGRESS_PREVIEW":task.status==="IN_PROGRESS_PREVIEW"?"HANDOVER_PREVIEW":"COMPLETED_PREVIEW";roleDemoLog(role,id,task.status);}note="Synthetic task lifecycle आगे बढ़ा।";}
      else if(key==="ws-delivery-proof"){var delivery=findRow(demo.deliveries,id);if(delivery){delivery.proof=!delivery.proof;delivery.status=delivery.proof?"HANDOVER_CHECKLIST_REVIEWED_PREVIEW":"READY_FOR_HANDOVER_PREVIEW";roleDemoLog(role,id,delivery.status);}note="Handover checklist बदली; parcel deliver नहीं हुआ।";}
      else if(key==="ws-territory-save"){var dsel=document.querySelector('[data-role-district="franchise"]'),cap=document.getElementById("gs-franchise-capacity"),scope=dsel?dsel.closest("[data-gs-mp-scope]"):null,block=scope&&scope.querySelector('[data-gs-mp-child="blocks"]'),subdistrict=scope&&scope.querySelector('[data-gs-mp-child="subdistricts"]');demo.territory={district:dsel?dsel.value:selectedDistrict(),block:block?block.value:"",subdistrict:subdistrict?subdistrict.value:"",capacity:cap?cap.value:"",status:"TERRITORY_REQUEST_PREVIEW"};roleDemoLog(role,demo.territory.district,"TERRITORY_REQUEST_PREVIEW_ONLY");var activeFranchiseJourney=getCrossRoleJourney();if(activeFranchiseJourney){var sharedRequestResult=saveSharedFranchiseRequestFromForm();note=sharedRequestResult.message;}else note="Territory request preview बना; कोई real territory ID या assignment नहीं।";}
      else if(key==="ws-role-demo-reset"){
        state.roleDemo[role]=createRoleDemoDefaults()[role];
        note="इस भूमिका का independent synthetic demo reset हुआ। Shared journey और customer cart सुरक्षित रहे।";
      }
      else if(key==="ws-profile-save"){
        var producerName=document.getElementById("gs-producer-public-name"),producerKind=document.getElementById("gs-producer-kind"),producerSummary=document.getElementById("gs-producer-summary"),producerDistrict=document.querySelector('[data-role-district="producer"]'),producerScope=producerDistrict?producerDistrict.closest('[data-gs-mp-scope]'):null,producerBlock=producerScope&&producerScope.querySelector('[data-gs-mp-child="blocks"]'),producerSubdistrict=producerScope&&producerScope.querySelector('[data-gs-mp-child="subdistricts"]');
        demo.profile={name:producerName?producerName.value.trim():"",kind:producerKind?producerKind.value:"",district:producerDistrict?producerDistrict.value:selectedDistrict(),block:producerBlock?producerBlock.value:"",subdistrict:producerSubdistrict?producerSubdistrict.value:"",summary:producerSummary?producerSummary.value.trim():"",status:"DRAFT_SAVED_IN_SESSION",public_consent:"NOT_CAPTURED",identity_status:"NOT_VERIFIED",publication_status:"NOT_PUBLISHED"};
        roleDemoLog(role,"PROFILE","LOCAL_PROFILE_DRAFT_SAVED_NOT_PUBLISHED");note="Local Producer profile draft सहेजा गया। Public consent, verification या publication नहीं हुई。";
      }
      else if(key==="ws-seller-profile-save"){
        var sellerName=document.getElementById("gs-seller-public-name"),sellerKind=document.getElementById("gs-seller-kind"),sellerSummary=document.getElementById("gs-seller-summary");
        demo.profile={name:sellerName?sellerName.value.trim():"",kind:sellerKind?sellerKind.value:"",district:demo.serviceArea.district||selectedDistrict(),summary:sellerSummary?sellerSummary.value.trim():"",status:"DRAFT_SAVED_IN_SESSION",public_consent:"NOT_CAPTURED",identity_status:"NOT_VERIFIED",publication_status:"NOT_PUBLISHED"};
        roleDemoLog(role,"PROFILE","LOCAL_PROFILE_DRAFT_SAVED_NOT_PUBLISHED");note="Local Seller profile draft सहेजा गया। Public consent, verification या publication नहीं हुई।";
      }
      renderWorkspace();showToast(note);
    } else if (key.indexOf("ops-") === 0) {
      if (["ops-shared-evidence", "ops-shared-hold", "ops-shared-review"].indexOf(key) >= 0) {
        var sharedOpsFeedback = recordSharedOpsDisposition(key);
        renderWorkspace();
        showToast(sharedOpsFeedback);
        return;
      }
      if (key.indexOf("ops-review-") === 0) {
        runStagingReviewAction(btn,key);
        return;
      }
      var demo = getOpsDemo();
      var recordId = btn.getAttribute("data-ops-id") || "";
      var feedback = "Preview action दर्ज हुआ।";
      function setStatus(list,id,status) { var row=list.find(function(x){return x.id===id;}); if(row) row.status=status; }
      if (key === "ops-verification-needs-info") { setStatus(demo.applicants,recordId,"NEEDS_INFORMATION"); opsLog("verification",recordId,"NEEDS_INFORMATION · demo only"); feedback="जानकारी माँगने की स्थिति demo में दिखाई गई।"; }
      else if (key === "ops-verification-reviewed") { setStatus(demo.applicants,recordId,"REVIEWED_IN_DEMO"); opsLog("verification",recordId,"REVIEWED_IN_DEMO · not approved"); feedback="Checklist reviewed · कोई seller approval नहीं हुआ।"; }
      else if (key === "ops-verification-hold") { setStatus(demo.applicants,recordId,"ON_HOLD_PREVIEW"); opsLog("verification",recordId,"ON_HOLD_PREVIEW"); feedback="Record को demo hold पर रखा गया।"; }
      else if (key === "ops-catalogue-evidence") { demo.catalogueReview[recordId]="EVIDENCE_REQUESTED_PREVIEW"; opsLog("catalogue",recordId,"EVIDENCE_REQUESTED_PREVIEW"); feedback="Source evidence request preview दर्ज हुआ।"; }
      else if (key === "ops-catalogue-hold") { demo.catalogueReview[recordId]="HOLD_PREVIEW"; opsLog("catalogue",recordId,"HOLD_PREVIEW"); feedback="Reference को demo review hold पर रखा गया।"; }
      else if (key === "ops-catalogue-next") { demo.catalogueOffset=Math.min(demo.catalogueOffset+24,Math.max(0,(state.catalogue?.records?.length||0)-1)); opsLog("catalogue","PAGE","NEXT_PAGE_PREVIEW"); }
      else if (key === "ops-catalogue-prev") { demo.catalogueOffset=Math.max(0,demo.catalogueOffset-24); opsLog("catalogue","PAGE","PREVIOUS_PAGE_PREVIEW"); }
      else if (key === "ops-order-next") { var order=demo.orders.find(function(x){return x.id===recordId;}); if(order){order.status=order.next; order.next=order.status==="PACKING_PREVIEW"?"HANDOVER_PREVIEW":order.status==="HANDOVER_PREVIEW"?"DISPATCH_PREVIEW":"DISPATCH_PREVIEW";} opsLog("orders",recordId,"NEXT_ORDER_STAGE_PREVIEW"); feedback="Synthetic order scenario अगले चरण में बढ़ा।"; }
      else if (key === "ops-order-exception") { setStatus(demo.orders,recordId,"EXCEPTION_PREVIEW"); opsLog("orders",recordId,"EXCEPTION_PREVIEW"); feedback="Exception path demo में खोला गया।"; }
      else if (key === "ops-task-assign") { setStatus(demo.tasks,recordId,"ASSIGNED_PREVIEW"); opsLog("logistics",recordId,"ASSIGNED_PREVIEW"); feedback="Task assignment केवल preview में हुआ।"; }
      else if (key === "ops-task-handover") { setStatus(demo.tasks,recordId,"HANDOVER_PREVIEW"); opsLog("logistics",recordId,"HANDOVER_PREVIEW"); feedback="Handover केवल preview में दिखाया गया।"; }
      else if (key === "ops-task-exception") { setStatus(demo.tasks,recordId,"EXCEPTION_PREVIEW"); opsLog("logistics",recordId,"EXCEPTION_PREVIEW"); feedback="Delivery exception preview दर्ज हुआ।"; }
      else if (key === "ops-finance-reviewed") { demo.financeReview[recordId]="Checklist reviewed in demo · no amount, payment or payout"; opsLog("finance",recordId,"CHECKLIST_REVIEWED_DEMO"); feedback="Finance checklist review दर्ज हुआ; कोई रकम/settlement नहीं।"; }
      else if (key === "ops-partner-needs-info") { setStatus(demo.partners,recordId,"EVIDENCE_PENDING"); opsLog("partners",recordId,"EVIDENCE_PENDING"); feedback="Partner evidence pending स्थिति दिखाई गई।"; }
      else if (key === "ops-partner-reviewed") { setStatus(demo.partners,recordId,"CAPABILITY_REVIEWED_DEMO"); opsLog("partners",recordId,"CAPABILITY_REVIEWED_DEMO · no territory assignment"); feedback="Capability review preview दर्ज हुआ; territory नहीं मिला।"; }
      else if (key === "ops-ai-keep") { setStatus(demo.suggestions,recordId,"KEPT_FOR_HUMAN_REVIEW"); opsLog("ai",recordId,"KEPT_FOR_HUMAN_REVIEW"); feedback="Suggestion human review queue में रखी गई।"; }
      else if (key === "ops-ai-dismiss") { setStatus(demo.suggestions,recordId,"DISMISSED_IN_DEMO"); opsLog("ai",recordId,"DISMISSED_IN_DEMO"); feedback="Suggestion demo में dismiss हुई; कोई underlying record नहीं बदला।"; }
      else if (key === "ops-audit-clear") { demo.events=[]; feedback="Session demo audit log साफ़ किया गया।"; }
      else if (key === "ops-demo-reset") { state.opsDemo=null; feedback="Operations का independent synthetic queue reset हुआ। DEMO-JOURNEY-001 और Customer cart सुरक्षित रहे।"; }
      renderWorkspace();
      showToast(feedback);
    }
  });
  document.addEventListener("submit", function (event) {
    var form = event.target.closest("form[data-gs-form]");
    if (!form) return;
    event.preventDefault();
    var result = form.querySelector(".gs-form-result");
    if (result) result.innerHTML = '<div class="gs-form-note" style="margin-top:12px"><b>✓ Preview तैयार।</b> फ़ील्ड और विकल्प UI में जाँचे गए। कोई जानकारी server पर नहीं भेजी गई और कोई वास्तविक आवेदन / पता / listing नहीं बनी।</div>';
    showToast("डेमो फ़ॉर्म पूरा हुआ · server पर कुछ जमा नहीं हुआ।");
  });
  document.addEventListener("input", function (event) {
    if (event.target.matches("[data-gs-mp-master-search]")) {
      var districtQuery = event.target.value.toLocaleLowerCase().trim();
      document.querySelectorAll("[data-gs-mp-master-row]").forEach(function (row) {
        row.hidden = row.getAttribute("data-search").indexOf(districtQuery) < 0;
      });
    }
    if (event.target.matches("[data-gs-image-search]")) {
      var q = event.target.value.toLowerCase();
      document.querySelectorAll("[data-gs-image-card]").forEach(function (item) {
        item.hidden = item.getAttribute("data-search").indexOf(q) < 0;
      });
    }
    if (event.target.matches("[data-gs-legacy-search]")) {
      state.legacyVisibleCount = 48;
      renderLegacyGallery();
    }
    if (event.target.matches("[data-gs-table-search]")) {
      var q2 = event.target.value.toLowerCase();
      document.querySelectorAll(".gs-table tbody tr").forEach(function (row) {
        row.hidden = row.innerText.toLowerCase().indexOf(q2) < 0;
      });
    }
    if (event.target.matches("[data-gs-ops-search]")) {
      var oq = event.target.value.toLowerCase();
      document.querySelectorAll(".gs-ops-record").forEach(function (row) {
        row.hidden = row.getAttribute("data-search").indexOf(oq) < 0;
      });
    }
  });
  document.addEventListener("change", function (event) {
    if (event.target.matches("[data-gs-mp-district]")) {
      var scope = event.target.closest("[data-gs-mp-scope]") || event.target.closest("form[data-gs-registration]") || document;
      refreshMpDependentSelectors(scope, event.target.name);
    }
    if (event.target.matches("[data-gs-mp-master-district]")) {
      var masterDetail = document.querySelector("[data-gs-mp-master-detail]");
      if (masterDetail) masterDetail.innerHTML = mpMasterDetail(event.target.value);
    }
    if (event.target.matches("[data-gs-image-filter]")) {
      var v = event.target.value;
      document.querySelectorAll("[data-gs-image-card]").forEach(function (item) {
        item.hidden = v !== "all" && item.getAttribute("data-group") !== v;
      });
    }
    if (event.target.matches("[data-gs-legacy-division], [data-gs-legacy-qa]")) {
      state.legacyVisibleCount = 48;
      renderLegacyGallery();
    }
    if (event.target.matches("[data-gs-catalogue-division]")) {
      var division = event.target.value;
      document.querySelectorAll("[data-division].gs-ops-record").forEach(function (row) {
        row.hidden = division !== "all" && row.getAttribute("data-division") !== division;
      });
    }
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      var mr = document.getElementById("modal-root");
      if (mr) mr.innerHTML = "";
    }
  });

  window.addEventListener("hashchange", scheduleRender);
  if (root) {
    var observer = new MutationObserver(scheduleRender);
    observer.observe(root, { childList: true });
  }
  Promise.all([
    catalogueReady.then(function (catalogue) { if (!catalogue) throw new Error("catalogue unavailable"); return catalogue; }),
    fetch("./image-review-manifest.json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("image manifest " + r.status); return r.json(); }).catch(function (error) { console.warn("Image review manifest unavailable:", error); return { assets: [], __unavailable: true }; }),
    fetch("./legacy-hosted-image-manifest.json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("legacy image manifest " + r.status); return r.json(); }).catch(function (error) { console.warn("Legacy image manifest unavailable:", error); return { assets: [], __unavailable: true }; }),
    fetch("./mp-administrative-master-v1.json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("MP administrative master " + r.status); return r.json(); }).catch(function (error) { console.warn("MP administrative master unavailable:", error); return null; }),
    fetch("./catalogue-image-index-v1.json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("catalogue image index " + r.status); return r.json(); }).catch(function (error) { console.warn("Catalogue image index unavailable:", error); return null; }),
    fetch("./v26-image-candidates.json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("V2.6 image candidate manifest " + r.status); return r.json(); }).catch(function (error) { console.warn("V2.6 image candidate manifest unavailable:", error); return null; }),
    fetch("./product-media-manifest-v1.json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("Neon product media manifest " + r.status); return r.json(); }).catch(function (error) { console.warn("Neon product media manifest unavailable:", error); return null; }),
    fetch("./product-image-manifest-v2.json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("Exact-SKU product image manifest " + r.status); return r.json(); }).catch(function (error) { console.warn("Exact-SKU product image manifest unavailable:", error); return null; })
  ]).then(function (data) {
    state.catalogue = data[0];
    state.dataWarnings = [];
    if (data[1].__unavailable) state.dataWarnings.push("Image review manifest");
    if (data[2].__unavailable) state.dataWarnings.push("Legacy image archive");
    if (!data[3]) state.dataWarnings.push("MP administrative master");
    if (!data[4]) state.dataWarnings.push("Catalogue image index");
    if (!data[5]) state.dataWarnings.push("V2.6 candidate manifest");
    state.mediaManifest = data[6] && data[6].schema_version === "gramsetu-product-media-manifest/1.0" && Array.isArray(data[6].records) ? data[6] : null;
    if (!state.mediaManifest) state.dataWarnings.push("Neon product media manifest");
    state.productImageManifest = data[7] && data[7].schema_version === "gramsetu-product-image-manifest/2.0" && Array.isArray(data[7].records) ? data[7] : null;
    if (!state.productImageManifest) state.dataWarnings.push("Exact-SKU product image manifest");
    state.productImageBySku = Object.fromEntries((state.productImageManifest && state.productImageManifest.records || []).map(function (x) { return [String(x.product_id), x]; }));
    state.images = Array.isArray(data[1].assets) ? data[1].assets : [];
    state.legacyImages = Array.isArray(data[2].assets) ? data[2].assets : [];
    state.mpMaster = data[3] && data[3].schema_version === "gramsetu-mp-administrative-master/1.0" ? data[3] : null;
    state.catalogueImageIndex = data[4] && data[4].schema_version === "gramsetu-catalogue-image-index/1.0" && data[4].version === "2.7.0" && Array.isArray(data[4].records) ? data[4] : null;
    var v26Data = data[5] && Array.isArray(data[5].assets) ? data[5] : null;
    state.v26Images = v26Data ? v26Data.assets : [];
    state.v26AggregationExceptions = v26Data && Array.isArray(v26Data.aggregation_exceptions) ? v26Data.aggregation_exceptions : [];
    state.catalogueImageBySku = Object.fromEntries((state.catalogueImageIndex && Array.isArray(state.catalogueImageIndex.records) ? state.catalogueImageIndex.records : []).map(function (x) { return [String(x.id), x]; }));
    if (state.mediaManifest) state.mediaManifest.records.forEach(function (media) {
      if (!media || !media.product_id || !media.image || media.image.provenance !== "AI_GENERATED_CONCEPT" || !media.image.url) return;
      var id = String(media.product_id);
      var record = state.catalogueImageBySku[id] || { id: id, name: media.product_name || id, name_hi: media.name_hi || media.product_name || id, sources: [] };
      record.sources = Array.isArray(record.sources) ? record.sources.slice() : [];
      record.sources.unshift({ kind: "GENERATED_CONCEPT", src: media.image.url, source_sku: id });
      record.image_type = "NEON_GENERATED_CONCEPT";
      record.name_hi = media.name_hi || record.name_hi;
      state.catalogueImageBySku[id] = record;
    });
    setMpAdministrativeMaster(state.mpMaster);
    state.legacyImageBySku = Object.fromEntries(state.legacyImages.filter(function (x) { return x.catalogue_match; }).map(function (x) { return [x.sku, x]; }));
    state.catalogueSource = "STATIC_GITHUB";

    // The normal public site remains on the static GitHub catalogue. Only the
    // trusted staging Preview may overlay it with the read-only Neon discovery
    // projection. Any error or incomplete page set fails back to the static file.
    if (legacyStagingEnabled()) {
      listPublicDiscoveryCatalogue().then(function (databaseRows) {
        var sourceById = new Map((state.catalogue.records || []).map(function (record) {
          return [String(record.id), record];
        }));
        var databaseIds = new Set();
        var mergedRecords = databaseRows.map(function (databaseRecord) {
          var id = String(databaseRecord.source_record_id || "");
          var sourceRecord = sourceById.get(id);
          if (!id || !sourceRecord || databaseIds.has(id)) {
            throw new Error("NEON_DISCOVERY_SOURCE_CROSSWALK_MISMATCH");
          }
          databaseIds.add(id);
          var merged = Object.assign({}, sourceRecord, {
            name: databaseRecord.source_name || sourceRecord.name,
            name_hi: databaseRecord.source_name_hi || sourceRecord.name_hi,
            category: databaseRecord.source_category_label || sourceRecord.category,
            category_group: databaseRecord.category_group || sourceRecord.category_group,
            district: databaseRecord.district_reference || sourceRecord.district,
            description: databaseRecord.source_description || sourceRecord.description,
            description_hi: databaseRecord.source_description_hi || sourceRecord.description_hi,
            description_status: databaseRecord.description_status || sourceRecord.description_status,
            seller_verified: false,
            listing_status: databaseRecord.listing_state,
            price_status: databaseRecord.price_state,
            database_discovery: {
              state: databaseRecord.product_state,
              seller_verification: databaseRecord.seller_verification_state,
              listing: databaseRecord.listing_state,
              price: databaseRecord.price_state,
              inventory: databaseRecord.inventory_state,
              orderability: databaseRecord.orderability_state,
              media_review: databaseRecord.media_review_state,
              source_version: databaseRecord.seed_source_version
            }
          });
          return merged;
        });
        if (mergedRecords.length !== 1196 || databaseIds.size !== 1196) {
          throw new Error("NEON_DISCOVERY_SOURCE_SET_INCOMPLETE");
        }
        var categoryCounts = Object.create(null);
        mergedRecords.forEach(function (record) {
          var group = String(record.category_group || "uncategorised");
          categoryCounts[group] = (categoryCounts[group] || 0) + 1;
        });
        state.catalogue = Object.assign({}, state.catalogue, {
          record_count: mergedRecords.length,
          records: mergedRecords,
          summary: Object.assign({}, state.catalogue.summary || {}, {
            total_catalogue_records: mergedRecords.length,
            category_group_counts: categoryCounts,
            source_of_truth: "NEON_DEVELOPMENT_PUBLIC_DISCOVERY_VIEW",
            orderable_records: 0
          })
        });
        state.catalogueSource = "NEON_DEV_PUBLIC_DISCOVERY";
        scheduleRender();
      }).catch(function (error) {
        console.warn("Neon discovery overlay unavailable; static catalogue retained:", error);
        state.catalogueSource = "STATIC_GITHUB_FALLBACK";
        state.dataWarnings.push("Neon development discovery read unavailable; static catalogue fallback is active.");
        scheduleRender();
      });
    }
    scheduleRender();
  }).catch(function (error) {
    console.error("GramSetu experience data:", error);
    showToast("कुछ demo data अभी लोड नहीं हुआ।");
  });
  scheduleRender();
})();

// GRAMSETU_CANONICAL_RESUME_CHECKPOINT_2026-12-14
// PR14 compact marketplace and PR15 image-integrity releases are merged and live. See RESUME-HANDOFF.md and ../PROJECT-MASTER-CONTINUITY.md for the canonical resume state.
