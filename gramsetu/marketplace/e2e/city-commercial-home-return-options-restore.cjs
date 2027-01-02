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
        const mount = (reviewed, counter = false) => page.evaluate(async ({ buyer, order, options, reviewed, counter }) => {
          const app = await import('/returns.js');
          window.panel?.dispose();
          window.qa = { actor: buyer, calls: [], writes: [], reads: 0, holdList: false, defer: false, options };
          const row = {
            orderId: order, productName: 'परीक्षण कपड़ा', orderQuantity: 2,
            deliveredAt: new Date(Date.now() - 60000).toISOString(),
            returnId: null, returnQuantity: null, returnReason: null, returnStatus: 'NO_RETURN',
            refundStatus: 'NONE', refundAmountMinor: null, returnDeadline: new Date(Date.now() + 86400000).toISOString(),
            changeMindDeadline: new Date(Date.now() + 60000).toISOString(), action: 'REQUEST_RETURN', packet: null, testOnly: true
          };
          if (counter) {
            Object.assign(row, {
              returnId: crypto.randomUUID(), returnQuantity: 1, returnReason: 'WRONG_ITEM',
              returnStatus: 'APPROVED', refundStatus: 'REVIEW_REQUIRED', action: 'APPLY_PACKET',
              packet: { packetId: crypto.randomUUID(), operation: 'CENTER_RECEIPT', quantity: 1, condition: 'WRONG_ITEM',
                amountMinor: null, reviewedAt: new Date().toISOString(), validUntil: new Date(Date.now() + 60000).toISOString() }
            });
          }
          window.panel = app.mountCityCommercialHomeReturns(document.querySelector('main'), counter ? 'franchise' : 'customer', counter ? 'returns' : 'orders', {
            enabled: true, mode: 'test', homeTestEnabled: true, homeAftercareTestEnabled: true,
            getSession: async () => ({ user: { id: qa.actor } }),
            callRpc: async (name, args) => {
              if (name === 'request_my_city_commercial_home_return' && qa.acknowledge) {
                qa.writes.push(args);
                return args.p_return;
              }
              if (name !== 'list_my_city_commercial_home_return_work') { qa.writes.push(name); throw Error('Unexpected write'); }
              qa.reads++;
              if (qa.holdList) {
                await new Promise((resolve,reject) => {
                  qa.finishList = success => {
                    qa.finishList = null;
                    qa.holdList = false;
                    if (success) resolve();
                    else reject(Error('list unavailable'));
                  };
                });
              }
              return { actorId: qa.actor, role: counter ? 'CENTER' : 'BUYER', mode: 'test', rows: [qa.returnRow ? { ...row, ...qa.returnRow } : row] };
            },
            ...(reviewed ? { readHomeReturnOptions: async args => {
              qa.calls.push(args);
              if (qa.defer) return new Promise(resolve => { qa.release = () => resolve(qa.options); });
              return qa.options;
            }} : {})
          });
        }, { buyer, order, options, reviewed, counter });

        const refresh = page.getByRole('button', { name: 'वापसी फिर देखें' });
        await mount(false);
        await expect(page.getByText('वर्तमान रिकॉर्ड सर्वर से सत्यापित हैं।')).toBeVisible();
        for (const success of [true, false]) {
          const reads = await page.evaluate(() => { qa.holdList = true; return qa.reads; });
          await refresh.press('Enter');
          await page.waitForFunction(() => typeof qa.finishList === 'function');
          await expect(refresh).toBeFocused();
          await expect(refresh).toHaveAttribute('aria-disabled', 'true');
          await refresh.press('Enter');
          await page.evaluate(ok => qa.finishList(ok), success);
          await expect(page.getByText(success ? 'वर्तमान रिकॉर्ड सर्वर से सत्यापित हैं।' : 'वापसी रिकॉर्ड सत्यापित नहीं हुआ। अनुमति और कनेक्शन फिर जाँचें।')).toBeVisible();
          await expect(refresh).toBeEnabled();
          await expect(refresh).toBeFocused();
          assert.equal(await page.evaluate(() => qa.reads), reads + 1);
        }
        await refresh.press('Enter');
        await expect(page.getByText('वर्तमान रिकॉर्ड सर्वर से सत्यापित हैं।')).toBeVisible();
        await expect(page.getByRole('heading', { name: 'परीक्षण कपड़ा' })).toBeVisible();
        console.log(`PASS keyboard return refresh preserves focus, suppresses duplicates and recovers after a failed read at ${width}px`);

        const check = page.getByRole('button', { name: 'वापसी के विकल्प जाँचें' });
        await mount(false);
        await expect(page.getByRole('heading', { name: 'परीक्षण कपड़ा' })).toBeVisible();
        await expect(check).toHaveCount(0);

        await mount(true);
        await expect(check).toBeVisible();
        assert.deepEqual(await page.evaluate(() => qa.calls), []);
        const available = page.getByText(/टेस्ट में घर से वापसी उपलब्ध है/);
        const optionReason = page.getByLabel('वापसी का कारण');
        const optionConsent = page.getByRole('checkbox');
        await expect(optionReason).toHaveValue('', { timeout: 2500 });
        await optionConsent.check();
        await page.getByRole('button', { name: 'वापसी अनुरोध भेजें' }).press('Enter');
        assert.equal(await optionReason.evaluate(input => input.validity.valueMissing), true);
        assert.deepEqual(await page.evaluate(() => qa.writes), []);
        await check.press('Enter');
        await expect(page.getByText('वापसी का कारण चुनें।', { exact: true })).toBeVisible();
        await expect(optionReason).toBeFocused();
        assert.deepEqual(await page.evaluate(() => qa.calls), []);
        await optionReason.selectOption('DAMAGED');
        await expect(optionConsent).not.toBeChecked();
        const optionQuantity = page.getByLabel('कितने पैक लौटाने हैं');
        await optionQuantity.fill('3');
        await check.press('Enter');
        await expect(page.getByText('वापसी के लिए 1 से 2 तक पूरे पैक चुनें।')).toBeVisible();
        await expect(optionQuantity).toBeFocused();
        assert.deepEqual(await page.evaluate(() => qa.calls), []);
        await optionQuantity.fill('2');
        await check.press('Enter');
        await expect(available).toContainText('वापसी शुल्क ₹0 है। यहाँ बुकिंग नहीं होती।');
        assert.deepEqual(await page.evaluate(() => qa.calls), [{p_order:order,p_reason:'DAMAGED',p_quantity:2}]);
        await expect(page.getByRole('button', { name: /बुकिंग/ })).toHaveCount(0);

        await page.evaluate(() => { qa.defer = true; });
        await check.press('Enter');
        await page.waitForFunction(() => typeof qa.release === 'function');
        await expect(check).toHaveAttribute('aria-disabled','true');
        await expect(check).toBeFocused();
        await check.press('Enter');
        assert.equal(await page.evaluate(() => qa.calls.length), 2);
        await optionQuantity.fill('1');
        await page.evaluate(() => { qa.release(); qa.release = null; qa.defer = false; });
        await expect(check).toBeEnabled();
        await expect(optionQuantity).toBeFocused();
        await expect(available).toHaveCount(0);
        console.log(`PASS return-option keyboard focus, invalid quantity and deduplicated reads at ${width}px`);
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
        await mount(false);
        const reason = page.getByLabel('वापसी का कारण');
        const quantity = page.getByLabel('कितने पैक लौटाने हैं');
        const consent = page.getByRole('checkbox');
        const submit = page.getByRole('button', { name: 'वापसी अनुरोध भेजें' });
        await expect(submit).toBeVisible();
        const now = await page.evaluate(() => Date.now());
        await reason.selectOption('CHANGE_OF_MIND');
        await quantity.fill('2');
        await consent.check();
        await page.clock.setFixedTime(now + 120000);
        await submit.press('Enter');
        await expect(page.getByText(/मन बदलने पर वापसी का समय समाप्त/)).toBeVisible();
        await expect(consent).not.toBeChecked();
        await expect(reason.getByRole('option', { name: 'मन बदल गया' })).toHaveCount(0);
        await expect(reason).toHaveValue('');
        await expect(quantity).toHaveValue('2');
        await reason.selectOption('DAMAGED');
        await consent.check();
        await page.clock.setFixedTime(now + 90000000);
        await submit.press('Enter');
        await expect(page.getByText('वापसी का समय समाप्त हो गया है। अनुरोध नहीं भेजा गया।', { exact: true })).toBeVisible();
        await expect(consent).not.toBeChecked();
        await expect(quantity).toHaveValue('2');
        assert.deepEqual(await page.evaluate(() => qa.writes), []);
        console.log(`PASS expired return deadlines report Hindi feedback and send no write at ${width}px`);
        console.log(`PASS #98 Hindi TEST-only return availability, altered selection and account switch at ${width}px`);
        await mount(false);
        await expect(submit).toBeVisible();
        await page.evaluate(() => { qa.acknowledge = true; });
        await reason.selectOption('DAMAGED');
        await consent.check();
        await submit.press('Enter');
        const pending = page.getByText('वापसी अनुरोध सर्वर ने स्वीकार किया। अपडेट किया हुआ रिकॉर्ड फिर देखें।');
        await expect(pending).toBeVisible({ timeout: 3000 });
        await expect(refresh).toBeFocused();
        await expect(submit).toHaveCount(0);
        await refresh.press('Enter');
        await expect(pending).toBeVisible();
        await expect(submit).toHaveCount(0);
        assert.equal(await page.evaluate(() => qa.writes.length), 1);
        await page.evaluate(() => {
          const sent = qa.writes[0];
          qa.returnRow = {
            action: 'NONE', returnId: sent.p_return, returnQuantity: sent.p_quantity,
            returnReason: sent.p_reason, returnStatus: 'REQUESTED'
          };
        });
        await refresh.press('Enter');
        await expect(page.getByText('वापसी अनुरोध दर्ज', { exact: true })).toBeVisible();
        await expect(pending).toHaveCount(0);
        await page.evaluate(() => { qa.returnRow = null; });
        await refresh.press('Enter');
        await expect(pending).toBeVisible();
        await expect(submit).toHaveCount(0);
        assert.equal(await page.evaluate(() => qa.writes.length), 1);
        await page.evaluate(actor => { qa.actor = actor; }, randomUUID());
        await refresh.press('Enter');
        await expect(submit).toBeVisible();
        await expect(pending).toHaveCount(0);
        console.log(`PASS acknowledged home return stays read-only on stale list and refresh, scoped to the buyer at ${width}px`);

        await mount(false, true);
        const receive = page.getByRole('button', { name: 'केंद्र पर सही मात्रा की वास्तविक प्राप्ति दर्ज करें' });
        await expect(receive).toBeVisible();
        const reviewTime = await page.evaluate(() => Date.now());
        await consent.check();
        await page.clock.setFixedTime(reviewTime + 120000);
        await receive.press('Enter');
        await expect(page.getByText('इस समीक्षा की वैधता खत्म हो गई है। कोई कार्रवाई नहीं भेजी गई। वापसी फिर देखें।', { exact: true })).toBeVisible({ timeout: 3000 });
        await expect(consent).not.toBeChecked();
        await expect(receive).toBeDisabled();
        await expect(refresh).toBeFocused();
        assert.deepEqual(await page.evaluate(() => qa.writes), []);
        await page.evaluate(() => { qa.returnRow = { action: 'AWAITING_PRIVATE_REVIEW', packet: null }; });
        await refresh.press('Enter');
        await expect(receive).toHaveCount(0);
        await expect(page.getByText('निजी प्रमाण की स्वतंत्र समीक्षा अभी बाकी है। यहाँ कोई प्रमाण कोड दर्ज न करें।', { exact: true })).toBeVisible();
        assert.deepEqual(await page.evaluate(() => qa.writes), []);
        console.log(`PASS expired assigned return review sends no write and takes keyboard focus to refresh at ${width}px`);

      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
