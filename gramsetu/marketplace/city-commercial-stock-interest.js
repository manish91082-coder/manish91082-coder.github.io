import {STOCK_INTEREST_OPS} from './ops-route-arg-shapes-0227.mjs';
import {normalizePickupPincode} from './pickup-pincode.js';

const noticeVersion = 'GRAMSETU-CITY-TEST-COMMERCIAL-STOCK-INTEREST-1.0';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const pageSize = 12;

function element(tag, text) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
}

function currentRow(row, actor, pin) {
  return row?.actor_id === actor && row.pincode === pin && uuid.test(row.offer_scope_id) &&
    row.notice_version === noticeVersion && (row.revision === null || uuid.test(row.revision)) &&
    typeof row.following === 'boolean' && (!row.following || row.revision !== null) &&
    typeof row.can_follow === 'boolean' && typeof row.available_for_sale === 'boolean' &&
    !(row.can_follow && row.available_for_sale);
}

function validLabel(text) {
  return typeof text === 'string' && text.length <= 300 && !!text.trim();
}

export function mountCityStockInterest(section, {actor, getSession, isCurrent, callRpc}) {
  const form = element('form');
  const label = element('label', 'पिकअप का पिन कोड');
  const pin = element('input');
  pin.name = 'pin';
  pin.inputMode = 'numeric';
  pin.autocomplete = 'postal-code';
  label.append(pin);
  const search = element('button', 'अनुरोध देखें');
  search.className = 'gs-action';
  form.append(label, search);
  const status = element('p');
  status.setAttribute('role', 'status');
  const results = element('div');
  section.append(element('h2', 'स्टॉक सूचना के अनुरोध'),
    element('p', 'यह परीक्षण अनुरोध आपके खाते में दिखता है। संदेश भेजना अभी चालू नहीं है। इससे कोई पैक आरक्षित नहीं होता और भुगतान नहीं लिया जाता।'), form, status, results);

  let generation = 0;
  let disposed = false;
  const active = (version, requested) => !disposed && isCurrent() && version === generation &&
    normalizePickupPincode(pin.value) === requested && navigator.onLine !== false;

  function setSearchUnavailable(unavailable) {
    search.setAttribute('aria-disabled', String(unavailable));
  }

  function clearResults() {
    if (results.contains(document.activeElement)) search.focus();
    results.replaceChildren();
  }

  function clear() {
    generation++;
    clearResults();
    setSearchUnavailable(navigator.onLine === false);
    status.textContent = navigator.onLine === false ? 'इंटरनेट जुड़ने पर अनुरोध फिर देखें।' : '';
  }

  async function verify(version, requested) {
    if (!active(version, requested)) return false;
    const session = await getSession();
    return active(version, requested) && session?.user?.id === actor;
  }

  async function page(requested, after = null, saved = null) {
    const version = ++generation;
    setSearchUnavailable(true);
    clearResults();
    status.textContent = 'सर्वर से अनुरोध देख रहे हैं…';
    try {
      if (!await verify(version, requested)) return;
      const list = await callRpc(STOCK_INTEREST_OPS.list, {p_pin: requested, p_after: after, p_limit: pageSize});
      if (!await verify(version, requested)) return;
      if (list?.actor_id !== actor || list.pincode !== requested || !Array.isArray(list.choices) ||
        list.choices.length > pageSize ||
        (list.next_after !== null && (!uuid.test(list.next_after) || (after && list.next_after <= after)))) {
        throw Error('Invalid stock-interest page');
      }
      const seen = new Set();
      for (const row of list.choices) {
        if (!currentRow(row, actor, requested) || (!row.following && !row.can_follow) ||
          !validLabel(row.product_name) || !validLabel(row.pickup_site_name) || seen.has(row.offer_scope_id) ||
          (after && row.offer_scope_id <= after) || (list.next_after && row.offer_scope_id > list.next_after)) {
          throw Error('Invalid stock-interest choice');
        }
        seen.add(row.offer_scope_id);
      }
      if (saved) {
        const latest = list.choices.find(row => row.offer_scope_id === saved.offer_scope_id);
        const inconsistent = latest
          ? latest.revision !== saved.revision || latest.following !== saved.following
          : saved.following;
        if (inconsistent) {
          status.textContent = 'सर्वर ने अनुरोध स्वीकार किया, लेकिन नई स्थिति मेल नहीं खाती। फिर देखें।';
          return;
        }
      }
      for (const row of list.choices) render(row, requested, after, version);
      if (list.next_after) {
        const more = element('button', 'अगले विकल्प देखें');
        more.type = 'button';
        more.className = 'gs-action';
        more.addEventListener('click', () => page(requested, list.next_after));
        results.append(more);
      }
      if (after) {
        const first = element('button', 'पहले विकल्प देखें');
        first.type = 'button';
        first.className = 'gs-action';
        first.addEventListener('click', () => page(requested));
        results.append(first);
      }
      const savedNotice = saved && (saved.following ? 'सर्वर पर अनुरोध दर्ज हुआ।' : 'सर्वर पर अनुरोध वापस हुआ।');
      status.textContent = savedNotice || (list.choices.length ? 'सर्वर के वर्तमान रिकॉर्ड दिख रहे हैं।'
        : list.next_after ? 'इस हिस्से में विकल्प नहीं मिले। अगले विकल्प देख सकते हैं।' : 'इस पिन कोड में अभी कोई अनुरोध विकल्प नहीं है।');
    } catch {
      if (active(version, requested)) status.textContent = 'अनुरोध की स्थिति नहीं मिली। फिर देखें।';
    } finally {
      if (active(version, requested)) setSearchUnavailable(false);
    }
  }

  function render(row, requested, after, version) {
    const card = element('article');
    card.className = 'gs-card';
    card.append(element('h3', row.product_name), element('p', row.pickup_site_name));
    if (row.following) {
      card.append(element('p', 'आपका अनुरोध दर्ज है।'));
      if (row.available_for_sale) {
        card.append(element('p', 'इस पिकअप केंद्र पर सामान अभी बिक्री के लिए उपलब्ध है। खरीदने से पहले कैटलॉग में ताज़ा उपलब्धता देखें।'));
      } else if (!row.can_follow) {
        card.append(element('p', 'यह ऑफ़र अभी बिक्री के लिए उपलब्ध नहीं है। आप अपना पुराना अनुरोध वापस ले सकते हैं।'));
      }
    }
    const follow = !row.following;
    const action = element('button', follow ? 'अनुरोध दर्ज करें' : 'अनुरोध वापस लें');
    action.type = 'button';
    action.className = 'gs-action';
    let confirmed;
    if (follow) {
      const consent = element('label');
      confirmed = element('input');
      confirmed.type = 'checkbox';
      consent.append(confirmed, document.createTextNode(' मैं इस सामान की उपलब्धता के लिए अपने खाते में अनुरोध दर्ज करना चाहता/चाहती हूँ।'));
      action.disabled = true;
      confirmed.addEventListener('change', () => { action.disabled = !confirmed.checked; });
      card.append(consent);
    }
    action.addEventListener('click', () => {
      if (card.isConnected && active(version, requested) && (!follow || confirmed.checked)) save(row, follow, requested, after);
    });
    card.append(action);
    results.append(card);
  }

  async function save(row, follow, requested, after) {
    const version = ++generation;
    setSearchUnavailable(true);
    clearResults();
    status.textContent = 'अनुरोध की पुष्टि कर रहे हैं…';
    try {
      if (!await verify(version, requested)) return;
      const saved = await callRpc(STOCK_INTEREST_OPS.review, {
        p_scope: row.offer_scope_id, p_follow: follow, p_notice_version: noticeVersion,
        p_expected_actor: actor, p_expected_revision: row.revision,
      });
      if (!await verify(version, requested)) return;
      if (!currentRow(saved, actor, requested) || saved.offer_scope_id !== row.offer_scope_id ||
        saved.following !== follow || !uuid.test(saved.revision) || saved.revision === row.revision) {
        throw Error('Invalid stock-interest update');
      }
      await page(requested, after, saved);
    } catch {
      if (active(version, requested)) {
        status.textContent = 'अनुरोध की पुष्टि नहीं मिली। नई स्थिति देखने के लिए अनुरोध देखें दबाएँ।';
      }
    } finally {
      if (active(version, requested)) setSearchUnavailable(false);
    }
  }

  pin.addEventListener('input', clear);
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (search.getAttribute('aria-disabled') === 'true') return;
    const requested = normalizePickupPincode(pin.value);
    if (!requested) {
      clear();
      status.textContent = 'सही छह अंकों का पिन कोड डालें।';
      pin.focus();
      return;
    }
    pin.value = requested;
    page(requested);
  });
  setSearchUnavailable(navigator.onLine === false);
  window.addEventListener('offline', clear);
  window.addEventListener('online', clear);
  return {dispose() {
    disposed = true;
    clear();
    window.removeEventListener('offline', clear);
    window.removeEventListener('online', clear);
  }};
}
