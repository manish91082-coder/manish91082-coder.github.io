// Local statement component fixture. No provider or hosted financial endpoint.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { expect } = require('@playwright/test');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const origin = 'https://seller-schedule.invalid';
const script = readFileSync(path.join(__dirname, '../rich-beneficiary-statement.mjs'));
const label = 'GS-ST-AABBCCDDEEFF';
const response = {
  state: 'PLANNED', cadence: 'NEXT_BUSINESS_DAY', plannedDate: '2027-01-04',
  payoutStatus: 'NOT_PAID_BY_THIS_SYSTEM', testOnly: true
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE });
  try {
    for (const width of [390, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
      try {
        await context.route('**/*', route => {
          const url = new URL(route.request().url());
          if (url.origin !== origin || route.request().method() !== 'GET') return route.abort();
          if (url.pathname === '/statement.mjs') return route.fulfill({ contentType: 'text/javascript', body: script });
          if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<html lang="hi"><main></main></html>' });
          return route.abort();
        });
        const page = await context.newPage();
        await page.goto(origin);
        const mount = (enabled, role = 'SELLER') => page.evaluate(async ({ enabled, role, label, response }) => {
          const app = await import('/statement.mjs');
          window.statement?.dispose();
          window.qa = { calls: [], response, current: true, defer: false };
          window.statement = app.mountRichBeneficiaryStatement(document.querySelector('main'), {
            role, isCurrent: () => qa.current,
            readPage: async () => ({
              testOnly: true, scope: 'PICKUP_AND_EXACT_WHOLESALE', nextOffset: null, wholesale: [],
              wholesaleTruncated: false, payoutsEnabled: false,
              rows: [{label,kind:role==='SELLER'?'SELLER_PAYABLE':'FRANCHISE_SELLER_PAYABLE',
                state:'REVIEWED_STATEMENT_MATCH',amountMinor:2000,currency:'INR',reviewCurrent:true,paidBySystem:false}]
            }),
            ...(enabled ? { readPayoutSchedule: async args => {
              qa.calls.push(args);
              if (qa.defer) return new Promise(resolve => { qa.release = () => resolve(qa.response); });
              return qa.response;
            }} : {})
          });
        }, { enabled, role, label, response });

        const check = page.getByRole('button', { name:'टेस्ट भुगतान की संभावित तारीख देखें' });
        await mount(false);
        await expect(page.getByRole('heading', { name:label })).toBeVisible();
        await expect(check).toHaveCount(0);
        await mount(true, 'FRANCHISE');
        await expect(page.getByRole('heading', { name:label })).toBeVisible();
        await expect(check).toHaveCount(0);

        await mount(true);
        await expect(check).toBeVisible();
        assert.deepEqual(await page.evaluate(() => qa.calls), []);
        await check.click();
        const date = page.locator('time');
        await expect(date).toHaveAttribute('datetime', response.plannedDate);
        await expect(page.getByText(/अगला कार्यदिवस .*इस सिस्टम ने भुगतान नहीं भेजा है/)).toBeVisible();
        assert.deepEqual(await page.evaluate(() => qa.calls), [{label}]);

        await page.evaluate(() => { qa.response = {...qa.response,cadence:'WEEKLY',plannedDate:'2027-01-11'}; });
        await check.click();
        await expect(date).toHaveAttribute('datetime', '2027-01-11');
        await expect(page.getByText(/साप्ताहिक विकल्प .*इस सिस्टम ने भुगतान नहीं भेजा है/)).toBeVisible();

        await page.evaluate(() => { qa.response = {...qa.response,state:'CALENDAR_UNCONFIRMED',plannedDate:null}; });
        await check.click();
        await expect(page.getByText('कार्यदिवस का कैलेंडर अधूरा है। तारीख की पुष्टि बाकी है।')).toBeVisible();
        await expect(date).toHaveCount(0);

        await page.evaluate(() => { qa.response = {...qa.response,state:'AWAITING_MATCH',cadence:null}; });
        await check.click();
        await expect(page.getByText('मिलान की पुष्टि बाकी है।')).toBeVisible();
        await expect(date).toHaveCount(0);

        await page.evaluate(() => { qa.response = {...qa.response,state:'PLANNED',cadence:'WEEKLY',plannedDate:'2027-02-30'}; });
        await check.click();
        await expect(page.getByText('संभावित तारीख सत्यापित नहीं हुई।')).toBeVisible();
        await expect(date).toHaveCount(0);

        await page.evaluate(value => { qa.response = value; qa.defer = true; }, response);
        await check.click();
        await page.waitForFunction(() => typeof qa.release === 'function');
        await page.evaluate(() => { qa.current = false; qa.release(); });
        await expect(page.getByText('संभावित तारीख जाँच रहे हैं।')).toHaveCount(0);
        await expect(date).toHaveCount(0);
        await expect(page.getByRole('button', {name:/भुगतान भेजें|निकासी करें/})).toHaveCount(0);
        console.log(`PASS #100 Hindi seller date, calendar, invalid response and stale scope at ${width}px`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
