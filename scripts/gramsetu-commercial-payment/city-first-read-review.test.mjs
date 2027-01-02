import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import test from 'node:test';
import { createCityFirstReadReview } from './city-first-read-review.mjs';
import { createNeonCommercialAuth, LOCAL_SESSION_COOKIE } from './neon-auth.mjs';
import { createVillageCityBrowserBridge } from '../../gramsetu/marketplace/village-city-browser-bridge-v8.mjs';

const origin = 'https://gramsetu-preview.invalid';
const buyerA = '10000000-0000-4000-8000-000000000001';
const buyerB = '10000000-0000-4000-8000-000000000002';
const orderA = '20000000-0000-4000-8000-000000000001';
const offer = '30000000-0000-4000-8000-000000000001';
const now = 1700000000000;
const authOrigin = 'https://ep-isolated.neonauth.us-east-2.aws.neon.tech';
const database = 'gramsetu_stock_test_123456abcdef';
const identity = {
  sourceSha: 'a'.repeat(40), ownerId: 'team_fixture', projectId: 'prj_test', deploymentId: 'dpl_test', environment: 'preview', origin,
  branchId: 'br-synthetic', database, runtimeVersion: 'test-version', issuer: 'https://issuer.invalid/team',
  audience: 'https://vercel.invalid/team', workloadSubject: 'fixture-project:preview',
  workloadJwksSha256: 'd'.repeat(64), authJwksSha256: 'e'.repeat(64), authBaseUrl: `${authOrigin}/${database}/auth`,
  authIssuer: authOrigin, authAudience: authOrigin, roleReviewSha256: 'b'.repeat(64),
  runtimeReviewSha256: 'c'.repeat(64)
};
const binding = { ...identity, mode: 'test', pins: ['456001'], actors: [buyerA, buyerB] };
const activeA = { userId: buyerA, sessionId: 'fixture-a', expiresAtMs: now + 1000 };
const activeB = { userId: buyerB, sessionId: 'fixture-b', expiresAtMs: now + 1000 };
const observed = { ...identity, observedAtMs: now - 10, expiresAtMs: now + 1000 };
const session = '/api/gramsetu/auth/session';
const orders = '/api/gramsetu/rpc/private/list_my_city_commercial_orders';
const pin = '/api/gramsetu/rpc/guest/list_city_commercial_pickup_offers';
const collection = '/api/gramsetu/rpc/guest/list_city_commercial_pickup_collection_offers';
const pinArgs = { p_pin: '456001', p_limit: 12 };
const collectionArgs = { ...pinArgs, p_collection: 'MP_ART_HANDLOOM', p_mode: 'test' };
const orderRow = { order_id: orderA, mode: 'test', currency: 'INR', amount_minor: 5000 };

function setup(overrides = {}) {
  const calls = [];
  const handler = createCityFirstReadReview({
    enabled: true, binding, clock: () => now,
    observeAdmission: async (_request, expected) => {
      assert.deepEqual(expected, identity);
      return observed;
    },
    getCurrentSession: async () => activeA,
    readTestOffers: async data => {
      const { signal, ...args } = data;
      assert(signal instanceof AbortSignal);
      calls.push(['offers', args]);
      return { offers: [{ id: offer, mode: 'test', product_name: 'Fixture' }], limited: false };
    },
    readTestOrders: async data => {
      const { signal, ...args } = data;
      assert(signal instanceof AbortSignal);
      calls.push(['orders', args]);
      return args.actor === buyerA ? [orderRow] : [];
    },
    ...overrides
  });
  return { handler, calls };
}

function request(path, body, override = {}) {
  const { headers, url = origin + path, method = 'POST', signal } = override;
  return new Request(url, {
    method, signal, headers: { origin, 'content-type': 'application/json', ...headers },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {})
  });
}
const actorHeader = actor => ({ headers: { 'x-gramsetu-expected-actor': actor } });

