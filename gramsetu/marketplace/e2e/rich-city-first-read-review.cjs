// Synthetic Rich City UI against the actual first-read route wall. No hosted requests.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const marketplace = path.resolve(__dirname, '..');
const origin = 'https://gs-city-first-read.invalid';
const base = origin + '/gramsetu/marketplace/';
const buyerA = '10000000-0000-4000-8000-000000000001';
const buyerB = '10000000-0000-4000-8000-000000000002';
const acceptedOrder = '20000000-0000-4000-8000-000000000001';
const offerId = '30000000-0000-4000-8000-000000000001';
const sourceSha = 'a'.repeat(40);
const reviewDigest = 'b'.repeat(64);
const database = 'gramsetu_stock_test_123456abcdef';
const issuer = 'https://ep-city-test.neonauth.us-east-2.aws.neon.tech';
const offerName = 'परीक्षण कपड़ा';
const mime = {
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.html': 'text/html;charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp'
};
const offer = {
  id: offerId, revision: 1, product_name: offerName, sku_code: 'TEST-ART', mode: 'test',
  sale_model: 'INDEPENDENT_SELLER_ONLINE', category_class: 'MP_ART_HANDLOOM',
  public_name: 'परीक्षण विक्रेता', district: 'Ujjain', village: 'परीक्षण गाँव',
  net_quantity: 1, quantity_unit: 'piece', unit_price_minor: 3000, tax_per_unit_minor: 0,
  pickup_fee_minor: 0, max_quantity: 2, location_name: 'परीक्षण केंद्र'
};
const order = {
  order_id: acceptedOrder, order_number: 'FIRST-READ-001', order_status: 'SELLER_ACCEPTED',
  payment_status: 'NOT_STARTED', product_name: offerName, seller_name: 'परीक्षण विक्रेता',
  pickup_site_name: 'परीक्षण केंद्र', mode: 'test', currency: 'INR', amount_minor: 3000, quantity: 1
};
const review = {
  sourceSha, ownerId: 'team_fixture', projectId: 'prj_fixture', deploymentId: 'dpl_fixture',
  environment: 'preview', origin, branchId: 'br-fixture', database, runtimeVersion: 'fixture',
  issuer: 'https://workload.invalid/team', audience: 'test-app', workloadSubject: 'test:preview',
  workloadJwksSha256: 'c'.repeat(64), authBaseUrl: issuer + '/' + database + '/auth',
  authIssuer: issuer, authAudience: issuer, authJwksSha256: 'd'.repeat(64),
  roleReviewSha256: 'e'.repeat(64), runtimeReviewSha256: reviewDigest
};

