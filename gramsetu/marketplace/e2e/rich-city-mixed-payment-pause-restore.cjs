// Current reviewed payment component with an intercepted synthetic TEST authority.
const assert = require('node:assert/strict');
const { generateKeyPairSync, sign } = require('node:crypto');
const path = require('node:path');
const { chromium } = require('playwright');

const origin = 'https://gs-mixed-payable.invalid';
const paymentPath = '/workspace/customer/orders';
const endpoint = '/api/gramsetu/local-test/mixed-payable/';
const fixtureId = n => `0000000${n}-1111-4111-8111-111111111111`;
const actor = fixtureId(1), group = fixtureId(2), pickupId = fixtureId(3), homeId = fixtureId(4);
const build = { mode: 'test', origin, sourceSha: 'a'.repeat(40), routeManifestSha256: 'b'.repeat(64) };
const keys = generateKeyPairSync('ed25519');
const approval = {
  version: 'GS_RICH_MIXED_PAYABLE_TEST_V1', ...build, reviewSha256: 'c'.repeat(64),
  overlaySha: 'd'.repeat(64), publicKey: keys.publicKey.export({ format: 'jwk' }).x
};
const payable = 'AWAITING_SEPARATE_CONFIRMATION', paid = 'CAPTURED_TEST';
const unknown = 'STATUS_ONLY_UNKNOWN', paused = 'STATUS_ONLY_REVIEW';
const buttonName = 'केवल यह अलग टेस्ट राशि पुष्टि करें';

function projection(homeState) {
  return {
    groupRequest: group, mode: 'test', currency: 'INR', status: 'SEPARATE_LINE_STATUS',
    originalMinor: 6200, originalFeeMinor: 700, pendingSellerMinor: 0, declinedMinor: 0, cancelledMinor: 0,
    unresolvedMinor: homeState.startsWith('STATUS_ONLY') ? 3200 : 0,
    payableMinor: homeState === payable ? 3200 : 0, capturedMinor: homeState === paid ? 6200 : 3000,
    aggregateChargeAllowed: false,
    lines: [
      { orderId: pickupId, journey: 'PICKUP', state: paid, originalMinor: 3000, originalFeeMinor: 0,
        payableMinor: 0, capturedMinor: 3000, newPaymentAllowed: false },
      { orderId: homeId, journey: 'HOME', state: homeState, originalMinor: 3200, originalFeeMinor: 700,
        payableMinor: homeState === payable ? 3200 : 0, capturedMinor: homeState === paid ? 3200 : 0,
        newPaymentAllowed: homeState === payable }
    ]
  };
}

async function run(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: 850 }, serviceWorkers: 'block' });
  const claims = [];
  const errors = [];
  let homeState = payable, revision = 1, accepts = 0;
  const digest = () => revision.toString(16).padStart(64, '0');
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    assert.equal(url.origin, origin);
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<main></main>' });
    if (url.pathname === '/rich-mixed-payable-test.mjs') {
      return route.fulfill({ contentType: 'text/javascript', path: path.resolve(__dirname, '../rich-mixed-payable-test.mjs') });
    }

    assert.ok(url.pathname.startsWith(endpoint));
    assert.equal((await request.allHeaders())['x-gramsetu-expected-actor'], actor);
    assert.equal(request.method(), 'POST');
    const args = request.postDataJSON();
    const operation = url.pathname.slice(endpoint.length);
    if (operation === 'AUTHORIZE') {
      assert.deepEqual(args, { path: paymentPath });
      const payload = JSON.stringify({
        version: 'GS_MIXED_PAYABLE_UI_CAP_V1', ...build, actor, role: 'BUYER', path: paymentPath,
        session: 'e'.repeat(64), operation: 'CLAIM', expiresAtMs: Date.now() + 120000,
        reviewSha256: approval.reviewSha256, overlaySha: approval.overlaySha
      });
      return route.fulfill({ json: { payload, signature: sign(null, Buffer.from(payload), keys.privateKey).toString('base64url') } });
    }
    assert.equal(args.groupRequest, group);
    if (operation === 'STATUS') return route.fulfill({ json: { projection: projection(homeState), statusDigest: digest() } });

    assert.equal(operation, 'CLAIM');
    assert.equal(args.orderId, homeId);
    assert.equal(args.amountMinor, 3200);
    assert.equal(args.confirmed, true);
    claims.push(args);
    if (homeState !== payable || args.statusDigest !== digest()) return route.fulfill({ status: 409, json: { error: 'not_current' } });
    accepts++;
    homeState = unknown;
    revision++;
    return route.fulfill({ status: 503, json: { error: 'acknowledgement_unknown' } });
  });

  async function reopen(page) {
    await page.goto(origin + '/');
    await page.evaluate(async ({ paymentPath, actor, build, approval }) => {
      const { mountMixedPayableTest } = await import('/rich-mixed-payable-test.mjs');
      await mountMixedPayableTest({
        panel: document.querySelector('main'), route: paymentPath, actor, build, approval,
        getSession: async () => ({ user: { id: actor } }), isCurrent: () => true
      });
    }, { paymentPath, actor, build, approval });
  }

  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  const section = page.locator('main');
  const pickup = section.locator('[data-mixed-payment-line="PICKUP"]');
  const home = section.locator('[data-mixed-payment-line="HOME"]');
  const watch = async state => {
    await section.getByLabel('मिश्रित थैले की पहचान').fill(group);
    await section.getByRole('button', { name: 'दोनों अलग ऑर्डर की भुगतान स्थिति जाँचें' }).click();
    await section.locator(`[data-mixed-payment-line="HOME"][data-mixed-state="${state}"]`).waitFor();
    assert.equal(await pickup.getAttribute('data-mixed-state'), paid);
    assert.equal(await pickup.getByRole('button', { name: buttonName }).count(), 0);
  };
  await reopen(page);
  await watch(payable);
  await home.getByRole('checkbox').check();
  homeState = paused;
  revision++;
  await home.getByRole('button', { name: buttonName }).click();
  await section.getByText(/स्थिति अनिश्चित। दोबारा न भेजें/).waitFor();
  assert.equal(claims.length, 1);
  assert.equal(accepts, 0);
  await watch(paused);
  assert.equal(await home.getByRole('button', { name: buttonName }).count(), 0);

  homeState = payable;
  revision++;
  await reopen(page);
  assert.equal(claims.length, 1);
  await watch(payable);
  assert.equal(await home.getByRole('checkbox').isChecked(), false);
  assert.equal(await home.getByRole('button', { name: buttonName }).isDisabled(), true);
  assert.equal(claims.length, 1);
  await home.getByRole('checkbox').check();
  await home.getByRole('button', { name: buttonName }).click();
  await section.getByText(/स्थिति अनिश्चित। दोबारा न भेजें/).waitFor();
  assert.equal(accepts, 1);
  assert.equal(claims.length, 2);
  assert.notEqual(claims[0].requestId, claims[1].requestId);
  assert.notEqual(claims[0].statusDigest, claims[1].statusDigest);

  await reopen(page);
  await watch(unknown);
  assert.equal(await home.getByRole('button', { name: buttonName }).count(), 0);
  homeState = paid;
  revision++;
  await watch(paid);
  assert.equal(await home.getByRole('button', { name: buttonName }).count(), 0);
  assert.equal(claims.length, 2);
  assert.equal(accepts, 1);
  assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
  assert.deepEqual(errors, []);
  await context.close();
  console.log('PASS paid pickup read-only; paused HOME claim denied; restored HOME asks fresh consent; unknown reload and captured read do not retry', width);
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE });
  try {
    for (const width of [1440, 390]) await run(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