test('closed by default and rejects a missing port, live scope or unbound workload', async () => {
  for (const override of [
    { enabled: false }, { readTestOffers: undefined }, { binding: { ...binding, mode: 'live' } },
    { observeAdmission: async () => true },
    { observeAdmission: async () => ({ ...observed, deploymentId: 'dpl_stale' }) },
    { observeAdmission: async () => ({ ...observed, branchId: 'br_other' }) },
    { observeAdmission: async () => ({ ...observed, runtimeVersion: 'other' }) },
    { observeAdmission: async () => ({ ...observed, issuer: 'https://other.invalid/team' }) },
    { observeAdmission: async () => ({ ...observed, workloadSubject: 'different-project:preview' }) },
    { observeAdmission: async () => ({ ...observed, authJwksSha256: 'f'.repeat(64) }) },
    { observeAdmission: async () => ({ ...observed, expiresAtMs: now }) },
    { observeAdmission: async () => ({ ...observed, observedAtMs: now - 31000 }) },
    { observeAdmission: async () => ({ ...observed, observedAtMs: now + 1 }) }
  ]) {
    const f = setup(override);
    assert.equal((await f.handler(request(pin, pinArgs))).status, 503);
    assert.deepEqual(f.calls, []);
  }
});

test('PIN and collection use only an admitted synthetic PIN and explicit TEST mode', async () => {
  const f = setup();
  const offers = [{ id: offer, mode: 'test', product_name: 'Fixture' }];
  const r = await f.handler(request(pin, pinArgs));
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await r.json(), { value: offers });
  assert.deepEqual(await (await f.handler(request(collection, collectionArgs))).json(),
    { value: { offers, limited: false } });
  assert.deepEqual(f.calls, [
    ['offers', { pin: '456001', collection: 'ALL', mode: 'test', limit: 12 }],
    ['offers', { pin: '456001', collection: 'MP_ART_HANDLOOM', mode: 'test', limit: 12 }]
  ]);
  for (const args of [{ ...collectionArgs, p_mode: 'live' }, { ...collectionArgs, p_limit: 21 },
    { ...collectionArgs, p_actor: buyerA }, { ...collectionArgs, p_collection: 'UNKNOWN' }]) {
    assert.equal((await f.handler(request(collection, args))).status, 400);
  }
  assert.equal((await f.handler(request(pin, { ...pinArgs, p_pin: '456002' }))).status, 403);
  assert.equal(f.calls.length, 2);
});

test('session discloses only the admitted synthetic actor; owner rows use that actual actor', async () => {
  const a = setup();
  assert.deepEqual(await (await a.handler(request(session, {}))).json(),
    { userId: buyerA, expiresAtMs: activeA.expiresAtMs });
  const args = { p_limit: 20 };
  const own = await a.handler(request(orders, args, actorHeader(buyerA)));
  assert.deepEqual(await own.json(), { value: [orderRow] });
  assert.equal((await a.handler(request(orders, args, actorHeader(buyerB)))).status, 401);
  assert.equal((await a.handler(request(orders, { ...args, p_order: orderA }, actorHeader(buyerA)))).status, 400);
  const b = setup({ getCurrentSession: async () => activeB });
  assert.deepEqual(await (await b.handler(request(orders, args, actorHeader(buyerB)))).json(), { value: [] });
  assert.equal((await b.handler(request(orders, args, actorHeader(buyerA)))).status, 401);
  assert.deepEqual(a.calls, [['orders', { actor: buyerA, limit: 20 }]]);
  assert.deepEqual(b.calls, [['orders', { actor: buyerB, limit: 20 }]]);
  for (const inactive of [null, { ...activeA, expiresAtMs: now }, { ...activeA, userId: offer }]) {
    const f = setup({ getCurrentSession: async () => inactive });
    assert.equal((await f.handler(request(orders, args, actorHeader(buyerA)))).status, 401);
    assert.deepEqual(f.calls, []);
  }
});

