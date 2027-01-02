// Actual P0 box component and bag storage with synthetic loopback HTTP.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

const origin = 'http://127.0.0.1:43125';
const query = '?gs_p0_boxes=fixture&gs_p0_city=fixture&gs_franchise_pickup=fixture';
const api = '/__franchise_pickup_fixture__/list_my_franchise_p0_boxes';
const root = path.resolve(__dirname, '..');
const boxId = '00000001-1111-4111-8111-111111111111';
const existingBag = { handoff: '00000002-1111-4111-8111-111111111111', quantity: 1 };
const bagKey = 'gramsetu.p0.test-bag';

async function run(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 850 }, serviceWorkers: 'block' });
  const requests = [];
  let held;
  let expired = false;
  const now = Date.now();
  function holdNext() {
    const observed = Promise.withResolvers();
    const resume = Promise.withResolvers();
    held = { observed, resume };
    return { observed: observed.promise, release: resume.resolve };
  }
  await page.route('**/*', async route => {
    const { pathname, origin: observedOrigin } = new URL(route.request().url());
    assert.equal(observedOrigin, origin);
    if (pathname === '/') {
      const html = '<main></main><script type="module">import { renderBoxSuggestions, mountBoxSuggestions } from "/p0-box-suggestions.js"; const root=document.querySelector("main"); root.innerHTML=renderBoxSuggestions(); mountBoxSuggestions(root.querySelector("[data-p0-boxes]"));</script>';
      return route.fulfill({ contentType: 'text/html', body: html });
    }
    if (pathname === api) {
      const { p_pincode: pin, p_quantity: quantity } = route.request().postDataJSON();
      assert.equal(pin, '456001');
      requests.push(quantity);
      if (held) {
        const pending = held;
        held = undefined;
        pending.observed.resolve();
        await pending.resume.promise;
      }
      const box = {
        kind: 'LOCAL', brand_review: 'INDEPENDENT_REVIEWED', origin_activity: 'MADE',
        handoff_id: boxId, slot_id: boxId, sku_code: 'QA-BOX', product_name: 'परीक्षण पैक',
        pack_unit: 'पीस', pickup_site: 'परीक्षण केंद्र', safety_label: 'परीक्षण लेबल',
        seller_name: 'परीक्षण विक्रेता', origin_village: 'गाँव', origin_district: 'उज्जैन',
        materials: null, pack_size: 1, total: 40 * quantity, allergens: [],
        opens_at: new Date(now + 3600000).toISOString(), closes_at: new Date(now + 7200000).toISOString(),
        expires_at: new Date(now + (expired ? -1000 : 180000)).toISOString()
      };
      return route.fulfill({ json: { pincode: pin, quantity, boxes: [box] } });
    }
    if (/^\/[a-z0-9-]+\.m?js$/.test(pathname)) {
      return route.fulfill({ path: path.join(root, pathname.slice(1)), contentType: 'text/javascript' });
    }
    return route.abort();
  });

  await page.goto(origin + '/' + query);
  await page.evaluate(({ key, value }) => sessionStorage.setItem(key, JSON.stringify(value)), { key: bagKey, value: existingBag });
  const bag = () => page.evaluate(key => JSON.parse(sessionStorage.getItem(key)), bagKey);
  const quantity = page.getByLabel('पैकों की संख्या');
  const check = page.getByRole('button', { name: 'पात्र बॉक्स देखें' });
  const choose = page.getByRole('button', { name: 'इस पैक से परीक्षण थैला बदलें' });
  const changed = page.getByText('बॉक्स की जानकारी बदल गई है। फिर पात्रता जाँचें।');
  await page.getByLabel('पिन कोड').fill('456001');
  await quantity.fill('2');
  await check.click();
  await choose.waitFor();

  // Some controls commit through change without an input event.
  await quantity.evaluate(input => { input.value = '3'; input.dispatchEvent(new Event('change', { bubbles: true })); });
  assert.equal(await choose.count(), 0);
  assert.deepEqual(await bag(), existingBag);

  await check.click();
  await choose.waitFor();
  // An autofill or programmatic edit need not produce an event.
  const countBeforeEdit = requests.length;
  await quantity.evaluate(input => { input.value = '4'; });
  await choose.click();
  await changed.waitFor();
  assert.equal(requests.length, countBeforeEdit);
  assert.deepEqual(await bag(), existingBag);

  await check.click();
  await choose.waitFor();
  const pending = holdNext();
  await choose.click();
  await pending.observed;
  assert.equal(requests.at(-1), 4);
  await quantity.evaluate(input => { input.value = '5'; });
  pending.release();
  await changed.waitFor();
  assert.equal(await choose.count(), 0);
  assert.deepEqual(await bag(), existingBag);

  await check.click();
  await choose.waitFor();
  expired = true;
  await choose.click();
  await page.getByText('बॉक्स की शर्तें बदल गई हैं। नए विकल्प देखकर फिर चुनें।').waitFor();
  assert.deepEqual(await bag(), existingBag);
  expired = false;
  await check.click();
  await choose.click();
  await page.getByText('चुना हुआ पैक परीक्षण थैले में रखा गया।').waitFor();
  assert.equal(requests.at(-1), 5);
  assert.deepEqual(await bag(), { handoff: boxId, quantity: 5 });
  await page.close();
  console.log('PASS P0 box change-only and silent input edits, in-flight edit and expiry preserve existing bag', width);
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE });
  try {
    for (const width of [1440, 390]) await run(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
