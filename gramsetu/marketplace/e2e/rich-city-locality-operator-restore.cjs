const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {readFile} = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');

const origin = 'https://qa-locality.invalid';
const modulePath = '/rich-catalogue-action-review.mjs';
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [verifier, approver, supply, request] = [1, 2, 3, 4].map(id);
const build = {mode: 'test', origin, sourceSha: 'a'.repeat(40), routeManifestSha256: 'b'.repeat(64)};
const read = 'read_city_test_locality_review';
const propose = 'propose_city_test_locality_review';
const approve = 'approve_city_test_locality_review';
const revoke = 'revoke_city_test_locality_review';
const paths = {verifier: '/workspace/verifier/catalogue', operations: '/workspace/ops/catalogue'};
const actors = {verifier, operations: approver, seller: id(90)};
const source = path.join(__dirname, '..', modulePath);
const stylesheet = path.join(__dirname, '..', 'experience.css');
const config = role => {
  const manifestJson = JSON.stringify({...build, actor: actors[role], role, supply, request});
  return {build, role, actor: actors[role], path: paths[role] || '/workspace/seller/catalogue',
    approval: {version: 'GS_RICH_CATALOGUE_LOCALITY_UI_V1', manifestJson,
      manifestSha256: createHash('sha256').update(manifestJson).digest('hex')}};
};