test('business writes, receipt issuance, foreign origins, bearer and unknown paths are denied before ports', async () => {
  const unexpected = () => assert.fail('an out-of-scope request reached a trusted port');
  const f = setup({
    observeAdmission: unexpected, getCurrentSession: unexpected,
    readTestOffers: unexpected, readTestOrders: unexpected
  });
  const requests = [
    request('/api/gramsetu/rpc/private/submit_my_city_commercial_pickup', {}),
    request('/api/gramsetu/payment/checkout', {}),
    request('/api/gramsetu/rpc/private/read_my_city_commercial_receipt', {}),
    request('/api/gramsetu/auth/signup', {}),
    request('/api/gramsetu/auth/signin', {}),
    request(pin, pinArgs, { headers: { origin: 'https://elsewhere.invalid' } }),
    request(pin, pinArgs, { headers: { authorization: 'Bearer fixture' } }),
    request(pin, pinArgs, actorHeader(buyerA)),
    request(orders, { p_limit: 20 }),
    request(pin + '?unexpected=1', pinArgs),
    request(pin, {}, { method: 'GET' })
  ];
  for (const r of requests) assert.equal((await f.handler(r)).status, 403);
});

test('session change or stale review suppresses the response even after the read', async () => {
  let lookups = 0;
  const change = setup({ getCurrentSession: async () => ++lookups === 1 ? activeA : activeB });
  assert.equal((await change.handler(request(orders, { p_limit: 20 }, actorHeader(buyerA)))).status, 401);
  assert.equal(change.calls.length, 1);
  let admission = 0;
  const revoked = setup({ observeAdmission: async () => ++admission === 3 ? null : observed });
  assert.equal((await revoked.handler(request(pin, pinArgs))).status, 503);
  assert.equal(revoked.calls.length, 1);
  let sessionRef = activeA;
  const replacement = setup({
    getCurrentSession: async () => sessionRef,
    readTestOrders: async () => {
      sessionRef = { ...activeA, sessionId: 'replacement' };
      return [orderRow];
    }
  });
  assert.equal((await replacement.handler(request(orders, { p_limit: 20 }, actorHeader(buyerA)))).status, 401);
});

test('mixed LIVE data, unexpected private fields and oversized replies fail closed', async () => {
  for (const row of [{ ...orderRow, mode: 'live' }, { ...orderRow, provider_token: 'hidden' },
    { ...orderRow, product_name: 'X'.repeat(67000) }]) {
    const f = setup({ readTestOrders: async () => [row] });
    const response = await f.handler(request(orders, { p_limit: 20 }, actorHeader(buyerA)));
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { code: 'FIRST_READ_CLOSED' });
  }
  const mixed = setup({ readTestOffers: async () => ({ offers: [{ id: offer, mode: 'live' }], limited: false }) });
  assert.equal((await mixed.handler(request(pin, pinArgs))).status, 503);
  const args = setup();
  assert.equal((await args.handler(request(pin, { p_pin: '1'.repeat(4096), p_limit: 12 }))).status, 400);
  assert.deepEqual(args.calls, []);
});

