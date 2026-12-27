// Read-only SQL snapshots from the disposable checkout batch. Payment callbacks are synthetic.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { expect } = require('@playwright/test');

const fixture = JSON.parse(readFileSync(0, 'utf8'));
const origin = 'https://city-sibling-orders.invalid';
const modules = new Set(['city-commercial-buyer.js', 'city-commercial-public-disclosure.js', 'local-hindi-speech.js']);

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE });
  try {
    for (const width of [390, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
      try {
        let rows = fixture.before, reads = 0, holdStatus;
        let status = 'PENDING';
        const readyAmount = fixture.before.find(row => row.order_id === fixture.ready).amount_minor;
        await context.route('**/*', async route => {
          const url = new URL(route.request().url());
          if (url.origin !== origin || route.request().method() !== 'GET') return route.abort();
          if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<html lang="hi"><main></main></html>' });
          if (url.pathname === '/orders.json') return route.fulfill({ json: rows, headers: { 'Cache-Control': 'no-store' } });
          if (url.pathname === '/payment-status.json') {
            reads++;
            if (holdStatus) await holdStatus;
            return route.fulfill({ json: { orderId: fixture.ready, status, amountMinor: readyAmount, currency: 'INR' } });
          }
          const file = url.pathname.slice(1);
          if (!modules.has(file)) return route.abort();
          return route.fulfill({ contentType: 'text/javascript', body: readFileSync(path.join(__dirname, '..', file)) });
        });
        const page = await context.newPage();
        await page.addInitScript(({ buyer }) => {
          document.addEventListener('DOMContentLoaded', async () => {
            const app = await import('/city-commercial-buyer.js');
            window.paymentStarts = [];
            app.configureCityCommercialBuyer({
              enabled: true, mode: 'test',
              getSession: async () => ({ user: { id: buyer } }),
              callRpc: async (name, args) => {
                if (name !== 'list_my_city_commercial_orders' || args.p_limit !== 20) throw Error('Unexpected request');
                return (await fetch('/orders.json', { cache: 'no-store' })).json();
              },
              startPayment: async ({ orderId }) => {
                window.paymentStarts.push(orderId);
                throw Error('Checkout intentionally stops before provider');
              },
              readPaymentStatus: async () => (await fetch('/payment-status.json', { cache: 'no-store' })).json(),
              openPaymentCheckout: async () => { throw Error('Unexpected provider action'); },
              confirmPaymentCheckout: async () => { throw Error('Unexpected payment confirmation'); }
            });
            app.mountCityCommercialBuyer('/workspace/customer/orders', document.querySelector('main'));
          }, { once: true });
        }, { buyer: fixture.buyer });
        await page.goto(origin);
        await page.reload();
        const ready = page.locator(`[data-commercial-order="${fixture.ready}"]`);
        const waiting = page.locator(`[data-commercial-order="${fixture.waiting}"]`);
        const pay = page.getByRole('button', { name: 'सुरक्षित भुगतान खोलें' });
        await expect(ready.getByText(/विक्रेता ने स्वीकार किया/)).toBeVisible();
        await expect(waiting.getByText(/विक्रेता की मंज़ूरी बाकी/)).toBeVisible();
        await expect(waiting.getByText('भुगतान: अभी शुरू नहीं')).toBeVisible();
        await expect(pay).toHaveCount(1);
        await expect(ready.getByRole('button', { name: 'सुरक्षित भुगतान खोलें' })).toBeVisible();
        await pay.click();
        await expect(ready.getByRole('button', { name: 'सिर्फ भुगतान की सर्वर स्थिति जाँचें' })).toBeVisible();
        assert.deepEqual(await page.evaluate(() => window.paymentStarts), [fixture.ready]);

        const read = ready.getByRole('button', { name: 'सिर्फ भुगतान की सर्वर स्थिति जाँचें' });
        let release;
        holdStatus = new Promise(resolve => { release = resolve; });
        try {
          await read.press('Enter');
          await expect(read).toBeFocused();
          await expect(read).toHaveAttribute('aria-disabled', 'true');
          await page.keyboard.press('Enter');
        } finally { release(); holdStatus = null; }
        await expect(ready.getByText(/पुष्टि बाकी। दोबारा भुगतान न करें/)).toBeVisible();
        assert.equal(reads, 1);
        await expect(pay).toHaveCount(0);

        status = 'CAPTURED';
        rows = fixture.after;
        await read.press('Enter');
        await expect(ready.getByText('भुगतान: प्राप्त')).toBeVisible();
        await expect(waiting.getByText('भुगतान: अभी शुरू नहीं')).toBeVisible();
        const orderStatus = page.locator('[data-city-commercial-buyer] > [role=status]');
        await expect(orderStatus).toHaveText(/भुगतान की सर्वर पुष्टि: सर्वर ने प्राप्त बताया/);
        await expect(orderStatus).toBeFocused();
        assert.equal(reads, 2);
        assert.deepEqual(await page.evaluate(() => window.paymentStarts), [fixture.ready]);
        await page.reload();
        await expect(ready.getByText('सामान सौंपने का रिकॉर्ड दर्ज है। अब केंद्र जाने की ज़रूरत नहीं है।')).toBeVisible();
        await expect(ready.getByText('भुगतान: प्राप्त')).toBeVisible();
        await expect(waiting.getByText(/विक्रेता की मंज़ूरी बाकी/)).toBeVisible();
        await expect(waiting.getByText('भुगतान: अभी शुरू नहीं')).toBeVisible();
        await expect(pay).toHaveCount(0);
        assert.deepEqual(await page.evaluate(() => window.paymentStarts), []);
        console.log(`PASS #97 buyer sibling statuses and payment targeting after reload at ${width}px`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