async function testViewport(browser, width) {
  const context = await browser.newContext({viewport: {width, height: 900}, serviceWorkers: 'block'});
  const commands = [];
  let row, lostProposal = true, lostApprovalRead = true, pendingRead;
  const timestamp = new Date().toISOString();
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/') return route.fulfill({contentType: 'text/html', body: '<!doctype html><html lang="hi"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/experience.css"><main></main></html>'});
    if (url.pathname === '/experience.css') return route.fulfill({contentType: 'text/css', body: await readFile(stylesheet)});
    if (url.pathname === modulePath) return route.fulfill({contentType: 'text/javascript', body: await readFile(source)});
    return route.fulfill({status: 404, body: ''});
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.exposeFunction('localityQA', async (name, args) => {
    commands.push({name, args});
    assert.equal(args.p_request, request);
    if (name === read) {
      if (pendingRead) await pendingRead;
      if (row?.reviewed_at && !row.revoked_at && lostApprovalRead) {
        lostApprovalRead = false;
        throw Error('read failed');
      }
      if (!row) throw Error('no assigned proposal');
      return row;
    }
    assert.equal(args.p_confirmed, true);
    if (name === propose) {
      assert.equal(args.p_link, supply);
      row ??= {
        request_id: request, scope: {claim: id(5), site: id(6), sku: id(7), verifier, approver,
          activity: 'PACKED', state: 'मध्य प्रदेश', district: 'उज्जैन', locality: 'कृत्रिम पैकिंग स्थल',
          gram_panchayat: null, block: null, pincode: '456001', link_valid_until_epoch: Date.now()/1000+3600},
        jurisdiction: args.p_jurisdiction, authority_reference: args.p_authority,
        evidence_sha256: args.p_evidence_sha256, proposed_at: timestamp, valid_until: args.p_valid_until,
        reviewed_at: null, revoked_at: null,
      };
      if (lostProposal) { lostProposal = false; throw Error('ack lost'); }
      return request;
    }
    if (name === approve) { row.reviewed_at ??= timestamp; return row.reviewed_at; }
    if (name === revoke) { row.revoked_at ??= timestamp; return row.revoked_at; }
    throw Error('unexpected operation');
  });
  await page.goto(origin + '/');
  const mount = options => page.evaluate(async opts => {
    window.view?.dispose();
    const {mountCatalogueLocalityReview} = await import('/rich-catalogue-action-review.mjs');
    window.actor = opts.actor;
    window.view = await mountCatalogueLocalityReview(document.querySelector('main'), {
      ...opts, getSession: async () => ({user: {id: window.actor}}), isCurrent: () => true,
      enabledRoute: name => name !== opts.forbidden, callRpc: window.localityQA,
    });
  }, options);
  const status = page.getByRole('status');
  const wait = text => status.getByText(text, {exact: true}).waitFor();
  const confirm = page.getByRole('checkbox');
  const button = name => page.getByRole('button', {name, exact: true});

  await assert.rejects(mount(config('seller')));
  await assert.rejects(mount({...config('verifier'), forbidden: propose}));
  const tampered = config('verifier');
  tampered.approval.manifestSha256 = '1'.repeat(64);
  await assert.rejects(mount(tampered));
  assert.equal(commands.length, 0);

  await mount(config('verifier'));
  await page.getByLabel('स्थल का क्षेत्र').selectOption('RURAL');
  await page.getByLabel('अधिकृत साक्ष्य का संदर्भ').fill('कृत्रिम अधिकृत रजिस्टर');
  await page.getByLabel('साक्ष्य का SHA-256').fill('c'.repeat(64));
  const expiry = await page.evaluate(() => new Date(Date.now() + 3600000 - new Date().getTimezoneOffset()*60000).toISOString().slice(0,16));
  await page.getByLabel('समीक्षा की अंतिम तारीख और समय (इस डिवाइस का समय)').fill(expiry);
  await button('प्रस्ताव दर्ज करें').click();
  assert.equal(commands.length, 0);
  await confirm.check();
  await button('प्रस्ताव दर्ज करें').click();
  await wait('नतीजा अभी स्पष्ट नहीं है। पहले स्थिति जाँचें। ज़रूरत हो तो वही अनुरोध फिर भेजें।');
  assert.equal(await confirm.isChecked(), false);
  assert.equal(await page.getByLabel('अधिकृत साक्ष्य का संदर्भ').isDisabled(), true);
  await button('स्थिति जाँचें').click();
  await wait('सर्वर पर दर्ज स्थिति दिख रही है।');
  await page.getByText('मंज़ूरी बाकी', {exact: true}).waitFor();
  assert.deepEqual(commands.map(x => x.name), [propose, read]);
  assert.equal(await button('समीक्षा मंज़ूर करें').count(), 0);

  await mount(config('operations'));
  await button('स्थिति जाँचें').click();
  await page.getByText('कृत्रिम अधिकृत रजिस्टर', {exact: true}).waitFor();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await confirm.check();
  await button('समीक्षा मंज़ूर करें').click();
  await wait('नतीजा अभी स्पष्ट नहीं है। पहले स्थिति जाँचें। ज़रूरत हो तो वही अनुरोध फिर भेजें।');
  assert.equal(await page.getByText('कृत्रिम अधिकृत रजिस्टर', {exact: true}).count(), 0);
  await button('स्थिति जाँचें').click();
  await page.getByText('मंज़ूर', {exact: true}).waitFor();
  await confirm.check();
  await button('समीक्षा रद्द करें').click();
  await page.getByText('रद्द', {exact: true}).waitFor();
  assert.equal(commands.filter(x => x.name === approve).length, 1);
  assert.equal(commands.filter(x => x.name === revoke).length, 1);

  let release, started;
  const seen = new Promise(resolve => { started = resolve; });
  const waiter = new Promise(resolve => { release = resolve; });
  pendingRead = (async () => { started(); await waiter; })();
  await button('स्थिति जाँचें').click();
  await seen;
  await page.evaluate(() => { window.actor = '00000000-0000-4000-8000-000000000090'; });
  release();
  await page.locator('main:empty').waitFor({state:'attached'});
  assert.equal(await page.locator('main').innerText(), '');
  await context.close();
  console.log(`PASS scoped locality operator browser ${width}px: confirmations, lost readback, revocation, account switch`);
}

(async () => {
  const browser = await chromium.launch({headless: true, executablePath: process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});
  try {
    for (const width of [1440, 390]) await testViewport(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error);process.exitCode = 1;});
