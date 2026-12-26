// Local component test only. The canonical availability read has its own native replay.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { expect } = require('@playwright/test');

const origin = 'https://gs-home-return-options.invalid';
const source = fs.readFileSync(path.join(__dirname, '../city-commercial-home-returns.js'));
const buyer = randomUUID(), order = randomUUID();
const options = { eligible: true, centreAvailable: true, homeAvailable: true,
  buyerCollectionFeeMinor: 0, bookingEnabled: false, testOnly: true };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE });
  try {
    for (const width of [390, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
      try {
        await context.route('**/*', route => {
          const url = new URL(route.request().url());
          if (url.origin !== origin || route.request().method() !== 'GET') return route.abort();
          if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<html lang="hi"><main></main></html>' });
          if (url.pathname === '/returns.js') return route.fulfill({ contentType: 'text/javascript', body: source });
          return route.abort();
        });
        const page = await context.newPage();
        await page.goto(origin);
        const mount = reviewed => page.evaluate(async ({ buyer, order, options, reviewed }) => {
          const app = await import('/returns.js');
          window.panel?.dispose();
          window.qa = { actor: buyer, calls: [], defer: false, options };
          const row = {
            orderId: order, productName: 'परीक्षण कपड़ा', orderQuantity: 2,
            deliveredAt: new Date(Date.now() - 60000).toISOString(),
            returnId: null, returnQuantity: null, returnReason: null, returnStatus: 'NO_RETURN',
            refundStatus: 'NONE', refundAmountMinor: null, returnDeadline: new Date(Date.now() + 86400000).toISOString(),
            changeMindDeadline: new Date(Date.now() + 86400000).toISOString(), action: 'REQUEST_RETURN', packet: null, testOnly: true
          };
          window.panel = app.mountCityCommercialHomeReturns(document.querySelector('main'), 'customer', 'orders', {
            enabled: true, mode: 'test', homeTestEnabled: true, homeAftercareTestEnabled: true,
            getSession: async () => ({ user: { id: qa.actor } }),
            callRpc: async name => {
              if (name !== 'list_my_city_commercial_home_return_work') throw Error('Unexpected write');
              return { actorId: qa.actor, role: 'BUYER', mode: 'test', rows: [row] };
            },
            ...(reviewed ? { readHomeReturnOptions: async args => {
              qa.calls.push(args);
              if (qa.defer) return new Promise(resolve => { qa.release = () => resolve(qa.options); });
              return qa.options;
            }} : {})
          });
        }, { buyer, order, options, reviewed });

        const check = page.getByRole('button', { name: 'वापसी के विकल्प जाँचें' });
        await mount(false);
        await expect(page.getByRole('heading', { name: 'परीक्षण कपड़ा' })).toBeVisible();
        await expect(check).toHaveCount(0);

        await mount(true);
        await expect(check).toBeVisible();
        assert.deepEqual(await page.evaluate(() => qa.calls), []);
        const available = page.getByText(/टेस्ट में घर से वापसी उपलब्ध है/);
        await page.getByLabel('वापसी का कारण').selectOption('DAMAGED');
        await page.getByLabel('कितने पैक लौटाने हैं').fill('2');
        await check.click();
        await expect(available).toContainText('वापसी शुल्क ₹0 है। यहाँ बुकिंग नहीं होती।');
        assert.deepEqual(await page.evaluate(() => qa.calls), [{p_order:order,p_reason:'DAMAGED',p_quantity:2}]);
        await expect(page.getByRole('button', { name: /बुकिंग/ })).toHaveCount(0);

        await page.evaluate(() => { qa.defer = true; });
        await check.click();
        await page.waitForFunction(() => typeof qa.release === 'function');
        await page.getByLabel('कितने पैक लौटाने हैं').fill('1');
        await page.evaluate(() => { qa.release(); qa.release = null; qa.defer = false; });
        await expect(check).toBeEnabled();
        await expect(available).toHaveCount(0);
        await expect(page.getByText('कारण या मात्रा बदली है। विकल्प फिर जाँचें।')).toBeVisible();

        await page.evaluate(() => { qa.options = {...qa.options,homeAvailable:false}; });
        await check.click();
        await expect(page.getByText(/घर से वापसी अभी उपलब्ध नहीं है/)).toBeVisible();
        await page.evaluate(() => { qa.options = {...qa.options,buyerCollectionFeeMinor:1}; });
        await check.click();
        await expect(page.getByText('वापसी के विकल्प सत्यापित नहीं हुए। फिर जाँचें।')).toBeVisible();

        await page.evaluate(() => { qa.defer = true; });
        await check.click();
        await page.waitForFunction(() => typeof qa.release === 'function');
        await page.evaluate(other => { qa.actor = other; qa.release(); }, randomUUID());
        await expect(page.getByRole('heading', { name: 'परीक्षण कपड़ा' })).toHaveCount(0);
        await expect(available).toHaveCount(0);
        console.log(`PASS #98 Hindi TEST-only return availability, altered selection and account switch at ${width}px`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