test('the current Rich transport can read only the admitted guest and owner routes', async () => {
  let managedSession = null;
  const f = setup({ getCurrentSession: async () => managedSession });
  const routes = {
    guest: ['list_city_commercial_pickup_offers', 'list_city_commercial_pickup_collection_offers'],
    private: ['list_my_city_commercial_orders'], auth: ['session'],
    operations: [], payment: [], packet: [], aftercare: [], refundStatus: []
  };
  const routeManifestJson = JSON.stringify({
    version: 'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8', mode: 'test', origin, sourceSha: identity.sourceSha,
    audience: 'full_synthetic', reviewSha256: identity.runtimeReviewSha256, routes, offerArtifacts: {}
  });
  const bridge = await createVillageCityBrowserBridge({
    origin, clock: () => now,
    config: {
      enabled: true, rpcMode: 'same_origin_village_city_v8', mode: 'test', origin,
      sourceSha: identity.sourceSha, authUrl: origin + '/api/gramsetu/auth', routeManifestJson,
      routeManifestSha256: createHash('sha256').update(routeManifestJson).digest('hex')
    },
    fetchImpl: async (url, options) => {
      const headers = new Headers(options.headers);
      headers.set('origin', origin); // Browsers supply this on same-origin POST.
      const response = await f.handler(new Request(url, { ...options, headers }));
      Object.defineProperty(response, 'url', { value: url });
      return response;
    }
  });
  assert.equal(await bridge.getAudience(), 'protected');
  assert.deepEqual(await bridge.callRpc('list_city_commercial_pickup_offers', pinArgs),
    [{ id: offer, mode: 'test', product_name: 'Fixture' }]);
  await assert.rejects(bridge.captureAction(buyerA));
  managedSession = activeA;
  const a = await bridge.captureAction(buyerA);
  assert.deepEqual(await bridge.bindView(a).callRpc('list_my_city_commercial_orders', { p_limit: 20 }), [orderRow]);
  await assert.rejects(bridge.bindView(a).callRpc('submit_my_city_commercial_pickup', {}));
  managedSession = activeB;
  await assert.rejects(bridge.bindView(a).callRpc('list_my_city_commercial_orders', { p_limit: 20 }));
  const b = await bridge.captureAction(buyerB);
  assert.deepEqual(await bridge.bindView(b).callRpc('list_my_city_commercial_orders', { p_limit: 20 }), []);
  assert.deepEqual(f.calls.filter(([kind]) => kind === 'orders'), [
    ['orders', { actor: buyerA, limit: 20 }], ['orders', { actor: buyerB, limit: 20 }]
  ]);
});

test('canonical Neon cookie verifier is compatible and suppresses unknown or revoked sessions', async () => {
  const keys = generateKeyPairSync('ed25519');
  const key = { ...keys.publicKey.export({ format: 'jwk' }), kid: 'synthetic', alg: 'EdDSA', use: 'sig' };
  const clockSeconds = now / 1000;
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const signed = claims => {
    const bytes = encode({ alg: 'EdDSA', kid: 'synthetic', typ: 'JWT' }) + '.' + encode(claims);
    return bytes + '.' + sign(null, Buffer.from(bytes), keys.privateKey).toString('base64url');
  };
  const cookie = 'closed_fixture_session_cookie';
  let verified = true;
  let revoked = false;
  const auth = createNeonCommercialAuth({
    baseUrl: identity.authBaseUrl, issuer: identity.authIssuer, audience: identity.authAudience,
    allowedOrigin: origin, cookieName: '__Secure-neon-auth.session_token', clock: () => now,
    fetchImpl: async (url, options) => {
      assert.equal(options.redirect, 'error');
      if (url === identity.authBaseUrl + '/.well-known/jwks.json') return Response.json({ keys: [key] });
      assert.equal(url, identity.authBaseUrl + '/get-session?disableCookieCache=true');
      assert.equal(options.headers.Cookie, '__Secure-neon-auth.session_token=' + cookie);
      if (revoked) return Response.json({}, { status: 401 });
      const jwt = signed({
        iss: authOrigin, aud: authOrigin, sub: buyerA, role: 'authenticated',
        iat: clockSeconds - 5, exp: clockSeconds + 90
      });
      return Response.json({
        user: { id: buyerA, emailVerified: verified },
        session: { id: 'actual-fixture-session', userId: buyerA, expiresAt: new Date(now + 20000).toISOString() }
      }, { headers: { 'set-auth-jwt': jwt } });
    }
  });
  const f = setup({ getCurrentSession: auth.currentSession });
  const headers = {
    cookie: LOCAL_SESSION_COOKIE + '=' + cookie, 'x-gramsetu-expected-actor': buyerA
  };
  const own = () => f.handler(request(orders, { p_limit: 20 }, { headers }));
  assert.deepEqual(await (await own()).json(), { value: [orderRow] });
  verified = false;
  assert.equal((await own()).status, 401);
  verified = true;
  revoked = true;
  assert.equal((await own()).status, 401);
  assert.deepEqual(f.calls, [['orders', { actor: buyerA, limit: 20 }]]);
});
