import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {copyFile, mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
import {COLLECTION_PAGE_PATH} from '../../../../gramsetu/marketplace/collection-page-contract.mjs';

test('reviewed guest route and canonical contract preserve one dual-placement offer', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'gs-locality-contract-'));
  try {
    // Build the candidate with the existing hardened transport and the same
    // contract as the app. Leave the historical pinned package untouched.
    await copyFile(new URL('../increment-0224-hardening/guest-collection-route.mjs', import.meta.url),
      join(directory, 'guest-collection-route.mjs'));
    await copyFile(new URL('../../../../gramsetu/marketplace/collection-page-contract.mjs', import.meta.url),
      join(directory, 'collection-page-contract.mjs'));
    const {createPublicCollectionGuestRoute, publicCollectionBindingDigest, COLLECTION_SQL} =
      await import(pathToFileURL(join(directory, 'guest-collection-route.mjs')).href);
    const now = Date.now();
    const pin = {
      origin: 'https://review.invalid', mode: 'test', sourceSha: '1'.repeat(40),
      database: 'gramsetu_stock_test_123456abcdef', branch: 'br-test-synthetic', project: 'synthetic-project',
      reviewSha: 'a'.repeat(64), role: 'gs_public_collection_rpc',
      bindingId: '00000000-0000-4000-8000-000000000001', expiresAtMs: now + 60000,
      scopes: ['MP_ART_HANDLOOM', 'VILLAGE_ORIGIN'].map(collection => ({pin: '456001', collection})),
      scopeSha: createHash('sha256').update('456001:MP_ART_HANDLOOM|456001:VILLAGE_ORIGIN').digest('hex'),
    };
    const pinSha = publicCollectionBindingDigest(pin);
    let row = {
      id: '00000000-0000-4000-8000-000000000002', revision: 1, mode: 'test',
      sale_model: 'INDEPENDENT_SELLER_ONLINE', category_class: 'MP_ART_HANDLOOM',
      unit_price_minor: 1000, tax_per_unit_minor: 0, pickup_fee_minor: 0, max_quantity: 1,
      product_name: 'काल्पनिक कला पैक', sku_code: 'QA-CANONICAL-PACK', net_quantity: 1,
      quantity_unit: 'piece', public_name: 'QA Seller', district: 'Ujjain', village: 'QA Packing Village',
      activity_claim: 'PACKED', location_name: 'QA Counter',
    };
    const reads = [];
    const route = createPublicCollectionGuestRoute({
      enabled: true, pin, pinSha, roleVerified: true, cursorSecret: Buffer.alloc(32, 17), clock: () => now,
      limitGlobal: async () => true,
      verifyCurrentReview: async () => ({current: true, bindingSha: pinSha, validUntilMs: pin.expiresAtMs}),
      runCommitted: async (statement, args) => {
        assert.equal(statement, COLLECTION_SQL);
        reads.push(args[3]);
        return {rows: [{value: {offers: [row], limited: false, next_cursor: null}}]};
      },
    });
    const request = (collection, origin) => new Request(pin.origin + COLLECTION_PAGE_PATH, {
      method: 'POST', headers: {Origin: pin.origin, 'Content-Type': 'application/json'},
      body: JSON.stringify({p_pin: '456001', p_collection: collection, p_mode: 'test', p_search: '',
        p_origin: origin, p_cursor: null, p_limit: 12}),
    });
    for (const [collection, origin] of [['MP_ART_HANDLOOM', 'ANY'], ['VILLAGE_ORIGIN', 'PACKED']]) {
      const response = await route(request(collection, origin));
      assert.equal(response.status, 200);
      assert.deepEqual((await response.json()).value.offers, [row]);
    }
    assert.deepEqual(reads, ['MP_ART_HANDLOOM', 'VILLAGE_ORIGIN']);
    const wrongActivity = await route(request('VILLAGE_ORIGIN', 'MADE_OR_PROCESSED'));
    assert.equal(wrongActivity.status, 503);
    row = {...row, authority_reference: 'synthetic private evidence'};
    const privateColumn = await route(request('VILLAGE_ORIGIN', 'PACKED'));
    assert.equal(privateColumn.status, 503);
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
});
