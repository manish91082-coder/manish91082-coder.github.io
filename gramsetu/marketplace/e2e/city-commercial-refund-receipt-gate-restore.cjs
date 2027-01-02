// Local component on real snapshots from disposable pickup SQL. No write route.
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { expect } = require('@playwright/test');

const fixture = JSON.parse(readFileSync(0, 'utf8'));
const source = readFileSync(path.join(__dirname, '../city-commercial-aftercare.js'));
const origin = 'https://city-refund-receipt.invalid';

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE });
  try {
    for (const width of [390, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
      try {
        await context.route('**/*', route => {
          const url = new URL(route.request().url());
          if (url.origin !== origin || route.request().method() !== 'GET') return route.abort();
          if (url.pathname === '/aftercare.js') return route.fulfill({ contentType: 'text/javascript', body: source });
          if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<html lang="hi"><main></main></html>' });
          return route.abort();
        });
        const page = await context.newPage();
        await page.goto(origin);
        async function mount(snapshot) {
          await page.reload();
          await page.evaluate(async data => {
            const app = await import('/aftercare.js');
            app.mountCityCommercialAftercare(document.querySelector('main'), 'customer', 'orders', {
              enabled: true, mode: 'test', getSession: async () => ({ user: { id: data.actor_id } }),
              callRpc: async method => {
                if (method !== 'list_my_city_commercial_return_work') throw Error('Unexpected write');
                return data;
              }
            });
          }, snapshot);
        }
        const row = page.locator('[data-aftercare-case]');
        await mount(fixture.approved);
        await expect(row.getByRole('heading')).toHaveText('वापसी स्वीकार, सामान लेना बाकी');
        await expect(row.getByText('सामान मिलने और मात्रा की जाँच के बाद धनवापसी की समीक्षा होगी।')).toBeVisible();
        await expect(row.getByText('सर्वर पर धनवापसी सत्यापित')).toHaveCount(0);

        await mount(fixture.received);
        await expect(row.getByRole('heading')).toHaveText('सामान अलग रखा गया; बिक्री के लिए नहीं');
        await expect(row.getByText('धनवापसी की अलग जाँच होगी')).toBeVisible();

        await mount(fixture.financePending);
        await expect(row.getByText('धनवापसी की सर्वर पुष्टि बाकी')).toBeVisible();
        await expect(row.getByText('सर्वर पर धनवापसी सत्यापित')).toHaveCount(0);

        const invalid = structuredClone(fixture.approved);
        invalid.rows[0].returns[0].refund_state = 'REFUNDED_VERIFIED';
        await mount(invalid);
        await expect(row).toHaveCount(0);
        await expect(page.getByText(/वापसी का रिकॉर्ड नहीं खुला/)).toBeVisible();
        console.log(`PASS #102 Hindi receipt, approval and refund confirmation separated at ${width}px`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
