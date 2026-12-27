// Detached TEST-only composition. Admission, managed cookies and the dedicated
// DB readers are trusted server ports. This module does not provision them.
import { boundedJson, reviewedNeonJwtClaims } from './neon-auth.mjs';

const SESSION = '/api/gramsetu/auth/session';
const PIN_OFFERS = '/api/gramsetu/rpc/guest/list_city_commercial_pickup_offers';
const COLLECTION = '/api/gramsetu/rpc/guest/list_city_commercial_pickup_collection_offers';
const ORDERS = '/api/gramsetu/rpc/private/list_my_city_commercial_orders';
const routes = new Set([SESSION, PIN_OFFERS, COLLECTION, ORDERS]);
const collections = new Set(['ALL', 'VILLAGE_ORIGIN', 'MP_LOCAL_FOOD', 'MP_ART_HANDLOOM']);
const pinPattern = /^[1-9][0-9]{5}$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const digest = /^[a-f0-9]{64}$/;
const identityKeys = [
  'sourceSha', 'ownerId', 'projectId', 'deploymentId', 'environment', 'origin', 'branchId',
  'database', 'runtimeVersion', 'issuer', 'audience', 'workloadSubject', 'workloadJwksSha256',
  'authBaseUrl', 'authIssuer', 'authAudience', 'authJwksSha256', 'roleReviewSha256', 'runtimeReviewSha256'
];
const admissionMaxAgeMs = 30000;
const orderFields = new Set([
  'order_id', 'order_number', 'order_status', 'created_at', 'currency', 'amount_minor',
  'quantity', 'product_name', 'seller_name', 'pickup_site_name', 'opens_at', 'closes_at',
  'eligible_until', 'seller_of_record_id', 'sale_model', 'mode', 'payment_status',
  'pickup_site_active', 'proof_reissue_possible'
]);
const offerFields = new Set([
  'id', 'revision', 'mode', 'sale_model', 'category_class', 'unit_price_minor',
  'tax_per_unit_minor', 'pickup_fee_minor', 'max_quantity', 'product_name', 'sku_code',
  'net_quantity', 'quantity_unit', 'public_name', 'district', 'village',
  'activity_claim', 'location_name'
]);
const plain = value => value && Object.getPrototypeOf(value) === Object.prototype;
const exact = (value, keys) => plain(value) && Object.keys(value).length === keys.length &&
  keys.every(key => Object.hasOwn(value, key));
const bounded = (value, max) => Number.isSafeInteger(value) && value > 0 && value <= max;

function reply(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}
const denied = () => reply(403, { code: 'DENIED' });
const closed = () => reply(503, { code: 'FIRST_READ_CLOSED' });
const unauthenticated = () => reply(401, { code: 'AUTH_REQUIRED' });

function validBinding(binding) {
  if (!exact(binding, [...identityKeys, 'mode', 'pins', 'actors']) || binding.mode !== 'test') return false;
  const origin = new URL(binding.origin);
  const issuer = new URL(binding.issuer);
  return origin.origin === binding.origin && origin.protocol === 'https:' &&
    issuer.protocol === 'https:' && !issuer.username && !issuer.password && !issuer.search && !issuer.hash &&
    /^[a-f0-9]{40}$/.test(binding.sourceSha) &&
    typeof binding.ownerId === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(binding.ownerId) &&
    /^prj_[a-zA-Z0-9]+$/.test(binding.projectId) && /^dpl_[a-zA-Z0-9]+$/.test(binding.deploymentId) &&
    binding.environment === 'preview' && /^br-[a-z0-9-]{6,100}$/.test(binding.branchId) &&
    typeof binding.database === 'string' && /^gramsetu_stock_test_[a-f0-9]{12}$/.test(binding.database) &&
    reviewedNeonJwtClaims(binding.authBaseUrl, binding.authIssuer, binding.authAudience) &&
    new URL(binding.authBaseUrl).pathname === `/${binding.database}/auth` &&
    typeof binding.runtimeVersion === 'string' && /^[a-zA-Z0-9._-]{1,128}$/.test(binding.runtimeVersion) &&
    typeof binding.audience === 'string' && binding.audience.length > 0 && binding.audience.length <= 256 &&
    typeof binding.workloadSubject === 'string' && binding.workloadSubject.length > 0 && binding.workloadSubject.length <= 512 &&
    digest.test(binding.workloadJwksSha256) && digest.test(binding.authJwksSha256) &&
    digest.test(binding.roleReviewSha256) && digest.test(binding.runtimeReviewSha256) &&
    Array.isArray(binding.pins) && bounded(binding.pins.length, 20) &&
    binding.pins.every(pin => typeof pin === 'string' && pinPattern.test(pin)) &&
    Array.isArray(binding.actors) && bounded(binding.actors.length, 20) &&
    binding.actors.every(actor => typeof actor === 'string' && uuid.test(actor));
}

function validRows(rows, fields, idField, limit) {
  return Array.isArray(rows) && rows.length <= limit && rows.every(row =>
    plain(row) && row.mode === 'test' && uuid.test(row[idField] ?? '') &&
    Object.entries(row).every(([key, value]) => fields.has(key) &&
      (value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)))
  ) && new Set(rows.map(row => row[idField])).size === rows.length &&
    Buffer.byteLength(JSON.stringify(rows)) <= 65536;
}

