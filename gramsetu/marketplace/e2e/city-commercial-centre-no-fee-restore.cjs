// Isolated browser component verification using the disposable buyer work-queue snapshot.
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { expect } = require('@playwright/test');

const fixture = JSON.parse(readFileSync(0, 'utf8'));
const source = readFileSync(path.join(__dirname, '../city-commercial-aftercare.js'));
const origin = 'https://city-centre-return.invalid';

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
        const mount = snapshot => page.evaluate(async snapshot => {
          const app = await import('/aftercare.js');
          app.mountCityCommercialAftercare(document.querySelector('main'), 'customer', 'orders', {
            enabled: true, mode: 'test',
            getSession: async () => ({ user: { id: snapshot.actor_id } }),
            callRpc: async method => {
              if (method !== 'list_my_city_commercial_return_work') throw Error('Read-only fixture');
              return snapshot;
            }
          });
        }, snapshot);
        await mount(fixture.eligible);
        await expect(page.getByText('पात्र वापसी के लिए स्वीकृत केंद्र पर कोई शुल्क नहीं है। धनवापसी की राशि की पुष्टि अलग से होगी।')).toBeVisible();
        await expect(page.getByRole('button', { name: /घर.*पिकअप/ })).toHaveCount(0);
        await page.reload();
        await mount(fixture.approved);
        const approved = page.locator('[data-aftercare-case]');
        await expect(approved.getByText('स्वीकृत वापसी केंद्र')).toBeVisible();
        await expect(approved.getByText('केंद्र पर वापसी शुल्क')).toBeVisible();
        await expect(approved.getByText('₹0', {exact:true})).toBeVisible();
        console.log(`PASS #98 eligible and approved centre return fee guidance at ${width}px`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
