// Detached, TEST-only helper. The digest comes from the independent review,
// never from a request or from the same unreviewed key response.
import { createHash } from 'node:crypto';
import { authBaseUrl, boundedJson, createNeonCommercialAuth } from '../../neon-auth.mjs';

export function cityNeonKeySetSha256(document) {
  const keys = document?.keys;
  if (!Array.isArray(keys) || keys.length < 1 || keys.length > 16) {
    throw Error('city_neon_reviewed_keys_invalid');
  }

  const entries = keys.map(key => {
    if (!key || typeof key.kid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(key.kid) ||
        key.kty !== 'OKP' || key.crv !== 'Ed25519' || Object.hasOwn(key, 'd') ||
        typeof key.x !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(key.x)) {
      throw Error('city_neon_reviewed_keys_invalid');
    }
    return {kid: key.kid, kty: key.kty, crv: key.crv, x: key.x};
  });
  if (new Set(entries.map(key => key.kid)).size !== entries.length) {
    throw Error('city_neon_reviewed_keys_invalid');
  }
  entries.sort((a, b) => a.kid < b.kid ? -1 : a.kid > b.kid ? 1 : 0);
  return createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}

export function createCityReviewedNeonSession({
  mode, baseUrl, issuer, audience, allowedOrigin, cookieName,
  reviewedKeySetSha256, fetchImpl, clock = Date.now
}) {
  if (mode !== 'test' || typeof reviewedKeySetSha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(reviewedKeySetSha256) || typeof fetchImpl !== 'function') {
    throw Error('city_neon_reviewed_session_config_invalid');
  }
  const base = authBaseUrl(baseUrl);
  const keyUrl = base + '/.well-known/jwks.json';
  const sessionUrl = base + '/get-session?disableCookieCache=true';

  async function fetchReviewed(url, init) {
    if ((url !== keyUrl && url !== sessionUrl) || init?.method !== 'GET' || init.redirect !== 'error') {
      throw Error('city_neon_reviewed_session_target_invalid');
    }
    const response = await fetchImpl(url, init);
    if (url === sessionUrl) return response;

    const keys = await boundedJson(response, 32768);
    if (cityNeonKeySetSha256(keys) !== reviewedKeySetSha256) {
      throw Error('city_neon_reviewed_key_set_mismatch');
    }
    // The existing verifier still performs full JWK, claim and signature
    // validation on the exact keys whose fingerprint was just checked.
    return Response.json(keys);
  }

  const {currentSession} = createNeonCommercialAuth({
    baseUrl: base, issuer, audience, allowedOrigin, cookieName, clock,
    fetchImpl: fetchReviewed
  });
  return async request => {
    const session = await currentSession(request);
    return session ? Object.freeze({
      userId: session.userId, sessionId: session.sessionId, expiresAtMs: session.expiresAtMs
    }) : null;
  };
}