export function createCityFirstReadReview({
  enabled = false, binding, observeAdmission, getCurrentSession, readTestOffers, readTestOrders,
  clock = Date.now
} = {}) {
  try {
    if (enabled !== true || !validBinding(binding) ||
        ![observeAdmission, getCurrentSession, readTestOffers, readTestOrders, clock]
          .every(port => typeof port === 'function')) return async () => closed();
  } catch {
    return async () => closed();
  }

  const expected = Object.freeze(Object.fromEntries(identityKeys.map(key => [key, binding[key]])));
  const pins = new Set(binding.pins);
  const actors = new Set(binding.actors);
  // The port validates signed provider and independent reviewer evidence. A
  // Boolean, header-derived claims or a stale observation cannot bind a call.
  const admitted = async request => {
    const observation = await observeAdmission(request, expected);
    const checkedAt = clock();
    return exact(observation, [...identityKeys, 'observedAtMs', 'expiresAtMs']) &&
      identityKeys.every(key => observation[key] === expected[key]) &&
      Number.isSafeInteger(observation.observedAtMs) && observation.observedAtMs <= checkedAt &&
      Number.isSafeInteger(observation.expiresAtMs) && observation.expiresAtMs > checkedAt &&
      observation.expiresAtMs - observation.observedAtMs <= admissionMaxAgeMs;
  };
  async function currentSession(request) {
    const session = await getCurrentSession(request);
    return session && actors.has(session.userId) && typeof session.sessionId === 'string' &&
      session.sessionId.length > 0 && session.sessionId.length <= 200 &&
      Number.isSafeInteger(session.expiresAtMs) && session.expiresAtMs > clock() ? {
        userId: session.userId, sessionId: session.sessionId, expiresAtMs: session.expiresAtMs
      } : null;
  }

  return async request => {
    try {
      const url = new URL(request.url);
      const expectedActor = request.headers.get('x-gramsetu-expected-actor');
      if (request.method !== 'POST' || request.url !== expected.origin + url.pathname ||
          request.headers.get('origin') !== expected.origin || !routes.has(url.pathname) ||
          request.headers.has('authorization') || request.headers.get('sec-fetch-site') === 'cross-site' ||
          (request.headers.has('content-encoding') && request.headers.get('content-encoding') !== 'identity') ||
          (url.pathname === ORDERS ? !uuid.test(expectedActor ?? '') : expectedActor !== null)) return denied();
      if (!await admitted(request) || request.signal.aborted) return closed();
      let args;
      try {
        args = await boundedJson({ ok: true, headers: request.headers, body: request.body }, 2048);
      } catch {
        return reply(400, { code: 'INVALID_ARGUMENTS' });
      }

      if (url.pathname === SESSION) {
        if (!exact(args, [])) return reply(400, { code: 'INVALID_ARGUMENTS' });
        const session = await currentSession(request);
        if (!session) return unauthenticated();
        if (!await admitted(request) || session.expiresAtMs <= clock() || request.signal.aborted) return closed();
        return reply(200, { userId: session.userId, expiresAtMs: session.expiresAtMs });
      }
      if (url.pathname === ORDERS) {
        if (!exact(args, ['p_limit']) || !bounded(args.p_limit, 20)) return reply(400, { code: 'INVALID_ARGUMENTS' });
        const session = await currentSession(request);
        if (!session || session.userId !== expectedActor) return unauthenticated();
        if (!await admitted(request) || session.expiresAtMs <= clock() || request.signal.aborted) return closed();
        const orders = await readTestOrders({ actor: session.userId, limit: args.p_limit, signal: request.signal });
        const after = await currentSession(request);
        if (!after || after.userId !== session.userId || after.sessionId !== session.sessionId) return unauthenticated();
        if (!validRows(orders, orderFields, 'order_id', args.p_limit) ||
            !await admitted(request) || after.expiresAtMs <= clock() || request.signal.aborted) return closed();
        return reply(200, { value: orders });
      }

      const pinOnly = url.pathname === PIN_OFFERS;
      if (!exact(args, pinOnly ? ['p_pin', 'p_limit'] : ['p_pin', 'p_limit', 'p_mode', 'p_collection']) ||
          typeof args.p_pin !== 'string' || !pinPattern.test(args.p_pin) || !bounded(args.p_limit, 20) ||
          (!pinOnly && (args.p_mode !== 'test' || !collections.has(args.p_collection)))) {
        return reply(400, { code: 'INVALID_ARGUMENTS' });
      }
      if (!pins.has(args.p_pin)) return denied();
      if (!await admitted(request) || request.signal.aborted) return closed();
      // This legacy PIN route deliberately uses the mode-filtered reader with
      // ALL. The unfiltered legacy SQL is outside the first review scope.
      const result = await readTestOffers({
        pin: args.p_pin, collection: pinOnly ? 'ALL' : args.p_collection,
        mode: 'test', limit: args.p_limit, signal: request.signal
      });
      if (!exact(result, ['offers', 'limited']) || typeof result.limited !== 'boolean' ||
          !validRows(result.offers, offerFields, 'id', args.p_limit) ||
          !await admitted(request) || request.signal.aborted) return closed();
      return reply(200, { value: pinOnly ? result.offers : result });
    } catch {
      return closed();
    }
  };
}
