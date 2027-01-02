// Exact reviewed counter-cash component; synthetic RPC and session transitions.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

const origin = 'https://gs-center-cash-session.invalid';
const fixtureId = value => `0000000${value}-1111-4111-8111-111111111111`;
const actor = fixtureId(1), outsider = fixtureId(2), order = fixtureId(3), packet = fixtureId(4);
const observe = 'जाँचा स्वतंत्र गिनती रिकॉर्ड स्वीकार करें';

async function run(browser, width, wrongStage) {
  const context = await browser.newContext({ viewport: { width, height: 850 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  const requests = [];
  const errors = [];
  const listEntered = Promise.withResolvers();
  const listRelease = Promise.withResolvers();
  let recorded, holdList = false, staleQueue = true;
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    assert.equal(url.origin, origin);
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<main></main>' });
    assert.equal(url.pathname, '/city-commercial-center-cash-reviewed.js');
    return route.fulfill({
      contentType: 'text/javascript', path: path.resolve(__dirname, '../city-commercial-center-cash-reviewed.js')
    });
  });
  await page.exposeFunction('cashRpc', async (name, args, who) => {
    requests.push({ name, args, who });
    if (name === 'list_my_city_commercial_center_cash_work') {
      assert.deepEqual(args, { p_role: 'COUNTED', p_limit: 20 });
      if (holdList) {
        listEntered.resolve();
        await listRelease.promise;
      }
      const row = { order_id: order, product_name: 'QA counter pack', site_name: 'QA counter', total_minor: 3000, order_status: 'PACKED' };
      const rows = who === actor ? [recorded && !staleQueue ? { ...row, state: 'DISCREPANCY_REVIEW' }
        : { ...row, state: 'APPLY_PACKET', stage: 'COUNTED', observed_minor: 2900, packet_id: packet }] : [];
      return { test_only: true, role: 'COUNTED', actor_id: who, rows };
    }
    assert.equal(who, actor);
    if (name === 'apply_my_city_commercial_center_cash_packet') {
      assert.equal(recorded, undefined);
      assert.equal(args.p_packet, packet);
      assert.equal(args.p_confirmed, true);
      recorded = args.p_request;
      // Exact order and packet, but an impossible acknowledgement for COUNTED.
      return { test_only: true, order_id: order, packet_id: packet, stage: wrongStage ? 'FINANCE_MATCHED' : 'COUNTED' };
    }
    assert.equal(name, 'readback_my_city_commercial_center_cash');
    assert.deepEqual(args, { request: recorded, resource: packet });
    return { status: 'COMMITTED', request_id: recorded };
  });
  await page.goto(origin);
  await page.evaluate(async actor => {
    window.actor = actor;
    const { mountCityCommercialCenterCash } = await import('/city-commercial-center-cash-reviewed.js');
    mountCityCommercialCenterCash(document.querySelector('main'), 'franchise', 'cash-count', {
      enabled: true, mode: 'test', centerCashTestEnabled: true, centerCashBinding: 'a'.repeat(64),
      getSession: async () => ({ user: { id: window.actor } }),
      callRpc: (name, args) => window.cashRpc(name, args, window.actor)
    });
  }, actor);

  await page.getByRole('alert').getByText(/राशि में अंतर/).waitFor();
  assert.equal(await page.locator('input:not([type=checkbox])').count(), 0);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: observe }).click();
  const readback = page.getByRole('button', { name: 'सिर्फ सर्वर पुष्टि जाँचें' });
  const firstStatus = page.locator('main > [role=status]');
  const pendingKey = 'gs-e08-pending:' + actor;
  if (wrongStage) {
    await readback.waitFor();
    assert.match(await firstStatus.innerText(), /पुष्टि अज्ञात है/);
    assert.equal(await page.getByRole('button', { name: observe }).count(), 0);
    assert.equal(await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)).request, pendingKey), recorded);
    await readback.click();
  }
  const recordedNote = page.getByText('यह कार्रवाई सर्वर पर दर्ज है। दोबारा रिकॉर्ड करने की ज़रूरत नहीं है।', {exact:true});
  await recordedNote.waitFor({timeout:5000});
  await page.getByText('कार्रवाई दर्ज · ताज़ा स्थिति बाकी',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button', {name:observe}).count(), 0);
  assert.equal(await page.getByRole('checkbox').count(), 0);
  const refresh = page.getByRole('button', {name:'टेस्ट नकद रिकॉर्ड फिर देखें'});
  staleQueue = false;
  await refresh.click();
  await page.getByText('राशि में अंतर — माल जारी न करें').waitFor();
  staleQueue = true;
  await refresh.click();
  await recordedNote.waitFor();
  assert.equal(await page.getByRole('button', {name:observe}).count(), 0);

  holdList = true;
  await refresh.click();
  await listEntered.promise;
  await page.evaluate(({actor, outsider}) => {
    for (const who of [outsider, actor, outsider]) {
      window.actor = who;
      window.dispatchEvent(new Event('gramsetu:staging-session-changed'));
    }
  }, {actor, outsider});
  listRelease.resolve();
  await page.getByText('कोई अधिकृत टेस्ट नकद रिकॉर्ड नहीं।').waitFor({timeout:3000});
  assert.match(await firstStatus.innerText(), /वर्तमान टेस्ट रिकॉर्ड सत्यापित हैं/);
  assert.equal(await page.locator('article').count(), 0);
  assert.equal(await readback.count(), 0);
  assert.equal(requests.filter(request => request.who === outsider).length, 1);
  holdList = false;
  staleQueue = false;

  await page.evaluate(who => {
    window.actor = who;
    window.dispatchEvent(new Event('gramsetu:staging-session-changed'));
  }, actor);
  await page.getByText('राशि में अंतर — माल जारी न करें').waitFor();
  assert.equal(await page.getByRole('button', { name: observe }).count(), 0);
  assert.equal(requests.filter(request => request.name.startsWith('apply_')).length, 1);
  assert.equal(requests.filter(request => request.name.startsWith('readback_')).length, wrongStage ? 1 : 0);
  assert.equal(await page.evaluate(key => sessionStorage.getItem(key), pendingKey), null);
  assert.deepEqual(errors, []);
  await context.close();
  console.log('PASS cash count acknowledgement stays read-only through stale queue and refreshes after actor switch', width, wrongStage ? 'readback' : 'direct');
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE });
  try {
    for (const width of [1440, 390]) {
      await run(browser, width, false);
      await run(browser, width, true);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