async function run(browser, createCityFirstReadReview, width) {
  const context = await browser.newContext({viewport: {width, height: 900}, serviceWorkers: 'block'});
  try {
    let actor = null;
    let pendingCollection = null;
    let failedCollection = null;
    const calls = [];
    const errors = [];
    const collections = [];
    const handler = createCityFirstReadReview({
      enabled: true, binding: {...review, mode: 'test', pins: ['456001'], actors: [buyerA, buyerB]},
      observeAdmission: async () => ({...review, observedAtMs: Date.now(), expiresAtMs: Date.now() + 10000}),
      getCurrentSession: async () => actor && ({userId: actor, sessionId: actor, expiresAtMs: Date.now() + 60000}),
      readTestOffers: async ({collection}) => {
        collections.push(collection);
        if (pendingCollection) {
          pendingCollection.started();
          await pendingCollection.resume;
        }
        if (collection === failedCollection) throw new Error('SYNTHETIC_READ_FAILURE');
        return {offers: collection === 'MP_LOCAL_FOOD' ? [] : [offer], limited: false};
      },
      readTestOrders: async ({actor}) => actor === buyerA ? [order] : []
    });
    const routeManifestJson = JSON.stringify({
      version: 'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8', mode: 'test', origin, sourceSha,
      audience: 'full_synthetic', reviewSha256: reviewDigest, offerArtifacts: {},
      routes: {
        guest: ['list_city_commercial_pickup_offers', 'list_city_commercial_pickup_collection_offers'],
        private: ['list_my_city_commercial_orders'], auth: ['session'],
        operations: [], payment: [], packet: [], aftercare: [], refundStatus: []
      }
    });
    const fixtureBuild = {
      enabled: true, rpcMode: 'same_origin_village_city_v8', mode: 'test', origin,
      sourceSha, authUrl: origin + '/api/gramsetu/auth', routeManifestJson,
      routeManifestSha256: createHash('sha256').update(routeManifestJson).digest('hex')
    };

    await context.route('**/*', async route => {
      const q = route.request();
      const url = new URL(q.url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname.startsWith('/api/')) {
        calls.push(url.pathname);
        const response = await handler(new Request(q.url(), {
          method: q.method(), headers: await q.allHeaders(), body: q.postData()
        }));
        return route.fulfill({status: response.status, headers: Object.fromEntries(response.headers), body: await response.text()});
      }
      const relative = url.pathname.replace(/^\/gramsetu\/marketplace\//, '') || 'index.html';
      const file = path.resolve(marketplace, relative === 'index.html' ? 'rich-city-index.html' : relative);
      if (!file.startsWith(marketplace + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        return route.fulfill({status: 404, body: ''});
      }
      let body = fs.readFileSync(file);
      if (relative === 'rich-city-build.js') {
        body = body.toString().replace('export const RICH_CITY_BUILD=null;',
          'export const RICH_CITY_BUILD=' + JSON.stringify(fixtureBuild) + ';');
      }
      return route.fulfill({contentType: mime[path.extname(file)] || 'application/octet-stream', body});
    });

    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    const panel = page.locator('[data-city-commercial-buyer]');
    await page.goto(base + '#/commercial-city');
    const pin = panel.getByLabel('अपना पिन कोड');
    const search = panel.getByRole('button', {name: 'सामान खोजें'});
    const validation = panel.getByText('कृपया सही 6 अंकों का पिन कोड डालें।', {exact: true});
    await pin.fill('०५६००१');
    await search.focus();
    await page.keyboard.press('Enter');
    await validation.waitFor();
    assert.equal(await pin.evaluate(input => input === document.activeElement), true);
    assert.equal(await pin.getAttribute('aria-invalid'), 'true');
    assert((await pin.getAttribute('aria-describedby')).split(' ').includes(await validation.getAttribute('id')));
    assert.deepEqual(collections, []);
    await pin.fill('४५६००१');
    assert.equal(await pin.getAttribute('aria-invalid'), null);
    assert.equal(await validation.count(), 0);
    assert.equal(await pin.inputValue(), '456001');
    await pin.press('Enter');
    await panel.getByRole('heading', {name: offerName}).waitFor();
    await panel.getByText('केवल देखने के लिए · खरीद उपलब्ध नहीं', {exact: true}).waitFor({timeout: 4000});
    assert.equal(await panel.getByRole('button', {name: 'थैले में जोड़ें'}).count(), 0);
    await panel.getByLabel('संग्रह चुनें').selectOption('/browse/arts-crafts');
    assert.equal(await panel.getByRole('heading', {name: offerName}).count(), 0);
    await panel.getByRole('button', {name: 'सामान खोजें'}).click();
    await panel.getByRole('heading', {name: offerName}).waitFor();
    assert.deepEqual(collections, ['ALL', 'MP_ART_HANDLOOM']);
    let started, resume;
    const observed = new Promise(resolve => { started = resolve; });
    const wait = new Promise(resolve => { resume = resolve; });
    pendingCollection = {started, resume: wait};
    failedCollection = 'MP_ART_HANDLOOM';
    let reportOldError;
    const oldError = new Promise(resolve => { reportOldError = resolve; });
    await page.exposeFunction('reportOldError', reportOldError);
    await panel.locator(':scope > [role=status]').evaluate(status => {
      new MutationObserver(() => {
        if (status.textContent.includes('दोहरा ऑर्डर या भुगतान न करें')) window.reportOldError();
      }).observe(status, {childList: true, characterData: true, subtree: true});
    });
    await panel.getByRole('button', {name: 'सामान खोजें'}).click();
    await observed;
    assert.equal(await search.getAttribute('aria-disabled'), 'true');
    await panel.getByLabel('संग्रह चुनें').selectOption('/browse/local-food');
    await panel.getByText('पहली खोज पूरी होने पर फिर खोजें।', {exact:true}).waitFor({timeout:4000});
    await search.focus();
    await page.keyboard.press('Enter');
    assert.deepEqual(collections, ['ALL', 'MP_ART_HANDLOOM', 'MP_ART_HANDLOOM']);
    const oldResponse = page.waitForResponse(response => response.url().endsWith('/list_city_commercial_pickup_collection_offers'));
    pendingCollection = null;
    resume();
    assert.equal((await oldResponse).status(), 503);
    await panel.getByText('चुने हुए पिन और संग्रह के लिए फिर खोजें।', {exact:true}).waitFor({timeout:4000});
    assert.equal(await search.getAttribute('aria-disabled'), null);
    assert.equal(await search.evaluate(control=>control===document.activeElement),true);
    const foodSearch = (async () => {
      await panel.getByRole('button', {name: 'सामान खोजें'}).click();
      await panel.getByText('इस पिन कोड में समीक्षा के लिए कोई काल्पनिक उत्पाद नहीं दिखा।', {exact: true}).waitFor({timeout: 4000});
    })();
    assert.equal(await Promise.race([foodSearch.then(() => 'new'), oldError.then(() => 'stale error')]), 'new');
    assert.equal(await panel.getByRole('heading', {name: offerName}).count(), 0);
    assert.deepEqual(collections, ['ALL', 'MP_ART_HANDLOOM', 'MP_ART_HANDLOOM', 'MP_LOCAL_FOOD']);

    await panel.getByLabel('संग्रह चुनें').selectOption('/browse/arts-crafts');
    await panel.getByRole('button', {name: 'सामान खोजें'}).click();
    await panel.getByRole('status').getByText('सामान की उपलब्धता की पुष्टि नहीं मिली। फिर खोजें।', {exact: true}).waitFor({timeout: 4000});
    assert.equal(await panel.getByRole('heading', {name: offerName}).count(), 0);
    failedCollection = null;
    await panel.getByRole('button', {name: 'सामान खोजें'}).click();
    await panel.getByRole('heading', {name: offerName}).waitFor();

    // An older successful response must also stay hidden after changing filters.
    const successStarted = new Promise(resolve => { started = resolve; });
    const waitForSuccess = new Promise(resolve => { resume = resolve; });
    pendingCollection = {started, resume: waitForSuccess};
    await panel.getByRole('button', {name: 'सामान खोजें'}).click();
    await successStarted;
    await panel.getByLabel('संग्रह चुनें').selectOption('/browse/local-food');
    const oldSuccess = page.waitForResponse(response => response.url().endsWith('/list_city_commercial_pickup_collection_offers'));
    pendingCollection = null;
    resume();
    assert.equal((await oldSuccess).status(), 200);
    await panel.getByRole('button', {name: 'सामान खोजें'}).click();
    await panel.getByText('इस पिन कोड में समीक्षा के लिए कोई काल्पनिक उत्पाद नहीं दिखा।', {exact: true}).waitFor();
    assert.equal(await panel.getByRole('heading', {name: offerName}).count(), 0);

    const beforeOffline = calls.length;
    await context.setOffline(true);
    await panel.getByText('नेटवर्क नहीं है। खोज के लिए फिर जुड़ें।', {exact:true}).waitFor({timeout:4000});
    assert.equal(await pin.count(), 0);
    await context.setOffline(false);
    const reconnect = panel.getByRole('button', {name:'सामान की खोज फिर खोलें'});
    await reconnect.waitFor({timeout:4000});
    assert.equal(calls.length, beforeOffline);
    await reconnect.focus();
    await page.keyboard.press('Enter');
    assert.equal(await pin.inputValue(), '456001');
    assert.equal(await pin.evaluate(input => input === document.activeElement), true);
    assert.equal(calls.length, beforeOffline);
    assert.equal(await panel.getByLabel('संग्रह चुनें').inputValue(), '/browse/local-food');
    await pin.press('Enter');
    await panel.getByText('इस पिन कोड में समीक्षा के लिए कोई काल्पनिक उत्पाद नहीं दिखा।', {exact:true}).waitFor();
    assert.deepEqual(calls.slice(beforeOffline), ['/api/gramsetu/rpc/guest/list_city_commercial_pickup_collection_offers']);
    assert.equal(collections.at(-1),'MP_LOCAL_FOOD');

    actor = buyerA;
    await page.goto(base + '#/workspace/customer/orders');
    await page.reload();
    await panel.getByRole('heading', {name: 'मेरे परीक्षण ऑर्डर'}).waitFor();
    const card = panel.locator('[data-commercial-order]');
    await card.getByText(order.order_number).waitFor({timeout: 7000});
    await panel.getByText('यहाँ केवल परीक्षण ऑर्डर की दर्ज स्थिति देख सकते हैं।', {exact: true}).waitFor({timeout: 4000});
    assert.equal(await card.locator('button, form, input').count(), 0);
    await panel.getByRole('button', {name: 'स्थिति फिर जाँचें'}).click();
    await card.getByText(order.order_number).waitFor({timeout: 7000});
    assert.equal(await card.locator('button, form, input').count(), 0);

    await context.setOffline(true);
    await panel.getByText('थैले और निजी रिकॉर्ड की जानकारी छिपी है।', {exact:true}).waitFor({timeout:4000});
    assert.equal(await page.getByText(order.order_number).count(), 0);
    actor = buyerB;
    await page.evaluate(() => window.dispatchEvent(new StorageEvent('storage', {key: 'gramsetu-rich-account-session-v1'})));
    await context.setOffline(false);
    assert.equal(await panel.getByRole('button', {name:'सामान की खोज फिर खोलें'}).count(), 0);
    assert.equal(await page.getByText(order.order_number).count(), 0);
    await page.reload();
    await panel.getByText('अभी कोई ऑर्डर नहीं मिला।', {exact: true}).waitFor({timeout: 7000});
    assert.equal(await page.getByText(order.order_number).count(), 0);
    await page.goto(base + '#/workspace/customer/cart');
    await page.getByRole('heading', {name: 'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor({timeout: 7000});
    assert.equal(await page.getByText(order.order_number).count(), 0);
    assert(calls.every(p => [
      '/api/gramsetu/auth/session', '/api/gramsetu/rpc/guest/list_city_commercial_pickup_offers',
      '/api/gramsetu/rpc/guest/list_city_commercial_pickup_collection_offers',
      '/api/gramsetu/rpc/private/list_my_city_commercial_orders'
    ].includes(p)), calls.join('\n'));
    assert.deepEqual(errors, []);
    console.log('PASS City first-read: scoped search success/failure, retry, owner change and checkout denial', width);
  } finally {
    await context.close();
  }
}

(async () => {
  const {createCityFirstReadReview} = await import(pathToFileURL(path.resolve(
    __dirname, '../../../scripts/gramsetu-commercial-payment/city-first-read-review.mjs')).href);
  const browser = await chromium.launch({headless: true, executablePath: process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
  try {
    for (const width of [1440, 390]) await run(browser, createCityFirstReadReview, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
