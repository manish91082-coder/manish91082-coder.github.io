import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

const flag = "gs_cod_shift";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const money = new Intl.NumberFormat("hi-IN", { style:"currency", currency:"INR" });
const dateTime = new Intl.DateTimeFormat("hi-IN", {timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"});
const rpc = (name,args) => callFixtureRpc(flag,"__cod_shift_fixture__",name,args);
const amount = minor => money.format(minor / 100);

export function codShiftFixtureEnabled(role, tab) {
  return fixtureEnabled(flag) && ((role === "partner" && tab === "tasks") || (role === "ops" && tab === "finance"));
}

function validPreview(data) {
  return ["expected_minor","recorded_minor","receipt_count","discrepant_receipts"].every(
    key => Number.isSafeInteger(data?.[key]) && data[key] >= 0
  ) && data.discrepant_receipts <= data.receipt_count;
}

function minorUnits(value) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return NaN;
  const [rupees,paise = ""] = value.split(".");
  return Number(rupees) * 100 + Number(paise.padEnd(2,"0"));
}

export function mountCodShiftFixture(panel, role) {
  const operator = role === "partner";
  panel.innerHTML = '<h3>परीक्षण COD शिफ्ट की नकद वसूली</h3>' +
    '<p>इसमें शिफ्ट की दर्ज वसूली दिखती है। केंद्र को नकद सौंपने और निपटान का हिसाब अलग है।</p>' +
    (operator ? '<form data-cod-shift-preview>' +
      '<label>डिलीवरी पार्टनर कोड <input name="partner" required maxlength="36"></label>' +
      '<label>शिफ्ट शुरू (भारत का समय) <input name="starts" type="datetime-local" step="1" required></label>' +
      '<label>शिफ्ट खत्म (भारत का समय) <input name="ends" type="datetime-local" step="1" required></label>' +
      '<button type="submit" class="gs-action">दर्ज रसीदों का हिसाब देखें</button></form>' : "") +
    '<form data-cod-shift-lookup><label>बंद शिफ्ट कोड <input name="shift" required maxlength="36"></label>' +
    '<button type="submit" class="gs-action">बंद शिफ्ट देखें</button></form>' +
    '<p role="status"></p><dl data-cod-shift-totals></dl>' +
    (operator ? '<form data-cod-shift-close hidden><label>गिना हुआ नकद (₹) <input name="counted" inputmode="decimal" maxlength="17" required></label>' +
      '<label>अंतर का कारण <input name="reason" maxlength="240"></label>' +
      '<label><input type="checkbox" name="confirm" required> मैंने रसीदों और गिने हुए नकद की पुष्टि की।</label>' +
      '<button type="submit" class="gs-action">शिफ्ट बंद करें</button></form>' : "");

  const status = panel.querySelector("[role=status]");
  const totals = panel.querySelector("[data-cod-shift-totals]");
  const lookup = panel.querySelector("[data-cod-shift-lookup]");
  const previewForm = panel.querySelector("[data-cod-shift-preview]");
  const close = panel.querySelector("[data-cod-shift-close]");
  let revision = 0;
  let snapshot = null;
  let retry = null;

  function clear() {
    snapshot = null;
    retry = null;
    totals.replaceChildren();
    if (close) {
      close.hidden = true;
      close.reset();
    }
  }

  function show(data) {
    const fields = [
      ["दर्ज रसीदें",data.receipt_count],["रसीदों की अपेक्षित रकम",amount(data.expected_minor)],
      ["रसीदों में दर्ज नकद",amount(data.recorded_minor)],["अंतर वाली रसीदें",data.discrepant_receipts]
    ];
    if (data.id) fields.push(["बंद शिफ्ट कोड",data.id],["डिलीवरी पार्टनर",data.partner_id],
      ["शिफ्ट की अवधि (भारत का समय)",dateTime.formatRange(new Date(data.starts_at),new Date(data.ends_at))],
      ["गिना हुआ नकद",amount(data.counted_minor)],
      ["अपेक्षित रकम से अंतर",amount(data.difference_minor)],
      ["अंतर का कारण",data.reason || "दर्ज नहीं"],["ज़िम्मेदार ऑपरेटर कोड",data.closed_by]);
    totals.replaceChildren();
    for (const [label,value] of fields) {
      const term = document.createElement("dt");
      const detail = document.createElement("dd");
      term.textContent = label;
      detail.textContent = value;
      totals.append(term,detail);
    }
  }

  async function showClosed(id, version) {
    const data = await rpc("read_sandbox_cod_shift",{p_shift_id:id});
    if (!panel.isConnected || version !== revision) return;
    if (!data) {
      status.textContent = "इस खाते को बंद शिफ्ट उपलब्ध नहीं है।";
      return;
    }
    if (!validPreview(data) || data.id !== id || !uuid.test(data.closed_by) || !uuid.test(data.partner_id) ||
        !(Date.parse(data.starts_at) < Date.parse(data.ends_at)) || typeof data.review_required !== "boolean" ||
        !Number.isSafeInteger(data.counted_minor) || data.counted_minor < 0 ||
        data.difference_minor !== data.counted_minor - data.expected_minor ||
        (data.reason !== null && typeof data.reason !== "string")) throw new Error("Invalid shift close");
    show(data);
    status.textContent = data.review_required
      ? "शिफ्ट बंद है। नकद के अंतर की समीक्षा बाकी है।" : "शिफ्ट बंद है। दर्ज वसूली का हिसाब मिला।";
  }

  lookup.addEventListener("input",() => { revision++; clear(); status.textContent = ""; });
  lookup.addEventListener("submit",async event => {
    event.preventDefault();
    const id = lookup.elements.shift.value.trim().toLowerCase();
    const version = ++revision;
    clear();
    previewForm?.reset();
    if (!uuid.test(id)) {
      status.textContent = "बंद शिफ्ट का सही कोड डालें।";
      return;
    }
    try { await showClosed(id,version); }
    catch { if (panel.isConnected && version === revision) status.textContent = "बंद शिफ्ट नहीं खुली।"; }
  });
  if (!operator) return;

  previewForm.addEventListener("input",() => { revision++; clear(); status.textContent = ""; });
  previewForm.addEventListener("submit",async event => {
    event.preventDefault();
    const version = ++revision;
    clear();
    const p_partner_id = previewForm.elements.partner.value.trim().toLowerCase();
    const p_starts_at = previewForm.elements.starts.value + "+05:30";
    const p_ends_at = previewForm.elements.ends.value + "+05:30";
    if (!uuid.test(p_partner_id) || !(Date.parse(p_starts_at) < Date.parse(p_ends_at))) {
      status.textContent = "पार्टनर कोड और शिफ्ट का सही समय डालें।";
      return;
    }
    const scope = {p_partner_id,p_starts_at,p_ends_at};
    try {
      const data = await rpc("preview_sandbox_cod_shift",scope);
      if (!panel.isConnected || version !== revision) return;
      if (!validPreview(data)) throw new Error("Invalid shift preview");
      show(data);
      close.hidden = data.receipt_count === 0;
      status.textContent = data.receipt_count ? "रसीदें देखें और गिना हुआ नकद दर्ज करें।" : "इस शिफ्ट में कोई COD रसीद नहीं मिली।";
      snapshot = {...scope,p_preview:data};
    } catch {
      if (panel.isConnected && version === revision) status.textContent = "शिफ्ट का हिसाब नहीं खुला। समय और अनुमति जाँचें।";
    }
  });

  close.addEventListener("submit",async event => {
    event.preventDefault();
    if (!snapshot) return;
    const p_counted_minor = minorUnits(close.elements.counted.value.trim());
    const p_reason = close.elements.reason.value.trim() || null;
    if (!Number.isSafeInteger(p_counted_minor) || p_counted_minor < 0) {
      status.textContent = "गिना हुआ नकद रुपये और पैसे में दर्ज करें।";
      return;
    }
    const expected = snapshot.p_preview;
    if (!p_reason && (p_counted_minor !== expected.expected_minor ||
        p_counted_minor !== expected.recorded_minor || expected.discrepant_receipts > 0)) {
      status.textContent = "अंतर का कारण दर्ज करें।";
      return;
    }
    if (retry?.p_counted_minor !== p_counted_minor || retry?.p_reason !== p_reason) {
      retry = {p_shift_id:crypto.randomUUID(),p_counted_minor,p_reason};
    }
    const version = ++revision;
    const args = {...snapshot,...retry};
    lookup.elements.shift.value = args.p_shift_id;
    status.textContent = "शिफ्ट बंद करने की पुष्टि भेजी जा रही है।";
    for (const form of [previewForm,close,lookup]) form.inert = true;
    try {
      const saved = await rpc("close_sandbox_cod_shift",args);
      if (!panel.isConnected || version !== revision) return;
      if (saved !== args.p_shift_id) throw new Error("Invalid shift reference");
      lookup.elements.shift.value = saved;
      close.hidden = true;
      status.textContent = "शिफ्ट बंद हुई। उसका हिसाब खोला जा रहा है।";
      await showClosed(saved,version);
    } catch {
      if (panel.isConnected && version === revision) {
        status.textContent = close.hidden ? "शिफ्ट बंद हुई। बंद शिफ्ट कोड से हिसाब फिर देखें।"
          : "पुष्टि का जवाब नहीं मिला। ऊपर दिए कोड से बंद शिफ्ट देखें, या वही गिनती फिर भेजें।";
      }
    } finally {
      for (const form of [previewForm,close,lookup]) form.inert = false;
    }
  });
}
