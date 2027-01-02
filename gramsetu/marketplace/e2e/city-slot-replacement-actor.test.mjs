import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { createSlotReplacementClient } from '../city-slot-replacement-client.js';

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const owner = id(1);
const other = id(2);
const orderId = id(3);
const oldSlot = id(4);
const newSlot = id(5);
const origin = 'https://slot-qa.invalid';
const sourceSha = 'a'.repeat(40);
const routeManifestJson = JSON.stringify({ audience: 'full_synthetic' });
const routeManifestSha256 = createHash('sha256').update(routeManifestJson).digest('hex');
const build = { mode: 'test', origin, sourceSha, routeManifestJson, routeManifestSha256 };
const approval = { version: 'GS_RICH_SLOT_REPLACEMENT_UI_V1', mode: 'test', origin,
  sourceSha, routeManifestSha256, reviewSha256: 'b'.repeat(64) };
const approved = { orderId, packetId: id(6), requestId: id(7),
  quote: { pickup_slot_id: newSlot }, confirmed: true };

const reply = value => new Response(JSON.stringify({ value }), {
  headers: { 'Content-Type': 'application/json' },
});

async function fixture(fetchResponse) {
  let actor = owner;
  const calls = [];
  const client = await createSlotReplacementClient({
    build, approval, actor: owner, origin,
    getSession: async () => ({ user: { id: actor } }),
    fetchImpl: async (url, init) => {
      assert.equal(init.headers['X-GramSetu-Expected-Actor'], owner);
      assert.equal(init.redirect, 'error');
      assert.equal(init.cache, 'no-store');
      calls.push({ url, payload: JSON.parse(init.body) });
      return fetchResponse();
    },
  });
  return { client, calls, switchAccount: () => { actor = other; } };
}

test('late slot review cannot expose the old buyer quote after account switch', async () => {
  let release, markStarted;
  const response = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { markStarted = resolve; });
  const { client, calls, switchAccount } = await fixture(() => {
    markStarted();
    return response;
  });

  const result = client.readSlotReplacement({ orderId });
  await started;
  switchAccount();
  release(reply({ status: 'AVAILABLE', orderId, packetId: approved.packetId,
    requestId: approved.requestId, quote: approved.quote, terms: 'Synthetic verified terms',
    paymentAllowed: true }));
  await assert.rejects(result, /GS_SLOT_CHANGE_CLOSED/);
  await assert.rejects(client.applySlotReplacement(approved), /GS_SLOT_CHANGE_CLOSED/);
  assert.deepEqual(calls, [{ url: origin + '/api/gramsetu/slot-replacement/read', payload: { orderId } }]);
});

test('switching accounts after apply starts hides its outcome and sends no repeat', async () => {
  let release, markStarted;
  const response = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { markStarted = resolve; });
  const { client, calls, switchAccount } = await fixture(() => {
    markStarted();
    return response;
  });

  await assert.rejects(client.applySlotReplacement({...approved, confirmed:false}), /GS_SLOT_CHANGE_CLOSED/);
  assert.deepEqual(calls, []);
  const result = client.applySlotReplacement(approved);
  await started;
  switchAccount();
  release(reply({ status:'PROFILE_REVIEW_REQUIRED', orderId, slotId:newSlot, paymentAllowed:false }));
  await assert.rejects(result, /GS_SLOT_CHANGE_CLOSED/);
  await assert.rejects(client.readSlotReplacement({ orderId }), /GS_SLOT_CHANGE_CLOSED/);
  assert.deepEqual(calls, [{ url: origin + '/api/gramsetu/slot-replacement/apply', payload: approved }]);
});

test('reported replacement must match the newly confirmed slot', async () => {
  const { client, calls } = await fixture(() => reply({
    status:'PROFILE_REVIEW_REQUIRED', orderId, slotId:oldSlot, paymentAllowed:false,
  }));
  await assert.rejects(client.applySlotReplacement(approved), /GS_SLOT_CHANGE_CLOSED/);
  assert.equal(calls.length, 1);
});
