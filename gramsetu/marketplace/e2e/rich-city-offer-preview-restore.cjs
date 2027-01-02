// Local browser review of the actual component. HTTP responses are synthetic.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const path = require('node:path');
const { chromium } = require('playwright');

const origin = 'https://protected.example.invalid';
const sourceSha = 'a'.repeat(40);
const actor = '00000001-1111-4111-8111-111111111111';
const generation = 'fixture';
const routes = {
  list: '/api/gramsetu/test/customer/offer-preview/list',
  review: '/api/gramsetu/test/customer/offer-preview/review'
};
const approval = {
  sourceSha, origin, routes, routeManifestSha256: 'b'.repeat(64),
  hostReviewSha256: 'c'.repeat(64),
  allowlistSha256: 'ccd00021699839ac7c32a1ad22b3a70b7cd792ca774b5b102f0a90576f1daf41'
};
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }
  return value;
}
const hash = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const base = { productName: 'परीक्षण कपड़ा', quantity: 1, unitMinor: 3000, taxMinor: 0, pickupMinor: 500, totalMinor: 3500, currency: 'INR' };
const offer = {
  handle: 'd'.repeat(64), quoteHash: 'e'.repeat(64), kind: 'OFFER', category: 'WEEKEND',
  title: 'सप्ताहांत ऑफ़र', components: [base], baseMinor: 3500,
  discountMinor: 500, gramsetuMinor: 0, sellerMinor: 500, previewMinor: 3000,
  currency: 'INR', checkoutAllowed: false, state: 'PREVIEW_ONLY'
};
const box = {
  ...offer, handle: 'f'.repeat(64), quoteHash: '1'.repeat(64), kind: 'BOX', category: 'LOCAL',
  title: 'स्थानीय बॉक्स', components: [base, { ...base, productName: 'सिंथेटिक पैक' }],
  baseMinor: 7000, discountMinor: 0, sellerMinor: 0, previewMinor: 7000
};

async function run(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 850 }, serviceWorkers: 'block' });
  const calls = [];
  let outcome = 'current';
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    assert.equal(url.origin, origin);
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<main></main>' });
    if (url.pathname === '/offer-preview.mjs') {
      return route.fulfill({ contentType: 'text/javascript', path: path.resolve(__dirname, '../rich-offer-preview.mjs') });
    }
    assert.ok(Object.values(routes).includes(url.pathname), url.pathname);
    assert.equal(request.method(), 'POST');
    assert.equal((await request.allHeaders())['x-gramsetu-expected-actor'], actor);
    const args = request.postDataJSON();
    calls.push({ route: url.pathname, args });
    const listing = { testOnly: true, base, offers: [offer, box], selected: null, checkoutAllowed: false };
    const headers = { 'cache-control': 'no-store' };
    if (url.pathname === routes.list) {
      assert.deepEqual(args, {});
      return route.fulfill({ json: listing, headers });
    }
    assert.deepEqual(args, { handle: box.handle, quoteHash: box.quoteHash, confirmed: true });
    if (outcome === 'expired') return route.fulfill({ status: 403, json: { error: 'expired offer' }, headers });
    if (outcome === 'changed') {
      const changed = { ...box, components: [{ ...base, quantity: 2 }, box.components[1]] };
      return route.fulfill({ json: { ...listing, offers: [offer, changed], selected: changed }, headers });
    }
    return route.fulfill({ json: { ...listing, selected: box }, headers });
  });

  await page.goto(origin);
  const mount = () => page.evaluate(async cfg => {
    const { mountOfferPreview } = await import('/offer-preview.mjs');
    window.offerPreview?.dispose();
    window.offerPreview = mountOfferPreview(document.querySelector('main'), {
      ...cfg, isCurrent: () => true, expiresAtMs: Date.now() + 60000,
      getSession: async () => ({ userId: cfg.actor, generation: cfg.generation, role: 'BUYER' })
    });
  }, { approval, approvalSha256: hash(approval), sourceSha, actor, generation, testOnly: true, referenceSha256: hash(base) });
  const check = page.getByRole('button', { name: 'पात्र ऑफ़र जाँचें' });
  const status = page.getByRole('status');
  const cards = page.locator('article');
  for (const mode of ['current', 'expired', 'changed']) {
    outcome = mode;
    await mount();
    await check.click();
    const first = cards.nth(0);
    const second = cards.nth(1);
    await first.getByRole('checkbox').check();
    await second.getByRole('checkbox').check();
    const beforeStaleClick = calls.length;
    await first.getByRole('button').dispatchEvent('click');
    assert.equal(calls.length, beforeStaleClick);
    if (mode === 'current') {
      await page.getByRole('combobox').selectOption('BUDGET');
      assert.equal(await page.getByRole('checkbox', { checked: true }).count(), 0);
      assert.equal(await first.getByRole('button').isDisabled(), true);
      await page.getByRole('combobox').selectOption('LOCAL');
      await second.getByRole('checkbox').check();
    }
    await second.getByRole('button').click();
    const message = mode === 'current' ? 'पात्रता फिर जाँची गई (केवल परीक्षण)। खरीदा या जोड़ा नहीं गया।'
      : 'ऑफ़र जाँच अभी उपलब्ध नहीं है। थैले या कीमत में कोई बदलाव नहीं हुआ।';
    await status.getByText(message, { exact: true }).waitFor();
    if (mode === 'current') assert.equal(await page.getByRole('checkbox', { checked: true }).count(), 0);
    else assert.equal(await cards.count(), 0);
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
  }
  assert.equal(calls.filter(call => call.route === routes.list).length, 3);
  assert.equal(calls.filter(call => call.route === routes.review).length, 3);
  await page.close();
  console.log('PASS offer preview reviews only current selection, rejects expired or changed terms, no bag writes', width);
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE });
  try {
    for (const width of [1440, 390]) await run(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
